# AxiomBoard Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: Teacher email addresses are stored exclusively in `/users/{userId}` and are readable/writable only by the owning UID (`request.auth.uid == userId`). Shared presentations and cloud links store only non-PII `authorName` display strings.
2. **Verified Identity**: Every write operation requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Creation Timestamps**: `uid`, `ownerUid`, `authorUid`, and `createdAt` can never be reassigned after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Master Gate Relational Integrity**: Subcollection slide documents under `/shared_decks/{deckId}/slides/{slideId}`, `/personal_decks/{deckId}/slides/{slideId}`, and `/cloud_links/{linkId}/slides/{slideId}` derive read/write authorization via `get()`/`exists()` on their parent deck document.
5. **Bounded Payloads**: Every string, ID, list (`tags`, `strokes`, `elements`), and `backgroundAsset` has strict upper size bounds to prevent denial-of-wallet and 1MB overflow attacks.
6. **Role Lock**: Users can only register with `role == 'teacher'` and cannot escalate privileges.

## 2. The "Dirty Dozen" Adversarial Payloads
1. Unauthenticated read/write to `/personal_decks/{deckId}` -> `PERMISSION_DENIED`.
2. Unverified email (`email_verified: false`) attempting to create `/shared_decks/{deckId}` -> `PERMISSION_DENIED`.
3. User A attempting to `get` or `list` `/users/{userB}` (PII leak) -> `PERMISSION_DENIED`.
4. User A attempting to `list` `/personal_decks` without `where('ownerUid', '==', uid)` -> `PERMISSION_DENIED`.
5. Shadow update injecting `isAdmin: true` on `/users/{userId}` -> `PERMISSION_DENIED` (`keys().hasOnly`).
6. Self-escalating `role: 'admin'` on `/users/{userId}` create -> `PERMISSION_DENIED`.
7. Forging `authorUid` to another teacher's UID on `/shared_decks/{deckId}` create -> `PERMISSION_DENIED`.
8. User B attempting to overwrite or delete User A's `/shared_decks/{deckId}` or its `/slides/{slideId}` -> `PERMISSION_DENIED`.
9. Client-spoofed `createdAt` or `updatedAt` not matching `request.time` -> `PERMISSION_DENIED`.
10. Oversized ID path (`deckId` > 128 chars or containing invalid chars like `../`) -> `PERMISSION_DENIED`.
11. Unbounded `tags` (> 8 items) or `strokes` (> 500 items) or `backgroundAsset` (> 550KB) -> `PERMISSION_DENIED`.
12. Enumerating `/cloud_links` belonging to another teacher via `list` -> `PERMISSION_DENIED`.
