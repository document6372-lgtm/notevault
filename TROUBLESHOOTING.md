# Troubleshooting

- **Missing `VITE_GOOGLE_CLIENT_ID`**: Copy `.env.example` to `.env`, add your Client ID, and restart `npm run dev`.
- **OAuth `origin_mismatch`**: Add `http://localhost:5173` (or your production URL) to Authorized JavaScript origins in Google Cloud Console.
- **401 Unauthorized**: Your OAuth access token expired (tokens last ~1 hour). Click **Connect Google Drive** to reauthorize.
- **Conflict Detected**: Another device modified the note. Copy your unsaved text, click **Refresh Cloud**, and reapply your edit.
- **Windows `&` in folder path**: If `npm test` fails due to `&` in a parent directory name, run `node node_modules/vitest/vitest.mjs run`.
