const { requireCentralRole } = require('../../../server/auth/central-session');
const { callCentralAppsScript } = require('../../../server/central/apps-script-proxy');

module.exports = async function getWorkspaceProvisioningStatus(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  try {
    const actor = await requireCentralRole(req, ['NIW_SUPER_ADMIN']);
    const applicationId = String(req.query?.applicationId || '').trim();
    const jobId = String(req.query?.jobId || '').trim();
    if ((!applicationId && !jobId) || applicationId.length > 100 || jobId.length > 100) {
      return res.status(400).json({ ok: false, message: 'A valid application or job reference is required.' });
    }
    const data = await callCentralAppsScript('getSchoolWorkspaceProvisioningJobStatus', { applicationId, jobId }, actor);
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ ok: false, message: error.message || 'Workspace status could not be retrieved.' });
  }
};
