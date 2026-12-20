# Deployment Guide (Cloudflare Pages)

1. **Push to GitHub**: Commit `NoteVault/` (excluding `node_modules/` and `.env`) to a GitHub repository.
2. **Create Cloudflare Pages Project**:
   - Log in to Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git**.
   - Select your repository.
3. **Build Settings**:
   - **Framework preset**: Vite
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. **Environment Variables**:
   - Add `VITE_GOOGLE_CLIENT_ID` with your Google OAuth Client ID.
5. **Update Google OAuth Origins**:
   - Add your `https://<project>.pages.dev` URL to **Authorized JavaScript origins** in Google Cloud Console.
6. **Free-Tier Limits**: Cloudflare Pages Free tier includes unlimited bandwidth and 500 builds/month.
7. **Rollback**: In Cloudflare Pages → **Deployments**, click **Rollback to this deployment** on any previous build.
