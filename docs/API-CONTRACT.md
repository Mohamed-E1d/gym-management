# IRON HOUSE — API Contract
## REST `/api/v1` — Baseline V1.0

> Approved baseline (2026-12-25). The frontend is built against this
> contract; the backend implements it exactly. Interactive docs:
> Swagger/OpenAPI generated from the backend.

## 1. Conventions

- Base path: `/api/v1`. JSON in/out. Dates ISO 8601 UTC in payloads;
  display timezone Africa/Cairo, format `DD/MM/YYYY` in the UI.
- Auth: server-side session cookie (`HttpOnly`, `Secure`,
  `SameSite=Lax`) + CSRF protection on mutations. No tokens in
  localStorage. In production the frontend proxies `/api/*` to the backend
  (Vercel rewrite) so cookies stay same-origin.
- Every endpoint declares its roles. Authorization = role check **plus**
  ownership check in the service layer (a trainer reaches only own
  clients; a member's identity comes from the session, never from a
  client-sent `memberId`).
- Validation: Zod schemas shared in spirit front/back; invalid input →
  `422` with per-field errors.
- Lists: server-side pagination `?page=&pageSize=`, search `?q=`, filters
  per resource; response `{ data: [...], page, pageSize, total }`.
- Errors: stable machine-readable codes, English messages for V1:
  ```json
  { "error": { "code": "MEMBERSHIP_EXPIRED", "message": "…" } }
  ```
- Status codes: `200/201` success, `400` bad request, `401`
  unauthenticated, `403` forbidden (role or ownership), `404` not found,
  `409` conflict (double booking, duplicate check-in, capacity full),
  `422` validation, `429` rate limited.
- Money fields are decimal strings/numbers with 2dp in EGP; never floats
  for computation server-side.
- Idempotency: payment recording and (Phase 2) payment webhooks accept an
  `Idempotency-Key` header; retries do not double-record.

## 2. Auth

| Method | Path | Roles | Notes |
|---|---|---|---|
| POST | `/auth/login` | public | Rate-limited, lockout after repeated failures |
| POST | `/auth/logout` | any | Invalidates session |
| GET | `/auth/me` | any | Current user + role |
| POST | `/auth/forgot-password` | public | Rate-limited (5/hour/IP+email). Returns the **actual** delivery status — `emailSent` + `emailDelivery.status` (`SENT` / `QUEUED_NO_PROVIDER` / `FAILED` / `NOT_SENT`), `providerConfigured`, and an explicit message. Never claims an email was sent when it was only stored in the outbox (no provider configured) or no account exists. Trade-off: this reveals whether an email is registered; the rate limit mitigates abuse, and honesty to the member was chosen over silent enumeration protection |
| POST | `/auth/reset-password` | public | Hashed token, 30 min, single use, kills sessions |
| POST | `/auth/change-password` | any | Requires current password |

No public registration endpoint. Accounts are created by admin (below).

## 3. Public

| Method | Path | Notes |
|---|---|---|
| GET | `/public/plans` | Active membership plans |
| GET | `/public/pt-packages` | Active PT package templates |
| GET | `/public/trainers` | Active trainers, accepting-clients flag |
| GET | `/public/trainers/:id` | Profile, session price, availability summary |

## 4. Admin

### Members & accounts
| Method | Path | Notes |
|---|---|---|
| GET/POST | `/admin/members` | List (search/filter/paginate) / create member account |
| GET/PATCH | `/admin/members/:id` | Detail / edit, suspend, reactivate |
| POST | `/admin/members/:id/assign-trainer` | Assign/change trainer (audit-logged) |
| DELETE | `/admin/members/:id` | Purge a member's personal data. Hard-deletes the account when there is no real financial history (sandbox payments don't count); otherwise anonymizes name/email/phone/DOB/QR/password and suspends the account while keeping financial records. Always deletes sessions, reset tokens, notifications and `email_outbox` rows for that email, scrubs prior audit payloads for the member, and audit-logs `MEMBER_PURGED` with the mode only (no personal data). Returns `{ ok, memberId, mode: DELETED \| ANONYMIZED }` |

### Trainers
| Method | Path | Notes |
|---|---|---|
| GET/POST | `/admin/trainers` | List / create trainer account + profile |
| GET/PATCH | `/admin/trainers/:id` | Edit profile, session price, capacity, commission rate, accepting flag |
| GET/PUT | `/admin/trainers/:id/availability` | Weekly availability windows |

