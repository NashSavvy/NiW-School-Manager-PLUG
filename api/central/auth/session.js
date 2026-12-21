const {
  clearCentralCookies,
  verifyCentralSession,
} = require('../../../server/auth/central-session');

module.exports = async function centralSession(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    const user = await verifyCentralSession(req);
    return res.status(200).json({
      ok: true,
      user: { uid: user.uid, email: user.email, displayName: user.displayName, role: user.role },
    });
  } catch (error) {
    if (error.statusCode === 401 || error.statusCode === 403) clearCentralCookies(req, res);
    return res.status(error.statusCode || 401).json({ ok: false, message: error.message });
  }
};
