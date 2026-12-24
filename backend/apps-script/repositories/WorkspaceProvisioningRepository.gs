/**
 * Central registry repository for school identities and workspace provisioning.
 * The service layer never manipulates central spreadsheet cells directly.
 */
function getWorkspaceProvisioningRepository_() {
  var spreadsheet = getCentralRegistryContext_().spreadsheet;
  var definitions = {
    School_Directory: [
      'School_ID','School_Code','Application_ID','School_Full_Name','School_Category','Ownership_Type',
      'Account_Status','Approved_At','Primary_Admin_Name','Primary_Admin_Email','Primary_Admin_Phone',
      'Drive_Folder_ID','Workbook_ID','Created_At','Updated_At'
    ],
    Workspace_Registry: [
      'School_ID','Application_ID','Drive_Folder_ID','Crest_Folder_ID','Reports_Folder_ID',
      'Imports_Folder_ID','Exports_Folder_ID','Backups_Folder_ID','Workbook_ID','Template_Version',
      'Schema_Version','Provisioning_Job_ID','Provisioning_Status','Attempt_Count',
      'Last_Successful_Step','Last_Error_Code','Created_At','Updated_At','Provisioning_Lock_Token','Provisioning_Lock_Until'
    ],
    Workspace_Provisioning_Logs: [
      'Log_ID','Job_ID','School_ID','Application_ID','Step_Code','Step_Status','Attempt_Number',
      'Resource_Type','Resource_ID','Idempotency_Key','Error_Code','Error_Summary',
      'Actor_ID','Actor_Email','Started_At','Completed_At'
    ],
    Counter_Sequences: ['Sequence_Name','Last_Value','Updated_At'],
  };
  var schemaLock = LockService.getScriptLock();
  schemaLock.waitLock(20000);
  try {
    Object.keys(definitions).forEach(function (name) {
      ensureCentralRegistryTable_(spreadsheet, name, definitions[name]);
    });
  } finally {
    schemaLock.releaseLock();
  }

  return {
    spreadsheet: spreadsheet,
    reserveSchoolIdentity: function (application, actor) {
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        var schoolSheet = spreadsheet.getSheetByName('School_Directory');
        var workspaceSheet = spreadsheet.getSheetByName('Workspace_Registry');
        var existing = findCentralRecord_(schoolSheet, 'Application_ID', application.applicationId);
        if (existing) {
          var workspace = findCentralRecord_(workspaceSheet, 'Application_ID', application.applicationId);
          if (!workspace) {
            // Recover a partial reservation if the directory row was written
            // but the workspace row was not.
            var recoveredAt = new Date().toISOString();
            var recoveredJobId = 'PROV-' + String(existing.School_ID);
            var recoveredWorkspace = {
              School_ID: existing.School_ID,
              Application_ID: application.applicationId,
              Drive_Folder_ID: existing.Drive_Folder_ID || '',
              Crest_Folder_ID: '',
              Reports_Folder_ID: '',
              Imports_Folder_ID: '',
              Exports_Folder_ID: '',
              Backups_Folder_ID: '',
              Workbook_ID: existing.Workbook_ID || '',
              Template_Version: NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
              Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
              Provisioning_Job_ID: recoveredJobId,
              Provisioning_Status: 'RETRY_PENDING',
              Attempt_Count: 0,
              Last_Successful_Step: 'IDENTITY_RESERVED',
              Last_Error_Code: '',
              Created_At: recoveredAt,
              Updated_At: recoveredAt,
              Provisioning_Lock_Token: '',
              Provisioning_Lock_Until: '',
            };
            appendCentralRecord_(workspaceSheet, definitions.Workspace_Registry, recoveredWorkspace);
            workspace = recoveredWorkspace;
          }
          return { school: existing, workspace: workspace, created: false };
        }

        var schoolIdNumber = nextCentralSequence_(spreadsheet, 'SCHOOL_ID');
        var schoolCodeNumber = nextCentralSequence_(spreadsheet, 'SCHOOL_CODE');
        var schoolId = 'SCH-' + String(schoolIdNumber).padStart(6, '0');
        var schoolCode = 'NIW-' + String(schoolCodeNumber).padStart(6, '0');
        var now = new Date().toISOString();
        var school = {
          School_ID: schoolId,
          School_Code: schoolCode,
          Application_ID: application.applicationId,
          School_Full_Name: application.school.schoolFullName,
          School_Category: application.school.schoolCategory || 'BASIC',
          Ownership_Type: application.school.ownershipType,
          Account_Status: 'PROVISIONING',
          Approved_At: now,
          Primary_Admin_Name: application.applicant.fullName,
          Primary_Admin_Email: String(application.applicant.email || '').toLowerCase(),
          Primary_Admin_Phone: application.applicant.phone || '',
          Drive_Folder_ID: '',
          Workbook_ID: '',
          Created_At: now,
          Updated_At: now,
        };
        appendCentralRecord_(schoolSheet, definitions.School_Directory, school);
        var jobId = 'PROV-' + schoolId;
        var workspaceRecord = {
          School_ID: schoolId,
          Application_ID: application.applicationId,
          Drive_Folder_ID: '',
          Crest_Folder_ID: '',
          Reports_Folder_ID: '',
          Imports_Folder_ID: '',
          Exports_Folder_ID: '',
          Backups_Folder_ID: '',
          Workbook_ID: '',
          Template_Version: NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
          Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
          Provisioning_Job_ID: jobId,
          Provisioning_Status: 'QUEUED',
          Attempt_Count: 0,
          Last_Successful_Step: 'IDENTITY_RESERVED',
          Last_Error_Code: '',
          Created_At: now,
          Updated_At: now,
          Provisioning_Lock_Token: '',
          Provisioning_Lock_Until: '',
        };
        appendCentralRecord_(workspaceSheet, definitions.Workspace_Registry, workspaceRecord);
        return { school: school, workspace: workspaceRecord, created: true };
      } finally {
        lock.releaseLock();
      }
    },
    findSchoolByApplicationId: function (applicationId) {
      return findCentralRecord_(spreadsheet.getSheetByName('School_Directory'), 'Application_ID', applicationId);
    },
    findWorkspaceByApplicationId: function (applicationId) {
      return findCentralRecord_(spreadsheet.getSheetByName('Workspace_Registry'), 'Application_ID', applicationId);
    },
    claimProvisioning: function (schoolId, token, lockUntil, allowCompletedRecovery) {
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        var sheet = spreadsheet.getSheetByName('Workspace_Registry');
        var workspace = findCentralRecord_(sheet, 'School_ID', schoolId);
        if (!workspace) throw apiError_('WORKSPACE_NOT_FOUND', 'The school workspace registry record was not found.');
        var state = String(workspace.Provisioning_Status || '');
        if (state === 'SUCCEEDED' && !allowCompletedRecovery) {
          return { claimed: false, alreadySucceeded: true, workspace: workspace };
        }
        var currentExpiry = new Date(String(workspace.Provisioning_Lock_Until || '')).getTime();
        if (state === 'IN_PROGRESS' && Number.isFinite(currentExpiry) && currentExpiry > Date.now()) {
          throw apiError_('PROVISIONING_ALREADY_RUNNING', 'Workspace provisioning is already running for this school.');
        }
        var attempt = Number(workspace.Attempt_Count || 0) + 1;
        var now = new Date().toISOString();
        updateCentralRecord_(sheet, 'School_ID', schoolId, {
          Provisioning_Status: 'IN_PROGRESS',
          Attempt_Count: attempt,
          Provisioning_Lock_Token: token,
          Provisioning_Lock_Until: lockUntil,
          Last_Error_Code: '',
          Updated_At: now,
        });
        return { claimed: true, attemptCount: attempt };
      } finally {
        lock.releaseLock();
      }
    },
    releaseProvisioning: function (schoolId, token, updates) {
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        var sheet = spreadsheet.getSheetByName('Workspace_Registry');
        var workspace = findCentralRecord_(sheet, 'School_ID', schoolId);
        if (!workspace || String(workspace.Provisioning_Lock_Token || '') !== String(token)) return false;
        var cleanUpdates = Object.assign({}, updates, {
          Provisioning_Lock_Token: '',
          Provisioning_Lock_Until: '',
          Updated_At: new Date().toISOString(),
        });
        return updateCentralRecord_(sheet, 'School_ID', schoolId, cleanUpdates);
      } finally {
        lock.releaseLock();
      }
    },
    updateWorkspace: function (schoolId, updates) {
      return updateCentralRecord_(spreadsheet.getSheetByName('Workspace_Registry'), 'School_ID', schoolId, updates);
    },
    updateSchool: function (schoolId, updates) {
      return updateCentralRecord_(spreadsheet.getSheetByName('School_Directory'), 'School_ID', schoolId, updates);
    },
    appendLog: function (log) {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        appendCentralRecord_(spreadsheet.getSheetByName('Workspace_Provisioning_Logs'), definitions.Workspace_Provisioning_Logs, log);
      } finally {
        lock.releaseLock();
      }
    },
    listLogs: function (schoolId) {
      var sheet = spreadsheet.getSheetByName('Workspace_Provisioning_Logs');
      var headers = definitions.Workspace_Provisioning_Logs;
      var last = sheet.getLastRow();
      if (last < 2) return [];
      return sheet.getRange(2,1,last-1,headers.length).getValues().map(function (row) {
        var record = {};
        headers.forEach(function (header,index) { record[header] = row[index]; });
        return record;
      }).filter(function (record) { return String(record.School_ID) === String(schoolId); })
        .sort(function (a,b) { return String(a.Started_At).localeCompare(String(b.Started_At)); });
    },
  };
}

