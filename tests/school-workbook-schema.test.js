'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const vm=require('node:vm');
const root=path.join(__dirname,'..');
const contract=JSON.parse(fs.readFileSync(path.join(root,'backend/schemas/school-workbook.contract.json'),'utf8'));
test('school workbook schema contains the approved 56 tabs',()=>{
  assert.equal(contract.version,'1.7.0'); assert.equal(contract.tabCount,56); assert.equal(Object.keys(contract.tabs).length,56);
  assert.ok(contract.tabs.Data_Import_Rows); assert.ok(contract.tabs.School_Attendance_Days); assert.ok(contract.tabs.Learner_Term_Comments); assert.ok(contract.tabs.Academic_Year_Rollover_Log);
  assert.ok(contract.tabs.Attendance_Submissions); assert.ok(contract.tabs.Attendance_Submission_Items);\n  assert.ok(contract.tabs.School_Profile.headers.includes('School_Motto'));
  assert.ok(contract.tabs.School_Profile.headers.includes('Headteacher_Position'));
});

test('schema 1.5.0 seeds the default school subject catalogue once without overwriting existing catalogues',()=>{
  const source=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  let id=0;
  const context=vm.createContext({
    apiError_:(code,message)=>Object.assign(new Error(message),{code}),
    Utilities:{getUuid:()=>String(++id).padStart(32,'0')}
  });
  new vm.Script(source).runInContext(context);
  function makeSheet(rows){
    return {
      rows,
      getLastRow(){return this.rows.length;},
      getLastColumn(){return this.rows[0].length;},
      getRange(row,col,rowCount,colCount){
        const sheet=this;
        return {
          getDisplayValues(){return Array.from({length:rowCount},(_,r)=>sheet.rows[row-1+r].slice(col-1,col-1+colCount).map(v=>String(v??'')));},
          getValue(){return sheet.rows[row-1][col-1];}
        };
      },
      appendRow(row){this.rows.push(row.slice());}
    };
  }
  const profile=makeSheet([['School_ID'],['SCH-TEST-001']]);
  const subjectHeaders=['Subject_ID','School_ID','Subject_Code','Subject_Name','Education_Level','Subject_Category','Display_Order','Subject_Status','Created_At','Updated_At','Applicable_Education_Levels'];
  const subjects=makeSheet([subjectHeaders]);
  const workbook={getSheetByName(name){return name==='School_Profile'?profile:name==='Subjects'?subjects:null;}};
  context.seedDefaultSchoolSubjects_(workbook);
  assert.equal(subjects.rows.length-1,19);
  const creche=subjects.rows.slice(1).filter(row=>row[10].split(',').includes('CRECHE'));
  const nursery=subjects.rows.slice(1).filter(row=>row[10].split(',').includes('NURSERY'));
  const kg=subjects.rows.slice(1).filter(row=>row[10].split(',').includes('KINDERGARTEN'));
  const primary=subjects.rows.slice(1).filter(row=>row[10].split(',').includes('PRIMARY'));
  const jhs=subjects.rows.slice(1).filter(row=>row[10].split(',').includes('JHS'));
  assert.equal(creche.length,5);
  assert.equal(nursery.length,5);
  assert.equal(kg.length,5);
  assert.equal(primary.length,11);
  assert.equal(jhs.length,11);
  context.seedDefaultSchoolSubjects_(workbook);
  assert.equal(subjects.rows.length-1,19,'repeated migrations must not create duplicate catalogue records');
  const existingWorkbook={getSheetByName(name){return name==='School_Profile'?profile:name==='Subjects'?makeSheet([subjectHeaders,['SUB-EXISTING','SCH-TEST-001','CUSTOM-1','Custom subject','PRIMARY','OTHER',1,'ACTIVE','','','PRIMARY']]):null;}};
  const existingSheet=existingWorkbook.getSheetByName('Subjects');
  existingWorkbook.getSheetByName=(name)=>name==='School_Profile'?profile:name==='Subjects'?existingSheet:null;
  context.seedDefaultSchoolSubjects_(existingWorkbook);
  assert.equal(existingSheet.rows.length,2,'a school-managed catalogue must not be overwritten or supplemented');
});

