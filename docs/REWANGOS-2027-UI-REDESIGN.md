# RewangOS 2027 UI/UX Redesign

## Decision
- Direction: Modern SaaS dashboard
- Scope: Full application shell and all existing views
- Theme: Light only
- Delivery: isolated branch `feat/rewangos-2027-saas-light-redesign`
- Compatibility rule: preserve all existing business logic, data contracts, API endpoints, database records, and calculation rules.

## Design system
- Canvas: `#F6F8FC`; surfaces: `#FFFFFF`; primary text: `#172033`; muted text: `#667085`; borders: `#E5EAF2`.
- Primary action: `#2563EB`; soft primary: `#EFF6FF`; success: `#15803D`; warning: `#B45309`; danger: `#DC2626`.
- Geist for interface typography; tabular numerals for currency and quantities.
- 8px spacing rhythm, 9–16px radii, subtle elevation, visible focus rings.
- Responsive breakpoints: 1080px (single-column workspace), 700px (compact navigation and controls), 420px (single-column KPI cards).
- Respect `prefers-reduced-motion`.

## Information architecture
1. Overview: budget KPIs, inventory controls, category composition, hosting scenario, and financial settings.
2. Assumptions & Notes: all existing planning notes, unchanged.
3. Price References: all existing source URLs, unchanged.

The current overview keeps all existing inventory and edit affordances. The wide inventory table remains horizontally scrollable on small screens to avoid hiding financial fields or removing capabilities. Long item descriptions remain available through the existing detail disclosure.

## Existing capabilities that must remain intact
- 24 source items and their identifiers, categories, groups, descriptions, price assumptions, tax flags, variants, and source references.
- Active/inactive toggles; volume and unit-price editing; per-item VAT flag.
- Variant selection and custom/manual price overrides.
- Add and delete item workflows, with delete confirmation.
- Category, group, and text filters.
- Hosting provider selection (all 9 options) and monthly override for item A2.
- VAT, contingency, and USD/IDR exchange-rate settings.
- Existing calculation model: core subtotal; VAT only for flagged items; contingency on core subtotal + core VAT; optional costs excluded from core contingency; optional VAT included in combined total.
- Read-only mode, passcode claim/login, session token, local simulation state, SQLite persistence, and reload-from-database behavior.
- CSV and JSON exports; reset to original Excel baseline.
- Existing Notes & Assumptions and Price References content.
- Existing API routes and SQLite schema.

## Implementation notes
- The visual pass is presentation-layer focused: update `index.html` styles and presentation labels while retaining existing DOM integration points.
- Phase 2 corrected the category chart denominator to use all active budget items (core + optional), so category shares remain valid when optional items are activated.
- Added GitHub Actions CI for frozen Bun dependency installation, production build, and ESLint.
- Synchronized the root dependency list in `bun.lock` with `package.json`; stale root entries for Firebase and its security plugin were removed.
- `src/main.ts`, `src/types.ts`, `src/defaultData.ts`, server/API handlers, and `data/rab.json` are not changed by the UI pass.
- Existing DOM IDs and `data-act` attributes are integration contracts for the current TypeScript event handlers. Do not rename or remove them without a dedicated compatibility change.
- Light theme is the only supported theme in this decision. No theme toggle or dark palette is introduced.

## Regression checklist
- [ ] Initial data loads from SQLite and status badge reflects read-only/authenticated state.
- [ ] First-time passcode claim and returning login work.
- [ ] Locking edit mode clears the session token and returns to read-only.
- [ ] Local simulation banner appears for unauthenticated edits and reload restores database values.
- [ ] Toggle status and PPN; edit volume and unit price; select a variant and manual price.
- [ ] Add an item, delete an item, cancel deletion, confirm deletion.
- [ ] Search and category/group filters combine correctly.
- [ ] Hosting selection and override update item A2 and persist when authenticated.
- [ ] VAT, contingency, and exchange-rate settings persist and recalculate.
- [ ] KPI values and category composition recalculate after each mutation.
- [ ] CSV and JSON exports contain current state.
- [ ] Reset returns to the original Excel baseline after confirmation.
- [ ] Notes and all source references render and links open safely.
- [ ] Layout checked at 1440px, 1024px, 768px, 390px; keyboard focus and reduced-motion behavior checked.
- [x] Production build and ESLint pass in GitHub Actions (confirm latest run before merge).
- [x] API smoke tests: health, 24-item seed, baseline financial calculations, auth guard/login, settings, hosting, create, patch, delete, and reset.
- [ ] Manual browser interaction regression on desktop/mobile, keyboard focus, and reduced-motion pass.

## Verification status
The source changes are committed to the feature branch. The Vercel preview renders the redesigned dashboard and all 24 baseline items. GitHub Actions passes frozen Bun install, production build, ESLint, and authenticated SQLite API smoke tests, including baseline financial totals and create/update/delete/reset operations. Manual interaction testing in desktop/mobile browsers, keyboard navigation, and reduced-motion behavior remain outstanding. Do not merge or describe the redesign as production-verified until the remaining checklist is completed.
