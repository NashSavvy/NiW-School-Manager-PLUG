const {
  callConfiguredProvider,
  normalizeProviderResponse,
  validGhanaCoordinates,
} = require('../../server/location/ghanapostgps-adapter');

function methodNotAllowed(req, res) {
  res.setHeader('Allow', 'POST');
  return res.status(405).json({ ok: false, message: 'Method not allowed.' });
}

async function resolveAddress(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(req, res);

  const address = String(req.body?.address || '').trim().toUpperCase();
  if (!/^[A-Z]{2}-?\\d{3}-?\\d{4}$/.test(address.replace(/\\s/g, ''))) {
    return res.status(400).json({
      ok: false,
      message: 'Enter a valid GhanaPostGPS address, for example GA-123-4567.',
    });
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
    if (!location) {
      return res.status(404).json({
        ok: false,
        message: 'That GhanaPostGPS address was not found. Check the address or place the school pin manually.',
      });
    }
    return res.status(200).json({ ok: true, location });
  } catch (error) {
    return res.status(error.statusCode || 502).json({
      ok: false,
      message: error.message || 'The GhanaPostGPS service is unavailable.',
    });
  }
}

async function reverseLookup(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(req, res);

  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);
  if (!validGhanaCoordinates(latitude, longitude)) {
    return res.status(400).json({
      ok: false,
      message: 'Select a location within Ghana.',
    });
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
    if (!location) {
      return res.status(404).json({
        ok: false,
        message: 'No GhanaPostGPS address was found for this pin. Enter the digital address manually.',
      });
    }
    return res.status(200).json({ ok: true, location });
  } catch (error) {
    return res.status(error.statusCode || 502).json({
      ok: false,
      message: error.message || 'The GhanaPostGPS service is unavailable.',
    });
  }
}

module.exports = async function locationHandler(req, res) {
  const action = String(req.query?.action || '').toLowerCase();
  if (action === 'resolve') return resolveAddress(req, res);
  if (action === 'reverse') return reverseLookup(req, res);
  return res.status(404).json({ ok: false, message: 'Location endpoint not found.' });
};
