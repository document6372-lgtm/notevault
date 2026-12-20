# Security Review

- **Least-Privilege OAuth**: Requests only `https://www.googleapis.com/auth/drive.file` (accesses only files created by NoteVault).
- **No Frontend Secrets**: Uses Google Identity Services implicit token flow with `VITE_GOOGLE_CLIENT_ID` only.
- **Content Security Policy**: Configured in `index.html` restricting `script-src`, `connect-src`, `img-src`, `media-src`, and `object-src 'none'`.
- **XSS Prevention**: Rich text is sanitized with `DOMPurify` (`sanitizeHtml`).
- **Safe URL Validation**: `safeUrl` allows only `http:` and `https:` protocols, rejecting `javascript:` and `data:`.
- **File Validation**: Blocks dangerous executables (`.exe`, `.bat`, `.cmd`, `.sh`, `.msi`, etc.) and enforces size limits.
- **Zero Permanent Local Storage**: No `localStorage`, `IndexedDB`, or service-worker caches store user data.
- **Memory Cleanup on Logout**: `clearAuth()` revokes the OAuth token and clears all in-memory records, drafts, and tokens.
