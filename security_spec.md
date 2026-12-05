# Security Specification — No Me Lavo Integral Vehicle Consultation

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` and its subcollections (`vehicles`, `notifications`, `lookupAudits`) MUST be readable and writable exclusively by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or a bootstrapped verified admin.
2. **Master Gate Relational Integrity**: Every subcollection write (`vehicles`, `notifications`, `lookupAudits`) MUST verify the parent `/users/{userId}` document exists and its `ownerId == request.auth.uid`, and every `VehicleNotification` MUST reference an existing parent vehicle under `/users/{userId}/vehicles/{vehicleId}`.
3. **Ley 1581 de 2012 PII Minimization**: Raw Colombian cédula numbers are NEVER permitted in Firestore documents or audit logs; only masked strings (`CC ••••123`, `maxLength: 32`) are allowed.
4. **Immutable Ownership & Temporal Integrity**: `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` MUST equal `request.time`.
5. **Strict Key & Size Enforcement (Anti-Shadow-Field & Anti-DoW)**: Every entity enforces `.keys().hasAll(...)` + `.keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on every named update action, `.size()` bounds on every string/list, and `isValidId()` regex on all single-document path IDs.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read** of `/users/u1/vehicles/v1`.
2. **Unverified email write** (`email_verified: false`) creating `/users/u1`.
3. **Cross-tenant get** (`uid: u2` reading `/users/u1/vehicles/v1`).
4. **Cross-tenant list scraping** (`uid: u2` listing `/users/u1/vehicles`).
5. **Identity spoofing** (`uid: u1` creating `/users/u1/vehicles/v1` with `ownerId: "u2"`).
6. **Shadow field injection** (`isAdmin: true` or `rawCedula: "1020304050"` in `/users/u1`).
7. **ID poisoning** (1,500-char junk string or `../` as `{vehicleId}`).
8. **Invalid Colombian plate format** (`plate: "INVALID999"` in `/users/u1/vehicles/v1`).
9. **Client-forged timestamp** (`createdAt` set to past date instead of `request.time`).
10. **Immutable field mutation** (updating `ownerId` or `createdAt` on `/users/u1/vehicles/v1`).
11. **Oversized array / invalid lead days** (`reminderLeadDays: [1,2,3,4,5,6,7,8]` or `["30"]`).
12. **Orphaned notification** (creating `/users/u1/notifications/n1` pointing to a nonexistent `vehicleId`).
