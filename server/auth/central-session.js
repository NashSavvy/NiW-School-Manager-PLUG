const { timingSafeEqual } = require('node:crypto');
const { getFirebaseAdminAuth } = require('../firebase/admin');

const SESSION_COOKIE = 'niw_central_session';
const CSRF_COOKIE = 'niw_central_csrf';
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;
const CENTRAL_ROLES = new Set(['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);

function parseCookies(req) {
  const header = String(req.headers?.cookie || '');
  return header.split(';').reduce((cookies, part) => {
    const separator = part.indexOf('=');
    if (separator < 0) return cookies;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!key) return cookies;
    try { cookies[key] = decodeURIComponent(value); } catch { cookies[key] = value; }
    return cookies;
  }, {});
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

function requestIsSecure(req) {
  if (process.env.NODE_ENV === 'production') return true;
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  return forwardedProto === 'https';
}

function appendSetCookie(res, values) {
  const existing = res.getHeader?.('Set-Cookie');
  const current = Array.isArray(existing) ? existing : existing ? [existing] : [];
  res.setHeader('Set-Cookie', [...current, ...values]);
}

function clearCentralCookies(req, res) {
  const secure = requestIsSecure(req) ? '; Secure' : '';
  appendSetCookie(res, [
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
    `${CSRF_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${secure}`,
  ]);
}

function assertSameOrigin(req) {
  const origin = req.headers?.origin;
  const host = req.headers?.['x-forwarded-host'] || req.headers?.host;
  if (!origin || !host) {
    const error = new Error('A same-origin request is required.');
    error.statusCode = 403;
    throw error;
  }
  let originUrl;
  try { originUrl = new URL(origin); } catch {
    const error = new Error('The request origin is invalid.');
    error.statusCode = 403;
    throw error;
  }
  const forwardedProto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const expectedProto = forwardedProto || (requestIsSecure(req) ? 'https' : 'http');
  const expectedHost = String(host).split(',')[0].trim().toLowerCase();
  if (originUrl.host.toLowerCase() !== expectedHost || originUrl.protocol !== expectedProto + ':') {
    const error = new Error('A same-origin request is required.');
    error.statusCode = 403;
    throw error;
  }
}

function assertCsrf(req) {
  assertSameOrigin(req);
  const cookies = parseCookies(req);
  const headerToken = req.headers?.['x-niw-csrf-token'];
  if (!cookies[CSRF_COOKIE] || !headerToken || !safeEqual(cookies[CSRF_COOKIE], headerToken)) {
    const error = new Error('The security token is missing or invalid. Refresh the page and try again.');
    error.statusCode = 403;
    throw error;
  }
}

function userFromClaims(decoded) {
  const role = decoded?.niwRole;
  if (!CENTRAL_ROLES.has(role)) return null;
  const email = String(decoded.email || '').trim().toLowerCase();
  if (!email || decoded.email_verified !== true) return null;
  const applicationIds = Array.isArray(decoded.niwApplicationIds)
    ? decoded.niwApplicationIds.filter((id) => typeof id === 'string' && id.length <= 100).slice(0, 40)
    : [];
  return {
    uid: decoded.uid || decoded.sub,
    email,
    displayName: decoded.name || email,
    role,
    applicationIds,
  };
}

async function verifyCentralSession(req) {
  const cookies = parseCookies(req);
  const sessionCookie = cookies[SESSION_COOKIE];
  if (!sessionCookie) {
    const error = new Error('Central administrator authentication is required.');
    error.statusCode = 401;
    throw error;
  }

  let decoded;
  try {
    decoded = await getFirebaseAdminAuth().verifySessionCookie(sessionCookie, true);
  } catch {
    const error = new Error('Your central administrator session has expired. Please sign in again.');
    error.statusCode = 401;
    throw error;
  }

  const user = userFromClaims(decoded);
  if (!user) {
    const error = new Error('This account is not authorised to access the NiW Control Centre.');
    error.statusCode = 403;
    throw error;
  }
  return user;
}

async function requireCentralRole(req, allowedRoles = [...CENTRAL_ROLES]) {
  const user = await verifyCentralSession(req);
  if (!allowedRoles.includes(user.role)) {
    const error = new Error('You do not have permission to perform this action.');
    error.statusCode = 403;
    throw error;
  }
  return user;
}

function setCentralSessionCookies(req, res, sessionCookie, csrfToken) {
  const secure = requestIsSecure(req) ? '; Secure' : '';
  appendSetCookie(res, [
    `${SESSION_COOKIE}=${encodeURIComponent(sessionCookie)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`,
    `${CSRF_COOKIE}=${encodeURIComponent(csrfToken)}; Path=/; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`,
  ]);
}

module.exports = {
  CENTRAL_ROLES,
  CSRF_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  appendSetCookie,
  assertCsrf,
  assertSameOrigin,
  clearCentralCookies,
  parseCookies,
  requireCentralRole,
  safeEqual,
  setCentralSessionCookies,
  userFromClaims,
  verifyCentralSession,
};
