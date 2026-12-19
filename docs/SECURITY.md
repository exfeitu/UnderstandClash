# Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and `/users/{userId}/mastery/{nodeId}` is readable and writable ONLY by the authenticated, email-verified user whose `request.auth.uid == userId` and `data.ownerId == request.auth.uid`.
2. **Master Gate Sync**: A mastery record under `/users/{userId}/mastery/{nodeId}` cannot be created or updated unless the parent `/users/{userId}` profile document exists and belongs to `request.auth.uid`.
3. **Immutable Fields**: `ownerId`, `nodeId`, and `createdAt` are immutable after document creation.
4. **Strict Timestamps**: `createdAt` must equal `request.time` on creation; `updatedAt` must equal `request.time` on both creation and update.
5. **Strict Key & Type Bounds**: Unknown ghost fields are rejected (`hasOnly`); every string enforces explicit `.size()` bounds; all 6 dimension scores are bounded `[0, 4]`; `activeStep` is bounded `[1, 10]`.
6. **Mastery Integrity**: `status == 'mastered'` requires `verificationCount >= 1` and all 6 dimension scores `>= 2`.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/uid1/mastery/fake-ip` with `auth = null`.
2. **Unverified email write**: `CREATE /users/uid1` with `auth.token.email_verified = false`.
3. **Cross-user read (IDOR)**: `GET /users/uid2/mastery/fake-ip` signed in as `uid1`.
4. **Identity spoofing**: `CREATE /users/uid1/mastery/fake-ip` with `ownerId: "uid2"`.
5. **Ghost / shadow field injection**: `CREATE /users/uid1/mastery/fake-ip` with extra `isAdmin: true`.
6. **Oversized ID poisoning**: `CREATE /users/uid1/mastery/<200-char-invalid-id>`.
7. **Orphaned subcollection write**: `CREATE /users/uid1/mastery/fake-ip` when parent `/users/uid1` does not exist.
8. **Immutable field tampering**: `UPDATE /users/uid1/mastery/fake-ip` changing `createdAt` or `nodeId`.
9. **Spoofed timestamp**: `UPDATE /users/uid1/mastery/fake-ip` with client-supplied past `updatedAt != request.time`.
10. **Value poisoning (dimension out of range)**: `UPDATE` setting `dimConcept: 999` or string `"high"`.
11. **Mastery shortcutting**: `UPDATE` setting `status: "mastered"` while `verificationCount == 0` or `dimMechanism == 0`.
12. **Oversized notes DoW**: `UPDATE` setting `studyNotes` to 50KB string (`> 8000` chars).
