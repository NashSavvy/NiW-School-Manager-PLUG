/**
 * Central school application review service.
 * Actor identity/role is inserted by the authenticated Vercel proxy and bound
 * into the HMAC signature. Never trust actor fields received directly by Vercel.
 */
function assertCentralActor_(params, roles) {
  const actor = params && params.actor ? params.actor : {};
  const validRole = roles.indexOf(String(actor.role || '')) !== -1;
  const validIdentity = typeof actor.uid === 'string' && actor.uid.length > 3 &&
    typeof actor.email === 'string' && actor.email.indexOf('@') > 0;
  if (!validRole || !validIdentity) {
    throw apiError_('FORBIDDEN', 'You do not have permission to access this central operation.');
  }
  return actor;
}

function assertApplicationScope_(params, applicationId) {
  const actor = params.actor;
  if (actor.role === 'NIW_SUPER_ADMIN') return;
  if (actor.role !== 'NIW_OPERATIONS_ADMIN') {
    throw apiError_('FORBIDDEN', 'You do not have permission to access this application.');
  }
  const assigned = Array.isArray(params.allowedApplicationIds) ? params.allowedApplicationIds : [];
  if (assigned.indexOf(applicationId) === -1) {
    throw apiError_('NOT_FOUND', 'Application not found.');
  }
}

function listSchoolApplications_(params) {
  assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const filters = params.filters || {};
  const status = String(filters.status || 'ALL').toUpperCase();
  const allowedStatuses = ['ALL', 'SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED'];
  if (allowedStatuses.indexOf(status) === -1) {
    throw apiError_('INVALID_REQUEST', 'Select a valid application status.');
  }

  const page = Math.max(1, Math.min(1000, Number(filters.page || 1)));
  const pageSize = Math.max(5, Math.min(50, Number(filters.pageSize || 20)));
  const search = cleanText_(filters.search, 100);
  const allowedIds = params.actor.role === 'NIW_OPERATIONS_ADMIN'
    ? (Array.isArray(params.allowedApplicationIds) ? params.allowedApplicationIds : [])
    : null;

  return getSchoolApplicationRepository_().list({
    status: status,
    search: search,
    page: page,
    pageSize: pageSize,
  }, allowedIds);
}

function getSchoolApplication_(params) {
  assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  assertApplicationScope_(params, applicationId);

  const application = getSchoolApplicationRepository_().findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  return application;
}

function startSchoolApplicationReview_(params) {
  const actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  assertApplicationScope_(params, applicationId);

  const repository = getSchoolApplicationRepository_();
  const application = repository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  if (['APPROVED', 'REJECTED'].indexOf(application.status) !== -1) {
    throw apiError_('INVALID_STATE', 'A completed application cannot be reopened from this screen.');
  }

  const now = new Date().toISOString();
  const ok = repository.updateById(applicationId, {
    Status: 'UNDER_REVIEW',
    Updated_At: now,
    Reviewed_By: actor.email,
    Reviewed_At: now,
    Last_Review_Action: 'STARTED_REVIEW',
  });
  if (!ok) throw apiError_('NOT_FOUND', 'Application not found.');
  recordPlatformReviewActivity_(params, 'APPLICATION_REVIEW_STARTED', application);
  return { applicationId: applicationId, status: 'UNDER_REVIEW', updatedAt: now };
}

function requestApplicationClarification_(params) {
  const actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  const message = cleanText_(params.message, 1500);
  if (!applicationId || message.length < 5) {
    throw apiError_('INVALID_REQUEST', 'Enter a clear clarification question.');
  }
  assertApplicationScope_(params, applicationId);

  const repository = getSchoolApplicationRepository_();
  const application = repository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  if (['APPROVED', 'REJECTED'].indexOf(application.status) !== -1) {
    throw apiError_('INVALID_STATE', 'Clarification cannot be requested for a completed application.');
  }

  const history = Array.isArray(application.clarificationHistory) ? application.clarificationHistory : [];
  const now = new Date().toISOString();
  history.push({
    type: 'NIW_CLARIFICATION_REQUEST',
    message: message,
    actorId: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: now,
  });

  const ok = repository.updateById(applicationId, {
    Status: 'CLARIFICATION_REQUESTED',
    Updated_At: now,
    Reviewed_By: actor.email,
    Reviewed_At: now,
    Clarification_History_JSON: JSON.stringify(history),
    Last_Review_Action: 'CLARIFICATION_REQUESTED',
  });
  if (!ok) throw apiError_('NOT_FOUND', 'Application not found.');
  recordPlatformReviewActivity_(params, 'APPLICATION_CLARIFICATION_REQUESTED', application, { message: message });
  return { applicationId: applicationId, status: 'CLARIFICATION_REQUESTED', updatedAt: now };
}

function decideSchoolApplication_(params, targetStatus) {
  const actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  const reason = cleanText_(params.reason, 1500);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  if (targetStatus === 'REJECTED' && reason.length < 5) {
    throw apiError_('INVALID_REQUEST', 'A clear reason is required when rejecting an application.');
  }

  const repository = getSchoolApplicationRepository_();
  const application = repository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  if (['APPROVED', 'REJECTED'].indexOf(application.status) !== -1) {
    throw apiError_('INVALID_STATE', 'This application already has a final decision.');
  }

  const now = new Date().toISOString();
  const updates = {
    Status: targetStatus,
    Updated_At: now,
    Reviewed_By: actor.email,
    Reviewed_At: now,
    Decision_Reason: reason,
    Last_Review_Action: targetStatus,
  };
  if (targetStatus === 'APPROVED') {
    // Provisioning is implemented in the next phase. This marker makes the
    // approved record visible to the future idempotent provisioning queue.
    updates.Provisioning_Status = 'PENDING';
  }

  const ok = repository.updateById(applicationId, updates);
  if (!ok) throw apiError_('NOT_FOUND', 'Application not found.');
  recordPlatformReviewActivity_(params, targetStatus === 'APPROVED' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED', application, {
    reason: reason,
  });
  return {
    applicationId: applicationId,
    status: targetStatus,
    provisioningStatus: targetStatus === 'APPROVED' ? 'PENDING' : '',
    updatedAt: now,
  };
}

function recordPlatformReviewActivity_(params, action, application, details) {
  try {
    const spreadsheetId = PropertiesService.getScriptProperties().getProperty('NIW_CENTRAL_SPREADSHEET_ID');
    if (!spreadsheetId) return;
    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    let sheet = spreadsheet.getSheetByName('Platform_Activity_Logs');
    if (!sheet) {
      sheet = spreadsheet.insertSheet('Platform_Activity_Logs');
      sheet.getRange(1, 1, 1, 8).setValues([[
        'Activity_ID', 'Actor_ID', 'Actor_Email', 'Actor_Role',
        'Action', 'Target_Application_ID', 'Timestamp', 'Details_JSON',
      ]]);
      sheet.setFrozenRows(1);
    }
    const actor = params.actor || {};
    const row = [
      Utilities.getUuid(),
      cleanText_(actor.uid, 100),
      cleanText_(actor.email, 180),
      cleanText_(actor.role, 40),
      cleanText_(action, 80),
      cleanText_(application.applicationId, 100),
      new Date().toISOString(),
      JSON.stringify(details || {}),
    ];
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row.map(safeSheetValue_)]);
  } catch (error) {
    // A review decision must not be rolled back solely because audit append
    // failed; operational monitoring must flag this condition in production.
    console.error('Platform activity append failed: ' + error);
  }
}
