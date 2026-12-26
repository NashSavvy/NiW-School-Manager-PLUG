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


## Implementation record (feature branch)

- Subject applicability is stored in the additive `Subjects.Applicable_Education_Levels` column. The legacy `Education_Level` field remains a single level for compatibility. The workbook schema and contract are versioned at `1.4.2`; the new column is appended after the existing subject headers so the current header migration can add it without reordering legacy columns.
- Academics now supports selecting multiple applicable levels for one subject, and class offering filters use the explicit applicability field with a legacy fallback. Existing subjects can be edited without changing their permanent Subject_ID; edits that would invalidate active class offerings or active/suspended teaching assignments are blocked.
- Class-subject activation is class-centred and supports bulk activation. Previously deactivated offerings are reactivated using their original `Class_Subject_ID`; they are not recreated as duplicate rows. Each offering is individually validated and audited. Partial batch completion is surfaced to the administrator for safe retry.
- Subject catalogue records can be archived/reactivated through audited status transitions. Subject deactivation is blocked until active offerings and active/suspended assignments are resolved. Subject reactivation checks for duplicate code/name overlap.
- Class and offering lifecycle changes are status transitions with audit records. Class archiving is blocked while active offerings, active/suspended teaching assignments, or current learner placements depend on the class. Offering deactivation is blocked while active/suspended assignments depend on it. Reactivation revalidates the class, subject, year, applicability and duplicate constraints.
- Teaching allocation creation and ending are exposed through Academics routes and UI, reusing the existing assignment service and IDs. Staff Management displays the linked assignments read-only. Legacy teacher IDs are resolved back to permanent staff profiles for display.
- Staff Management no longer exposes allocation write endpoints or permanent staff deletion through the workspace API. Staff lifecycle is managed through status transitions, preserving staff, teacher, assignment and history records.
- Academics appears before Staff in the existing workspace navigation. New controls use the existing workspace CSS, Source Sans 3 inheritance, original dark/green/off-white palette, and compact label sizing.

## Scope not yet implemented in this slice

Learner progression/promotion workflows and assessment/grading configuration are not added by the current Academics–Staff ownership refactor. They remain separate Academics capabilities to design against their existing data consumers before implementation; this slice does not add placeholder controls or competing records.

## Remaining verification

- **PASS** — Latest feature-branch CI at commit `fe3e720f998f7e7a89ce7f584a8a106ffd020ea5`: API/security tests, frontend type-check and frontend production build.
- Review the final branch diff for accidental unrelated changes; no unrelated frontend redesign was introduced and the original workspace CSS typography/palette were retained.
- Verify the schema 1.4.2 additive migration against a copy of a TEST workbook after the user copies the four updated Apps Script files. Unit tests confirm the new subject column is appended without reordering legacy headers.
- Perform authenticated Preview UI and Apps Script TEST integration checks for subject applicability, bulk offering activation/reactivation, assignment create/end, read-only Staff allocation display, class/subject/class-offering lifecycle protections and navigation. No authenticated browser test or Apps Script TEST deployment has been performed by this implementation.
- The available Vercel Preview is READY at commit `2413a3a30c98f216d592a238667f1ed158143c5d`, which contains the completed frontend and functional API routes. Later commits contain backend/API safety cleanup only. A fresh Vercel deployment was blocked by the team's 100-deployments-per-day API quota; no billing or project settings were changed.
- No Production deployment or PR merge is authorized by this implementation record.

## Academics page refinement — December 2026

- The visible Academics workspace is being consolidated into four named sections: Academic Calendar, School Classes, Class Subject Offerings, and General Class and Subjects Overview. The standalone Subject Catalogue UI is removed; the underlying subject catalogue records and backend services remain available as the curriculum source.
- Class Subject Offerings now uses Academic Year, Academic Term and active Class selectors. The term selector supports **All Terms** as the year-wide scope. The subject checklist uses four columns on desktop and wraps additional subjects onto subsequent rows.
- `Class_Subjects.Term_ID` is an additive optional field in workbook schema **1.4.3**. Existing year-only rows are preserved with a blank `Term_ID`, interpreted as **All Terms**. The schema upgrader appends the new column after existing fields and does not reorder or rewrite existing offering records.
- Backend creation, reactivation and deactivation validate overlapping term scopes. A year-wide offering overlaps every term-specific offering for the same class and subject; separate term-specific offerings may coexist for different terms. Teaching allocation validation and its subject checklist respect the same scope.
- Existing class-subject IDs, audit history, subject applicability checks and dependency protections remain in place. No Production deployment or PR merge is included.
- CI and authenticated Preview/Apps Script TEST verification remain required before this implementation slice is marked fully verified.
