/**
 * Durable asynchronous provisioning jobs.
 * Each worker invocation performs one bounded stage, then persists its checkpoint.
 * The browser/Vercel request only reserves identity, creates the job and schedules work.
 */
const NIW_PROVISIONING_JOB_HEADERS_ = [
  'Job_ID','Application_ID','School_ID','Job_Status','Current_Stage','Completed_Stages',
  'Attempt_Count','Stage_Attempt_Count','Lease_Token','Lease_Until','Next_Attempt_At','Last_Error_Code',
  'Actor_ID','Actor_Email','Created_At','Updated_At','Completed_At'
];
const NIW_PROVISIONING_STAGES_ = [
  'CREATE_SCHOOL_FOLDER','CREATE_SCHOOL_SUBFOLDERS','CREATE_WORKBOOK_TEMPLATE_FILE',
  'INITIALISE_TEMPLATE_SCHEMA_1','INITIALISE_TEMPLATE_SCHEMA_2','INITIALISE_TEMPLATE_SCHEMA_3',
  'INITIALISE_TEMPLATE_SCHEMA_4','INITIALISE_TEMPLATE_SCHEMA_5','INITIALISE_TEMPLATE_SCHEMA_6',
  'COPY_SCHOOL_WORKBOOK','INITIALISE_SCHOOL_SCHEMA_1','INITIALISE_SCHOOL_SCHEMA_2',
  'INITIALISE_SCHOOL_SCHEMA_3','INITIALISE_SCHOOL_SCHEMA_4','INITIALISE_SCHOOL_SCHEMA_5',
  'INITIALISE_SCHOOL_SCHEMA_6','SEED_PRIMARY_ADMINISTRATOR','FINALISE_REGISTRY'
];

function startSchoolWorkspaceProvisioningJob_(params) {
  var actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  var applicationId = cleanText_(params && params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  var applicationRepository = getSchoolApplicationRepository_();
  var application = applicationRepository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'The school application was not found.');
  if (String(application.status || '').toUpperCase() !== 'APPROVED') {
    throw apiError_('APPLICATION_NOT_APPROVED', 'Only an approved school application can be provisioned.');
  }
  var rootId = PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID');
  if (!rootId) throw apiError_('DRIVE_ROOT_NOT_CONFIGURED', 'The NiW school Drive root folder has not been configured.');
  DriveApp.getFolderById(rootId).getName();

  var repo = getWorkspaceProvisioningRepository_();
  var reservation = repo.reserveSchoolIdentity(application, actor);
  var school = reservation.school;
  var workspace = reservation.workspace;
  if (String(workspace.Provisioning_Status) === 'SUCCEEDED') {
    return { applicationId: applicationId, schoolId: school.School_ID,
      jobId: String(workspace.Provisioning_Job_ID || ''), jobStatus: 'SUCCEEDED', alreadyProvisioned: true };
  }
  var jobs = getProvisioningJobsSheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findProvisioningJobByApplication_(jobs, applicationId);
    if (existing && ['QUEUED','IN_PROGRESS','RETRY_PENDING'].indexOf(String(existing.Job_Status)) !== -1) {
      ensureProvisioningWorkerTrigger_();
      return { applicationId: applicationId, schoolId: school.School_ID,
        jobId: String(existing.Job_ID), jobStatus: String(existing.Job_Status), alreadyProvisioned: false };
    }
    var jobId;
    var now = new Date().toISOString();
    if (existing && String(existing.Job_Status) === 'FAILED') {
      jobId = String(existing.Job_ID);
      updateProvisioningJob_(jobs, existing.__rowNumber, { Job_Status:'QUEUED', Stage_Attempt_Count:0,
        Lease_Token:'', Lease_Until:'', Next_Attempt_At:now, Last_Error_Code:'', Updated_At:now });
    } else {
      jobId = 'JOB-' + Utilities.getUuid().replace(/-/g, '').toUpperCase();
      jobs.appendRow([jobId, applicationId, school.School_ID, 'QUEUED', NIW_PROVISIONING_STAGES_[0],
        '', 0, 0, '', '', now, '', actor.uid, actor.email, now, now, '']);
    }
    repo.updateWorkspace(school.School_ID, {
      Provisioning_Job_ID: jobId, Provisioning_Status: 'QUEUED',
      Last_Error_Code: '', Updated_At: now
    });
    ensureProvisioningWorkerTrigger_();
    return { applicationId: applicationId, schoolId: school.School_ID, jobId: jobId,
      jobStatus: 'QUEUED', alreadyProvisioned: false };
  } finally { lock.releaseLock(); }
}

