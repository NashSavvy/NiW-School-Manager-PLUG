function validGhanaCoordinates(latitude, longitude) {
  return Number.isFinite(latitude) && latitude >= 4 && latitude <= 12.5 &&
    Number.isFinite(longitude) && longitude >= -4 && longitude <= 2.5;
}

function firstValue(object, keys) {
  for (const key of keys) {
    if (object && object[key] !== undefined && object[key] !== null && object[key] !== '') return object[key];
  }
  return undefined;
}

function normalizeProviderResponse(payload, fallbackCoordinates) {
  if (!payload || payload.found === false || payload.success === false || payload.ok === false) return null;
  const row = payload?.data?.Table?.[0] || payload?.data?.table?.[0] || payload?.data?.location ||
    payload?.location || payload?.result || payload?.data || payload;

  const gpsAddress = firstValue(row, ['ghanaPostGpsAddress', 'gpsAddress', 'digitalAddress', 'GPSName', 'gps_name', 'address']);
  const latitudeValue = firstValue(row, ['latitude', 'lat', 'CenterLatitude', 'centerLatitude', 'NLat', 'northLatitude']);
  const longitudeValue = firstValue(row, ['longitude', 'lng', 'long', 'CenterLongitude', 'centerLongitude', 'WLong', 'westLongitude']);
  // Preserve exact user-selected coordinates when resolving a manually placed pin.
  const latitude = fallbackCoordinates?.latitude ?? (latitudeValue !== undefined ? Number(latitudeValue) : undefined);
  const longitude = fallbackCoordinates?.longitude ?? (longitudeValue !== undefined ? Number(longitudeValue) : undefined);

  if (typeof gpsAddress !== 'string' || !/^[A-Z]{2}-?\d{3}-?\d{4}$/i.test(gpsAddress.replace(/\s/g, '')) || !validGhanaCoordinates(latitude, longitude)) return null;

  const compactAddress = gpsAddress.toUpperCase().replace(/[\s-]/g, '');
  return {
    found: true,
    ghanaPostGpsAddress: `${compactAddress.slice(0, 2)}-${compactAddress.slice(2, 5)}-${compactAddress.slice(5)}`,
    latitude,
    longitude,
    region: firstValue(row, ['region', 'Region']),
    district: firstValue(row, ['district', 'District']),
    area: firstValue(row, ['area', 'Area', 'community', 'Community']),
    street: firstValue(row, ['street', 'Street']),
    provider: 'configured-ghanapostgps-adapter',
  };
}

async function callConfiguredProvider({ url, body, apiKey, apiKeyHeader, requestFormat }) {
  if (!url) {
    const error = new Error('The GhanaPostGPS resolver has not been configured by NiW yet. You can still enter the digital address and place the map pin manually.');
    error.statusCode = 503;
    throw error;
  }

  const headers = { Accept: 'application/json' };
  let requestBody;
  if (requestFormat === 'form') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    requestBody = new URLSearchParams(Object.entries(body).map(([key, value]) => [key, String(value)]));
  } else {
    headers['Content-Type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }
  if (apiKey) headers[apiKeyHeader || 'X-API-Key'] = apiKey;

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: requestBody,
    signal: AbortSignal.timeout(12000),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error('The configured GhanaPostGPS provider could not resolve this location.');
    error.statusCode = response.status >= 500 ? 502 : 422;
    throw error;
  }
  return payload;
}

module.exports = { callConfiguredProvider, normalizeProviderResponse, validGhanaCoordinates };
