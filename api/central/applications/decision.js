const {
  assertCsrf,
  requireCentralRole,
} = require('../../../server/auth/central-session');
const { callCentralAppsScript } = require('../../../server/central/apps-script-proxy');

module.exports = async function decideApplication(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    assertCsrf(req);
    const actor = await requireCentralRole(req, ['NIW_SUPER_ADMIN']);
    const applicationId = String(req.body?.applicationId || '').trim();
    const decision = String(req.body?.decision || '').toUpperCase();
    const reason = String(req.body?.reason || '').trim().slice(0, 1500);
    if (!applicationId || applicationId.length > 100) {
      return res.status(400).json({ ok: false, message: 'A valid application reference is required.' });
    }
    if (!['APPROVE', 'REJECT'].includes(decision)) {
      return res.status(400).json({ ok: false, message: 'Select an approval or rejection decision.' });
    }
    if (decision === 'REJECT' && reason.length < 5) {
      return res.status(400).json({ ok: false, message: 'A clear reason is required when rejecting an application.' });
    }

    const data = await callCentralAppsScript(decision === 'APPROVE' ? 'approveSchoolApplication' : 'rejectSchoolApplication', {
      applicationId,
      reason,
    }, actor);
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ ok: false, message: error.message || 'The application decision could not be saved.' });
  }
};
