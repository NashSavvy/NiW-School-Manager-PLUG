# NiW School Manager PLUG

A multi-school management and academic administration platform by NiW. This is a **new, independent product repository**. It is not a branch or modification of Planet Academy.

## Current implementation status

**Current foundation: Stages 2–3 implemented; Phases A–B in implementation.** Public registration, Firebase-based NiW central sign-in, server-validated HTTP-only administrator sessions, the private application queue and review actions are implemented on review branches. The current implementation branch adds the versioned 47-tab per-school workbook contract, the school instructional-day register, attendance-summary calculation, and Super Administrator-only workspace provisioning with retry tracking.

The A/B branch is not merged or deployed. Live operation still requires Vercel/Firebase configuration, a NiW central registry spreadsheet, a NiW-owned Drive root folder, HMAC Script Properties, and installation/deployment of all Apps Script files. Initial school administrator records are prepared in the workbook; email dispatch and account activation are a subsequent integration.

## Architecture

- `frontend/` — React + TypeScript web application built with Vite.
- `api/` — Same-origin Vercel Functions for public registration, central authentication, central application review and location lookups.
- `server/` — Firebase Admin session verification, central Apps Script proxy and location provider adapters.
- `backend/apps-script/` — Apps Script API, application domain services and Google Sheets repository adapters.
- `backend/schemas/` — Central registry and per-school workbook contracts.
- `docs/` — Architecture, design system, security boundaries, implementation and deployment guidance.
- `scripts/` — Trusted administrator role-grant utility.
- `tests/` — Node.js tests for API input checks, central access control, workbook schema, provisioning contracts and attendance calculations.

Business logic uses repository interfaces. Google Sheets is the initial application-data adapter. Firebase Authentication is the separate identity provider. This keeps identity and application data independent so the database can later move to PostgreSQL/Supabase without rebuilding the core application.

## Approved visual identity

The academic palette is dark (`#18231C`), grey (`#69736D`), summer green (`#8BCF75`), off-white (`#F7F7F2`) and gold (`#C6A15A`). Source Sans 3 is used throughout, with restrained headings and readable text. See [`docs/design-system.md`](docs/design-system.md).

## Requirements

- Node.js 24.x (24.12 or newer).
- npm 10 or newer.
- Vercel project connected to this repository.
- Firebase project with Email/Password Authentication enabled.
- Firebase Admin service-account JSON for server-side session verification.
- Google Apps Script Web App and private central registry spreadsheet.
- Verified GhanaPostGPS-compatible provider endpoints for automatic address resolution and reverse lookup.

## Local development

```bash
npm install
npm run dev
```

The Vite frontend runs at the URL shown by Vite. Use `vercel dev` for local end-to-end testing of Vercel Functions.

## Validation

```bash
npm test
npm run typecheck
npm run build
```

The test suite covers input validation, location normalisation, central role claims, CSRF and unauthorised central API access. Run these commands in a network-enabled environment before deployment. A full Vite production build must be confirmed by Vercel after dependencies are installed.

## Vercel configuration

The repository root is the Vercel project root. The `vercel.json` configures the Vite build, `frontend/dist` output and direct navigation to application routes. Vercel Functions live in the root `api/` directory. See [`docs/vercel-deployment.md`](docs/vercel-deployment.md).

## Firebase central authentication

The Control Centre uses Firebase Authentication email/password sign-in and server-side Firebase session cookies. There is no public central administrator sign-up. Central accounts are created by an authorised NiW Firebase project owner and assigned a role using `npm run admin:grant-role`. See [`docs/central-authentication.md`](docs/central-authentication.md).

## Google Apps Script configuration

Apps Script is deployed separately from Vercel. Configure its central spreadsheet ID, HMAC shared secret and data-store provider in Script Properties. Install all Apps Script files in `backend/apps-script/`. See [`docs/backend-setup.md`](docs/backend-setup.md).

## Product rules

1. School registration is public; application review is private to authorised NiW central administrators.
2. Initial launch supports basic schools: Creche, Nursery, Kindergarten, Primary and Junior High School.
3. Ownership choices: Private, Public/Government, Mission/Faith-based and Community.
4. One campus per school account in the initial release.
5. No school identity documents are requested or uploaded during the normal registration and approval workflow.
6. School location is captured using GhanaPostGPS address resolution and/or manual map-pin placement.
7. Workspace provisioning begins only after NiW approves the application.
8. Each school receives its own Drive folder and workbook.
9. Public School Code: sequential `NIW-000001` format.
10. Permanent internal School ID: `SCH-000001` format.
11. One initial primary school administrator.
12. Subscription architecture is prepared now; payment collection is deferred.
13. One school must never discover or access another school's application, identity or records.
14. NiW Super Administrators can approve/reject; Operations Administrators can only access assigned applications and request clarification.
15. Firebase identity remains separate from Google Sheets application data.
16. The School Login experience is planned to route Director, Administrator and Staff users to their respective workspaces after server-side authentication and authorization. Selecting a role is not itself authorization.
17. Daily class attendance, Student Basic Assessment and permitted report-card entries are staff-facing operational tasks; school administrators supervise and manage delegation, while the Director has a separate oversight and reporting workspace.

## Current implementation boundaries

- Applicant status lookup, email notification and applicant clarification response are still pending.
- School ID / School Code allocation and Drive/workbook provisioning are the next implementation stage.
- Primary school administrator invitation and school portal authentication are not yet implemented.
- School directory, account suspension and role management screens are planned future central modules.
- GhanaPostGPS resolver endpoints must be configured with a verified provider before automatic resolution works.
- Director/Administrator/Staff school-login routing and the full staff operational portal are documented requirements, not claims of completed functionality.

Planet Academy remains operationally separate and has not been modified.

## Approved school workbook and attendance model

Each approved school receives one private Google Drive folder and one independent Google Sheets workbook. The workbook contract is versioned at **1.1.0** and defines **47 tabs**. The same tabs are retained across academic years; new academic years are rows in `Academic_Years` and `Academic_Terms`, not new annual workbooks.

The `School_Attendance_Days` tab is the authoritative register of countable instructional days for each school, academic year and term. Terminal reports display the learner's **Number Attended / Total School Attendance Days**, using the permanent Learner ID. Present and Late count as attended; multiple sessions count once per date; missing attendance entries are flagged as unrecorded, not silently treated as absences. See [docs/attendance-register.md](docs/attendance-register.md).

See [docs/phase-a-b.md](docs/phase-a-b.md) for workbook foundation, provisioning steps, required Apps Script properties and retry behavior.

For the planned school role-selection, Director oversight and Staff operational workflows, see [docs/staff-portal-and-role-routing.md](docs/staff-portal-and-role-routing.md).
