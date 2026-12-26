# Skills audit — dashboard forms stage

Date: 2026-12-25. Scope: create/edit forms and actions for the admin,
trainer, and member dashboards, on top of the approved requirements in
`docs/PRD.md`, `docs/API-CONTRACT.md`, and `docs/DESIGN-SYSTEM.md`.

The installed design/testing skills were invoked by name for this stage.
What each one actually checked or changed:

| Skill | Applied how | Result |
| --- | --- | --- |
| `frontend_design` | Kept the IRON HOUSE identity (charcoal/orange tokens, Inter) instead of inventing a new look for forms; copy written like front-desk language, not marketing filler | Forms read as part of the same product; no generic template wording |
| `ui_ux_pro_max` | One shared dialog pattern for create/edit, summary confirmation before money actions, success notice after server confirmation, no optimistic money/booking state | Consistent flow on every dashboard screen |
| `web_design_guidelines` | Labels on every control, inline hints where a rule matters (temporary password, price snapshot, 12-hour policy), disabled submit while saving | Reviewed against the design system UX rules |
| `accessibility` | Dialog is `role="dialog"` + `aria-modal`, labelled by its title, Escape closes, focus moves into the dialog and back, error uses `role="alert"`, success uses `role="status"`, touch targets stay ≥44px on primary actions | Keyboard and screen-reader basics covered; full audit still pending before launch |
| `shadcn_ui` | New dialog/field/select/textarea/checkbox follow the existing Button/Card/Input/Badge style and tokens, no hard-coded colours | Dark mode keeps working through tokens |
| `react_best_practices` | Client components only where interaction needs them, server data refetched after mutations instead of local guessing, no duplicated form state libraries | Typecheck clean |
| `composition_patterns` | `FormDialog` + `Field` + `RowActions` composed per screen instead of one giant form component with flags | Each screen stays small and readable |
| `security_best_practices` | No new endpoints; forms post to the existing session-cookie + CSRF API, passwords only in password fields with `autocomplete`, money actions keep server-side rules (activation after full payment, refund limits, payout uniqueness) | No client-side trust added |
| `web_best_practices` | Native input types (`email`, `tel`, `number`, `time`, `datetime-local`), required/min/max validation before submit, server errors shown in the dialog | Fewer round trips, honest errors |
| `webapp_testing` | Backend business/API tests re-run; frontend typecheck and production build | See verification below |
| `playwright` | Not run in this stage: no browser harness is set up in this repo yet and the local database is temporary. Recorded honestly instead of claimed | E2E remains a pre-launch task |
| `web_quality_audit` | Checked for blank screens: every list keeps loading/empty/error states from `ListPage`; dialogs show server errors instead of failing silently | No silent failures found in the new forms |
| `performance` | No new dependencies added for forms; dialogs render only when open | Bundle impact kept small |

Not applicable to this stage: `figma_implement_design`,
`figma_create_design_system_rules`, `figma_code_connect_components`
(no Figma file for IRON HOUSE; the design source is
`docs/DESIGN-SYSTEM.md` plus the approved mockups).

## Verification

- Frontend `npm run typecheck`: clean.
- Frontend `npm run build`: 43 routes generated, no errors.
- Backend `npm run typecheck` + `npm test`: 20/20 tests pass against a
  real PostgreSQL database.
- Live local smoke: backend and production frontend started together,
  admin demo login worked through the frontend `/api` proxy, and creating
  a member through the same API the form uses returned the new account
  and showed it in search.
- Not done: browser click-through/E2E (no Playwright harness in the repo
  yet) and receipt printing (receipt view exists; print layout is a
  later step).

## Frontend fixes stage — Arabic/RTL, customer journey, classes, QR, admin tools

Date: 2026-12-25. Scope: `frontend/` only, against the fixed API contract
(signup, member checkout + sandbox simulate, member QR + admin scan,
public/member/admin classes, freeze/unfreeze/transfer, members
search+pagination, expiring list with phone/WhatsApp, PT trainer slots,
family plans, installments, FROZEN status). Backend and mockups untouched.