function ensureCentralRegistryTable_(spreadsheet, name, headers) {
  var sheet = spreadsheet.getSheetByName(name);
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1,1,1,headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  var current = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  while (current.length && current[current.length-1] === '') current.pop();
  var matches = current.every(function (header,index) { return headers[index] === header; });
  if (!matches || current.length > headers.length) {
    throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH', 'The central registry table "' + name + '" requires administrator review.');
  }
  if (current.length < headers.length) {
    sheet.getRange(1,current.length+1,1,headers.length-current.length).setValues([headers.slice(current.length)]);
  }
  sheet.setFrozenRows(1);
  return sheet;
}

function findCentralRecord_(sheet, keyHeader, keyValue) {
  if (!sheet || sheet.getLastRow() < 2) return null;
  var headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
  var keyIndex = headers.indexOf(keyHeader);
  if (keyIndex < 0) throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH', 'A required central registry key is missing.');
  var rows = sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for (var index=0; index<rows.length; index++) {
    if (String(rows[index][keyIndex] || '') === String(keyValue)) {
      var record = {};
      headers.forEach(function (header,col) { record[header] = rows[index][col]; });
      record.__rowNumber = index + 2;
      return record;
    }
  }
  return null;
}

function appendCentralRecord_(sheet, headers, record) {
  var row = headers.map(function (header) {
    var value = Object.prototype.hasOwnProperty.call(record,header) ? record[header] : '';
    return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
  });
  sheet.getRange(sheet.getLastRow()+1,1,1,headers.length).setValues([row]);
}

