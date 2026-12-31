# TEST Apps Script Update — Academic Configuration Editing

**Purpose:** Add secure Edit-and-Replace operations for existing academic years and terms in the NiW TEST school workspace.

**Scope:** TEST only. Do not update or deploy the Production Apps Script project.

## 1. Replace these complete source files

In the existing TEST Apps Script project, replace the complete contents of:

| Apps Script file | Repository source |
|---|---|
| `Code.gs` | [Complete Code.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/Code.gs) |
| `AcademicSetupService.gs` | [Complete AcademicSetupService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/services/AcademicSetupService.gs) |

Keep all other existing Apps Script source files and `appsscript.json` unchanged. No new workbook tabs or schema migration are required.

**Alternative:** The [consolidated Apps Script bundle](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/fix/staff-registration-class-workflow/backend/apps-script/bundles/NIW_APPS_SCRIPT_DEDICATED_BUNDLE.gs) contains the complete current 18-file source set. Use it only if intentionally replacing the entire TEST Apps Script code with one consolidated `.gs` file. Do not paste it alongside existing copies of those functions.

## 2. Before updating TEST

1. Confirm you are in the existing TEST Apps Script project, not Production.
2. Back up the TEST Apps Script project and TEST school workbook.
3. Confirm the existing TEST Web App deployment and its Vercel Preview configuration.
4. Do not change Script Properties, shared secrets, spreadsheet IDs, deployment URLs or access settings.

## 3. Apply and deploy

1. Replace the complete contents of the two files listed above.
2. Save the project and resolve any syntax errors.
3. Create a new version of the existing TEST Web App deployment and update that deployment to the new version, keeping its URL and access settings unchanged.
4. Do not create or update a Production deployment.

## 4. Behaviour and safeguards

- Academic-year and term records retain their permanent IDs.
- Current status and current-period flags are preserved.
- Year date changes are blocked if they exclude existing terms or dated academic records.
- Term date changes are blocked if they exclude dated attendance, school-calendar or assessment records.
- Historical attendance, assessment, learner, staff, fee and report transactions are not rewritten to fit replacement dates.
- Dependent services resolve corrected values through the same academic-year and term IDs when they next load.
- Successful replacements record previous values, replacement values and the administrator-supplied reason in the audit log.
- If an audit write fails, the edited row is restored to its previous values.

## 5. TEST acceptance

After the frontend and Preview changes are ready:

- Edit an academic year name and dates, then confirm the same record ID remains.
- Edit a term name/order/dates, then confirm its parent year and permanent term ID remain.
- Confirm conflicting dates are blocked with a clear reason and no records are changed.
- Confirm the current academic period remains selected.
- Reload School Management, Academics, Staff and attendance views to verify corrected configuration.
- Confirm no historical attendance, assessment, fee or report data has been rewritten.

No Production deployment, Production data mutation or PR merge is authorised by this guide.
