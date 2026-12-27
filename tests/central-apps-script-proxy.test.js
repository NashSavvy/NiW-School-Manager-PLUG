const test = require('node:test');
const assert = require('node:assert/strict');
const { callCentralAppsScript } = require('../server/central/apps-script-proxy');

async function withCentralResponse(payload, run) {
  const originalFetch = global.fetch;
  const originalUrl = process.env.NIW_APPS_SCRIPT_URL;
  const originalSecret = process.env.NIW_CENTRAL_API_SHARED_SECRET;
  process.env.NIW_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/test/exec';
  process.env.NIW_CENTRAL_API_SHARED_SECRET = 'test-secret';
  global.fetch = async () => new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' }
  });
  try {
    await run();
  } finally {
    global.fetch = originalFetch;
    if (originalUrl === undefined) delete process.env.NIW_APPS_SCRIPT_URL;
    else process.env.NIW_APPS_SCRIPT_URL = originalUrl;
    if (originalSecret === undefined) delete process.env.NIW_CENTRAL_API_SHARED_SECRET;
    else process.env.NIW_CENTRAL_API_SHARED_SECRET = originalSecret;
  }
}

const actor = { uid: 'test-user', email: 'test@example.com', role: 'NIW_SYSTEM' };

test('active teaching assignment dependency is returned as a conflict, not service unavailable', async () => {
  const message = 'This offering cannot be removed while an active teaching assignment depends on it.';
  await withCentralResponse({ ok: false, code: 'OFFERING_HAS_ASSIGNMENTS', error: message }, async () => {
    await assert.rejects(
      callCentralAppsScript('removeSchoolClassSubject', { classSubjectId: 'CSO-1' }, actor),
      (error) => {
        assert.equal(error.code, 'OFFERING_HAS_ASSIGNMENTS');
        assert.equal(error.statusCode, 409);
        assert.equal(error.message, message);
        return true;
      }
    );
  });
});

test('missing class-subject offering is returned as not found', async () => {
  await withCentralResponse({ ok: false, code: 'CLASS_SUBJECT_NOT_FOUND', error: 'The class-subject offering was not found.' }, async () => {
    await assert.rejects(
      callCentralAppsScript('removeSchoolClassSubject', { classSubjectId: 'CSO-MISSING' }, actor),
      (error) => {
        assert.equal(error.code, 'CLASS_SUBJECT_NOT_FOUND');
        assert.equal(error.statusCode, 404);
        return true;
      }
    );
  });
});

test('workbook schema failures remain server errors rather than being misreported as business conflicts', async () => {
  await withCentralResponse({ ok: false, code: 'SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', error: 'A required academic worksheet is unavailable.' }, async () => {
    await assert.rejects(
      callCentralAppsScript('removeSchoolClassSubject', { classSubjectId: 'CSO-1' }, actor),
      (error) => {
        assert.equal(error.code, 'SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE');
        assert.equal(error.statusCode, 503);
        return true;
      }
    );
  });
});