function updateCentralRecord_(sheet, keyHeader, keyValue, updates) {
  var record = findCentralRecord_(sheet,keyHeader,keyValue);
  if (!record) return false;
  var headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
  Object.keys(updates).forEach(function (key) {
    var column = headers.indexOf(key) + 1;
    if (column > 0) {
      var value = updates[key];
      if (typeof value === 'string' && value.charAt(0) === '=') value = "'" + value;
      sheet.getRange(record.__rowNumber,column).setValue(value);
    }
  });
  return true;
}

function nextCentralSequence_(spreadsheet, name) {
  var sheet = spreadsheet.getSheetByName('Counter_Sequences');
  var prefix = name === 'SCHOOL_ID' ? 'SCH-' : 'NIW-';
  var identitySheet = spreadsheet.getSheetByName('School_Directory');
  var idColumn = name === 'SCHOOL_ID' ? 1 : 2;
  var existingMaximum = 0;
  if (identitySheet && identitySheet.getLastRow() >= 2) {
    identitySheet.getRange(2,idColumn,identitySheet.getLastRow()-1,1).getDisplayValues().forEach(function (row) {
      var value = String(row[0] || '');
      if (value.indexOf(prefix) !== 0) return;
      var suffix = value.substring(prefix.length);
      var number = Number(suffix);
      if (suffix.length === 6 && isFinite(number)) existingMaximum = Math.max(existingMaximum,number);
    });
  }
  var last = sheet.getLastRow();
  if (last >= 2) {
    var rows = sheet.getRange(2,1,last-1,3).getValues();
    for (var i=0;i<rows.length;i++) {
      if (String(rows[i][0]) === name) {
        var next = Math.max(Number(rows[i][1] || 0),existingMaximum) + 1;
        sheet.getRange(i+2,2).setValue(next);
        sheet.getRange(i+2,3).setValue(new Date().toISOString());
        return next;
      }
    }
  }
  var initial = existingMaximum + 1;
  sheet.appendRow([name,initial,new Date().toISOString()]);
  return initial;
}
