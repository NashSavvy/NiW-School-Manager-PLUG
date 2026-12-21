# Build Status — 0.3.0

## Stage 1 — Project foundation
- Independent project and GitHub repository.
- React/Vite frontend shell and Apps Script health entry point.
- Central and per-school data contracts.
- Academic visual identity.

## Stage 2 — Public school registration
- Four-step comprehensive basic-school application form.
- Ownership and education-level choices.
- School leadership, official contacts and applicant declarations.
- GhanaPostGPS resolver/reverse-resolver adapter boundaries.
- Interactive manual map-pin selection and coordinate fallback.
- No school document upload fields.
- Vercel same-origin registration and location APIs.
- HMAC-signed Vercel-to-Apps-Script submission and Google Sheets repository adapter.
- One-time applicant status access code; only its hash is stored.

## Stage 3 — Central authentication and School Application Review Centre
- Firebase Authentication email/password sign-in for central administrators.
- Server-side Firebase ID token verification and 8-hour HttpOnly session cookies.
- Verified-email and NiW custom-role checks; no public central self-sign-up.
- Same-origin and CSRF protection for state-changing central actions.
- Super Administrator and application-assigned Operations Administrator roles.
- Central Control Centre dashboard and private application queue.
- Status/search filters and pagination.
- Full application detail view, including school profile, leadership, applicant, academic profile and GPS coordinates.
- Start-review, clarification-request, approve and reject actions.
- Final approval is marked with provisioning status PENDING; workspace provisioning is the next stage.
- Apps Script central application query/review services and protected HMAC action dispatch.
- Review fields appended to the existing School_Applications tab without replacing existing application records.
- Review actions appended to Platform_Activity_Logs.
- Trusted CLI role-grant script for Firebase custom claims.
- Automated tests for central roles, session/CSRF checks and unauthorised application access.

## Requires external configuration before live use
- Vercel project build and environment variables.
- Firebase project, public web config and Admin service account.
- Central admin Firebase users created by a trusted NiW owner, email verified and role assigned.
- Apps Script source installed, Script Properties set and Web App deployed.
- Private central registry spreadsheet ID.
- Matching HMAC secret in Vercel and Apps Script.
- Verified GhanaPostGPS provider URLs and credentials.
- Production-appropriate map tile provider before scale.

## Not implemented yet
- Applicant status lookup and outbound email.
- Applicant clarification response interface.
- Automated School ID / School Code allocation.
- Idempotent Drive folder and school workbook provisioning.
- Initial school administrator invitation and activation.
- Full School Directory and school account lifecycle UI.
- Teacher and learner authentication and operations.
- Academic modules, attendance, fees and reports.

## Validation status
- Node.js tests are defined for location and central access-control behavior.
- Apps Script/Vercel server syntax and full frontend production build must be run in a network-enabled environment after package installation.
- Verify the Vercel build and run the test suite before merging/deploying.
- Do not enable public school registration until Apps Script, Firebase and registry configuration have been tested end-to-end.
