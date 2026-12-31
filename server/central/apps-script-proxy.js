const { createHmac } = require('node:crypto');

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

async function callCentralAppsScript(action, params, actor) {
  const scriptUrl = process.env.NIW_APPS_SCRIPT_URL;
  const secret = process.env.NIW_CENTRAL_API_SHARED_SECRET || process.env.NIW_PUBLIC_API_SHARED_SECRET;
  if (!scriptUrl || !secret) {
    const error = new Error('The central application service is not configured yet.');
    error.statusCode = 503;
    throw error;
  }

  const signedParams = {
    ...params,
    actor: { uid: actor.uid, email: actor.email, role: actor.role },
    proxyAction: action,
  };
  if (actor.role === 'NIW_OPERATIONS_ADMIN') {
    signedParams.allowedApplicationIds = actor.applicationIds;
  }

  const timestamp = String(Date.now());
  const signature = createHmac('sha256', secret)
    .update(`${timestamp}.${canonicalJson(signedParams)}`)
    .digest('hex');

  let response;
  try {
    response = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify({
        action,
        params: signedParams,
        proxyTimestamp: timestamp,
        proxySignature: signature,
      }),
      signal: AbortSignal.timeout(45000),
    });
  } catch {
    const error = new Error('NiW could not connect to the central registry service.');
    error.statusCode = 502;
    throw error;
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.ok !== true) {
    const error = new Error(payload?.error || 'The central registry could not complete the request.');
    const errorCode = String(payload?.code || '');
    error.code = errorCode || 'CENTRAL_API_ERROR';
    const notFoundCodes = [
      'NOT_FOUND', 'CLASS_NOT_FOUND', 'SUBJECT_NOT_FOUND', 'TERM_NOT_FOUND',
      'CLASS_SUBJECT_NOT_FOUND', 'STAFF_NOT_FOUND',
    'CLASS_MANAGEMENT_ASSIGNMENT_NOT_FOUND', 'STAFF_ASSIGNMENT_NOT_FOUND', 'ATTENDANCE_SUBMISSION_NOT_FOUND',
    'TEACHING_DRAFT_NOT_FOUND', 'TEACHING_DRAFT_ITEM_NOT_FOUND',
    'SUBJECT_NOT_FOUND', 'TERM_NOT_FOUND'
    ];
    const forbiddenCodes = ['FORBIDDEN', 'WORKBOOK_TENANT_MISMATCH', 'STAFF_MEMBERSHIP_INVALID', 'STAFF_MEMBERSHIP_INACTIVE', 'STAFF_ROLE_INACTIVE', 'ATTENDANCE_CLASS_MANAGER_REQUIRED'];
    const invalidInputCodes = [
      'INVALID_REQUEST', 'INVALID_STAFF_INVITATION', 'STAFF_EMAIL_REQUIRED', 'STAFF_INVITATION_INVALID', 'INVALID_EMPLOYMENT_DATES', 'INVALID_STAFF_DATE',
      'INVALID_STAFF_EMAIL', 'INVALID_STAFF_INPUT', 'INVALID_STAFF_PROFILE',
      'INVALID_STAFF_ROLE', 'INVALID_STAFF_CATEGORY', 'INVALID_STAFF_STATUS',
      'INVALID_ASSIGNMENT_BATCH', 'INVALID_ASSIGNMENT_DATES', 'INVALID_ASSIGNMENT_TYPE',
      'INVALID_SHARED_ASSIGNMENT_GROUP', 'TOO_MANY_TEACHING_CLASSES',
      'ASSIGNMENT_OUTSIDE_ACADEMIC_PERIOD', 'EMPTY_TEACHING_DRAFT', 'INVALID_ACADEMIC_INPUT', 'INVALID_ACADEMIC_DATE',
      'INVALID_ACADEMIC_DATES', 'INVALID_TERM_ORDER', 'INVALID_TERM_DATES',
      'INVALID_GRADE_ORDER', 'INVALID_CLASS_CAPACITY', 'INVALID_EDUCATION_LEVEL',
      'INVALID_CLASS_STATUS', 'INVALID_SUBJECT_STATUS', 'INVALID_CLASS_SUBJECT_STATUS',
      'INVALID_ACADEMIC_TERM', 'SUBJECT_LEVEL_MISMATCH'
    ];
    const conflictCodes = [
      'INVALID_STATE', 'STAFF_NOT_INVITABLE', 'STAFF_ACCOUNT_ALREADY_ACTIVE', 'STAFF_ROLE_ALREADY_ACTIVE', 'STAFF_IDENTITY_CONFLICT', 'STAFF_EMAIL_ALREADY_LINKED', 'PROVISIONING_ALREADY_RUNNING', 'APPLICATION_NOT_APPROVED',
      'DUPLICATE_ACADEMIC_YEAR', 'ACADEMIC_YEAR_OVERLAP', 'ACADEMIC_YEAR_NOT_FOUND',
      'TERM_OUTSIDE_ACADEMIC_YEAR', 'DUPLICATE_ACADEMIC_TERM', 'ACADEMIC_TERM_OVERLAP',
      'ACADEMIC_TERM_NOT_FOUND', 'ACADEMIC_PERIOD_NOT_FOUND', 'DUPLICATE_CLASS',
      'CLASS_STATUS_UNCHANGED', 'CLASS_HAS_ACTIVE_OFFERINGS', 'CLASS_HAS_ACTIVE_ASSIGNMENTS',
      'CLASS_HAS_CURRENT_LEARNERS', 'SUBJECT_HAS_INCOMPATIBLE_OFFERINGS',
      'SUBJECT_HAS_INCOMPATIBLE_ASSIGNMENTS', 'SUBJECT_STATUS_UNCHANGED',
      'SUBJECT_HAS_ACTIVE_OFFERINGS', 'SUBJECT_HAS_ACTIVE_ASSIGNMENTS',
      'DUPLICATE_SUBJECT_CODE', 'DUPLICATE_SUBJECT', 'DUPLICATE_CLASS_SUBJECT',
      'CLASS_SUBJECT_STATUS_UNCHANGED', 'OFFERING_HAS_ASSIGNMENTS',
      'DUPLICATE_WORKBOOK_IDENTIFIER', 'DUPLICATE_STAFF_EMAIL',
      'DUPLICATE_STAFF_IDENTIFIER', 'STAFF_NOT_ASSIGNABLE', 'STAFF_REHIRE_REQUIRED',
      'STAFF_STATUS_UNCHANGED', 'CLASS_MANAGER_CONFLICT',
      'CLASS_MANAGEMENT_ASSIGNMENT_NOT_ACTIVE', 'STAFF_ASSIGNMENT_CONFLICT',
      'STAFF_ASSIGNMENT_NOT_ACTIVE', 'DUPLICATE_TEACHING_DRAFT',
      'TEACHING_DRAFT_NOT_CONFIRMABLE', 'TEACHING_DRAFT_VERSION_CONFLICT',
      'TEACHING_DRAFT_REQUIRED', 'TEACHING_SELECTION_NOT_FOUND', 'SUBJECT_NOT_OFFERED'
    ];
    const attendanceConflictCodes = ['ATTENDANCE_TERM_NOT_FOUND','ATTENDANCE_TERM_AMBIGUOUS','ATTENDANCE_ALREADY_SUBMITTED','ATTENDANCE_SUBMISSION_ALREADY_REVIEWED','ATTENDANCE_OFFICIAL_RECORD_CONFLICT'];
    const attendanceForbiddenCodes = ['ATTENDANCE_ASSIGNMENT_NOT_EFFECTIVE','ATTENDANCE_DATE_OUTSIDE_ASSIGNMENT','ATTENDANCE_LEARNER_OUT_OF_SCOPE'];
    const attendanceInputCodes = ['ATTENDANCE_ENTRIES_REQUIRED','ATTENDANCE_DUPLICATE_LEARNER','INVALID_ATTENDANCE_STATUS','ATTENDANCE_REASON_TOO_LONG','INVALID_ATTENDANCE_REVIEW','ATTENDANCE_REVIEW_REASON_REQUIRED','ATTENDANCE_SUBMISSION_EMPTY','ATTENDANCE_SUBMISSION_DATA_INVALID'];
    const unavailableCodes = [
      'STAFF_INVITATION_SCHEMA_MISMATCH', 'SCHOOL_ACCESS_SCHEMA_MISSING', 'WORKBOOK_SCHEMA_MISMATCH', 'REGISTRY_NOT_CONFIGURED', 'SCHOOL_WORKSPACE_UNAVAILABLE',
      'SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'SCHOOL_WORKBOOK_SCHEMA_MISMATCH'
    ];
    error.statusCode = notFoundCodes.includes(errorCode) ? 404 :
      forbiddenCodes.includes(errorCode) || attendanceForbiddenCodes.includes(errorCode) ? 403 :
      invalidInputCodes.includes(errorCode) || attendanceInputCodes.includes(errorCode) ? 400 :
      conflictCodes.includes(errorCode) || attendanceConflictCodes.includes(errorCode) ? 409 :
      errorCode === 'RATE_LIMITED' ? 429 :
      unavailableCodes.includes(errorCode) ? 503 :
      errorCode === 'ACTION_NOT_IMPLEMENTED' ? 501 : 502;
    throw error;
  }
  return payload.data;
}

module.exports = { callCentralAppsScript, canonicalJson };
