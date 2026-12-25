# IRON HOUSE — Implementation Roadmap
## Baseline V1.0

> Approved baseline (2026-12-25). Order of work follows Mohamed's rule:
> **requirements first → database design → backend → frontend**, with a
> plain-language explanation of every new technology as it is introduced,
> because the project is also for learning. Nothing is published without
> Mohamed's confirmation (plan-first rule).

## Current state (updated 2026-12-25, after Mohamed approved starting)

- Code now matches this baseline: Prisma schema revised to the 20-table
  design with raw-SQL constraints in the init migration (trainer
  double-booking exclusion, one-open-check-in partial unique index,
  payment exactly-one-target check), server-side sessions with HttpOnly
  cookies + CSRF replacing JWT, Express + TypeScript backend structured
  per API-CONTRACT (auth/public/admin/trainer/member/notifications),
  Next.js + TypeScript + Tailwind frontend in the IRON HOUSE design
  system (tokens, light + dark, public site + role dashboards).
- Verified locally against a real PostgreSQL: migrate + seed run cleanly
  (demo accounts per role), backend typecheck clean, 20/20 tests pass
  (business rules + API integration), frontend build passes, and a live
  local run served the public site, login, and admin reports end to end.
- The earlier Prisma-engine download block was worked around locally by
  fetching the engine binaries directly; normal `npm install` on a
  regular network / Render downloads them as usual.
- Still open: free-tier deployment (Vercel/Render/Neon accounts — Mohamed
  has none yet, created free at deployment time), richer create/edit
  forms on some dashboard screens, Playwright E2E, Swagger/OpenAPI docs.
  Nothing is published yet (plan-first rule).

## Phases

### Phase 0 — Planning & documentation ✅ (this baseline)
Deliverables: the six `docs/` files, approved by Mohamed.
Acceptance: scope, rules, prices (500/1,300/2,400 EGP), commission (40%),
and stack are settled; no open architectural questions.

### Phase 1 — Monorepo foundation
- Restructure to the decided stack: Next.js + TypeScript + Tailwind +
  shadcn/ui frontend; Express + TypeScript backend; shared conventions
  (lint, format, env examples, README).
- Design tokens from DESIGN-SYSTEM wired as CSS variables, light + dark.
Acceptance: both apps build; health endpoint responds; design tokens
visible on a shell page in both themes.

### Phase 2 — Database & auth
- Revise Prisma schema to DATABASE-DESIGN (20 tables), migrations incl.
  raw-SQL constraints (exclusion constraint, partial unique index, check
  constraint), seed data.
- Server-side sessions + cookies + CSRF, admin-created accounts, password
  reset, RBAC + ownership middleware.
- Resolve the Prisma-engine download / database hosting so migrate + seed
  actually run (free Neon/Supabase database or local PostgreSQL).
Acceptance: migrate + seed run cleanly; login/logout/reset work; role and
ownership tests pass; demo accounts for the three roles exist.

### Phase 3 — Memberships, attendance, payments
- Plans CRUD, membership request → manual payment → activation at 100%,
  renewal, expiry handling and alerts.
- Manual attendance check-in/out with membership validation.
- Payments, refunds, printable receipts, in-app notifications (basic).
Acceptance: E2E journey 1 passes; partial-payment and duplicate-check-in
rules verified by tests.

### Phase 4 — Personal training & booking
- Trainer profiles, capacity, availability; PT packages (4/8/12);
  enrollments with price snapshots; booking with conflict prevention;
  12-hour cancellation policy; credit ledger.
Acceptance: E2E journey 3 (conflict) passes; credit rules verified.

### Phase 5 — Money operations
- Commissions on completion, payout settlement, revenue/PT/trainer
  reports, CSV export, audit log views.
Acceptance: E2E journey 2 (full PT cycle to payout) passes; no double
commission/payout possible.

### Phase 6 — Dashboard interfaces
- Public site (landing, plans, PT, trainers), admin/trainer/member
  dashboards per PRD §5.9, loading/empty/error states, responsive
  drawer/cards, notifications UI.
Acceptance: every screen in PRD §5.9 reachable with correct role menus;
mobile layout verified; screenshots captured.

### Phase 7 — Testing & hardening
- Vitest unit + Supertest integration coverage of the 18 critical rules
  (SECURITY-AND-TESTING), Playwright E2E, security checklist pass
  (headers, CORS, rate limits, secrets audit), Swagger/OpenAPI docs.
Acceptance: full test suite green; security checklist signed off in docs.

### Phase 8 — Deployment & portfolio
- Free-tier deployment: Vercel Hobby (frontend, `/api/*` rewrite),
  Render Free (backend — note: sleeps after ~15 min idle, first request
  can take ~1 minute; handled with loading/retry/health check, no
  keep-alive hacks), Neon Free (PostgreSQL), Cloudinary (images).
  Environment variables set per service; no secrets in Git.
- Professional README: overview, features, stack, architecture, ER
  diagram, roles, setup, tests, deployment, screenshots, live demo link,
  demo accounts per role.
- Add to Mohamed's portfolio: real screenshot, Live site / GitHub /
  Details buttons (unified format), after his confirmation.
Acceptance: live link works end-to-end with demo accounts; production
verified on the public URL before anything is reported as live.

## Later phases

- **Phase 2 (V1.5):** Arabic + RTL (next-intl), Paymob online payment
  (sandbox, webhook, idempotency), email notifications (Resend free:
  3,000/month), QR attendance, membership freeze, trainer reviews,
  workout plans, body-progress tracking, advanced reports, waitlist.
- **Phase 3 (V2.0):** WhatsApp/SMS, mobile app, multi-branch, group
  training, automatic renewal, multi-gym SaaS.

## Working agreements

- Explain every new tool/technology in plain Egyptian Arabic before/at
  first use (why chosen, when to use it vs alternatives) — Mohamed is
  learning from this project.
- Plan first, execute after Mohamed confirms; report honestly what is
  done, what is blocked, and what was verified — never claim live/working
  without checking.
- Free tiers only; no paid subscriptions.
- Requirements changes update these docs first, then code.
