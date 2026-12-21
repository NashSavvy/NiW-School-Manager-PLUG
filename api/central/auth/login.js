const { getFirebaseAdminAuth } = require('../../../server/firebase/admin');
const {
  SESSION_MAX_AGE_SECONDS,
  assertSameOrigin,
  setCentralSessionCookies,
  userFromClaims,
} = require('../../../server/auth/central-session');
const { randomBytes } = require('node:crypto');

module.exports = async function centralLogin(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    assertSameOrigin(req);
    const idToken = String(req.body?.idToken || '');
    if (!idToken || idToken.length > 12000) {
      return res.status(400).json({ ok: false, message: 'Sign in again and try once more.' });
    }

    const auth = getFirebaseAdminAuth();
    const decoded = await auth.verifyIdToken(idToken, true);
    const authTime = Number(decoded.auth_time) * 1000;
    if (!Number.isFinite(authTime) || Date.now() - authTime > 5 * 60 * 1000) {
      return res.status(401).json({ ok: false, message: 'Please sign in again before opening the NiW Control Centre.' });
    }
    const user = userFromClaims(decoded);
    if (!decoded.email_verified) {
      return res.status(403).json({ ok: false, message: 'Verify your email address before accessing the NiW Control Centre.' });
    }
    if (!user) {
      return res.status(403).json({ ok: false, message: 'This account has not been authorised as a NiW central administrator.' });
    }

    const expiresIn = SESSION_MAX_AGE_SECONDS * 1000;
    const sessionCookie = await auth.createSessionCookie(idToken, { expiresIn });
    const csrfToken = randomBytes(32).toString('base64url');
    setCentralSessionCookies(req, res, sessionCookie, csrfToken);

    return res.status(200).json({
      ok: true,
      user: { uid: user.uid, email: user.email, displayName: user.displayName, role: user.role },
      expiresInSeconds: SESSION_MAX_AGE_SECONDS,
    });
  } catch (error) {
    const status = error.statusCode || (error.code === 'FIREBASE_NOT_CONFIGURED' ? 503 : 401);
    return res.status(status).json({
      ok: false,
      message: error.code === 'FIREBASE_NOT_CONFIGURED'
        ? 'NiW central authentication has not been configured yet.'
        : error.message || 'Unable to sign in to the NiW Control Centre.',
    });
  }
};
