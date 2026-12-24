const test = require('node:test');
const assert = require('node:assert/strict');
const {
  assertCsrf,
  assertSameOrigin,
  parseCookies,
  safeEqual,
  userFromClaims,
} = require('../server/auth/central-session');

function request(headers = {}) {
  return { headers };
}

test('accepts only verified NiW central roles', () => {
  const superAdmin = userFromClaims({
    uid: 'firebase-uid-123',
    email: 'admin@example.com',
    email_verified: true,
    niwRole: 'NIW_SUPER_ADMIN',
  });
  assert.equal(superAdmin.role, 'NIW_SUPER_ADMIN');
  assert.equal(userFromClaims({ uid: 'school-1', email: 'school@example.com', email_verified: true }), null);
  assert.equal(userFromClaims({ uid: 'admin-2', email: 'admin2@example.com', email_verified: false, niwRole: 'NIW_SUPER_ADMIN' }), null);
  assert.equal(userFromClaims({ uid: 'admin-3', email: 'admin3@example.com', email_verified: true, niwRole: 'SCHOOL_ADMIN' }), null);
});

test('operations admin claim exposes only well-formed assigned application IDs', () => {
  const user = userFromClaims({
    uid: 'ops-uid',
    email: 'ops@example.com',
    email_verified: true,
    niwRole: 'NIW_OPERATIONS_ADMIN',
    niwApplicationIds: ['app-1', 123, 'app-2', 'x'.repeat(101)],
  });
  assert.deepEqual(user.applicationIds, ['app-1', 'app-2']);
});

test('parses cookies without changing their values', () => {
  const cookies = parseCookies(request({ cookie: 'niw_central_session=abc%2F123; niw_central_csrf=csrf-token' }));
  assert.equal(cookies.niw_central_session, 'abc/123');
  assert.equal(cookies.niw_central_csrf, 'csrf-token');
});

test('constant-time string comparison rejects mismatched values', () => {
  assert.equal(safeEqual('same-token', 'same-token'), true);
  assert.equal(safeEqual('same-token', 'different-token'), false);
  assert.equal(safeEqual('token', 'token '), false);
});

test('accepts same-origin requests and rejects other origins', () => {
  const same = request({
    origin: 'https://niw.example.com',
    host: 'niw.example.com',
    'x-forwarded-proto': 'https',
  });
  assert.doesNotThrow(() => assertSameOrigin(same));

  const other = request({
    origin: 'https://malicious.example',
    host: 'niw.example.com',
    'x-forwarded-proto': 'https',
  });
  assert.throws(() => assertSameOrigin(other), { statusCode: 403 });
});

test('requires a matching CSRF cookie and header for state-changing requests', () => {
  const valid = request({
    origin: 'https://niw.example.com',
    host: 'niw.example.com',
    'x-forwarded-proto': 'https',
    cookie: 'niw_central_csrf=csrf-token',
    'x-niw-csrf-token': 'csrf-token',
  });
  assert.doesNotThrow(() => assertCsrf(valid));

  const invalid = request({
    origin: 'https://niw.example.com',
    host: 'niw.example.com',
    'x-forwarded-proto': 'https',
    cookie: 'niw_central_csrf=csrf-token',
    'x-niw-csrf-token': 'wrong-token',
  });
  assert.throws(() => assertCsrf(invalid), { statusCode: 403 });

  const missing = request({
    origin: 'https://niw.example.com',
    host: 'niw.example.com',
    'x-forwarded-proto': 'https',
  });
  assert.throws(() => assertCsrf(missing), { statusCode: 403 });
});

test('central session endpoint denies requests without a session cookie', async () => {
  const sessionRoute = require('../api/central/auth/[action]');
  const res = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await sessionRoute({ method: 'GET', headers: {}, query: { action: 'session' } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.ok, false);
});

test('Central application queue denies unauthenticated requests before reading data', async () => {
  const listRoute = require('../api/central/applications/list');
  const res = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await listRoute({ method: 'GET', headers: {}, query: {} }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.ok, false);
});

test('approval endpoint rejects cross-origin requests before central authorisation', async () => {
  const decisionRoute = require('../api/central/applications/decision');
  const res = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await decisionRoute({
    method: 'POST',
    headers: {
      origin: 'https://evil.example',
      host: 'niw.example.com',
      'x-forwarded-proto': 'https',
    },
    body: { applicationId: 'app-1', decision: 'APPROVE' },
  }, res);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.ok, false);
});

test('Apps Script review API actions are protected by role and HMAC review service', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const code = fs.readFileSync(path.join(__dirname, '../backend/apps-script/Code.gs'), 'utf8');
  const service = fs.readFileSync(path.join(__dirname, '../backend/apps-script/services/SchoolApplicationReviewService.gs'), 'utf8');
  assert.match(code, /verifyVercelProxySignature_\(action, params/);
  assert.match(code, /params\.proxyAction !== action/);
  assert.match(service, /NIW_SUPER_ADMIN/);
  assert.match(service, /NIW_OPERATIONS_ADMIN/);
  assert.match(service, /updates\.Provisioning_Status = 'PENDING'/);
});
