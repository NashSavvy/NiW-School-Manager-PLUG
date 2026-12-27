# Teaching Assignment and Teacher Access Architecture

**Status:** Approved engineering specification for PR #7 refinement  
**Scope:** School workspace, teaching allocations and future teacher portal  
**Target schema:** School workbook v1.4.7 (additive)  
**Deployment boundary:** TEST/Preview only; no Apps Script deployment or production change is authorised by this specification.


## Current responsibility separation — schema v1.4.7

The class-management model has been separated from subject teaching. `Class_Management_Assignments` is the authoritative ledger for class managers and class-level administration. `Teacher_Assignments` is used for `SUBJECT_TEACHER` and `ROTATIONAL_TEACHER` allocations only. New `CLASS_TEACHER` teaching rows are rejected. Existing legacy `CLASS_TEACHER` rows are copied additively and idempotently to the class-management ledger; original rows remain unchanged as historical compatibility records. Any older `CLASS_TEACHER` references below describe legacy records or the future class-management access scope, not a new teaching allocation type. Class-manager create, replacement and end actions are available in Staff Management, with period-overlap validation and audit history. New teaching allocations now use one persistent draft per teacher, with explicit draft items, optimistic version checks and an atomic review-and-confirm operation. Drafts are stored separately from `Teacher_Assignments`; only successful confirmation writes active permissions. The former direct batch-write action is disabled. Teaching Allocations have moved from Academics into Staff Management. Teacher/staff login remains deferred.

## 1. Purpose

Teaching allocation records subject and rotational teaching permissions. Class-management responsibilities are recorded separately. One staff member may manage one class and independently teach one or more subjects in several classes. A rotational teacher is represented by several explicit class-subject allocations, not by a separate staff identity or an unrestricted role.

The assignment model is also the future source of academic scope for the teacher portal. It must be compatible with Learners, Staff, Academics, Attendance, Fees and Finance, Reports, and future Timetable and School User Management workflows.

## 2. Product boundaries and current implementation

The school workspace navigation contains six management areas:

- Learners: operational learner register and import.
- Staff: permanent staff register, independent Class Management and persistent Teaching Allocation draft-and-confirm workflow.
- Academics: academic calendar, school classes, subject catalogue, class-subject offerings and class/subject overview.
- Attendance: planned learner and staff attendance workflows; current repository contains the attendance data contract and pure attendance-summary logic, not a complete operational UI.
- Fees and Finance: planned fee schedules, learner charges, receipts, allocations, adjustments and ledger.
- Reports: planned academic, attendance and financial reports and immutable report publications.

The workbook already contains the required identity and relationship tables: `Staff`, `Teachers`, `Teacher_Assignments`, `Classes`, `Subjects`, `Class_Subjects`, `Academic_Years`, `Academic_Terms`, `Learners`, `Learner_Class_History`, `Assessment_Entries`, `Attendance_Records`, `School_Attendance_Days`, fee ledger tables, report publication tables, `School_Users`, `Roles`, `Permissions`, `Role_Permissions`, `User_Role_Assignments`, and audit records.

The current assignment implementation saves explicit class-subject items to `Teacher_Assignment_Drafts` and `Teacher_Assignment_Draft_Items`. Administrators can add multiple classes and subjects to one teacher draft, review the complete draft, and confirm it as one batch. Server-side confirmation validates all items and active assignment conflicts before the first write; only then are explicit rows appended to `Teacher_Assignments`. Subject catalogue and offering completeness remain an Academics configuration responsibility.

## 3. Core domain model

### 3.1 One staff identity

- A person has one permanent `Staff_ID`.
- For teaching staff, `Teacher_ID` remains equal to `Staff_ID`; legacy Teacher_ID values are preserved during migration.
- The `Staff` master remains the canonical employment/person record.
- The existing `Teachers` worksheet remains as a compatibility projection for academic workflows until all consumers are migrated. It must not become a second identity source.
- A staff member may have many class and subject assignments over time. Never create a second staff record to represent another class or subject.

### 3.2 Separate responsibility ledgers

Class-level administration and subject teaching are independent responsibilities stored in separate ledgers.

- `Class_Management_Assignments` is authoritative for one primary class manager per class and overlapping academic period. It is keyed by permanent Staff_ID and carries year/term scope, effective dates, lifecycle status and audit history.
- `Teacher_Assignments` is authoritative only for subject and rotational teaching permissions.
- `SUBJECT_TEACHER` requires one explicit subject in one class and academic period.
- `ROTATIONAL_TEACHER` also requires an explicit subject and exact class/period scope; several rows express a rotation.
- A staff member may hold one class-management responsibility at a time and may also teach subjects in the managed class or other classes. Those subject permissions are separate rows in `Teacher_Assignments`.
- A subject-teaching assignment never creates class-manager responsibilities. Class management never creates subject-teaching permissions.
- Legacy `Teacher_Assignments.Assignment_Type='CLASS_TEACHER'` rows are copied additively and idempotently into `Class_Management_Assignments`; the original rows remain unchanged as historical compatibility records. New `CLASS_TEACHER` rows are rejected.
- Shared subject teaching remains opt-in: multiple teachers may share the same class-subject only when each confirmed allocation carries the same explicit `Shared_Group_ID`.

