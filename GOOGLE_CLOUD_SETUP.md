# Google Cloud Setup Guide (Beginner-Friendly)

This guide explains every step required to connect NoteVault to your Google Drive. **Steps 1–10 require your manual action in Google Cloud Console.**

1. **Open Google Cloud Console**: Go to https://console.cloud.google.com/ and sign in with your Google account.
2. **Create a Google Cloud Project**: Click the project dropdown at the top → **New Project** → name it `NoteVault` → click **Create**, then select it.
3. **Enable Google Drive API**: In the left menu, go to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.
4. **Configure Google OAuth Consent**: Go to **APIs & Services → OAuth consent screen**. Choose **External** (for personal Gmail) and click **Create**. Fill in App name (`NoteVault`), User support email, and Developer contact email.
5. **Configure Audience and Test Users**: Under **Scopes**, add `https://www.googleapis.com/auth/drive.file`. Under **Test users**, add your own Gmail address.
6. **Create an OAuth Web Application Client ID**: Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**. Select **Web application**.
7. **Configure Authorized JavaScript Origins**: Under **Authorized JavaScript origins**, add your development and production URLs.
8. **Configure Localhost for Development**: Add `http://localhost:5173` (and `http://127.0.0.1:5173` if used).
9. **Configure Production Website Origin**: Add your Cloudflare Pages URL (e.g. `https://notevault.pages.dev`).
10. **Copy the OAuth Client ID**: Click **Create** and copy the **Client ID** (ends in `.apps.googleusercontent.com`). Never copy or expose a Client Secret in the frontend.
11. **Configure `.env`**: Paste the Client ID into `NoteVault/.env`:
    ```env
    VITE_GOOGLE_CLIENT_ID=your-copied-client-id.apps.googleusercontent.com
    ```
12. **Restart the Development Server**: Stop `npm run dev` (`Ctrl+C`) and run `npm run dev` again so Vite loads `.env`.
13. **Connect a Google Account**: Open NoteVault in your browser and click **Connect Google Drive**.
14. **Verify Files in Google Drive**: Open https://drive.google.com and confirm a `NoteVault` folder with `workspaces`, `sections`, `cards`, `attachments`, `indexes`, `versions`, and `backups` subfolders is created.
15. **Resolve Authorization Errors**:
    - `redirect_uri_mismatch` / `origin_mismatch`: Ensure `http://localhost:5173` is listed under Authorized JavaScript origins.
    - `access_denied`: Ensure your Gmail is added under **Test users** in OAuth consent screen.
16. **Testing Mode vs Production Mode**:
    - **Testing Mode**: Up to 100 test users; OAuth tokens expire after 7 days; Google shows an "unverified app" warning (click **Advanced → Go to NoteVault**).
    - **Production Mode**: Removes the 7-day token limit; requires Google app verification if you ever open it to the public.
