/**
 * NiW School Manager PLUG — central Apps Script API.
 *
 * Public requests enter through Vercel. Protected actions require a timestamped
 * HMAC signature over the complete params object, including proxyAction. The
 * HMAC secret is held only in Vercel server environment and Script Properties.
 */
const NIW_APP = Object.freeze({
  NAME: 'NiW School Manager PLUG',
  VERSION: '0.5.0',
  ENVIRONMENT: 'central-review',
});

/**
 * Lightweight endpoint check and list of supported API actions.
 */
function doGet() {
  return jsonResponse_({
    ok: true,
    service: NIW_APP.NAME,
    version: NIW_APP.VERSION,
    status: 'online',
    implementedActions: [
      'health',
      'submitSchoolApplication',
      'listSchoolApplications',
      'getSchoolApplication',
      'startSchoolApplicationReview',
      'requestApplicationClarification',
      'approveSchoolApplication',
      'rejectSchoolApplication',
      'startSchoolWorkspaceProvisioningJob',
      'getSchoolWorkspaceProvisioningJobStatus',
      'startSchoolAdminInvitation',
      'inspectSchoolAdminInvitation',
      'completeSchoolAdminInvitation',
      'getSchoolAdminMembership',
      'getSchoolDashboardSummary',
      'getSchoolManagementWorkspace',
      'updateSchoolProfile',
      'getSchoolCrest',
      'uploadSchoolCrest',
      'getSchoolAcademicWorkspace',
      'createSchoolAcademicYear',
      'createSchoolAcademicTerm',
      'setSchoolCurrentAcademicPeriod',
      'createSchoolClass',
      'updateSchoolClassStatus',
      'createSchoolSubject',
      'updateSchoolSubject',
      'updateSchoolSubjectStatus',
      'createSchoolClassSubject',
      'updateSchoolClassSubjectStatus',
      'removeSchoolClassSubject',
      'revokeSchoolAdminInvitation',
      'getSchoolLearnerWorkspace',
      'createSchoolLearner',
      'updateSchoolLearner',
      'previewSchoolLearnerImport',
      'commitSchoolLearnerImport',
      'getSchoolStaffWorkspace',
      'createSchoolStaff',
      'updateSchoolStaff',
      'updateSchoolStaffStatus',
      'createSchoolStaffAssignments',
      'endSchoolStaffAssignment',
      'getSchoolTeachingAllocationDraft',
      'saveSchoolTeachingAllocationDraft',
      'confirmSchoolTeachingAllocationDraft',
      'createSchoolClassManagementAssignment',
      'replaceSchoolClassManagementAssignment',
      'endSchoolClassManagementAssignment',
    ],
  });
}

/**
 * Main API dispatcher. All non-health actions require a valid Vercel signature.
 */
