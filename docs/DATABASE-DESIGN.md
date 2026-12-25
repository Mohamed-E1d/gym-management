# IRON HOUSE — Database Design
## PostgreSQL + Prisma — Baseline V1.0

> Approved baseline (2026-12-25). **Review this document before writing
> more code.** The preliminary `backend/prisma/schema.prisma` from the
> first scaffolding stage (users/members/plans/subscriptions/trainers/
> classes/bookings/payments) predates these requirements and must be
> revised to match this design before further implementation.

## 1. Principles

- **PostgreSQL** because gym data is relations + money + reports:
  member → membership → plan/payments; member → PT enrollment → trainer →
  sessions → commissions. Integrity must hold even under concurrent
  requests, so critical rules live in the database, not only in app code.
- **Prisma** is the ORM: tables and relations are declared once in
  `schema.prisma`; `prisma migrate` turns them into real tables;
  the generated client is used from TypeScript instead of hand-written SQL.
  Raw SQL is reserved for constraints Prisma cannot express (partial unique
  indexes, exclusion constraints) via migration SQL.
- Money is `Decimal`, never `Float`. IDs are UUIDs. Emails are unique.
  Every table has `created_at` / `updated_at`.
- Financial history is **append-only**: payments, refunds, commissions,
  payouts, and session-credit movements are never edited or deleted;
  corrections are new records.
- **Snapshots at purchase**: price, discount, session count, and commission
  rate are copied onto the enrollment/membership at purchase time, so later
  price changes never rewrite old transactions.
- Validity is checked by **dates and account status**, not status alone.

## 2. Tables (20)

### Identity & system
| Table | Purpose / key fields |
|---|---|
| `users` | One row per login for all roles: `id, name, email (unique), password_hash, role (ADMIN/TRAINER/MEMBER), status, assigned_trainer_id? (for members), created_at, updated_at` |
| `sessions` | Server-side sessions: `id, user_id, token_hash, expires_at, created_at, last_seen_at` |
| `password_reset_tokens` | `id, user_id, token_hash, expires_at (30 min), used_at?` |
| `audit_logs` | Sensitive actions: `id, actor_id, action, entity, entity_id, before?, after?, created_at` |
| `notifications` | In-app notifications: `id, user_id, type, title, body, is_read, entity?, entity_id?, created_at` |
| `gym_settings` | Single-row settings: gym name, currency, default commission %, cancellation window hours, etc. |

### Membership
| Table | Purpose / key fields |
|---|---|
| `membership_plans` | `id, name, price (Decimal), duration_days, is_active` — seed: 500 EGP/30d, 1,300/90d, 2,400/180d |
| `memberships` | `id, member_id, plan_id, start_date, end_date, status, price_snapshot, created_by_id` — a member has many memberships over time; a plan is used by many memberships |

Membership status: `PENDING_PAYMENT → ACTIVE → EXPIRED`, plus `CANCELLED`,
`SUSPENDED`. Activation requires payments totalling 100% of the snapshot
price. Renewal start = day after current active membership ends.

### Personal training
| Table | Purpose / key fields |
|---|---|
| `trainer_profiles` | 1-to-1 with a trainer `users` row: `user_id, specialization, experience_years, certifications, bio, session_price, max_active_clients, accepting_clients, commission_rate (default 40%)` |
| `pt_packages` | Package templates: `id, session_count (4/8/12), validity_days, discount_percent, duration_minutes (60), is_active` |
| `pt_enrollments` | A member's purchase: `id, member_id, trainer_id, package_id, purchased_sessions, session_price_snapshot, discount_snapshot, total_price, starts_at, ends_at, status` |
| `pt_sessions` | Booked sessions: `id, enrollment_id, member_id, trainer_id, start_at, end_at, status, cancel_reason?, commission_amount?` |
| `trainer_availability` | Weekly windows: `id, trainer_id, weekday, start_time, end_time` |
| `pt_session_credit_transactions` | Append-only credit ledger: `id, enrollment_id, delta (+purchase / −completion / −late-cancel / +refund…), reason, session_id?, created_by_id` |

PT enrollment status: `PENDING_PAYMENT, ACTIVE, EXPIRED, CANCELLED`.
PT session status: `BOOKED, COMPLETED, CANCELLED, LATE_CANCELLED, NO_SHOW`.

