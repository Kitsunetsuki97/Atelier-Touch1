# Atelier Touch Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Single-User Ownership**: Every document under `/users/{userId}` and its subcollections (`/artworks/{artworkId}`, `/layers/{layerId}`) MUST belong exclusively to the verified Firebase Auth user whose `request.auth.uid == userId == resource.data.ownerId`.
2. **Master Gate Relational Sync (Single-`get` Check)**:
   - A `CloudArtwork` under `/users/{userId}/artworks/{artworkId}` cannot be read or written unless a single `get(/users/$(userId))` returns a non-null document whose `ownerId == request.auth.uid`.
   - A `CloudArtworkLayer` under `/users/{userId}/artworks/{artworkId}/layers/{layerId}` cannot be read or written unless a single `get(/users/$(userId)/artworks/$(artworkId))` returns a non-null document whose `ownerId == request.auth.uid`.
3. **Immutable Identity & Creation Timestamps**: `ownerId`, `artworkId` (on layers), and `createdAt` can NEVER be altered after creation. All `createdAt` (on create) and `updatedAt` (on create & update) MUST equal `request.time`.
4. **Verified Auth Only**: All reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
5. **Bounded Payload & Path IDs**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), every string enforces explicit `.size()` bounds, `previewDataUrl` and `imageDataUrl` must be `""` or match `^data:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$`, `blendMode` is restricted to the 10-value `BlendMode` allowlist from `src/types/studio.ts`, and no unknown/shadow keys are permitted.
6. **Known `swatches` Rules Limitation**: `swatches` is bounded to `<= 48` items in `firestore.rules`, and boundary entries `[0]` and `[size - 1]` are validated as hex strings. Because Firestore Rules v2 cannot iterate arbitrarily across all 48 list items, rules cannot validate middle entries (`1..size-2`); full per-element validation is enforced client-side in `sanitizeSwatches()` (`src/utils/cloudSync.ts`).
7. **Immutable Artist Feedback & Scoped Admin Review (`/feedback/{feedbackId}`)**:
   - Any verified user may create a `/feedback/{feedbackId}` document strictly with `ownerId == request.auth.uid`, `createdAt == request.time`, 1..6 allowlisted `categories`, valid `priority`, `rating` in `1..5`, bounded `notes` (`<= 1000`), bounded `appContext` (`<= 240`), and optional safe raster `screenshotDataUrl` (`<= 220000` bytes).
   - Submitted feedback is immutable (`allow update: if false`).
   - Verified users can read (`get`/`list`) and delete only their own feedback (`ownerId == request.auth.uid`). The bootstrapped studio admin (`request.auth.token.email == 'kutaiba.fox@gmail.com' && request.auth.token.email_verified == true`) can review and delete any feedback submission.

## 2. The Dirty Dozen Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Anonymous client attempts `get(/users/alice/artworks/art1)` or `list(/feedback)`.
2. **Unverified Email Write**: Auth token with `email_verified: false` attempts to create `/users/alice` or `/feedback/fb1`.
3. **Cross-User PII/Profile Read**: Signed-in `bob` attempts `get(/users/alice)` or `get(/feedback/alices_fb)`.
4. **Cross-User Artwork / Feedback List Scraping**: Signed-in `bob` attempts `list(/users/alice/artworks)` or unscoped `list(/feedback)`.
5. **Identity Spoofing on Create**: Signed-in `alice` attempts to create `/users/alice/artworks/art1` or `/feedback/fb1` with `{ ownerId: "bob", ... }`.
6. **Shadow Field Injection**: Signed-in `alice` attempts to create or update `/users/alice` or `/feedback/fb1` with extra field `isAdmin: true`.
7. **Orphaned Layer Write**: Signed-in `alice` attempts to create `/users/alice/artworks/nonexistent/layers/l1` when parent artwork does not exist.
8. **Mismatched Parent Reference**: Signed-in `alice` creates `/users/alice/artworks/art1/layers/l1` with `{ artworkId: "art2" }`.
9. **Client Timestamp Forgery**: Signed-in `alice` creates `/users/alice/artworks/art1` or `/feedback/fb1` with a hardcoded past `createdAt` instead of `request.time`.
10. **Immortal Field Tampering / Feedback Mutation**: Signed-in `alice` updates `/users/alice/artworks/art1` attempting to modify `createdAt` or `ownerId`, or attempts any `update` on `/feedback/fb1`.
11. **Path ID Poisoning**: Signed-in `alice` attempts `create` at `/users/alice/artworks/bad$id..with.chars` or `/feedback/bad$id` or >128-char ID.
12. **Resource Exhaustion / Value Poisoning**: Signed-in `alice` attempts to set `swatches` to 500 elements, `categories` to unknown values or >6 entries, `screenshotDataUrl` to >220KB or non-image SVG/HTML, or `title`/`notes` beyond bounds.
