# IRON HOUSE — Security & Testing
## Baseline V1.0

> Approved baseline (2026-12-25). Security rules are requirements, not
> polish: the system holds member data and money records.

## 1. Authentication

- Accounts are created by the admin only; **no public registration**.
- Passwords hashed with **bcrypt** (Argon2 acceptable alternative);
  `password_hash` is never returned by any endpoint.
- **Server-side sessions** stored in PostgreSQL, delivered via
  `HttpOnly` + `Secure` + `SameSite=Lax` cookies, with CSRF protection on
  mutations. No JWT/session token in localStorage.
- Production frontend proxies `/api/*` to the backend (Vercel rewrite) so
  cookies are same-origin.
- Password reset: hashed token, 30-minute expiry, single use, invalidates
  all existing sessions. Forgot-password returns the actual delivery
  status (`SENT` / `QUEUED_NO_PROVIDER` / `FAILED` / `NOT_SENT`) and
  never claims an email was sent when no provider is configured — the
  member is told to contact the gym instead of waiting for an email that
  will not arrive. This reveals whether an email is registered, so the
  endpoint is rate-limited (5/hour/IP+email).
- Login rate limiting + temporary lockout after repeated failures.

## 2. Authorization

- **RBAC + ownership** in the backend service layer on every endpoint:
  role middleware (`authenticate`, `authorize`) plus data-ownership checks
  (trainer → own clients only; member identity from the session, never a
  client-sent ID). Frontend route guards/menus are UX, not security.
- Trainers cannot edit memberships, payments, plans, other trainers, own
  commission rate, or own session balances. Members cannot record
  payments, edit memberships, or check themselves in (MVP).
- Violations return `403` and are audit-logged where sensitive.

## 3. Input & API hardening

- Zod validation on frontend **and** backend; unknown fields rejected.
- Helmet headers, strict CORS (own frontend origin only), HTTPS everywhere
  in production.
- Parameterized queries only (Prisma); raw SQL limited to reviewed
  migration constraints.
- Money as `Decimal`; server recomputes all totals from snapshots —
  client-sent amounts are never trusted.
- Idempotency keys on payment recording (and Phase 2 webhooks).
- Secrets only in environment variables; nothing secret in
  `NEXT_PUBLIC_*` or in Git. `.env.example` documents names, never values.

## 4. Audit & data protection

- **Audit log** for sensitive actions: account creation/deactivation,
  trainer assignment/change, price/commission changes, payments, refunds,
  payouts, credit adjustments, session cancellations by staff.
- Financial records are append-only; refunds/corrections are new records.
- Backups: `pg_dump` weekly and before large migrations, restore tested,
  never committed to a public repository.
- Demo seed accounts use clearly-labelled demo credentials, documented in
  the README for reviewers, and are separate from any real data. The seed
  contains no real personal data (demo `@ironhouse.local` accounts and
  `010000000NN` placeholder phones only).
- **Member personal-data purge** (`DELETE /admin/members/:id`, admin +
  CSRF): hard-deletes members with no real financial history (sandbox
  payments excluded), anonymizes members with real payments/commissions
  while preserving the financial records, and in both cases removes
  sessions, reset tokens, notifications, `email_outbox` rows addressed
  to the member (they can contain live reset links), and personal data
  in prior audit payloads. The purge itself is audit-logged by mode only.

## 5. Testing strategy

| Layer | Tool | Scope |
|---|---|---|
| Unit | Vitest | Business logic: expiry, pricing, credit, commission, cancellation windows |
| Integration | Supertest | API + database: auth, RBAC/ownership, transactions, constraints |
| E2E | Playwright | 3 critical journeys (below) |

E2E journeys:
1. **Buy membership:** request plan → admin records payment → membership
   activates only at 100% paid.
2. **Full PT cycle:** choose trainer → buy package → book → complete →
   credit deducted → commission created → admin payout.
3. **Booking conflict:** overlapping booking for the same trainer is
   rejected.

### Critical business-logic tests (must all pass)
1. Expired membership blocks attendance check-in and PT booking.
2. Partial payment does not activate a membership; completing payment does.
3. Renewal starts after current membership end (no lost/overlapping days).
4. PT booking without remaining credit is rejected.
5. Booking does not deduct credit; completion deducts exactly one.
6. Cancel >12h refunds credit; late cancel and no-show deduct.
7. Trainer/admin cancellation refunds credit.
8. Overlapping trainer sessions are rejected (incl. concurrent requests).
9. Trainer at `maxActiveClients` cannot accept a new client.
10. Booking outside trainer availability is rejected.
11. Commission is created once, only on completion, at snapshot rate.
12. A commission cannot be paid out twice.
13. Payment linked to both/neither membership and PT enrollment is rejected.
14. Refund does not modify or delete the original payment.
15. Duplicate open check-in is rejected; check-out then check-in works.
16. Trainer cannot access another trainer's clients (`403`).
17. Member cannot access another member's data (`403`).
18. Concurrent booking of the last remaining credit succeeds only once.

## 6. Seed data for testing/demo
1 admin, 3 trainers, 15 members, 3 membership plans
(500 / 1,300 / 2,400 EGP), 3 PT packages (4/8/12 sessions), active and
expired memberships, attendance, payments, and one demo login per role.

## 7. Phase 2 security additions
Paymob webhook signature verification + idempotency, QR attendance tokens
(short-lived, single-use), email verification flows, expanded audit
retention, dependency/security scanning in CI.
