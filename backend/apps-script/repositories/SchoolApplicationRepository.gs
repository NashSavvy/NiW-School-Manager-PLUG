/**
 * Repository abstraction. Domain services use these methods rather than
 * manipulating spreadsheet cells directly. A future PostgreSQL adapter can
 * implement the same interface without changing review business rules.
 */
function getSchoolApplicationRepository_() {
  const provider = String(PropertiesService.getScriptProperties().getProperty('NIW_DATA_STORE_PROVIDER') || 'GOOGLE_SHEETS').toUpperCase();
  if (provider === 'GOOGLE_SHEETS') return createGoogleSheetsSchoolApplicationRepository_();
  if (provider === 'POSTGRES_API') {
    throw apiError_('STORAGE_ADAPTER_NOT_INSTALLED', 'The configured data store is not available yet.');
  }
  throw apiError_('STORAGE_PROVIDER_NOT_SUPPORTED', 'The configured data store is not supported.');
}

function createGoogleSheetsSchoolApplicationRepository_() {
  return {
    insert: function (record) {
      const context = getCentralRegistryContext_();
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
        const headers = schoolApplicationHeaders_();
        const row = headers.map(function (header) {
          return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
        });
        sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
      } finally {
        lock.releaseLock();
      }
    },

    list: function (filters, allowedApplicationIds) {
      const context = getCentralRegistryContext_();
      const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
      const headers = schoolApplicationHeaders_();
      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return { items: [], total: 0, page: filters.page, pageSize: filters.pageSize, stats: emptyApplicationStats_() };

      const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
      const records = values.map(function (row) { return rowToRecord_(headers, row); })
        .filter(function (record) { return Boolean(record.Application_ID); });

      const allowedSet = Array.isArray(allowedApplicationIds) ? new Set(allowedApplicationIds) : null;
      const search = String(filters.search || '').toLowerCase();
      const status = String(filters.status || 'ALL').toUpperCase();
      const visible = records.filter(function (record) {
        if (allowedSet && !allowedSet.has(String(record.Application_ID))) return false;
        if (status !== 'ALL' && String(record.Status).toUpperCase() !== status) return false;
        if (!search) return true;
        const haystack = [
          record.School_Full_Name, record.School_Short_Name, record.Application_Reference,
          record.Region, record.District, record.Community, record.Applicant_Email,
        ].join(' ').toLowerCase();
        return haystack.indexOf(search) !== -1;
      }).sort(function (a, b) {
        return String(b.Submitted_At).localeCompare(String(a.Submitted_At));
      });

      const stats = emptyApplicationStats_();
      visible.forEach(function (record) {
        const current = String(record.Status || 'SUBMITTED').toUpperCase();
        if (Object.prototype.hasOwnProperty.call(stats, current)) stats[current] += 1;
        stats.total += 1;
      });

      const start = (filters.page - 1) * filters.pageSize;
      return {
        items: visible.slice(start, start + filters.pageSize).map(applicationSummaryFromRecord_),
        total: visible.length,
        page: filters.page,
        pageSize: filters.pageSize,
        stats: stats,
      };
    },

    findById: function (applicationId) {
      const context = getCentralRegistryContext_();
      const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
      const headers = schoolApplicationHeaders_();
      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return null;
      const idColumn = headers.indexOf('Application_ID') + 1;
      const idValues = sheet.getRange(2, idColumn, lastRow - 1, 1).getValues();
      for (let index = 0; index < idValues.length; index += 1) {
        if (String(idValues[index][0]) === applicationId) {
          const row = sheet.getRange(index + 2, 1, 1, headers.length).getValues()[0];
          return applicationDetailFromRecord_(rowToRecord_(headers, row));
        }
      }
      return null;
    },

    updateById: function (applicationId, updates) {
      const context = getCentralRegistryContext_();
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
        const headers = schoolApplicationHeaders_();
        const lastRow = sheet.getLastRow();
        if (lastRow < 2) return false;
        const idColumn = headers.indexOf('Application_ID') + 1;
        const idValues = sheet.getRange(2, idColumn, lastRow - 1, 1).getValues();
        let sheetRow = -1;
        for (let index = 0; index < idValues.length; index += 1) {
          if (String(idValues[index][0]) === applicationId) { sheetRow = index + 2; break; }
        }
        if (sheetRow === -1) return false;

        Object.keys(updates).forEach(function (key) {
          const column = headers.indexOf(key) + 1;
          if (column > 0) sheet.getRange(sheetRow, column).setValue(safeSheetValue_(updates[key]));
        });
        return true;
      } finally {
        lock.releaseLock();
      }
    },
  };
}

function getCentralRegistryContext_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('NIW_CENTRAL_SPREADSHEET_ID');
  if (!spreadsheetId) throw apiError_('CENTRAL_REGISTRY_NOT_CONFIGURED', 'The central registry has not been configured.', 'REGISTRY_NOT_CONFIGURED');
  return { spreadsheet: SpreadsheetApp.openById(spreadsheetId) };
}