### Memberships
| Method | Path | Notes |
|---|---|---|
| GET/POST | `/admin/membership-plans` | CRUD for plans (deactivate, never hard-delete used plans) |
| PATCH | `/admin/membership-plans/:id` | Price/duration edits affect new purchases only |
| GET/POST | `/admin/memberships` | List / create membership for a member |
| GET | `/admin/memberships/:id` | Detail incl. payments and balance |
| POST | `/admin/memberships/:id/renew` | Renewal starts after current end date |
| POST | `/admin/memberships/:id/cancel` | Keeps financial history |

### Personal training
| Method | Path | Notes |
|---|---|---|
| GET/POST/PATCH | `/admin/pt-packages[/:id]` | Package templates (4/8/12 sessions) |
| GET/POST | `/admin/pt-enrollments` | List / create enrollment for member+trainer |
| GET | `/admin/pt-enrollments/:id` | Credit ledger, sessions, payments |
| POST | `/admin/pt-enrollments/:id/extend` | Exceptional validity extension |
| GET | `/admin/pt-sessions` | All sessions, filter by trainer/member/date/status |
| POST | `/admin/pt-sessions/:id/cancel` | Admin cancel refunds the credit |

### Attendance
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/attendance` | History + currently-in-gym list |
| POST | `/admin/attendance/check-in` | Manual (dropdown) check-in. `409 ALREADY_CHECKED_IN` if already inside; `403 MEMBER_SUSPENDED` if the account is suspended (even if still inside); other `403/409` membership codes if invalid |
| POST | `/admin/attendance/scan` | QR/code scan `{ qrToken, direction?: AUTO\|CHECK_IN\|CHECK_OUT, confirmCheckOut? }`. Same codes as manual check-in: re-scanning a member who is already inside without an explicit check-out returns `409 ALREADY_CHECKED_IN` with `error.details.reason` = `DUPLICATE_SCAN_TOO_SOON` (inside the debounce window) or `CHECKOUT_CONFIRMATION_REQUIRED`, plus `details.member`, `details.currentlyIn`, `details.requiresConfirmation` and `details.confirmWith`. A suspended member returns `403 MEMBER_SUSPENDED` (explicit `CHECK_OUT` still lets them leave). Unknown code: `404 QR_NOT_RECOGNIZED` |
| POST | `/admin/attendance/:id/check-out` | Server timestamp |

### Money
| Method | Path | Notes |
|---|---|---|
| GET/POST | `/admin/payments` | List / record manual payment (Cash/Card-POS/InstaPay/Bank Transfer) against a membership **or** PT enrollment |
| GET | `/admin/payments/:id/receipt` | Printable receipt data, unique receipt number |
| POST | `/admin/payments/:id/refunds` | Full/partial refund as a new record |
| GET | `/admin/commissions` | Commission ledger, filter trainer/status/period |
| GET/POST | `/admin/payouts` | List / settle selected pending commissions atomically |

### Reports, audit, settings
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/reports/overview` | KPIs: members, active/expiring/expired, today's attendance, revenue |
| GET | `/admin/reports/revenue` | Gross / refunds / net / outstanding, period + filters |
| GET | `/admin/reports/memberships` · `/attendance` · `/pt` · `/trainers` | Per-area reports |
| GET | `/admin/reports/export.csv` | CSV export of the filtered report |
| GET | `/admin/audit-logs` | Sensitive-action trail |
| GET/PATCH | `/admin/settings` | Gym name, default commission %, cancellation window, etc. |

## 5. Trainer (own data only)

| Method | Path | Notes |
|---|---|---|
| GET | `/trainer/dashboard` | Today's sessions, active clients, pending commissions |
| GET | `/trainer/clients` · `/trainer/clients/:id` | Assigned clients only |
| GET | `/trainer/schedule` | Own sessions by day/week |
| POST | `/trainer/sessions/:id/complete` | Deducts credit + creates commission (transaction) |
| POST | `/trainer/sessions/:id/no-show` | Deducts credit |
| POST | `/trainer/sessions/:id/request-cancel` | Admin/trainer cancel refunds credit |
| GET/PUT | `/trainer/availability` | Own weekly windows |
| GET | `/trainer/earnings` | Commissions and payouts (read-only) |
| GET/PATCH | `/trainer/profile` | Bio/specialization; price & commission are admin-set |

