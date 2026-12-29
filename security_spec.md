# Security Specification — Troppa Persistent Cloud Database (Firestore)

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every document under `/users/{userId}` and ALL 11 subcollections (`vehicles`, `fines`, `insurancePolicies`, `maintenances`, `purchases`, `vehicleHistories`, `pdfReports`, `notifications`, `lookupAudits`, `troppiConversations`, `files`) MUST be readable and writable exclusively by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or a bootstrapped verified admin. Root `/users` listing is permanently denied (`allow list: if false`).
2. **Unique Permanent UID & Master Gate Relational Integrity**: Every user account is keyed deterministically by Firebase Auth's permanent UID at `/users/{userId}`. Every subcollection write MUST verify `parentUserExists(userId)` (`exists(/users/{userId})` with `ownerId == userId`), and every `allow list` on subcollections MUST evaluate `existing().ownerId == userId`.
3. **Troppi Privacy Gate (Server-Enforced)**: Writes to `/users/{userId}/troppiConversations/{conversationId}` MUST verify via `get(/users/{userId})` that `privacySettings.saveTroppiConversations == true` (fail-closed if disabled!).
4. **Private File Storage Confinement**: Every document in `/users/{userId}/files/{fileId}` MUST enforce `storagePath.matches('^users/' + userId + '/[a-zA-Z0-9_./\\-]+$')`, block `..` traversal, restrict `sizeBytes <= 10485760`, and allow only `['image/webp', 'image/png', 'image/jpeg', 'application/pdf']`.
5. **Provider Data Retention & Ley 1581 de 2012 Minimization**:
   - Raw Colombian cédula / document numbers are NEVER permitted in Firestore documents or audit logs; only masked strings (`CC ••••123`, `maxLength: 32`) are allowed.
   - Authorized API vehicle history caches (`vehicleHistories`) enforce `retentionPolicyDays` strictly bounded `1..90` (default 30 days) with explicit `expiresAt`.
   - Troppi conversations enforce `retentionDays` strictly bounded `1..90` with explicit `expiresAt` and bounded message array (`1..40`).
   - PDF reports store cryptographic verification metadata (`sha256Hex`, `mimeType`, `sizeBytes <= 10MB`) rather than raw binary blobs (protecting Firestore's 1MB doc limit).
6. **Immutable Ownership & Temporal Integrity**: `ownerId`, `uid`, `plate`, and `createdAt` are immutable after creation; `createdAt`, `lastLoginAt` (on create/login), and `updatedAt` MUST equal `request.time`.
7. **Strict Key, Format & Size Enforcement (Anti-Shadow-Field & Anti-DoW)**: Every entity and nested map enforces `.keys().hasAll(...)` + `.keys().hasOnly(...)`, `affectedKeys().hasOnly(...)` on updates, `.size()` bounds on every string and array, numeric ranges, and `isValidId()` regex on all single-document path IDs. `UserVehicle` extended attributes (`vehicleClassLabel`, `bodywork`, `fuelType`, `sideImageStoragePath`, `authorizedTechnicalInfo`, `lookupHistory <= 15`) strictly enforce owner path confinement, masked-only technical identifiers, and zero shadow keys.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/u1`, `/users/u1/vehicles/v1`, or `/users/u1/files/f1`.
2. **Unverified email write** (`email_verified: false`) creating `/users/u1` or `/users/u1/purchases/p1`.
3. **Cross-tenant PII get** (`uid: u2` reading `/users/u1` or `/users/u1/troppiConversations/c1`).
4. **Root user scraping** (`list` on `/users`).
5. **Identity / UID spoofing** (`uid: u1` creating `/users/u1/fines/f1` with `ownerId: "u2"`).
6. **Shadow field injection** (`isAdmin: true`, `rawCedula: "1020304050"`, or unknown key inside `driverDocs` / `privacySettings` / `preferences`).
7. **ID poisoning** (1,500-char junk string or `../` as `{vehicleId}`, `{fineId}`, `{fileId}`, or `{conversationId}`).
8. **XSS / storage path traversal** (`photoURL: "javascript:alert(1)"` or `files.storagePath: "users/u2/vehicles/v1/doc.pdf"` or `"users/u1/../u2/secret.pdf"`).
9. **Client-forged timestamp** (`createdAt`, `lastLoginAt`, or `updatedAt` set to past date instead of `request.time`).
10. **Immutable field mutation** (updating `uid`, `ownerId`, `plate`, or `createdAt` on `/users/u1` or `/users/u1/vehicles/v1`).
11. **Privacy gate bypass** (creating `/users/u1/troppiConversations/c1` when `/users/u1.privacySettings.saveTroppiConversations == false`, or exceeding `messages.size() > 40` / `retentionDays > 90`).
12. **Provider retention violation / oversized binary** (creating `/users/u1/vehicleHistories/h1` with `retentionPolicyDays: 3650`, or `/users/u1/files/f1` with `sizeBytes: 50000000`).
