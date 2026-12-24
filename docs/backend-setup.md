# Google Apps Script and Central Registry Setup

This setup is required before public school applications and central reviews can be persisted. Do not place Google spreadsheet IDs, Firebase Admin credentials or HMAC secrets in frontend source or browser-exposed `VITE_*` variables.

## 1. Create the central registry workbook

Create a new, NiW-owned Google Spreadsheet named `NiW School Manager PLUG — Central Registry`. Keep it private and share it only with the authorised NiW central administrators and the Apps Script execution identity.

The registration repository creates the `School_Applications` tab and its initial headers on first successful submission. The review repository safely appends its review fields when the central review service is first used. Review actions create `Platform_Activity_Logs` when needed.

## 2. Create the Apps Script project

Create a standalone Apps Script project under a NiW-controlled Google account. Add all source files from the repository's `backend/apps-script/` directory:

- `Code.gs`
- `repositories/SchoolApplicationRepository.gs`
- `services/SchoolApplicationService.gs`
- `services/SchoolApplicationReviewService.gs`
- `repositories/WorkspaceProvisioningRepository.gs`
- `services/SchoolWorkspaceProvisioningService.gs`
- `config/SchoolWorkbookSchema.gs`
- `appsscript.json` (project manifest)

If Apps Script editor file tabs are created manually, preserve the function names and ensure all files belong to the same Apps Script project. Use V8 runtime.

## 3. Configure Apps Script Script Properties

| Property | Value |
|---|---|
| `NIW_VERCEL_SHARED_SECRET` | High-entropy random secret matching Vercel `NIW_PUBLIC_API_SHARED_SECRET` for public registration |
| `NIW_CENTRAL_API_SHARED_SECRET` | Optional separate high-entropy secret matching Vercel `NIW_CENTRAL_API_SHARED_SECRET` for central review APIs; if omitted, central APIs reuse `NIW_VERCEL_SHARED_SECRET` |
| `NIW_CENTRAL_SPREADSHEET_ID` | ID from the central registry spreadsheet URL |
| `NIW_DATA_STORE_PROVIDER` | `GOOGLE_SHEETS` |
| `NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID` | ID of a private NiW-owned Drive folder used as the parent for all school workspaces and system templates |
| `NIW_SCHOOL_WORKBOOK_TEMPLATE_ID` | Optional ID of a pre-created NiW workbook template. If omitted, the service creates and versions its own template under the configured Drive root. |

Use at least 32 random bytes for the HMAC secret. Never reuse an email password, Firebase password or unrelated API key.

## 4. Deploy the Apps Script Web App

Deploy as a Web App under an execution identity that has edit access to the central registry spreadsheet. The Web App must accept HTTPS POST requests from the public Vercel serverless functions. Protected actions are accepted only when the timestamped HMAC signature is valid, action-bound and not replayed.

The Vercel application is the intended public entry point. Do not call protected Apps Script actions directly from browser code. Keep the Web App URL and HMAC secret server-side.

Set the deployed `/exec` URL in Vercel as `NIW_APPS_SCRIPT_URL`.

## 5. Configure Vercel environment variables

### Apps Script and HMAC
- `NIW_APPS_SCRIPT_URL`
- `NIW_PUBLIC_API_SHARED_SECRET` — matches Apps Script Script Property `NIW_VERCEL_SHARED_SECRET`.
- Optional `NIW_CENTRAL_API_SHARED_SECRET` — matches Apps Script Script Property `NIW_CENTRAL_API_SHARED_SECRET`. If you choose not to separate them, both APIs can share the public secret.

### Firebase browser configuration
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`

These values are the public Web App configuration from the Firebase Console. They are safe to be bundled into the browser.

### Firebase Admin server credential
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- Optional `FIREBASE_PROJECT_ID`

The Admin service-account JSON is a secret. Do not prefix it with `VITE_`, put it in source control or send it to the browser.

### GhanaPostGPS resolver (server-side)
- `GHANAPOSTGPS_RESOLVE_URL`
- `GHANAPOSTGPS_REVERSE_URL`
- Optional `GHANAPOSTGPS_API_KEY`, `GHANAPOSTGPS_API_KEY_HEADER` and `GHANAPOSTGPS_REQUEST_FORMAT`

Use a provider that NiW has verified and is authorised to use. Do not assume an unofficial community endpoint is an official GhanaPostGPS integration.

## 6. Configure Firebase Authentication

Follow [central-authentication.md](central-authentication.md) to create the Firebase project, enable Email/Password, create and verify the first central administrator, and assign the NiW custom role. The NiW Control Centre has no public sign-up form.

## 7. Smoke tests

1. Open the Apps Script `/exec` URL and confirm its JSON health response.
2. Open the Vercel deployment and load `/register`.
3. Load `/control-centre/login`; check that the UI clearly states when Firebase configuration is absent.
4. Configure Firebase and grant the first Super Administrator role.
5. Sign in, then confirm `/control-centre` opens.
6. Confirm an unassigned/non-central Firebase user receives 403 and cannot see the Control Centre.
7. After one test school application is stored, confirm the Super Administrator sees it in the private queue.
8. Confirm an Operations Administrator sees only application IDs assigned in their claim and has no approve/reject controls.
9. Confirm approval writes `APPROVED` and `Provisioning_Status=PENDING`; no school workbook is created until the next provisioning stage.
10. Confirm review actions are appended to `Platform_Activity_Logs`.

Do not invite real schools until applicant status lookup/notifications, workspace provisioning and end-to-end monitoring are ready.


## 8. Workspace provisioning configuration

Create a dedicated Drive folder in the NiW-controlled Google account for school workspaces. Keep it private; do not enable public link access and do not directly share individual tenant workbooks with other schools. Set its folder ID in Apps Script Script Property `NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID`.

The provisioning service creates a separate folder for each school, with `Crest`, `Reports`, `Imports`, `Exports` and `Backups` subfolders. It either uses the optional `NIW_SCHOOL_WORKBOOK_TEMPLATE_ID` or creates a versioned template automatically. Each copied workbook is assigned one School ID and initialises the 47 approved tabs.

The first administrator is prepared in `School_Users` and assigned the built-in School Administrator role. This does not yet send an activation email or make the account active; the account remains pending activation until the later Firebase/notification integration is configured.

## 9. Provisioning smoke tests (after configuration)

1. Confirm the central registry and private Drive root are accessible to the Apps Script execution identity.
2. Approve a test application using the NiW Super Administrator account.
3. Use the Control Centre's **Provision workspace** action.
4. Confirm exactly one school identity, one school folder, one set of child folders and one school workbook are created.
5. Confirm the workbook has 47 tabs, the correct School ID/School Code in `School_Profile`, and no Planet Academy IDs or workbook references.
6. Repeat the provisioning request and confirm it returns the same school identity/resources without creating duplicates.
7. Simulate a failure after one successful step, retry, and confirm completed resources are reused.
8. Confirm a non-Super-Administrator receives 403 and that the browser response contains no Drive folder or workbook ID.
