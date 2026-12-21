const { assertCsrf, requireCentralRole } = require('../../../server/auth/central-session');
const { callCentralAppsScript } = require('../../../server/central/apps-script-proxy');

module.exports = async function startApplicationReview(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  try {
    assertCsrf(req);
    const actor = await requireCentralRole(req);
    const applicationId = String(req.body?.applicationId || '').trim();
    if (!applicationId || applicationId.length > 100) return res.status(400).json({ ok: false, message: 'A valid application reference is required.' });
    if (actor.role === 'NIW_OPERATIONS_ADMIN' && !actor.applicationIds.includes(applicationId)) {
      return res.status(404).json({ ok: false, message: 'Application not found.' });
    }
    const data = await callCentralAppsScript('startSchoolApplicationReview', { applicationId }, actor);
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ ok: false, message: error.message || 'Unable to start the application review.' });
  }
};
