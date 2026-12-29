# Staff Portal, School Login Routing and Director Oversight

**Status:** Approved product requirement / planned workflow. This note records the agreed direction; it does not claim that the workflows are implemented.

## 1. School login role-selection step

When a visitor clicks **School Login**, the portal should first present a role-identification screen with these mutually exclusive choices:

- Director
- Administrator
- Staff

The user selects one role and clicks **Continue to Sign in**. The application then routes the user to the appropriate sign-in experience and, after successful authentication, to the corresponding role workspace.

### Security requirement

This selection is a navigation hint, not proof of identity or permission. The server must authenticate the account and independently verify its school membership, assigned role, account status and permissions. A user must not gain Director, Administrator or Staff access merely by selecting a checkbox. Prefer radio-button/single-select behaviour even if the visual design uses checkboxes, so only one identity category can be selected at a time.

School identity and workspace resolution must remain server-side. All school roles must remain tenant-isolated.

## 2. Director workspace — overall school oversight

The Director is the overall school leader and receives a management/oversight workspace across the school's activities.

The Director workspace is intended primarily for monitoring, review, decision support and reporting, with a deliberately limited set of management controls. It is not a duplicate Administrator workspace and should not become an unrestricted operational interface.

Expected capabilities include:

- A school-wide overview of academic, attendance, staff and operational activity.
- Monitoring dashboards and exception/outstanding-work indicators.
- Review of school performance, learner progress, attendance patterns and staff activity.
- Export of relevant operational, academic and management reports for decision making.
- Access to audit/activity summaries appropriate to the Director's authority.
- A small, explicitly defined set of management decisions/controls, each protected by role permissions and audit logging.

The exact Director control catalogue and report/export permissions must be specified before implementation. Sensitive learner and staff information must be limited to what the Director's approved role requires. Exports must respect school scope, report permissions and audit requirements.

## 3. Staff portal — operational work belongs at the staff interface

Operational work assigned to teaching and non-teaching staff must be presented in the authenticated Staff interface, not placed indiscriminately in the School Administrator workspace.

The staff portal should surface only the functions and records permitted by the authenticated staff member's role, active assignments, school, academic year/term and effective dates.

### Teaching and class-management work

The staff interface is expected to accommodate, as applicable:

- Daily learner attendance marking by the authorised Class Manager for the assigned class and effective period.
- Student Basic Assessment / learner assessment entry for explicitly assigned class-subject combinations.
- Assessment review or completion tasks allowed by the staff member's permissions.
- Learner report-card academic entries and related teacher inputs for explicitly assigned classes/subjects.
- Other assigned teaching, class-record and academic duties agreed in the Academics and Staff workflows.

A Class Manager's daily learner register is distinct from subject-teaching allocation. A staff member may hold both responsibilities, but each permission must be explicit and independently scoped.

### Assignment and access rules

- Every staff member has a permanent Staff ID; Staff ID alone is not a login credential.
- Teaching permissions derive from authenticated school-user identity and active, explicit teaching assignments.
- Class Manager responsibility derives from the existing authoritative `Class_Management_Assignments` ledger; do not create a duplicate Class Manager source of truth.
- Subject assessment and report-card entry are restricted to the assigned class-subject combinations and relevant academic period.
- Class Manager attendance access is restricted to the assigned class, school and effective dates.
- Future-dated assignments may be visible to management but must not grant access before their effective start date.
- Suspended, ended, withdrawn or expired assignments must stop granting access.
- Reassignment must preserve the previous assignment and its audit history; it must not overwrite historical responsibility.
- All authorization must be enforced by backend services, not merely by hiding frontend controls.
- Staff must not gain finance, school-wide administration or unrelated class access through a teaching assignment.

## 4. School Administrator workspace — setup and supervision

The School Administrator remains responsible for configuring and supervising school operations, including user and staff administration, academic structures, assignments, policy/settings, review queues and authorised management decisions.

For attendance specifically, the Administrator controls Class Manager delegation, monitors register completion, reviews exceptions and takes permitted decisions. The Class Manager performs the daily learner register marking from the Staff interface.

The Administrator and Director interfaces must remain distinct from the Staff operational workspace.

## 5. Attendance and terminal-report integrity

- Learner attendance marking takes place in the Staff interface by the currently authorised Class Manager.
- Present, Absent, Late and Excused remain distinct statuses; Present and Late count as attended.
- Missing learner entries remain unrecorded, not automatically absent. Missing/unsubmitted registers remain outstanding.
- Only records that have passed the configured review/approval process may feed official terminal report summaries.
- Attendance summaries use permanent Learner IDs and the authoritative school instructional-day register.
- Corrections and management overrides must preserve the original value, revised value, reason, actor and timestamp.
- Staff attendance remains a separate workflow and ledger from learner attendance and Class Manager delegation.

## 6. Implementation sequence and boundaries

This note is a product requirement for the relevant future stages. Implement in controlled increments:

1. Complete the current Attendance Management interface review and Class Manager delegation authority layer.
2. Verify the existing Staff ID, Class Manager assignment, teaching-assignment, authentication and authorization services before connecting staff-facing actions.
3. Implement the Staff portal workspaces for attendance, Student Basic Assessment and report-card entries, each with backend scope enforcement and audit history.
4. Implement the School Login role-selection/routing screen, then verify role claims and tenant isolation end to end.
5. Define and implement the Director dashboard, limited controls, report catalogue and export permissions.
6. Test cross-role access, cross-school isolation, future/effective dates, suspension/revocation, reassignment history, unauthorized exports and audit completeness.

Do not duplicate assignment ledgers, weaken school isolation, expose workbook/Drive identifiers to the browser, or enable UI actions before the corresponding backend services are implemented and verified. Keep work in TEST/Preview until explicitly approved otherwise.
