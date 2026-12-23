'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const vm=require('node:vm');
const root=path.join(__dirname,'..');
const contract=JSON.parse(fs.readFileSync(path.join(root,'backend/schemas/school-workbook.contract.json'),'utf8'));
test('school workbook schema contains the approved 48 tabs',()=>{
  assert.equal(contract.tabCount,48); assert.equal(Object.keys(contract.tabs).length,48);
  assert.ok(contract.tabs.Data_Import_Rows); assert.ok(contract.tabs.School_Attendance_Days); assert.ok(contract.tabs.Learner_Term_Comments); assert.ok(contract.tabs.Academic_Year_Rollover_Log);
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
  for(const file of ['backend/apps-script/Code.gs','backend/apps-script/config/SchoolWorkbookSchema.gs','backend/apps-script/repositories/WorkspaceProvisioningRepository.gs','backend/apps-script/services/SchoolWorkspaceProvisioningService.gs','backend/apps-script/services/LearnerManagementService.gs']) {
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

test('authenticated school workspace context applies the additive workbook migration',()=>{
  const source=fs.readFileSync(path.join(root,'backend/apps-script/services/AcademicSetupService.gs'),'utf8');
  assert.match(source,/ensureSchoolWorkbookSchema_\(spreadsheet, null\)/);
  const schemaSource=fs.readFileSync(path.join(root,'backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  assert.match(schemaSource,/updateSchoolProfileSchemaVersion_\(spreadsheet\)/);
});
