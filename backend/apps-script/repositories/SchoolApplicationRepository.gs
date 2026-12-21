/**
 * Repository selection boundary.
 * Add a PostgreSQL/Supabase implementation behind this interface in a later
 * migration. Business services must only depend on insert/find/update methods.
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
      const spreadsheetId = PropertiesService.getScriptProperties().getProperty('NIW_CENTRAL_SPREADSHEET_ID');
      if (!spreadsheetId) {
        throw apiError_('CENTRAL_REGISTRY_NOT_CONFIGURED', 'The school registration service is not configured yet.', 'REGISTRY_NOT_CONFIGURED');
      }

      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
        const sheetName = 'School_Applications';
        let sheet = spreadsheet.getSheetByName(sheetName);
        if (!sheet) sheet = spreadsheet.insertSheet(sheetName);

        const headers = schoolApplicationHeaders_();
        if (sheet.getLastRow() === 0) {
          sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
          sheet.setFrozenRows(1);
        } else {
          const actual = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 1)).getValues()[0];
          const headersMatch = headers.every(function (header, index) { return actual[index] === header; });
          if (!headersMatch) {
            throw apiError_('REGISTRY_SCHEMA_MISMATCH', 'The school registration table needs administrator attention.');
          }
        }

        const row = headers.map(function (header) {
          return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
        });
        sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
      } finally {
        lock.releaseLock();
      }
    },
  };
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
  ];
}
