# InkOver Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: Teacher email addresses are stored exclusively in `/users/{userId}` and are readable/writable only by the owning UID (`request.auth.uid == userId`). Shared presentations, cloud links, and live classrooms store only non-PII `authorName` / `hostName` display strings.
2. **Verified Identity**: Every teacher write operation requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership, Permanent Class ID & Creation Timestamps**: `uid`, `ownerUid`, `authorUid`, `hostUid`, `classCode`, and `createdAt` can never be reassigned after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Master Gate Relational Integrity**: Subcollection slide documents under `/shared_decks/{deckId}/slides/{slideId}`, `/personal_decks/{deckId}/slides/{slideId}`, `/cloud_links/{linkId}/slides/{slideId}`, and `/live_classes/{classCode}/slides/{slideId}` derive read/write authorization via `get()`/`exists()` on their parent deck or live classroom document.
5. **Live Classroom Isolation & Guest Safety**: Students may `get` an exact known `/live_classes/{classCode}` room and its active slide, and write only their own `/participants/{participantId}` presence record while `isActive == true`, without listing other teachers' classes or other students' participant records.
6. **Bounded Payloads**: Every string, ID, list (`tags`, `strokes`, `elements`), and `backgroundAsset` has strict upper size bounds to prevent denial-of-wallet and 1MB overflow attacks.
7. **Role Lock**: Users can only register with `role == 'teacher'` and cannot escalate privileges.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/personal_decks/{deckId}` -> `PERMISSION_DENIED`.
2. Unverified email (`email_verified: false`) attempting to create `/shared_decks/{deckId}` or `/live_classes/{classCode}` -> `PERMISSION_DENIED`.
3. User A attempting to `get` or `list` `/users/{userB}` (PII leak) -> `PERMISSION_DENIED`.
4. User A attempting to `list` `/personal_decks` without `where('ownerUid', '==', uid)` -> `PERMISSION_DENIED`.
5. Shadow update injecting `isAdmin: true` on `/users/{userId}` -> `PERMISSION_DENIED` (`keys().hasOnly`).
6. Self-escalating `role: 'admin'` on `/users/{userId}` create -> `PERMISSION_DENIED`.
7. Forging `authorUid` / `hostUid` to another teacher's UID on `/shared_decks/{deckId}` or `/live_classes/{classCode}` create -> `PERMISSION_DENIED`.
8. Non-host teacher or student attempting to overwrite `/live_classes/{classCode}` or its `/slides/{slideId}` -> `PERMISSION_DENIED`.
9. Client-spoofed `createdAt` or `updatedAt` not matching `request.time` -> `PERMISSION_DENIED`.
10. Oversized ID path (`deckId` > 128 chars or invalid `classCode`) -> `PERMISSION_DENIED`.
11. Unbounded `tags` (> 8 items) or `strokes` (> 500 items) or `backgroundAsset` (> 550KB) -> `PERMISSION_DENIED`.
12. Guest or student attempting to `list` `/live_classes` or `/live_classes/{classCode}/participants` -> `PERMISSION_DENIED`.
