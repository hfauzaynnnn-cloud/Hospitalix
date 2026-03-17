# Hospitalix Engineering Specification — Part 1: Domain, Database & State

## 1. Complete Domain Model

The Hospitalix domain is structured around a multi-tenant hierarchy designed for property management, central reservations, and channel distribution. 

### Core Bounded Contexts
1. **Tenancy & Identity Context**: Manages Organization -> Property hierarchy, tenant boundaries, user identities, roles, and action-level permissions.
2. **Inventory & Rates Context**: Defines physical room topology (Building -> Floor -> Room Type -> Room), rate plans, pricing models, and restrictions (min LOS, CTA/CTD).
3. **Guest & Profile Context**: Maintains immutable guest records, company ledger accounts, and travel agent profiles.
4. **Operations Context (PMS)**: Manages reservations, stays (in-house lifecycle), room assignments, housekeeping, and front desk operations.
5. **Financial Context**: Manages folios, charge postings, payments, multi-method refunds, invoicing, night audit trial balances, and cashier shifts.
6. **Distribution Context (Channel Manager)**: Synchronizes Availability, Rates, and Inventory (ARI) with OTAs, ingests bookings, handles reconciliation, and normalizes payloads into canonical formats.

---

## 2. Full PostgreSQL Schema Design & 3. Table-by-Table Field Definitions & 4. Constraints/Indexes

### A. Tenant / Organization

#### `organizations` (Purpose: Root tenant entity)
- `id` (VARCHAR(36), PK): UUID v4 constraint.
- `name` (VARCHAR(100), NOT NULL).
- `slug` (VARCHAR(50), UNIQUE, NOT NULL): URL-friendly.
- `created_at` (TIMESTAMPTZ, DEFAULT NOW()).
- `updated_at` (TIMESTAMPTZ, DEFAULT NOW()).

#### `properties` (Purpose: Individual hotel/guesthouse)
- `id` (VARCHAR(36), PK).
- `organization_id` (VARCHAR(36), FK -> `organizations.id` CASCADE).
- `name` (VARCHAR(100), NOT NULL).
- `timezone` (VARCHAR(50), NOT NULL, DEFAULT 'UTC').
- `currency` (VARCHAR(3), NOT NULL, DEFAULT 'USD').
- `status` (ENUM('active', 'inactive', 'onboarding'), DEFAULT 'onboarding').
- **Indexes**: `idx_properties_org_id`

#### `property_settings` (Purpose: Tenant-specific rules)
- `property_id` (VARCHAR(36), PK, FK -> `properties.id`).
- `checkin_time` (TIME, DEFAULT '14:00:00').
- `checkout_time` (TIME, DEFAULT '11:00:00').
- `night_audit_time` (TIME, DEFAULT '03:00:00').
- `auto_assign_rooms` (BOOLEAN, DEFAULT FALSE).
- `allow_overbooking_pct` (DECIMAL(5,2), DEFAULT 0.00).
- `tax_inclusive_pricing` (BOOLEAN, DEFAULT FALSE).

#### `business_date_control` (Purpose: Night audit single source of truth)
- `property_id` (VARCHAR(36), PK, FK -> `properties.id`).
- `current_business_date` (DATE, NOT NULL).
- `audit_status` (ENUM('open', 'in_progress', 'closed'), DEFAULT 'open').
- `last_audit_run` (TIMESTAMPTZ).

### B. Users / Security

#### `users` (Purpose: Identity and authentication)
- `id` (VARCHAR(36), PK).
- `email` (VARCHAR(255), UNIQUE, NOT NULL).
- `password_hash` (VARCHAR(255), NULL): Soft constraint; null for SSO.
- `two_factor_secret` (VARCHAR(255), NULL).
- `is_2fa_enabled` (BOOLEAN, DEFAULT FALSE).
- `status` (ENUM('active', 'suspended', 'pending'), DEFAULT 'pending').
- **Indexes**: `idx_users_email`