| Skill | Checked | Found | Fixed |
| --- | --- | --- | --- |
| `frontend_design` | Identity and copy across public site and dashboards | Hero was a black block even in light mode; copy read like a system brochure, no address/hours/WhatsApp | Light hero (warm off-white) / charcoal hero in dark, plain front-desk copy in English and Egyptian Arabic, Beni Suef address + hours + `wa.me` link in hero, visit card and footer |
| `ui_ux_pro_max` | Navigation, touch targets, feedback | No mobile nav on the public site (Plans/Trainers unreachable), table row buttons were 36px, bell was a dead icon | Hamburger menu (Plans, Personal Training, Trainers, Classes, Sign in), all row/icon buttons ≥44px, working notification bell (unread count, list, mark one/all read), money/booking actions confirm from the server before showing success |
| `web_design_guidelines` | Labels, focus, form behaviour | Icon buttons without names in places, search input would remount per keystroke | aria-labels on menu/bell/theme/language/scan controls, `aria-current` on dashboard nav, debounced member search that keeps focus, native input types (tel/date/time/search), Escape/outside-click closes the notification panel |
| `accessibility` | Contrast (computed), RTL, keyboard | White on orange `#F97316` was 2.8:1 (fails AA); orange/green/amber/red text on white also failed; no Arabic/RTL at all | Dark charcoal text on orange (6.21:1), darker orange text token `#C2410C` (5.18:1 on white, `#FB923C` 7.69:1 on charcoal), AA success/warning/danger text tokens in both themes, language toggle in nav + dashboard with `dir=rtl`/`lang=ar` applied before paint, reduced-motion respected |
| `shadcn_ui` | Component/token consistency | New screens risked one-off styles | Reused Button/Card/Input/Badge/FormDialog/ListPage and semantic tokens everywhere; no raw colours in new components; added the class-based `dark:` variant so token themes and utilities agree |
| `react_best_practices` | Data fetching and rendering | PT booking used a free datetime input that ignores trainer availability; lists fetched fixed page sizes | Slot picker fetches real availability per trainer/day, server pagination for members, debounced search, `Suspense` around `useSearchParams` pages, no new data library |
| `composition_patterns` | Reuse vs boolean-prop sprawl | QR, slots, classes and notifications would each be copy-pasted per screen | Composed `MemberQrCard`, `SlotPicker`, shared class rendering (`classWhen`/`classTrainerName`), `NotificationBell` inside the shell, `ListPage` gained optional pagination instead of a second list component |
| `web_quality_audit` | Blank screens, dead ends, honest states | Join buttons went to login, audit log hid details, expiring members had no contact action | Every Join goes to `/signup` then plan + sandbox checkout; loading/empty/error with retry on new lists (classes, QR, slots, notifications, expiring); audit log shows actor/action/entity/details; expiring list has `tel:` and WhatsApp actions |
| `performance` | Bundle and dependencies | Only one new dependency was justified | Added `qrcode.react` only; build stays ~118–133 kB first load per route, fonts unchanged, no images added |
| `webapp_testing` | Verification actually run | No browser/E2E harness in repo | `npm run typecheck` clean; `npm run build` clean (47 routes incl. `/signup`, `/classes`, `/checkout/sandbox`, `/member/classes`, `/admin/classes`); production server smoke-checked `/`, `/signup`, `/classes`, sandbox page render with footer/WhatsApp. Full click-through against the new backend endpoints still needs the parallel backend running — recorded, not claimed |

Not done / honest limits: deep dashboard form labels are still English
(nav, headings, common actions, public site, auth and checkout are
translated); camera scanning needs `BarcodeDetector` (Chromium) with a
manual-code fallback elsewhere; receipt printing uses the browser print
dialog without a dedicated print stylesheet yet.

---

# Skills audit — backend Phase 2 stage

Date: 2026-12-25. Scope: backend only (`backend/`): public signup,
sandbox online checkout + webhook, email outbox (Resend-ready),
renewal reminders + WhatsApp links, QR attendance, group classes with
waitlist, freeze/transfer/family/installments, PT slots, audit gaps.
Frontend and mockups were not touched in this stage.

Skills invoked by name for this stage, and what each actually did:

