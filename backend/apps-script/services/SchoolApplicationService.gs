/** School application domain service — storage independent. */
const NIW_ALLOWED_LEVELS_ = ['CRECHE', 'NURSERY', 'KINDERGARTEN', 'PRIMARY', 'JUNIOR_HIGH'];
const NIW_ALLOWED_OWNERSHIP_ = ['PRIVATE', 'PUBLIC_GOVERNMENT', 'MISSION_FAITH_BASED', 'COMMUNITY'];
const NIW_ALLOWED_RELATIONSHIPS_ = [
  'PROPRIETOR_OWNER',
  'HEADTEACHER_HEAD_OF_SCHOOL',
  'SCHOOL_ADMINISTRATOR',
  'AUTHORIZED_REPRESENTATIVE',
];

function submitSchoolApplication_(requestParams) {
  const application = requestParams && requestParams.application;
  validateSchoolApplication_(application);

  if (application.websiteUrl) {
    // Return a generic success-shaped response to discourage bot probing, but
    // do not store honeypot submissions or issue a reference.
    throw apiError_('SUBMISSION_NOT_ACCEPTED', 'The application could not be submitted.');
  }

  enforcePublicRegistrationRateLimit_(requestParams.clientIpHash);

  const now = new Date().toISOString();
  const rawStatusCode = createOpaqueToken_();
  const applicationId = Utilities.getUuid();
  const applicationReference = 'NIW-APP-' + Utilities.getUuid().replace(/-/g, '').substring(0, 10).toUpperCase();
  const school = application.school;
  const location = school.location;

  const record = {
    Application_ID: applicationId,
    Application_Reference: applicationReference,
    Status: 'SUBMITTED',
    Submitted_At: now,
    Updated_At: now,
    School_Full_Name: cleanText_(school.schoolFullName, 180),
    School_Short_Name: cleanText_(school.schoolShortName, 80),
    School_Category: 'BASIC',
    Education_Levels_JSON: JSON.stringify(school.educationLevels),
    Ownership_Type: school.ownershipType,
    Year_Established: school.yearEstablished || '',
    School_Email: cleanText_(school.schoolEmail, 180).toLowerCase(),
    School_Phone: cleanText_(school.schoolPhone, 40),
    School_Website: cleanText_(school.website, 240),
    Region: cleanText_(school.region, 80),
    District: cleanText_(school.district, 120),
    Community: cleanText_(school.community, 120),
    Physical_Address: cleanText_(school.physicalAddress, 500),
    GhanaPostGPS_Address: normalizeGpsAddress_(location.ghanaPostGpsAddress),
    Latitude: Number(location.latitude),
    Longitude: Number(location.longitude),
    Location_Capture_Method: location.locationCaptureMethod,
    Location_Resolution_Status: location.locationResolutionStatus,
    School_Leadership_JSON: JSON.stringify(application.schoolLeadership),
    Applicant_Profile_JSON: JSON.stringify(application.applicant),
    Academic_Profile_JSON: JSON.stringify(application.academicProfile || {}),
    Applicant_Email: cleanText_(application.applicant.email, 180).toLowerCase(),
    Applicant_Status_Token_Hash: sha256Hex_(rawStatusCode),
    Client_IP_Hash: cleanText_(requestParams.clientIpHash, 100),
    Request_User_Agent: cleanText_(requestParams.requestUserAgent, 250),
  };

  const repository = getSchoolApplicationRepository_();
  repository.insert(record);

  return {
    ok: true,
    applicationReference: applicationReference,
    statusAccessCode: rawStatusCode,
    status: 'SUBMITTED',
    submittedAt: now,
  };
}

