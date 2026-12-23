# KMax Stage 1 Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation**: Every user profile, setting, workspace, subject, section, chapter, topic, and activity event belongs to exactly one `request.auth.uid`. Cross-user reads, lists, updates, and deletes are forbidden.
2. **Email Verification Gate**: All mutating operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **No PII Listing**: `users` and `userSettings` disallow `list` queries completely. Single-doc `get` is restricted to `request.auth.uid == userId`.
4. **Parent Existence & Ownership (Relational Sync)**:
   - A `subject` cannot be created unless `workspaceId` exists (post-batch `getAfter`) and belongs to `request.auth.uid`.
   - A `section` cannot be created unless both `workspaceId` and `subjectId` belong to `request.auth.uid`.
   - A `chapter` cannot be created unless `workspaceId` and `subjectId` belong to `request.auth.uid`.
   - A `topic` cannot be created unless `workspaceId`, `subjectId`, and `chapterId` belong to `request.auth.uid`.
   - An `activityEvent` cannot be created unless `workspaceId` belongs to `request.auth.uid`.
5. **Immutable Identity & Temporal Integrity**:
   - `ownerId`, `workspaceId`, `subjectId`, `chapterId`, and `createdAt` cannot be modified after creation.
   - `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Mastery vs Resource Separation**: `softCopyNotes` and `hardCopyNotes` are top-level boolean fields completely separate from the `checklist` map of 14 learning milestones.
7. **Strict Keys & Size Boundaries**: Every write validates allowed keys via `hasAll`/`hasOnly` (on create) and `affectedKeys().hasOnly(...)` (on update), plus string `.size()` and array `.size()` limits to prevent payload poisoning and shadow fields.
8. **Activity Events Immutability**: Activity events are append-only by their owner (no updates allowed; delete allowed so account cleanup works).

## 2. The "Dirty Dozen" Malicious Payloads
1. **Cross-User Workspace Read**: User B executes `get /workspaces/wsA` owned by User A -> `PERMISSION_DENIED`.
2. **Blanket Chapter List Scraping**: User B queries `list /chapters` without `where('ownerId', '==', uidB)` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Create**: User B creates `/subjects/s1` with `ownerId: uidA` -> `PERMISSION_DENIED`.
4. **Orphaned Chapter Injection**: User A creates `/chapters/c1` referencing non-existent `subjectId: 'ghost_sub'` -> `PERMISSION_DENIED`.
5. **Cross-Tenant Subject Hijack**: User B creates `/chapters/c2` referencing User A's `subjectId` -> `PERMISSION_DENIED`.
6. **Shadow Field Injection**: User A updates `/chapters/c1` adding `{ isAdmin: true }` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: User A creates `/workspaces/ws1` with `createdAt: Timestamp(2020)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: User A creates `/subjects/<200-char-invalid-id!@#>` -> `PERMISSION_DENIED`.
9. **Value Poisoning (Type/Size)**: User A updates `/chapters/c1` setting `title` to a 5000-character string or `softCopyNotes: "yes"` -> `PERMISSION_DENIED`.
10. **Owner Reassignment**: User A updates `/chapters/c1` changing `ownerId` to `uidB` -> `PERMISSION_DENIED`.
11. **Unverified Email Write**: Token with `email_verified: false` attempts to create `/workspaces/ws2` -> `PERMISSION_DENIED`.
12. **PII Directory Listing**: Signed-in User B runs `list /users` -> `PERMISSION_DENIED`.
