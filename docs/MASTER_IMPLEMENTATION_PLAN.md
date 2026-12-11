# MASTER IMPLEMENTATION PLAN — RESHOES BUSINESS INTELLIGENCE & OPERATIONAL ECOSYSTEM

## 1. Repository Audit Summary & Scope
- **Existing Core Modules Preserved**:
  - `OrdersScreen.tsx` & `server/queueEngine.ts`: Multi-service POS creation, customer/partner isolation, FIFO 5-pair open queue discipline, stage locking/unlocking, QC workflow, rework workflow, flat Rp20.000 technician payroll calculation, Supabase + Firestore cloud backups & JSON import/export.
  - `financialEngine.ts` & `OwnerFinancialCenterScreen.tsx`: Double-counting-free accrual P&L engine, Daily Operations report, Service Profitability Matrix, 10 SVG charts, What-If simulator, OPEX CRUD, and Owner AI Narrative.
  - `operationalEngine.ts`: SLA, Queue bottleneck detection, QC/Rework breakdown, Technician productivity baseline.
- **Explicit User Constraints**:
  1. **Strictly `OWNER`-Only Intelligence**: All new BI, Analytics, Financial Intelligence, Operational Intelligence, Customer Growth, Anomaly Detection, AI Copilot, Demand Forecasting, and AI Shoe Assessment features and APIs are accessible ONLY to `role === 'OWNER'`.
  2. **Sidebar Grouping**: Reorganize `AppShell.tsx` navigation into collapsible section groups so modules never stack up in an overcrowded flat list.
  3. **Edit Services in Existing POS Orders**: Add service editing (`ShoeServiceLine[]`, catalog item selection, multi-service bundling, price/HPP updates, optional non-approved stage regeneration, payment delta safety, audit trail) inside `OrdersScreen.tsx` & `queueEngine.updateOrderDetails()`.

## 2. Architecture & Phased Implementation Sequence
- **Phase 1 — Type Contracts & Database Schema (`src/types/models.ts`, `server/queueEngine.ts`, `supabase/migrations/007_reshoes_bi_operational_ecosystem.sql`)**:
  - Extend `OrderUpdateInput` & `ShoeUpdateInput` with `serviceLines`, `serviceCode`, `serviceCatalogCode`, `serviceName`, `financialCategory`, `regenerateStages`.
  - Add persisted BI entities to SQLite + `ServerStateSnapshot` + `PersistedState` + Backup Export/Restore + Firestore Sync:
    `cashAccounts`, `cashTransactions`, `financialBudgets`, `budgetRevisions`, `serviceMaterialRecipes`, `materialConsumptionRecords`, `sopTemplates`, `sopExecutionRecords`, `deliveryJobs`, `loyaltyConfig`, `customerMemberships`, `loyaltyTransactions`, `customerFeedback`, `referralRecords`, `anomalyAlerts`, `aiAssessments`, `outboxEvents`, `techScoreWeights`, `capacityConfig`.
- **Phase 2 — Domain Services (`src/domain/biFinancialServices.ts`, `src/domain/biOperationalServices.ts`, `src/domain/biCustomerAiServices.ts`)**:
  - Integer-safe Rupiah arithmetic (`Math.round`), divide-by-zero safeguards, explainable breakdowns, and explicit insufficient-data guards.
- **Phase 3 — Backend Transactional Engine, Idempotent Event Outbox & OWNER APIs (`server/queueEngine.ts`, `server/aiServices.ts`, `server.ts`)**:
  - Upgrade `updateOrderDetails()` for POS service editing without disrupting `APPROVED` QC stages or FIFO queue order.
  - Add idempotent outbox processing for `PAYMENT_RECEIVED`, `PAYMENT_REVERSED`, `STAGE_COMPLETED`, `QC_APPROVED`, `ORDER_COMPLETED`, `EXPENSE_RECORDED`, `DELIVERY_COMPLETED`.
  - Add Gemini `'gemini-4-hydrogen'` server-side AI proxies for Business Copilot (grounded strictly in real computed metrics) and AI Shoe Condition Assessment (mandatory human verification & price approval gates).
  - Protect every `/api/owner/command-center/*` & `/api/owner/*` BI endpoint with explicit `session.role === 'OWNER'` check (`403 Forbidden` otherwise).
- **Phase 4 — Cloud Firestore Blueprint & Security Rules (`firebase-blueprint.json`, `firestore.rules`, `src/services/firestoreSync.ts`)**:
  - Extend `ConfigDocRecord` (`biConfig`) & `LedgerRecord` (`recordKind` BI enums) locked strictly to `isWorkshopOwner(workshopId)` so no `TECHNICIAN` or `ADMIN` can read/write sensitive Owner BI records in Firestore.
  - Lint with `@firebase/eslint-plugin-security-rules` and deploy rules via `DeployRules`.
- **Phase 5 — UI/UX Integration**:
  - Reorganize `AppShell.tsx` sidebar into clean collapsible groups (`Operasional Produksi`, `Order & Customer`, `Katalog, Stok & Tim`, `Owner Command Center`, `Laporan, Sistem & Audit`).
  - Add **Edit Layanan POS** inside `OrdersScreen.tsx` Edit Order Modal.
  - Upgrade `OwnerFinancialCenterScreen.tsx` into the Unified **Owner Business Command Center** with 7 top-level workspaces (`Executive Overview`, `Financial Intelligence`, `Operational Intelligence`, `Customer Intelligence`, `AI Intelligence`, `Reports`, `Settings`).
- **Phase 6 — Automated Testing & Verification**:
  - Expand test suite (`tests/biEcosystem.test.ts`), update `tests/firestoreRules.test.ts`, run `npm test`, `npm run lint`, `vite build`, and live HTTP verification.