function validateSchoolApplication_(application) {
  if (!application || typeof application !== 'object') {
    throw apiError_('INVALID_APPLICATION', 'Please complete the school application form.');
  }

  const school = application.school || {};
  const location = school.location || {};
  const applicant = application.applicant || {};
  const leadership = application.schoolLeadership || {};
  const levels = school.educationLevels;

  const required = [
    school.schoolFullName, school.ownershipType, school.schoolEmail, school.schoolPhone,
    school.region, school.district, school.community, school.physicalAddress,
    location.ghanaPostGpsAddress, applicant.fullName, applicant.position, applicant.email,
    applicant.phone, applicant.relationshipToSchool, leadership.headOfSchoolFullName,
    leadership.headOfSchoolPosition,
  ];
  if (required.some(function (value) { return typeof value !== 'string' || !value.trim(); })) {
    throw apiError_('INVALID_APPLICATION', 'Some required application details are missing.');
  }

  if (String(school.schoolFullName).trim().length < 3 || String(applicant.fullName).trim().length < 3) {
    throw apiError_('INVALID_APPLICATION', 'Enter the full school and applicant names.');
  }
  if (school.schoolCategory !== 'BASIC') {
    throw apiError_('INVALID_APPLICATION', 'The initial registration service accepts basic schools only.');
  }
  if (school.yearEstablished !== undefined && school.yearEstablished !== '' &&
      (!Number.isInteger(Number(school.yearEstablished)) || Number(school.yearEstablished) < 1800 || Number(school.yearEstablished) > new Date().getFullYear())) {
    throw apiError_('INVALID_APPLICATION', 'Enter a valid school establishment year.');
  }
  if (school.ownershipType !== NIW_ALLOWED_OWNERSHIP_.find(function (value) { return value === school.ownershipType; })) {
    throw apiError_('INVALID_APPLICATION', 'Select a valid school ownership type.');
  }
  if (!Array.isArray(levels) || !levels.length || levels.some(function (level) { return NIW_ALLOWED_LEVELS_.indexOf(level) === -1; })) {
    throw apiError_('INVALID_APPLICATION', 'Select one or more supported basic-school education levels.');
  }
  if (!isValidEmail_(school.schoolEmail) || !isValidEmail_(applicant.email) ||
      !isValidPhone_(school.schoolPhone) || !isValidPhone_(applicant.phone)) {
    throw apiError_('INVALID_APPLICATION', 'Enter valid school and applicant contact details.');
  }
  if (NIW_ALLOWED_RELATIONSHIPS_.indexOf(applicant.relationshipToSchool) === -1) {
    throw apiError_('INVALID_APPLICATION', 'Select your relationship to the school.');
  }
  if (applicant.authorityDeclarationAccepted !== true || applicant.accuracyDeclarationAccepted !== true) {
    throw apiError_('INVALID_APPLICATION', 'Accept both applicant declarations before submitting.');
  }

  const gpsAddress = normalizeGpsAddress_(location.ghanaPostGpsAddress);
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  if (!gpsAddress || !Number.isFinite(latitude) || latitude < 4 || latitude > 12.5 ||
      !Number.isFinite(longitude) || longitude < -4 || longitude > 2.5) {
    throw apiError_('INVALID_LOCATION', 'Enter a valid GhanaPostGPS address and confirm the school location on the map.');
  }
  if (['GHANAPOSTGPS_RESOLVED', 'MANUAL_MAP_PIN'].indexOf(location.locationCaptureMethod) === -1 ||
      ['RESOLVED', 'MANUAL_CONFIRMED'].indexOf(location.locationResolutionStatus) === -1) {
    throw apiError_('INVALID_LOCATION', 'Confirm the school location using GhanaPostGPS or a manual map pin.');
  }
  if (String(leadership.headOfSchoolFullName).trim().length < 3 || String(leadership.headOfSchoolPosition).trim().length < 2) {
    throw apiError_('INVALID_APPLICATION', 'Enter the head of school’s name and position.');
  }

  if (application.formStartedAt && (Date.now() - Number(application.formStartedAt) < 2500 || Date.now() - Number(application.formStartedAt) > 24 * 60 * 60 * 1000)) {
    throw apiError_('INVALID_APPLICATION', 'Please review the form and try submitting again.');
  }
}

function enforcePublicRegistrationRateLimit_(clientIpHash) {
  if (!clientIpHash || String(clientIpHash).length < 32) {
    throw apiError_('INVALID_PROXY_CONTEXT', 'The application could not be verified. Please try again.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const key = 'NIW_REG_RATE_' + String(clientIpHash).substring(0, 80);
    const current = Number(cache.get(key) || 0);
    if (current >= 5) {
      throw apiError_('RATE_LIMITED', 'Too many applications have been submitted from this connection. Please try again later.');
    }
    cache.put(key, String(current + 1), 3600);
  } finally {
    lock.releaseLock();
  }
}

function createOpaqueToken_() {
  return (Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '')).toUpperCase();
}

function sha256Hex_(value) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8));
}

function normalizeGpsAddress_(value) {
  const compact = String(value || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{2}\d{7}$/.test(compact)) return '';
  return compact.substring(0, 2) + '-' + compact.substring(2, 5) + '-' + compact.substring(5);
}

function isValidEmail_(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function isValidPhone_(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

function cleanText_(value, maxLength) {
  let result = String(value === undefined || value === null ? '' : value).trim();
  if (result.length > maxLength) result = result.substring(0, maxLength);
  // Prevent untrusted free text from becoming a spreadsheet formula.
  if (result.charAt(0) === '=') result = "'" + result;
  return result;
}