function doPost(event) {
  try {
    const rawBody =
      event && event.postData && event.postData.contents
        ? event.postData.contents
        : '{}';
    const body = JSON.parse(rawBody);
    const action = String(body.action || '').trim();
    const params = body.params || {};
    let data;

    if (action === 'health') {
      data = {
        service: NIW_APP.NAME,
        version: NIW_APP.VERSION,
        status: 'online',
      };
    } else {
      verifyVercelProxySignature_(action, params, body.proxyTimestamp, body.proxySignature);

      switch (action) {
        case 'submitSchoolApplication':
          data = submitSchoolApplication_(params);
          break;
        case 'listSchoolApplications':
          data = listSchoolApplications_(params);
          break;
        case 'getSchoolApplication':
          data = getSchoolApplication_(params);
          break;
        case 'startSchoolApplicationReview':
          data = startSchoolApplicationReview_(params);
          break;
        case 'requestApplicationClarification':
          data = requestApplicationClarification_(params);
          break;
        case 'approveSchoolApplication':
          data = decideSchoolApplication_(params, 'APPROVED');
          break;
        case 'rejectSchoolApplication':
          data = decideSchoolApplication_(params, 'REJECTED');
          break;
        case 'startSchoolWorkspaceProvisioningJob':
          data = startSchoolWorkspaceProvisioningJob_(params);
          break;
        case 'getSchoolWorkspaceProvisioningJobStatus':
          data = getSchoolWorkspaceProvisioningJobStatus_(params);
          break;
        case 'startSchoolAdminInvitation':
          data = startSchoolAdminInvitation_(params);
          break;
        case 'inspectSchoolAdminInvitation':
          data = inspectSchoolAdminInvitation_(params);
          break;
        case 'completeSchoolAdminInvitation':
          data = completeSchoolAdminInvitation_(params);
          break;
        case 'getSchoolAdminMembership':
          data = getSchoolAdminMembership_(params);
          break;
        case 'getSchoolDashboardSummary':
          data = getSchoolDashboardSummary_(params);
          break;
        case 'getSchoolManagementWorkspace':
          data = getSchoolManagementWorkspace_(params);
          break;
        case 'updateSchoolProfile':
          data = updateSchoolProfile_(params);
          break;
        case 'getSchoolCrest':
          data = getSchoolCrest_(params);
          break;
        case 'uploadSchoolCrest':
          data = uploadSchoolCrest_(params);
          break;
        case 'getSchoolAcademicWorkspace':
          data = getSchoolAcademicWorkspace_(params);
          break;
        case 'createSchoolAcademicYear':
          data = createSchoolAcademicYear_(params);
          break;
        case 'createSchoolAcademicTerm':
          data = createSchoolAcademicTerm_(params);
          break;
        case 'setSchoolCurrentAcademicPeriod':
          data = setSchoolCurrentAcademicPeriod_(params);
          break;
        case 'createSchoolClass':
          data = createSchoolClass_(params);
          break;
        case 'updateSchoolClassStatus':
          data = updateSchoolClassStatus_(params);
          break;
        case 'createSchoolSubject':
          data = createSchoolSubject_(params);
          break;
        case 'updateSchoolSubject':
          data = updateSchoolSubject_(params);
          break;
        case 'updateSchoolSubjectStatus':
          data = updateSchoolSubjectStatus_(params);
          break;
        case 'createSchoolClassSubject':
          data = createSchoolClassSubject_(params);
          break;
        case 'updateSchoolClassSubjectStatus':
          data = updateSchoolClassSubjectStatus_(params);
          break;
        case 'removeSchoolClassSubject':
          data = removeSchoolClassSubject_(params);
          break;
        case 'revokeSchoolAdminInvitation':
          data = revokeSchoolAdminInvitation_(params);
          break;
        case 'getSchoolLearnerWorkspace':
          data = getSchoolLearnerWorkspace_(params);
          break;
        case 'createSchoolLearner':
          data = createSchoolLearner_(params);
          break;
        case 'updateSchoolLearner':
          data = updateSchoolLearner_(params);
          break;
        case 'previewSchoolLearnerImport':
          data = previewSchoolLearnerImport_(params);
          break;
        case 'commitSchoolLearnerImport':
          data = commitSchoolLearnerImport_(params);
          break;
        case 'getSchoolStaffWorkspace':
          data = getSchoolStaffWorkspace_(params);
          break;
        case 'createSchoolStaff':
          data = createSchoolStaff_(params);
          break;
        case 'updateSchoolStaff':
          data = updateSchoolStaff_(params);
          break;
        case 'updateSchoolStaffStatus':
          data = updateSchoolStaffStatus_(params);
          break;

        case 'createSchoolStaffAssignments':
          data = createSchoolStaffAssignments_(params);
          break;
        case 'endSchoolStaffAssignment':
          data = endSchoolStaffAssignment_(params);
          break;
        case 'getSchoolTeachingAllocationDraft':
          data = getSchoolTeachingAllocationDraft_(params);
          break;
        case 'saveSchoolTeachingAllocationDraft':
          data = saveSchoolTeachingAllocationDraft_(params);
          break;
        case 'confirmSchoolTeachingAllocationDraft':
          data = confirmSchoolTeachingAllocationDraft_(params);
          break;
        case 'createSchoolClassManagementAssignment':
          data = createSchoolClassManagementAssignment_(params);
          break;
        case 'replaceSchoolClassManagementAssignment':
          data = replaceSchoolClassManagementAssignment_(params);
          break;
        case 'endSchoolClassManagementAssignment':
          data = endSchoolClassManagementAssignment_(params);
          break;


        default:
          throw apiError_(
            'ACTION_NOT_IMPLEMENTED',
            'This API action is not implemented.'
          );
      }
    }

    return jsonResponse_({ ok: true, data: data });
  } catch (error) {
    const code = error && error.code ? error.code : 'REQUEST_FAILED';
    const message =
      error && error.publicMessage
        ? error.publicMessage
        : 'The request could not be completed.';

    return jsonResponse_({
      ok: false,
      code: code,
      error: message,
    });
  }
}

