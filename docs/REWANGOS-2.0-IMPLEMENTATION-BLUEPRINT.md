# RewangOS 2.0 — Implementation Blueprint

**Status:** Proposed implementation baseline  
**Product:** Project Capital & Investment Management  
**Repository:** `yusufwardana/rewang-budgetplan`  
**Working branch:** `docs/rewangos-2.0-implementation-blueprint`  
**Target:** `main` (PR only; never commit implementation directly to main)

## 1. Product contract

RewangOS manages the financial plan for a project. One RAB document belongs to exactly one project. Multiple independent RAB documents can exist in one RewangOS installation, but budget items, assumptions, projections, actual transactions, approvals, and attachments must never leak across documents.

Each document covers the complete investment lifecycle:
- pre-development and development costs;
- initial capital expenditure (CAPEX);
- recurring and variable operating expenditure (OPEX);
- long-term operating costs over a configurable projection horizon;
- revenue assumptions and revenue projections;
- scenario analysis, cash flow, ROI, and break-even analysis;
- actual expense and revenue tracking against an approved baseline.

RewangOS is a financial planning and monitoring tool. It does not build, host, or operate the projects it budgets.

## 2. Existing application baseline

The current application is a TypeScript + Vite frontend, Express API, and Node SQLite implementation. The existing RAB includes:
- project metadata for the 2027 RewangOS budget;
- item inventory, categories, variants, price references and source URLs;
- PPN, contingency, USD/IDR exchange assumptions;
- hosting provider selection and manual price override;
- filters, local simulation, passcode-gated editing, exports and reset-to-baseline.

The current data model is a singleton: `rab_settings` has one row with `id = 1`, and `rab_items` has no document foreign key. It cannot safely represent multiple RAB documents yet.

**Deployment blocker to resolve before relying on production persistence:** `src/server/db.ts` tries local SQLite paths and falls back to `:memory:`. Its own comments state that Vercel serverless filesystem persistence is not durable. Therefore, production multi-document financial data must use a durable database. Keep SQLite as a local/test adapter if useful, but do not represent in-memory fallback as durable production storage.

## 3. Architecture decision

Use a **modular monolith** with explicit domain modules and a persistence abstraction.

### Application layers

1. **Presentation:** existing TypeScript UI, progressively reorganized into document workspace, budget editor, projections, monitoring and reports.
2. **HTTP/API:** Express routes, request validation, authentication, authorization and document-scoped handlers.
3. **Application services:** use cases such as create document, revise budget, approve baseline, generate projection, record transaction and export report.
4. **Domain services:** deterministic financial calculation engine, recurrence engine, scenario engine, cash-flow engine and metric calculations. These modules must not depend on DOM, Express or database APIs.
5. **Persistence:** repositories and migrations. SQLite adapter for local development/tests; durable PostgreSQL adapter for production after provider/configuration is selected.
6. **Files:** attachment metadata in the database and file bytes in a durable object-storage provider. Do not store uploaded evidence only on a serverless filesystem.

### Suggested source layout

```text
src/
  domain/
    budget/
    costs/
    revenue/
    projection/
    cashflow/
    investment/
  application/
    documents/
    budget/
    approvals/
    transactions/
    reports/
  server/
    routes/
    middleware/
    repositories/
    migrations/
    db/
  shared/
    money/
    dates/
    validation/
  ui/
    workspace/
    documents/
    budget/
    projections/
    monitoring/
    reports/
```

This is a target organization, not a requirement to move all current files in one large refactor. Introduce modules incrementally while preserving existing selectors, APIs and behavior where practical.

## 4. Domain and data model

All business records are scoped to a document using `rab_document_id`.

### Core tables

