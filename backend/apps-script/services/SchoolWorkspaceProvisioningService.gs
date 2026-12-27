/**
 * Idempotent school workspace provisioning.
 * Only a NiW Super Administrator may initiate or inspect provisioning.
 * Drive and workbook IDs remain server-side and are never returned to the browser.
 */
function provisionApprovedSchoolWorkspace_(params) {
  var actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  var applicationId = cleanText_(params && params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');

  var applicationRepository = getSchoolApplicationRepository_();
  var application = applicationRepository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'The school application was not found.');
  if (String(application.status || '').toUpperCase() !== 'APPROVED') {
    throw apiError_('APPLICATION_NOT_APPROVED', 'Only an approved school application can be provisioned.');
  }
  // Validate Drive configuration before reserving permanent School IDs.
  var rootFolderId = PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID');
  if (!rootFolderId) throw apiError_('DRIVE_ROOT_NOT_CONFIGURED', 'The NiW school Drive root folder has not been configured.');
  var rootFolder = DriveApp.getFolderById(rootFolderId);
  rootFolder.getName();

  var repository = getWorkspaceProvisioningRepository_();
  var reservation = repository.reserveSchoolIdentity(application, actor);
  var school = reservation.school;
  var workspace = repository.findWorkspaceByApplicationId(applicationId);
  if (!school || !workspace) throw apiError_('PROVISIONING_REGISTRY_INCOMPLETE', 'The school provisioning registry could not be prepared.');

  var needsRecovery = false;
  if (String(workspace.Provisioning_Status) === 'SUCCEEDED') {
    if (workspace.Drive_Folder_ID && workspace.Workbook_ID) {
      try {
        DriveApp.getFolderById(String(workspace.Drive_Folder_ID)).getName();
        SpreadsheetApp.openById(String(workspace.Workbook_ID)).getName();
        return workspaceProvisioningResult_(school, workspace, true);
      } catch (alreadyProvisionedError) {
        // Re-acquire a lease and recover resources by deterministic names.
        needsRecovery = true;
      }
    } else {
      needsRecovery = true;
    }
  }

  var attemptToken = Utilities.getUuid();
  var leaseUntil = new Date(Date.now() + 8 * 60 * 1000).toISOString();
  var claim = repository.claimProvisioning(school.School_ID, attemptToken, leaseUntil, needsRecovery);
  if (!claim.claimed) {
    if (claim.alreadySucceeded) return workspaceProvisioningResult_(school, claim.workspace, true);
    throw apiError_('PROVISIONING_ALREADY_RUNNING', 'Workspace provisioning is already running for this school.');
  }
  workspace = repository.findWorkspaceByApplicationId(applicationId);
  var attempt = Number(claim.attemptCount || 1);

  var context = {
    actor: actor,
    school: school,
    application: application,
    workspace: workspace,
    attempt: attempt,
    repository: repository,
  };

  try {
    applicationRepository.updateById(applicationId, { Provisioning_Status: 'IN_PROGRESS', Updated_At: new Date().toISOString() });
    repository.updateSchool(school.School_ID, { Account_Status: 'PROVISIONING', Updated_At: new Date().toISOString() });
    var schoolFolderName = school.School_Code + ' - ' + safeDriveName_(application.school.schoolFullName);
    var schoolFolder = runProvisionStep_(context, 'CREATE_SCHOOL_FOLDER', 'DRIVE_FOLDER',
      'school-folder:' + school.School_ID, function () {
        return ensureOwnedFolder_(rootFolder, schoolFolderName, school.School_ID, 'SCHOOL_ROOT');
      });

    var subfolders = {};
    [
      ['Crest_Folder_ID','Crest','SCHOOL_CRESTS'],
      ['Reports_Folder_ID','Reports','SCHOOL_REPORTS'],
      ['Imports_Folder_ID','Imports','SCHOOL_IMPORTS'],
      ['Exports_Folder_ID','Exports','SCHOOL_EXPORTS'],
      ['Backups_Folder_ID','Backups','SCHOOL_BACKUPS']
    ].forEach(function (item) {
      subfolders[item[0]] = runProvisionStep_(context, 'CREATE_' + item[1].toUpperCase() + '_FOLDER',
        'DRIVE_FOLDER', 'school-folder:' + school.School_ID + ':' + item[2], function () {
          return ensureOwnedFolder_(schoolFolder, item[1], school.School_ID, item[2]);
        }).getId();
    });

    var templateId = runProvisionStep_(context, 'ENSURE_WORKBOOK_TEMPLATE', 'GOOGLE_SHEETS_TEMPLATE',
      'school-template:v' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_, function () {
        return getOrCreateSchoolWorkbookTemplate_(rootFolder);
      });

    var workbookName = school.School_Code + ' - ' + safeDriveName_(application.school.schoolFullName) + ' - School Workbook';
    var workbookFile = runProvisionStep_(context, 'COPY_SCHOOL_WORKBOOK', 'GOOGLE_SHEETS_WORKBOOK',
      'school-workbook:' + school.School_ID, function () {
        return ensureSchoolWorkbookFile_(templateId, schoolFolder, workbookName, school.School_ID);
      });

    var schoolProfile = schoolProfileFromApprovedApplication_(application, school);
    var workbookSetup = runProvisionStep_(context, 'INITIALISE_SCHOOL_WORKBOOK', 'GOOGLE_SHEETS_WORKBOOK',
      'school-workbook-schema:' + school.School_ID + ':v' + NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, function () {
        var spreadsheet = SpreadsheetApp.openById(workbookFile.getId());
        var schema = ensureSchoolWorkbookSchema_(spreadsheet, schoolProfile);
        var administrator = seedPrimarySchoolAdministrator_(spreadsheet, application, school.School_ID);
        SpreadsheetApp.flush();
        if (schema.missingTabs.length) throw apiError_('WORKBOOK_SCHEMA_INCOMPLETE', 'The school workbook is missing required worksheets.');
        return { schema: schema, administrator: administrator };
      });

    var completedAt = new Date().toISOString();
    repository.updateWorkspace(school.School_ID, {
      Drive_Folder_ID: schoolFolder.getId(),
      Crest_Folder_ID: subfolders.Crest_Folder_ID,
      Reports_Folder_ID: subfolders.Reports_Folder_ID,
      Imports_Folder_ID: subfolders.Imports_Folder_ID,
      Exports_Folder_ID: subfolders.Exports_Folder_ID,
      Backups_Folder_ID: subfolders.Backups_Folder_ID,
      Workbook_ID: workbookFile.getId(),
      Template_Version: NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
      Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
      Last_Successful_Step: 'INITIALISE_SCHOOL_WORKBOOK',
      Last_Error_Code: '',
      Updated_At: completedAt,
    });
    repository.updateSchool(school.School_ID, {
      Drive_Folder_ID: schoolFolder.getId(),
      Workbook_ID: workbookFile.getId(),
      Account_Status: 'AWAITING_ADMIN_ACTIVATION',
      Updated_At: completedAt,
    });
    applicationRepository.updateById(applicationId, {
      Provisioning_Status: 'SUCCEEDED',
      Updated_At: completedAt,
      Last_Review_Action: 'WORKSPACE_PROVISIONED',
    });
    if (!repository.releaseProvisioning(school.School_ID, attemptToken, {
      Provisioning_Status: 'SUCCEEDED',
      Last_Successful_Step: 'INITIALISE_SCHOOL_WORKBOOK',
      Last_Error_Code: '',
    })) {
      throw apiError_('PROVISIONING_LEASE_LOST', 'The provisioning lease expired before completion could be committed.');
    }

    return {
      applicationId: applicationId,
      schoolId: school.School_ID,
      schoolCode: school.School_Code,
      schoolName: school.School_Full_Name,
      accountStatus: 'AWAITING_ADMIN_ACTIVATION',
      provisioningStatus: 'SUCCEEDED',
      schemaVersion: workbookSetup.schema.schemaVersion,
      worksheetCount: workbookSetup.schema.requiredTabCount,
      primaryAdministrator: {
        email: workbookSetup.administrator.email,
        accountStatus: 'INVITED',
        invitationStatus: workbookSetup.administrator.invitationStatus,
      },
      alreadyProvisioned: false,
    };
  } catch (error) {
    var failureCode = String(error && error.code ? error.code : 'PROVISIONING_STEP_FAILED').substring(0, 80);
    var failureAt = new Date().toISOString();
    try {
      var released = repository.releaseProvisioning(school.School_ID, attemptToken, {
        Provisioning_Status: 'FAILED',
        Last_Error_Code: failureCode,
      });
      if (released) {
        repository.updateSchool(school.School_ID, {
          Account_Status: 'PROVISIONING_FAILED',
          Updated_At: failureAt,
        });
        applicationRepository.updateById(applicationId, {
          Provisioning_Status: 'FAILED',
          Updated_At: failureAt,
        });
      }
    } catch (statusError) {
      console.error('Could not persist provisioning failure state: ' + statusError);
    }
    console.error('School workspace provisioning failed (' + failureCode + '): ' + error);
    throw apiError_('PROVISIONING_FAILED', 'School workspace provisioning did not complete. The reserved school identity is retained and a safe retry is available.');
  }
}

