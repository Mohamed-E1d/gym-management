# IRON HOUSE — Design System
## Baseline V1.0

> Approved baseline (2026-12-25). The goal: a visitor opening the live
> demo immediately sees a professional, global-standard gym product —
> dark, energetic, trustworthy — not a student CRUD app.

## 1. Brand

- **Name:** IRON HOUSE (demo name, changeable in settings/branding)
- **Tagline:** *Train Strong. Live Better.*
- **Personality:** strong, clean, premium; generous spacing, confident
  typography, real photography-style hero imagery (licensed/free or
  generated assets only — no copied brand assets).
- **Language:** English first, LTR. Arabic/RTL-ready structure (logical
  CSS properties, `messages/en.json`) for Phase 2.

## 2. Colour tokens (CSS variables)

| Token | Value | Use |
|---|---|---|
| `--charcoal` | `#171A21` | Dark surfaces, sidebar, hero background |
| `--orange` | `#F97316` | Primary accent / CTA |
| `--off-white` | `#F8FAFC` | Light background |
| `--grey` | `#64748B` | Secondary text |
| `--green` | `#16A34A` | Success, active, paid |
| `--red` | `#DC2626` | Danger, expired, cancelled |
| `--amber` | `#EAB308` | Warning, expiring soon, pending |

- Light theme is the default; **dark mode ships in V1** (class-based,
  tokens remapped — components never hard-code colours).
- Status colours are semantic and consistent everywhere:
  active/paid/completed = green, pending/expiring = amber,
  expired/cancelled/overdue = red, neutral/info = grey/charcoal.
- Contrast: body text and CTAs meet WCAG AA in both themes.

## 3. Typography

- **Inter** for Latin UI text; **IBM Plex Sans Arabic** loaded alongside so
  Arabic (Phase 2) and any Arabic names render correctly from day one.
- Scale: display hero, H1–H3 page/section titles, body, small/caption.
  Numbers in tables/KPIs use tabular figures.
- Dates `DD/MM/YYYY`; currency shown as `500 EGP` with `Intl` formatting.

## 4. Layout

- **Public site:** top nav (Plans, Personal Training, Trainers, Login),
  full-width hero, plan cards, PT section, trainer cards, footer.
  Pricing presented in two steps — membership first, PT add-on second.
- **Dashboards (admin/trainer/member):** fixed sidebar (collapsible),
  top bar with search/notifications/profile, content area with KPI cards
  row, then tables/cards. Each role gets its own layout and menu; menus
  are built from role, but API authorization is the real gate.
- **Responsive:** sidebar becomes a drawer on mobile; wide tables become
  stacked cards; touch targets ≥ 44px; no horizontal scroll.

## 5. Components (shadcn/ui + Tailwind, unified)

- Buttons (primary orange, secondary outline, ghost, destructive),
  inputs, selects, date/time pickers, switches, badges for statuses.
- KPI stat cards, data tables (sort/filter/paginate), dialogs and sheets
  for create/edit, confirmation dialogs for destructive/financial actions,
  toasts for outcomes, skeleton loaders, empty states with a clear action,
  error states with retry.
- Domain components: plan card, trainer card, PT package card, session
  calendar/list, attendance check-in panel, payment form, receipt view,
  commission/payout tables, report filter bar, notification bell/list.
- Forms: React Hook Form + Zod, inline field errors, disabled submit
  while invalid/pending, server errors mapped back to fields.

## 6. UX rules

- Every list/detail screen defines **loading, empty, and error** states —
  no blank screens.
- Money actions (record payment, refund, payout) always show a summary
  confirmation before committing, and a receipt/result after.
- Booking flow shows remaining PT credit, package expiry, trainer
  availability, and the 12-hour cancellation policy **before** confirming.
- Expiring memberships/packages are visibly flagged (amber) on dashboards
  and member pages before they lapse.
- Nothing counts as done until the server confirms; optimistic UI is not
  used for money or booking state.
- Keyboard navigable, visible focus rings, labelled controls, alt text.

## 7. Imagery

- Hero and trainer imagery: free-licensed photos or generated assets,
  stored via Cloudinary (free tier) in production.
- Demo trainer avatars may be initials-based; no real people's photos
  without rights.

## 8. Phase 2 design work
Arabic RTL mirroring, QR check-in screen, email templates, trainer review
stars, workout-plan and body-progress views — all reusing these tokens and
components.
