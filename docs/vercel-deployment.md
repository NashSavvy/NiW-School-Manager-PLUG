# Vercel Deployment Configuration

Deploy from the repository root, `NashSavvy/NiW-School-Manager-PLUG`.

| Setting | Value |
|---|---|
| Framework preset | Vite |
| Root directory | `.` (repository root) |
| Install command | `npm install` |
| Build command | `npm run build` |
| Output directory | `frontend/dist` |
| Production branch | `main` |
| Node.js | 24.x |

Vercel Functions are in the repository-root `api/` directory. The React frontend is in `frontend/`. The `vercel.json` file rewrites the public paths, including nested `/control-centre/*` routes, to the SPA entry point without intercepting the `/api/*` functions.

## Required environment variables

Configure these in Vercel Project Settings for Preview and Production as appropriate:

### Firebase public web config
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`

### Firebase Admin (server only)
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- Optional `FIREBASE_PROJECT_ID`

### Google Apps Script proxy (server only)
- `NIW_APPS_SCRIPT_URL`
- `NIW_PUBLIC_API_SHARED_SECRET` (matches Apps Script `NIW_VERCEL_SHARED_SECRET`).
- Optional `NIW_CENTRAL_API_SHARED_SECRET` (matches Apps Script `NIW_CENTRAL_API_SHARED_SECRET`; if omitted, central API uses the public secret).

### GhanaPostGPS provider (server only)
- `GHANAPOSTGPS_RESOLVE_URL`
- `GHANAPOSTGPS_REVERSE_URL`
- Optional provider key/header/request format.

Never expose Apps Script URLs, HMAC secrets or Firebase Admin credentials through a `VITE_*` variable. Only Firebase's normal browser Web App config uses the `VITE_*` prefix.

Apps Script is deployed separately as a Google Apps Script Web App, and Google Sheets/Drive remain server-side data services. See [backend-setup.md](backend-setup.md) and [central-authentication.md](central-authentication.md).
