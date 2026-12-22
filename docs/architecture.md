# NiW School Manager PLUG — Architecture Baseline v1.0

## 1. Product and repository boundary

NiW School Manager PLUG is a new, independent multi-school management product. Its source repository, frontend, API, data stores, deployment and operating configuration are separate from Planet Academy. Planet Academy may be consulted as a reference for reusable academic workflows and interface patterns, but no Planet Academy deployment, repository or data source is to be modified by this project.

## 2. Product environments

### Public website
- Product information and school-facing feature overview.
- Public school registration application.
- Private applicant status lookup using an opaque application reference/token.
- School login entry point.
- It must not expose a school directory, application queue or enrolled-school list.

### NiW Control Centre (private)
- Platform overview.
- School application queue and review.
- School directory and school profiles.
- School account lifecycle management.
- Workspace provisioning and retry management.
- NiW central users, roles and permissions.
- Subscription-ready account configuration; payment collection is deferred.
- Platform activity, security audit and system settings.

### Individual school portal (private and tenant-isolated)
- School Dashboard.
- Learner Management.
- Teacher Management.
- Classes and Subjects.
- Score Entry.
- Attendance.
- Fees and Bills.
- Terminal Reports.
- School Admin Control Room.
- School Activity Logs.

## 3. Registration decisions

- Registration is initiated on the public website.
- The form is comprehensive, but fields may be marked optional where the school may not yet have the information.
- Initial supported institution type is basic school.
- Initial education levels: Creche, Nursery, Kindergarten, Primary and Junior High School.
- Ownership choices: Private, Public/Government, Mission/Faith-based and Community.
- One physical campus per school account in the first release.
- Eligible applicants: proprietor/owner, headteacher/head of school, school administrator or officially authorised representative.
- Applicant must provide their full name, position, contact details, relationship to the school and accept an authority/accuracy declaration.
- No identity document, licence, certificate or other document is requested or uploaded during registration or later as part of the normal registration/approval workflow.
- School location is captured using a GhanaPostGPS digital address and coordinates. The form supports both automatic address resolution and manual map-pin placement.
- The school crest is a branding asset, not an identity document. It is uploaded after the workspace is created, from the school's own portal.

## 4. Application workflow

`SUBMITTED -> UNDER_REVIEW -> (CLARIFICATION_REQUESTED -> UNDER_REVIEW)* -> APPROVED | REJECTED`

- Applications are visible only to authorised NiW central administrators and the applicant who owns the application.
- School administrators do not see the central queue or any other school's existence or details.
- Rejections require a reason.
- Clarification is limited to questions about the information already submitted; it is not a route to request documents.
- All review actions are logged with actor, timestamp and decision metadata.

## 5. Approval and provisioning

After approval, the backend initiates an idempotent provisioning workflow:

1. Allocate permanent `School_ID` (`SCH-000001` format).
2. Allocate sequential `School_Code` (`NIW-000001` format).
3. Create a Drive folder owned/controlled by the central platform.
4. Copy the versioned school workbook template into that folder.
5. Create/check required workbook tabs and headers.
6. Save folder and workbook IDs in the central registry.
7. Create/invite the first school administrator in the chosen authentication service.
8. Send a one-time activation process.
9. Mark the school ready for activation; activate portal access only after the administrator completes activation and provisioning is successful.

Each step must be recorded. Retries must be idempotent and must reuse the existing folder/workbook when a previous attempt already created them. A failed step must not cause duplicate workspaces or duplicate identifiers.

## 6. Identifiers

- School ID: permanent internal identifier such as `SCH-000001`.
- School Code: sequential school login identifier such as `NIW-000001`.
- Both identifiers are allocated by the backend under a concurrency lock and uniqueness check. The browser must never generate them.

## 7. Data environments

### Central registry

Contains school applications, approved school identities, central roles, account status, workspace IDs, provisioning jobs, subscription structures and platform audit events. It does not contain school academic records.

### Per-school workbook

Each school has its own workbook copied from the standard versioned template. A workbook belongs to exactly one School ID. Learners, teachers, classes, subjects, teacher assignments, scores, attendance, fees, terms and school activity records remain inside that school's workspace.

