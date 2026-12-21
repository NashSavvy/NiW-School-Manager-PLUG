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
| Node.js | 22.x |

Vercel API functions are in the repository-root `api/` folder. The React frontend is in `frontend/`.

Set the server-only environment variables listed in `docs/registration-module.md` before enabling live submissions or GPS resolution. Never expose the Apps Script URL, HMAC secret or provider key through a `VITE_` variable.

Apps Script is deployed separately as a Google Apps Script Web App. Vercel hosts the frontend and same-origin API proxy functions; it does not host the Apps Script runtime or Google Sheets.
