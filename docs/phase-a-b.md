# NiW School Manager PLUG — Phase A and B Implementation

## Scope

This branch implements the backend foundation and school workspace provisioning against the approved NiW architecture. It is based on `feature/central-auth-review-centre`; it does not modify Planet Academy, deploy Vercel or configure live Google resources.

## Phase A — backend foundation

- School workbook schema version: `1.1.0`.
- Required worksheet count: `47`.
- Schema initialisation is additive. It creates missing tabs, fills missing trailing headers, rejects incompatible header prefixes, and does not delete unknown tabs, rows or columns.
- The workbook is stable across academic years. Academic years and terms are represented by identifiers/rows in their registers.
- School profile is stamped once with the authoritative School ID and School Code.
- School-level built-in roles and permission catalogue are seeded after a School ID is present. The blank master template contains the generic permission catalogue but no tenant School ID or school-specific roles.

### Attendance register

`School_Attendance_Days` is the authoritative per-term register of instructional days. Its key fields include School ID, Academic Year ID, Term ID, Date, Scope Type, Scope ID, Day Status and Is Countable Day.

The attendance calculation follows these rules:

1. Countable `OPEN` and `HALF_DAY` school-day declarations form the denominator.
2. A class declaration overrides an education-level declaration; an education-level declaration overrides the school-wide declaration.
3. `PRESENT` and `LATE` count as an attended day.
4. Multiple attendance sessions on the same date count once toward the learner's number attended.
5. `CLOSED` and `NON_INSTRUCTIONAL` days are excluded.
6. Missing learner attendance records are reported as unrecorded; they are not silently converted into absences.
7. Terminal report publication snapshots Number Attended, Total School Attendance Days, absent/excused/unrecorded day counts and attendance percentage.

The result is designed to display, for example, **18 / 20 school attendance days** on a learner's terminal report.

## Phase B — workspace provisioning

### Entry criteria

- The source school application exists.
- Its application status is `APPROVED`.
- The caller is authenticated as `NIW_SUPER_ADMIN`.
- The central registry is configured.
- Apps Script has access to the private NiW school Drive root folder.

### Provisioning flow

1. Reserve permanent `SCH-000001` School ID and `NIW-000001` School Code using the central counter under a script lock.
2. Create/reuse the deterministic school Drive folder.
3. Create/reuse the `Crest`, `Reports`, `Imports`, `Exports` and `Backups` folders.
4. Create/reuse the NiW-owned versioned workbook template.
5. Copy the template into the school's folder with a deterministic name.
6. Initialise the schema, write the school profile, seed settings and school-scoped role/permission records.
7. Prepare the first `School_Users` row and the `ROLE-SCHOOL-ADMIN` assignment.
8. Store private resource mappings in the central registry.
9. Set workspace provisioning to `SUCCEEDED` and school account to `AWAITING_ADMIN_ACTIVATION`.

### Idempotency and recovery

- The Application ID is the idempotency key for identity reservation.
- School ID/Code reservations are permanent; failed workspaces do not release or recycle them.
- Folders/files use deterministic names and NiW ownership descriptions. Retries re-discover and reuse them.
- A short-lived, lock-protected provisioning lease prevents two administrators from provisioning the same application simultaneously. Expired leases permit recovery after a timed-out execution.\n- A partial registry write can be repaired by recreating a missing workspace-registry row for an existing school identity.
- Each major step records STARTED, SUCCEEDED or FAILED in `Workspace_Provisioning_Logs`.
- A failure marks the workspace `FAILED`, school account `PROVISIONING_FAILED`, and leaves the identity/resources available for a Super Administrator retry.
- Duplicate matching resources or ownership-marker mismatches stop provisioning for manual review rather than guessing.

### API surface

| Method | Vercel route | Apps Script action | Authority |
|---|---|---|---|
| POST | `/api/central/workspaces/provision` | `provisionApprovedSchoolWorkspace` | NiW Super Administrator |
| GET | `/api/central/workspaces/status?applicationId=...` | `getWorkspaceProvisioningStatus` | NiW Super Administrator |

Both routes use the existing authenticated central session. The POST route enforces same-origin/CSRF. The Vercel server signs the full action/params payload to Apps Script. Client-supplied Drive folder IDs and workbook IDs are not accepted.

## Central registry tables created by this phase

- `School_Directory` — official school identity and account state.
- `Workspace_Registry` — private Drive/workbook IDs and provisioning state.
- `Workspace_Provisioning_Logs` — per-step execution history.
- `Counter_Sequences` — lock-protected School ID and School Code sequences.

The exact headers are in `backend/schemas/workspace-provisioning.contract.json`.

## Required Apps Script Script Properties

- `NIW_CENTRAL_SPREADSHEET_ID` — existing central registry workbook.
- `NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID` — private NiW-owned Drive folder for workspaces.
- `NIW_SCHOOL_WORKBOOK_TEMPLATE_ID` — optional; if absent, create a versioned system template automatically.
- Existing HMAC properties: `NIW_VERCEL_SHARED_SECRET` and/or `NIW_CENTRAL_API_SHARED_SECRET`.

The Script Properties are configured only in the NiW Apps Script project. No Planet spreadsheet ID, Apps Script deployment or credential is used.

## Primary administrator activation boundary

Provisioning prepares a school user row and assigns the School Administrator role. The row is `INVITED` with invitation status `PREPARED`. Firebase user activation, a one-time activation link and email delivery are not claimed as complete in this phase; a notification provider and activation workflow must be connected before real school onboarding.

## Validation

Node tests cover the 47-tab contract, attendance calculation and scope precedence, Apps Script source syntax, Super Administrator restriction, idempotency expectations, sequence locking and API boundary. End-to-end Google Drive/Sheets provisioning still requires a configured NiW test environment and must be completed before production.
