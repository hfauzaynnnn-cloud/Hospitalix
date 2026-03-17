# Hospitalix Engineering Specification — Part 2: Architecture, APIs & Jobs

## 16. Backend Service/Module Breakdown

The `apps/api` NestJS backend is heavily modularized to maintain strict Domain-Driven Design boundaries. Each module protects its own entities and database writes, exposing services for inter-module communication.

### Core Modules

1. **`AuthModule`**
   - **Purpose**: Identity, JWT issuance, session invalidation, 2FA validation.
   - **Owned Entities**: `users`, `sessions`, `mfa_settings`.
   - **Dependencies**: `PrismaModule`, `AuditModule`.

2. **`TenantModule` & `PropertyModule`**
   - **Purpose**: Organization and property context resolution. Injects `CurrentTenant` via middleware based on `X-Property-Id` HTTP header.
   - **Owned Entities**: `organizations`, `properties`, `property_settings`, `tax_configurations`.

3. **`ReservationsModule`**
   - **Purpose**: The heart of PMS. Manages the full booking lifecycle.
   - **Owned Entities**: `reservations`, `reservation_rooms`, `stay_records`.
   - **Events Emitted**: `reservation.created`, `reservation.modified`, `reservation.cancelled`, `stay.checked_in`, `stay.checked_out`.
   - **Internal Dependencies**: `FoliosService` (for initial posting generation), `InventoryService` (for availability checks).

4. **`FoliosModule`**
   - **Purpose**: Complete financial management attached to stays and companies.
   - **Owned Entities**: `folios`, `folio_postings`, `payments`, `refunds`, `invoices`.
   - **Public Methods**: `postCharge()`, `addPayment()`, `voidPosting()`, `settleFolio()`.

5. **`InventoryModule` & `RatesModule`**
   - **Purpose**: Physical room topology and pricing engines.
   - **Owned Entities**: `rooms`, `room_types`, `rate_plans`, `room_blocks`.
   - **Public Methods**: `checkAvailability()`, `calculateRate(rt, rp, arrival, departure, guests)`.

6. **`ChannelsModule`**
   - **Purpose**: OTA connectivity and synchronization.
   - **Owned Entities**: `channels`, `channel_room_mappings`, `channel_raw_payloads`.
   - **Public Methods**: `pushAri()`, `ingestBooking()`.
   - **Job Production**: `SyncJobService` enqueues to BullMQ.

7. **`NightAuditModule`**
   - **Purpose**: Rolls the `business_date` forward. Tightly coupled to all operational modules.
   - **Owned Entities**: `business_date_control`.
   - **Public Methods**: `executeAudit()`.

---

## 17. Frontend App/Page Breakdown

The `apps/web` Next.js frontend uses App Router and a robust context/Zustand state layer for tenant context.

### Layout & Global State
- **Sidebar**: Route groupings (Operations, Reservations, Revenue, Channels, Admin).
- **Tenant Context**: Top nav property switcher updates local storage and injects `X-Property-Id` into Axios interceptor.
- **SWR**: Data fetching with highly aggressive revalidation on tape chart and HK board.

### Critical Pages
1. **`/tapechart` (Room Rack)**
   - **Purpose**: 14/30-day visual occupancy grid.
   - **Widgets**: `DateHeaderRow`, `RoomTypeGroup`, `ReservationBlock`.
   - **Logic**: SWR queries `ReservationsModule` for window `[today-1, today+30]`. Renders absolute positioned blocks over CSS grid based on date math.
   - **Actions**: Drag-to-extend (modifies departure), Drag-to-move (triggers room assignment change).

2. **`/folios/[id]` (Billing)**
   - **Purpose**: Financial ledger view.
   - **Widgets**: `BalanceSummary`, `PostingTable`, `ActionPanel` (Add Charge, Payment, Transfer).
   - **Logic**: Strictly disables edits to postings where `business_date < current_business_date`. Validates sum of payments >= charges for checkout unlock.

3. **`/channels/mapping`**
   - **Purpose**: Links PMS room types/rate plans to OTA IDs.
   - **Widgets**: `MappingTable` (Left side: Internal `room_types`, Right side: External OTA Select).
   - **Actions**: Save triggers `RatesModule.pushAri()` immediate sync to ensure parity.

---

## 18. REST API Design

The API uses standard REST conventions, standard HTTP status codes (200, 201, 400, 401, 403, 404, 409, 422), and JSON payloads. All non-auth routes require `Authorization: Bearer <token>` and `X-Property-Id: <uuid>`.

### Core Endpoints

#### Reservations
- `POST /api/v1/reservations`: Create new direct booking.
- `GET /api/v1/reservations?status=confirmed&arrivalDate=2026-03-20`: Query with filters.
- `GET /api/v1/reservations/:id`: Retrieve full aggregate.
- `PATCH /api/v1/reservations/:id`: Update dates/guests (emits modified event).
- `POST /api/v1/reservations/:id/cancel`: Issue cancellation, requires reason.
- `POST /api/v1/reservations/:id/checkin`: Transition to checked-in. Checks room cleanliness precondition.