function processSchoolWorkspaceProvisioningQueue_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  var job;
  var token = Utilities.getUuid();
  try {
    var sheet = getProvisioningJobsSheet_();
    job = findNextRunnableProvisioningJob_(sheet);
    if (!job) { if (!hasPendingProvisioningJobs_(sheet)) removeProvisioningWorkerTriggers_(); return; }
    var now = new Date().toISOString();
    updateProvisioningJob_(sheet, job.__rowNumber, {
      Job_Status: 'IN_PROGRESS', Lease_Token: token,
      Lease_Until: new Date(Date.now() + 8 * 60 * 1000).toISOString(),
      Attempt_Count: Number(job.Attempt_Count || 0) + 1, Stage_Attempt_Count: Number(job.Stage_Attempt_Count || 0) + 1, Updated_At: now
    });
  } catch (claimError) {
    console.error('Provisioning job claim failed: ' + claimError);
    return;
  } finally { lock.releaseLock(); }

  try {
    runOneProvisioningStage_(job);
    var freshSheet = getProvisioningJobsSheet_();
    var current = findProvisioningJobById_(freshSheet, job.Job_ID);
    if (!current || String(current.Lease_Token) !== token) return;
    var completed = String(current.Completed_Stages || '').split(',').filter(Boolean);
    completed.push(String(job.Current_Stage));
    var nextIndex = NIW_PROVISIONING_STAGES_.indexOf(String(job.Current_Stage)) + 1;
    var now = new Date().toISOString();
    if (nextIndex >= NIW_PROVISIONING_STAGES_.length) {
      updateProvisioningJob_(freshSheet, current.__rowNumber, {
        Job_Status: 'SUCCEEDED', Completed_Stages: completed.join(','),
        Lease_Token: '', Lease_Until: '', Completed_At: now, Updated_At: now
      });
    } else {
      updateProvisioningJob_(freshSheet, current.__rowNumber, {
        Job_Status: 'QUEUED', Current_Stage: NIW_PROVISIONING_STAGES_[nextIndex],
        Completed_Stages: completed.join(','), Stage_Attempt_Count: 0, Lease_Token: '', Lease_Until: '',
        Next_Attempt_At: now, Updated_At: now
      });
    }
  } catch (error) {
    var failedSheet = getProvisioningJobsSheet_();
    var latest = findProvisioningJobById_(failedSheet, job.Job_ID);
    if (latest && String(latest.Lease_Token) === token) {
      var attempts = Number(latest.Stage_Attempt_Count || 1);
      var terminal = attempts >= 5;
      var failureAt = new Date().toISOString();
      updateProvisioningJob_(failedSheet, latest.__rowNumber, {
        Job_Status: terminal ? 'FAILED' : 'RETRY_PENDING',
        Lease_Token: '', Lease_Until: '',
        Next_Attempt_At: new Date(Date.now() + Math.min(60, Math.pow(2, attempts)) * 60000).toISOString(),
        Last_Error_Code: String(error && error.code || 'PROVISIONING_STAGE_FAILED').substring(0,80),
        Updated_At: failureAt
      });
      getWorkspaceProvisioningRepository_().updateWorkspace(job.School_ID, {
        Provisioning_Status: terminal ? 'FAILED' : 'RETRY_PENDING',
        Last_Error_Code: String(error && error.code || 'PROVISIONING_STAGE_FAILED').substring(0,80),
        Updated_At: failureAt
      });
    }
    console.error('Provisioning job stage failed: ' + error);
  }
}

