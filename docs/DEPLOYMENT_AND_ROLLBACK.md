# DEPLOYMENT & ZERO-DATA-LOSS ROLLBACK RUNBOOK — RESHOES ECOSYSTEM

## 1. Environment Variables Required in Production
Configure via secret manager / Cloud Run environment (never commit real secrets):
- `NODE_ENV=production`
- `PORT=3000` (auto-bound by runtime)
- `SESSION_SECRET` — strong random 32+ byte secret for HMAC-signed workshop sessions
- `GEMINI_API_KEY` — optional for Owner AI Financial Narrative, AI Business Copilot & AI Shoe Assessment (graceful deterministic fallback remains active when omitted)
- `ALLOWED_ORIGINS` — optional comma-separated explicit browser origins allowed in production CORS alongside same-host, `localhost`, `capacitor://localhost`, and `*.run.app`
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` — optional when external Supabase PostgreSQL cloud backup & normalized BI table sync are enabled

## 2. Database & Security Rules Migration Sequence
1. **Pre-Update Backup (Zero Data Loss)**:
   - Export JSON snapshot from Owner Command Center / `GET /api/backup/export` or trigger `POST /api/backup/supabase/push` (`label: "pre_update"`).
   - Local SQLite database (`reshoes.db`) automatically runs `PRAGMA wal_checkpoint(TRUNCATE)` on idle & graceful `SIGTERM`/`SIGINT` shutdown, preserving orders, POS history, and BI collections across restarts.
2. **PostgreSQL / Supabase Additive Migration**:
   - Apply `supabase/migrations/007_reshoes_bi_operational_ecosystem.sql` (strictly additive `CREATE TABLE IF NOT EXISTS` & `CREATE INDEX IF NOT EXISTS` for the 16 BI tables; zero destructive drops on existing `orders`, `shoes`, `technicians`, `work_assignments`, or `workshop_backups`).
3. **Firebase Firestore Security Rules**:
   - Deploy `firestore.rules` (verifies `isWorkshopOwner(workshopId)` strictly for `biConfig` and all 12 Owner-only BI ledger record kinds while preserving existing technician/admin workflow permissions).
   - Validate rules with `npm run lint` and `npx tsx --test tests/firestoreRules.test.ts`.

## 3. Build, Verification & Production Boot
```bash
npm ci
npm run lint
npm test
npm run build
NODE_ENV=production node server.ts
```
Verify startup logs report `ReShoes Technician server + Realtime WS listening on http://0.0.0.0:3000` and test health:
```bash
curl -s http://127.0.0.1:3000/api/health
```
Confirm Owner-only endpoint rejects unauthenticated/non-Owner requests:
```bash
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/api/owner/bi/overview
# Expected: 401 or 403
```

## 4. Safe Rollback Procedure (Without Losing Active Workshop Data)
1. **Stop New Mutating Traffic / Drain Active Requests**: Send `SIGTERM` to current revision so `server.ts` executes `flushBackendPersistence('shutdown', { pushSupabase: true })` and cleanly closes SQLite WAL.
2. **Preserve Additive Database Tables**: Do NOT drop the additive BI tables in `007_reshoes_bi_operational_ecosystem.sql` or reset SQLite `kv_store` keys — earlier server revisions safely ignore unknown `kv_store` keys and additive PostgreSQL tables.
3. **Restore Prior Application Revision**: Redeploy prior container image / commit hash while keeping existing persistent SQLite volume (`reshoes.db`) or hydrating from the `pre_update` backup (`POST /api/backup/restore` or `POST /api/backup/supabase/restore`).
4. **Post-Rollback Smoke Check**: Verify `/api/health`, login as Owner, confirm latest `orders`, `shoes`, and `paymentTransactions` counts match pre-deploy baseline.
