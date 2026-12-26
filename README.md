# IRON HOUSE — Gym Management System

*Train Strong. Live Better.*

**Live site:** https://gym-management-delta-tan.vercel.app

A full-stack management system for a single gym in Egypt (EGP, Africa/Cairo):
members, memberships, personal training, group classes, attendance (manual
and QR), manual and online (sandbox) payments, trainer commissions and
payouts, reports, and an audit trail. The whole interface works in English
(LTR) and Arabic (RTL), with dates shown as DD/MM/YYYY.

The core idea, modelled on global gym systems: **gym membership and personal
training are two separate, linked products.** A member trains on their own with
a membership, and may optionally add a personal-training session package
(4 / 8 / 12 sessions) with a specific coach at extra cost. PT cannot be used
without an active, fully paid membership.

![IRON HOUSE home page](https://gym-management-delta-tan.vercel.app/images/readme-home.jpg)

![Personal training page](https://gym-management-delta-tan.vercel.app/images/readme-pt.jpg)

## Features by role

**Public site**
- Home, membership plans, personal training, trainers and group classes,
  with live prices, class capacity and spots left.
- Sign up, choose a plan and pay online (sandbox checkout) — the membership
  activates only after the payment completes.

**Admin / reception**
- Dashboard with today's cash, who is inside the gym right now, active
  members and memberships expiring this week (with call / WhatsApp links).
- One reception screen: add a member, pick a plan and record the payment in
  a single step. Renewals record money, method and receipt together.
- Members, memberships, trainers, PT packages and enrollments, group
  classes with capacity and waitlist, attendance by QR scan or manual code.
- Payments and refunds (with a final review before a refund runs), trainer
  commissions and payouts, reports with day closing and a breakdown by
  payment method, settings and a full audit log of sensitive actions.

**Trainer**
- Assigned clients, weekly availability, session schedule, completing /
  no-show / cancelling sessions, and earnings from commissions.

**Member**
- Membership status and days left, entry QR code with a manual code beside
  it for reception desks without a scanner, PT sessions available / booked /
  used, class booking with cancellation, payments and receipts, renewal.

Business rules that hold everywhere: a membership activates only when it is
100% paid; a PT session is deducted on completion, late cancellation
(under 12 hours) or no-show — cancelling earlier returns the credit; trainer
commission is created only when a session completes and can never be paid
twice; an expired or suspended member cannot check in, and every refusal
says exactly why.

## Architecture

```
Browser ──► Next.js frontend (Vercel)
              │  /api/* rewrite, same-origin session cookies
              ▼
            Express API /api/v1 (Vercel, separate project)
              │  Prisma ORM, transactions + DB constraints
              ▼
            PostgreSQL (Neon, Frankfurt)
```

- The frontend never talks to the database. It calls the REST API through a
  Next.js rewrite, so the session cookie stays same-origin.
- The backend is a modular monolith: routes per role (public / admin /
  trainer / member), business rules in services, fixed error codes.
- Rules that must never break live in PostgreSQL itself, not only in code:
  no overlapping trainer sessions (exclusion constraint), one open check-in
  per member (partial unique index), a payment linked to exactly one
  service (check constraint), no duplicate commission or payout.

## Stack — and why

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js + TypeScript, Tailwind CSS, shadcn/ui-style components | Fast dashboards, one design system (light + dark, Arabic RTL + English LTR) |
| Backend | Node.js + Express + TypeScript, REST `/api/v1` | Modular monolith; business logic separated from routes |
| Database | PostgreSQL via Prisma ORM | Money + relations + reports = SQL territory; constraints and transactions keep rules true under concurrency |
| Auth | Server-side sessions, HttpOnly cookies + CSRF | Safer than JWT in localStorage; sessions can be revoked instantly |
| Validation | Zod on front and back | One validation language everywhere |
| Tests | Vitest + Supertest against a real PostgreSQL | Constraints and transactions are exercised for real, not mocked |
| Hosting (live, free) | Vercel (frontend + backend API), Neon (PostgreSQL) | Free tiers only, no card required |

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

62 tests: pure business rules (pricing, commission, 12-hour cancellation,
renewal, expiry) and API integration (auth/CSRF/RBAC, partial-payment
activation, attendance rules, full PT cycle to commission and payout,
double-booking, capacity, ownership, public signup, sandbox
checkout/webhook HMAC + idempotency, email outbox, renewal reminders,
QR scan, class waitlist promotion, freeze/transfer/family/installments,
PT slots, audit trail, honest forgot-password delivery status, member
personal-data purge, aggregated revenue/class reports, concurrent-payment
and refund guards).

## Project structure

```
frontend/   Next.js app — public site, admin/trainer/member dashboards
backend/    Express API — modules per role, services for business rules
docs/       Approved baseline: PRD, DATABASE-DESIGN, API-CONTRACT,
            DESIGN-SYSTEM, SECURITY-AND-TESTING, IMPLEMENTATION-ROADMAP
```

## Status

Live in production on free tiers: frontend and backend API on Vercel,
PostgreSQL on Neon (Frankfurt), migrations applied and seed data in place.
Verified on the live site end to end — signup to sandbox payment to
activated membership to QR check-in, PT booking with the 12-hour
cancellation rule, renewal stacking, suspended/expired refusals with
specific reasons — in both English and Arabic (RTL).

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

Not yet: a real payment gateway (Paymob/Fawry merchant account), a verified
Resend sender for live email, and automated WhatsApp (WhatsApp Business
API) — see the roadmap phases in `docs/IMPLEMENTATION-ROADMAP.md`.
