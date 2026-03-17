# Hospitalix Engineering Specification — Part 3: Channels, Rates & Finances

## 23. OTA Connector Interface Contracts

The `ChannelAdapter` acts as an isolating boundary between the PMS core and external XML/JSON SOAP/REST APIs of OTAs. 

### Key Methods

1. `fetchCapabilities(): Promise<CapabilityMatrix>`: Extranets support wildly different features (e.g., Airbnb lacks Max LOS via API, Booking.com supports virtual cards).
2. `fetchRoomTypes(): Promise<ExternalRoomType[]>`: Pulls all active extranet IDs for the mapping wizard.
3. `pushInventory(payload: InventoryPushPayload): Promise<PushResult>`.
4. `pushRates(payload: RatePushPayload): Promise<PushResult>`.
5. `pushRestrictions(payload: RestrictionPushPayload): Promise<PushResult>`.
6. `fetchReservations(window: DateWindow): Promise<CanonicalReservation[]>`: Polling fallback if webhook fails.
7. `acknowledgeReservation(externalId: string): Promise<void>`.
8. `fetchPaymentInfo(externalId: string): Promise<PaymentInfo | null>`.

### Connector Lifecycle
1. Connect -> Auth flow (OAuth2 or Username/PW).
2. Store keys encrypted in `channel_credentials`.
3. Fetch external properties (e.g., Hotel ID).
4. Fetch Room/Rate IDs.
5. Setup Webhook (push URL to OTA).
6. Enable Push ARI -> Execute Full Sync.

---

## 24. Channel-Specific Mapping Model

### Logical Mapping
- `PMS Room Type: DLX` <---> `Booking.com ID: 123456`
- `PMS Rate Plan: BAR` <---> `Expedia ID: 987654`

### Mapping Validation

- **Soft Warnings**: The PMS room occupancy is 4, but the OTA says 2. (Result: Booking allowed, warns user in UI).
- **Hard Blockers**: OTA Room ID is archived/deleted externally. (Result: ARI push fails, webhook import fails).

### Occupancy & Child Rules
If OTA sends 2 Adults + 2 Children for a room allowing only 2 Adults + 1 Child, the canonical transform must emit a *warning flag* alongside the booking, allowing it to import but alerting the Front Desk. Do NOT reject the booking back to the OTA (creates massive customer service issues).

---

## 25. Booking Import Flow

**Trigger**: Webhook from OTA hits `/api/v1/webhooks/channels/:code`.

1. **Verify Authenticity**: Check secret headers/TLS certs.
2. **Payload Parse**: Parse raw XML/JSON.
3. **Persist Raw**: Insert into `channel_raw_payloads`. Status: `RECEIVED`.
4. **Idempotency Check**: Query `reservations` where `external_reference == payload.id` AND `source == payload.channel`.
5. **Canonical Transform**: Map external Room/Rate to internal UUIDs via `channel_room_mappings`.
   - *Failure*: If external ID `XYZ` is unmapped, transition raw payload status to `MISSING_MAPPING`. Enqueue alert to user. Stop.
6. **Create/Update**:
   - Wrap in DB Transaction.
   - Insert `reservations`, `reservation_rooms`, `guest_profiles`.
   - Insert `reservation_daily_rates` (Crucial: Use the rate the OTA sends, DO NOT recalculate using PMS rate engine, as OTA may have applied promotions).
7. **Payment/VCC Handling**: Extract Virtual Credit Card details if provided and inject into a secure vault.
8. **Commit Transaction**.
9. **Acknowledge**: Call `adapter.acknowledgeReservation()` to stop the OTA from resending the webhook.

---

## 26. ARI Push Flow (Availability, Rates, Inventory)

**Trigger**: Any event that modifies `rooms`, `rate_plans`, `restrictions`, or `reservations` state.

