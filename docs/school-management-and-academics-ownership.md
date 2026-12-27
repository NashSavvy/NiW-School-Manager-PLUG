# School Management and Academic Management Ownership

**Status:** Approved restructuring baseline  
**Scope:** The post-approval school workspace for every tenant on NiW School Manager PLUG. This is not Planet Academy-specific.

## 1. Lifecycle boundary

NiW platform registration and provisioning remain separate from the school's operational workspace.

1. A school applies to NiW.
2. NiW reviews and approves the application.
3. NiW provisions the school's isolated workbook and Drive workspace.
4. NiW grants authorised school-administrator access.
5. The school administrator maintains operational information inside that workspace.

Application data is the onboarding source. The operational School Profile is populated from the approved application during provisioning; administrators should complete only information that registration did not collect.

## 2. Workspace ownership

The school workspace navigation places **School Management above Learners**.

### School Management owns

- **School Identity:** approved official school name, School Code, motto and logo.
- **School Contact and Address:** operational district, physical address, official email and contact numbers.
- **School Administration:** Head of School name, position and contact.
- **Academic Years:** school-wide academic-year records and their management interface.
- **School Classes:** the school's class structure and class lifecycle interface.

The official school name, School ID and School Code remain anchored to the approved registration/central registry identity. A legal-name change requires a NiW-controlled review so that the school workbook and central directory cannot silently diverge.

### Academic Management retains

- Current Academic Period.
- Academic Terms and operations within the selected period.
- Subject catalogue.
- Class Subject Offerings.
- General Class and Subjects Overview.
- Other academic operations tied to the selected current period.

**Current Academic Period is not moved.** Academic Years and School Classes are moved out of the Academics interface, but their existing workbook records, identifiers, relationships and backend services are not duplicated or recreated.

## 3. Data ownership and schema

The school's own workbook remains the operational source of truth. The central NiW registry remains the platform's provisioning and tenant directory; it is not the school's daily profile store.

The School Profile is stored in School_Profile. Workbook schema version **1.4.8** adds two fields:

- School_Motto
- Headteacher_Position

Both fields are additive. Existing columns and records are retained. The schema migration appends missing headers rather than rebuilding the workbook.

Existing registration mappings populate the profile, including school name, district, address, phone, email and Head of School name. Headteacher_Position is transferred from the original approved application. For existing workspaces where it was not previously copied, the profile service backfills it from the linked approved application using Registration_Application_ID. Motto and logo were not collected during registration and are completed in School Management.

### Editable profile fields

School administrators may update:

- Motto.
- Operational district.
- Physical address.
- Official email.
- School and alternate contact numbers.
- Head of School name, position and contact number.

School ID, School Code and approved official school name are not editable through the school profile endpoint. This prevents an unapproved rename from desynchronising the school workbook and central directory.

## 4. Logo storage and security

The existing Crest_Drive_File_ID and Crest_Updated_At fields are reused. No duplicate logo field or folder is created.

- The file is stored in the school's provisioned Crest folder.
- The backend resolves the folder through Workspace_Registry.Crest_Folder_ID.
- Folder ownership is checked against the authenticated school ID and the provisioning folder-purpose metadata.
- Only PNG, JPEG and WebP are accepted.
- Maximum upload size is 2 MB.
- File signatures are checked; the declared MIME type alone is not trusted.
- Logo retrieval verifies that the file belongs to the school's Crest folder.
- The Drive file is not made public.
- Replacing a logo updates the profile pointer; the previous file is retained.
- Upload and profile changes are audited. A failed audit causes the profile/file operation to roll back where possible.

The browser never chooses a workbook or Drive folder. The server resolves the school from the verified session and membership.

## 5. Staff Management and Archive

Staff Management owns permanent staff identity, employment profiles, status history, Class Management responsibilities and teaching allocations.

The Staff Archive is a derived view over existing Staff and Staff_Status_History records. It groups non-active records into:

- Suspended.
- On Leave.
- Former Staff.
- Inactive.

It does not create duplicate staff rows or delete records. The latest effective date, reason and responsible administrator are shown. The administrator identifier is resolved against the same school's School_Users records when possible.

