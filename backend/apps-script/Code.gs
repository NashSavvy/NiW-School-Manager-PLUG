/**
 * NiW School Manager PLUG — Apps Script API foundation.
 *
 * This file currently exposes a health check only. Business operations must be
 * added behind authenticated, server-side authorization in later phases.
 * Never accept a client-supplied workbook ID as authority for tenant routing.
 */
const NIW_APP = Object.freeze({
  NAME: 'NiW School Manager PLUG',
  VERSION: '0.1.2',
  ENVIRONMENT: 'foundation',
});

function doGet() {
  return jsonResponse_({
    ok: true,
    service: NIW_APP.NAME,
    version: NIW_APP.VERSION,
    status: 'foundation-online',
    implementedActions: ['health'],
  });
}

function doPost(event) {
  try {
    const rawBody = event && event.postData && event.postData.contents
      ? event.postData.contents
      : '{}';
    const body = JSON.parse(rawBody);
    const action = String(body.action || '').trim();

    if (action === 'health') {
      return jsonResponse_({
        ok: true,
        service: NIW_APP.NAME,
        version: NIW_APP.VERSION,
        status: 'foundation-online',
      });
    }

    return jsonResponse_({
      ok: false,
      code: 'ACTION_NOT_IMPLEMENTED',
      error: 'This API action is not implemented in the foundation release.',
    });
  } catch (error) {
    return jsonResponse_({
      ok: false,
      code: 'INVALID_REQUEST',
      error: 'The request could not be processed.',
    });
  }
}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}