The central registry is authoritative for the mapping between authenticated school identity and the correct workbook. The backend must resolve the workbook from the authenticated user's School ID; it must ignore/reject any client-supplied workbook ID or arbitrary tenant selector.

## 8. Roles and visibility

Central roles:
- `NIW_SUPER_ADMIN`: full central platform authority.
- `NIW_OPERATIONS_ADMIN`: limited to explicitly assigned operations, such as assigned application reviews; approval/rejection authority is not implied.

School roles (managed by the school, bounded to its own tenant):
- `SCHOOL_ADMIN`.
- `CLASS_TEACHER`.
- `SUBJECT_TEACHER`.
- `COMBINED_TEACHER`.

A user's role and school membership are checked by the backend on every protected request. Hiding a page or navigation item is not an authorisation control.

## 9. Subscription design

Create plan and school-subscription records now so each school account can have a plan/status. Launch can use a complimentary or configured non-payment status. Online payment collection and payment provider integration are deferred.

## 10. Initial technical stack

- Frontend: React + TypeScript, Vite build tool.
- API and Google integration: Google Apps Script.
- Central registry: Google Sheets.
- Tenant workbooks: one Google Sheets workbook per school.
- School assets and exports: Google Drive.
- Map/address: GhanaPostGPS address resolution plus a map provider for manual pin placement.
- Repository and deployments: new independent GitHub repository and separately configured deployments.

The authentication provider is an implementation decision that must be finalised before enabling real credentials. Passwords, password hashes and session tokens must not be stored in Google Sheets or school workbooks.

## 11. Reliability and scale constraints

Apps Script has per-execution time limits and service quotas. Long-running provisioning, bulk learner imports and report generation must use bounded steps, resumable jobs, batched spreadsheet operations, lock-protected ID allocation and observable retry records. Design must not assume unlimited spreadsheet or Drive operations; verify current quotas before implementation.

## 12. Explicitly out of scope for foundation stage

- Live school registration persistence.
- Live authentication or password handling.
- Live central queue or approval actions.
- Google Drive/Sheets provisioning.
- Email/SMS notification sending.
- GhanaPostGPS/map API connection.
- Academic operations and report generation.
- Payments.


## 13. Approved school workbook contract v1.1.0

Each approved school receives one independently provisioned workbook with **47 required tabs**. The definitive machine-readable field contract is [`backend/schemas/school-workbook.contract.json`](../backend/schemas/school-workbook.contract.json); Apps Script header creation is defined in [`backend/apps-script/config/SchoolWorkbookSchema.gs`](../backend/apps-script/config/SchoolWorkbookSchema.gs). Schema setup is additive: missing tabs and trailing headers are added, incompatible header changes stop provisioning for review, and unknown tabs or existing records are never deleted.

The workbook is reused across academic years. The academic year and term identifiers on all operational rows preserve period ownership. Published reports preserve immutable snapshots, including academic values, approved comments, attendance totals and the fee balance at publication.

### School-day attendance denominator

`School_Attendance_Days` records whether the school (or an explicitly scoped education level/class) operated on a date. Countable OPEN and HALF_DAY dates form the denominator. Present and Late learner records form the numerator, with multiple sessions collapsed to one attended date. A more specific CLASS declaration overrides EDUCATION_LEVEL, which overrides SCHOOL. Missing learner entries remain unrecorded until completed or reconciled; they are not automatically changed to absences. See [`attendance-register.md`](attendance-register.md).

## 14. Workspace provisioning

Only `NIW_SUPER_ADMIN` may provision or retry an approved school. The central registry reserves the permanent School ID and School Code under a script lock, creates/reuses a private school Drive folder and child folders, creates/reuses a versioned workbook copy, ensures the 47-tab schema, writes the school profile, seeds tenant roles and prepares the first School Administrator record.

The authoritative mappings stay in `School_Directory` and `Workspace_Registry`. Progress and failures are recorded in `Workspace_Provisioning_Logs`. Retries keep the same School ID/Code and reuse resources by deterministic names and ownership markers. Drive folder and workbook IDs are never sent to the browser. See [`phase-a-b.md`](phase-a-b.md).

The first administrator is prepared as `INVITED / PREPARED`; email delivery and activation are not claimed as complete until the notification and activation integration is configured.
