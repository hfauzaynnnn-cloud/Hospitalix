# Hospitalix — Hospitality OS

> Production-grade, multi-tenant SaaS hospitality operating system  
> **PMS · CRS · Channel Manager · Booking Engine**

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router), Vanilla CSS |
| Backend API | NestJS 10, Passport JWT, BullMQ |
| Database | PostgreSQL 16 + Prisma ORM |
| Cache/Queue | Redis 7 |
| Monorepo | pnpm workspaces + Turborepo |
| Containers | Docker Compose |

---

## Project Structure

```
hospitalix/
├── apps/
│   ├── api/                  # NestJS REST API
│   │   └── src/
│   │       ├── modules/
│   │       │   ├── auth/         # JWT + Refresh + 2FA
│   │       │   ├── reservations/ # Full lifecycle
│   │       │   ├── checkin/      # Check-in / check-out
│   │       │   ├── folios/       # Billing & payments
│   │       │   ├── rates/        # Rate plans & ARI
│   │       │   ├── housekeeping/ # HK board
│   │       │   ├── channels/     # Channel manager
│   │       │   ├── night-audit/  # Night audit engine
│   │       │   ├── reporting/    # Analytics
│   │       │   └── audit/        # Audit log
│   │       └── common/           # Guards, filters, middleware
│   └── web/                  # Next.js frontend
│       └── src/app/
│           ├── dashboard/    # KPI dashboard
│           ├── tapechart/    # Room rack / tape chart
│           ├── arrivals/     # Arrivals list
│           ├── reservations/ # Reservation management
│           ├── folios/       # Folio & billing
│           ├── rates/        # Rate calendar
│           ├── housekeeping/ # HK board
│           └── channels/     # Channel manager UI
├── packages/
│   ├── prisma/               # Shared Prisma schema (60+ tables)
│   ├── types/                # Shared TypeScript types
│   └── channel-adapters/     # OTA connector package
│       └── src/connectors/
│           ├── booking-com/  # Booking.com skeleton
│           ├── expedia/      # Expedia skeleton
│           ├── agoda/        # Agoda skeleton
│           ├── airbnb/       # Airbnb skeleton
│           └── fake/         # Sandbox adapter (for testing)
└── docker/                   # PostgreSQL init scripts
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- pnpm 8+
- Docker Desktop

### 1. Clone and install

```bash
cd hospitalix
cp .env.example .env
pnpm install
```

### 2. Start infrastructure

```bash
docker compose up -d
```

This starts:
- **PostgreSQL** on port 5432
- **Redis** on port 6379
- **Redis Commander** UI on port 8081

### 3. Set up database

```bash
pnpm db:push      # Push Prisma schema to DB
pnpm db:seed      # Seed with demo property + users
```

### 4. Run the platform

```bash
pnpm dev          # Starts all apps concurrently
```

- **Frontend** → http://localhost:3000
- **API** → http://localhost:4000/api/v1
- **Swagger** → http://localhost:4000/api/docs

---

## Demo Credentials

| Role | Email | Password |
|---|---|---|
| Super Admin | admin@hospitalix.com | Admin@1234 |
| Front Desk | frontdesk@hospitalix.com | Admin@1234 |
| Revenue Manager | revenue@hospitalix.com | Admin@1234 |
| HK Manager | housekeeping@hospitalix.com | Admin@1234 |

---

## Key Features

### Multi-Tenancy
- Organization → Property hierarchy
- `X-Property-Id` header-based tenant resolution
- Tenant isolation at the `PrismaService` query level

### Authentication
- JWT access tokens (15min) + refresh tokens (7d)
- Session revocation on logout
- TOTP 2FA (QR code + speakeasy)
- RBAC with 12 roles and action-level permissions

### Reservations
- Full lifecycle: CONFIRMED → CHECKED_IN → CHECKED_OUT
- No-show, cancellation, reinstatement
- Confirmation number sequencing per property
- Immutable status history
- Multi-room reservations with daily rate breakdown

### Folio & Billing
- Multi-window folios per reservation
- Charge code posting with quantity + tax
- Posting void (with audit trail)
- Payment capture (multi-method)
- Partial/full refunds
- Auto-settle folio on payment
- Invoice generation with document sequence

### Channel Manager
- `ChannelAdapter` interface — plug-in any OTA
- Canonical reservation model (OTA-agnostic)
- Idempotency key: `CHANNEL:externalId`
- Booking.com, Expedia, Agoda, Airbnb skeletons
- FakeChannelAdapter for CI/testing with configurable scenarios
- Error queue with retry tracking (BullMQ)

### ARI Engine
- Push inventory, rates, restrictions per room type
- Stop sell, Min/Max LOS, CTA/CTD per date
- Rate calendar UI with 14-day grid

### Housekeeping
- HK board with room status tracking
- Task assignment to staff
- Priority levels (urgent/high/normal)
- Inspection workflow: dirty → clean → inspected

---

## Channel Adapter Notes

> **IMPORTANT**: OTA connectors require official partner program enrollment.
> 
> - **Booking.com** — Connectivity Partner Program
> - **Expedia** — Expedia Partner Solutions (EPS)
> - **Agoda** — YCS/Agoda supply partner API
> - **Airbnb** — Software Partner Program (OAuth2)

The `FakeChannelAdapter` can simulate any scenario for development and testing.

---

## Audit Trail

Every destructive or important action is written to `AuditLog`:
- `reservation.created/modified/cancelled`
- `folio.posting_added/voided`
- `folio.payment_posted/refund_issued`
- `reservation.checked_in/checked_out`
- `channel.ari_pushed/reservation_ingested`

---

## Phase Roadmap

| Phase | Scope |
|---|---|
| **1** (Current) | Auth, PMS, Reservations, Folios, HK |
| **2** | Channel Manager (live adapters), Rate Engine |
| **3** | Booking Engine (embeddable), Corporate profiles |
| **4** | Night Audit automation, Report builder |
| **5** | Analytics dashboard, Payments gateway integration |