| Table | Purpose | Important fields |
|---|---|---|
| `users` | Application identities | id, email, display_name, status |
| `rab_documents` | One project per RAB | id, code, name, owner_id, description, project_type, start_date, projection_months, currency, status, created_at |
| `rab_document_members` | Per-document access | document_id, user_id, role |
| `rab_versions` | Immutable budget snapshots | id, document_id, version_no, status, snapshot_json, created_by, created_at |
| `cost_categories` | Document categories | id, document_id, name, sort_order |
| `budget_items` | Planned cost lines | id, document_id, category_id, code, name, cost_class, cost_behavior, quantity, unit, unit_price, frequency, start_period, end_period, tax_rule, optional, source_id |
| `price_references` | Price provenance | id, document_id, item_id, provider, source_url, checked_at, quoted_price, currency, notes |
| `financial_assumptions` | Versioned assumptions | id, document_id, version_id, key, value, unit, effective_period |
| `revenue_models` | Revenue drivers | id, document_id, name, model_type, unit_price, starting_volume, growth_rate, churn_rate, start_period, end_period |
| `scenarios` | Scenario definitions | id, document_id, name, scenario_type, assumptions_json |
| `projections` | Generated period results | id, document_id, scenario_id, period, capex, opex, gross_revenue, deductions, net_revenue, cash_in, cash_out, net_cash_flow |
| `actual_transactions` | Actual cash movements | id, document_id, budget_item_id, transaction_type, transaction_date, amount, counterparty, reference_no, verification_status, notes |
| `attachments` | Evidence metadata | id, document_id, transaction_id, storage_key, file_name, mime_type, size_bytes |
| `approvals` | Review decisions | id, document_id, version_id, reviewer_id, decision, comment, decided_at |
| `audit_logs` | Change history | id, document_id, actor_id, action, entity_type, entity_id, before_json, after_json, created_at |

### Data integrity rules

- Use UUID primary keys for documents and domain records.
- Add foreign keys and indexes for every document-scoped relationship.
- Validate that referenced budget items, scenarios, versions and transactions belong to the same document.
- Use database transactions for multi-row financial changes.
- Use integer minor units for IDR amounts where practical, or a fixed-precision decimal representation. Never use binary floating-point as the persisted source of truth for money.
- Store timestamps in UTC and financial periods as explicit year-month values.
- Preserve the original 2027 baseline and migrate it into one initial RAB document.
- Do not silently delete or rewrite actual transactions when a budget version changes.
- Use soft deletion for documents; preserve audit history.

## 5. Financial calculation contracts

The calculation engine must be pure, deterministic, unit-tested and independent from the UI.

### Cost model

Each cost line has two independent classifications:
- **Accounting class:** CAPEX or OPEX.
- **Payment behavior:** one-time, recurring, or variable.

This prevents errors such as treating every annual payment as CAPEX.

For a recurring item:
- calculate the number of occurrences from start period, end period and frequency;
- support monthly, quarterly, annual and custom interval schedules;
- support price escalation assumptions;
- prorate only when the business rule explicitly requires it;
- distinguish committed budget from forecast-only costs.

### Revenue model

Initial supported models:
- subscription: active customers × recurring price;
- one-time sale: transaction volume × price;
- usage-based: usage units × rate;
- commission: gross transaction value × commission rate;
- service fee: service volume × fee;
- advertising: explicitly defined impressions/monetization assumptions.

Revenue projections must expose assumptions such as starting volume, growth, churn, ramp-up and start date. Gross revenue, deductions and net revenue must remain separate.

### Cash flow and investment metrics

- Cash flow is based on dated cash-in and cash-out, not merely accrual totals.
- Cumulative cash flow is the running sum of net cash flow.
- Break-even is the first period cumulative project cash flow reaches or exceeds zero, if it does.
- ROI must disclose the chosen formula and measurement horizon. Do not mix accounting profit with cash-flow return.
- Show "not reached within projection period" instead of inventing a BEP date.
- Scenario outputs must be reproducible from saved scenario assumptions and engine version.

### Tax and contingency

Retain current item-level tax and contingency support, but formalize:
- tax-inclusive versus tax-exclusive pricing;
- tax rate and effective date;
- whether contingency applies to CAPEX, OPEX, tax, or a configured subset;
- explicit calculation base and rounding rule.

## 6. Document lifecycle and versioning

Suggested lifecycle:

`Draft → In Review → Approved → Active → Closed`

- Draft documents are editable.
- Review submissions create a reviewable version.
- Approval locks a baseline snapshot.
- Post-approval budget changes create a new revision; they do not mutate the approved snapshot.
- Actual transactions remain attached to the document and can be compared to the currently selected approved baseline.
- Rejected revisions retain comments and history.

## 7. Roles and permissions

Initial roles:
- **Owner:** full control of the document and membership.
- **Editor:** edit draft budget, assumptions and projections.
- **Finance:** record and verify actual transactions, view reports.
- **Reviewer:** comment and request changes.
- **Approver:** approve or reject a submitted version.
- **Viewer:** read-only access.