### 3.3 Academic period

Append optional `Term_ID` to the end of `Teacher_Assignments` (do not reorder or rename existing headers).

- Blank Term_ID means the assignment applies across the whole Academic_Year_ID.
- A populated Term_ID means the assignment applies only to that term and must belong to the selected academic year.
- Start_Date and End_Date further constrain the assignment. End_Date is inclusive for historical display and access evaluation.
- Assignment periods must fall within the academic year and, when Term_ID is populated, within the term's dates.
- A year-wide assignment conflicts with an overlapping term-specific assignment for the same teacher/class/subject; reject the overlap rather than guessing precedence.

### 3.4 Class-subject offering is a prerequisite

`Subjects` is the school subject catalogue. `Class_Subjects` is the authoritative mapping of which subjects are offered in which class and academic year.

- A subject teacher may only be assigned to an active Class_Subject offering for the same school, class and academic year.
- The class and subject must be active and belong to the authenticated school.
- If a subject has an Education_Level, it must match the class Education_Level or be explicitly designated as a general subject. Explicit class offering remains required.
- Subject allocation is not inferred from a matching name or education level alone.
- The Academics module must therefore provide subject catalogue and class-subject offering management before staff allocation can be considered complete.

## 4. Assignment UI and controlled inputs

All entity selections must use controlled inputs populated from the authenticated school's current workspace data. Do not ask users to type class names, subject names, academic years or terms.

The Staff Management Teaching Allocations editor must provide:

1. Staff member (when allocating from the central allocation workspace); otherwise the selected staff profile is fixed and displayed.
2. Academic year dropdown (active years only).
3. Term-scope dropdown filtered by selected academic year, with “All Terms” as the default wide scope.
4. Multi-select class checkboxes (active classes only).
5. Assignment type: Subject Teacher or Rotational Teacher. Class Manager responsibilities are assigned separately in Staff Management → Class Management.
6. Subject checkboxes are filtered by each selected class and academic year's active `Class_Subjects` offerings. They are required for Subject Teacher and Rotational Teacher.
7. Start date and optional end date.
8. A reviewable allocation list before saving.

Changing academic year resets the term, class and subject selections. Selecting multiple classes displays a separate subject checkbox group for each selected class/year. Class Management can coexist with either subject-teaching mode but is configured separately. Subject Teacher and Rotational Teacher are mutually exclusive modes; both require at least one selected subject for every class receiving that responsibility. Stale/inactive options must not remain selectable.

The allocation builder expands selected classes and subjects into explicit persistent draft items. Draft saves do not create permissions. The administrator reviews the entire saved draft and confirms once. The server revalidates the complete batch under a script lock before writing any `Teacher_Assignments` row. If any row fails validation, conflicts, or an audit/write step fails, no partial active batch remains; the saved draft remains available for correction or retry. The UI limits each draft to 60 allocations.

Subject options are read from the school's active `Class_Subjects` offerings for the selected class and academic year. The Staff UI does not hard-code a second subject catalogue.

## 5. Backend validation and lifecycle

All checks are server-side, under the school tenant resolved from the authenticated session. Ignore/reject client-supplied School_ID, workbook IDs, names, class labels and subject labels as authority; accept stable IDs and re-resolve records in the trusted workbook.

Before an assignment batch is written, validate:

- Staff exists in this school, is TEACHING and ACTIVE.
- Class exists, is ACTIVE and belongs to the school.
- Academic year exists and is ACTIVE.
- Optional term exists, is ACTIVE and belongs to the selected academic year.
- Subject teacher assignment includes a subject that is ACTIVE and has an ACTIVE Class_Subject offering for the same class/year.
- Class-manager assignments are stored only in `Class_Management_Assignments`; they do not use `Teacher_Assignments` or a Subject_ID.
- Dates are valid, ordered and contained in the selected academic period.
- No duplicate or overlapping assignment exists for the same teacher/class/subject/period.
- No overlapping primary class-manager assignment exists in `Class_Management_Assignments` for the same class/period.
- Assignment status transitions are valid.

Use one script lock for batch validation and writes. Validate the complete batch before the first write. If a write or audit append fails, roll back every row written by that batch. Audit the actor, action, school, staff, assignment IDs, period, before/after state and timestamp. Never delete historical assignment rows; ending an assignment sets status and end date.

