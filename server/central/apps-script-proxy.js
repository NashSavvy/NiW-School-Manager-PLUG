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
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    const error = new Error('NiW could not connect to the central registry service.');
    error.statusCode = 502;
    throw error;
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.ok !== true) {
    const error = new Error(payload?.error || 'The central registry could not complete the request.');
    error.statusCode = payload?.code === 'NOT_FOUND' ? 404 :
      payload?.code === 'FORBIDDEN' ? 403 :
      payload?.code === 'INVALID_REQUEST' ? 400 :
      payload?.code === 'INVALID_STATE' || payload?.code === 'PROVISIONING_ALREADY_RUNNING' || payload?.code === 'APPLICATION_NOT_APPROVED' ? 409 :
      payload?.code === 'RATE_LIMITED' ? 429 :
      payload?.code === 'REGISTRY_NOT_CONFIGURED' ? 503 : 502;
    throw error;
  }
  return payload.data;
}

module.exports = { callCentralAppsScript, canonicalJson };