1. **Batching**: Delay push by 2 seconds to batch rapid changes (e.g., user drag-and-drops 5 reservations on tape chart).
2. **Yield Calculation**: Ask `InventoryModule` for available physical rooms minus blocks minus confirmed reservations.
3. **Job Queue**: Enqueue a `channel-sync` job containing the `InternalRoomTypeId`, `DateWindow`, and `YieldMatrix`.
4. **Translation**: `SyncWorker` takes the job, maps the internal ID to the OTA external IDs (`Booking.com ID 444`, `Expedia ID 555`).
5. **Dispatch**: Adapter translates the canonical generic payload to OTA-specific XML (e.g., OTA_HotelAvailNotifRQ) and fires the HTTP request.

---

## 29. Rate Engine & 30. Inventory Engine Logic

### Availability Engine
Calculates availability dynamically. Does NOT store a flat "Available = 5" counter.
`Availability = Total Physical Rooms (where Status != OOS) - Sum(Confirmed + Checked-In) - Sum(Maintenance Blocks)`.

### Rate Engine
1. **Base Rate**: Fixed $200.
2. **Occupancy Multiplier**: +$50 for >2 guests.
3. **Derived Rate**: "Non-Refundable" = Base Rate - 10%.
4. **Overrides**: Revenue Manager manually overrides March 14th DLX room to $350.

**Precedence**: Manual Override > Derived Rules > Date-Specific Pricing > Base Pricing.

---

## 31. Overbooking Prevention Rules

Overbooking during high season is catastrophic.

### Concurrency Control
When 2 guests attempt to book the last room simultaneously:
1. Both requests hit the API simultaneously.
2. Both perform an availability check: Room is available.
3. Both attempt DB insertion.`
4. To prevent this, Hospitalix uses **PostgreSQL Advisory Locks** OR **Serializable Transaction Isolation** keyed on the `(property_id, room_type_id, date)`.
5. The first transaction commits. The second transaction re-evaluates availability, finds 0, and returns 409 Conflict / "Room Sold Out".

---

## 32. Financial Posting Rules

Financial integrity is parametric.

- A `Folio` represents a single guest or company ledger.
- A `Folio` can have multiple *Windows* (e.g., Window 1: Room & Tax paid by Company, Window 2: Incidentals paid by Guest).
- `Posting_Type: CHARGE` increases the balance.
- `Posting_Type: PAYMENT` decreases the balance.
- **Rule**: You cannot edit a `folio_posting`. If a $50 minibar charge was a mistake, you must post an `ADJUSTMENT` of -$50, linking it to the original charge. Both postings remain visible for audit.

### Tax Handling
- The `RatesModule` calculates tax implicitly (inclusive) or explicitly (exclusive).
- `tax_configurations` table dictates per-property logic (e.g., 10% VAT + $5 City Tax per night).
- When a room rate posts during Night Audit, the system automatically posts subordinate tax rows linked to the parent room charge.

---

## 33. Night Audit Algorithm

The Night Audit pushes the `business_date` forward. It is the most critical background job in a PMS.

### Execution Steps
1. **Pre-Check (Lockout)**: Ensure all `checked_in` guests have assigned room numbers. Ensure all `departures` for the current date have been processed (Checked Out or Extended).
2. **Halt Operations**: Reject all manual posting requests from UI momentarily.
3. **Room & Tax Posting**: For every reservation where `status == 'checked_in'`, read the `reservation_daily_rates` for the `current_business_date`. Insert a charge posting into that reservation's Folio. Process tax offsets identically.
4. **No-Show Processing**: Identify all reservations where `status == 'confirmed'` AND `arrival_date == current_business_date`. Change status to `no_show`. Post no-show cancellation fee to folio based on policy. Release inventory for next day.
5. **Trial Balance Generation**: Calculate total revenue (charges vs payments vs adjustments). Generate PDF reports.
6. **Date Rollover**: Update `business_date_control.current_business_date = current_business_date + 1 day`.
7. **Unlock**: Release locks. Allow UI postings with the *new* business date.