Former staff cannot be directly reactivated through an ordinary status change. Rehire requires a dedicated workflow so that a new employment period does not overwrite the previous employment history.

## 6. Tenant isolation

Every school has its own profile, workbook, Drive workspace and operational records.

The backend obtains the school identity from the verified school membership/session and central workspace registry. It does not trust a browser-supplied workbook ID or use another school's records. Profile, logo and staff history reads are filtered to the authenticated school.

## 7. Troubleshooting decision tree

| Symptom | First checks | Safe resolution |
|---|---|---|
| School Management is missing | Compare the Preview's Git branch and commit with feature/school-management-workspace. | Open the Preview built from the latest branch commit; do not alter Production. |
| Login returns 401/403 | Firebase session, cookie, CSRF token, Vercel session verification and school membership. | Fix the failed authentication layer; do not bypass membership checks. |
| API returns 5xx | Vercel runtime logs, NIW_APPS_SCRIPT_URL, shared-secret configuration and Apps Script deployment version. | Confirm the deployed Apps Script version and diagnostics; never regenerate secrets as a first response. |
| Profile/schema mismatch | Workbook version and School_Profile header row. | Run the additive schema migration; do not recreate the workbook or duplicate rows. |
| Logo upload/retrieval fails | Registry Crest folder ID, folder ownership metadata, file parent, MIME signature and size. | Correct the registry/folder linkage or reject the invalid file; never make the Drive folder public as a workaround. |
| Academic records disappear after relocation | Confirm the authenticated school workbook and existing IDs. | Restore the correct view/API mapping; do not create replacement academic years or classes. |
| Staff status change fails | Staff status history, active teaching allocations and Class Management dependencies. | Resolve the underlying conflict and retain audit history; do not delete staff or assignment rows. |
| Preview shows an old interface | Match Preview metadata to the exact branch and commit. | Test the current commit's deployment, not an earlier deployment URL. |

## 9. Dependency and Preview baseline

- The vulnerable SheetJS xlsx dependency has been removed.
- Learner Excel import uses read-excel-file; template generation uses write-excel-file. CSV/TSV import remains available. Legacy binary .xls files must be resaved as .xlsx or CSV.
- The workbook template is tested for both worksheets, filter range and text preservation of telephone numbers.
- Firebase client SDK and Firebase Admin SDK are updated to patched versions compatible with the project's Node 24 runtime.
- A package-lock.json is committed and CI uses npm ci.
- CI enforces npm audit at moderate severity and above; the latest completed audit reports zero vulnerabilities.
- The feature branch has a branch-specific TEST-only NIW_APPS_SCRIPT_URL in Vercel Preview. Shared secrets were not regenerated, and Production environment variables were not changed.

## 8. Release gates and known pending work

The code branch has automated coverage for schema migration, profile validation, registration backfill, logo ownership checks, API authentication/CSRF, academic ownership boundaries and Staff Archive behaviour.

A successful GitHub Actions run and a Vercel READY state prove automated checks/build and deployment creation. They do **not** prove that the updated Apps Script version is deployed, that a school administrator can log in, or that the complete workflows work against the live TEST workbook.

Before calling this production-ready:

1. Update and deploy the matching Apps Script files to TEST.
2. Run resource and security diagnostics against that TEST deployment.
3. Verify school-admin login and profile reads/writes in the current Preview.
4. Verify logo upload/retrieval and cross-school access denial.
5. Verify academic-year and class management against existing records.
6. Verify Current Academic Period, terms, subjects, offerings and overview remain functional in Academics.
7. Verify Staff Archive actor attribution, status transitions and assignment/class-management rollback.
8. Run a cross-tenant regression test with at least two test schools.
9. **Completed:** npm audit at moderate severity returns zero advisories. CI uses npm ci against the committed package-lock.json.
10. Connect future Terminal Reports and Fees Update Reports to School_Profile as their single school-identity source.

Report-generation services were not found in the inspected branch/API surface. Therefore, school identity is now available through the authenticated School Profile service, but the actual insertion of logo, motto and Head of School details into generated documents remains pending until the report-generation workflow is implemented or located.

No Production deployment or PR merge is authorised by this document.
