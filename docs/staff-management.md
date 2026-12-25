# Staff Management

Staff Management is the school-scoped staff master and employment register. It is the source of permanent staff identity; teaching allocations are maintained in the existing academic assignment ledger.

## Staff master and compatibility

- Every staff member receives one permanent `Staff_ID`.
- Teaching staff use the same value as `Teacher_ID` to preserve existing references.
- Legacy `Teachers` rows are migrated idempotently into `Staff`; legacy IDs and rows are retained.
- Profile updates never change permanent identifiers.
- Staff status changes are retained in `Staff_Status_History`.
- Going on leave or an explicit `SUSPENDED` status suspends active teaching allocations. Returning restores only allocations still inside their effective academic period and only when restoration does not create a conflicting primary class-teacher allocation. Conflicting rows remain suspended and are surfaced to the administrator. Becoming inactive ends active or suspended allocations. Reactivating an inactive staff member does not revive ended allocations.

## Academic catalogues and allocations

The Academics module maintains:
- `Academic_Years` and `Academic_Terms` as the authoritative period definitions.
- `Classes` as the school class catalogue.
- `Subjects` as the school subject catalogue.
- `Class_Subjects` as the explicit subject-offering map for each class and academic year.

A subject must be actively offered to a class in `Class_Subjects` before a teacher can be allocated to teach it. Subject education level must match the class level unless the subject is explicitly general.

The Staff allocation controls recognise the school's prescribed subject set by class phase and intersect it with active `Subjects` and `Class_Subjects`. This keeps the requested curriculum visible without creating duplicate subject records or bypassing the Academics catalogue. The prescribed subject set is:
- Preschool (Creche, Nursery and KG): Penmanship; Numeracy; Language and Literacy; Our World & Our People; Creative Arts.
- Primary (Basic 1–6): Mathematics; English Language; Science; Religious & Moral Education; History; Computing; Our World & Our People; Creative Arts; Ghanaian Language; French; Physical Education.
- JHS (JHS 1–3): Mathematics; English Language; Science; Social Studies; Religious & Moral Education; Computing; Creative Arts & Design; Career Technology; Ghanaian Language; French; Physical Education.

The school must ensure these subject records are present and actively offered to the relevant classes in Academics. Staff Management only allows allocation against the matching active class/year offerings. Creche and Nursery remain within the school's Preschool phase for this allocation experience.

The existing `Teacher_Assignments` table remains the canonical teaching allocation ledger:
- `CLASS_TEACHER` has a blank Subject_ID and grants class responsibility only.
- `SUBJECT_TEACHER` requires one active subject offering for the selected class/year.
- `ROTATIONAL_TEACHER` also requires one active subject offering and grants only that exact class-subject scope; multiple rows express the rotation.
- A class teacher may also receive independent subject-teacher or rotational allocations.
- Each selected subject is stored as one explicit class-subject allocation; the Staff UI does not create wildcard subject permissions.
- Multiple teachers may share a class-subject allocation; overlapping duplicate allocation for the same teacher is blocked.
- One active primary class teacher is allowed for an overlapping class period.
- Optional `Term_ID` scopes an allocation to one term; blank means the whole academic year.
- Start and end dates must fall inside the selected year/term.

Schema v1.4.1 appends `Term_ID` and `Shared_Group_ID` to the existing assignment header. Existing columns, tabs, rows and Teacher_ID values are retained. Legacy assignments with blank Term_ID remain year-wide.

## UI and reliability

Add Staff and Manage Staff open substantial overlays over the register. Role/designation, department, highest qualification, professional qualification and specialisation use controlled dropdowns with an optional Other text entry. Teaching allocations use academic-year selection, a single All Terms / First Term / Second Term / Third Term scope dropdown, responsibility checkboxes, multi-class checkboxes and subject checkboxes filtered by both the prescribed class-phase subject set and active class/year offerings. The class-centred overview provides Academic Year (defaulting to the current year), Term Scope and Class dropdowns. It lists assigned subjects and teachers separately from unassigned subjects; each unassigned subject has an Allocate Teacher action, while assigned items show a non-interactive green Allocated state. The register provides search, All Classes, All Categories and All Status filters. Action feedback is shown beside the control that initiated the operation.

Every mutation displays processing feedback at its initiating action. Staff can be marked Active, On Leave, Suspended or Inactive; suspension and leave suspend active assignments, while inactive ends them. Batch allocations are validated completely before any write. A success check is shown only after the server response succeeds and a fresh workspace read confirms every saved assignment. Failed batches retain their draft rows for correction.

## Staff account lifecycle

Staff login provisioning is not yet part of this workflow. If a `School_Users` row already links a staff member using `Linked_Person_Type=STAFF` or `TEACHER` and `Linked_Person_ID=Staff_ID`, permanent deletion disables and then deletes that Firebase Auth user through the trusted Vercel server route. Deletion is blocked while the linked account has an active school-administrator role, and the currently signed-in administrator cannot delete their own linked staff record. The workbook cascade removes the Staff row, Teachers compatibility row, Teacher_Assignments, Staff_Status_History, School_Users row and User_Role_Assignments. The immutable school audit event is retained. If Firebase deletion fails after the account is disabled, the UI reports `DISABLED_PENDING_DELETE` for follow-up. If no linked account exists, no login is available to revoke. Staff_ID is not a password; credentials and sessions remain in Firebase, never in Google Sheets.

Effective teacher access will be the intersection of an active authenticated account, role permission capability, active teaching assignment scope, and the learner's class placement for the requested academic period.

- Score entry requires assessment permission plus a matching active subject/class/year/term allocation.
- Learner attendance requires attendance permission plus class-teacher scope or a separately authorised attendance-officer scope.
- Class-teacher status alone does not grant subject score entry.
- Subject-teacher status alone does not grant class attendance.
- Teaching assignments never imply fee access.
- Report visibility and future timetable access must use the same permanent IDs and assignment scope.

See [Teaching Assignment and Teacher Access Architecture](teaching-assignment-and-teacher-access.md) for the complete specification and acceptance criteria.

## API actions

- `getSchoolStaffWorkspace`
- `createSchoolStaff`
- `updateSchoolStaff`
- `updateSchoolStaffStatus`
- `createSchoolStaffAssignment` (backward-compatible single-row action)
- `createSchoolStaffAssignments` (atomic batch action)
- `endSchoolStaffAssignment`
- `getSchoolStaffAccountLink` (trusted server-side deletion preflight)
- `deleteSchoolStaff` (audited cascade deletion; linked Firebase account revocation is orchestrated by Vercel)