## 6. Member (own data only)

| Method | Path | Notes |
|---|---|---|
| GET | `/member/dashboard` | Membership (with `effectiveStatus`), PT balance summary (below), next session |
| GET/PATCH | `/member/profile` | Limited editable fields |
| GET | `/member/membership` | Current + history |
| POST | `/member/membership/request` | Choose plan → `PENDING_PAYMENT` request |
| GET | `/member/pt` | Enrollments with PT credit summary (below) and expiry |
| GET | `/member/pt/trainers` · `/member/pt/trainers/:id` | Browse trainers and packages |
| POST | `/member/pt/request` | Choose trainer+package → `PENDING_PAYMENT` (admin records payment) |
| GET | `/member/pt/sessions` | Upcoming + history |
| POST | `/member/pt/sessions` | Book: validates membership, package, credit, capacity, availability, overlap → `409` on conflict |
| POST | `/member/pt/sessions/:id/cancel` | >12h refunds credit; ≤12h deducts |
| POST | `/member/pt/sessions/:id/reschedule` | Cancel+book rules applied atomically |
| GET | `/member/attendance` | Own history |
| GET | `/member/payments` | Own payment history + receipts |

## 7. Notifications

| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/notifications` | any | Own notifications, unread count |
| POST | `/notifications/:id/read` · `/notifications/read-all` | any | Mark read |

## 8. Key error codes

`UNAUTHENTICATED`, `FORBIDDEN`, `VALIDATION_ERROR`, `NOT_FOUND`,
`MEMBERSHIP_EXPIRED`, `MEMBERSHIP_NOT_PAID`, `PT_PACKAGE_EXPIRED`,
`PT_NO_CREDIT`, `TRAINER_FULL`, `TRAINER_NOT_ACCEPTING`,
`SESSION_CONFLICT`, `OUTSIDE_AVAILABILITY`, `ALREADY_CHECKED_IN`,
`ALREADY_CHECKED_OUT`, `NOT_CHECKED_IN`, `QR_NOT_RECOGNIZED`,
`MEMBER_SUSPENDED`, `NO_MEMBERSHIP`, `MEMBERSHIP_FROZEN`,
`MEMBERSHIP_SUSPENDED`, `MEMBERSHIP_CANCELLED`, `MEMBERSHIP_NOT_STARTED`,
`PAYMENT_TARGET_INVALID`, `RATE_LIMITED`.

Attendance scan sub-reasons ride in `error.details.reason`
(`DUPLICATE_SCAN_TOO_SOON`, `CHECKOUT_CONFIRMATION_REQUIRED`) under the
main `ALREADY_CHECKED_IN` code, so clients key messages off the main code.

**PT credit summary** (on `/member/pt`, `/member/dashboard`,
`/admin/pt-enrollments[/:id]`, `/admin/members/:id` enrollments,
`/trainer/clients[/:id]`, and booking/reschedule responses):
`remainingSessions` is the ledger balance — booking does **not** deduct;
deduction happens on completion or late-cancel/no-show. `upcomingBooked`
counts future `BOOKED` sessions. `availableSessions` (alias
`availableToBook`, same value) = `max(0, remainingSessions - upcomingBooked)`
and is what displays should show as bookable, so a 4-session package with
one upcoming booking reads 3 available, not 4/4.

**Membership `effectiveStatus`**: membership payloads carry the stored
`status` plus `effectiveStatus` derived from dates for `ACTIVE`/`EXPIRED`
rows (dates win: stored `EXPIRED` with a future end date is effectively
`ACTIVE`; stored `ACTIVE` past its end date is effectively `EXPIRED`;
future start is `NOT_STARTED`). Explicit states (`PENDING_PAYMENT`,
`FROZEN`, `SUSPENDED`, `CANCELLED`) are never overridden by dates.
Clients should display `effectiveStatus`.

## 9. Phase 2 additions (not V1)
Paymob checkout + webhook (idempotent), QR attendance token endpoint,
email notification triggers, trainer reviews, workout plans, Arabic
locale negotiation. Contracts for these are added here before building.
