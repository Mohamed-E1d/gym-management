# IRON HOUSE — Gym Management System
## Product Requirements Document (PRD) — Baseline V1.0

> Status: **Approved by Mohamed on 2026-12-25.** This document is the
> implementation baseline. Changes to scope, business rules, or pricing
> models are made here first, then in code — not the other way around.
>
> Companion docs: `DATABASE-DESIGN.md`, `API-CONTRACT.md`,
> `DESIGN-SYSTEM.md`, `SECURITY-AND-TESTING.md`,
> `IMPLEMENTATION-ROADMAP.md`.

---

## 1. Product summary

**IRON HOUSE** — *"Train Strong. Live Better."*

A professional, full-stack management system for a **single gym in Egypt**
(currency **EGP**, timezone **Africa/Cairo**), built as a portfolio-grade,
market-ready product: a real gym could run its members, memberships,
personal training, attendance, payments, trainer commissions, and reports
on it.

The core product idea, modelled on global gym systems (e.g. Mindbody-style
operations):

> **Gym membership and personal training are two separate, linked products.**
> A member buys a Gym Membership to train on their own, and may optionally
> add a **Personal Training (PT) package** with a specific trainer at extra
> cost. Buying PT never renews the gym membership, and PT cannot be used
> without an active, fully paid gym membership.

## 2. Goals

1. Impress portfolio reviewers/clients with real business logic, not CRUD
   screens: expiry rules, booking conflicts, cancellation policy,
   commissions, partial payments, refunds, audit trail.
2. Learn and demonstrate: Next.js + TypeScript frontend, Node.js + Express
   backend, **PostgreSQL** (relations, constraints, transactions) via
   **Prisma**, authentication/authorization, testing, and free-tier
   deployment.
3. Stay on **free tiers only** — no paid subscription required at any stage.

Non-goals for V1.0: multi-branch/multi-gym SaaS, mobile app, online
payments, WhatsApp/SMS, AI recommendations (see §11).

## 3. Stack (decided)

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js + TypeScript, Tailwind CSS, shadcn/ui | Mohamed's strength; professional dashboard UI |
| Forms/validation | React Hook Form + Zod (front and back) | One validation language everywhere |
| Data fetching | TanStack Query | Caching, loading/error states |
| Backend | Node.js + Express + TypeScript, REST `/api/v1` | Already learned (NTI/Tammeni); focus new learning on PostgreSQL |
| Database | PostgreSQL via Prisma ORM | Money + relations + reports = SQL territory |
| Auth | Server-side sessions, HttpOnly cookies | Safer than JWT in localStorage (see SECURITY doc) |
| Architecture | Modular monolith, simple monorepo (`frontend/`, `backend/`) | No microservices; business logic separated from controllers |
| Hosting (free) | Vercel Hobby (front), Render Free (back), Neon Free (PostgreSQL), Cloudinary (images) | Zero cost; known limits documented in roadmap |

## 4. Users and roles

Accounts are **created by the admin only** — there is no public sign-up.

### 4.1 Admin
Full control: dashboard, members, trainers, membership plans, memberships,
PT packages, PT enrollments, sessions, attendance, payments, refunds,
commissions, payouts, reports, audit logs, settings. Creates/deactivates
trainer and member accounts, assigns/changes a member's trainer.

### 4.2 Trainer
Own dashboard only: assigned clients, own schedule/sessions (confirm
completion, mark no-show, request cancellation), own availability, own
earnings/commissions, own profile. **Cannot** edit memberships, record
payments, manage plans/trainers/accounts, edit own session balance or
commission rate, or see other trainers' clients.

### 4.3 Member
Own data only: profile, membership, PT (choose trainer/package, request
purchase, book/cancel/reschedule sessions), attendance history, payment
history. **Cannot** edit own membership, record own payments, check
themselves in (MVP), or see other members.

Every role sees only its own data. Role checks are enforced in the API
(RBAC + ownership checks in the service layer); hiding UI is never the
security mechanism. Unauthorized access returns `403`.

## 5. Functional requirements — MVP V1.0

### 5.1 Public site (no login)
- `/` Landing, `/plans`, `/personal-training`, `/trainers`,
  `/trainers/[id]`, `/privacy`, `/terms`.
- Pricing shown in two clear steps: gym membership plans first, then the
  optional personal-training add-on with trainers and packages — prices
  never mixed together.
- Trainer cards: specialization, experience, certifications, session price,
  availability/accepting-clients state.

### 5.2 Auth
- `/login`, forgot/reset/change password, unauthorized page.
- Password reset: hashed token, 30 minutes, single use, invalidates
  existing sessions. Rate limiting + lockout on login.

### 5.3 Memberships
- Plans (demo seed): **1 month 500 EGP, 3 months 1,300 EGP,
  6 months 2,400 EGP**. Prices live in data/settings, editable by admin
  without code changes.
- Member selects a plan → creates a request in `PENDING_PAYMENT`.
- **Partial payment is allowed, activation only after 100% is paid.**
- Renewal starts after the current active membership ends (no lost days).
- Expiry is computed from dates, not status alone. Dashboard surfaces
  active / expiring-soon / expired memberships.
- Membership expiry **pauses PT** (balance kept, no automatic freeze).

### 5.4 Personal training (the differentiator)
- Packages of **4 / 8 / 12 sessions**, 60 minutes each, bound to one
  specific trainer.
- Pricing: trainer's own session price × session count ×
  (1 − package discount). Price, discount, and commission are
  **snapshotted at purchase** — later price changes never rewrite history.
