# Academics and Staff Architecture Audit

Branch: `feature/staff-management-core`
Audited commit: `8340b28926abf9252e9535c01de030a4d3f1469d`
Scope: read-only dependency and data-integrity audit before implementation.

## Ownership decisions

- Academics is the source of truth for academic years, terms, classes, subject catalogue, class-subject offerings and all teaching assignments.
- Staff Management remains the source of truth for permanent staff identity, employment, qualifications, eligibility and staff lifecycle.
- Staff Management may display teaching assignments, but must not create or edit them.
- Existing `Teacher_Assignments` rows and IDs must be retained; no parallel assignment table is to be introduced.

## Dependency map

| Concern | Frontend | API | Apps Script / workbook | Consumers |
|---|---|---|---|---|
| Academic years and terms | `SchoolModuleWorkspace.tsx` / `AcademicSetupPanel` | `api/school-admin/[action].js` actions `academics`, `academic-years`, `academic-terms`, `academic-current` | `AcademicSetupService.gs`; `Academic_Years`, `Academic_Terms` | Learners, attendance, assessment, reports |
| Classes | `SchoolModuleWorkspace.tsx` | `classes`, currently destructive `class-status` DELETE | `AcademicSetupService.gs`; `Classes` | Learner placement/history, fees, attendance, assessments |
| Subject catalogue | `SchoolModuleWorkspace.tsx` | `subjects` POST | `AcademicSetupService.gs`; `Subjects` | Class-subject offerings, staff assignments, assessments |
| Class-subject offerings | `SchoolModuleWorkspace.tsx` | `class-subjects`, `class-subject-status` | `Class_Subjects` | Staff assignment validation and academic subject coverage |
| Teaching assignments | `StaffManagementPanel.tsx` currently owns create/edit UI | `staff-assignment`, `staff-assignments`, `staff-assignment-status` | `StaffManagementService.gs`; `Teacher_Assignments` | Attendance, assessments, timetable, report cards, teacher access |
| Staff identity and employment | `StaffManagementPanel.tsx` | `staff`, `staff-register`, `staff-profile`, `staff-status` | `StaffManagementService.gs`; `Staff`, `Teachers`, status history | Academics reads eligible teaching staff |
| Navigation | `SchoolWorkspaceNavigation.tsx` | none | none | Workspace-wide navigation |

## Confirmed implementation risks

1. Subject catalogue stores one `Education_Level`. Backend class-subject validation requires exact equality (except `GENERAL`). This prevents one Preschool subject record from being applicable to Creche, Nursery and Kindergarten.
2. Staff Management currently owns assignment creation and editing, although assignment validation already depends on Academics-owned class-subject offerings.
3. Staff Management contains hardcoded curriculum arrays and an additional curriculum filter. This duplicates the central catalogue and can suppress valid offerings.
4. Class deletion removes the class row. This risks orphaning learner history, class-subject offerings, teaching assignments, attendance and assessment references.
5. Deactivating a class-subject offering currently changes its status without first resolving active teacher assignments that depend on it.
6. Class teacher display must be derived from approved assignment rows, not a manually maintained class-teacher field.
7. Existing schema and tests are additive-oriented; any new workbook fields require coordinated updates to schema version, template headers, JSON contract, migration tests and Apps Script validation.
8. Current backend staff assignment service already performs eligibility, academic-period, offering, conflict and audit checks. Academics should call this same service through the existing authenticated school-admin proxy, not duplicate its validation.

## Existing data and migration constraints

- Preserve `Staff_ID`, `Teacher_ID`, `Class_ID`, `Subject_ID`, `Class_Subject_ID` and `Assignment_ID`.
- Preserve existing rows in `Teacher_Assignments` and `Class_Subjects`.
- Prefer additive columns and status changes over destructive row replacement.
- Do not infer or fabricate old assignment relationships from names.
- Any legacy single-level subject values remain valid and are interpreted as one applicable level.
- Any lifecycle transition that affects active assignments must either block with a clear conflict report or be an explicit, audited operation.

## Planned implementation sequence

1. Audit completed by this document.
2. Academics foundation: make subject applicability support shared levels; improve safe class and offering lifecycle; retain existing records.
3. Move assignment workflows to Academics using the existing assignment service and IDs.
4. Remove assignment creation/editing and hardcoded curriculum from Staff Management; retain read-only assignment visibility.
5. Put Academics before Staff in the existing navigation.
6. Run backend, frontend, security and regression checks; verify CI terminal result.
7. Final integration and data-integrity review.

## Visual implementation constraint

Use the existing NiW workspace CSS, font family, colour variables, button/form/table patterns and spacing conventions. Do not introduce a separate design system or redesign unrelated pages.

## Verification note

This audit is based on source inspection of the feature branch. It does not certify runtime behaviour or workbook contents. Automated tests and TEST-environment verification remain required after each implementation slice.
