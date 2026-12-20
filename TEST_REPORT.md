# Test Report

## Automated Tests (Mocked APIs — Vitest)

- **Runner**: `vitest run` (`test/vault.test.ts`)
- **Result**: **12 / 12 passed** (100%)
- **Coverage**:
  - Search across title, description, text, tags, links, attachments, and section names (`matchesRecord` & `MiniSearch`).
  - Circular section hierarchy rejection (`canMoveSection`).
  - Card duplication without copying `driveId` or `modifiedTime`.
  - Schema migration (`v1 -> v2`).
  - Pinned-first sorting.
  - Safe URL validation & XSS HTML sanitization (`DOMPurify`).
  - URL extraction & file validation (blocking `.exe`, warning > 25 MB, blocking > 500 MB).
  - Zustand store logout memory cleanup & view filtering (`all`, `inbox`, `favorites`, `archive`, `trash`).
  - Mocked `DriveClient` 401 authentication error handling.

## Live Google Drive Integration Tests

- **Status**: **Pending manual Google OAuth Client ID configuration** (`VITE_GOOGLE_CLIENT_ID` in `.env`).
- Once configured per `GOOGLE_CLOUD_SETUP.md`, verify live sign-in, folder creation, note save/edit/refresh, file upload, and logout.
