const {
  assertCsrf,
  clearCentralCookies,
} = require('../../../server/auth/central-session');

module.exports = async function centralLogout(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    assertCsrf(req);
    clearCentralCookies(req, res);
    return res.status(200).json({ ok: true });
  } catch (error) {
    return res.status(error.statusCode || 403).json({ ok: false, message: error.message });
  }
};