test('school-day register supplies terminal report attendance denominator',()=>{
  const fields=contract.tabs.School_Attendance_Days.headers;
  for(const f of ['School_ID','Academic_Year_ID','Term_ID','Attendance_Date','Day_Status','Is_Countable_Day']) assert.ok(fields.includes(f));
  for(const f of ['Number_Attended','Total_School_Attendance_Days','Attendance_Percentage','Unrecorded_Attendance_Days']) assert.ok(contract.tabs.Report_Publications.headers.includes(f));
  assert.match(contract.attendanceSummary.missingRecordRule,/unrecorded/i);
});
test('all worksheet headers are unique',()=>{
  for(const [name,table] of Object.entries(contract.tabs)) assert.equal(new Set(table.headers).size,table.headers.length,name+' has duplicate headers');
});
test('Apps Script files parse and the Apps Script tab map matches the JSON contract',()=>{
  for(const file of ['backend/apps-script/Code.gs','backend/apps-script/config/SchoolWorkbookSchema.gs','backend/apps-script/repositories/WorkspaceProvisioningRepository.gs','backend/apps-script/services/SchoolWorkspaceProvisioningService.gs','backend/apps-script/services/LearnerManagementService.gs','backend/apps-script/services/StaffManagementService.gs','backend/apps-script/services/StaffAttendanceAccessService.gs','backend/apps-script/services/StaffDailyAttendanceService.gs','backend/apps-script/services/SchoolManagementService.gs','backend/apps-script/services/AcademicSetupService.gs']) {
    const source=fs.readFileSync(path.join(root,file),'utf8');
    assert.doesNotThrow(()=>new vm.Script(source),file+' must parse');
  }
  const context=vm.createContext({});
  const schemaSource=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  new vm.Script(schemaSource).runInContext(context);
  const scriptTabs=vm.runInContext('NIW_SCHOOL_WORKBOOK_TABS_',context);
  assert.equal(Object.keys(scriptTabs).length,contract.tabCount);
  for(const [name,table] of Object.entries(contract.tabs)) assert.deepEqual(Array.from(scriptTabs[name] || []),table.headers,name+' headers must match the Apps Script template');
});

test('learner workbook supports progressive profiles and idempotent import rows',()=>{
  const learner=contract.tabs.Learners.headers;
  for(const field of ['Learner_ID','School_ID','Full_Name','Current_Class_ID','Learner_Status','Nationality','Residential_Address','Previous_School']) assert.ok(learner.includes(field));
  for(const field of ['Import_Key','Records_Succeeded','Records_Pending']) assert.ok(contract.tabs.Data_Import_Batches.headers.includes(field));
  for(const field of ['Import_Key','Source_Row_Number','Row_Fingerprint','Learner_ID','Row_Status']) assert.ok(contract.tabs.Data_Import_Rows.headers.includes(field));
});

test('authenticated school workspace uses the version-gated additive migration',()=>{
  const source=fs.readFileSync(path.join(root,'backend/apps-script/services/AcademicSetupService.gs'),'utf8');
  assert.match(source,/ensureSchoolWorkbookSchemaForRequest_\(spreadsheet, String\(membership\.schoolId\)\)/);
  assert.doesNotMatch(source,/ensureSchoolWorkbookSchema_\(spreadsheet, null\)/);
  const schemaSource=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  assert.match(schemaSource,/updateSchoolProfileSchemaVersion_\(spreadsheet\)/);
  assert.match(schemaSource,/String\(values\[versionIndex\] \|\| ''\) === NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_/);
  assert.match(schemaSource,/lock\.waitLock\(20000\)/);
});

