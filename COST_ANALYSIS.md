# Cost Analysis

- **Hosting (Cloudflare Pages)**: **\$0 / month** (Free tier: unlimited static requests & bandwidth).
- **Authentication (Google Identity Services)**: **\$0 / month**.
- **Storage (Google Drive)**: **\$0 / month** within Google's free **15 GB** allowance (shared with Gmail and Google Photos).
- **Cost-Saving Measures**:
  - Client-side WebP image compression (`compressImage`).
  - SHA-256 duplicate attachment detection (`findDuplicateAttachment`).
  - Orphaned attachment cleanup in the Storage Dashboard.
