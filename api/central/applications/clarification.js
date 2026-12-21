const {
  assertCsrf,
  requireCentralRole,
} = require('../../../server/auth/central-session');
const { callCentralAppsScript } = require('../../../server/central/apps-script-proxy');

module.exports = async function requestClarification(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    assertCsrf(req);
    const actor = await requireCentralRole(req);
    const applicationId = String(req.body?.applicationId || '').trim();
    const message = String(req.body?.message || '').trim().slice(0, 1500);
    if (!applicationId || applicationId.length > 100 || message.length < 5) {
      return res.status(400).json({ ok: false, message: 'Select an application and enter a clear clarification question.' });
    }
    if (actor.role === 'NIW_OPERATIONS_ADMIN' && !actor.applicationIds.includes(applicationId)) {
      return res.status(404).json({ ok: false, message: 'Application not found.' });
    }

    const data = await callCentralAppsScript('requestApplicationClarification', {
      applicationId,
      message,
    }, actor);
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ ok: false, message: error.message || 'The clarification request could not be saved.' });
  }
};