/**
 * Converts an API payload into a JSON response.
 */
function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Verifies the timestamped HMAC signature from the Vercel server.
 * A short-lived cache entry prevents the same signed request being replayed.
 */
function verifyVercelProxySignature_(
  action,
  params,
  timestampValue,
  signatureValue
) {
  const properties = PropertiesService.getScriptProperties();
  const secret =
    action === 'submitSchoolApplication'
      ? properties.getProperty('NIW_VERCEL_SHARED_SECRET')
      : properties.getProperty('NIW_CENTRAL_API_SHARED_SECRET') ||
        properties.getProperty('NIW_VERCEL_SHARED_SECRET');

  if (!secret) {
    throw apiError_(
      'SERVER_CONFIGURATION_ERROR',
      'The central API is not configured.',
      'REGISTRY_NOT_CONFIGURED'
    );
  }

  if (!params || params.proxyAction !== action) {
    throw apiError_(
      'INVALID_PROXY_REQUEST',
      'The request could not be verified.'
    );
  }

  const timestamp = Number(timestampValue);
  if (
    !Number.isFinite(timestamp) ||
    Math.abs(Date.now() - timestamp) > 5 * 60 * 1000
  ) {
    throw apiError_(
      'INVALID_PROXY_REQUEST',
      'The request could not be verified. Please try again.'
    );
  }

  const message = String(timestampValue) + '.' + canonicalJson_(params);
  const digest = Utilities.computeHmacSha256Signature(
    message,
    secret,
    Utilities.Charset.UTF_8
  );
  const expected = bytesToHex_(digest);

  if (!constantTimeEquals_(expected, String(signatureValue || '').toLowerCase())) {
    throw apiError_(
      'INVALID_PROXY_REQUEST',
      'The request could not be verified. Please try again.'
    );
  }

  const replayLock = LockService.getScriptLock();
  replayLock.waitLock(10000);

  try {
    const cache = CacheService.getScriptCache();
    const key = 'NIW_PROXY_REPLAY_' + sha256Hex_(String(signatureValue));

    if (cache.get(key)) {
      throw apiError_(
        'REPLAYED_PROXY_REQUEST',
        'The request could not be verified. Please submit again.'
      );
    }

    cache.put(key, '1', 300);
  } finally {
    replayLock.releaseLock();
  }
}

/**
 * Produces deterministic JSON by sorting object keys recursively.
 */
function canonicalJson_(value) {
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJson_).join(',') + ']';
  }

  if (value && typeof value === 'object') {
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map(function (key) {
          return JSON.stringify(key) + ':' + canonicalJson_(value[key]);
        })
        .join(',') +
      '}'
    );
  }

  return JSON.stringify(value);
}

/**
 * Converts a byte array into its hexadecimal representation.
 */
function bytesToHex_(bytes) {
  return bytes
    .map(function (value) {
      return ('0' + ((value + 256) % 256).toString(16)).slice(-2);
    })
    .join('');
}

/**
 * Compares two strings without returning early on a character mismatch.
 */
function constantTimeEquals_(left, right) {
  if (left.length !== right.length) {
    return false;
  }

  let mismatch = 0;
  for (let i = 0; i < left.length; i++) {
    mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }

  return mismatch === 0;
}

/**
 * Creates an API error with a safe public message and optional internal code.
 */
function apiError_(code, publicMessage, internalCode) {
  const error = new Error(code);
  error.code = internalCode || code;
  error.publicMessage = publicMessage;
  return error;
}
