'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','backend/apps-script/services/StaffManagementService.gs'),'utf8');
const context=vm.createContext({apiError_:(code,message)=>Object.assign(new Error(message),{code})});
new vm.Script(source).runInContext(context);

test('staff dates accept only real ISO calendar dates and preserve blank optional dates',()=>{
  assert.equal(context.staffDate_('2026-12-24','Invalid date'),'2026-12-24');
  assert.equal(context.staffDate_('','Invalid date'),'');
  assert.throws(()=>context.staffDate_('24/12/2026','Invalid date'),/Invalid date/);
  assert.throws(()=>context.staffDate_('2026-02-29','Invalid date'),/Invalid date/);
});
test('staff email validation normalises valid addresses and rejects malformed values',()=>{
  assert.equal(context.staffEmail_(' STAFF@EXAMPLE.COM '),'staff@example.com');
  assert.equal(context.staffEmail_(''),'');
  assert.throws(()=>context.staffEmail_('not-an-email'),/valid email address/i);
});
test('staff status mapping preserves active, inactive and leave states',()=>{
  assert.equal(context.staffStatus_('ACTIVE'),'ACTIVE');
  assert.equal(context.staffStatus_('INACTIVE'),'INACTIVE');
  assert.equal(context.staffStatus_('ON_LEAVE'),'ON_LEAVE');
  assert.equal(context.staffStatus_('ON LEAVE'),'ON_LEAVE');
});
test('staff names and profile text are trimmed and bounded',()=>{
  assert.equal(context.staffText_('  Ama  ',20,''),'Ama');
  assert.throws(()=>context.staffText_('x'.repeat(21),20,''),/too long/i);
});
test('staff service retains existing teacher IDs and links staff assignment references through Teacher_ID',()=>{
  assert.match(source,/Staff_ID: id[\s\S]*Teacher_ID: id/);
  assert.match(source,/Teacher_ID: staff\.Teacher_ID \|\| staff\.Staff_ID/);
  assert.match(source,/function staffMigrateLegacyTeachers_/);
  assert.match(source,/function updateSchoolStaffStatus_/);\n  assert.match(source,/function staffAdjustAssignmentsForStatus_/);\n  assert.match(source,/nextStatus === 'ON_LEAVE' && current === 'ACTIVE'/);\n  assert.match(source,/nextStatus === 'INACTIVE' && \(current === 'ACTIVE' \|\| current === 'SUSPENDED'\)/);\n  assert.match(source,/nextStatus === 'ACTIVE' && previousStatus === 'ON_LEAVE' && current === 'SUSPENDED'/);
});

test('staff leave suspends teaching assignments, return restores them, and inactive status ends them',()=>{
  const headers=['Assignment_ID','School_ID','Teacher_ID','Class_ID','Subject_ID','Assignment_Type','Academic_Year_ID','Start_Date','End_Date','Assignment_Status','Assigned_By','Created_At'];
  const rows=[
    headers,
    ['A1','SCH-1','STAFF-1','CLASS-1','SUB-1','SUBJECT_TEACHER','AY-1','2026-09-01','','ACTIVE','',''],
    ['A2','SCH-1','STAFF-1','CLASS-2','','CLASS_TEACHER','AY-1','2026-09-01','','ENDED','',''],
    ['A3','SCH-2','STAFF-1','CLASS-3','','CLASS_TEACHER','AY-1','2026-09-01','','ACTIVE','',''],
    ['A4','SCH-1','STAFF-2','CLASS-4','','CLASS_TEACHER','AY-1','2026-09-01','','ACTIVE','','']
  ];
  const sheetRows=rows.map(row=>row.slice());
  const sheet={
    getLastRow:()=>sheetRows.length,
    getLastColumn:()=>headers.length,
    getDataRange:()=>({getValues:()=>sheetRows.map(row=>row.slice())}),
    getRange:(row)=>({getDisplayValues:()=>[headers],setValues:(values)=>{sheetRows[row-1]=values[0].slice();}})
  };
  const spreadsheet={getSheetByName:()=>sheet};
  const contextData={schoolId:'SCH-1',spreadsheet};
  const snapshots=context.staffAdjustAssignmentsForStatus_(contextData,'STAFF-1','ACTIVE','ON_LEAVE','2026-12-24');
  assert.equal(sheetRows[1][9],'SUSPENDED');
  assert.equal(sheetRows[1][8],'');
  assert.equal(sheetRows[3][9],'ACTIVE','other schools are untouched');
  assert.equal(sheetRows[4][9],'ACTIVE','other staff are untouched');
  context.staffAdjustAssignmentsForStatus_(contextData,'STAFF-1','ON_LEAVE','ACTIVE','2026-12-25');
  assert.equal(sheetRows[1][9],'ACTIVE');
  context.staffAdjustAssignmentsForStatus_(contextData,'STAFF-1','ACTIVE','INACTIVE','2026-12-26');
  assert.equal(sheetRows[1][9],'ENDED');
  assert.equal(sheetRows[1][8],'2026-12-26');
  assert.equal(snapshots.length,1);
});
