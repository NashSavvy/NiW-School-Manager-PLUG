# TEST Apps Script Update and Verification

**Purpose:** Deploy the School Management backend changes to the existing NiW TEST Apps Script Web App so the matching Vercel Preview can exercise them.

**Scope:** TEST only. Do not update or deploy the Production Apps Script project.

## 1. Files to replace or add

Copy the **complete file contents** from the feature branch. Do not copy selected functions or merge fragments manually.

| Apps Script file | Action | GitHub source |
|---|---|---|
| backend/apps-script/Code.gs | Replace entire file | [Code.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/feature/school-management-workspace/backend/apps-script/Code.gs) |
| backend/apps-script/config/SchoolWorkbookSchema.gs | Replace entire file | [SchoolWorkbookSchema.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/feature/school-management-workspace/backend/apps-script/config/SchoolWorkbookSchema.gs) |
| backend/apps-script/services/SchoolManagementService.gs | Add as a new Apps Script file | [SchoolManagementService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/feature/school-management-workspace/backend/apps-script/services/SchoolManagementService.gs) |
| backend/apps-script/services/SchoolWorkspaceProvisioningService.gs | Replace entire file | [SchoolWorkspaceProvisioningService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/feature/school-management-workspace/backend/apps-script/services/SchoolWorkspaceProvisioningService.gs) |
| backend/apps-script/services/StaffManagementService.gs | Replace entire file | [StaffManagementService.gs](https://github.com/NashSavvy/NiW-School-Manager-PLUG/blob/feature/school-management-workspace/backend/apps-script/services/StaffManagementService.gs) |

Do not replace unrelated Apps Script files. In particular, AcademicSetupService and its existing academic data services are retained.

## 2. Before updating TEST

1. Open the existing **TEST** Apps Script project, not Production.
2. Confirm the current Web App deployment URL matches the URL already configured for the feature branch's Vercel Preview.
3. Make a backup copy of the TEST school workbook and note the current TEST deployment version.
4. Confirm the central registry and TEST Workspaces Drive folder are still accessible.
5. Do not regenerate, replace or disclose any shared secret.

## 3. Apply the update

1. Replace the complete contents of the four existing files listed above.
2. Create a new Apps Script file named SchoolManagementService and paste its complete contents.
3. Save the project.
4. If Apps Script requests authorisation for the existing Sheets/Drive operations, review and authorise the TEST project.
5. Create a new version of the existing TEST Web App deployment and update that deployment to the new version. Keep the existing deployment URL and access settings. Do not create or update a Production deployment.

The School Management service performs an additive workbook-schema update to version 1.4.8. It adds School_Motto and Headteacher_Position where absent; it does not rebuild the workbook or duplicate Academic Year, Class or Staff records.

## 4. Run diagnostics

From the Apps Script editor, run:

1. runNiWResourceDiagnostics
2. runNiWSecurityDiagnostics

Expected result: PASS. The security diagnostics should confirm both existing shared secrets are present, valid and different. Do not regenerate either secret to resolve a failed check.

Share the execution logs if either diagnostic does not pass. Redact any secret values; the diagnostic should report presence/validity without exposing them.

## 5. TEST acceptance checklist

After the Apps Script deployment and diagnostics pass, open the latest Preview for feature/school-management-workspace and verify:

### School Management
- Registration-derived identity, contact, address, district and Head of School details are pre-populated.
- Headteacher position is transferred/backfilled from the approved application.
- Motto and logo are available for the administrator to complete.
- Permitted profile edits save and are audited.
- School ID, School Code and approved school name remain protected from direct school-admin editing.
- A valid PNG/JPEG/WebP logo up to 2 MB uploads and retrieves from that school's Crest folder.
- Invalid file types, oversized files and files outside the school's Crest folder are rejected.

### Academic ownership boundary
- Existing Academic Years and Classes appear in School Management.
- Existing records and IDs are reused; no duplicate years or classes are created.
- Current Academic Period, Academic Terms, Subjects, Class Subject Offerings and General Class and Subjects Overview remain in Academic Management and continue to work.

### Staff Archive
- Suspended, On Leave, Former Staff and Inactive records appear in the correct archive containers.
- Staff IDs and status history are retained.
- The responsible administrator is resolved from that school's School_Users records where possible.
- Former staff cannot be directly reactivated through an ordinary status change; rehire requires a dedicated history-preserving workflow.

### Tenant isolation
- Test with two separate TEST schools.
- Confirm one school cannot read or update the other school's profile, logo, academic records or staff history.

## 6. Important deployment boundary

The Vercel Preview has a branch-specific TEST Apps Script URL configured. Updating the existing TEST Web App deployment to its new version preserves that URL, allowing the Preview to use the updated service.

The Preview build and automated CI checks do not, by themselves, prove that Apps Script has been updated or that the live TEST workbook workflows pass. Do not treat this milestone as Production-ready until the checklist above is completed.

No Production deployment or PR merge is authorised by this guide.
