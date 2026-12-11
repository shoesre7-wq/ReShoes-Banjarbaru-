# SECURITY & PERMISSION MATRIX — RESHOES ECOSYSTEM

## 1. Strict Owner-Only Policy for Business Intelligence Ecosystem
Per explicit business policy, **ALL Business Intelligence, Financial Intelligence, Operational Intelligence, Customer Growth Analytics, Anomaly Detection, AI Copilot, AI Demand Forecasting, AI Shoe Assessment, Reports Export, and Governance Settings are restricted strictly to `OWNER`.**

## 2. Role Access Matrix
| Module / Capability | `OWNER` | `ADMIN` | `QC_INSPECTOR` | `TECHNICIAN` |
|---|---|---|---|---|
| **Queue & Production Execution** | Full | Full | QC + View | Own Claimed & Ready Queue (FIFO) |
| **Order & POS Create + Edit Order Services** | Full | Full | View Only | Denied |
| **Inventory & Partner Basic Ops** | Full | Full | View Only | Denied |
| **Payroll Summary & Payment** | Full | Operational View / Draft | Denied | Own Earnings Summary Only |
| **Owner Command Center (All 7 Workspaces)** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **Cash Flow, Budgets, Revisions & Locks** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **Break-Even & Forecasts (Rev/Profit/Demand)** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **Technician Weighted Performance & Capacity Config** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **BOM Material Recipes & Consumption Reversals** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **SOP Templates, Deliveries, Loyalty, CLV, Feedback, Referrals (BI Hub)** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **Financial Anomaly Alerts & Investigations** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **AI Business Copilot & AI Shoe Condition Assessment** | **Full Access** | **403 Forbidden** | **403 Forbidden** | **403 Forbidden** |
| **System Audit & Backup Export/Restore** | Full | Audit Log Read | Denied | Denied |

## 3. Enforcement Layers
1. **API Layer (`server.ts`)**: Every `/api/owner/*` and `/api/owner/bi/*` endpoint invokes `requireOwner(req)` verifying HMAC-signed session token AND `session.role === 'OWNER'`, returning HTTP `403` (`FORBIDDEN_OWNER_ONLY`) immediately otherwise.
2. **Engine Layer (`server/queueEngine.ts`)**: Mutating methods enforce `this.requireOwner(actorId)` inside SQLite transactions.
3. **UI Routing & Sidebar (`AppShell.tsx`, `OwnerFinancialCenterScreen.tsx`)**: Navigation links to `owner_financial_center` only render when `isOwner === true`; direct render fallback blocks non-Owners with `<EmptyStateCard title="Akses Khusus Owner" />`.
4. **Firestore Rules (`firestore.rules`)**: `isOwnerOnlyDocKind(docId)` (`biConfig`) and `isOwnerOnlyLedgerKind(recordKind)` enforce `isWorkshopOwner(workshopId)` at Firebase security layer.
5. **AI Guardrails**:
   - No `GEMINI_API_KEY` is ever exposed to the browser (`server.ts` server-side SDK only).
   - Copilot prompts only receive verified server-computed metrics and strictly forbid invented numbers or autonomous writes.
   - AI Shoe Condition Assessment defaults `humanVerified = false` and `pricingApproved = false`, requiring explicit Owner verification before pricing acceptance.
6. **Immutability & Auditability**:
   - Approved Budgets cannot be overwritten silently (revision creates `BudgetRevision` + AuditLog).
   - Completed SOP checklists are snapshot-locked and cannot be edited post-completion.
   - Payroll calculation retains flat Rp20.000 stage/pair rule unaffected by Performance Scores.