test('current workbook schema fast path skips migration; stale version migrates once',()=>{
  const schemaSource=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  const context=vm.createContext({
    apiError_:(code,message)=>Object.assign(new Error(message),{code}),
    LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})}
  });
  new vm.Script(schemaSource).runInContext(context);
  const headers=['School_ID','Schema_Version'];
  let version='1.7.0';
  const profile={
    getLastRow:()=>2,getLastColumn:()=>headers.length,
    getRange:(row)=>({getDisplayValues:()=>[headers],getValues:()=>[['SCH-TEST',version]]})
  };
  const names=vm.runInContext('Object.keys(NIW_SCHOOL_WORKBOOK_TABS_)',context);
  const sheets={School_Profile:profile};
  names.forEach(name=>{if(name!=='School_Profile')sheets[name]={};});
  const spreadsheet={getSheetByName:name=>sheets[name]||null};
  let migrations=0;
  context.ensureSchoolWorkbookSchema_=()=>{migrations++;return {missingTabs:[]};};
  const current=context.ensureSchoolWorkbookSchemaForRequest_(spreadsheet,'SCH-TEST');
  assert.equal(current.migrated,false);
  assert.equal(migrations,0);
  version='1.3.0';
  const stale=context.ensureSchoolWorkbookSchemaForRequest_(spreadsheet,'SCH-TEST');
  assert.equal(stale.migrated,true);
  assert.equal(migrations,1);
});