Enforce permissions in API middleware/services, not only by hiding UI controls.

## 8. Navigation and main screens

1. Workspace / RAB Documents
2. Document Overview
3. Cost Breakdown
4. CAPEX & OPEX Schedule
5. Price References
6. Financial Assumptions
7. Revenue Projection
8. Scenario Analysis
9. Cash Flow & Investment Metrics
10. Actual Expenses
11. Actual Revenue
12. Budget vs Actual
13. Reports & Exports
14. Revisions & Approvals
15. Audit Trail and Document Settings

The current RAB table remains the starting point for Cost Breakdown. Preserve its import/export and price-reference workflows.

## 9. Delivery phases and acceptance criteria

### Phase 0 — Safety and baseline
- Capture current schema, API contract, RAB baseline and test fixtures.
- Add regression tests for all current calculations and CRUD/auth/export behavior.
- Confirm a durable production persistence decision before enabling multiple live documents.

**Exit:** current 2027 RAB behavior is covered by tests and can be restored from a known baseline.

### Phase 1 — Multi-document foundation
- Add document CRUD and document-scoped authorization.
- Migrate singleton settings/items into the initial RewangOS 2027 document.
- Add document selector and document overview.
- Preserve existing data and existing item editing.

**Exit:** two separate RAB documents can be created and edited without data crossover; original 24 items and financial baseline remain intact.

### Phase 2 — Cost engine
- Add CAPEX/OPEX classification and one-time/recurring/variable behavior.
- Add recurrence schedule, duration, escalation and tax calculation rules.
- Add cost summary by category and period.

**Exit:** test cases cover monthly, annual, one-time and variable costs across short and long horizons.

### Phase 3 — Revenue and projection
- Add revenue model types and assumption editor.
- Generate monthly projections for selected horizon.
- Add conservative/base/optimistic scenarios.
- Add projected P&L and cash flow.

**Exit:** projections are reproducible and scenario changes do not mutate the approved baseline.

### Phase 4 — Investment analysis
- Add cumulative cash flow, ROI and BEP.
- Add sensitivity analysis for key drivers.
- Display assumptions and formulas beside each metric.

**Exit:** edge cases such as negative cash flow, no revenue and no break-even are handled transparently.

### Phase 5 — Actuals and reconciliation
- Record actual expenses and revenue.
- Attach evidence and verification status.
- Compare actuals with the approved budget and forecast.
- Add variance and remaining-budget reporting.

**Exit:** each actual transaction is document-scoped, traceable and reconciled to the chosen baseline.

### Phase 6 — Approval and reporting
- Add role-based approvals, immutable snapshots and audit history.
- Add complete PDF/Excel reports.
- Add backup and restore procedures.

**Exit:** an approved document can be reviewed and exported with a complete financial audit trail.

## 10. Regression and quality gates

Every phase must pass:
- frozen dependency install;
- production build;
- lint;
- API tests;
- database migration tests from both empty and existing 2027 baseline databases;
- document isolation tests;
- financial-engine unit tests;
- authorization tests;
- import/export round-trip tests;
- responsive UI smoke tests.

Required invariant tests:
1. A user cannot read or mutate another document without access.
2. A document's budget item cannot reference another document's category.
3. A new revision never overwrites an approved snapshot.
4. Actual transactions survive budget revisions.
5. Changing one scenario does not alter another scenario.
6. Money calculations are deterministic and follow documented rounding.
7. Existing RewangOS 2027 baseline totals remain unchanged after migration.

## 11. Explicit non-goals for the first release

- Full double-entry accounting and general ledger.
- Payroll/HRIS.
- Procurement marketplace and vendor bidding.
- Bank payment execution.
- Automatic integration with every project application.
- Cross-project consolidated financial reporting.
- Microservices decomposition.

## 12. Open technical decisions before production implementation

1. Select durable PostgreSQL hosting/provider and connection strategy.
2. Select object storage for transaction evidence and document attachments.
3. Confirm whether the first release is single-owner/personal or multi-user with invitations.
4. Confirm approval authority and whether approval is required for every RAB or configurable per document.

Until these decisions are resolved, implementation can safely proceed on domain contracts, financial-engine tests, and local database migrations, but production multi-document persistence should not be enabled on ephemeral SQLite.
