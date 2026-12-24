const { requireCentralRole } = require('../../../server/auth/central-session');
const { callCentralAppsScript } = require('../../../server/central/apps-script-proxy');

module.exports = async function listApplications(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  try {
    const actor = await requireCentralRole(req);
    const status = String(req.query?.status || 'ALL').toUpperCase();
    const search = String(req.query?.search || '').trim().slice(0, 100);
    const page = Math.max(1, Math.min(1000, Number(req.query?.page || 1)));
    const pageSize = Math.max(5, Math.min(50, Number(req.query?.pageSize || 20)));
    const data = await callCentralAppsScript('listSchoolApplications', {
      filters: { status, search, page, pageSize },
    }, actor);
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ ok: false, message: error.message || 'Unable to load school applications.' });
  }
};
