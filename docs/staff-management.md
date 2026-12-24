# Staff Management

Staff Management is the school-scoped staff master and employment register. It is the source of permanent staff identity; teaching allocations are maintained in the existing academic assignment ledger.

## Staff master and compatibility

- Every staff member receives one permanent `Staff_ID`.
- Teaching staff use the same value as `Teacher_ID` to preserve existing references.
- Legacy `Teachers` rows are migrated idempotently into `Staff`; legacy IDs and rows are retained.
- Profile updates never change permanent identifiers.
- Staff status changes are retained in `Staff_Status_History`.
- Going on leave suspends active teaching allocations. Returning restores only allocations still inside their effective academic period and only when restoration does not create a conflicting primary class-teacher allocation. Conflicting rows remain suspended and are surfaced to the administrator. Becoming inactive ends active or suspended allocations. Reactivating an inactive staff member does not revive ended allocations.

## Academic catalogues and allocations

The Academics module maintains:
- `Academic_Years` and `Academic_Terms` as the authoritative period definitions.
- `Classes` as the school class catalogue.
- `Subjects` as the school subject catalogue.
- `Class_Subjects` as the explicit subject-offering map for each class and academic year.

A subject must be actively offered to a class in `Class_Subjects` before a teacher can be allocated to teach it. Subject education level must match the class level unless the subject is explicitly general.

The existing `Teacher_Assignments` table remains the canonical teaching allocation ledger:
- `CLASS_TEACHER` has a blank Subject_ID and grants class responsibility only.
- `SUBJECT_TEACHER` requires one active subject offering for the selected class/year.
- A class teacher may also receive independent subject-teacher allocations.
- Rotational teaching is represented by multiple explicit class-subject allocations, never a wildcard.
- Generalist allocation convenience expands to one explicit row per subject offered to that class.
- Multiple teachers may share a class-subject allocation; overlapping duplicate allocation for the same teacher is blocked.
- One active primary class teacher is allowed for an overlapping class period.
- Optional `Term_ID` scopes an allocation to one term; blank means the whole academic year.
- Start and end dates must fall inside the selected year/term.

Schema v1.4.0 appends `Term_ID` to the existing assignment header. Existing columns, tabs, rows and Teacher_ID values are retained. Legacy assignments with blank Term_ID remain year-wide.

## UI and reliability

Class, subject, year, term and assignment type are dropdown selections populated from the authenticated school workspace. Subject choices are filtered by the selected class and year. Changing year/class clears dependent selections to prevent stale combinations.

Every mutation displays processing feedback at its initiating action. Batch allocations are validated completely before any write. A success check is shown only after the server response succeeds and a fresh workspace read confirms every saved assignment. Failed batches retain their draft rows for correction.

## Future teacher access

Teacher login is not implemented in this PR. A future `School_Users` record will link to the staff master using `Linked_Person_Type=STAFF` and `Linked_Person_ID=Staff_ID`. Staff_ID is not a password; credentials and sessions must remain in the selected authentication provider, never in Google Sheets.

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
