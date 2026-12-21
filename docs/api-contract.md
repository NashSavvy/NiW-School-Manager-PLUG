# API Contract

## Public application
- `POST /api/registration/submit` — validates and stores an application through the Vercel-to-Apps-Script HMAC proxy.
- `POST /api/location/resolve` — address-to-coordinate resolver adapter.
- `POST /api/location/reverse` — coordinate-to-GhanaPostGPS resolver adapter.

## Central authentication
- `POST /api/central/auth/login` — accepts Firebase ID token, verifies the email and NiW custom role, creates an 8-hour HttpOnly session cookie.
- `GET /api/central/auth/session` — validates the current server-side session and returns the NiW central user.
- `POST /api/central/auth/logout` — validates same-origin/CSRF and clears the central session.

There is no public administrator sign-up endpoint.

## NiW central administration
- `GET /api/central/applications/list` — filters and paginates applications within the current NiW role scope.
- `GET /api/central/applications/detail?applicationId=...` — returns an application detail if the actor is authorised.
- `POST /api/central/applications/start-review` — marks an application as UNDER_REVIEW.
- `POST /api/central/applications/clarification` — records a clarification request.
- `POST /api/central/applications/decision` — Super Administrator only; approves or rejects an application.

All protected central actions verify the Firebase session, role, origin and CSRF where applicable. Vercel signs the complete action and params with HMAC before calling Apps Script. Apps Script re-verifies the signature, timestamp, action binding and replay cache.

Operations Administrators are restricted to assigned application IDs and cannot approve/reject. Super Administrators can access all central applications.

## Planned future central actions
- Applicant status lookup using the private status access code.
- Applicant clarification response.
- Email notifications.
- School ID and School Code allocation.
- Workspace provisioning and retry operations.
- School directory and account status management.

## School portal
- `getSchoolInitialData`
- `getSchoolDashboard`
- `getSchoolProfile`
- `updateSchoolProfile`
- `createLearner`
- `importLearnersCsv`
- `createTeacher`
- `manageClasses`
- `manageSubjects`
- `manageTeacherAssignments`
- `submitScores`
- `recordAttendance`
- `manageFees`
- `getTerminalReportData`

Every school action must verify authenticated tenant context, school account status and action-level permission. The server resolves the workbook from the central registry; it never trusts a client-supplied workbook ID.

## Request and response envelopes

Apps Script uses a server-proxy request envelope with a signed action and parameter object. Internal spreadsheet IDs, status-code hashes, session tokens and Firebase service-account data must never be returned to browser clients.