| Skill | Applied how | Result |
| --- | --- | --- |
| `security_best_practices` | Read the Express reference (`javascript-express-web-server-security.md`) and audited the new surface against it: Zod strict validation on every new endpoint, ownership checks from the session (checkout/simulate/classes), CSRF exemptions limited to signup + payment webhook, webhook HMAC-SHA256 over the raw body with timing-safe compare when `PAYMENT_WEBHOOK_SECRET` is set, signup rate limit (10/hour/IP), `x-powered-by` disabled, JSON body capped at 100kb | Found and fixed: sandbox simulate/unsigned webhook would let anyone activate a membership for free in production — both are now off in production unless `SANDBOX_PAYMENTS_ENABLED=true` is set explicitly for a demo. `paidTotal`/revenue previously counted every payment row; PENDING/FAILED online payments are now excluded everywhere money is summed |
| `web_best_practices` | Checked the API-facing basics the skill covers (headers via helmet already present, cookie flags unchanged HttpOnly/SameSite=Lax, no mixed content, stable error codes). No rendered page was audited — this stage has no frontend | No new header/cookie regressions; error shape `{error:{code,message}}` kept for all new endpoints (409 EMAIL_TAKEN / ALREADY_BOOKED / FAMILY_SIZE_EXCEEDED, 401 WEBHOOK_SIGNATURE_INVALID, 429 RATE_LIMITED) |
| `webapp_testing` | Integration tests against a real PostgreSQL (embedded local instance, migrations applied with `prisma migrate deploy`), Supertest through the real Express app — no mocked DB. New `test/phase2.test.ts` (15 tests) + existing suites; test files now run sequentially since they share one test database, and `dist/` is excluded so stale builds are not picked up as tests | 35/35 tests pass (20 existing + 15 new). Also a live smoke run of the built server: health, public classes (seeded waitlist visible), signup → membership request → sandbox checkout returned a PENDING payment |
| `performance` | Static inspection only (no runnable page/trace in a backend stage, so findings are hypotheses, not measurements): list endpoints stay paginated, class booking locks the class row (`SELECT … FOR UPDATE`) instead of retry loops, checkout reuses an existing PENDING payment instead of piling up abandoned rows, reminder dedupe is a unique constraint rather than app-level scans | No measured bottleneck claimed. Known watch item: `GET /admin/classes` counts bookings per class (N+1) — fine at gym scale, revisit if class count grows |
| `accessibility` | Not applicable to a backend-only stage: no markup, focus, or ARIA surface was created or changed. The one adjacent duty — human-readable text the frontend/emails will show — was handled: all formatted dates in responses, emails, notifications, and CSV export are `DD/MM/YYYY` (Africa/Cairo), with raw ISO kept in machine fields | Recorded honestly instead of claimed; frontend a11y remains covered by the dashboard-forms stage above |

## Business rules decided in this stage

- **Installments:** a membership on installments activates after the
  first installment is paid; the rest stays visible as `outstanding`
  in member/admin membership data. Checkout charges one installment
  at a time. Full-payment activation is unchanged otherwise.
- **Freeze:** admin freezes an ACTIVE membership for N days; on
  unfreeze `endDate` moves by exactly those N days.
- **QR scan:** `POST /admin/attendance/scan` checks out if an open
  attendance exists, otherwise checks in under the same rules as
  manual check-in (active membership, not suspended, no duplicates).
- **Classes:** booking requires an active membership; full classes
  waitlist automatically with a position; cancelling a booked spot
  promotes the first waitlisted member and notifies them.
- **Email:** without `RESEND_API_KEY`, messages are stored in
  `email_outbox` as `QUEUED_NO_PROVIDER` — never claimed sent.
  Password reset, payment receipts, and renewal reminders (7/3/1
  days, deduped per day) go through this service.
- **WhatsApp:** renewal `wa.me` links only; no automated sending.
- **Payments:** sandbox provider only. A real Paymob/Fawry
  integration needs a merchant account and its keys; the webhook
  contract (`providerRef`/`paymentId` + status, HMAC header
  `x-webhook-signature`) is ready for it.

## Verification

- `npx prisma validate`: valid. New migration
  `20261225190000_phase2_backend_features` (old migration untouched),
  applied cleanly to fresh test + demo databases; existing users get
  a backfilled `qr_token`.
- Backend `npm run typecheck` + `npm run build`: clean.
- Backend `npm test`: 35/35 against real PostgreSQL.
- Seed: family plan, upcoming classes (one full with a waitlist),
  a membership expiring in 3 days, an installment membership with
  outstanding balance.
- Not done / waiting on keys: real Resend sending (needs
  `RESEND_API_KEY` + verified sender), real Paymob/Fawry checkout
  (needs merchant account), automated WhatsApp (needs WhatsApp
  Business API approval).

---

# Skills audit — IRON HOUSE v2 visual identity stage

Date: 2026-12-25. Scope: frontend visual identity from the approved
`mockups-v2/` direction, pushed further to pull customers in: full-screen
photo hero, motion, photo cards, dashboard banners. No backend changes,
no fake numbers (next class / spots left / best value are computed from
live API data), no invented testimonials.

