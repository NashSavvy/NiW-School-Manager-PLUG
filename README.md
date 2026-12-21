# NiW School Manager PLUG

A multi-school management and academic administration platform by NiW. This is a **new, independent product repository**. It is not a branch or modification of Planet Academy.

## Current implementation status

**Foundation stage (0.1.2).** This initial codebase establishes the project structure, public-facing frontend shell, central API health endpoint, architectural records and initial data contracts. Registration, authentication, approval workflows, Drive/Sheets provisioning and tenant operations are not yet connected to live services.

## Architecture at a glance

- `frontend/` — React + TypeScript web application built with Vite.
- `backend/apps-script/` — Google Apps Script API foundation.
- `backend/schemas/` — Central registry and per-school workbook contracts.
- `docs/` — Architecture, security boundaries and staged implementation plan.

The central registry owns school identity, application state, account status and workspace references. Each approved school receives its own Drive folder and workbook. The server resolves a school workspace from the authenticated user context; the browser must never choose a workbook ID.

## Visual design system

The approved interface direction is academic and professional, using dark, grey, summer green, off-white and gold. The primary typeface is Source Sans 3 throughout, with a clear hierarchy and no decorative display font. See [`docs/design-system.md`](docs/design-system.md) for the palette, typography and usage rules.

## Requirements

- Node.js 22.12 or newer (22.16+ recommended for the current Vite toolchain).
- npm 10 or newer.
- A Google Apps Script project for backend deployment (not configured in this foundation package).

## Local development

```bash
npm install
npm run dev
```

The frontend development server runs on the Vite local URL shown in the terminal.

## Production build

```bash
npm run typecheck
npm run build
```

## Backend foundation

The Apps Script source is in `backend/apps-script/`. Configure Script Properties and deployment access only when the central backend implementation phase begins. Do not paste secrets into source files or frontend environment variables.

## Product rules captured in this repository

1. Registration is public; application review is private to authorised NiW central administrators.
2. Initial launch supports basic schools: Creche, Nursery, Kindergarten, Primary and Junior High School.
3. Ownership categories: Private, Public/Government, Mission/Faith-based and Community.
4. One campus per school account in the initial release.
5. No school identity document upload is requested during registration or later in the normal approval workflow.
6. School location uses GhanaPostGPS address resolution and manual map-pin placement as alternatives / fallbacks.
7. A school is provisioned only after NiW approval.
8. Each school receives its own folder and workbook.
9. Public School Code format: `NIW-000001`, sequentially allocated by the backend.
10. Permanent internal School ID format: `SCH-000001`.
11. One initial primary school administrator.
12. Subscription architecture is prepared, with payment collection deferred.
13. One school must not be able to discover or access another school's applications, identity or records.

## Repository note

The project folder was prepared independently from Planet Academy. No Planet Academy repository, deployment or source file has been modified.
