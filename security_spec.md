# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: User profile documents in `/users/{userId}` may only be read, created, or updated by the verified authenticated user matching `userId == request.auth.uid`. Blanket `list` is forbidden.
2. **Workspace Ownership & Master Gate**: Every division, employee, quarterly assessment, and work log belongs to a parent `/workspaces/{workspaceId}` document. Access is strictly gated on verified workspace ownership or explicit membership in `/workspaces/{workspaceId}/members/{uid}`.
3. **Immutable Ownership & Provenance**: `ownerId`, `workspaceId`, `employeeId`, `createdAt`, and `loggedBy` cannot be reassigned after creation.
4. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` via Firestore `serverTimestamp()`.
5. **Bounded Arrays & Strings**: All IDs match `^[a-zA-Z0-9_-]+$` and `<= 128` chars; all text fields have explicit `.size()` bounds; indicator and score arrays are capped at `<= 15` items.
6. **Terminal State Locking**: Once a quarterly assessment reaches `status == 'approved'`, only the workspace owner may reopen or modify it.
7. **Self-Role Escalation Prevention**: Users cannot assign themselves `'owner'` role in another user's workspace or overwrite existing membership roles.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on User**: `{ uid, displayName, email, role: "manager", isAdmin: true, createdAt, updatedAt }` -> Denied (`hasOnly` rejects `isAdmin`).
2. **Identity Spoofing on Workspace Create**: `{ name: "Corp", ownerId: "other_uid", createdAt, updatedAt }` -> Denied (`ownerId == request.auth.uid`).
3. **Unverified Email Write**: Authenticated token with `email_verified: false` attempting any write -> Denied.
4. **Cross-Workspace Reference Poisoning**: Creating an employee in `ws_A` with `workspaceId: "ws_B"` -> Denied (`incoming().workspaceId == workspaceId`).
5. **1.5KB Document ID Poisoning**: Creating `/employees/<1500_char_string>` -> Denied (`isValidId` rejects `> 128`).
6. **Client Timestamp Forgery**: Creating a worklog with `createdAt: "2020-01-01T00:00:00Z"` -> Denied (`createdAt == request.time`).
7. **Blanket List Query Scraping**: `list` query on `/workspaces` without `where('ownerId', '==', uid)` -> Denied (`resource.data.ownerId == request.auth.uid`).
8. **Score Range Tampering**: Creating an assessment with `totalScore: 999` or negative score -> Denied (`totalScore >= 0 && totalScore <= 100`).
9. **Locked Approved Assessment Tampering**: Member updating an `'approved'` assessment -> Denied by terminal state lock.
10. **Unbounded Array Injection**: Division template with `indicators` array containing 50 items -> Denied (`indicators.size() <= 15`).
11. **Missing Required Keys on Assessment**: Omitting `ratingCategory` or `quarter` -> Denied (`hasAll` rejects).
12. **Immutable Field Mutation**: Updating an existing worklog's `loggedBy` or `assessmentId` -> Denied.
