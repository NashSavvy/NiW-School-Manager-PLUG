# Staff Management

Staff Management is the school-scoped staff master, employment register, Class Management workspace and Teaching Allocations workspace. It owns permanent staff identity and staff lifecycle. Class Management and subject teaching remain separate responsibility domains.

## Permanent staff identity

- Every staff member receives one permanent `Staff_ID`.
- Teaching staff retain the same value as `Teacher_ID` for compatibility with existing academic references.
- Legacy `Teachers` records migrate idempotently into `Staff`; original identifiers and rows are retained.
- Profile updates never change permanent identifiers.
- Role is restricted to exactly: Administrator, Headteacher, Assistant Headteacher, Teacher, Non-teaching Staff or Other. Staff Category remains a separate Teaching / Non-teaching classification.
- Status changes are retained in `Staff_Status_History`.
- Staff Register derives Class Manager classes only from currently effective `Class_Management_Assignments` records and teaching classes only from currently effective, confirmed `Teacher_Assignments` rows. The Class Manager field represents one managed class; Teaching Classes lists every class with an active subject or rotational teaching allocation.

## Class Management

`Class_Management_Assignments` is the authoritative ledger for class administration, including class attendance responsibilities, learner remarks and class reports.

- One assignment links a permanent Staff_ID to one saved active Class_ID and an academic year.
- A staff member may hold only one overlapping active class-management responsibility at a time. A staff member may manage a different class in a later, non-overlapping period.
- A blank Term_ID means the whole academic year; a populated Term_ID must belong to that year.
- Only active registered teaching staff can be assigned as class managers.
- One primary class manager may hold a class for a given overlapping period. All-Term and term-specific scopes conflict when their effective dates overlap.
- A staff member may manage one class and independently teach subjects in the same or other classes.
- Manage/reassign creates a replacement record and retains the previous record with its end date, reason and supersession link.
- Ending a responsibility retains the row and records End_Reason, Ended_By and Ended_At.
- Leave and suspension pause active class-management duties. Inactive and Former Staff statuses end them. Restoration from leave/suspension checks for a new overlapping manager; conflicts remain suspended for administrator resolution.
- Staff Register shows only current, active class-management responsibilities.

## Teaching Allocations

`Teacher_Assignments` is the authoritative ledger for confirmed subject and rotational teaching permissions. New `CLASS_TEACHER` rows are rejected. Legacy `CLASS_TEACHER` rows are copied additively and idempotently into `Class_Management_Assignments`; original rows remain unchanged as historical compatibility records.

### Persistent draft-and-confirm workflow

- There is one open persistent teaching allocation draft per teacher in each school.
- An administrator selects one active teaching staff member, an academic year and term scope, then adds multiple active classes and the applicable offered subjects to that teacher's draft.
- Each selected class-subject pair is stored as its own draft item. Draft items retain their own academic year, term, dates, assignment type and optional shared teaching group.
- Draft changes are saved in `Teacher_Assignment_Drafts` and `Teacher_Assignment_Draft_Items`; version checks prevent one administrator from silently overwriting a newer draft.
- Draft records are not teaching permissions. They do not appear as active assignments and cannot grant access.
- The administrator reviews the complete draft and explicitly confirms it once.
- Confirmation revalidates the staff member, classes, academic periods, subject applicability, active Class_Subject offerings, dates, duplicate/conflict rules and shared-group rules under one script lock.
- The complete batch is validated before the first `Teacher_Assignments` write. A write or audit failure rolls back the whole batch and leaves the saved draft available for retry.
- Only successful confirmation creates active `Teacher_Assignments` rows and marks the draft and its items CONFIRMED.
- A confirmed draft is immutable. A later change requires a new draft.
- Direct teaching-assignment writes are disabled; new allocations must use the draft-and-confirm workflow.

### Teaching rules

- `SUBJECT_TEACHER` requires one active subject offering for the selected class/year.
- `ROTATIONAL_TEACHER` also requires one active subject offering and grants only that exact class-subject scope; multiple rows express the rotation.
- Each selected subject is stored as one explicit class-subject allocation; no wildcard subject permission is created.
- Shared teaching requires the same explicit shared-group identifier on each overlapping assignment.
- Optional `Term_ID` scopes an allocation to one term; blank means the whole academic year.
- Start and end dates must fall inside the selected year/term.
- Ending a confirmed permission requires an effective end date and reason; End_Reason, Ended_By, Ended_At and Scheduled_End_Date preserve the audit history.
- Class management never creates subject-teaching permissions; teaching allocations never create class-manager responsibilities.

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

## Security, history and lifecycle

- Every operation is resolved through the authenticated school session; the browser cannot select School_ID or workbook identifiers.
- Backend validation checks active staff, class, year, term, school ownership, dates, subject offerings and assignment conflicts.
- Draft save, confirmation, ending and Class Management mutations run under a script lock and are audited.
- Legacy migration is additive and idempotent; it does not delete or modify original `Teacher_Assignments` rows.
- ON_LEAVE and SUSPENDED pause active responsibilities; INACTIVE and FORMER end them. Former Staff records receive an employment end date when one is not already recorded. Restoration from leave/suspension checks period validity and conflicts; ended permissions are never automatically revived.
- Staff records and historical assignments are retained. No destructive staff cleanup is part of this workflow.
- Staff login provisioning is deferred. This phase does not create teacher accounts, credentials or teacher sessions.

## Workbook schema

Schema v1.4.7 adds:
- `End_Reason`, `Ended_By`, `Ended_At` and `Scheduled_End_Date` to `Teacher_Assignments`.
- `Teacher_Assignment_Drafts` for one open draft header per teacher.
- `Teacher_Assignment_Draft_Items` for the explicit class-subject items in each draft.

The previous v1.4.6 Class Management audit fields remain. Schema upgrades append missing headers and create missing tabs without reordering existing fields, deleting tabs or modifying historical rows.

## API actions

- `getSchoolStaffWorkspace`
- `createSchoolStaff`
- `updateSchoolStaff`
- `updateSchoolStaffStatus`
- `getSchoolTeachingAllocationDraft`
- `saveSchoolTeachingAllocationDraft`
- `confirmSchoolTeachingAllocationDraft`
- `endSchoolStaffAssignment`
- `createSchoolClassManagementAssignment`
- `replaceSchoolClassManagementAssignment`
- `endSchoolClassManagementAssignment`

The legacy `createSchoolStaffAssignments` action is retained only as a compatibility guard and returns `TEACHING_DRAFT_REQUIRED`; it cannot create active teaching assignments.

School staff login remains deferred until Staff Management is complete and the user explicitly starts that phase.