Staff lifecycle:
- ON_LEAVE and SUSPENDED suspend currently active assignments.
- Returning to ACTIVE from ON_LEAVE or SUSPENDED restores only assignments suspended by that transition, subject to their dates and academic period still being valid and no replacement class-management assignment having been made. Conflicting assignments remain suspended and are reported to the administrator.
- INACTIVE and FORMER end active or suspended assignments; changing to FORMER also records the employment end date when it is not already present.
- Reactivating an INACTIVE or FORMER staff member does not revive ended assignments automatically; an administrator must create new allocations.
- Staff status and assignment checks deny teaching access when the staff record is not ACTIVE. Full school-user suspension/deactivation controls remain a separate School User Management lifecycle.

## 6. Effective teacher access model

Teacher portal authentication is a future phase. Staff_ID is an identifier, not a password. Passwords, password hashes, session tokens and raw credentials must never be stored in Google Sheets or school workbooks. An authenticated `School_Users` record links to the staff member using `Linked_Person_Type=STAFF` (or the compatibility type `TEACHER`) and `Linked_Person_ID=Staff_ID`. When permanent staff deletion is requested, the Vercel server first disables the linked Firebase Auth account, removes workbook identity/role/assignment/history rows with an audit record, and then deletes the Firebase Auth user. If final Firebase deletion fails, the account remains disabled and the UI reports a follow-up state.

Effective access is the intersection of:

1. Valid authenticated school user and active school account.
2. Active linked staff record.
3. Active User_Role_Assignments and the relevant Role_Permissions capability.
4. An active teaching assignment that scopes the requested class, subject, academic year, optional term and date.
5. The target learner's current/historical class placement for the requested period.

Role permissions answer “what operation may this user perform?” Teaching assignments answer “which class/subject records may they perform it on?” Neither replaces the other. Do not duplicate every subject allocation as a separate role grant.

### Operation scopes

- Score entry/correction: requires the relevant assessment permission plus an active SUBJECT_TEACHER assignment for the exact class, subject, academic year, term and date. Class-management responsibility alone does not grant score-entry permission.
- Learner attendance: requires ATTENDANCE_RECORD plus an active active Class_Management_Assignments responsibility for the class/period, or a separately authorised attendance-officer role with an explicit class/school scope. A subject assignment alone does not grant class attendance access.
- Class roster and class-level learner view: requires learner-view capability plus an active Class_Management_Assignments responsibility or an explicit broader school administrative scope.
- Reports: class teachers may receive class-scoped academic summaries; subject teachers may receive subject/class-scoped assessment views. Report publication remains a separately authorised operation.
- Fees and finance: no teacher access is implied by a teaching assignment. Fee viewing/collection/adjustment requires explicit finance permissions and appropriate role/scope.
- Staff attendance: separate from learner attendance and teaching allocations. It is governed by staff-attendance permissions and the future staff-attendance workflow.
- Timetable (future): consumes the same active class-subject-teacher allocations; it must reject overlapping teacher or room slots without changing the source assignments.

Every API action must repeat these checks. Hiding menu items or dropdown options is usability, not security.

## 7. Cross-module data flow

- Learners: use permanent Learner_ID and Learner_Class_History to confirm class membership for the assessment/attendance period; do not use learner names as keys.
- Academics: Academic_Years, Academic_Terms, Classes, Subjects and Class_Subjects are authoritative catalogues and period definitions.
- Staff: Staff and Teacher_ID provide the stable person identity; Class_Management_Assignments provides class-manager scope and Teacher_Assignments provides subject-teaching scope.
- Assessments: Assessment_Entries already stores Learner_ID, Class_ID, Subject_ID, Academic_Year_ID, Term_ID and Teacher_ID. Score writes must verify the exact assignment.
- Attendance: Attendance_Records stores learner/class/year/term/date; class-management responsibility can scope class attendance, while staff attendance is a distinct workflow.
- Fees: learner accounts and the fee ledger remain keyed by Learner_ID and academic period. Teaching allocations must not grant financial access.
- Reports: report generation joins learner, assessment, attendance and finance data by permanent IDs and period. Teacher-visible report data is filtered by teacher scope; fee balances remain hidden unless an explicit finance/report permission permits them.
- Audit: staff allocation, changes and lifecycle events are auditable and attributable to the authenticated school user.
- Future timetable: uses allocation IDs and class/subject/teacher IDs, with its own schedule and room-conflict validation.

## 8. Loading, progress and completion feedback

Every asynchronous action must provide feedback at or adjacent to the action that initiated it.

