const { randomBytes } = require('node:crypto');
const { assertCsrf, requireCentralRole } = require('../../../server/auth/central-session');
const { callCentralAppsScript } = require('../../../server/central/apps-script-proxy');

module.exports = async function provisionOrInviteSchool(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  try {
    assertCsrf(req);
    const actor = await requireCentralRole(req, ['NIW_SUPER_ADMIN']);
    const applicationId = String(req.body?.applicationId || '').trim();
    if (!applicationId || applicationId.length > 100) {
      return res.status(400).json({ ok: false, message: 'A valid application reference is required.' });
    }
    const action = String(req.body?.action || 'PROVISION').toUpperCase();
    if (action === 'INVITE_ADMIN' || action === 'RESEND_ADMIN_INVITE') {
      const baseUrl = String(process.env.NIW_APP_BASE_URL || '').replace(/\/$/, '');
      if (!/^https:\/\//i.test(baseUrl)) {
        return res.status(503).json({ ok: false, message: 'The TEST application URL has not been configured for invitations.' });
      }
      const rawToken = randomBytes(32).toString('base64url');
      const activationUrl = baseUrl + '/activate-school-admin?token=' + encodeURIComponent(rawToken);
      const data = await callCentralAppsScript('startSchoolAdminInvitation', {
        applicationId, rawToken, activationUrl,
      }, actor);
      return res.status(202).json({ ok: true, data });
    }
    if (action === 'REVOKE_ADMIN_INVITE') {
      const data = await callCentralAppsScript('revokeSchoolAdminInvitation', { applicationId }, actor);
      return res.status(200).json({ ok: true, data });
    }
    if (action !== 'PROVISION') {
      return res.status(400).json({ ok: false, message: 'Select a valid workspace action.' });
    }
    const data = await callCentralAppsScript('startSchoolWorkspaceProvisioningJob', { applicationId }, actor);
    return res.status(202).json({ ok: true, data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({
      ok: false, message: error.message || 'The workspace operation did not complete.',
    });
  }
};