#### `roles`
- `id` (VARCHAR(36), PK).
- `name` (VARCHAR(50), NOT NULL).
- `is_system` (BOOLEAN, DEFAULT FALSE).
- `organization_id` (VARCHAR(36), NULL, FK -> `organizations.id`).

#### `role_permissions`
- `role_id` (VARCHAR(36), PK/FK).
- `permission_key` (VARCHAR(100), PK).

#### `user_property_access` (Purpose: M2M mapping user to property with role)
- `user_id` (VARCHAR(36), PK/FK).
- `property_id` (VARCHAR(36), PK/FK).
- `role_id` (VARCHAR(36), FK).
- **Indexes**: `idx_user_access_prop`

### C. Inventory

#### `room_types`
- `id` (VARCHAR(36), PK).
- `property_id` (VARCHAR(36), FK -> `properties.id`).
- `code` (VARCHAR(20), NOT NULL): e.g., 'DLX'.
- `name` (VARCHAR(100), NOT NULL).
- `base_occupancy` (INT, DEFAULT 2).
- `max_occupancy` (INT, DEFAULT 2).
- `max_adults` (INT, DEFAULT 2).
- `max_children` (INT, DEFAULT 1).
- `is_active` (BOOLEAN, DEFAULT TRUE).
- **Unique**: `(property_id, code)`

#### `rooms` (Purpose: Physical units)
- `id` (VARCHAR(36), PK).
- `property_id` (VARCHAR(36), FK).
- `room_type_id` (VARCHAR(36), FK).
- `number` (VARCHAR(20), NOT NULL).
- `floor` (VARCHAR(20), NULL).
- `status` (ENUM('clean', 'dirty', 'inspected', 'pickup', 'oos', 'ooa')).
- **Unique**: `(property_id, number)`

#### `room_blocks` (Purpose: Maintenance & OOS)
- `id` (VARCHAR(36), PK).
- `room_id` (VARCHAR(36), FK).
- `start_date` (DATE, NOT NULL).
- `end_date` (DATE, NOT NULL).
- `block_type` (ENUM('maintenance', 'out_of_order', 'out_of_inventory')).
- `reason` (TEXT, NULL).
- **Check**: `end_date >= start_date`
- **Audit**: Prevents double-booking physically broken rooms.

### D. Reservations / Stays

#### `reservations`
- `id` (VARCHAR(36), PK).
- `property_id` (VARCHAR(36), FK).
- `confirmation_number` (VARCHAR(50), UNIQUE, NOT NULL).
- `guest_id` (VARCHAR(36), FK).
- `status` (ENUM('new', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'no_show', 'tentative')).
- `arrival_date` (DATE, NOT NULL).
- `departure_date` (DATE, NOT NULL).
- `booked_at` (TIMESTAMPTZ, NOT NULL).
- `source` (ENUM('direct', 'ota', 'walk_in', 'b2b')).
- `channel_id` (VARCHAR(36), NULL, FK).
- `external_reference` (VARCHAR(100), NULL).
- **Indexes**: `idx_res_dates (property_id, arrival_date, departure_date)`
- **Check**: `departure_date > arrival_date`

#### `reservation_rooms` (Purpose: Multi-room itineraries)
- `id` (VARCHAR(36), PK).
- `reservation_id` (VARCHAR(36), FK CASCADE).
- `room_type_id` (VARCHAR(36), FK).
- `room_id` (VARCHAR(36), NULL, FK): Physical assignment.
- `adults` (INT, NOT NULL).
- `children` (INT, NOT NULL).
- `total_amount` (DECIMAL(12,2), NOT NULL).
- `currency` (VARCHAR(3), NOT NULL).

#### `reservation_daily_rates`
- `id` (VARCHAR(36), PK).
- `reservation_room_id` (VARCHAR(36), FK CASCADE).
- `date` (DATE, NOT NULL).
- `rate_amount` (DECIMAL(12,2), NOT NULL).
- `rate_plan_id` (VARCHAR(36), FK).
- **Indexes**: `idx_daily_rates (date, reservation_room_id)`

### E. Finance

