const { callConfiguredProvider, normalizeProviderResponse, validGhanaCoordinates } = require('../../server/location/ghanapostgps-adapter');

module.exports = async function reverseGhanaPostGps(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }
  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);
  if (!validGhanaCoordinates(latitude, longitude)) {
    return res.status(400).json({ ok: false, message: 'Select a location within Ghana.' });
  }

  try {
    const payload = await callConfiguredProvider({
      url: process.env.GHANAPOSTGPS_REVERSE_URL,
      body: { lat: latitude, long: longitude, latitude, longitude },
      apiKey: process.env.GHANAPOSTGPS_API_KEY,
      apiKeyHeader: process.env.GHANAPOSTGPS_API_KEY_HEADER,
      requestFormat: process.env.GHANAPOSTGPS_REQUEST_FORMAT || 'json',
    });
    const location = normalizeProviderResponse(payload, { latitude, longitude });
    if (!location) return res.status(404).json({ ok: false, message: 'No GhanaPostGPS address was found for this pin. Enter the digital address manually.' });
    return res.status(200).json({ ok: true, location });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ ok: false, message: error.message || 'The GhanaPostGPS service is unavailable.' });
  }
};
