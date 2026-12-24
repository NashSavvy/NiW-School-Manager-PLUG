# Implementation Plan

## Stage 1 — Project foundation (completed)
- Independent repository structure, public site shell and data contracts.
- Design system and security boundaries.

## Stage 2 — Public school registration (implemented; provider configuration remains)
- Comprehensive registration form.
- GhanaPostGPS resolver adapter and interactive manual map pin.
- Vercel registration proxy and Apps Script Google Sheets repository.
- No document uploads.
- Signed Vercel-to-Apps-Script request and private application record.

## Stage 3 — Central authentication and School Application Review Centre (implemented; Firebase/Apps Script configuration remains)
- Firebase central administrator sign-in and server-side session cookie.
- Custom role claims and trusted role-grant script.
- No public central administrator sign-up.
- Protected overview dashboard and application queue.
- Application detail inspection and review history.
- Start-review, clarification request, approval and rejection services.
- Apps Script review repository and audit trail.
- Operations administrator restricted to assigned application IDs; no final decision authority.

## Stage 4 — Applicant follow-up and review operations
- Applicant status lookup using one-time status access code.
- Applicant clarification response experience.
- Email notifications for submission, clarification and decision.
- Review assignment management in central registry (replace the initial small custom-claim assignment list).
- More complete central activity/audit viewer.

## Stage 5 — School identity and workspace provisioning
- Lock-protected School ID and School Code allocation.
- Idempotent provisioning queue and progress tracking.
- Create dedicated Drive folder and copy versioned school workbook template.
- Register workspace references and safe retry/recovery.
- Create/invite one primary school administrator after successful provisioning.

## Stage 6 — School authentication and tenant-isolated portal foundation
- School Code plus individual administrator credentials.
- Resolve School ID from authenticated identity; resolve workbook server-side.
- Enforce tenant-aware service layer, account status and permissions.
- Cross-tenant access tests.

## Stage 7 — School Admin Control Room
- School profile and crest/branding management.
- Academic year, terms, classes and subjects.
- Teacher accounts and class/subject assignments.
- Learner CSV import and permanent learner identity.

## Stage 8 — Academic and school operations
- Score entry, attendance, fees and bills.
- Terminal reports and PDFs.
- School activity logs and trash/recovery where required.

## Stage 9 — Security, scale and migration readiness
- Cross-tenant and role-authorization testing.
- Concurrency, quota, backup/restore and disaster-recovery testing.
- PostgreSQL/Supabase adapter implementation and rehearsed data migration.
- Monitoring, deployment hardening and operational documentation.

## Stage 7 refinement — Staff and teaching allocation architecture

- One permanent Staff_ID per person; teaching staff retain Teacher_ID = Staff_ID for compatibility.
- Maintain the school subject catalogue and explicit Class_Subjects offerings in Academics before teacher allocation.
- Allocate class responsibility separately from each subject/class responsibility; rotational teaching is multiple explicit rows.
- Support year-wide and optional term-specific teaching assignments with additive Teacher_Assignments.Term_ID.
- Use dropdown-driven class, subject, academic year, term and responsibility selectors, with dependent filtering.
- Validate full allocation batches before writes, prevent duplicate/conflicting class-teacher assignments, retain history and verify successful saves after refresh.
- Future teacher portal access is the intersection of authenticated School_Users, role permissions, active teaching assignments and learner class placement. Staff ID is not a credential.
- Future score entry, attendance, reports and timetable must reuse the same assignment IDs and server-side scope checks. Teaching assignments do not imply finance access.

## Open decisions before their relevant stages
- Exact GhanaPostGPS provider contract (before production GPS lookup).
- Applicant email delivery provider (before Stage 4 notifications).
- Learner ID global-vs-school uniqueness and transfer policy (before Stage 7).
- Teacher login ID format and credential lifecycle (before Stage 8).
- Default class naming template and school-specific class customisation (before Stage 7).


## Phase A — Backend foundation and data contracts (current implementation branch)

- Versioned per-school workbook contract v1.1.0 with 47 required tabs.
- Additive Apps Script workbook schema initialisation and tenant profile checks.
- Default school settings, permission catalogue and built-in role catalogue.
- Pure attendance-summary service and tests for school-day denominator, distinct learner-day numerator, session collapse, scope overrides, missing entries and duplicate declarations.
- Machine-readable central provisioning and school workbook contracts.

## Phase B — School workspace provisioning (current implementation branch)

- Super Administrator-only provisioning and status actions through Vercel and signed Apps Script proxy.
- Lock-protected, sequence-backed School ID and School Code reservation, reconciled against existing directory rows.
- Idempotent Drive folder/subfolder and workbook template creation/copy.
- Per-step provisioning logs, status tracking and safe retries.
- School profile initialisation, settings/permissions seeding and primary administrator record preparation.
- No Drive/workbook IDs exposed to the browser.

### Phase A/B follow-on before production

- Configure the NiW-owned Drive root and central registry Script Properties.
- Install the Apps Script files in one standalone NiW project and deploy its Web App.
- Complete the first administrator Firebase activation and email dispatch integration.
- Add end-to-end Google Drive/Sheets integration tests and quota/recovery tests.
- Complete broader school-user authentication, academic/financial operations and tenant-isolation tests.
