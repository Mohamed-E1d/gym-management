# IRON HOUSE — Gym Management System

*Train Strong. Live Better.*

A full-stack management system for a single gym in Egypt (EGP, Africa/Cairo):
members, memberships, personal training, group classes, attendance (manual
and QR), manual and online (sandbox) payments, trainer commissions and
payouts, reports, and an audit trail.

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

## Demo access

Demo access is available on request — no credentials are published in
this repository. The seed creates one admin, trainer, and member demo
account (plus extra demo trainers/members), but their passwords come
from environment variables at seed time: `ADMIN_PASSWORD` for the
admin and a different `DEMO_PASSWORD` for the trainer/member demo
accounts (12+ characters each). Re-running the seed rotates those
passwords and revokes the demo accounts' existing sessions.

Seed data: 1 admin, 3 trainers, 15 members, plans 500 / 1,300 / 2,400 EGP
plus a family plan, PT packages 4 / 8 / 12 sessions, active/expired/
expiring-soon/installment memberships, upcoming group classes (one full,
with a waitlist), attendance, payments, a PT enrollment with a completed
session and commission.

## Run locally

Prerequisites: Node.js 20+, PostgreSQL (Docker Compose file included, or any
local/hosted PostgreSQL — Neon/Supabase are hosts for PostgreSQL, not a
different database type).

```bash
# 1) Database
docker compose up -d

# 2) Backend — http://localhost:4000
cd backend
cp .env.example .env        # set DATABASE_URL, ADMIN_PASSWORD, DEMO_PASSWORD
npm install
npx prisma migrate dev      # create the 20 tables + raw-SQL constraints
npm run db:seed             # reads ADMIN_PASSWORD / DEMO_PASSWORD from .env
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

43 tests: pure business rules (pricing, commission, 12-hour cancellation,
renewal, expiry) and API integration (auth/CSRF/RBAC, partial-payment
activation, attendance rules, full PT cycle to commission and payout,
double-booking, capacity, ownership, public signup, sandbox
checkout/webhook HMAC + idempotency, email outbox, renewal reminders,
QR scan, class waitlist promotion, freeze/transfer/family/installments,
PT slots, audit trail, honest forgot-password delivery status, member
personal-data purge, aggregated revenue/class reports).

## Project structure

```
frontend/   Next.js app — public site, admin/trainer/member dashboards
backend/    Express API — modules per role, services for business rules
docs/       Approved baseline: PRD, DATABASE-DESIGN, API-CONTRACT,
            DESIGN-SYSTEM, SECURITY-AND-TESTING, IMPLEMENTATION-ROADMAP
```

## Status

Implemented and verified locally: database-level constraints (no trainer
double-booking, one open check-in, payment links to exactly one service),
server-side session auth with CSRF and RBAC + ownership, public member
signup, membership/PT/attendance/payment/commission/payout flows, group
classes with waitlist, QR check-in/out, membership freeze/transfer/family
plans/installments, renewal reminders with WhatsApp links, PT availability
slots, and an audit trail on sensitive actions. Display dates are
DD/MM/YYYY (Africa/Cairo).

The seed contains no real personal data — only the demo
`@ironhouse.local` accounts above and `010000000NN` placeholder phones.
An admin can purge a member's personal data with
`DELETE /api/v1/admin/members/:id`: hard delete when there is no real
financial history (sandbox payments don't count), otherwise anonymize
and suspend while keeping the financial records; sessions, reset
tokens, notifications and email-outbox rows for that member are always
removed. Forgot-password returns the actual delivery status
(`SENT` / `QUEUED_NO_PROVIDER` / `FAILED` / `NOT_SENT`) — it never
claims an email was sent when no provider is configured.

Online payment is a **sandbox**: checkout creates a PENDING payment and a
webhook (HMAC-signed when `PAYMENT_WEBHOOK_SECRET` is set) or the demo
simulate endpoint completes it through the same code path. A real
Paymob/Fawry integration needs a merchant account and its keys. Email goes
through Resend when `RESEND_API_KEY` is set; without it, messages are
stored in `email_outbox` as `QUEUED_NO_PROVIDER` — never claimed sent.
WhatsApp is `wa.me` renewal links for the admin to send manually, not
automated messaging. Sandbox simulate/unsigned webhooks are disabled in
production unless `SANDBOX_PAYMENTS_ENABLED=true` is set for a demo.

Not yet: production deployment (free-tier accounts to be created), real
payment gateway, verified Resend sender, automated WhatsApp, Arabic/RTL —
see the roadmap phases in `docs/IMPLEMENTATION-ROADMAP.md`.