function runOneProvisioningStage_(job) {
  var application = getSchoolApplicationRepository_().findById(String(job.Application_ID));
  var repo = getWorkspaceProvisioningRepository_();
  var school = repo.findSchoolByApplicationId(String(job.Application_ID));
  var workspace = repo.findWorkspaceByApplicationId(String(job.Application_ID));
  if (!application || !school || !workspace) throw apiError_('PROVISIONING_CONTEXT_MISSING','Provisioning context is incomplete.');
  var root = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID'));
  var schoolFolderName = school.School_Code + ' - ' + safeDriveName_(application.school.schoolFullName);
  var folderId = String(workspace.Drive_Folder_ID || '');
  var schoolFolder;
  if (job.Current_Stage === 'CREATE_SCHOOL_FOLDER') {
    schoolFolder = folderId ? DriveApp.getFolderById(folderId) :
      ensureOwnedFolder_(root, schoolFolderName, school.School_ID, 'SCHOOL_ROOT');
    repo.updateWorkspace(school.School_ID,{Drive_Folder_ID:schoolFolder.getId(),Updated_At:new Date().toISOString()});
    repo.updateSchool(school.School_ID,{Drive_Folder_ID:schoolFolder.getId(),Updated_At:new Date().toISOString()});
  } else {
    schoolFolder = DriveApp.getFolderById(folderId);
  }
  if (job.Current_Stage === 'CREATE_SCHOOL_SUBFOLDERS') {
    [['Crest_Folder_ID','Crest','SCHOOL_CRESTS'],['Reports_Folder_ID','Reports','SCHOOL_REPORTS'],
     ['Imports_Folder_ID','Imports','SCHOOL_IMPORTS'],['Exports_Folder_ID','Exports','SCHOOL_EXPORTS'],
     ['Backups_Folder_ID','Backups','SCHOOL_BACKUPS']].forEach(function(item) {
      var existingId = String(workspace[item[0]] || '');
      var folder = existingId ? DriveApp.getFolderById(existingId) :
        ensureOwnedFolder_(schoolFolder,item[1],school.School_ID,item[2]);
      var patch = {}; patch[item[0]]=folder.getId(); patch.Updated_At=new Date().toISOString();
      repo.updateWorkspace(school.School_ID,patch);
    });
  } else if (job.Current_Stage === 'CREATE_WORKBOOK_TEMPLATE_FILE') {
    withSystemTemplateLock_(function () {
      var templateFolder = ensureOwnedFolder_(root,'NiW System Templates','NIW_SYSTEM','WORKBOOK_TEMPLATES');
      var templateName = 'NiW_School_Workbook_Template_v' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_;
      var templateFile = findSystemTemplateFile_(templateName);
      if (!templateFile) {
        var templateSs = SpreadsheetApp.create(templateName);
        templateFile = DriveApp.getFileById(templateSs.getId());
        templateFile.setDescription('NIW_SYSTEM_RESOURCE;OWNER=NIW;PURPOSE=WORKBOOK_TEMPLATE;VERSION=' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_);
      }
      if (templateFile.getParents().hasNext()) templateFile.moveTo(templateFolder);
      PropertiesService.getScriptProperties().setProperty('NIW_JOB_TEMPLATE_'+job.Job_ID,templateFile.getId());
      PropertiesService.getScriptProperties().setProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID',templateFile.getId());
    });
  } else if (job.Current_Stage.indexOf('INITIALISE_TEMPLATE_SCHEMA_') === 0) {
    withSystemTemplateLock_(function () {
      var templateSpreadsheet = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('NIW_JOB_TEMPLATE_'+job.Job_ID));
      var templateChunk = Number(job.Current_Stage.split('_').pop()) - 1;
      ensureSchoolWorkbookSchemaChunk_(templateSpreadsheet,null,templateChunk,8);
      SpreadsheetApp.flush();
    });
  } else if (job.Current_Stage === 'COPY_SCHOOL_WORKBOOK') {
    var templateId = PropertiesService.getScriptProperties().getProperty('NIW_JOB_TEMPLATE_'+job.Job_ID) ||
      PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID');
    var workbook = workspace.Workbook_ID ? DriveApp.getFileById(String(workspace.Workbook_ID)) :
      ensureSchoolWorkbookFile_(templateId,schoolFolder,
        school.School_Code+' - '+safeDriveName_(application.school.schoolFullName)+' - School Workbook',school.School_ID);
    repo.updateWorkspace(school.School_ID,{Workbook_ID:workbook.getId(),Updated_At:new Date().toISOString()});
    repo.updateSchool(school.School_ID,{Workbook_ID:workbook.getId(),Updated_At:new Date().toISOString()});
  } else if (job.Current_Stage.indexOf('INITIALISE_SCHOOL_SCHEMA_') === 0) {
    var fileId = String(workspace.Workbook_ID || repo.findWorkspaceByApplicationId(job.Application_ID).Workbook_ID);
    var profile = schoolProfileFromApprovedApplication_(application,school);
    var ss = SpreadsheetApp.openById(fileId);
    var schoolChunk = Number(job.Current_Stage.split('_').pop()) - 1;
    ensureSchoolWorkbookSchemaChunk_(ss,profile,schoolChunk,8);
    SpreadsheetApp.flush();
  } else if (job.Current_Stage === 'SEED_PRIMARY_ADMINISTRATOR') {
    var adminFileId = String(workspace.Workbook_ID || repo.findWorkspaceByApplicationId(job.Application_ID).Workbook_ID);
    var adminSpreadsheet = SpreadsheetApp.openById(adminFileId);
    seedPrimarySchoolAdministrator_(adminSpreadsheet,application,school.School_ID);
    SpreadsheetApp.flush();
    repo.updateWorkspace(school.School_ID,{Template_Version:NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
      Schema_Version:NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,Last_Successful_Step:'SEED_PRIMARY_ADMINISTRATOR'});
  } else if (job.Current_Stage === 'FINALISE_REGISTRY') {
    var completedAt = new Date().toISOString();
    repo.updateWorkspace(school.School_ID,{Provisioning_Status:'SUCCEEDED',Last_Successful_Step:'FINALISE_REGISTRY',
      Last_Error_Code:'',Updated_At:completedAt});
    repo.updateSchool(school.School_ID,{Account_Status:'AWAITING_ADMIN_ACTIVATION',Updated_At:completedAt});
    getSchoolApplicationRepository_().updateById(job.Application_ID,{
      Provisioning_Status:'SUCCEEDED',Updated_At:completedAt,Last_Review_Action:'WORKSPACE_PROVISIONED'
    });
    PropertiesService.getScriptProperties().deleteProperty('NIW_JOB_TEMPLATE_'+job.Job_ID);
  }
  repo.appendLog({Log_ID:Utilities.getUuid(),Job_ID:job.Job_ID,School_ID:school.School_ID,
    Application_ID:job.Application_ID,Step_Code:job.Current_Stage,Step_Status:'SUCCEEDED',
    Attempt_Number:Number(job.Attempt_Count||1),Resource_Type:'PROVISIONING_STAGE',
    Idempotency_Key:job.Job_ID+':'+job.Current_Stage,Actor_ID:job.Actor_ID,Actor_Email:job.Actor_Email,
    Started_At:new Date().toISOString(),Completed_At:new Date().toISOString()});
}

