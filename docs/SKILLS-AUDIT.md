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