#### Folios
- `GET /api/v1/folios/:id/postings`: List all ledger entries.
- `POST /api/v1/folios/:id/charges`: Add `ROOM`, `FB`, or `INCIDENTALS` charge.
- `POST /api/v1/folios/:id/payments`: Add `CASH`, `CC`, or `VCC` payment.
- `POST /api/v1/folios/:id/postings/:postingId/void`: Reverse a posting.

#### Channels (Webhook Entry)
- `POST /api/v1/webhooks/channels/:channelCode`: Unauthenticated (relies on payload signature/basic auth per OTA spec). Ingests booking payloads.

#### Availability & Rates
- `GET /api/v1/availability?start=2026-03-01&end=2026-03-14&adults=2`: Returns allocatable `room_type` objects.
- `GET /api/v1/rates/calendar`: Returns a flattened 14/30 day grid per room type.

---

## 19. Request/Response DTOs

### `CreateReservationRequest`
```typescript
{
  guest: {
    firstName: string; // required
    lastName: string;  // required
    email?: string;
    phone?: string;
  };
  rooms: {
    roomTypeId: string; // uuid
    ratePlanId: string; // uuid
    adults: number;     // min 1
    children: number;   // min 0
  }[];
  arrivalDate: string;   // YYYY-MM-DD format
  departureDate: string; // YYYY-MM-DD format
  source: 'direct' | 'ota' | 'b2b';
  creditCardGuarantee?: { token: string; expMonth: string; expYear: string };
}
```
*Validation*: Departure > Arrival. Selected roomType `maxOccupancy` >= adults + children. Availability engine confirms allocatable inventory > 0.

### `CreateFolioPostingRequest`
```typescript
{
  type: 'charge' | 'payment';
  code: string; // Enum matched against accounting configuration
  amount: number; // Decimal > 0
  reference?: string; // e.g., "Minibar soda", "Visa ending in 1234"
}
```
*Validation*: Requires `folio.status == 'open'`. Modifies balance instantly.

---

## 20. Background Job Architecture

We leverage **BullMQ** on top of Redis for high-throughput, guaranteed-delivery queues.

### Queues
1. **`channel-sync`**: Handles ARI pushes to OTAs.
2. **`reservation-ingest`**: Handles parsing and saving OTA payloads (decouples webhook ACK from heavy DB transactions).
3. **`night-audit`**: Mass batch processing runner. Runs exactly once per property per day.
4. **`notifications`**: Email / SMS dispatch.

### Job Shape
Every job includes an idempotency tracking key and standard wrapper:
```typescript
{
  jobName: 'push_ari_rates',
  propertyId: 'uuid',
  idempotencyKey: 'ARI:uuid:20260317:EXPEDIA',
  payload: { roomTypeId: 'uuid', startDate: '2026-03-17', ... }
}
```

---

## 21. Retry Policies and Dead-Letter Logic

**Channel Integrations are notoriously flaky.** The retry architecture is aggressive but safe.

- **`reservation-ingest`**: 
  - *Failure*: Cannot map room type, DB lock timeout, invalid JSON.
  - *Retry*: Standard Exponential Backoff (3 attempts: 5s, 30s, 5m). 
  - *Dead-Letter*: Moves to `failed_jobs` table. Property Admin receives a UI alert: "Booking ingestion failed to map." Requires manual intervention in the Front Desk UI to map the unrecognized OTA ID layout, then click "Retry Job".
- **`push_ari`**:
  - *Failure*: Rate Limit (HTTP 429), Channel Timeout (HTTP 504).
  - *Retry*: Fast Linear (5 attempts: 10s, 20s, 30s).
  - *Rule*: Pushes are idempotent. If a new push job for the same `(property, roomType, date)` is queued before the retry fires, the retry is discarded in favor of the fresh state.

---

## 22. Reconciliation Engine Logic

The Channel Manager maintains absolute parity between PMS Database and OTA Extranets. Webhooks can be lost, and sync jobs can fail. Reconciliation is a CRON job running every 6 hours per active connection.

### Logic Flow

1. **Fetch PMS State**: Query `reservations` for arrivals within `[today-7, today+90]`. Query `availability` engine for same window.
2. **Fetch OTA State**: Call `fetchReservations()` and `fetchAvailability()` on the `ChannelAdapter`.
3. **Diffing Algorithm**:
   - Compare `confirmation_number` <-> `external_reservation_id`.
   - Mismatch `Not in PMS`: OTA has booking, PMS does not. ➝ **Action**: Emit `MISSING_BOOKING_CRITICAL`, force re-ingest.
   - Mismatch `Not in OTA`: PMS has active booking from channel, OTA lists as cancelled. ➝ **Action**: Emit `ORPHANED_BOOKING_WARNING`. Require manual Front Desk review. Do NOT auto-cancel.
   - Mismatch `ARI Drift`: PMS says 4 available, OTA says 2 available for a given date. ➝ **Action**: Emit `STALE_ARI_WARNING`, enqueue immediate `push_ari` priority job to overwrite the OTA.

*Data Structure output to `reconciliation_results` table tracks exactly how many discrepancies existed and their resolution.*