function getSchoolWorkspaceProvisioningJobStatus_(params) {
  assertCentralActor_(params,['NIW_SUPER_ADMIN']);
  var applicationId=cleanText_(params&&params.applicationId,100);
  var jobId=cleanText_(params&&params.jobId,100);
  if (!applicationId && !jobId) throw apiError_('INVALID_REQUEST','A valid application or job reference is required.');
  var sheet=getProvisioningJobsSheet_();
  var job=jobId?findProvisioningJobById_(sheet,jobId):findProvisioningJobByApplication_(sheet,applicationId);
  if (!job) return {applicationId:applicationId,jobId:jobId,jobStatus:'NOT_STARTED',completedStages:[]};
  var logs=getWorkspaceProvisioningRepository_().listLogs(String(job.School_ID));
  return {applicationId:String(job.Application_ID),jobId:String(job.Job_ID),schoolId:String(job.School_ID),
    jobStatus:String(job.Job_Status),currentStage:String(job.Current_Stage),
    completedStages:String(job.Completed_Stages||'').split(',').filter(Boolean),
    attemptCount:Number(job.Attempt_Count||0),lastErrorCode:String(job.Last_Error_Code||''),
    nextAttemptAt:String(job.Next_Attempt_At||''),createdAt:String(job.Created_At||''),
    updatedAt:String(job.Updated_At||''),completedAt:String(job.Completed_At||''),
    logs:logs.map(function(x){return {stepCode:String(x.Step_Code||''),stepStatus:String(x.Step_Status||''),
      attemptNumber:Number(x.Attempt_Number||0),errorCode:String(x.Error_Code||''),
      startedAt:String(x.Started_At||''),completedAt:String(x.Completed_At||'')};})};
}

