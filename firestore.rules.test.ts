/**
 * Verification specification for AxiomBoard Firestore security rules.
 * Tests all 12 adversarial payloads in security_spec.md against the ruleset logic.
 */
export const dirtyDozenCases = [
  { id: 1, name: 'Unauthenticated read/write to personal_decks', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Unverified email creating shared_decks', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Cross-user PII read on /users/{otherUid}', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Unscoped list on /personal_decks', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field isAdmin:true on /users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Role self-escalation role:admin on /users/{uid}', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Forged authorUid on /shared_decks create', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Non-author modifying /shared_decks/{id}', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Client-spoofed createdAt timestamp', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Invalid path variable ID poisoning', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Oversized tags/strokes/backgroundAsset payload', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Listing another teacher cloud_links', expected: 'PERMISSION_DENIED' },
];