function getWorkspaceProvisioningStatus_(params) {
  assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  var applicationId = cleanText_(params && params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  var repository = getWorkspaceProvisioningRepository_();
  var school = repository.findSchoolByApplicationId(applicationId);
  var workspace = repository.findWorkspaceByApplicationId(applicationId);
  if (!school || !workspace) return { applicationId: applicationId, provisioningStatus: 'NOT_STARTED', logs: [] };
  var logs = repository.listLogs(school.School_ID).map(function (item) {
    return {
      stepCode: String(item.Step_Code || ''),
      stepStatus: String(item.Step_Status || ''),
      attemptNumber: Number(item.Attempt_Number || 0),
      resourceType: String(item.Resource_Type || ''),
      errorCode: String(item.Error_Code || ''),
      errorSummary: String(item.Error_Summary || ''),
      startedAt: String(item.Started_At || ''),
      completedAt: String(item.Completed_At || ''),
    };
  });
  return {
    applicationId: applicationId,
    schoolId: String(school.School_ID || ''),
    schoolCode: String(school.School_Code || ''),
    schoolName: String(school.School_Full_Name || ''),
    accountStatus: String(school.Account_Status || ''),
    provisioningStatus: String(workspace.Provisioning_Status || ''),
    attemptCount: Number(workspace.Attempt_Count || 0),
    lastSuccessfulStep: String(workspace.Last_Successful_Step || ''),
    lastErrorCode: String(workspace.Last_Error_Code || ''),
    templateVersion: String(workspace.Template_Version || ''),
    schemaVersion: String(workspace.Schema_Version || ''),
    logs: logs,
  };
}

function workspaceProvisioningResult_(school, workspace, alreadyProvisioned) {
  return {
    schoolId: String(school.School_ID),
    schoolCode: String(school.School_Code),
    schoolName: String(school.School_Full_Name),
    accountStatus: String(school.Account_Status),
    provisioningStatus: String(workspace.Provisioning_Status),
    schemaVersion: String(workspace.Schema_Version || NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_),
    worksheetCount: Object.keys(NIW_SCHOOL_WORKBOOK_TABS_).length,
    primaryAdministrator: { accountStatus: 'INVITED', invitationStatus: 'PREPARED' },
    alreadyProvisioned: Boolean(alreadyProvisioned),
  };
}

function runProvisionStep_(context, stepCode, resourceType, idempotencyKey, callback) {
  var logId = Utilities.getUuid();
  var startedAt = new Date().toISOString();
  var base = {
    Log_ID: logId,
    Job_ID: String(context.workspace.Provisioning_Job_ID || ('PROV-' + context.school.School_ID)),
    School_ID: context.school.School_ID,
    Application_ID: context.application.applicationId,
    Step_Code: stepCode,
    Attempt_Number: context.attempt,
    Resource_Type: resourceType,
    Idempotency_Key: idempotencyKey,
    Actor_ID: context.actor.uid,
    Actor_Email: context.actor.email,
    Started_At: startedAt,
  };
  context.repository.appendLog(Object.assign({}, base, { Step_Status: 'STARTED' }));
  try {
    var resource = callback();
    var resourceId = resource && typeof resource.getId === 'function' ? resource.getId() : '';
    context.repository.appendLog(Object.assign({}, base, {
      Step_Status: 'SUCCEEDED',
      Resource_ID: resourceId,
      Error_Code: '',
      Error_Summary: '',
      Completed_At: new Date().toISOString(),
    }));
    context.repository.updateWorkspace(context.school.School_ID, {
      Last_Successful_Step: stepCode,
      Updated_At: new Date().toISOString(),
    });
    return resource;
  } catch (error) {
    var code = String(error && error.code ? error.code : 'STEP_FAILED').substring(0, 80);
    context.repository.appendLog(Object.assign({}, base, {
      Step_Status: 'FAILED',
      Error_Code: code,
      Error_Summary: 'Provisioning step failed. Review the internal Apps Script execution log.',
      Completed_At: new Date().toISOString(),
    }));
    throw error;
  }
}

function getOrCreateSchoolWorkbookTemplate_(rootFolder) {
  var properties = PropertiesService.getScriptProperties();
  var configuredId = String(properties.getProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID') || '').trim();
  if (configuredId) {
    var configuredFile = DriveApp.getFileById(configuredId);
    if (configuredFile.getMimeType() !== MimeType.GOOGLE_SHEETS) {
      throw apiError_('TEMPLATE_FILE_INVALID', 'The configured school workbook template is not a Google Sheets file.');
    }
    var configuredSpreadsheet = SpreadsheetApp.openById(configuredId);
    ensureSchoolWorkbookSchema_(configuredSpreadsheet, null);
    return configuredFile;
  }

  var templateFolder = ensureOwnedFolder_(rootFolder, 'NiW System Templates', 'NIW_SYSTEM', 'WORKBOOK_TEMPLATES');
  var templateName = 'NiW_School_Workbook_Template_v' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_;
  var templateFile = findUniqueSpreadsheetFile_(templateFolder, templateName, 'NIW_SYSTEM', 'WORKBOOK_TEMPLATE');
  if (!templateFile) {
    var spreadsheet = SpreadsheetApp.create(templateName);
    templateFile = DriveApp.getFileById(spreadsheet.getId());
    templateFile.moveTo(templateFolder);
    templateFile.setDescription('NIW_SYSTEM_RESOURCE;OWNER=NIW;PURPOSE=WORKBOOK_TEMPLATE;VERSION=' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_);
  }
  var templateSpreadsheet = SpreadsheetApp.openById(templateFile.getId());
  ensureSchoolWorkbookSchema_(templateSpreadsheet, null);
  PropertiesService.getScriptProperties().setProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID', templateFile.getId());
  return templateFile;
}

function ensureSchoolWorkbookFile_(templateId, schoolFolder, workbookName, schoolId) {
  var existing = findUniqueSpreadsheetFile_(schoolFolder, workbookName, schoolId, 'SCHOOL_WORKBOOK');
  if (existing) return existing;
  var template = DriveApp.getFileById(templateId);
  if (template.getMimeType() !== MimeType.GOOGLE_SHEETS) {
    throw apiError_('TEMPLATE_FILE_INVALID', 'The school workbook template is not a Google Sheets file.');
  }
  var copy = template.makeCopy(workbookName, schoolFolder);
  copy.setDescription('NIW_SYSTEM_RESOURCE;SCHOOL_ID=' + schoolId + ';PURPOSE=SCHOOL_WORKBOOK;TEMPLATE_VERSION=' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_);
  return copy;
}

function findUniqueSpreadsheetFile_(folder, name, ownerId, purpose) {
  var iterator = folder.getFilesByName(name);
  var matches = [];
  while (iterator.hasNext()) {
    var file = iterator.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) matches.push(file);
  }
  if (matches.length > 1) throw apiError_('DUPLICATE_WORKSPACE_RESOURCE', 'More than one matching workbook resource exists. Manual review is required.');
  if (!matches.length) return null;
  var description = String(matches[0].getDescription() || '');
  if (description && description.indexOf('NIW_SYSTEM_RESOURCE;') !== 0) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'A matching Drive file exists but is not marked as a NiW-managed resource.');
  }
  if (description && ownerId === 'NIW_SYSTEM' && description.indexOf('OWNER=NIW;PURPOSE=' + purpose) === -1) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'The configured workbook template has an unexpected ownership marker.');
  }
  if (description && ownerId !== 'NIW_SYSTEM' && description.indexOf('SCHOOL_ID=' + ownerId) === -1) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'A matching workbook belongs to a different school.');
  }
  if (!description) matches[0].setDescription('NIW_SYSTEM_RESOURCE;' + (ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW;PURPOSE=' + purpose : 'SCHOOL_ID=' + ownerId + ';PURPOSE=' + purpose));
  return matches[0];
}

function ensureOwnedFolder_(parentFolder, name, ownerId, purpose) {
  var iterator = parentFolder.getFoldersByName(name);
  var matches = [];
  while (iterator.hasNext()) matches.push(iterator.next());
  if (matches.length > 1) throw apiError_('DUPLICATE_WORKSPACE_RESOURCE', 'More than one matching Drive folder exists. Manual review is required.');
  if (matches.length === 1) {
    var existingDescription = String(matches[0].getDescription() || '');
    var expectedOwnerMarker = ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW' : 'SCHOOL_ID=' + ownerId;
    if (existingDescription && (existingDescription.indexOf('NIW_SYSTEM_RESOURCE;') !== 0 ||
        existingDescription.indexOf(expectedOwnerMarker) === -1)) {
      throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'A matching Drive folder belongs to a different resource owner.');
    }
    if (!existingDescription) {
      matches[0].setDescription('NIW_SYSTEM_RESOURCE;' + (ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW' : 'SCHOOL_ID=' + ownerId) + ';PURPOSE=' + purpose);
    }
    return matches[0];
  }
  var folder = parentFolder.createFolder(name);
  folder.setDescription('NIW_SYSTEM_RESOURCE;' + (ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW' : 'SCHOOL_ID=' + ownerId) + ';PURPOSE=' + purpose);
  return folder;
}

function schoolProfileFromApprovedApplication_(application, school) {
  var source = application.school || {};
  var location = source.location || {};
  var leadership = application.schoolLeadership || {};
  var levels = Array.isArray(source.educationLevels) ? source.educationLevels : [];
  var now = new Date().toISOString();
  return {
    School_ID: school.School_ID,
    School_Code: school.School_Code,
    School_Name: source.schoolFullName || school.School_Full_Name,
    School_Motto: '',
    School_Category: source.schoolCategory || 'BASIC',
    Ownership_Type: source.ownershipType || '',
    Offers_Creche: levels.indexOf('CRECHE') !== -1,
    Offers_Nursery: levels.indexOf('NURSERY') !== -1,
    Offers_Kindergarten: levels.indexOf('KINDERGARTEN') !== -1,
    Offers_Primary: levels.indexOf('PRIMARY') !== -1,
    Offers_JHS: levels.indexOf('JUNIOR_HIGH') !== -1,
    Region: source.region || '',
    District: source.district || '',
    Community: source.community || '',
    Street_Address: source.physicalAddress || '',
    GhanaPostGPS: location.ghanaPostGpsAddress || '',
    GPS_Latitude: Number(location.latitude || 0),
    GPS_Longitude: Number(location.longitude || 0),
    School_Phone: source.schoolPhone || '',
    Alternate_Phone: '',
    Official_Email: source.schoolEmail || '',
    Headteacher_Name: leadership.headOfSchoolFullName || '',
    Headteacher_Position: leadership.headOfSchoolPosition || '',
    Headteacher_Phone: leadership.headOfSchoolPhone || '',
    Crest_Drive_File_ID: '',
    Crest_Updated_At: '',
    Registration_Application_ID: application.applicationId,
    School_Status: 'AWAITING_ADMIN_ACTIVATION',
    Created_At: now,
    Updated_At: now,
    Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
  };
}

function safeDriveName_(value) {
  var text = String(value || 'School').replace(/[\\/:*?"<>|#%{}~&]/g, ' ').replace(/\s+/g, ' ').trim();
  return text.substring(0, 90) || 'School';
}
