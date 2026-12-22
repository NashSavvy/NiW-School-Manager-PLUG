const { createHash, createHmac } = require('node:crypto');

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function validEmail(value) {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function validPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

function validateApplication(application) {
  if (!application || typeof application !== 'object') return 'Invalid application payload.';
  const { school, applicant, schoolLeadership } = application;
  if (!school || !applicant || !schoolLeadership) return 'Some required application details are missing.';
  if (typeof school.schoolFullName !== 'string' || school.schoolFullName.trim().length < 3) return 'Enter the school’s full official name.';
  if (!['PRIVATE', 'PUBLIC_GOVERNMENT', 'MISSION_FAITH_BASED', 'COMMUNITY'].includes(school.ownershipType)) return 'Select a valid school ownership type.';
  if (!Array.isArray(school.educationLevels) || school.educationLevels.length === 0) return 'Select at least one education level.';
  const allowedLevels = ['CRECHE', 'NURSERY', 'KINDERGARTEN', 'PRIMARY', 'JUNIOR_HIGH'];
  if (school.educationLevels.some((level) => !allowedLevels.includes(level))) return 'One or more selected education levels are not supported.';
  if (!validEmail(school.schoolEmail) || !validPhone(school.schoolPhone)) return 'Enter valid school contact details.';
  if (school.schoolCategory !== 'BASIC') return 'This registration is for basic schools only.';
  if ([school.region, school.district, school.community, school.physicalAddress].some((field) => typeof field !== 'string' || !field.trim())) {
    return 'Complete the school location details.';
  }
  const location = school.location;
  if (!location || typeof location !== 'object') return 'Select the school’s location.';
  if (!/^[A-Z]{2}-?\d{3}-?\d{4}$/.test(String(location.ghanaPostGpsAddress || '').replace(/\s/g, ''))) return 'Enter a valid GhanaPostGPS digital address.';
  if (!Number.isFinite(location.latitude) || location.latitude < 4 || location.latitude > 12.5 ||
      !Number.isFinite(location.longitude) || location.longitude < -4 || location.longitude > 2.5) return 'Select a valid location within Ghana.';
  if (!['GHANAPOSTGPS_RESOLVED', 'MANUAL_MAP_PIN'].includes(location.locationCaptureMethod)) return 'Confirm how the school location was captured.';
  if (typeof schoolLeadership.headOfSchoolFullName !== 'string' || schoolLeadership.headOfSchoolFullName.trim().length < 3) return 'Enter the head of school’s name.';
  if (typeof schoolLeadership.headOfSchoolPosition !== 'string' || !schoolLeadership.headOfSchoolPosition.trim()) return 'Enter the head of school’s position.';
  if (typeof applicant.fullName !== 'string' || applicant.fullName.trim().length < 3) return 'Enter the applicant’s full name.';
  if (typeof applicant.position !== 'string' || !applicant.position.trim()) return 'Enter the applicant’s position.';
  if (!validEmail(applicant.email) || !validPhone(applicant.phone)) return 'Enter valid applicant contact details.';
  if (!['PROPRIETOR_OWNER', 'HEADTEACHER_HEAD_OF_SCHOOL', 'SCHOOL_ADMINISTRATOR', 'AUTHORIZED_REPRESENTATIVE'].includes(applicant.relationshipToSchool)) return 'Select your relationship to the school.';
  if (applicant.authorityDeclarationAccepted !== true || applicant.accuracyDeclarationAccepted !== true) return 'Accept both declarations before submitting.';
  if (typeof application.formStartedAt !== 'number' || Date.now() - application.formStartedAt < 2500 || Date.now() - application.formStartedAt > 24 * 60 * 60 * 1000) {
    return 'Please review the form and try submitting again.';
  }
  if (application.websiteUrl) return 'The application could not be submitted.';
  return null;
}

module.exports = async function submitSchoolApplication(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, message: 'Method not allowed.' });
  }

  const application = req.body;
  const validationError = validateApplication(application);
  if (validationError) return res.status(400).json({ ok: false, message: validationError });

  const scriptUrl = process.env.NIW_APPS_SCRIPT_URL;
  // Public school registration is authenticated with the dedicated Vercel-to-Apps-Script secret.
  // Keep this aligned with verifyVercelProxySignature_ in the TEST Apps Script.
  const sharedSecret = process.env.NIW_VERCEL_SHARED_SECRET;
  if (!scriptUrl || !sharedSecret) {
    return res.status(503).json({ ok: false, message: 'The registration service is not connected yet. Please contact NiW and try again later.' });
  }

  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const clientIpHash = createHash('sha256').update(`${sharedSecret}:${ip}`).digest('hex');
  const params = {
    application,
    clientIpHash,
    requestUserAgent: String(req.headers['user-agent'] || '').slice(0, 250),
    proxyAction: 'submitSchoolApplication',
  };
  const proxyTimestamp = String(Date.now());
  const signature = createHmac('sha256', sharedSecret)
    .update(`${proxyTimestamp}.${canonicalJson(params)}`)
    .digest('hex');

  try {
    const upstream = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify({
        action: 'submitSchoolApplication',
        params,
        proxyTimestamp,
        proxySignature: signature,
      }),
    });
    const payload = await upstream.json().catch(() => null);
    if (!upstream.ok || !payload || payload.ok !== true) {
      const code = payload?.code || 'REGISTRATION_BACKEND_ERROR';
      const status = code === 'REGISTRY_NOT_CONFIGURED' ? 503 : 502;
      return res.status(status).json({ ok: false, message: payload?.error || 'The application could not be saved. Please try again later.' });
    }
    return res.status(201).json(payload.data);
  } catch (error) {
    return res.status(502).json({ ok: false, message: 'NiW could not connect to the application service. Please try again later.' });
  }
};