#### `folios` 
- `id` (VARCHAR(36), PK).
- `reservation_id` (VARCHAR(36), FK CASCADE).
- `status` (ENUM('open', 'settled', 'void')).
- `balance` (DECIMAL(12,2), DEFAULT 0.00).

#### `folio_postings` (Purpose: Financial ledgers)
- `id` (VARCHAR(36), PK).
- `folio_id` (VARCHAR(36), FK).
- `type` (ENUM('charge', 'payment', 'refund', 'adjustment')).
- `code` (VARCHAR(50), NOT NULL): e.g., 'ROOM_RATE', 'TAX', 'CASH', 'VISA'.
- `amount` (DECIMAL(12,2), NOT NULL): Positive for charges, negative for payments.
- `reference` (VARCHAR(255), NULL).
- `is_void` (BOOLEAN, DEFAULT FALSE).
- `voided_by` (VARCHAR(36), NULL).
- `posted_at` (TIMESTAMPTZ, DEFAULT NOW()).
- `business_date` (DATE, NOT NULL): Extremely strictly bound to Night Audit context.
- **Indexes**: `idx_postings_business_date`

### F. Channel Manager

#### `channels`
- `id` (VARCHAR(36), PK).
- `property_id` (VARCHAR(36), FK).
- `channel_code` (ENUM('BOOKING_COM', 'EXPEDIA', 'AGODA', 'AIRBNB')).
- `status` (ENUM('active', 'inactive', 'error')).
- `credentials_encrypted` (TEXT).

#### `channel_room_mappings`
- `channel_id` (VARCHAR(36), FK).
- `internal_room_type_id` (VARCHAR(36), FK).
- `external_room_id` (VARCHAR(100), NOT NULL).
- `push_ari` (BOOLEAN, DEFAULT TRUE).
- **PK**: `(channel_id, internal_room_type_id)`

---

## 5. Enums and Status Definitions

### `reservation_status`
- `new`: Initial creation state, no confirmation sent.
- `tentative`: Hold placed on inventory, awaiting payment/guarantee.
- `confirmed`: Fully guaranteed booking. (Valid from new/tentative)
- `checked_in`: Guest is physically in-house. (Valid from confirmed only on or after arrival date).
- `checked_out`: Stay completed, folio settled. (Valid from checked_in only).
- `cancelled`: Cancelled before arrival. Retains history, releases inventory. (Valid from new/tentative/confirmed).
- `no_show`: Failed to arrive on `arrival_date`, night audit processed. Retains 1-night penalty charge. (Valid from confirmed).

### `posting_type`
- `charge`: Increases folio balance (e.g., Room Rate, Mini Bar).
- `payment`: Decreases folio balance (e.g., Cash, Visa).
- `refund`: Increases folio balance (return of payment to guest).
- `adjustment`: Modifies a charge usually post-audit, tightly controlled permission.

### `sync_direction`
- `push`: Hospitalix -> OTA (e.g., ARI update).
- `pull`: OTA -> Hospitalix (e.g., Booking retrieval).

---

## 6. Domain Rules and Invariants

1. **Inventory Conservation**: `Sum(Available) + Sum(Blocked) + Sum(Confirmed/Checked-In) = Total Physical Rooms`. Must hold true for every `business_date` and `room_type`. Stored mathematically, reconciliation jobs run nightly.
2. **Post-Audit Immutability**: No `folio_posting` can be modified or voided once its `business_date` has been closed by the Night Audit. Corrections require an `adjustment` posting in the *current* open business date.
3. **Double Assignment Guard**: A physical `room_id` cannot be assigned to two `checked_in` reservations on an overlapping `business_date`. DB constraint via advisory locks during check-in execution.
4. **Checkout Blockers**: A reservation cannot transition to `checked_out` if `folio.balance != 0.00`. Soft-checkout features will leave the folio status as `open` but reservation as `checked_out`.
5. **Idempotency Rule**: All incoming OTA webhooks must specify a `CHANNEL:externalId:revision` key. If a payload arrives with an exact key already processed, return 200 OK instantly and drop the payload.

---

## 7-13. State Machines