function ensureSchoolApplicationsSheet_(spreadsheet) {
  const headers = schoolApplicationHeaders_();
  let sheet = spreadsheet.getSheetByName('School_Applications');
  if (!sheet) sheet = spreadsheet.insertSheet('School_Applications');

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  const currentCount = Math.max(sheet.getLastColumn(), 1);
  const currentHeaders = sheet.getRange(1, 1, 1, currentCount).getValues()[0]
    .map(function (value) { return String(value || '').trim(); })
    .filter(function (value) { return value !== ''; });
  const expectedPrefixMatches = currentHeaders.every(function (header, index) { return headers[index] === header; });
  if (!expectedPrefixMatches || currentHeaders.length > headers.length) {
    throw apiError_('REGISTRY_SCHEMA_MISMATCH', 'The School_Applications table has a schema that needs administrator attention.');
  }
  if (currentHeaders.length < headers.length) {
    const additions = headers.slice(currentHeaders.length);
    sheet.getRange(1, currentHeaders.length + 1, 1, additions.length).setValues([additions]);
  }
  return sheet;
}

function schoolApplicationHeaders_() {
  return [
    'Application_ID', 'Application_Reference', 'Status', 'Submitted_At', 'Updated_At',
    'School_Full_Name', 'School_Short_Name', 'School_Category', 'Education_Levels_JSON',
    'Ownership_Type', 'Year_Established', 'School_Email', 'School_Phone', 'School_Website',
    'Region', 'District', 'Community', 'Physical_Address', 'GhanaPostGPS_Address',
    'Latitude', 'Longitude', 'Location_Capture_Method', 'Location_Resolution_Status',
    'School_Leadership_JSON', 'Applicant_Profile_JSON', 'Academic_Profile_JSON',
    'Applicant_Email', 'Applicant_Status_Token_Hash', 'Client_IP_Hash', 'Request_User_Agent',
    'Reviewed_By', 'Reviewed_At', 'Decision_Reason', 'Clarification_History_JSON',
    'Provisioning_Status', 'Last_Review_Action',
  ];
}

function rowToRecord_(headers, row) {
  const record = {};
  headers.forEach(function (header, index) { record[header] = row[index]; });
  return record;
}

function emptyApplicationStats_() {
  return {
    total: 0,
    SUBMITTED: 0,
    UNDER_REVIEW: 0,
    CLARIFICATION_REQUESTED: 0,
    APPROVED: 0,
    REJECTED: 0,
  };
}

function parseJsonCell_(value, fallback) {
  try { return value ? JSON.parse(String(value)) : fallback; } catch (error) { return fallback; }
}

function applicationSummaryFromRecord_(record) {
  const leadership = parseJsonCell_(record.School_Leadership_JSON, {});
  return {
    applicationId: String(record.Application_ID || ''),
    applicationReference: String(record.Application_Reference || ''),
    status: String(record.Status || 'SUBMITTED'),
    submittedAt: String(record.Submitted_At || ''),
    updatedAt: String(record.Updated_At || ''),
    reviewedAt: String(record.Reviewed_At || ''),
    school: {
      schoolFullName: String(record.School_Full_Name || ''),
      schoolShortName: String(record.School_Short_Name || ''),
      schoolCategory: String(record.School_Category || 'BASIC'),
      ownershipType: String(record.Ownership_Type || ''),
      educationLevels: parseJsonCell_(record.Education_Levels_JSON, []),
      region: String(record.Region || ''),
      district: String(record.District || ''),
      community: String(record.Community || ''),
      ghanaPostGpsAddress: String(record.GhanaPostGPS_Address || ''),
      latitude: Number(record.Latitude),
      longitude: Number(record.Longitude),
      locationCaptureMethod: String(record.Location_Capture_Method || ''),
      headOfSchoolFullName: String(leadership.headOfSchoolFullName || ''),
    },
  };
}

function applicationDetailFromRecord_(record) {
  const summary = applicationSummaryFromRecord_(record);
  const applicant = parseJsonCell_(record.Applicant_Profile_JSON, {});
  const leadership = parseJsonCell_(record.School_Leadership_JSON, {});
  const location = {
    ghanaPostGpsAddress: summary.school.ghanaPostGpsAddress,
    latitude: summary.school.latitude,
    longitude: summary.school.longitude,
    locationCaptureMethod: summary.school.locationCaptureMethod,
    locationResolutionStatus: String(record.Location_Resolution_Status || ''),
  };
  return {
    ...summary,
    updatedAt: String(record.Updated_At || ''),
    decisionReason: String(record.Decision_Reason || ''),
    reviewedBy: String(record.Reviewed_By || ''),
    provisioningStatus: String(record.Provisioning_Status || ''),
    school: {
      ...summary.school,
      yearEstablished: record.Year_Established ? Number(record.Year_Established) : null,
      schoolEmail: String(record.School_Email || ''),
      schoolPhone: String(record.School_Phone || ''),
      website: String(record.School_Website || ''),
      physicalAddress: String(record.Physical_Address || ''),
      location: location,
    },
    schoolLeadership: leadership,
    applicant: applicant,
    academicProfile: parseJsonCell_(record.Academic_Profile_JSON, {}),
    clarificationHistory: parseJsonCell_(record.Clarification_History_JSON, []),
  };
}

function safeSheetValue_(value) {
  if (typeof value === 'string' && value.charAt(0) === '=') return "'" + value;
  return value;
}
