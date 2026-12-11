# TESTING STRATEGY — RESHOES BUSINESS INTELLIGENCE & POS ECOSYSTEM

## 1. Test Pyramids & Coverage Targets
- **Unit & Formula Verification (`tests/biEcosystem.test.ts`)**:
  - Integer Rupiah Cash Flow math (inflows, outflows, refund net-down, cash runway null safety when cash flow is positive or insufficient history).
  - Break-Even analysis (monthly, daily, accounting vs cash BEP, safety margin, divide-by-zero / negative contribution margin guardrails).
  - Budget vs Actual (variance Rp & %, zero-budget safety, `APPROVED` lock enforcement, revision log integrity).
  - Revenue, Profit & Demand forecasting (3 scenarios, data sufficiency warnings).
  - Technician Performance weighted scoring (configurable weights, out-of-control hold/damage exclusions, fairness).
  - Customer Lifetime Value (historical contribution margin CLV, retention-weighted predicted CLV, zero-double-counting).
  - Loyalty & Referral math (point earning only on paid transactions, refund/reversal point deduction, self-referral blocking, duplicate reward blocking).
- **Integration & Transactional Engine Tests (`tests/biEcosystem.test.ts`)**:
  - **POS Order Service Editing (`updateOrderDetails`)**: Updating `ShoeServiceLine[]`, updating primary `serviceCode`/`serviceName`, recalculating `posSubtotalRp` / `totalBillRp`, preventing edits below `amountPaidRp`, preserving `APPROVED` QC stages while syncing non-approved stages cleanly, and audit log emission.
  - **BOM Automatic Material Consumption**: Consuming inventory on stage completion with idempotency key prevention of double-deduction, stock ledger movement linkage, and controlled reversal.
  - **Digital SOP Checklist**: Versioning, execution snapshot creation, immutability after completion (`409`), QC verification.
  - **Pickup & Delivery Workflow**: Valid state machine transitions + rejection of invalid shortcuts.
  - **Financial Anomaly Scan**: Detection of unusual refunds, high discounts, material consumption spikes, and OPEX anomalies + investigation status workflow.
- **AI & RBAC Security Tests (`tests/biEcosystem.test.ts`, `tests/firestoreRules.test.ts`)**:
  - Strict `OWNER`-only HTTP `403` enforcement for `ADMIN`, `QC_INSPECTOR`, and `TECHNICIAN` across BI endpoints (`/api/owner/bi/*`, copilot, shoe assessment, budgets, cashflow, loyalty, anomalies).
  - AI Business Copilot fallback behavior when `GEMINI_API_KEY` is missing (honest insufficient-data notice, zero hallucinated KPIs).
  - AI Shoe Condition Assessment human verification & pricing approval gate.
  - Firestore blueprint alignment & ESLint security rule checks (`tests/firestoreRules.test.ts`).
- **Regression Verification**:
  - All existing `queueEngine.test.ts`, `migration004.postgres.test.ts`, `addendum.integration.test.ts`, `uwsae.test.ts`, and `firestoreRules.test.ts` remain green.
  - Full TypeScript typecheck, ESLint (`npm run lint`), and Vite production build (`npm run build`).
