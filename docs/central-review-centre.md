# NiW Central School Application Review Centre

## Access boundary

- The queue and detail API require a Firebase-authenticated NiW central role.
- No school user or applicant can list applications.
- NIW_SUPER_ADMIN can view every application and approve/reject.
- NIW_OPERATIONS_ADMIN can view only application IDs assigned in its Firebase custom claim and can request clarification; it cannot make final decisions.
- Vercel adds verified actor details and signs each Apps Script request. Apps Script rejects unsigned, stale, replayed or action-mismatched requests.

## Implemented Apps Script actions

- `listSchoolApplications` — status, search, page and page size; returns application summary items and visible-scope status counts.
- `getSchoolApplication` — full application profile for an authorised application.
- `startSchoolApplicationReview` — transitions SUBMITTED to UNDER_REVIEW.
- `requestApplicationClarification` — records a clarification message in `Clarification_History_JSON` and changes status to CLARIFICATION_REQUESTED.
- `approveSchoolApplication` — final status APPROVED, sets `Provisioning_Status=PENDING`.
- `rejectSchoolApplication` — final status REJECTED and stores a reason.

The application repository expands the existing `School_Applications` header with review fields, preserving existing application data. Platform review actions are appended to `Platform_Activity_Logs`.

## User interface

- `/control-centre/login` — central administrator sign-in only.
- `/control-centre` — protected overview.
- `/control-centre/applications` — private queue, search and status filters.
- `/control-centre/applications/:applicationId` — detailed application review and authorised actions.

No school directory, public application listing or central self-sign-up is exposed.

## Current integration limits

- Firebase config and Admin service account must be configured in Vercel.
- The Apps Script source files must be installed and redeployed as a Web App.
- Vercel and Apps Script must use the same HMAC secret.
- The central registry spreadsheet must be configured in Apps Script Script Properties.
- Clarification messages are recorded centrally; outbound email and applicant response UI are not included yet.
- Approval sets provisioning to PENDING; automatic Drive/workbook creation and administrator invitation are the next stage.
- Operations administrator assignments are currently held in Firebase custom claims (up to 40 IDs); a dedicated central assignment store can replace this later.
