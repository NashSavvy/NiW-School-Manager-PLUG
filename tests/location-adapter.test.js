const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeProviderResponse, validGhanaCoordinates } = require('../server/location/ghanapostgps-adapter');
const locationHandler = require('../api/location/[action]');
const submitHandler = require('../api/registration/submit');

function makeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}

function makeRequest(method, body, headers = {}) {
  return { method, body, headers, socket: { remoteAddress: '127.0.0.1' } };
}

test('normalises GhanaPostGPS API table response', () => {
  const result = normalizeProviderResponse({
    found: true,
    data: { Table: [{
      GPSName: 'GA1234567',
      CenterLatitude: 5.6037,
      CenterLongitude: -0.1870,
      Region: 'Greater Accra',
      District: 'Accra Metropolitan',
      Area: 'Ridge',
    }] },
  });
  assert.equal(result.ghanaPostGpsAddress, 'GA-123-4567');
  assert.equal(result.latitude, 5.6037);
  assert.equal(result.longitude, -0.1870);
  assert.equal(result.region, 'Greater Accra');
});

test('rejects coordinates outside Ghana bounds', () => {
  assert.equal(validGhanaCoordinates(5.6, -0.18), true);
  assert.equal(validGhanaCoordinates(40.7, -74.0), false);
});

test('resolver validates GhanaPostGPS address shape before provider access', async () => {
  const res = makeResponse();
  await locationHandler({ ...makeRequest('POST', { address: 'NOT-A-GPS-CODE' }), query: { action: 'resolve' } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.ok, false);
});

test('reverse resolver validates coordinate bounds before provider access', async () => {
  const res = makeResponse();
  await locationHandler({ ...makeRequest('POST', { latitude: 40.7, longitude: -74.0 }), query: { action: 'reverse' } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.ok, false);
});

test('registration proxy rejects missing required form data', async () => {
  const res = makeResponse();
  await submitHandler(makeRequest('POST', {}), res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.ok, false);
});

test('registration proxy does not accept requests until server secrets are configured', async () => {
  const previousUrl = process.env.NIW_APPS_SCRIPT_URL;
  const previousSecret = process.env.NIW_PUBLIC_API_SHARED_SECRET;
  delete process.env.NIW_APPS_SCRIPT_URL;
  delete process.env.NIW_PUBLIC_API_SHARED_SECRET;
  const res = makeResponse();
  const application = {
    school: {
      schoolFullName: 'Sample Basic School', schoolCategory: 'BASIC', ownershipType: 'PRIVATE',
      educationLevels: ['PRIMARY'], schoolEmail: 'school@example.com', schoolPhone: '0240000000',
      region: 'Greater Accra', district: 'Accra Metropolitan', community: 'Ridge', physicalAddress: 'Near the civic centre',
      location: { ghanaPostGpsAddress: 'GA-123-4567', latitude: 5.6037, longitude: -0.187, locationCaptureMethod: 'MANUAL_MAP_PIN' },
    },
    schoolLeadership: { headOfSchoolFullName: 'Ama Mensah', headOfSchoolPosition: 'Headteacher' },
    applicant: { fullName: 'Kojo Mensah', position: 'Proprietor', email: 'kojo@example.com', phone: '0240000001', relationshipToSchool: 'PROPRIETOR_OWNER', authorityDeclarationAccepted: true, accuracyDeclarationAccepted: true },
    formStartedAt: Date.now() - 5000,
    websiteUrl: '',
  };
  await submitHandler(makeRequest('POST', application), res);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.ok, false);
  if (previousUrl !== undefined) process.env.NIW_APPS_SCRIPT_URL = previousUrl;
  if (previousSecret !== undefined) process.env.NIW_PUBLIC_API_SHARED_SECRET = previousSecret;
});

test('registration form contains no document upload control', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../frontend/src/pages/Register.tsx'), 'utf8');
  assert.doesNotMatch(source, /type\s*=\s*["']file["']/i);
  assert.doesNotMatch(source, /<input[^>]*(?:document|certificate|licence)[^>]*>/i);
});
