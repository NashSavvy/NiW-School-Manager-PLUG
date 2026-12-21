# Google Apps Script and Central Registry Setup

This setup is required before public applications can be stored. Do not place Google spreadsheet IDs or the shared HMAC secret in frontend source or a VITE_ environment variable.

## 1. Create the central registry workbook

Create a new, NiW-owned Google Spreadsheet named `NiW School Manager PLUG — Central Registry`. Keep it private and share it only with the authorised NiW central administrators and the Apps Script execution identity. The application repository creates the `School_Applications` tab and headers on first successful submission.

## 2. Create the Apps Script project

1. Create a standalone Google Apps Script project under the NiW-controlled Google account.
2. Copy the files from `backend/apps-script/` into the Apps Script project. Preserve the source file names or combine them without duplicating function names.
3. Keep the V8 runtime enabled.
4. Add the Script Properties listed below.

## 3. Configure Script Properties

| Property | Value |
|---|---|
| `NIW_VERCEL_SHARED_SECRET` | A high-entropy secret matching the Vercel variable exactly |
| `NIW_CENTRAL_SPREADSHEET_ID` | The ID from the central registry spreadsheet URL |
| `NIW_DATA_STORE_PROVIDER` | `GOOGLE_SHEETS` |

Generate a long random secret (at least 32 random bytes). Do not reuse a Google account password or API key.

## 4. Deploy the Apps Script Web App

Deploy as a Web App. Select an execution identity that has edit access to the central registry spreadsheet. The deployment must accept anonymous HTTPS POST requests because the public Vercel serverless function calls it; the timestamped HMAC signature is checked before the submission action is performed. Do not expose the Apps Script URL or shared secret to browser code.

Set the deployed Web App URL (ending with /exec) as the Vercel `NIW_APPS_SCRIPT_URL` environment variable.

## 5. Configure Vercel environment variables

Set:
- `NIW_APPS_SCRIPT_URL`
- `NIW_PUBLIC_API_SHARED_SECRET` (same value as `NIW_VERCEL_SHARED_SECRET`)
- `GHANAPOSTGPS_RESOLVE_URL`
- `GHANAPOSTGPS_REVERSE_URL`
- Optional provider key/header and request format variables.

The GhanaPostGPS endpoints must implement the normalised provider contract described in `registration-module.md`, or be wrapped by an adapter that does so. Use a provider that NiW has verified and is authorised to use; do not assume an unofficial community API is an official GhanaPostGPS integration.

## 6. Smoke tests

- Open the Apps Script /exec URL in a browser and confirm the JSON health response.
- Open the Vercel deployment and load /register.
- Confirm that the school location map loads and manual pin placement works.
- Confirm that address lookup clearly reports when the resolver is not configured.
- Submit a test application only after Vercel and Script Properties are configured.
- Confirm that one row appears in the private `School_Applications` tab and that no raw status access code is stored there.
- Confirm that the applicant receives the application reference and one-time status access code on the submission success screen.

Do not invite real schools until the central application-review screen, status lookup, notification policy, and full operational monitoring are ready.