- Trainer capacity: `maxActiveClients` + `acceptingClients` flag; a full
  trainer cannot take new clients (enforced in a transaction).
- Weekly availability per trainer; booking only inside availability, with
  **no double-booking** (database-level exclusion constraint, see
  DATABASE-DESIGN).
- Booking requires: active paid gym membership + valid PT package +
  remaining balance. **Booking does not deduct; completion deducts.**
- Cancellation policy: cancel **> 12 hours** before → session refunded;
  late cancel / no-show → session deducted; trainer/admin cancel →
  session refunded.
- Unused sessions expire with the package (admin may extend exceptionally).
- Changing trainer: member requests, **admin executes**, history preserved.
- Trainer commission: default **40%**, configurable per trainer, earned
  **only when a session completes** (not at purchase). Admin sees
  commission ledger and records payouts/settlements.

### 5.5 Attendance
- Manual by admin in MVP: search by name/phone, check-in / check-out,
  "currently in gym" list. Server-side timestamps.
- Blocked for expired/suspended/unpaid memberships; duplicate open
  check-in blocked (database partial unique index).
- Gym attendance is fully independent from PT sessions.
- QR check-in (short-lived token) is Phase 2.

### 5.6 Payments
- **Manual recording by admin only**: Cash / Card-POS / InstaPay /
  Bank Transfer. Members never record their own payments.
- A payment links to exactly one of: a membership **or** a PT enrollment
  (database check constraint).
- Refunds (full/partial) are separate records; the original payment is
  never deleted or edited.
- Printable internal receipt with unique number (browser PDF; not a tax
  invoice).
- Online payment (Paymob sandbox + webhook + idempotency) is Phase 2.

### 5.7 Notifications
- In-app notifications in MVP: membership created / expiring / expired,
  PT purchased, session confirmed / cancelled / upcoming / completed,
  payment recorded, payout issued. Expiry alerts also on the dashboard.
- Email (Resend free tier) Phase 2; WhatsApp/SMS Phase 3. A notification
  provider interface keeps channels swappable.

### 5.8 Reports
- Admin: collected revenue (gross / refunds / net / outstanding),
  memberships, attendance, PT usage, trainer performance, commissions,
  payouts. Preset + custom date ranges; filter by trainer/plan/package/
  payment method.
- Trainer: own sessions, clients, commissions only. Member: own history.
- CSV export + printable receipt in MVP; XLSX/PDF and retention/growth
  analytics Phase 2.

### 5.9 Screens by role
- **Admin** `/admin`: dashboard, members, trainers, membership-plans,
  memberships, pt-packages, pt-enrollments, sessions, attendance,
  payments, commissions, payouts, reports, audit-logs, settings.
- **Trainer** `/trainer`: dashboard, clients, schedule, sessions,
  availability, earnings, profile.
- **Member** `/member`: dashboard, profile, membership, pt (+ trainers /
  packages / checkout / schedule / sessions), attendance, payments.
- Every list screen: loading / empty / error states, search, filters,
  server-side pagination. Responsive: mobile drawer + cards instead of
  wide tables.

## 6. Language and locale
- **English first** for all UI, plans, error messages, emails, README, and
  API docs. LTR, dates `DD/MM/YYYY`, currency EGP, timezone Africa/Cairo.
- No full i18n in MVP, but text lives in `messages/en.json`, CSS uses
  logical properties, numbers/dates use `Intl`, and labels are separated
  from enums — so Arabic + RTL can be added in Phase 2 with next-intl
  without breaking code.
- API returns stable error **codes**, not prose (see API-CONTRACT).

## 7. Design direction (summary)
Dark charcoal + orange identity, light theme default with dark mode from
V1, sidebar dashboard with KPI cards and data tables. Full tokens and
components in `DESIGN-SYSTEM.md`.

## 8. Seed / demo data
1 admin, 3 trainers, 15 members, 3 membership plans, 3 PT packages,
active and expired memberships, attendance, payments — plus one demo
account per role so a reviewer can log in as admin, trainer, and member.

## 9. Success criteria
- A reviewer can run the full cycle live: buy membership → choose trainer
  → buy PT package → book session → complete it → session deducted →
  trainer commission calculated → admin payout.
- Business rules in §5 are enforced by the backend and database, and
  covered by tests (see SECURITY-AND-TESTING).
- Deployed on free tiers with a public live link, screenshots, and a
  professional README; then added to Mohamed's portfolio with real
  screenshot and Live site / GitHub / Details buttons.

## 10. Decisions log (approved defaults)
| Decision | Value | Changeable later? |
|---|---|---|
| Gym name | IRON HOUSE (demo name) | Yes, branding/settings |
| Demo plan prices | 500 / 1,300 / 2,400 EGP | Yes, admin settings |
| Trainer commission | 40% default, per-trainer override | Yes, admin settings |
| Scope | Single gym | Multi-branch is Phase 3 |
| Account creation | Admin only | — |
| Language | English first, Arabic-ready structure | Arabic Phase 2 |

## 11. Roadmap phases (summary)
- **V1.0 MVP:** everything in §5.
- **Phase 2 (V1.5):** Arabic/i18n + RTL, Paymob online payment, email
  notifications, QR attendance, membership freeze, trainer reviews
  (1–5 stars, only after a completed session, one per session), workout
  plans, body-progress tracking, advanced reports, waitlist.
- **Phase 3 (V2.0):** WhatsApp/SMS, mobile app, multi-branch, group
  training, automatic renewal, multi-gym SaaS.

Full phase plan with acceptance criteria: `IMPLEMENTATION-ROADMAP.md`.
