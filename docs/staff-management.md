# Staff Management

Staff Management is a school-scoped register for teaching and non-teaching staff.

## Confirmed workflows

- Register staff with a system-generated, permanent `Staff_ID`.
- Store structured names, category, role, department, contact details, qualifications and employment dates/type.
- Search and filter the staff register by identity, category and status.
- Edit staff profiles without changing the permanent identifier.
- Record status changes among `ACTIVE`, `ON_LEAVE` and `INACTIVE`, including effective date, reason and the previous/new status.
- Assign teaching staff to an active class and academic year, optionally to a subject.
- Suspend active teaching assignments while a teacher is on leave; restore those suspended assignments when the teacher returns to active status.\n- End active or suspended teaching assignments when a teacher becomes inactive.\n- End assignments manually without deleting their history.
- Export the filtered staff register as CSV.

## Workbook model and compatibility

Schema version 1.3.0 adds two tabs:

- `Staff`: canonical staff master for teaching and non-teaching staff.
- `Staff_Status_History`: append-only staff status transition history.

Teaching staff are mirrored into the existing `Teachers` tab. Their `Teacher_ID` is the same permanent identifier as their `Staff_ID`, preserving compatibility with `Teacher_Assignments` and `Assessment_Entries`. New assignments are written to the existing `Teacher_Assignments` tab.

On first staff-workspace access after the additive schema migration, legacy rows in `Teachers` are copied into `Staff` using their existing `Teacher_ID` as `Staff_ID`. This migration is idempotent and does not delete or rewrite legacy teacher rows.

All workbook access resolves the authenticated school membership and trusted workbook server-side. The browser never selects a workbook ID. Mutations require the school session and CSRF checks, use a script lock, and write an audit record. Staff records are not deleted through the Staff Management UI.

## Not included in this scope

- Payroll, salary calculation or payslip processing.
- Leave requests, leave balances or approval workflows. `ON_LEAVE` is a staff status only.
- Staff attendance entry. The separate Attendance module is intended to consume the stable staff identifier in a future implementation.
- Staff login accounts or role/permission administration.

These are separate capabilities and must not be implied by the staff register.

## API actions

- `getSchoolStaffWorkspace`
- `createSchoolStaff`
- `updateSchoolStaff`
- `updateSchoolStaffStatus`
- `createSchoolStaffAssignment`
- `endSchoolStaffAssignment`