| Skill | Checked | Found | Fixed |
| --- | --- | --- | --- |
| `frontend_design` | Identity: does it read as a gym in 3 seconds? | Plain brochure hero, no photography, generic cards | Full-viewport deadlift photo hero with slow Ken Burns zoom, huge uppercase headline, orange marquee, dark photo bands (PT, why-us, visit), trainer/class photo cards |
| `ui_ux_pro_max` | Hierarchy, CTA clarity, motion purpose | Join CTA competed with secondary links; no live signal | One dominant Join now, glass "open now + next class + spots left" card from real class data, reveal-on-scroll, hover zoom/lift, capacity bars |
| `web_design_guidelines` | Labels, alt text, touch targets | New imagery needed alt/aria decisions | Decorative images `alt="" aria-hidden`, meaningful hero/trainer alts, CTAs ≥44px, capacity bar labelled |
| `accessibility` | Contrast over photos, reduced motion, RTL | White text over bright skin on mobile was weak | Stronger charcoal overlays, dark text on orange kept (AA), all animation killed under `prefers-reduced-motion`, reveal content visible without motion, marquee direction flips in RTL |
| `shadcn_ui` | Token/component consistency | Photo sections risked one-off styles | Existing Card/Button tokens reused; glass-card + lift utilities in globals, no new colour palette |
| `react_best_practices` | Client weight, image loading | Hero is LCP; below-fold photos must not block | Hero image eager (plain img, no optimizer config needed), below-fold `loading="lazy"`, images compressed to ~90–115 KB each in `frontend/public/images/` |
| `composition_patterns` | Reuse across pages | Subpages had bare headings | Composed `PageHero`, `SectionHeading`, `Reveal`, `Marquee`, `NextClassCard`, `WhyIronHouse` in `components/showcase.tsx`, reused on home/plans/trainers/classes/PT |
| `performance` | Bundle + asset weight | 620 KB PT photo in mockups | Recompressed all four photos (total ~390 KB), no new dependencies, CSS-only animation |
| `web_quality_audit` | Honest states, dead ends | "23 in the gym" mockup number would be fake | Replaced with real next-class/spots data; loading/empty/error states kept on every section |
| `webapp_testing` | Verification actually run | — | `npm run typecheck` clean, `npm run build` clean, production server screenshot-checked desktop + mobile (headless Chromium), live API classes/plans verified |

Not applicable: Figma skills (no Figma file; approved mockups are the
source). Photo licensing: mockup photos are real photography used for
the portfolio demo; replace with licensed/own gym photos before
commercial use.

---

# Skills audit — unified v2 footer stage

Date: 2026-12-25. Scope: one dark professional footer on every public
page (home, plans, classes, trainers, personal training, signup,
checkout, privacy, terms) in the approved `mockups-v2/` direction —
the mockup itself has no footer, so it was built from its language:
#0B0D10, orange #FF6B1A, sharp corners, skewed buttons, IRONHOUSE
wordmark. No backend changes, no new dependencies, no fake data
(address, hours, phone and WhatsApp are the existing site values).

| Skill | Checked | Found | Fixed |
| --- | --- | --- | --- |
| `frontend_design` | Footer reads as the same gym as the hero | Home had a plain dark footer, subpages a light generic one | Unified dark footer: orange top rule, faint boxing photo, giant IRON HOUSE watermark, skewed Join/WhatsApp/Call buttons |
| `ui_ux_pro_max` | Hierarchy and next action | No nav links, hours crammed in one line | Brand + join, Explore links, Visit us (address, hours split Sat–Thu / Friday), Talk to us (WhatsApp, tap-to-call), legal bottom bar |
| `web_design_guidelines` | Labels, landmarks, touch targets | Footer links were small text | `nav` landmark labelled, all links/buttons ≥44px, decorative photo `alt="" aria-hidden` |
| `accessibility` | Contrast on dark, RTL | Muted text on the light footer; photo behind text | Slate-300/400 on #0B0D10, dark text on orange/green, gradient scrim over photo, logical properties + RTL mask/gradient variants, Arabic strings added |
| `shadcn_ui` | Token/component consistency | One-off light footer styles | Reused `btn-skew`, `cond` and the v2 colour values already in the codebase; no new palette |
| `webapp_testing` | Verification actually run | — | `npm run typecheck` clean, `npm run build` clean (48 routes), production server screenshot-checked desktop; live verified after deploy |

---

# Skills audit — Arabic/RTL, honest email, data purge, performance stage

Date: 2026-12-25. Scope: fix the retest findings — Arabic hero type,
logo/bidi reversal, in-app Arabic translation, checkout amount/plan/
duration, honest forgot-password delivery status, purging personal/QA
member data from production, and backend N+1 performance fixes.

