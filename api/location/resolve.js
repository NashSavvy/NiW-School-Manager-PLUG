const { callConfiguredProvider, normalizeProviderResponse } = require('../../server/location/ghanapostgps-adapter');

module.exports = async function resolveGhanaPostGps(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  const address = String(req.body?.address || '').trim().toUpperCase();
  if (!/^[A-Z]{2}-?\d{3}-?\d{4}$/.test(address.replace(/\s/g, ''))) {
    return res.status(400).json({ ok: false, message: 'Enter a valid GhanaPostGPS address, for example GA-123-4567.' });
  }

  try {
    const payload = await callConfiguredProvider({
      url: process.env.GHANAPOSTGPS_RESOLVE_URL,
      body: { address },
      apiKey: process.env.GHANAPOSTGPS_API_KEY,
      apiKeyHeader: process.env.GHANAPOSTGPS_API_KEY_HEADER,
      requestFormat: process.env.GHANAPOSTGPS_REQUEST_FORMAT || 'json',
    });
    const location = normalizeProviderResponse(payload);
    if (!location) return res.status(404).json({ ok: false, message: 'That GhanaPostGPS address was not found. Check the address or place the school pin manually.' });
    return res.status(200).json({ ok: true, location });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ ok: false, message: error.message || 'The GhanaPostGPS service is unavailable.' });
  }
};
