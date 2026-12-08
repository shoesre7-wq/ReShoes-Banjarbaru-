# ReShoes Banjarbaru Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Default-Deny Baseline**: Every unmapped or unauthorized document path under `/databases/{database}/documents` is rejected by a root catch-all deny rule.
2. **Verified Identity Mandatory**: All user/workshop reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Bootstrapped Owner Authority**: Only `shoesre7@gmail.com` (with `email_verified == true`) or an Owner-granted `staffAccess` record with `role == 'OWNER' && active == true` holds Owner privileges (`members`, `staffAccess`, `ownerPinRecords`, destructive deletes, and full workshop administration).
4. **No Self-Assigned Privileges**: Users registering `/users/{userId}` can only assign `role == 'USER'` and `uid == request.auth.uid`, and cannot escalate to `OWNER`, `ADMIN`, `QC_INSPECTOR`, or `TECHNICIAN`.
5. **Relational Workshop Containment (Master Gate)**: All subcollections under `/workshops/{workshopId}/...` must reference an existing `/workshops/{workshopId}` parent document on creation (`exists(...)`), enforce matching `data.workshopId == workshopId`, and authenticate against Owner/Admin/`staffAccess/{uid}`.
6. **PII Isolation**:
   - `/workshops/{workshopId}/customers/{customerId}` (customer phone, address) is readable/writable ONLY by `isWorkshopOwner(workshopId)` or `isWorkshopAdmin(workshopId)`.
   - `/workshops/{workshopId}/members/{memberId}` (staff email) is readable ONLY by `isWorkshopOwner(workshopId)`, `isWorkshopAdmin(workshopId)`, or the exact matching staff member (`resource.data.email == request.auth.token.email`).
   - `/workshops/{workshopId}/configDocs/ownerPinRecords` (scrypt PIN hashes) is strictly restricted to `isWorkshopOwner(workshopId)`.
   - `/workshops/{workshopId}/configDocs/{invites|partners}` and sensitive financial `ledgerRecords` (`OPEX`, `OTHER_FIN`, `FIN_SNAPSHOT`, `PAYROLL`, `PAYROLL_PAYMENT`, `ADJUSTMENT`, `PAYMENT_TX`, `WA_LOG`) are restricted to Owner/Admin.
7. **Schema & Size Hardening (Anti-Poisoning / Anti-DoW)**:
   - Every document ID path variable is checked with `isValidId()` (`1..128` chars matching `^[a-zA-Z0-9_\-]+$`).
   - Every `create` checks exact key sets via `hasAll` + `hasOnly`; every `update` is wrapped in `isValid[Entity](incoming())` and enforces `affectedKeys().hasOnly(...)`.
   - Every string and list has explicit `.size()` boundaries matching `firebase-blueprint.json` (`imageDataUrl <= 850000`, `serviceLines <= 20`, `itemsList <= 250`).
8. **Temporal Integrity & Immortality**:
   - `createdAt == request.time` on create; `updatedAt == request.time` on update.
   - `createdAt`, `id`, `workshopId`, and `createdByUid` are immutable after creation.
9. **Terminal State Locking**:
   - Archived orders (`status == 'ARCHIVED'`), archived shoes (`status == 'ARCHIVED'`), and archived assignments (`status == 'ARCHIVED'`) cannot be modified by non-Owner/non-Admin users.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)

1. **Ghost Field Shadow Injection (`orders` create)**: Adding `"isFree": true` or `"shadowRole": "OWNER"` alongside valid Order fields -> rejected by `data.keys().hasOnly(...)`.
2. **Email Spoofing Without Verification (`workshops` create)**: Sending `request.auth.token.email == 'shoesre7@gmail.com'` with `email_verified: false` -> rejected by `isBootstrappedOwner()`.
3. **Self-Assigned Admin Escalation (`users/{uid}` create)**: Creating `/users/{uid}` with `"role": "OWNER"` or `"role": "ADMIN"` -> rejected by `data.role == 'USER'`.
4. **Cross-Tenant PII Theft (`customers` get/list)**: Technician or external signed-in user reading `/workshops/reshoes_main/customers/{id}` -> rejected by `isWorkshopOwner || isWorkshopAdmin`.
5. **PIN Hash Exfiltration (`configDocs/ownerPinRecords` get)**: Admin or external signed-in user reading `ownerPinRecords` -> rejected by `isWorkshopOwner(workshopId)`.
6. **Blanket Unscoped Query (`members` list)**: Signed-in external user running `getDocs(collection(db, 'workshops/reshoes_main/members'))` without matching `email` -> rejected by `allow list`.
7. **Oversized ID Poisoning (`orders` create)**: Using a 1,500-character document ID or an ID with invalid characters (`../../evil`) -> rejected by `isValidId()`.
8. **1MB+ Blob Exhaustion (`photos` create)**: Uploading `imageDataUrl` larger than `850,000` chars -> rejected by `data.imageDataUrl.size() <= 850000`.
9. **Client Timestamp Forgery (`orders` create/update)**: Passing a client-forged `createdAt` or `updatedAt` instead of `request.time` -> rejected by `data.createdAt == request.time` / `data.updatedAt == request.time`.
10. **Immutable Field Mutation (`orders` update)**: Updating `createdByUid` or `createdAt` during an update -> rejected by immutability & `affectedKeys().hasOnly(...)`.
11. **Terminal State Tampering (`assignments` update by technician)**: Technician attempting to modify an assignment whose `existing().status == 'ARCHIVED'` or injecting `wageSnapshotRp` -> rejected by terminal lock & technician action `affectedKeys().hasOnly(...)`.
12. **Unbounded Array Flood (`configDocs` create)**: Submitting `itemsList` with 300 elements (exceeding max `250`) or `serviceLines` with 30 items on a `shoe` (exceeding max `20`) -> rejected by `.size()` guards.
