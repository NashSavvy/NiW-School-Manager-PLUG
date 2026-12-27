/**
 * School Management profile services.
 *
 * School identity is provisioned from the approved registration record. School
 * administrators may maintain operational profile fields, but immutable school
 * identifiers and the registered legal name remain under NiW-controlled review.
 * Crest files are stored privately in the school's provisioned Crest folder.
 */

function getSchoolManagementWorkspace_(params) {
  var context = getSchoolAcademicContext_(params);
  var profile = schoolManagementReadProfile_(context);
  profile = schoolManagementBackfillRegistrationFields_(context, profile);
  return { profile: schoolManagementPublicProfile_(profile.record) };
}

function updateSchoolProfile_(params) {
  var context = getSchoolAcademicContext_(params);
  var input = params && params.profile && typeof params.profile === 'object' ? params.profile : {};
  var fieldMap = {
    schoolMotto: 'School_Motto',
    district: 'District',
    streetAddress: 'Street_Address',
    schoolPhone: 'School_Phone',
    alternatePhone: 'Alternate_Phone',
    officialEmail: 'Official_Email',
    headteacherName: 'Headteacher_Name',
    headteacherPosition: 'Headteacher_Position',
    headteacherPhone: 'Headteacher_Phone'
  };
  var keys = Object.keys(input);
  if (!keys.length) throw apiError_('EMPTY_SCHOOL_PROFILE_UPDATE', 'Enter at least one school profile change.');
  var unsupported = keys.filter(function (key) { return !Object.prototype.hasOwnProperty.call(fieldMap, key); });
  if (unsupported.length) throw apiError_('SCHOOL_PROFILE_FIELD_NOT_EDITABLE', 'One or more submitted fields cannot be edited from the school workspace.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var profile = schoolManagementReadProfile_(context);
    var updated = profile.values.slice();
    var record = Object.assign({}, profile.record);
    var changed = [];
    keys.forEach(function (key) {
      var header = fieldMap[key];
      var value;
      if (key === 'schoolMotto') value = schoolManagementText_(input[key], 200, false, 'School motto');
      else if (key === 'district') value = schoolManagementText_(input[key], 120, true, 'Operational district');
      else if (key === 'streetAddress') value = schoolManagementText_(input[key], 500, true, 'School address');
      else if (key === 'schoolPhone') value = schoolManagementPhone_(input[key], true, 'School contact number');
      else if (key === 'alternatePhone' || key === 'headteacherPhone') value = schoolManagementPhone_(input[key], false, key === 'alternatePhone' ? 'Alternate contact number' : 'Head of School contact number');
      else if (key === 'officialEmail') value = schoolManagementEmail_(input[key]);
      else if (key === 'headteacherName') value = schoolManagementText_(input[key], 180, true, 'Head of School name');
      else if (key === 'headteacherPosition') value = schoolManagementText_(input[key], 120, true, 'Head of School position');
      record[header] = value;
      var column = profile.headers.indexOf(header);
      if (column < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet is missing a required field.');
      updated[column] = value;
      changed.push(header);
    });

    // Required profile values must remain valid after every partial update.
    schoolManagementText_(record.District, 120, true, 'Operational district');
    schoolManagementText_(record.Street_Address, 500, true, 'School address');
    schoolManagementPhone_(record.School_Phone, true, 'School contact number');
    schoolManagementEmail_(record.Official_Email);
    schoolManagementText_(record.Headteacher_Name, 180, true, 'Head of School name');
    schoolManagementText_(record.Headteacher_Position, 120, true, 'Head of School position');

    var now = new Date().toISOString();
    var updatedColumn = profile.headers.indexOf('Updated_At');
    if (updatedColumn < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet is missing its update timestamp.');
    updated[updatedColumn] = now;
    record.Updated_At = now;
    profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([updated]);

    try {
      writeAcademicAudit_(context, 'UPDATE_SCHOOL_PROFILE', 'SCHOOL_MANAGEMENT', 'SCHOOL_PROFILE',
        context.schoolId, 'Updated school profile fields: ' + changed.join(', ') + '.');
    } catch (auditError) {
      profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([profile.values]);
      throw auditError;
    }
    return { profile: schoolManagementPublicProfile_(record) };
  } finally {
    lock.releaseLock();
  }
}

function getSchoolCrest_(params) {
  var context = getSchoolAcademicContext_(params);
  var profile = schoolManagementReadProfile_(context);
  var fileId = String(profile.record.Crest_Drive_File_ID || '').trim();
  if (!fileId) return { hasCrest: false, dataUrl: '', fileName: '' };

  var folder = schoolManagementCrestFolder_(context);
  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (error) {
    throw apiError_('SCHOOL_CREST_NOT_FOUND', 'The saved school logo could not be found in the school workspace.');
  }
  if (!schoolManagementFileBelongsToFolder_(file, folder.getId())) {
    throw apiError_('SCHOOL_CREST_OWNERSHIP_MISMATCH', 'The saved school logo is not stored in this school’s Crest folder.');
  }
  var blob = file.getBlob();
  var bytes = blob.getBytes();
  if (bytes.length > 2 * 1024 * 1024) throw apiError_('SCHOOL_CREST_TOO_LARGE', 'The saved school logo exceeds the allowed file size.');
  var mimeType = String(file.getMimeType() || '');
  if (!schoolManagementImageMatchesMime_(bytes, mimeType)) {
    throw apiError_('SCHOOL_CREST_INVALID_FILE', 'The saved school logo is not a supported PNG, JPEG or WebP image.');
  }
  return {
    hasCrest: true,
    fileName: file.getName(),
    mimeType: mimeType,
    dataUrl: 'data:' + mimeType + ';base64,' + Utilities.base64Encode(bytes),
    updatedAt: String(profile.record.Crest_Updated_At || '')
  };
}

function uploadSchoolCrest_(params) {
  var context = getSchoolAcademicContext_(params);
  var input = params || {};
  var mimeType = String(input.mimeType || '').toLowerCase().trim();
  var base64 = String(input.base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  if (['image/png', 'image/jpeg', 'image/webp'].indexOf(mimeType) < 0) {
    throw apiError_('SCHOOL_CREST_INVALID_TYPE', 'Upload a PNG, JPEG or WebP image.');
  }
  if (!base64 || base64.length > 2800000) throw apiError_('SCHOOL_CREST_TOO_LARGE', 'The school logo must not exceed 2 MB.');
  var bytes;
  try { bytes = Utilities.base64Decode(base64); }
  catch (decodeError) { throw apiError_('SCHOOL_CREST_INVALID_FILE', 'The selected school logo could not be read.'); }
  if (!bytes.length || bytes.length > 2 * 1024 * 1024 || !schoolManagementImageMatchesMime_(bytes, mimeType)) {
    throw apiError_('SCHOOL_CREST_INVALID_FILE', 'The file contents do not match a supported image or exceed the 2 MB limit.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var createdFile = null;
  var profile = null;
  var updated = null;
  try {
    profile = schoolManagementReadProfile_(context);
    var folder = schoolManagementCrestFolder_(context);
    var fileName = schoolManagementCrestFileName_(input.fileName, mimeType);
    var blob = Utilities.newBlob(bytes, mimeType, fileName);
    createdFile = folder.createFile(blob);
    createdFile.setDescription('NIW_SCHOOL_CREST;SCHOOL_ID=' + context.schoolId);

    updated = profile.values.slice();
    var now = new Date().toISOString();
    var crestColumn = profile.headers.indexOf('Crest_Drive_File_ID');
    var crestUpdatedColumn = profile.headers.indexOf('Crest_Updated_At');
    var updatedColumn = profile.headers.indexOf('Updated_At');
    if (crestColumn < 0 || crestUpdatedColumn < 0 || updatedColumn < 0) {
      throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet is missing logo metadata fields.');
    }
    updated[crestColumn] = createdFile.getId();
    updated[crestUpdatedColumn] = now;
    updated[updatedColumn] = now;
    profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([updated]);
    try {
      writeAcademicAudit_(context, 'UPLOAD_SCHOOL_CREST', 'SCHOOL_MANAGEMENT', 'SCHOOL_CREST',
        createdFile.getId(), 'Uploaded a new school logo. The previous logo file was retained in the school Crest folder.');
    } catch (auditError) {
      profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([profile.values]);
      throw auditError;
    }
    return {
      uploaded: true,
      fileName: createdFile.getName(),
      updatedAt: now,
      profile: schoolManagementPublicProfile_(schoolManagementRecordFromRow_(profile.headers, updated))
    };
  } catch (error) {
    if (createdFile) {
      try { createdFile.setTrashed(true); } catch (cleanupError) {
        console.error('Could not roll back an uncommitted school crest file: ' + cleanupError);
      }
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function schoolManagementReadProfile_(context) {
  var sheet = context.spreadsheet.getSheetByName('School_Profile');
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 1) {
    throw apiError_('SCHOOL_PROFILE_NOT_FOUND', 'The school profile has not been provisioned.');
  }
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function (value) { return String(value || '').trim(); });
  var required = [
    'School_ID','School_Code','School_Name','School_Motto','District','Street_Address',
    'School_Phone','Official_Email','Headteacher_Name','Headteacher_Position',
    'Crest_Drive_File_ID','Crest_Updated_At','Registration_Application_ID','Updated_At'
  ];
  var missing = required.filter(function (header) { return headers.indexOf(header) < 0; });
  if (missing.length) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet does not match the approved workbook schema.');
  var schoolIndex = headers.indexOf('School_ID');
  var matches = [];
  for (var index = 1; index < rows.length; index++) {
    if (String(rows[index][schoolIndex] || '') === String(context.schoolId)) {
      matches.push({ rowNumber: index + 1, values: rows[index] });
    }
  }
  if (!matches.length) throw apiError_('SCHOOL_PROFILE_NOT_FOUND', 'The school profile record was not found.');
  if (matches.length > 1) throw apiError_('DUPLICATE_SCHOOL_PROFILE', 'Duplicate school profile records were found. No changes were made.');
  return {
    sheet: sheet,
    headers: headers,
    rowNumber: matches[0].rowNumber,
    values: matches[0].values,
    record: schoolManagementRecordFromRow_(headers, matches[0].values)
  };
}

function schoolManagementBackfillRegistrationFields_(context, profile) {
  var needsName = !String(profile.record.Headteacher_Name || '').trim();
  var needsPosition = !String(profile.record.Headteacher_Position || '').trim();
  var applicationId = String(profile.record.Registration_Application_ID || '').trim();
  if ((!needsName && !needsPosition) || !applicationId) return profile;

  var application = getSchoolApplicationRepository_().findById(applicationId);
  if (!application || String(application.status || '').toUpperCase() !== 'APPROVED') return profile;
  var leadership = application.schoolLeadership || {};
  var name = needsName ? String(leadership.headOfSchoolFullName || '').trim() : '';
  var position = needsPosition ? String(leadership.headOfSchoolPosition || '').trim() : '';
  if (!name && !position) return profile;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var latest = schoolManagementReadProfile_(context);
    var updated = latest.values.slice();
    var changed = [];
    if (name && !String(latest.record.Headteacher_Name || '').trim()) {
      updated[latest.headers.indexOf('Headteacher_Name')] = schoolManagementText_(name, 180, true, 'Head of School name');
      changed.push('Headteacher_Name');
    }
    if (position && !String(latest.record.Headteacher_Position || '').trim()) {
      updated[latest.headers.indexOf('Headteacher_Position')] = schoolManagementText_(position, 120, true, 'Head of School position');
      changed.push('Headteacher_Position');
    }
    if (!changed.length) return latest;
    var now = new Date().toISOString();
    updated[latest.headers.indexOf('Updated_At')] = now;
    latest.sheet.getRange(latest.rowNumber, 1, 1, latest.headers.length).setValues([updated]);
    try {
      writeAcademicAudit_(context, 'BACKFILL_SCHOOL_REGISTRATION_PROFILE', 'SCHOOL_MANAGEMENT', 'SCHOOL_PROFILE',
        context.schoolId, 'Restored missing Head of School registration fields from the approved application: ' + changed.join(', ') + '.');
    } catch (auditError) {
      latest.sheet.getRange(latest.rowNumber, 1, 1, latest.headers.length).setValues([latest.values]);
      throw auditError;
    }
    return schoolManagementReadProfile_(context);
  } finally {
    lock.releaseLock();
  }
}

function schoolManagementCrestFolder_(context) {
  var central = getCentralRegistryContext_().spreadsheet;
  var registry = central.getSheetByName('Workspace_Registry');
  var workspace = findCentralRecord_(registry, 'School_ID', context.schoolId);
  if (!workspace || String(workspace.Provisioning_Status || '') !== 'SUCCEEDED' || !workspace.Crest_Folder_ID) {
    throw apiError_('SCHOOL_CREST_FOLDER_UNAVAILABLE', 'The school Crest folder is not available.');
  }
  var folder = DriveApp.getFolderById(String(workspace.Crest_Folder_ID));
  var description = String(folder.getDescription() || '');
  if (description.split(';').indexOf('SCHOOL_ID=' + context.schoolId) < 0 ||
      description.split(';').indexOf('PURPOSE=SCHOOL_CRESTS') < 0) {
    throw apiError_('SCHOOL_CREST_FOLDER_OWNERSHIP_MISMATCH', 'The Crest folder does not belong to this school.');
  }
  return folder;
}

function schoolManagementFileBelongsToFolder_(file, folderId) {
  var parents = file.getParents();
  while (parents.hasNext()) {
    if (String(parents.next().getId()) === String(folderId)) return true;
  }
  return false;
}

function schoolManagementImageMatchesMime_(bytes, mimeType) {
  if (!bytes || !bytes.length) return false;
  var b = bytes.map(function (value) { return value & 255; });
  if (mimeType === 'image/png') return b.length >= 8 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 && b[4] === 13 && b[5] === 10 && b[6] === 26 && b[7] === 10;
  if (mimeType === 'image/jpeg') return b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255;
  if (mimeType === 'image/webp') return b.length >= 12 && b[0] === 82 && b[1] === 73 && b[2] === 70 && b[3] === 70 && b[8] === 87 && b[9] === 69 && b[10] === 66 && b[11] === 80;
  return false;
}

function schoolManagementCrestFileName_(value, mimeType) {
  var extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : 'webp';
  var base = String(value || 'school-crest').replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '_').replace(/^_+|_+$/g, '').substring(0, 50);
  return (base || 'school-crest') + '.' + extension;
}

function schoolManagementText_(value, maxLength, required, label) {
  var text = String(value === undefined || value === null ? '' : value).trim();
  if (text.length > maxLength || (required && !text)) {
    throw apiError_('INVALID_SCHOOL_PROFILE_FIELD', 'Enter a valid ' + label.toLowerCase() + '.');
  }
  return text.charAt(0) === '=' ? "'" + text : text;
}

function schoolManagementEmail_(value) {
  var email = schoolManagementText_(value, 180, true, 'Official email address').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw apiError_('INVALID_SCHOOL_PROFILE_EMAIL', 'Enter a valid official school email address.');
  return email;
}

function schoolManagementPhone_(value, required, label) {
  var phone = schoolManagementText_(value, 40, required, label);
  var digits = phone.replace(/\D/g, '');
  if ((required && digits.length < 9) || (digits.length > 0 && (digits.length < 9 || digits.length > 15))) {
    throw apiError_('INVALID_SCHOOL_PROFILE_PHONE', 'Enter a valid ' + label.toLowerCase() + '.');
  }
  return phone;
}

function schoolManagementRecordFromRow_(headers, values) {
  var record = {};
  headers.forEach(function (header, index) {
    var value = values[index];
    if (value instanceof Date) value = Utilities.formatDate(value, 'UTC', 'yyyy-MM-dd');
    record[header] = value === null || value === undefined ? '' : value;
  });
  return record;
}

function schoolManagementPublicProfile_(record) {
  var fields = [
    'School_ID','School_Code','School_Name','School_Motto','School_Category','Ownership_Type',
    'Region','District','Community','Street_Address','GhanaPostGPS','School_Phone',
    'Alternate_Phone','Official_Email','Headteacher_Name','Headteacher_Position',
    'Headteacher_Phone','Crest_Updated_At','Updated_At'
  ];
  var result = {};
  fields.forEach(function (field) { result[field] = String(record[field] === undefined || record[field] === null ? '' : record[field]); });
  return result;
}
