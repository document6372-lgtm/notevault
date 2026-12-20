# NoteVault

**NoteVault** is a cloud-based personal knowledge management application combining the best features of Google Keep, Notion, Pinterest, and Google Drive.

## Core Principles

- **Google Drive-Only Storage**: Every workspace, section, note, and attachment is stored in your own Google Drive (`drive.file` scope).
- **Zero Permanent Local Data**: No `localStorage`, `IndexedDB`, or service-worker caching of user content.
- **Zero Backend Server**: Pure client-side React + TypeScript + Vite application communicating directly with Google Drive REST API v3.
- **Free-Tier Friendly**: Runs on Cloudflare Pages (free) and Google Drive's 15 GB free quota with client-side image compression and duplicate detection.

## Quick Start

```bash
cd NoteVault
npm install
cp .env.example .env
# Add your VITE_GOOGLE_CLIENT_ID to .env
npm run dev
```

See [GOOGLE_CLOUD_SETUP.md](./GOOGLE_CLOUD_SETUP.md) for obtaining your Google OAuth Client ID.
