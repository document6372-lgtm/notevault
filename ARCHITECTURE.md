# Architecture

## High-Level Data Flow

```mermaid
flowchart LR
  User["User Browser (React + Zustand)"] -->|OAuth2 drive.file| GIS["Google Identity Services"]
  User -->|REST API v3 + Resumable Upload| Drive["Google Drive"]
  Drive --> Root["NoteVault/"]
  Root --> W["workspaces/"]
  Root --> S["sections/"]
  Root --> C["cards/"]
  Root --> A["attachments/"]
  Root --> I["indexes/"]
  Root --> V["versions/"]
  Root --> B["backups/"]
```

## Key Modules

- `src/types/vault.ts`: Zod schemas & TypeScript types (`WorkspaceRecord`, `SectionRecord`, `CardRecord`).
- `src/lib/drive.ts`: `DriveClient` with exponential backoff, resumable uploads with progress, quota monitoring, and orphaned attachment detection.
- `src/lib/model.ts`: Record factories, circular section detection, `MiniSearch` indexing, and schema migration (`v1 -> v2`).
- `src/lib/security.ts`: `safeUrl`, `sanitizeHtml` (DOMPurify), `validateFile`, `compressImage`, and SHA-256 hashing.
- `src/store/vaultStore.ts`: Strictly in-memory Zustand store (no `localStorage` or `IndexedDB`).
