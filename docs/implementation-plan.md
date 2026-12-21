# Implementation Plan

## Stage 1 — Project foundation (completed)
- Establish independent repository structure.
- Create public website shell and route placeholders.
- Create Apps Script health endpoint only.
- Define central registry and school workbook data contracts.
- Record architecture and security boundaries.

## Stage 2 — Public school registration (implemented; external configuration and live verification pending)
- Build comprehensive registration form.
- Add category, ownership, school leadership, contact and applicant details.
- Add a pluggable GhanaPostGPS resolve/reverse adapter; actual provider URLs/credentials remain to be configured by NiW.
- Add Leaflet/OpenStreetMap map and manual pin placement; configure a verified production tile provider before scaling.
- Validate location, coordinates, phone, email and required declarations.
- Save application to the private central registry through a storage repository adapter.
- Return a one-time status access code to the applicant; store only its hash.
- Add a Vercel same-origin API proxy to protect the Apps Script endpoint with timestamped HMAC signing.
- Add server-side validation and basic submission rate limiting.
- Do not add document upload controls.

## Stage 3 — Central registry and NiW authentication
- Select and configure an authentication provider.
- Implement NiW Super Administrator and limited Operations Administrator roles.
- Protect central endpoints with backend authorization.
- Create initial central registry tabs and schema migration/versioning.

## Stage 4 — Application review and decision workflow
- Implement central-only application queue, filters and detail view.
- Implement review, clarification, response, approve, reject and audit history.
- Ensure applicants can read only their own status and clarification thread.

## Stage 5 — Workspace provisioning
- Create ID allocation service with lock and uniqueness checks.
- Create idempotent provisioning jobs.
- Create school Drive folder and copy versioned workbook template.
- Record folder/workbook references in central registry.
- Add retry, recovery and failure monitoring.

## Stage 6 — Primary administrator activation
- Create/invite one primary administrator after approval and provisioning.
- Implement secure activation and password establishment via the authentication provider.
- Activate school portal access only after successful activation.

## Stage 7 — Tenant-isolated school portal foundation
- Resolve School ID from authenticated identity.
- Resolve workbook ID server-side from the central registry.
- Add tenant-aware service layer and audit logging.
- Test cross-tenant access denial.

## Stage 8 — School Admin Control Room
- School profile and branding/crest upload.
- Academic year, term, class and subject configuration.
- Teacher and learner account management.
- Class and subject assignment permissions.

## Stage 9 — Academic and school operations
- CSV learner import, validation and ID assignment.
- Teacher assignment and authentication.
- Score entry, attendance, fees/bills and reporting.
- Reuse suitable Planet Academy academic logic only after inspecting and adapting it for tenant isolation.

## Stage 10 — Security, reliability and production readiness
- Penetration-style authorization testing and cross-tenant tests.
- Concurrency tests for sequential identifiers and provisioning.
- Quota and load testing, resumable jobs and backup/restore tests.
- Audit review, operational monitoring and deployment configuration.

## Open implementation decisions before corresponding stages
- Authentication provider and account recovery flow (before Stage 3).
- Exact GhanaPostGPS and map API/provider contracts (before Stage 2 integration).
- Learner ID global-vs-school uniqueness and transfer policy (before Stage 9).
- Teacher login ID format and credential lifecycle (before Stage 9).
- Default class naming template and school-specific class customisation (before Stage 8).