- Initial workspace load: visible loading indicator; do not flash an empty state while data is still loading.
- Save/register/update/end/assign actions: disable the initiating control while pending and show a spinner plus an action-specific label (for example, “Saving allocations…”).
- Batch allocation: show completed/total progress; increment only after a successful server response.
- Success: show a check indicator and a message only after the server response succeeds and a fresh workspace read confirms the expected records/state.
- Failure: show a clear error indicator and actionable message; preserve draft input for correction.
- Never show success merely because the button was clicked or a request was sent.
- Use consistent status styling and aria-live semantics across Staff and Academics.

## 9. Compatibility and migration

- Keep all existing Teacher_ID values and existing Teacher_Assignments rows.
- Preserve the existing `Teacher_Assignments` header order and append new teaching lifecycle audit fields; the `Term_ID` and `Shared_Group_ID` columns remain in their existing positions.
- Keep `Class_Subjects` and `Subjects` as existing tabs; do not create parallel tables.
- Workbook schema change is additive and versioned as 1.4.7. Missing trailing headers may be appended and the two draft ledgers are created when absent. Existing records, tabs and unknown columns must not be deleted or rewritten.
- Existing assignments with blank Term_ID remain year-wide.
- Legacy assignment types are normalised conservatively during migration: blank Subject_ID on a legacy row is treated as CLASS_TEACHER and copied to Class_Management_Assignments; populated Subject_ID is treated as subject teaching. Original rows are retained unchanged. Invalid or orphaned legacy rows are surfaced for review and do not grant access.
- No automatic wildcard assignment is introduced.

## 10. Acceptance and regression tests

At minimum, test:

1. One staff member can manage Basic 4 and independently teach Science/History in Basic 4, Basic 5 and Basic 6.
2. A rotational teacher receives only the explicitly allocated class-subject combinations.
3. A generalist teacher's selected subject checkboxes expand into individual explicit class-subject assignments.
4. A subject cannot be allocated to a class without an active Class_Subject offering.
5. A subject/class education-level mismatch is rejected unless explicitly designated general.
6. Term-specific allocation cannot be used in another term; year-wide allocation works across terms in its year.
7. Year/term mismatch, inactive class/subject/year/term and out-of-period dates are rejected.
8. Duplicate and overlapping allocations are rejected; multiple different teachers may share one class-subject where allowed.
9. Only one overlapping primary class teacher exists for a class/period.
10. Batch validation failure writes no assignments; mid-write/audit failure rolls back the entire batch.
11. ON_LEAVE and SUSPENDED suspend assignments, return to ACTIVE restores only eligible suspended rows, and INACTIVE ends them.
12. Existing teacher IDs, old assignments and workbook records survive schema migration.
13. Teacher access is denied without both a capability permission and the matching assignment scope.
14. Class teachers cannot enter scores solely by virtue of being class teachers; subject teachers cannot record class attendance solely by virtue of subject allocation.
15. Cross-tenant IDs, forged class/subject IDs, expired assignments and learner class mismatches are denied.
16. Explicit staff suspension suspends assignments; reactivation restores only eligible, non-conflicting rows.
17. Staff deletion removes staff, teacher, assignment, school-user and role-assignment rows, retains the audit event, and disables/revokes a linked Firebase account.
18. Loading, processing, success-check and failure feedback are observable at the initiating controls; success follows a verified refresh.

## 11. Explicit exclusions for this PR

This implementation phase completes Class Management and the persistent Teaching Allocation draft-and-confirm workflow inside Staff Management, using Academics only as the authoritative class, subject, year, term and offering catalogue. It does not activate teacher login, password management, teacher portal, score-entry, learner attendance, staff attendance, fees, report publication or timetable. Those future modules must call the shared effective-access policy when implemented. No production deployment, data import or PR merge is part of this work.


### Explicit shared subject teaching

A subject allocation is exclusive by default for an overlapping class and academic period. Two different teachers may share the same class-subject allocation only when both assignment records carry the same non-empty `Shared_Group_ID`. The group identifier must be consistent across the same class, subject, academic year, term scope and effective dates, and cannot be reused for the same teacher. A class-management responsibility remains separate and may coexist with that teacher's subject allocations. The administrator UI does not yet expose shared-group creation; until a dedicated shared-allocation workflow is delivered, ordinary allocations cannot create shared teaching accidentally.


### Teacher-facing API enforcement gate

Teacher-facing academic endpoints must resolve the teacher identity and school workspace from a verified server-side session, then call `assertTeacherAssignmentAccess_(context, params)` before reading or changing class/subject academic records. The guard checks the active staff record, active academic year/term, active class and subject offering, assignment status, class/subject scope, and effective dates. A Class_Management_Assignments record grants class-level access only; it does not satisfy a subject-specific request. A subject-teacher assignment grants only the exact class and subject scope. The guard is a reusable backend primitive; it is not a substitute for implementing and verifying teacher authentication and wiring every future teacher-facing API through it.