### 7. Reservation Lifecycle State Machine
- **State: CONFIRMED**
  - Event `CHECK_IN` ➝ Guards: `business_date == arrival_date`, `room_id != null`, `room.status == clean|inspected` ➝ Action: Update status, emit `stay.checked_in`.
  - Event `CANCEL` ➝ Guards: `balance >= 0` ➝ Action: Update status, release inventory, emit `reservation.cancelled`.
  - Event `NIGHT_AUDIT_NO_SHOW` ➝ Guards: `business_date > arrival_date` ➝ Action: Update status, post no-show fee, emit `reservation.no_show`.

### 9. Folio Lifecycle State Machine
- **State: OPEN**
  - Event `POST_CHARGE` ➝ Guards: `reservation.status != cancelled` ➝ Action: Add posting, increment balance.
  - Event `POST_PAYMENT` ➝ Guards: `amount > 0` ➝ Action: Add posting, decrement balance.
  - Event `SETTLE` ➝ Guards: `balance == 0` ➝ Action: Transition status to `SETTLED`, lock folio.

### 11. Housekeeping Lifecycle State Machine
- **State: DIRTY**
  - Event `CLEAN_ROOM` ➝ Action: Status ➝ `CLEAN`.
- **State: CLEAN**
  - Event `GUEST_CHECK_IN` ➝ Action: Status ➝ `OCCUPIED_CLEAN`.
  - Event `INSPECT` ➝ Action: Status ➝ `INSPECTED`.
- **State: OCCUPIED_CLEAN**
  - Event `NIGHT_AUDIT_ROLLOVER` ➝ Action: Status ➝ `DIRTY`.

### 13. Channel Sync Job State Machine
- **State: PENDING**
  - Event `PROCESS` ➝ Action: Status ➝ `PROCESSING`, acquire lock via BullMQ.
- **State: PROCESSING**
  - Event `SUCCESS` ➝ Action: Status ➝ `COMPLETED`, update `last_sync_time`.
  - Event `FAIL_RETRYABLE` ➝ Guards: `attempts < max` ➝ Action: Status ➝ `PENDING`, schedule exponential backoff.
  - Event `FAIL_FATAL` ➝ Guards: e.g., Invalid auth ➝ Action: Status ➝ `FAILED`, fire admin alert.

---

## 14. Role and Permission Matrix

Hospitalix implements Action-Level, RBAC guarding.

**Roles:** `SUPER_ADMIN`, `PROPERTY_ADMIN`, `FRONT_DESK`, `REVENUE_MANAGER`, `HOUSEKEEPING`

**Permission Mapping:**
- `reservation.override_rate`: Requires `REVENUE_MANAGER` or `PROPERTY_ADMIN`. High-risk audit trail triggered.
- `folio.void_posting`: Requires `PROPERTY_ADMIN`. Must include reason string.
- `room.mark_oos`: Requires `HOUSEKEEPING` or `FRONT_DESK`. Audit tracking on `room_blocks` table.
- `channel.publish_ari`: Requires `REVENUE_MANAGER`. Modifies external state.
- `night_audit.execute`: Requires `FRONT_DESK` or `PROPERTY_ADMIN`. Exclusive lock on the entire property during execution.

---

## 15. Audit Log and Event Model

Every write mutation executing via the NestJS API passes through `AuditService`.

**Payload Shape for `domain_events` Table**:
```json
{
  "id": "uuid",
  "actor_id": "uuid (user or system)",
  "property_id": "uuid",
  "action": "FOLIO_POSTING_VOIDED",
  "entity_type": "folio_posting",
  "entity_id": "uuid",
  "before_state": { "is_void": false },
  "after_state": { "is_void": true, "void_reason": "Guest dispute" },
  "ip_address": "192.168.1.1",
  "created_at": "ISO8601"
}
```
**Integration Events (BullMQ pub/sub)**:
- `booking.imported`: Triggered by Channel adapter. Consumed by Notifications module (email) and Reports module (metrics).
- `inventory.changed`: Triggered by Check-in, Checkout, Cancel, modification. Consumed by `ChannelSyncService` to instantly trigger ARI Push to all mapped OTAs.
