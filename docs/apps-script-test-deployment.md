# TEST Apps Script Update — Academic Setup and Attendance Review

**Purpose:** Keep the existing NiW TEST Apps Script project aligned with the current repository implementation, including academic-year/term editing and the staff-to-administrator attendance review workflow.

**Scope:** TEST only. Do not update or deploy the Production Apps Script project.

## 1. Inspect the existing TEST project first

The repository's consolidated bundle is often already current. Do not replace source files or create a new deployment automatically.

1. Open the existing TEST Apps Script project.
2. Compare its source with the current repository bundle:
   [NIW_APPS_SCRIPT_DEDICATED_BUNDLE.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/bundles/NIW_APPS_SCRIPT_DEDICATED_BUNDLE.gs)
3. Confirm that the dispatcher includes:
   - `getSchoolAttendanceReviewWorkspace`
   - `reviewSchoolStaffAttendanceSubmission`
   - `getSchoolStaffAttendanceRegister`
   - `submitSchoolStaffAttendance`
   - `updateSchoolAcademicYear`
   - `updateSchoolAcademicTerm`
4. If the existing TEST project already contains the matching current source, make no Apps Script changes.

## 2. Apply only if TEST source is stale

Use the update method that matches the existing TEST project structure:

- **Single consolidated source file:** Replace that one file completely with the consolidated bundle above. Do not paste the bundle alongside old files containing duplicate global functions.
- **Separate source files:** Replace the complete contents of these files, where they are stale:
  - [Code.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/Code.gs)
  - [AcademicSetupService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/services/AcademicSetupService.gs)
  - [StaffDailyAttendanceService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/services/StaffDailyAttendanceService.gs)

Keep all other current source files and `appsscript.json` unchanged. Do not add the consolidated bundle as an extra file to a project that already contains the same functions in separate files.

## 3. TEST deployment safeguards

1. Confirm the project is the existing TEST Apps Script project, not Production.
2. Preserve the existing TEST Web App URL and access settings.
3. Do not change Script Properties, shared secrets, spreadsheet IDs, deployment URLs or access settings.
4. Create a new version of the existing TEST Web App deployment only if its installed source needed updating.
5. Run `runNiWResourceDiagnostics` and `runNiWSecurityDiagnostics`.
6. Verify the existing TEST deployment before considering any Production work.

No Production deployment, Production data mutation or PR merge is authorised by this guide.

## 4. Attendance review workflow

- Class Managers submit marked learner entries into `Attendance_Submissions` and `Attendance_Submission_Items` with status `PENDING`.
- Pending entries are not official attendance records.
- A school administrator can inspect the submitted class, date, staff member, learner marks, status totals and unrecorded learner count.
- Approval revalidates the submission, checks for existing official attendance for the same class/date/session, then writes the marked entries to `Attendance_Records`.
- A return requires a correction reason. The original submission and its marks remain available with the review decision.
- A returned register can be corrected and resubmitted by the Class Manager. The latest pending submission takes precedence in the staff register.
- Approval and return decisions are recorded in the school audit log.
- Unmarked learners remain unrecorded; they are never automatically converted to absent.
- Only approved entries in `Attendance_Records` are eligible for official attendance summaries.

## 5. TEST acceptance

Use the existing TEST school and staff accounts.

1. Submit a marked register from a Class Manager staff account.
2. Confirm it appears in the administrator's **Learner attendance review** queue as **Pending school review**.
3. Open the submission and verify learner IDs, names, marks, reasons, submitted-by details and unrecorded count.
4. Approve a test submission. Confirm the corresponding entries are written once to `Attendance_Records`, and the submission becomes `APPROVED`.
5. Attempt a second approval. Confirm the system blocks it without creating duplicate official records.
6. Return a separate pending submission with a reason. Sign in as its Class Manager and confirm the correction reason is visible.
7. Correct the marks and resubmit. Confirm the new submission appears in the administrator queue while the returned submission remains in history.
8. Confirm audit entries exist for approval and return.
9. Confirm present, late, absent and excused statuses remain distinct, and unmarked learners remain unrecorded.
10. Confirm only approved official records are used by attendance summaries.

## 6. Academic Setup safeguards

- Academic-year and term records retain their permanent IDs.
- Current status and current-period flags are preserved.
- Year date changes are blocked if they exclude existing terms or dated academic records.
- Term date changes are blocked if they exclude dated attendance, school-calendar or assessment records.
- Historical attendance, assessment, learner, staff, fee and report transactions are not rewritten to fit replacement dates.
- Successful replacements retain before/after values and the administrator-supplied reason in the audit log.