function getProvisioningJobsSheet_() {
  var ss=getCentralRegistryContext_().spreadsheet;
  var sheet=ss.getSheetByName('Workspace_Provisioning_Jobs');
  if(!sheet) {
    try {
      sheet=ss.insertSheet('Workspace_Provisioning_Jobs');
    } catch (createError) {
      // Two first-time requests can race to create the table. Re-read the
      // registry before treating the second insert as a real failure.
      sheet=ss.getSheetByName('Workspace_Provisioning_Jobs');
      if(!sheet) throw createError;
    }
  }
  if(sheet.getLastRow()===0) {
    sheet.getRange(1,1,1,NIW_PROVISIONING_JOB_HEADERS_.length).setValues([NIW_PROVISIONING_JOB_HEADERS_]);
    sheet.setFrozenRows(1);
  } else {
    var h=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    if(h.length!==NIW_PROVISIONING_JOB_HEADERS_.length) {
      throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH','Provisioning job table schema mismatch.');
    }
    NIW_PROVISIONING_JOB_HEADERS_.forEach(function(v,i){
      if(String(h[i]||'')!==v) throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH','Provisioning job table schema mismatch.');
    });
  }
  return sheet;
}
function findProvisioningJobById_(sheet,id){return findProvisioningJob_(sheet,'Job_ID',id);}
function findProvisioningJobByApplication_(sheet,id){return findProvisioningJob_(sheet,'Application_ID',id);}
function findProvisioningJob_(sheet,key,value){
  if(sheet.getLastRow()<2)return null;
  var h=sheet.getRange(1,1,1,NIW_PROVISIONING_JOB_HEADERS_.length).getDisplayValues()[0];
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,h.length).getValues();
  for(var i=0;i<rows.length;i++){if(String(rows[i][h.indexOf(key)])===String(value)){
    var o={};h.forEach(function(k,j){o[k]=rows[i][j];});o.__rowNumber=i+2;return o;}}
  return null;
}
function findNextRunnableProvisioningJob_(sheet){
  var now=Date.now(), headers=NIW_PROVISIONING_JOB_HEADERS_;
  if(sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for(var i=0;i<rows.length;i++){
    var o={};headers.forEach(function(k,j){o[k]=rows[i][j];});o.__rowNumber=i+2;
    var state=String(o.Job_Status), due=new Date(String(o.Next_Attempt_At||'')).getTime();
    var expired=state==='IN_PROGRESS' && new Date(String(o.Lease_Until||'')).getTime()<now;
    if((state==='QUEUED'||state==='RETRY_PENDING'||expired) && (!Number.isFinite(due)||due<=now))return o;
  }return null;
}
function updateProvisioningJob_(sheet,row,patch){
  Object.keys(patch).forEach(function(k){var i=NIW_PROVISIONING_JOB_HEADERS_.indexOf(k);if(i>=0)sheet.getRange(row,i+1).setValue(patch[k]);});
}
function ensureProvisioningWorkerTrigger_(){
  var exists=ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='processSchoolWorkspaceProvisioningQueue_';});
  if(!exists)ScriptApp.newTrigger('processSchoolWorkspaceProvisioningQueue_').timeBased().everyMinutes(1).create();
}
function hasPendingProvisioningJobs_(sheet){
  if(sheet.getLastRow()<2)return false;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_PROVISIONING_JOB_HEADERS_.length).getValues();
  return rows.some(function(r){return ['QUEUED','IN_PROGRESS','RETRY_PENDING'].indexOf(String(r[3]))!==-1;});
}
function removeProvisioningWorkerTriggers_(){
  ScriptApp.getProjectTriggers().forEach(function(t){if(t.getHandlerFunction()==='processSchoolWorkspaceProvisioningQueue_')ScriptApp.deleteTrigger(t);});
}


/** Serialize creation and chunk updates of the shared workbook template.
 * Web requests and time-driven workers execute as the same NiW owner account.
 */
function withSystemTemplateLock_(callback) {
  var lock = LockService.getUserLock();
  lock.waitLock(30000);
  try { return callback(); }
  finally { lock.releaseLock(); }
}

/** Find the single NiW-owned template globally so a retry can recover a file
 * created successfully immediately before a prior worker execution failed. */
function findSystemTemplateFile_(name) {
  var iterator=DriveApp.getFilesByName(name), matches=[];
  while(iterator.hasNext()) {
    var file=iterator.next();
    if(file.getMimeType()===MimeType.GOOGLE_SHEETS)matches.push(file);
  }
  if(matches.length>1)throw apiError_('DUPLICATE_WORKSPACE_RESOURCE','Multiple workbook templates share the expected name.');
  if(!matches.length)return null;
  var description=String(matches[0].getDescription()||'');
  if(description.indexOf('NIW_SYSTEM_RESOURCE;OWNER=NIW;PURPOSE=WORKBOOK_TEMPLATE')!==0) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH','A workbook template with the expected name is not marked as NiW-managed.');
  }
  return matches[0];
}
