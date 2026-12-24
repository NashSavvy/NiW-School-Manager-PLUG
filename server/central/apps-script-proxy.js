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
    const invalidInputCodes = [
      'INVALID_REQUEST', 'INVALID_ACADEMIC_INPUT', 'INVALID_ACADEMIC_DATE',
      'INVALID_ACADEMIC_DATES', 'INVALID_TERM_ORDER', 'INVALID_TERM_DATES',
      'INVALID_GRADE_ORDER', 'INVALID_CLASS_CAPACITY', 'INVALID_EDUCATION_LEVEL'
    ];
    const conflictCodes = [
      'INVALID_STATE', 'PROVISIONING_ALREADY_RUNNING', 'APPLICATION_NOT_APPROVED',
      'DUPLICATE_ACADEMIC_YEAR', 'ACADEMIC_YEAR_OVERLAP', 'ACADEMIC_YEAR_NOT_FOUND',
      'TERM_OUTSIDE_ACADEMIC_YEAR', 'DUPLICATE_ACADEMIC_TERM', 'ACADEMIC_TERM_OVERLAP',
      'ACADEMIC_TERM_NOT_FOUND', 'ACADEMIC_PERIOD_NOT_FOUND', 'DUPLICATE_CLASS'
    ];
    error.statusCode = errorCode === 'NOT_FOUND' ? 404 :
      errorCode === 'FORBIDDEN' ? 403 :
      invalidInputCodes.includes(errorCode) ? 400 :
      conflictCodes.includes(errorCode) ? 409 :
      errorCode === 'RATE_LIMITED' ? 429 :
      errorCode === 'REGISTRY_NOT_CONFIGURED' || errorCode === 'SCHOOL_WORKSPACE_UNAVAILABLE' ? 503 : 502;
    throw error;
  }
  return payload.data;
}

module.exports = { callCentralAppsScript, canonicalJson };
