# IRON HOUSE — Gym Management System

*Train Strong. Live Better.*

A full-stack management system for a single gym in Egypt (EGP, Africa/Cairo):
members, memberships, personal training, attendance, manual payments, trainer
commissions and payouts, reports, and an audit trail.

The core idea, modelled on global gym systems: **gym membership and personal
training are two separate, linked products.** A member trains on their own with
a membership, and may optionally add a personal-training session package
(4 / 8 / 12 sessions) with a specific coach at extra cost. PT cannot be used
without an active, fully paid membership.

## Stack — and why

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js + TypeScript, Tailwind CSS, shadcn/ui-style components | Fast dashboards, one design system (light + dark) |
| Backend | Node.js + Express + TypeScript, REST `/api/v1` | Modular monolith; business logic separated from routes |
| Database | PostgreSQL via Prisma ORM | Money + relations + reports = SQL territory; constraints and transactions keep rules true under concurrency |
| Auth | Server-side sessions, HttpOnly cookies + CSRF | Safer than JWT in localStorage; sessions can be revoked instantly |
| Validation | Zod on front and back | One validation language everywhere |
| Tests | Vitest + Supertest against a real PostgreSQL | Constraints and transactions are exercised for real, not mocked |
| Hosting (planned, free) | Vercel (front), Render (back), Neon (PostgreSQL) | Free tiers only |

Requirements live in [`docs/`](docs/) — PRD, database design, API contract,
design system, security & testing, roadmap. Changes go to the docs first.

## Demo accounts

After seeding (demo data only, clearly labelled):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@ironhouse.local` | `Demo123!` |
| Trainer | `trainer@ironhouse.local` | `Demo123!` |
| Member | `member@ironhouse.local` | `Demo123!` |

Seed data: 1 admin, 3 trainers, 15 members, plans 500 / 1,300 / 2,400 EGP,
PT packages 4 / 8 / 12 sessions, active and expired memberships, attendance,
payments, a PT enrollment with a completed session and commission.

## Run locally

Prerequisites: Node.js 20+, PostgreSQL (Docker Compose file included, or any
local/hosted PostgreSQL — Neon/Supabase are hosts for PostgreSQL, not a
different database type).

```bash
# 1) Database
docker compose up -d

# 2) Backend — http://localhost:4000
cd backend
cp .env.example .env        # set DATABASE_URL
npm install
npx prisma migrate dev      # create the 20 tables + raw-SQL constraints
npm run db:seed
npm run dev

# 3) Frontend — http://localhost:3000
cd ../frontend
npm install
npm run dev
```

The frontend proxies `/api/*` to the backend (Next.js rewrite) so session
cookies stay same-origin.

## Tests

```bash
# create a separate test database once, apply migrations, then:
cd backend
DATABASE_URL="postgresql://gym:gym@localhost:5432/gym_test?schema=public" npx prisma migrate deploy
npm test
```

20 tests: pure business rules (pricing, commission, 12-hour cancellation,
renewal, expiry) and API integration (auth/CSRF/RBAC, partial-payment
activation, attendance rules, full PT cycle to commission and payout,
double-booking, capacity, ownership).

## Project structure

```
frontend/   Next.js app — public site, admin/trainer/member dashboards
backend/    Express API — modules per role, services for business rules
docs/       Approved baseline: PRD, DATABASE-DESIGN, API-CONTRACT,
            DESIGN-SYSTEM, SECURITY-AND-TESTING, IMPLEMENTATION-ROADMAP
```

## Status

Implemented and verified locally: 20-table schema with database-level
constraints (no trainer double-booking, one open check-in, payment links to
exactly one service), server-side session auth with CSRF and RBAC + ownership,
membership/PT/attendance/payment/commission/payout flows, public site and
role dashboards in the IRON HOUSE design system (light + dark).

Not yet: production deployment (free-tier accounts to be created), online
payments, email notifications, QR attendance, Arabic/RTL — see the roadmap
phases in `docs/IMPLEMENTATION-ROADMAP.md`.