| Skill | Checked | Found | Fixed |
| --- | --- | --- | --- |
| `frontend_design` | Arabic hero reads as a gym headline, not broken Latin settings | 74px/0.92 line-height + 2.5px stroke clipped Arabic on mobile | IBM Plex Sans Arabic 700, fluid size, 1.3 line-height, light stroke fill, no letter-spacing on Arabic |
| `ui_ux_pro_max` | Money and recovery screens state the truth | Checkout amount "—"; forgot-password promised an email that never sent | Real plan/duration/amount from member APIs, blind payment blocked; delivery status shown explicitly with WhatsApp/front-desk fallback |
| `web_design_guidelines` | Labels, direction, touch targets in RTL | Logo flipped to HOUSEIRON; EGP/fractions flipped inside Arabic | `dir=ltr`/`<bdi>` on brand, LTR-isolated money/dates/numbers, translated aria-labels |
| `accessibility` | Arabic legibility, error comprehension | Latin tracking broke Arabic words; raw English API errors | Arabic type settings, translated error codes, generic Arabic fallback |
| `shadcn_ui` | Token/component consistency | Status badges showed raw enums | Badge/display layer translates enums with existing tokens |
| `react_best_practices` | Client weight after full translation | +639 app keys risked bundle growth | Catalogs stay static JSON; build 48 routes, first-load ~154–170 kB |
| `composition_patterns` | Shared display logic | Per-page enum/name handling | `components/display.tsx` (enumText/dataName/errorText/isolate) reused everywhere |
| `performance` | Slow membership/reports endpoints | Revenue report 6.0–6.6s from N+1; per-class counters; auth write per request | DB aggregates/groupBy in parallel: revenue 0.79–0.86s (~7.5x), classes/membership/PT ~0.8–1.3s; perf indexes migration added (not yet applied to production DB) |
| `security_best_practices` | Personal data behind public demo login; reset honesty | Owner + QA accounts in production members; forgot response hid no-provider state | Admin purge endpoint (hard delete or anonymize keeping financial records), both accounts deleted in production, explicit emailDelivery status + rate limit |
| `web_quality_audit` | Honest states | "Email sent" implied with no provider configured | SENT/QUEUED_NO_PROVIDER/FAILED/NOT_SENT surfaced in API and UI |
| `webapp_testing` | Verification actually run | — | Frontend typecheck + build clean; backend 43/43 tests on real PostgreSQL; production purge and forgot status verified live |

Not applicable: Figma skills (no Figma file). Still waiting on keys:
real Resend sending (`RESEND_API_KEY` + verified sender), real
Paymob/Fawry checkout, automated WhatsApp. Data-driven English text
(class descriptions, trainer bios, notification bodies) remains as
stored until translated at the data source.

---

# Skills audit — attendance scan reasons, text entry code, PT counter stage

Date: 2026-12-26. Scope: duplicate/suspended QR scan reasons, visible
text entry code for reception, PT available-after-booking counter,
effective membership status (Demo Member 15), table translation and
DD/MM/YYYY dates, removing the Test Verify One QA account.

| Skill | Checked | Found | Fixed |
| --- | --- | --- | --- |
| `ui_ux_pro_max` | Reception can act on a refused scan | Duplicate/suspended QR scans showed a generic error | Distinct `ALREADY_CHECKED_IN` / `MEMBER_SUSPENDED` / `DUPLICATE_SCAN_TOO_SOON` reasons in API and Arabic/English UI |
| `accessibility` | Entry code usable without a scanner | Text code had disappeared, QR only | Readable mono text code under QR with copy button; enlarge grows both |
| `web_design_guidelines` | Counters and dates state the truth | PT showed 4 of 4 with a booking held; tables had English labels and mm/dd dates | Available/booked/used counter, translated statement labels, DD/MM/YYYY everywhere |
| `security_best_practices` | QA account in production | Test Verify One with financial records | Purged via admin endpoint (anonymized, financial record kept); search returns total=0 |
| `webapp_testing` | Verification actually run | — | Backend 62/62 tests on real PostgreSQL, frontend typecheck + build clean |

## داشبورد داكنة بهوية الموكاب (2026-12-26)
- `frontend_design` + `ui_ux_pro_max`: هوية mockups-dashboard (داكن #0B0D10، توهج برتقالي، كروت متدرجة، KPI بخط برتقالي) على كل صفحات الأدمن والعميل والمدرب الداخلية عبر نطاق `.dash` بيقلب توكنز الألوان، فالكروت والجداول والفورمات والديالوجات بتتلون معاها.
- `accessibility`: نصوص فاتحة على داكن، فوكس برتقالي واضح على الحقول، وQR العضو فضل على أبيض عشان المسح.
- `webapp_testing`: typecheck وبيلد ناجحين، والتحقق على اللايف بعد النشر.
