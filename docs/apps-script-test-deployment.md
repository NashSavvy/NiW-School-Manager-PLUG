# TEST Apps Script Update — Daily Learner Attendance

**Purpose:** Update the existing NiW TEST Apps Script Web App so the matching Vercel Preview can load a class learner register and accept staff attendance submissions.

**Scope:** TEST only. Do not update or deploy the Production Apps Script project.

## 1. Exact source files

Use the complete source files from the active branch:

| Apps Script file | Action | Source |
|---|---|---|
| `Code.gs` | Replace the complete file | [Code.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/Code.gs) |
| `SchoolWorkbookSchema.gs` | Replace the complete file | [SchoolWorkbookSchema.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/config/SchoolWorkbookSchema.gs) |
| `StaffAttendanceAccessService.gs` | Replace the complete file | [StaffAttendanceAccessService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/services/StaffAttendanceAccessService.gs) |
| `StaffDailyAttendanceService.gs` | Add a new Apps Script file | [StaffDailyAttendanceService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/services/StaffDailyAttendanceService.gs) |

Keep the existing `SchoolStaffInvitationService.gs` and all unrelated service files. Do not paste these files together into one file if the TEST project already has the corresponding separate files.

**Bundle warning:** The repository's older `NIW_APPS_SCRIPT_COPY_PASTE_BUNDLE.txt` was generated from a different branch and does not contain the current staff attendance services. Do not use that old bundle for this update.

## 2. Before updating TEST

1. Open the existing TEST Apps Script project, not Production.
2. Confirm the existing Web App deployment URL is the one configured for this Vercel Preview.
3. Back up the TEST project and TEST school workbook.
4. Confirm the Central Registry and TEST Workspaces Drive folder are accessible.
5. Do not change or regenerate Script Properties or shared secrets.

## 3. Apply the source update

1. Replace the complete contents of the three existing files listed above.
2. Add a new file named `StaffDailyAttendanceService.gs` and paste its complete contents.
3. Save the project and resolve any syntax errors before deployment.
4. Create a new version of the existing TEST Web App deployment and update that deployment to the new version. Keep its deployment URL and access settings unchanged.
5. Do not create or update a Production deployment.

The workbook schema advances additively to version **1.7.0**. It adds:
- `Attendance_Submissions`
- `Attendance_Submission_Items`

Existing `Attendance_Records` are not rewritten. Staff submissions are stored as **PENDING** in the new submission ledger and are not written into the official attendance ledger by this stage.

## 4. TEST acceptance

Use a staff account with an effective Class Manager assignment.

- Staff can open only a class listed in their server-verified effective assignments.
- The register shows active learners belonging to that class.
- Attendance statuses are Present, Late, Absent and Excused.
- A blank status remains unrecorded; it is never converted to Absent.
- Submission requires at least one explicitly marked learner.
- A submitted register is stored with PENDING status.
- Duplicate submissions for the same school, class, date and session are rejected, including concurrent requests.
- Reopening the register displays its existing submission status.
- Unreviewed submissions do not enter `Attendance_Records`.
- A staff member cannot submit attendance for another class or school by changing request parameters.
- Staff POST requests require the staff CSRF token.

## 5. Current workflow boundary

This stage implements the staff daily register and pending submission ledger. Administrator review/approval, school-day calendar validation and publication into the official attendance ledger remain separate follow-on work. Do not use pending submissions in official reports.

No Production deployment or PR merge is authorised by this guide.
