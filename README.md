# NiW School Manager PLUG

A multi-school management and academic administration platform by NiW. This is a **new, independent product repository**. It is not a branch or modification of Planet Academy.

## Current implementation status

**Stage 2 — Public registration module (0.2.0).** The repository contains a guided four-step school application form, GhanaPostGPS resolver/reverse-resolver API adapter boundaries, an interactive manual map pin, Vercel serverless API routes, an Apps Script application submission action, a Google Sheets repository adapter and initial automated tests.

Live application submission requires the Vercel and Apps Script configuration described in [`docs/backend-setup.md`](docs/backend-setup.md). Automatic GhanaPostGPS lookup also requires a verified and configured provider endpoint. The school location can be pinned manually and its digital address can be entered directly when automatic resolution is unavailable.

## Architecture

- `frontend/` — React + TypeScript web application built with Vite.
- `api/` — Same-origin Vercel Functions for public registration and location lookups.
- `server/` — Server-side provider adapters shared by Vercel Functions.
- `backend/apps-script/` — Google Apps Script API, domain service and repository adapter.
- `backend/schemas/` — Central registry and per-school workbook contracts.
- `docs/` — Architecture, design system, security boundaries, implementation and deployment guidance.
- `tests/` — Node.js built-in tests for API input checks and location response normalisation.

Application services use a repository interface. Google Sheets is the initial data adapter. Business logic is kept separate from spreadsheet operations so a later PostgreSQL/Supabase adapter can be introduced without rewriting the frontend or core domain services.

## Visual design system

The approved academic identity uses five colours: dark (`#18231C`), grey (`#69736D`), summer green (`#8BCF75`), off-white (`#F7F7F2`) and gold (`#C6A15A`). Source Sans 3 is used throughout, with a clear hierarchy and no decorative display fonts. See [`docs/design-system.md`](docs/design-system.md).

## Requirements

- Node.js 22.x (22.16 or newer recommended).
- npm 10 or newer.
- A Vercel project connected to this repository.
- A Google Apps Script Web App and private central registry spreadsheet for live submissions.
- A verified GhanaPostGPS-compatible provider endpoint for automatic address resolution and reverse lookup.

## Local development

```bash
npm install
npm run dev
```

The Vite frontend runs at the local URL shown in the terminal. Use `vercel dev` for local end-to-end testing of Vercel Functions.

## Validation

```bash
npm test
npm run typecheck
npm run build
```

The current seven Node.js tests pass. Apps Script and Vercel function syntax checks pass, and the TSX files pass TypeScript transpilation. A full Vite production build has not yet been verified in the working environment because npm package installation timed out; run the commands above in a network-enabled environment or verify the Vercel build before production launch.

## Vercel configuration

The repository root is the Vercel project root. The `vercel.json` configures the Vite build, `frontend/dist` output and direct navigation to the registration, login and Control Centre routes. Vercel Functions live in the root `api/` directory. See [`docs/vercel-deployment.md`](docs/vercel-deployment.md).

## Google Apps Script configuration

The Apps Script backend runs separately from Vercel. Configure the private central registry spreadsheet, the Vercel-to-Apps-Script HMAC secret and the data-store provider in Script Properties. See [`docs/backend-setup.md`](docs/backend-setup.md).

## Product rules

1. Public school registration; application review is private to authorised NiW central administrators.
2. Initial launch supports basic schools: Creche, Nursery, Kindergarten, Primary and Junior High School.
3. Ownership choices: Private, Public/Government, Mission/Faith-based and Community.
4. One campus per school account in the initial release.
5. No school identity documents are uploaded or requested during normal registration and approval.
6. School location is captured using GhanaPostGPS address resolution and/or manual map-pin placement.
7. Workspace provisioning begins only after NiW approves the application.
8. Each school receives its own Drive folder and workbook.
9. Public School Code: sequential `NIW-000001` format.
10. Permanent internal School ID: `SCH-000001` format.
11. One initial primary school administrator.
12. Subscription architecture is prepared now; payment collection is deferred.
13. One school must never discover or access another school's application, identity or records.

## Stage 2 not yet included

- Applicant status lookup and email notifications.
- NiW central login and role-based application review.
- Application approval/rejection and clarification interface.
- School ID / School Code allocation and workspace provisioning.
- Primary administrator activation and full school portal authentication.

## External configuration still required

- Vercel server-side environment variables.
- Apps Script deployment, Script Properties and central registry spreadsheet.
- Approved GhanaPostGPS provider endpoints and credentials.
- Production-appropriate map tile provider before scaling.

Planet Academy remains operationally separate and has not been modified by this project.
