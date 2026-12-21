# Build Status — 0.2.0

## Implemented

- Independent NiW School Manager PLUG repository and React/Vite project foundation.
- New academic visual identity: dark, grey, summer green, off-white and gold; Source Sans 3 throughout.
- Public school registration form with four guided steps:
  - School profile, ownership and basic education levels.
  - GhanaPostGPS address field, resolver action and interactive manual map pin.
  - School contacts and leadership.
  - Applicant details, optional school capacity information and required declarations.
- Manual coordinate entry fallback when the map or GPS provider is unavailable.
- No school identity document or other document upload field in the registration form.
- Same-origin Vercel serverless API routes for registration submission and GhanaPostGPS resolve/reverse lookup.
- Vercel-to-Apps-Script timestamped HMAC request signing; shared secret remains server-side.
- Apps Script school-application domain service and initial Google Sheets repository adapter.
- Central application tab creation, server-side field validation and basic IP-hash rate limiting.
- One-time applicant status access code is returned on success; only its SHA-256 hash is stored in the registry.
- Initial Node.js unit tests for location response normalisation, API validation and absence of document upload.
- Deployment and configuration documentation for Vercel, Apps Script and the central registry.

## Requires external configuration before live use

- Vercel project must be connected to this repository and configured with the documented environment variables.
- Apps Script project must be created, source files installed, Script Properties configured and Web App deployed.
- A private central registry spreadsheet ID must be configured.
- NiW must select and configure a verified/approved GhanaPostGPS provider endpoint. No unofficial provider endpoint has been hard-coded.
- OpenStreetMap tile usage is suitable only for the initial low-volume development stage; select an appropriate tile provider before production traffic grows.

## Not implemented yet

- Applicant status lookup and email notifications.
- NiW central authentication, application review queue and clarification messages.
- Approval/rejection actions and central audit interface.
- School ID / School Code allocation and idempotent provisioning jobs.
- Drive folder and school workbook provisioning.
- Primary administrator invitations and activation.
- Tenant-aware school portal services, teacher/learner operations and academic modules.

## Validation

- Seven Node.js tests pass (`npm test`).
- API route JavaScript syntax checks pass.
- Apps Script source passes JavaScript syntax checks via Node stdin syntax mode.
- Project JSON files parse successfully.
- Frontend TypeScript/TSX syntax transpilation passes; a structural check with temporary React type shims also passed.
- CSS brace and five-colour token checks pass.
- Full `npm run build` has **not** been verified in this environment because React/Vite packages are not installed and npm registry access is unavailable here. Run `npm install`, `npm run typecheck` and `npm run build` in a network-enabled environment or Vercel before production use.
