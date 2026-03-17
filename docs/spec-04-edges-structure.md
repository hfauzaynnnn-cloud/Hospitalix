# Hospitalix Engineering Specification — Part 4: Edge Cases, Structure & Roadmap

## 34. Invoicing & 35. Company Billing

### Invoices
An Invoice is an immutable snapshot of folios. Once generated, an `Invoice` cannot be modified.
- **Trigger**: Settle a folio or partially generate an invoice for a specific window.
- **Rules**: Must contain a contiguous serial identifier (e.g., `INV-2026-0001`). If voided, it leaves a gap marked 'VOIDED' in the ledger for tax compliance.

### Company / Travel Agent (B2B) Billing
- Direct billing routes postings from a `Guest Folio` to a `Company Folio` automatically.
- E.g., Room + Tax routed to IBM corporate account. Minibar routed to Guest's Visa.

---

## 36. Edge-Case Catalog

The following edge-cases map to the robust testing matrix of Hospitalix.

1. **Unmapped OTA Room Type**: Airbnb sends a booking for a newly created listing that isn't mapped in Hospitalix.
   - *Logic*: Webhook payload marked as `FAILED`. Booking drops into a "Resolution Center" queue. Front Desk maps the room manually, then clicks "Process Pending", resuming the canonical transform.
2. **Duplicate OTA Booking**: An OTA retry mechanism fires the same webhook twice due to network delay.
   - *Logic*: Both hit DB check simultaneously. The first acquires a Row-level lock. Second transaction waits. First commits. Second proceeds, sees `idempotency_key` exists, returns `200 OK` (Ack), and skips processing.
3. **Late Virtual Card Details**: Booking.com syncs a reservation, but VCC isn't activated until Check-in date.
   - *Logic*: Core reservation syncs immediately. A delayed cron job re-fetches the VCC strictly on `arrival_date`, decrypts it, and injects into the token vault.
4. **Guest Extends but Inventory Full**: Guest checked-in to DLX room 101 wants another night. DLX rooms are 100% booked tomorrow.
   - *Logic*: UI blocks extension. Overrides require `SUPER_ADMIN` or `REVENUE_MANAGER`. Force-extension kicks tomorrow's DLX arrival into an "Overbooked" queue requiring room reassignment.
5. **Night Audit Crash Mid-Run**: DB restarts during Night Audit.
   - *Logic*: The `business_date_control` is locked. Rerunning Night Audit identifies processed vs unprocessed reservations. It resumes the loop exactly where it failed.

---

## 37. Error Catalog

| Code | Meaning | HTTP Status | Retryable | Resolution |
|---|---|---|---|---|
| `AUTH_001` | Token Missing/Expired | 401 | No | Re-auth via `AuthModule`. |
| `RES_005` | Insufficient Allocatable Inventory | 409 | No | Refresh `/api/v1/availability`. |
| `RES_012` | Cannot Cancel Checked-In Stay | 422 | No | Use "Checkout" workflow, not "Cancel". |
| `CHAN_003` | OTA Authentication Failed | 401 | No | Wait for Admin to update `channel_credentials`. |
| `CHAN_050` | Ratelimit via Expedia | 429 | Yes | `SyncJobService` backs off 2x linearly. |
| `FOL_009` | Cannot Post to Closed Folio | 403 | No | Target the active `business_date`. |

---

## 38. Folder / File Structure

Exact monorepo layout (pnpm workspaces):

```text
hospitalix/
├── apps/
│   ├── web/ (Next.js 14 Frontend)
│   │   ├── src/app/ (Routing)
│   │   ├── src/components/ (React Context + Zustand)
│   │   ├── src/lib/api-client/ (Axios + SWR)
│   │   └── package.json
│   └── api/ (NestJS 10 Backend)
│       ├── src/main.ts
│       ├── src/modules/
│       │   ├── auth/
│       │   ├── reservations/
│       │   ├── night-audit/
│       │   ├── folios/
│       │   ├── channels/
│       │   └── ...
│       ├── src/common/ (Filters, Guards, Interceptors)
│       └── package.json
├── packages/
│   ├── prisma/
│   │   ├── schema.prisma (60+ exact tables)
│   │   ├── seed.ts
│   │   └── package.json
│   ├── channel-adapters/ (The Connector Framework)
│   │   ├── src/interfaces/channel-adapter.interface.ts
│   │   ├── src/connectors/booking-com/
│   │   ├── src/connectors/expedia/
│   │   ├── src/connectors/agoda/
│   │   └── src/connectors/airbnb/
│   ├── types/ (Shared interfaces/DTOs)
│   ├── utils/ (Date Math, Formatting libs)
│   └── ui-kit/ (Radix + Tailwind primitives if extracted)
├── docker/
│   ├── postgres/init.sql
│   └── Dockerfile
├── docker-compose.yml
├── pnpm-workspace.yaml
└── turbo.json
```

---

## 39. Implementation Roadmap by Milestones

**Milestone 1: Core Tenancy & Setup**
- Goal: Create `API`, DB Schema, UUID generation, Property resolution logic.
- Modules: `AuthModule`, `TenantModule`.
- Accept: Login works, token resolves `X-Property-Id`.

**Milestone 2: Inventory & Rates Foundation**
- Goal: Build physical room topology and pricing capabilities.
- Modules: `InventoryModule`, `RatesModule`.
- Accept: Can query 14-day grid and manually change rates/availability limits.

**Milestone 3: PMS Booking Engine**
- Goal: Create reservations, process check-ins, process check-outs.
- Modules: `ReservationsModule`, `HousekeepingModule`.
- Accept: Guest can move through full `new -> confirmed -> checked_in -> checked_out` lifecycle.

**Milestone 4: FinOps & Night Audit**
- Goal: Folio ledger is mathematically sound.
- Modules: `FoliosModule`, `NightAuditModule`.
- Accept: Room/Tax posts automatically during 3 AM Night Audit. Balances can be captured via Stripe integration.

**Milestone 5: Channel Manager Connectivity**
- Goal: Live Booking.com syncing.
- Modules: `ChannelsModule`, `channel-adapters`.
- Accept: OTA reservation is mapped and pushed to DB. ARI changes push back instantly. Reconciliation CRON guarantees zero drift.

---

## 40. Testing Matrix

| Test Type | Module | Approach |
|---|---|---|
| **Domain Unit** | `RatesModule` | Jest: Guarantee rules matrix (occupancy + promos + manual) resolves to exact integer. |
| **Idempotency** | `ChannelsModule` | Jest: Fire same Webhook payload 3x simultaneously. Assert `reservations.count === 1`. |
| **Integration** | `FoliosModule` | Testcontainers/Postgres: Validate that posting a charge increments balance, partial payment decrements, settlement locks folio. |
| **Simulation** | `Channel Adapters` | Nock: Intercept Expedia push XML, validate payload format against true XSD schemas. |
| **Concurrency** | `Reservations` | Artillery: 100 simultaneous bookings hitting an inventory of 2 rooms. Assert 2 bookings succeed, 98 gracefully return 409 Conflict. |
| **E2E UI** | Next.js Frontend | Playwright: Automate the visual tape chart drag-and-drop. Assert dates change on backend and screen redraws instantly via SWR. |

---
*End of Engineering Specification.*