Remaining sessions = purchased − consumed, derived from the credit ledger
(booked-but-not-completed sessions do **not** consume credit).

### Money
| Table | Purpose / key fields |
|---|---|
| `payments` | `id, membership_id? , pt_enrollment_id?, amount (Decimal), method (CASH/CARD_POS/INSTAPAY/BANK_TRANSFER), status, paid_at, created_by_id, receipt_number (unique)` |
| `refunds` | `id, payment_id, amount, reason, created_by_id, created_at` — separate record, original untouched |
| `trainer_commissions` | Earned per completed session: `id, trainer_id, session_id (unique), amount, rate_snapshot, status (PENDING/PAID), payout_id?` |
| `trainer_payouts` | Settlement batches: `id, trainer_id, total_amount, method, paid_at, created_by_id` |
| `trainer_payout_items` | `id, payout_id, commission_id (unique)` — a commission can be paid once only |

### Attendance
| Table | Purpose / key fields |
|---|---|
| `attendance` | `id, member_id, check_in_at, check_out_at?, recorded_by_id` — gym entry only; independent from PT sessions |

Phase 2 additions (not in V1 schema): `trainer_time_off`,
`trainer_reviews`, workout plans, body measurements.

## 3. Relations (summary)

- User (member) 1—N memberships, attendance, PT enrollments, PT sessions,
  notifications.
- Membership plan 1—N memberships. Membership 1—N payments.
- Trainer profile 1—N PT enrollments, PT sessions, availability windows,
  commissions, payouts; a trainer is responsible for many members
  (`users.assigned_trainer_id`).
- PT package 1—N PT enrollments. PT enrollment 1—N PT sessions, credit
  transactions, payments.
- PT session 1—0..1 commission. Payout 1—N payout items → commissions.

## 4. Integrity rules enforced in PostgreSQL

1. **No trainer double-booking:** `EXCLUDE USING GIST` on
   `(trainer_id WITH =, tstzrange(start_at, end_at) WITH &&)` for sessions
   in `BOOKED` status.
2. **One open check-in per member:** partial unique index on
   `attendance(member_id) WHERE check_out_at IS NULL`.
3. **Payment links to exactly one service:** check constraint
   `(membership_id IS NULL) <> (pt_enrollment_id IS NULL)`.
4. **No duplicate commission:** unique `trainer_commissions.session_id`.
5. **No double payout:** unique `trainer_payout_items.commission_id`.
6. **Unique email, unique receipt number.**
7. Indexes on foreign keys and hot filters: `member_id`, `plan_id`,
   `status`, `end_date`, `trainer_id + start_at`, `paid_at`.

## 5. Transactional operations (service layer)

These run inside a single database transaction, re-checking rules under
lock so concurrent requests cannot break them:

- **Renewal + payment** together.
- **PT booking:** active paid membership + valid enrollment + remaining
  credit + trainer capacity + availability + no overlap.
- **Session completion:** status change + credit deduction + commission
  creation, atomically.
- **Late cancel / no-show:** status change + credit deduction.
- **Trainer capacity:** count active clients before accepting a new one.
- **Payout:** mark commissions paid + create payout + items, atomically.

## 6. Business rules encoded here

- No PT booking without active, fully paid gym membership and a valid PT
  package with remaining credit.
- Booking does not deduct; completion, late cancel (>12h rule inverted:
  cancel **more than 12 hours** before refunds the credit), and no-show
  deduct; trainer/admin cancellation refunds.
- Commission is created only on session completion, at the snapshotted
  rate (default 40%).
- Membership expiry pauses PT without deleting credit; no automatic freeze.
- Trainer change is admin-executed and audit-logged; history is preserved.
- Cancelling a membership/enrollment never deletes its financial records.

## 7. Migrations & backups

- All schema changes via Prisma migrations; raw-SQL constraints added in
  migration files so they are versioned with the schema.
- `pg_dump` backup weekly and before large migrations; restore is tested,
  backups are never committed to a public repo.
- Local development: Docker Compose PostgreSQL, or a free Neon/Supabase
  database. Production: Neon Free (see roadmap). Supabase/Neon are hosts
  for PostgreSQL, not a different database type.
