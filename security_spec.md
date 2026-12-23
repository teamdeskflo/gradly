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

## 3. Parent & Teacher Progress Sharing Invariants
1. **Single-Use 48-Hour Invites (`progressInvites/{inviteCode}`)**:
   - Only verified students owning `workspaceId` can create/revoke/delete invites.
   - `list` is strictly limited to `studentUid == request.auth.uid`. No viewer can enumerate codes.
   - Redemption requires `status == 'active'`, `usedByUid == ''`, `request.time < expiresAt`, `request.auth.uid != studentUid`, and atomic `writeBatch` creating/updating `progressLinks/{workspaceId}_{viewerUid}` as `'pending'`.
2. **Authoritative Access Grant (`progressLinks/{workspaceId}_{viewerUid}`)**:
   - Viewers can NEVER self-approve (`status == 'approved'`), change `role`, expand `allowedSubjectIds`, or impersonate another student.
   - Only the student owner can transition `pending -> approved`, `pending -> declined`, `approved -> removed`, or adjust `allowedSubjectIds` for teachers.
   - Removal takes effect synchronously via `get()` check on every viewer read.
3. **Strict Viewer Read Isolation (`analyticsSnapshots/{workspaceId}`)**:
   - Viewers can NEVER read student collections (`workspaces`, `subjects`, `chapters`, `topics`, `resources`, `studioNotes`, `studyTasks`, `dailyReviews`, `scheduleEvents`, `studySessions`, `revisionItems`, `revisionLogs`, `activityEvents`, `assistantThreads`, `assistantMessages`, `users`, `userSettings`).
   - Approved **parents** can read all subject snapshots for that student's workspace (including `__unassigned__`).
   - Approved **teachers** can read ONLY subject snapshots where `subjectId in link.allowedSubjectIds`.
   - `accountRole` on `userSettings/{uid}` cannot be downgraded from `'viewer'` to `'student'`.

### Sharing Red-Team Payloads
1. **Viewer Self-Approval**: Viewer creates `progressLinks/{wsId}_{viewerUid}` with `status: 'approved'` -> `PERMISSION_DENIED`.
2. **Invite Reuse / Expiry Bypass**: Viewer redeems an invite with `status: 'used'` or past `expiresAt` -> `PERMISSION_DENIED`.
3. **Teacher Subject Escalation**: Teacher queries `analyticsSnapshots/{wsId}/subjects` without `subjectId in allowedSubjectIds` or reads an unshared subject ID -> `PERMISSION_DENIED`.
4. **Role Escalation via Invite Redemption**: Viewer redeems a `teacher` invite while setting `role: 'parent'` on `progressLinks` -> `PERMISSION_DENIED`.
5. **Post-Removal Access**: Removed viewer (`status: 'removed'`) reads `analyticsSnapshots/{wsId}` or any subject snapshot -> `PERMISSION_DENIED`.
6. **Student Data Snooping**: Approved parent tries `get /chapters/{id}`, `list /resources`, or `list /studyTasks` for the student -> `PERMISSION_DENIED`.
7. **Invite Enumeration**: Viewer runs `list /progressInvites` -> `PERMISSION_DENIED`.