test('staff workbook supports permanent staff profiles, status history and teacher assignment compatibility',()=>{
  const staff=contract.tabs.Staff.headers;
  for(const field of ['Staff_ID','School_ID','First_Name','Middle_Name','Last_Name','Full_Name','Staff_Category','Role','Phone_Number','Email_Address','Highest_Qualification','Employment_Type','Staff_Status','Teacher_ID']) assert.ok(staff.includes(field));
  const history=contract.tabs.Staff_Status_History.headers;
  for(const field of ['Staff_ID','Previous_Status','New_Status','Effective_Date','Reason','Changed_By']) assert.ok(history.includes(field));
  assert.ok(contract.tabs.Subjects.headers.includes('Applicable_Education_Levels'),'subject catalogue must support multiple applicable education levels');
  assert.ok(contract.tabs.Teachers.headers.includes('Teacher_ID'));
  for(const field of ['Teacher_ID','Class_ID','Subject_ID','Academic_Year_ID','Assignment_Status']) assert.ok(contract.tabs.Teacher_Assignments.headers.includes(field));
  assert.ok(contract.tabs.Teacher_Assignments.headers.includes('Term_ID'),'teaching allocations must support optional term scope');
  assert.ok(contract.tabs.Teacher_Assignments.headers.includes('Shared_Group_ID'),'shared subject teaching must require an explicit group identifier');
  for(const field of ['End_Reason','Ended_By','Ended_At','Scheduled_End_Date']) assert.ok(contract.tabs.Teacher_Assignments.headers.includes(field));
  for(const field of ['Draft_ID','School_ID','Staff_ID','Draft_Status','Draft_Version','Confirmed_By','Confirmed_At','Confirmed_Batch_ID']) assert.ok(contract.tabs.Teacher_Assignment_Drafts.headers.includes(field));
  for(const field of ['Draft_Item_ID','Draft_ID','Class_ID','Subject_ID','Academic_Year_ID','Term_ID','Item_Status','Confirmed_Assignment_ID']) assert.ok(contract.tabs.Teacher_Assignment_Draft_Items.headers.includes(field));
  const management=contract.tabs.Class_Management_Assignments.headers;
  for(const field of ['Management_Assignment_ID','School_ID','Staff_ID','Class_ID','Academic_Year_ID','Assignment_Status','Legacy_Assignment_ID','Ended_By','Ended_At','Supersedes_Assignment_ID','Superseded_By']) assert.ok(management.includes(field));
  assert.ok(!management.includes('Teacher_ID'),'class management is keyed to the permanent Staff ID, not the teaching assignment identity');
});
test('staff API routes require authenticated backend actions and do not expose workbook identifiers',()=>{
  const api=fs.readFileSync(path.join(root,'api/school-admin/[action].js'),'utf8');
  assert.match(api,/\bstaff:\s*\{\s*method:\s*'GET'/,'staff route must exist');
  for(const route of ['staff-register','staff-profile','staff-status','class-management-assign','class-management-replace','class-management-end','teaching-draft','teaching-draft-save','teaching-draft-confirm','teaching-assignment-end','subjects','subject','subject-status','class-subjects','class-subject-status','class-subject-delete']) assert.ok(api.includes("'"+route+"'"),route+' route must exist');
  assert.doesNotMatch(api, /'staff-assignment(?:s|-status)?'\s*:/, 'Staff Management must not expose teaching allocation write routes');
  assert.doesNotMatch(api, /staff-delete|deleteSchoolStaff|getSchoolStaffAccountLink/, 'Staff Management must not expose destructive staff deletion');
  for(const action of ['getSchoolStaffWorkspace','createSchoolStaff','updateSchoolStaff','updateSchoolStaffStatus','endSchoolStaffAssignment','getSchoolTeachingAllocationDraft','saveSchoolTeachingAllocationDraft','confirmSchoolTeachingAllocationDraft','createSchoolClassManagementAssignment','replaceSchoolClassManagementAssignment','endSchoolClassManagementAssignment','getSchoolStaffWorkspace','createSchoolSubject','updateSchoolSubject','createSchoolClassSubject','updateSchoolClassSubjectStatus','removeSchoolClassSubject']) assert.ok(api.includes(action),action+' action must be routed');
  assert.doesNotMatch(api,/'academic-(?:teaching|assignments|assignment-status)'\s*:/,'Academics must not expose teaching allocation routes');
  assert.match(api,/verifySchoolSession\(req\)/);
  assert.match(api,/assertSchoolCsrf\(req\)/);
});

test('Staff Management owns persistent teaching drafts and Academics no longer renders teaching allocation controls',()=>{
  const academics=fs.readFileSync(path.join(root,'frontend/src/pages/SchoolModuleWorkspace.tsx'),'utf8');
  const staff=fs.readFileSync(path.join(root,'frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  const teaching=fs.readFileSync(path.join(root,'frontend/src/components/TeachingAllocationPanel.tsx'),'utf8');
  const api=fs.readFileSync(path.join(root,'api/school-admin/[action].js'),'utf8');
  const code=fs.readFileSync(path.join(root,'backend/apps-script/Code.gs'),'utf8');
  assert.doesNotMatch(academics,/AcademicTeachingAllocationPanel|academic-assignments|Class-centred allocation overview/);
  assert.match(staff,/TeachingAllocationPanel/);
  assert.match(staff,/Teacher allocated|Allocate Teacher/);
  assert.match(teaching,/Saved teacher draft/);
  assert.match(teaching,/Add selected subjects to draft/);
  assert.match(teaching,/Review and confirm complete batch/);
  assert.match(teaching,/teaching-draft-save/);
  assert.match(teaching,/teaching-draft-confirm/);
  for(const route of ['teaching-draft','teaching-draft-save','teaching-draft-confirm','teaching-assignment-end']) assert.ok(api.includes("'"+route+"'"));
  for(const action of ['getSchoolTeachingAllocationDraft','saveSchoolTeachingAllocationDraft','confirmSchoolTeachingAllocationDraft']) assert.ok(code.includes(action));
  assert.match(teaching,/Class-centred allocation overview/);
  assert.match(teaching,/Confirmed teaching allocation register/);
});


test('class removal is an audited status transition rather than a destructive API operation',()=>{
  const api=fs.readFileSync(path.join(root,'api/school-admin/[action].js'),'utf8');
  const code=fs.readFileSync(path.join(root,'backend/apps-script/Code.gs'),'utf8');
  const academic=fs.readFileSync(path.join(root,'backend/apps-script/services/AcademicSetupService.gs'),'utf8');
  assert.match(api,/'class-status':\s*\{\s*method:\s*'PATCH'/);
  assert.match(api,/scriptAction:\s*'updateSchoolClassStatus'/);
  assert.match(code,/case 'updateSchoolClassStatus'/);
  assert.match(academic,/function updateSchoolClassStatus_\(params\)/);
  assert.match(academic,/ARCHIVE_CLASS/);
  assert.doesNotMatch(api,/'class-status':\s*\{\s*method:\s*'DELETE'/);
  assert.doesNotMatch(academic,/function deleteSchoolClass_/);
});

test('schema 1.4.3 appends the subject applicability column without reordering legacy headers',()=>{
  const schemaSource=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  const context=vm.createContext({apiError_:(code,message)=>Object.assign(new Error(message),{code})});
  new vm.Script(schemaSource).runInContext(context);
  const existing=['Subject_ID','School_ID','Subject_Code','Subject_Name','Education_Level','Subject_Category','Display_Order','Subject_Status','Created_At','Updated_At'];
  let appended=[];
  const sheet={
    getLastColumn:()=>existing.length,
    getRange:(row,col,count)=>({
      getDisplayValues:()=>[existing],
      setValues:(rows)=>{appended=rows[0];}
    }),
    setFrozenRows:()=>{}
  };
  context.ensureWorkbookHeaderRow_(sheet,[
    ...existing,'Applicable_Education_Levels'
  ]);
  assert.deepEqual(appended,['Applicable_Education_Levels']);
});

test('class-centred subject offerings support bulk activation and safe reactivation',()=>{
  const academics=fs.readFileSync(path.join(root,'frontend/src/pages/SchoolModuleWorkspace.tsx'),'utf8');
  const service=fs.readFileSync(path.join(root,'backend/apps-script/services/AcademicSetupService.gs'),'utf8');
  assert.match(academics,/Save Subjects/);
  assert.match(academics,/Academic term<select/);
  assert.match(academics,/value="ALL">All Terms/);
  const styles = fs.readFileSync(path.join(root,'frontend/src/styles/school-workspace.css'),'utf8');
  assert.match(styles,/repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(academics,/Previously deactivated offerings can be reactivated/);
  assert.match(academics,/class-subject-status/);
  assert.match(service,/REACTIVATE_CLASS_SUBJECT/);
  assert.match(service,/existingOffering\.Class_Subject_ID/);
});

test('schema 1.4.3 appends Term_ID to existing class-subject headers without reordering legacy fields', () => {
  const schemaSource = fs.readFileSync(path.join(root, 'backend/apps-script/config/SchoolWorkbookSchema.gs'), 'utf8');
  const context = vm.createContext({ apiError_: (code, message) => Object.assign(new Error(message), { code }) });
  new vm.Script(schemaSource).runInContext(context);
  const existing = ['Class_Subject_ID', 'School_ID', 'Class_ID', 'Subject_ID', 'Academic_Year_ID', 'Is_Compulsory', 'Status'];
  let appended = [];
  const sheet = {
    getLastColumn: () => existing.length,
    getRange: () => ({
      getDisplayValues: () => [existing],
      setValues: (rows) => { appended = rows[0]; }
    }),
    setFrozenRows: () => {}
  };
  context.ensureWorkbookHeaderRow_(sheet, [...existing, 'Term_ID']);
  assert.deepEqual(appended, ['Term_ID']);
  assert.deepEqual(existing, ['Class_Subject_ID', 'School_ID', 'Class_ID', 'Subject_ID', 'Academic_Year_ID', 'Is_Compulsory', 'Status']);
});

test('class-subject offering API and Staff teaching allocations preserve optional term scope', () => {
  const api = fs.readFileSync(path.join(root, 'api/school-admin/[action].js'), 'utf8');
  const academics = fs.readFileSync(path.join(root, 'frontend/src/pages/SchoolModuleWorkspace.tsx'), 'utf8');
  const teaching = fs.readFileSync(path.join(root, 'frontend/src/components/TeachingAllocationPanel.tsx'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'backend/apps-script/services/AcademicSetupService.gs'), 'utf8');
  assert.match(api,/termId: body\.termId \|\| ''/);
  assert.match(academics,/termId: selectedOfferingTermId/);
  assert.match(teaching,/!termId\?!x\.Term_ID:\(!x\.Term_ID\|\|x\.Term_ID===termId\)/);
  assert.match(teaching,/!viewTermId\|\|!x\.Term_ID\|\|x\.Term_ID===viewTermId/);
  assert.match(service,/String\(x\.Term_ID \|\| ''\) === termId/);
  assert.match(service,/overlapping academic period/);
});

test('class-subject removal route is authenticated and dependency-aware', () => {
  const api = fs.readFileSync(path.join(root, 'api/school-admin/[action].js'), 'utf8');
  const code = fs.readFileSync(path.join(root, 'backend/apps-script/Code.gs'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'backend/apps-script/services/AcademicSetupService.gs'), 'utf8');
  assert.match(api,/'class-subject-delete':\s*\{\s*method:\s*'DELETE'/);
  assert.match(api,/scriptAction:\s*'removeSchoolClassSubject'/);
  assert.match(code,/case 'removeSchoolClassSubject'/);
  assert.match(service,/function removeSchoolClassSubject_\(params\)/);
  assert.match(service,/Assessment_Schemes/);
  assert.match(service,/Assessment_Entries/);
  assert.match(service,/Grading_Scales/);
  assert.match(service,/OFFERING_HAS_ASSIGNMENTS/);
  assert.match(service,/DELETE_CLASS_SUBJECT_OFFERING/);
});

test('General Class and Subjects Overview groups offerings into one compact row per saved class', () => {
  const academics = fs.readFileSync(path.join(root, 'frontend/src/pages/SchoolModuleWorkspace.tsx'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'frontend/src/styles/school-workspace.css'), 'utf8');
  assert.match(academics, /<h2>\{view === 'school-management' \? 'Academic Years' : 'Academic Calendar'\}<\/h2>/, 'the calendar heading must reflect the owning workspace');
  for (const heading of ['School Classes', 'Class Subject Offerings', 'General Class and Subjects Overview']) {
    assert.equal(academics.split('<h2>' + heading + '</h2>').length - 1, 1, heading + ' heading should appear once');
  }
  for (const column of ['Class', 'Code', 'Education Level', 'Subjects', 'Status', 'Action']) assert.ok(academics.includes('<th>' + column + '</th>'));
  assert.match(academics,/overviewRows\.map\(\(\{ schoolClass, offerings \}\)/);
  assert.match(academics,/No subject recorded yet/);
  assert.match(academics,/Manage/);
  assert.match(styles,/\.academic-overview-table th,[\s\S]*?font-size: 10px/);
  assert.match(styles,/\.academic-overview-status\.is-active/);
});

test('legacy Teacher_ID references resolve to their permanent Staff record for display',()=>{
  const staffService=fs.readFileSync(path.join(root,'backend/apps-script/services/StaffManagementService.gs'),'utf8');
  assert.match(staffService,/staffMap\[String\(x\.Staff_ID\)\] = x; if \(x\.Teacher_ID\) staffMap\[String\(x\.Teacher_ID\)\] = x;/);
});

test('subject catalogue records remain the source for offerings without a separate visible catalogue card',()=>{
  const academics=fs.readFileSync(path.join(root,'frontend/src/pages/SchoolModuleWorkspace.tsx'),'utf8');
  const api=fs.readFileSync(path.join(root,'api/school-admin/[action].js'),'utf8');
  const service=fs.readFileSync(path.join(root,'backend/apps-script/services/AcademicSetupService.gs'),'utf8');
  assert.equal(academics.includes('<h2>Subject catalogue</h2>'),false);
  assert.match(academics,/const subjectCatalogue = data\.subjects\.length \? data\.subjects : \(data\.activeSubjects \|\| \[\]\)/);
  assert.match(academics,/subjectCatalogue\.filter\(\(subject\) =>/);
  assert.match(api,/'subject':\s*\{\s*method:\s*'PATCH'/);
  assert.match(api,/scriptAction:\s*'updateSchoolSubject'/);
  assert.match(service,/function updateSchoolSubject_\(params\)/);
  const code=fs.readFileSync(path.join(root,'backend/apps-script/Code.gs'),'utf8');
  assert.match(code,/case 'updateSchoolSubject'/);
  assert.match(service,/SUBJECT_HAS_INCOMPATIBLE_OFFERINGS/);
});
test('subject lifecycle actions are routed and dispatched only through Academics',()=>{
  const api=fs.readFileSync(path.join(root,'api/school-admin/[action].js'),'utf8');
  const code=fs.readFileSync(path.join(root,'backend/apps-script/Code.gs'),'utf8');
  const service=fs.readFileSync(path.join(root,'backend/apps-script/services/AcademicSetupService.gs'),'utf8');
  const academics=fs.readFileSync(path.join(root,'frontend/src/pages/SchoolModuleWorkspace.tsx'),'utf8');
  assert.match(api,/'subject-status':\s*\{\s*method:\s*'PATCH'/);
  assert.match(api,/scriptAction:\s*'updateSchoolSubjectStatus'/);
  assert.match(code,/case 'updateSchoolSubjectStatus'/);
  assert.match(service,/function updateSchoolSubjectStatus_\(params\)/);
  assert.match(service,/SUBJECT_HAS_ACTIVE_OFFERINGS/);
  assert.match(service,/SUBJECT_HAS_ACTIVE_ASSIGNMENTS/);
  assert.match(academics,/subject-status/);
});

test('workspace navigation places Academics before Staff and Staff no longer owns curriculum lists',()=>{
  const navigation=fs.readFileSync(path.join(root,'frontend/src/components/SchoolWorkspaceNavigation.tsx'),'utf8');
  const staff=fs.readFileSync(path.join(root,'frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  assert.ok(navigation.indexOf("label: 'Academics'") < navigation.indexOf("label: 'Staff'"));
  assert.doesNotMatch(staff,/PRESCHOOL_SUBJECTS|PRIMARY_SUBJECTS|JHS_SUBJECTS|curriculumSubjectAllowed/);
  assert.match(staff,/Teaching allocation history/);
});

test('schema 1.6.0 appends Class Manager lifecycle audit fields without reordering legacy data',()=>{
  const schemaSource=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  const context=vm.createContext({apiError_:(code,message)=>Object.assign(new Error(message),{code})});
  new vm.Script(schemaSource).runInContext(context);
  const appendedFields=['Ended_By','Ended_At','Supersedes_Assignment_ID','Superseded_By','Scheduled_End_Date','Suspension_Reason','Suspended_By','Suspended_At','Resumed_By','Resumed_At'];
  const existing=contract.tabs.Class_Management_Assignments.headers.filter(field=>!appendedFields.includes(field));
  let appended=[];
  const sheet={getLastColumn:()=>existing.length,getRange:()=>({getDisplayValues:()=>[existing],setValues:rows=>{appended=rows[0];}}),setFrozenRows:()=>{}};
  context.ensureWorkbookHeaderRow_(sheet,contract.tabs.Class_Management_Assignments.headers);
  assert.deepEqual(appended,appendedFields);
  assert.deepEqual(existing,contract.tabs.Class_Management_Assignments.headers.slice(0,existing.length));
});


test('schema 1.4.8 appends teaching lifecycle fields and provisions persistent draft ledgers',()=>{
  const schemaSource=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  const context=vm.createContext({apiError_:(code,message)=>Object.assign(new Error(message),{code})});
  new vm.Script(schemaSource).runInContext(context);
  const appendedFields=['End_Reason','Ended_By','Ended_At','Scheduled_End_Date'];
  const existing=contract.tabs.Teacher_Assignments.headers.filter(field=>!appendedFields.includes(field));
  let appended=[];
  const sheet={getLastColumn:()=>existing.length,getRange:()=>({getDisplayValues:()=>[existing],setValues:rows=>{appended=rows[0];}}),setFrozenRows:()=>{}};
  context.ensureWorkbookHeaderRow_(sheet,contract.tabs.Teacher_Assignments.headers);
  assert.deepEqual(appended,appendedFields);
  const tabs=vm.runInContext('NIW_SCHOOL_WORKBOOK_TABS_',context);
  assert.ok(tabs.Teacher_Assignment_Drafts.includes('Draft_Version'));
  assert.ok(tabs.Teacher_Assignment_Draft_Items.includes('Confirmed_Assignment_ID'));
  assert.deepEqual(Array.from(tabs.Teacher_Assignment_Drafts),contract.tabs.Teacher_Assignment_Drafts.headers);
  assert.deepEqual(Array.from(tabs.Teacher_Assignment_Draft_Items),contract.tabs.Teacher_Assignment_Draft_Items.headers);
});
