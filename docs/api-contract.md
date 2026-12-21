# API Contract — Planned Actions

The Apps Script foundation currently supports only `health`. The following actions are planned contracts, not implemented endpoints.

## Public application
- `submitSchoolApplication`
- `getOwnApplicationStatus`
- `submitApplicantClarification`

## NiW central administration
- `listSchoolApplications`
- `getSchoolApplication`
- `requestApplicationClarification`
- `approveSchoolApplication`
- `rejectSchoolApplication`
- `listSchools`
- `getSchoolProfile`
- `updateSchoolAccountStatus`
- `getProvisioningJobs`
- `retryProvisioningJob`
- `listPlatformActivity`

Every central action requires a verified NiW identity and role. Operations administrators additionally require assignment/permission checks.

## School portal
- `getSchoolInitialData`
- `getSchoolDashboard`
- `getSchoolProfile`
- `updateSchoolProfile`
- `createLearner`
- `importLearnersCsv`
- `createTeacher`
- `manageClasses`
- `manageSubjects`
- `manageTeacherAssignments`
- `submitScores`
- `recordAttendance`
- `manageFees`
- `getTerminalReportData`

Every school action requires authenticated tenant context, school account status validation and action-specific permission checks. The server resolves the workbook from the central registry. A client-provided workbook ID is never accepted as a routing instruction.

## Request envelope (planned)

```json
{
  "action": "health",
  "requestId": "opaque-client-correlation-id",
  "params": {}
}
```

## Response envelope (planned)

```json
{
  "ok": true,
  "requestId": "opaque-client-correlation-id",
  "data": {}
}
```

Do not return internal exception traces, spreadsheet IDs or other tenant records to unauthorised clients.