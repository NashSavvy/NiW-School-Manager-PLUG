# Staff Management

Staff Management is the school-scoped staff master and employment register. It owns permanent staff identity, staff lifecycle and the independent Class Management workflow. Subject and rotational teaching allocations remain a separate responsibility.

## Permanent staff identity

- Every staff member receives one permanent `Staff_ID`.
- Teaching staff retain the same value as `Teacher_ID` for compatibility with existing academic references.
- Legacy `Teachers` records migrate idempotently into `Staff`; original identifiers and rows are retained.
- Profile updates never change permanent identifiers.
- Status changes are retained in `Staff_Status_History`.
- Staff Register shows Class Manager responsibilities separately from teaching classes. The Class Manager column is derived only from `Class_Management_Assignments`; teaching allocations never populate it.

## Class Management and Teaching Allocation are separate

### Class Management

`Class_Management_Assignments` is the authoritative ledger for class administration, including class attendance responsibilities, learner remarks and class reports.

- One assignment links a permanent Staff_ID to one saved active Class_ID and an academic year.
- A blank Term_ID means the whole academic year; a populated Term_ID must belong to that year.
- Only active registered teaching staff can be assigned as class managers.
- One primary class manager may hold a class for a given overlapping period. All-Term and term-specific scopes conflict when their effective dates overlap.
- A staff member may manage one class and independently teach subjects in the same or other classes.
- Manage/reassign creates a replacement record and retains the previous record with its end date, reason and supersession link.
- Ending a responsibility retains the row and records End_Reason, Ended_By and Ended_At.
- Leave and suspension pause active class-management duties. Deactivation ends them. Restoration checks for a new overlapping manager; conflicts remain suspended for administrator resolution.
- Staff Register shows only current, active class-management responsibilities.

### Teaching Allocation

`Teacher_Assignments` is the separate ledger for subject and rotational teaching only.

- `SUBJECT_TEACHER` requires one active subject offering for the selected class/year.
- `ROTATIONAL_TEACHER` also requires one active subject offering and grants only that exact class-subject scope; multiple rows express the rotation.
- Each selected subject is stored as one explicit class-subject allocation; no wildcard subject permission is created.
- Shared teaching requires the same explicit shared-group identifier on each overlapping assignment.
- Optional `Term_ID` scopes an allocation to one term; blank means the whole academic year.
- Start and end dates must fall inside the selected year/term.
- New `CLASS_TEACHER` rows are not accepted. Legacy `Teacher_Assignments.Assignment_Type='CLASS_TEACHER'` rows are copied additively and idempotently into `Class_Management_Assignments`; the original teaching rows are retained unchanged for historical compatibility and are not the authority for new class-management decisions.

The Academics teaching-allocation editor displays class-manager information from the independent ledger. Class-manager creation and changes are performed in Staff Management > Class Management. Teaching allocation will be moved into Staff Management after the Class Management component is complete.

## Academic catalogue prerequisites

The Academics module maintains:
- `Academic_Years` and `Academic_Terms` as the authoritative period definitions.
- `Classes` as the school class catalogue.
- `Subjects` as the school subject catalogue.
- `Class_Subjects` as the explicit subject-offering map for each class and academic year.

A subject must be actively offered to a class in `Class_Subjects` before a teacher can be allocated to teach it. Subject education level must match the class level unless the subject is explicitly general.

The prescribed subject set remains:
- Preschool (Creche, Nursery and KG): Penmanship; Numeracy; Language and Literacy; Our World & Our People; Creative Arts.
- Primary (Basic 1–6): Mathematics; English Language; Science; Religious & Moral Education; History; Computing; Our World & Our People; Creative Arts; Ghanaian Language; French; Physical Education.
- JHS (JHS 1–3): Mathematics; English Language; Science; Social Studies; Religious & Moral Education; Computing; Creative Arts & Design; Career Technology; Ghanaian Language; French; Physical Education.

The school must ensure these subject records are present and actively offered to the relevant classes in Academics. Staff Management only allows subject allocation against matching active class/year offerings.

## Security, history and current scope

- Every operation is resolved through the authenticated school session; the browser cannot select School_ID or workbook identifiers.
- Backend validation checks active staff, class, year, term, school ownership, dates and overlapping manager responsibilities.
- Class Management mutations run under a script lock and are audited. Reassignment and ending preserve the original history.
- Legacy migration is additive and idempotent; it does not delete or modify original `Teacher_Assignments` rows.
- Staff login provisioning is deferred. This phase does not create teacher accounts, credentials or teacher sessions.
- Staff records are retained. Suspension, leave and deactivation update assignment lifecycle without deleting staff or historical records.

## Workbook schema

Schema v1.4.6 adds `Ended_By`, `Ended_At`, `Supersedes_Assignment_ID`, `Superseded_By` and `Scheduled_End_Date` to `Class_Management_Assignments`. The scheduled end date preserves the originally planned period when a responsibility is ended early or replaced. The migration appends missing headers without reordering existing fields, deleting tabs or modifying historical rows.

## API actions

- `getSchoolStaffWorkspace`
- `createSchoolStaff`
- `updateSchoolStaff`
- `updateSchoolStaffStatus`
- `createSchoolStaffAssignments` (subject and rotational teaching batch)
- `endSchoolStaffAssignment`
- `createSchoolClassManagementAssignment`
- `replaceSchoolClassManagementAssignment`
- `endSchoolClassManagementAssignment`

School staff login and persistent Teaching Allocation drafts are future work and are not part of the current Class Management implementation.
