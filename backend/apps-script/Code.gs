/**
 * NiW School Manager PLUG — Apps Script API.
 *
 * The domain service uses a repository interface. Google Sheets is the initial
 * repository adapter; application logic must not depend on sheet row numbers.
 * A later PostgreSQL/Supabase adapter can implement the same repository methods.
 */
const NIW_APP = Object.freeze({
  NAME: 'NiW School Manager PLUG',
  VERSION: '0.2.0',
  ENVIRONMENT: 'initial-registration',
});

function doGet() {
  return jsonResponse_({
    ok: true,
    service: NIW_APP.NAME,
    version: NIW_APP.VERSION,
    status: 'online',
    implementedActions: ['health', 'submitSchoolApplication'],
  });
}

function doPost(event) {
  try {
    const rawBody = event && event.postData && event.postData.contents
      ? event.postData.contents
      : '{}';
    const body = JSON.parse(rawBody);
    const action = String(body.action || '').trim();
    const params = body.params || {};
    let data;

    if (action === 'health') {
      data = { service: NIW_APP.NAME, version: NIW_APP.VERSION, status: 'online' };
    } else if (action === 'submitSchoolApplication') {
      verifyVercelProxySignature_(params, body.proxyTimestamp, body.proxySignature);
      data = submitSchoolApplication_(params);
    } else {
      return jsonResponse_({
        ok: false,
        code: 'ACTION_NOT_IMPLEMENTED',
        error: 'This API action is not implemented.',
      });
    }

    return jsonResponse_({ ok: true, data: data });
  } catch (error) {
    const code = error && error.code ? error.code : 'REQUEST_FAILED';
    const message = error && error.publicMessage
      ? error.publicMessage
      : 'The request could not be completed.';
    return jsonResponse_({ ok: false, code: code, error: message });
  }
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Verify that the request came through the same-origin Vercel API proxy.
 * The HMAC secret is shared between Vercel Environment Variables and Apps
 * Script Script Properties. It must never be sent to the browser.
 */
function verifyVercelProxySignature_(params, timestampValue, signatureValue) {
  const properties = PropertiesService.getScriptProperties();
  const secret = properties.getProperty('NIW_VERCEL_SHARED_SECRET');
  if (!secret) throw apiError_('SERVER_CONFIGURATION_ERROR', 'The registration service is not configured.', 'REGISTRY_NOT_CONFIGURED');

  const timestamp = Number(timestampValue);
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) {
    throw apiError_('INVALID_PROXY_REQUEST', 'The request could not be verified. Please try again.');
  }

  const message = String(timestampValue) + '.' + canonicalJson_(params);
  const digest = Utilities.computeHmacSha256Signature(message, secret, Utilities.Charset.UTF_8);
  const expected = bytesToHex_(digest);
  if (!constantTimeEquals_(expected, String(signatureValue || '').toLowerCase())) {
    throw apiError_('INVALID_PROXY_REQUEST', 'The request could not be verified. Please try again.');
  }

  const replayLock = LockService.getScriptLock();
  replayLock.waitLock(10000);
  try {
    const replayCache = CacheService.getScriptCache();
    const replayKey = 'NIW_PROXY_REPLAY_' + sha256Hex_(String(signatureValue));
    if (replayCache.get(replayKey)) {
      throw apiError_('REPLAYED_PROXY_REQUEST', 'The request could not be verified. Please submit the application again.');
    }
    replayCache.put(replayKey, '1', 300);
  } finally {
    replayLock.releaseLock();
  }
}

function canonicalJson_(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJson_).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(function (key) {
      return JSON.stringify(key) + ':' + canonicalJson_(value[key]);
    }).join(',') + '}';
  }
  return JSON.stringify(value);
}

function bytesToHex_(bytes) {
  return bytes.map(function (value) {
    const unsigned = (value + 256) % 256;
    return ('0' + unsigned.toString(16)).slice(-2);
  }).join('');
}

function constantTimeEquals_(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function apiError_(code, publicMessage, internalCode) {
  const error = new Error(code);
  error.code = internalCode || code;
  error.publicMessage = publicMessage;
  return error;
}
