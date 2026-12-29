'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','backend/apps-script/services/StaffManagementService.gs'),'utf8');
const context=vm.createContext({apiError_:(code,message)=>Object.assign(new Error(message),{code}),readAcademicRows_:()=>[]});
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
test('staff role is restricted to the six approved values',()=>{
  const allowed=['Administrator','Headteacher','Assistant Headteacher','Teacher','Non-teaching Staff','Other'];
  allowed.forEach(role=>assert.equal(context.staffRole_(role),role));
  assert.throws(()=>context.staffRole_('Class Teacher'),e=>e.code==='INVALID_STAFF_ROLE');
  assert.throws(()=>context.staffRole_('School Administrator'),e=>e.code==='INVALID_STAFF_ROLE');
});
test('Staff Register separates one class manager from effective subject and rotational teaching classes',()=>{
  const classes={C1:{Class_Status:'ACTIVE'},C2:{Class_Status:'ACTIVE'},C3:{Class_Status:'INACTIVE'}};
  const years={Y1:{Academic_Year_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2027-07-31'},Y2:{Academic_Year_Status:'INACTIVE'}};
  const terms={T1:{Academic_Year_ID:'Y1',Term_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2026-12-20'},T2:{Academic_Year_ID:'Y2',Term_Status:'ACTIVE'}};
  const active={Assignment_Status:'ACTIVE',Assignment_Type:'SUBJECT_TEACHER',Class_ID:'C1',Academic_Year_ID:'Y1',Term_ID:'',Start_Date:'2026-09-01',End_Date:'2027-07-31'};
  assert.equal(context.staffAssignmentIsEffective_(active,classes,years,terms,'2026-12-27'),true);
  assert.equal(context.staffAssignmentIsEffective_({...active,Assignment_Type:'CLASS_TEACHER'},classes,years,terms,'2026-12-27'),false,'class management is not a teaching class');
  assert.equal(context.staffAssignmentIsEffective_({...active,Assignment_Type:'ROTATIONAL_TEACHER',Class_ID:'C2'},classes,years,terms,'2026-12-27'),true,'rotational teaching counts as teaching');
  assert.equal(context.staffAssignmentIsEffective_({...active,Term_ID:'T1'},classes,years,terms,'2026-12-27'),false,'an expired term-specific allocation is excluded');
  assert.equal(context.staffAssignmentIsEffective_({...active,Term_ID:'T2'},classes,years,terms,'2026-10-01'),false,'a term must belong to the selected academic year');
  assert.equal(context.staffAssignmentIsEffective_({...active,Class_ID:'C3'},classes,years,terms,'2026-10-01'),false,'inactive classes are excluded');
  assert.equal(context.staffAssignmentIsEffective_({...active,Academic_Year_ID:'Y2'},classes,years,terms,'2026-10-01'),false,'inactive academic years are excluded');
  const manager={...active,Assignment_Status:'ACTIVE',Class_ID:'C2'};
  assert.equal(context.staffClassManagementAssignmentIsEffective_(manager,classes,years,terms,'2026-12-27'),true,'class manager assignment is effective without any subject allocation');
  assert.equal(context.staffClassManagementAssignmentIsEffective_({...manager,Assignment_Status:'ENDED'},classes,years,terms,'2026-12-27'),false);
  assert.ok(source.includes("x.Class_Manager_Class = managerConflict ? 'Review conflicting assignments' : managerClasses.join(', ');"));
  assert.ok(source.includes("x.Teaching_Classes = teachingClasses.join(', ')"));
});


test('Add Member exposes the approved six roles and class management can be saved independently',()=>{
  const panel=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  const roles=['Administrator','Headteacher','Assistant Headteacher','Teacher','Non-teaching Staff','Other'];
  roles.forEach(role=>assert.ok(panel.includes("'" + role + "'"),'missing role: '+role));
  assert.ok(panel.includes("const STAFF_ROLE_OPTIONS=['Administrator','Headteacher','Assistant Headteacher','Teacher','Non-teaching Staff','Other']"));
  assert.match(panel,/Class_Manager_Class/);
  assert.match(panel,/Teaching_Classes/);
  assert.match(panel,/Class management responsibility/);
  assert.match(panel,/classManagerEnabled/);
  const classManagement=fs.readFileSync(path.join(__dirname,'..','frontend/src/components/ClassManagementPanel.tsx'),'utf8');
  assert.match(classManagement,/class-management-assign/);
  assert.match(classManagement,/staffId:form\.staffId,classId:form\.classId,academicYearId:form\.academicYearId/);
  assert.doesNotMatch(classManagement,/subjectId|Subject_ID/);
});


test('legacy staff designations display only approved role values',()=>{
  assert.equal(context.staffRoleForDisplay_('Class Teacher','TEACHING'),'Teacher');
  assert.equal(context.staffRoleForDisplay_('Subject Teacher','TEACHING'),'Teacher');
  assert.equal(context.staffRoleForDisplay_('School Administrator','NON_TEACHING'),'Non-teaching Staff');
  assert.equal(context.staffRoleForDisplay_('Unrecognised legacy title','TEACHING'),'Other');
  ['Administrator','Headteacher','Assistant Headteacher','Teacher','Non-teaching Staff','Other'].forEach(role=>{
    assert.equal(context.staffRoleForDisplay_(role,'TEACHING'),role);
  });
});

test('staff status mapping preserves active, inactive and leave states',()=>{
  assert.equal(context.staffStatus_('ACTIVE'),'ACTIVE');
  assert.equal(context.staffStatus_('INACTIVE'),'INACTIVE');
  assert.equal(context.staffStatus_('ON_LEAVE'),'ON_LEAVE');
  assert.equal(context.staffStatus_('ON LEAVE'),'ON_LEAVE');
  assert.equal(context.staffStatus_('SUSPENDED'),'SUSPENDED');
  assert.equal(context.staffStatus_('FORMER'),'FORMER');
});
test('staff names and profile text are trimmed and bounded',()=>{
  assert.equal(context.staffText_('  Ama  ',20,''),'Ama');
  assert.throws(()=>context.staffText_('x'.repeat(21),20,''),/too long/i);
});
test('staff service retains existing teacher IDs and links staff assignment references through Teacher_ID',()=>{
  assert.match(source,/Staff_ID: id[\s\S]*Teacher_ID: id/);
  assert.match(source,/Teacher_ID: staff\.Teacher_ID \|\| staff\.Staff_ID/);
  assert.match(source,/function staffMigrateLegacyTeachers_/);
  assert.match(source,/function updateSchoolStaffStatus_/);
  assert.match(source,/function staffAdjustAssignmentsForStatus_/);
  assert.match(source,/\(nextStatus === 'ON_LEAVE' \|\| nextStatus === 'SUSPENDED'\) && current === 'ACTIVE'/);
  assert.match(source,/\(nextStatus === 'INACTIVE' \|\| nextStatus === 'FORMER'\) && \(current === 'ACTIVE' \|\| current === 'SUSPENDED'\)/);
  assert.match(source,/nextStatus === 'ACTIVE' && \(previousStatus === 'ON_LEAVE' \|\| previousStatus === 'SUSPENDED'\) && current === 'SUSPENDED'/);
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

test('assignment conflict rules keep class and subject responsibilities separate and require explicit shared groups',()=>{
  const year={Start_Date:'2026-09-01',End_Date:'2027-07-31'};
  const base={School_ID:'SCH-1',Teacher_ID:'STAFF-1',Class_ID:'CLASS-4',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'',Assignment_Status:'ACTIVE',Term_ID:''};
  const classTeacher={...base,Assignment_Type:'CLASS_TEACHER',Subject_ID:''};
  const sameTeacherSubject={...base,Assignment_Type:'SUBJECT_TEACHER',Subject_ID:'SCI'};
  assert.equal(context.staffAssignmentConflicts_(sameTeacherSubject,classTeacher,year,null),false,'class responsibility and subject teaching coexist');
  const otherTeacherSubject={...sameTeacherSubject,Teacher_ID:'STAFF-2'};
  assert.equal(context.staffAssignmentConflicts_(sameTeacherSubject,otherTeacherSubject,year,null),true,'sharing is rejected unless an explicit shared group is configured');
  const sharedA={...sameTeacherSubject,Shared_Group_ID:'SHARED-SCI-B4'};
  const sharedB={...otherTeacherSubject,Shared_Group_ID:'SHARED-SCI-B4'};
  assert.equal(context.staffAssignmentConflicts_(sharedA,sharedB,year,null),false,'the same explicit shared group permits distinct teachers to share an allocation');
  assert.equal(context.staffAssignmentConflicts_(sharedA,{...sharedB,Shared_Group_ID:'SHARED-SCI-B5'},year,null),true,'different shared group IDs do not authorise sharing');
  assert.equal(context.staffAssignmentConflicts_(sameTeacherSubject,{...sameTeacherSubject},year,null),true,'the same teacher cannot receive an overlapping duplicate subject allocation');
});
test('assignment conflict rules prevent overlapping primary class teachers but permit separate periods',()=>{
  const year={Start_Date:'2026-09-01',End_Date:'2027-07-31'};
  const a={Teacher_ID:'STAFF-1',Class_ID:'CLASS-4',Subject_ID:'',Assignment_Type:'CLASS_TEACHER',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'',Assignment_Status:'ACTIVE',Term_ID:''};
  assert.equal(context.staffAssignmentConflicts_({...a,Teacher_ID:'STAFF-2'},a,year,null),true);
  assert.equal(context.staffAssignmentConflicts_({...a,Teacher_ID:'STAFF-2',Start_Date:'2027-01-01',End_Date:'2027-07-31'}, {...a,End_Date:'2026-12-31'},year,null),false);
});
test('term-specific assignments are scoped separately while year-wide assignments overlap terms',()=>{
  const year={Start_Date:'2026-09-01',End_Date:'2027-07-31'};
  const first={Teacher_ID:'STAFF-1',Class_ID:'CLASS-4',Subject_ID:'SCI',Assignment_Type:'SUBJECT_TEACHER',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2026-12-20',Assignment_Status:'ACTIVE',Term_ID:'TERM-1'};
  const second={...first,Start_Date:'2027-01-05',End_Date:'2027-04-15',Term_ID:'TERM-2'};
  assert.equal(context.staffAssignmentConflicts_(first,second,year,null),false);
  assert.equal(context.staffAssignmentConflicts_({...first,Term_ID:''},first,year,null),true,'a year-wide assignment overlaps the same term');
});

test('teacher access separates class management from subject teaching and enforces effective scope',()=>{
  const contextData={schoolId:'SCH-1',spreadsheet:{}};
  let staff={Staff_ID:'STF-1',Teacher_ID:'TCH-1',Staff_Category:'TEACHING',Staff_Status:'ACTIVE'};
  const years=[{Academic_Year_ID:'AY-1',Academic_Year_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2027-07-31'}];
  const terms=[{Term_ID:'TERM-1',Academic_Year_ID:'AY-1',Term_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2026-12-20'},{Term_ID:'TERM-2',Academic_Year_ID:'AY-1',Term_Status:'ACTIVE',Start_Date:'2027-01-05',End_Date:'2027-04-15'}];
  const classes=[{Class_ID:'CLS-1',Class_Status:'ACTIVE'}];
  const subjects=[{Subject_ID:'SCI',Subject_Status:'ACTIVE'},{Subject_ID:'HIST',Subject_Status:'ACTIVE'}];
  const offerings=[{Class_ID:'CLS-1',Subject_ID:'SCI',Academic_Year_ID:'AY-1',Status:'ACTIVE'}];
  const assignments=[
    {Assignment_ID:'A-SCI',Teacher_ID:'TCH-1',Class_ID:'CLS-1',Subject_ID:'SCI',Assignment_Type:'SUBJECT_TEACHER',Academic_Year_ID:'AY-1',Term_ID:'TERM-1',Start_Date:'2026-09-01',End_Date:'2026-12-20',Assignment_Status:'ACTIVE'}
  ];
  const management=[
    {Management_Assignment_ID:'M-1',Staff_ID:'STF-1',Class_ID:'CLS-1',Academic_Year_ID:'AY-1',Term_ID:'',Start_Date:'2026-09-01',End_Date:'2027-07-31',Assignment_Status:'ACTIVE'}
  ];
  context.staffReadRows_=(spreadsheet,name)=>name==='Staff'?[staff]:[];
  context.staffMigrateLegacyClassManagementAssignments_=()=>({migrated:0,unmapped:0});
  context.readAcademicRows_=(spreadsheet,name)=>({
    Academic_Years:years,Academic_Terms:terms,Classes:classes,Subjects:subjects,
    Class_Subjects:offerings,Teacher_Assignments:assignments,
    Class_Management_Assignments:management
  }[name]||[]);
  const params={teacherId:'TCH-1',classId:'CLS-1',subjectId:'SCI',academicYearId:'AY-1',termId:'TERM-1',accessDate:'2026-11-01'};
  assert.equal(context.assertTeacherAssignmentAccess_(contextData,params).assignment.Assignment_ID,'A-SCI');
  assert.equal(context.assertTeacherAssignmentAccess_(contextData,{...params,subjectId:''}).assignment.Management_Assignment_ID,'M-1');
  assert.equal(context.assertTeacherAssignmentAccess_(contextData,{...params,subjectId:''}).responsibilityType,'CLASS_MANAGEMENT');
  assert.throws(()=>context.assertTeacherAssignmentAccess_(contextData,{...params,classId:'CLS-2'}),e=>e.code==='TEACHER_ASSIGNMENT_ACCESS_DENIED');
  assert.throws(()=>context.assertTeacherAssignmentAccess_(contextData,{...params,subjectId:'HIST'}),e=>e.code==='TEACHER_ASSIGNMENT_ACCESS_DENIED');
  assert.throws(()=>context.assertTeacherAssignmentAccess_(contextData,{...params,accessDate:'2027-01-05'}),e=>e.code==='TEACHER_ASSIGNMENT_ACCESS_DENIED');
  assert.throws(()=>context.assertTeacherAssignmentAccess_(contextData,{...params,termId:'TERM-2',accessDate:'2027-02-01'}),e=>e.code==='TEACHER_ASSIGNMENT_ACCESS_DENIED','a term-one teaching assignment must not grant access in term two');
  management[0].Assignment_Status='SUSPENDED';
  assert.throws(()=>context.assertTeacherAssignmentAccess_(contextData,{...params,subjectId:''}),e=>e.code==='TEACHER_ASSIGNMENT_ACCESS_DENIED','suspended class-management assignments must not grant access');
  management[0].Assignment_Status='ACTIVE';
  assignments[0].Assignment_Status='SUSPENDED';
  assert.throws(()=>context.assertTeacherAssignmentAccess_(contextData,params),e=>e.code==='TEACHER_ASSIGNMENT_ACCESS_DENIED','suspended teaching assignments must not grant access');
  assignments[0].Assignment_Status='ACTIVE';
  assignments[0].Assignment_Type='ROTATIONAL_TEACHER';
  assert.equal(context.assertTeacherAssignmentAccess_(contextData,params).assignment.Assignment_ID,'A-SCI','rotational teachers receive only the explicitly assigned subject scope');
  staff={...staff,Staff_Status:'ON_LEAVE'};
  assert.throws(()=>context.assertTeacherAssignmentAccess_(contextData,params),e=>e.code==='TEACHER_ASSIGNMENT_ACCESS_DENIED');
});

test('class manager conflict rules allow only one overlapping managed class per staff member',()=>{
  const years=[{Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2027-07-31'}];
  const terms=[];
  context.readAcademicRows_=(spreadsheet,name)=>name==='Academic_Years'?years:name==='Academic_Terms'?terms:[];
  const base={School_ID:'SCH-1',Staff_ID:'STAFF-1',Class_ID:'CLASS-1',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2027-07-31',Assignment_Status:'ACTIVE',Term_ID:''};
  assert.equal(context.staffClassManagementConflicts_(base,{...base,Class_ID:'CLASS-2'}, {schoolId:'SCH-1',spreadsheet:{}}),true,'one staff member cannot manage two classes in overlapping periods');
  assert.equal(context.staffClassManagementConflicts_(base,{...base,Staff_ID:'STAFF-2'}, {schoolId:'SCH-1',spreadsheet:{}}),true,'one class cannot have two overlapping managers');
  assert.equal(context.staffClassManagementConflicts_(base,{...base,Staff_ID:'STAFF-2',Class_ID:'CLASS-2'}, {schoolId:'SCH-1',spreadsheet:{}}),false,'different staff and classes do not conflict');
  assert.equal(context.staffClassManagementConflicts_(base,{...base,Class_ID:'CLASS-2',Start_Date:'2027-08-01'}, {schoolId:'SCH-1',spreadsheet:{}}),false,'a later non-overlapping responsibility is allowed');
});
test('legacy CLASS_TEACHER assignments migrate additively and idempotently to class management',()=>{
  // Re-evaluate the original service because the preceding access test stubs migration.
  new vm.Script(source).runInContext(context);
  const staff=[{Staff_ID:'STF-1',Teacher_ID:'TCH-1',Full_Name:'Test Teacher'}];
  const legacy=[
    {Assignment_ID:'LEG-1',Teacher_ID:'TCH-1',Class_ID:'CLS-1',Academic_Year_ID:'AY-1',Term_ID:'TERM-1',Start_Date:'2026-09-01',End_Date:'',Assignment_Status:'ACTIVE',Assignment_Type:'CLASS_TEACHER',Assigned_By:'ADMIN',Created_At:'2026-09-01T00:00:00Z'},
    {Assignment_ID:'SUB-1',Teacher_ID:'TCH-1',Class_ID:'CLS-1',Subject_ID:'SCI',Academic_Year_ID:'AY-1',Assignment_Status:'ACTIVE',Assignment_Type:'SUBJECT_TEACHER'}
  ];
  const original=JSON.stringify(legacy);
  const migrated=[];
  context.__legacyRows=legacy; context.__staffRows=staff; context.__migratedRows=migrated;
  vm.runInContext("staffReadRows_ = function(spreadsheet,name){ return name === 'Staff' ? __staffRows : name === 'Class_Management_Assignments' ? __migratedRows : []; };",context);
  vm.runInContext("readAcademicRows_ = function(spreadsheet,name){ return name === 'Teacher_Assignments' ? __legacyRows : []; };",context);
  vm.runInContext("academicId_ = function(){ return 'CMA-1'; };",context);
  vm.runInContext("staffAppendRecord_ = function(spreadsheet,name,record){ if(name !== 'Class_Management_Assignments') throw new Error('Unexpected target sheet'); __migratedRows.push(record); };",context);
  vm.runInContext("LockService = {getScriptLock:function(){return {waitLock:function(){},releaseLock:function(){}};}};",context);
  const data={schoolId:'SCH-1',spreadsheet:{}};
  assert.deepEqual(JSON.parse(JSON.stringify(context.staffMigrateLegacyClassManagementAssignments_(data))),{migrated:1,unmapped:0});
  assert.equal(migrated.length,1);
  assert.equal(migrated[0].Staff_ID,'STF-1');
  assert.equal(migrated[0].Legacy_Assignment_ID,'LEG-1');
  assert.equal(migrated[0].Assignment_Status,'ACTIVE');
  assert.equal(migrated[0].Scheduled_End_Date,'');
  assert.deepEqual(JSON.parse(JSON.stringify(context.staffMigrateLegacyClassManagementAssignments_(data))),{migrated:0,unmapped:0});
  assert.equal(migrated.length,1,'re-running migration must not duplicate records');
  assert.equal(JSON.stringify(legacy),original,'legacy Teacher_Assignments rows must remain unchanged');
});
test('staff assignment service requires active class-subject offerings and supports term scope',()=>{
  assert.match(source,/function createSchoolStaffAssignments_/);
  assert.match(source,/readAcademicRows_\(context\.spreadsheet, 'Class_Subjects', context\.schoolId\)/);
  assert.match(source,/SUBJECT_NOT_OFFERED/);
  assert.match(source,/Term_ID: termId/);
  assert.match(source,/!termId \? !String\(x\.Term_ID \|\| ''\) : \(!String\(x\.Term_ID \|\| ''\) \|\| String\(x\.Term_ID\) === termId\)/);
  assert.match(source,/function staffAssignmentConflicts_/);
  assert.match(source,/complete batch is validated before the first workbook write/);
});

test('legacy CLASS_TEACHER rows remain unchanged after their class management records are migrated',()=>{
  const headers=['Assignment_ID','School_ID','Teacher_ID','Class_ID','Subject_ID','Assignment_Type','Academic_Year_ID','Start_Date','End_Date','Assignment_Status','Assigned_By','Created_At','Term_ID'];
  const rows=[headers,['A1','SCH-1','STAFF-1','CLASS-1','','CLASS_TEACHER','AY-1','2026-09-01','','ACTIVE','','','']];
  const sheetRows=rows.map(row=>row.slice());
  const sheet={getLastRow:()=>sheetRows.length,getLastColumn:()=>headers.length,getDataRange:()=>({getValues:()=>sheetRows.map(row=>row.slice())}),getRange:(row)=>({getDisplayValues:()=>[headers],setValues:(values)=>{sheetRows[row-1]=values[0].slice();}})};
  const contextData={schoolId:'SCH-1',spreadsheet:{getSheetByName:()=>sheet}};
  context.readAcademicRows_=(spreadsheet,name)=>name==='Teacher_Assignments'?
    [{Assignment_ID:'A1',Teacher_ID:'STAFF-1',Class_ID:'CLASS-1',Subject_ID:'',Assignment_Type:'CLASS_TEACHER',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'',Assignment_Status:'ACTIVE',Term_ID:''}]:[];
  const snapshots=context.staffAdjustAssignmentsForStatus_(contextData,'STAFF-1','ACTIVE','ON_LEAVE','2026-12-25');
  assert.equal(sheetRows[1][9],'ACTIVE','the legacy row remains unchanged');
  assert.equal(snapshots.length,0);
  assert.equal(snapshots.restorationConflicts.length,0);
});

test('rotational teaching uses the same exact subject scope and conflict protections',()=>{
  const year={Start_Date:'2026-09-01',End_Date:'2027-07-31'};
  const rotational={Teacher_ID:'STAFF-1',Class_ID:'CLASS-4',Subject_ID:'SCI',Assignment_Type:'ROTATIONAL_TEACHER',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'',Assignment_Status:'ACTIVE',Term_ID:''};
  const other={...rotational,Teacher_ID:'STAFF-2',Assignment_Type:'SUBJECT_TEACHER'};
  assert.equal(context.staffAssignmentConflicts_(rotational,other,year,null),true);
  assert.equal(context.staffAssignmentConflicts_({...rotational,Shared_Group_ID:'G1'},{...other,Shared_Group_ID:'G1'},year,null),false);
  assert.match(source,/ROTATIONAL_TEACHER/);
});
test('staff suspension suspends assignments and reactivation restores eligible assignments',()=>{
  const headers=['Assignment_ID','School_ID','Teacher_ID','Class_ID','Subject_ID','Assignment_Type','Academic_Year_ID','Start_Date','End_Date','Assignment_Status','Assigned_By','Created_At','Term_ID'];
  const rows=[headers,['A1','SCH-1','STAFF-1','CLASS-1','SCI','ROTATIONAL_TEACHER','AY-1','2026-09-01','','ACTIVE','','','']];
  const sheetRows=rows.map(row=>row.slice());
  const sheet={getLastRow:()=>sheetRows.length,getLastColumn:()=>headers.length,getDataRange:()=>({getValues:()=>sheetRows.map(row=>row.slice())}),getRange:(row)=>({getDisplayValues:()=>[headers],setValues:(values)=>{sheetRows[row-1]=values[0].slice();}})};
  const data={schoolId:'SCH-1',spreadsheet:{getSheetByName:()=>sheet}};
  context.readAcademicRows_=(spreadsheet,name)=>name==='Teacher_Assignments'?
    [{Assignment_ID:'A1',Teacher_ID:'STAFF-1',Class_ID:'CLASS-1',Subject_ID:'SCI',Assignment_Type:'ROTATIONAL_TEACHER',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'',Assignment_Status:'ACTIVE',Term_ID:''}]:
    name==='Academic_Years'?[{Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2027-07-31'}]:[];
  context.staffAdjustAssignmentsForStatus_(data,'STAFF-1','ACTIVE','SUSPENDED','2026-12-25');
  assert.equal(sheetRows[1][9],'SUSPENDED');
  context.staffAdjustAssignmentsForStatus_(data,'STAFF-1','SUSPENDED','ACTIVE','2026-12-26');
  assert.equal(sheetRows[1][9],'ACTIVE');
});


test('staff service contains no destructive staff deletion operation',()=>{
  assert.doesNotMatch(source,/deleteSchoolStaff_|staffDeleteRowsById_|getSchoolStaffAccountLink_/);
});

test('staff assignment and teacher access share multi-level subject applicability',()=>{
  assert.equal(context.staffSubjectAppliesToClass_('CRECHE,NURSERY,KINDERGARTEN','CRECHE'),true);
  assert.equal(context.staffSubjectAppliesToClass_('CRECHE,NURSERY,KINDERGARTEN','NURSERY'),true);
  assert.equal(context.staffSubjectAppliesToClass_('CRECHE,NURSERY,KINDERGARTEN','KINDERGARTEN'),true);
  assert.equal(context.staffSubjectAppliesToClass_('CRECHE,NURSERY,KINDERGARTEN','PRIMARY'),false);
  assert.equal(context.staffSubjectAppliesToClass_('GENERAL','JHS'),true);
  assert.equal(context.staffSubjectAppliesToClass_('PRIMARY','JHS'),false);
});


test('class management is implemented as a separate, audited responsibility lifecycle',()=>{
  assert.match(source,/function createSchoolClassManagementAssignment_/);
  assert.match(source,/function replaceSchoolClassManagementAssignment_/);
  assert.match(source,/function endSchoolClassManagementAssignment_/);
  assert.match(source,/staffAppendRecord_\(context\.spreadsheet, 'Class_Management_Assignments', record\)/);
  assert.match(source,/writeAcademicAudit_\(context, 'ASSIGN_CLASS_MANAGER'/);
  assert.match(source,/writeAcademicAudit_\(context, 'REPLACE_CLASS_MANAGER'/);
  assert.match(source,/writeAcademicAudit_\(context, 'END_CLASS_MANAGER'/);
  assert.match(source,/Only active teaching staff can be assigned as a class manager/);
  assert.match(source,/var managerRecords = classManagementAssignments\.filter/);
  assert.match(source,/x\.Class_Manager_Class = managerConflict \?/);
});

test('class management conflicts are based on the same class, academic year and overlapping dates',()=>{
  const years=[{Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2027-07-31'}];
  const terms=[
    {Term_ID:'T1',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2026-12-20'},
    {Term_ID:'T2',Academic_Year_ID:'AY-1',Start_Date:'2027-01-05',End_Date:'2027-04-15'}
  ];
  context.readAcademicRows_=(spreadsheet,name)=>name==='Academic_Years'?years:name==='Academic_Terms'?terms:[];
  const base={School_ID:'SCH-1',Class_ID:'CLS-1',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2026-12-20',Assignment_Status:'ACTIVE',Term_ID:'T1'};
  const data={schoolId:'SCH-1',spreadsheet:{}};
  assert.equal(context.staffClassManagementConflicts_({...base,Staff_ID:'STF-2'}, {...base,Staff_ID:'STF-1'},data),true);
  assert.equal(context.staffClassManagementConflicts_({...base,Staff_ID:'STF-2',Start_Date:'2027-01-05',End_Date:'2027-04-15',Term_ID:'T2'}, {...base,Staff_ID:'STF-1'},data),false);
  assert.equal(context.staffClassManagementConflicts_({...base,Staff_ID:'STF-2',Term_ID:'',Start_Date:'2026-09-01',End_Date:'2027-07-31'}, {...base,Staff_ID:'STF-1'},data),true);
  assert.equal(context.staffClassManagementConflicts_({...base,Class_ID:'CLS-2',Staff_ID:'STF-2'}, {...base,Staff_ID:'STF-1'},data),false);
  assert.equal(context.staffClassManagementConflicts_({...base,Academic_Year_ID:'AY-2',Staff_ID:'STF-2'}, {...base,Staff_ID:'STF-1'},data),false);
});

test('class management schema retains end and replacement audit fields',()=>{
  const schema=fs.readFileSync(path.join(__dirname,'..','backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  const contract=fs.readFileSync(path.join(__dirname,'..','backend/schemas/school-workbook.contract.json'),'utf8');
  for(const field of ['Ended_By','Ended_At','Supersedes_Assignment_ID','Superseded_By','Scheduled_End_Date','Suspension_Reason','Suspended_By','Suspended_At','Resumed_By','Resumed_At']){
    assert.match(schema,new RegExp('"' + field + '"'));
    assert.match(contract,new RegExp('"' + field + '"'));
  }
});


test('staff leave, suspension and deactivation pause or end independent class-management duties',()=>{
  const headers=['Management_Assignment_ID','School_ID','Staff_ID','Class_ID','Academic_Year_ID','Term_ID','Start_Date','End_Date','Assignment_Status','Assigned_By','Created_At','Updated_At','End_Reason','Legacy_Assignment_ID','Ended_By','Ended_At','Supersedes_Assignment_ID','Superseded_By','Scheduled_End_Date'];
  const rows=[headers,
    ['M1','SCH-1','STF-1','CLS-1','AY-1','','2026-09-01','2027-07-31','ACTIVE','','','','','','','','','','2027-07-31'],
    ['M2','SCH-2','STF-1','CLS-2','AY-1','','2026-09-01','2027-07-31','ACTIVE','','','','','','','','','','2027-07-31']];
  const values=rows.map(row=>row.slice());
  const sheet={getLastRow:()=>values.length,getLastColumn:()=>headers.length,getDataRange:()=>({getValues:()=>values.map(row=>row.slice())}),
    getRange:(row)=>({getDisplayValues:()=>[headers],setValues:(next)=>{values[row-1]=next[0].slice();}})};
  const data={schoolId:'SCH-1',spreadsheet:{getSheetByName:()=>sheet},membership:{userId:'ADMIN-1'}};
  context.readAcademicRows_=(spreadsheet,name)=>name==='Class_Management_Assignments'?
    [{Management_Assignment_ID:'M1',School_ID:'SCH-1',Staff_ID:'STF-1',Class_ID:'CLS-1',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2027-07-31',Assignment_Status:'ACTIVE'}]:[];
  let snapshots=context.staffAdjustClassManagementForStatus_(data,'STF-1','ACTIVE','ON_LEAVE','2026-12-24');
  assert.equal(values[1][8],'SUSPENDED');
  assert.equal(values[2][8],'ACTIVE','another school remains untouched');
  context.staffAdjustClassManagementForStatus_(data,'STF-1','ON_LEAVE','ACTIVE','2026-12-25');
  assert.equal(values[1][8],'ACTIVE','eligible class-management responsibility is restored');
  context.staffAdjustClassManagementForStatus_(data,'STF-1','ACTIVE','INACTIVE','2026-12-26','Employment ended by the school.');
  assert.equal(values[1][8],'ENDED');
  assert.equal(values[1][7],'2026-12-26');
  assert.equal(values[1][12],'Employment ended by the school.');
  assert.equal(values[1][14],'ADMIN-1');
  assert.equal(values[1][18],'2027-07-31','the planned end date remains available after deactivation');
  assert.equal(snapshots.length,1);
});

test('Staff Management keeps Class Manager fields but removes the standalone Class Management card',()=>{
  const panel=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  const component=fs.readFileSync(path.join(__dirname,'..','frontend/src/components/ClassManagementPanel.tsx'),'utf8');
  assert.doesNotMatch(panel,/import ClassManagementPanel/);
  assert.doesNotMatch(panel,/<ClassManagementPanel/);
  assert.match(panel,/<th>Class manager<\/th>/);
  assert.match(panel,/staffClassManager\(x\)/);
  assert.match(component,/class-management-assign/);
  assert.match(component,/class-management-replace/);
  assert.match(component,/class-management-end/);
  assert.match(component,/The existing record will be ended and a replacement record will preserve the history/);
});


test('teaching allocation writes require a persistent draft and remain separate from Class Management',()=>{
  const academics=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/SchoolModuleWorkspace.tsx'),'utf8');
  const staffPanel=fs.readFileSync(path.join(__dirname,'..','frontend/src/components/TeachingAllocationPanel.tsx'),'utf8');
  assert.match(source,/TEACHING_DRAFT_REQUIRED/);
  assert.match(source,/function saveSchoolTeachingAllocationDraft_/);
  assert.match(source,/function confirmSchoolTeachingAllocationDraft_/);
  assert.doesNotMatch(academics,/AcademicTeachingAllocationPanel|academic-assignments|CLASS_TEACHER/);
  assert.match(staffPanel,/classManagementAssignments/);
  assert.match(staffPanel,/Class manager:/);
});


test('class manager creation validates school records, appends independently and rejects overlapping managers',()=>{
  new vm.Script(source).runInContext(context);
  const staff=[{Staff_ID:'STF-1',Full_Name:'Class Manager One',Staff_Category:'TEACHING',Staff_Status:'ACTIVE'}];
  const classes=[{Class_ID:'CLS-1',Class_Name:'Basic 1',Class_Status:'ACTIVE'}];
  const years=[{Academic_Year_ID:'AY-1',Academic_Year_Name:'2026/2027',Academic_Year_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2027-07-31'}];
  const terms=[{Term_ID:'TERM-1',Academic_Year_ID:'AY-1',Term_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2026-12-20'}];
  const existing=[],created=[];
  const data={schoolId:'SCH-1',spreadsheet:{},membership:{userId:'ADMIN-1'}};
  context.getSchoolAcademicContext_=()=>data;
  context.LockService={getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})};
  context.staffReadRows_=(spreadsheet,name)=>name==='Staff'?staff:[];
  context.readAcademicRows_=(spreadsheet,name)=>({
    Classes:classes,Academic_Years:years,Academic_Terms:terms,Class_Management_Assignments:existing
  }[name]||[]);
  context.staffAppendRecord_=(spreadsheet,name,record)=>{assert.equal(name,'Class_Management_Assignments');created.push(record);};
  context.academicId_=()=> 'CMA-NEW';
  context.writeAcademicAudit_=()=>{};
  const params={staffId:'STF-1',classId:'CLS-1',academicYearId:'AY-1',termId:'TERM-1',startDate:'2026-09-01',endDate:'2026-12-20',firebaseUid:'ADMIN-UID'};
  const createdRecord=context.createSchoolClassManagementAssignment_(params);
  assert.equal(createdRecord.Staff_ID,'STF-1');
  assert.equal(createdRecord.Class_ID,'CLS-1');
  assert.equal(createdRecord.Assignment_Status,'ACTIVE');
  assert.equal(created.length,1);
  assert.equal(createdRecord.Assigned_By,'ADMIN-UID');
  assert.equal(createdRecord.Scheduled_End_Date,'2026-12-20');
  existing.push({...createdRecord,Management_Assignment_ID:'CMA-EXISTING'});
  assert.throws(()=>context.createSchoolClassManagementAssignment_({...params,staffId:'STF-2'}),e=>e.code==='STAFF_NOT_ASSIGNABLE');
  staff.push({Staff_ID:'STF-2',Full_Name:'Class Manager Two',Staff_Category:'TEACHING',Staff_Status:'ACTIVE'});
  assert.throws(()=>context.createSchoolClassManagementAssignment_({...params,staffId:'STF-2'}),e=>e.code==='CLASS_MANAGER_CONFLICT');
  assert.equal(created.length,1,'conflicting assignments must not write a second row');
});


test('only one overlapping suspended class manager is restored after a leave period',()=>{
  new vm.Script(source).runInContext(context);
  const headers=['Management_Assignment_ID','School_ID','Staff_ID','Class_ID','Academic_Year_ID','Term_ID','Start_Date','End_Date','Assignment_Status','Assigned_By','Created_At','Updated_At','End_Reason','Legacy_Assignment_ID','Ended_By','Ended_At','Supersedes_Assignment_ID','Superseded_By','Scheduled_End_Date'];
  const rows=[headers,
    ['M1','SCH-1','STF-1','CLS-1','AY-1','','2026-09-01','2027-07-31','SUSPENDED','','','','','','','','','','2027-07-31'],
    ['M2','SCH-1','STF-1','CLS-1','AY-1','','2026-09-01','2027-07-31','SUSPENDED','','','','','','','','','','2027-07-31']];
  const values=rows.map(row=>row.slice());
  const sheet={getLastRow:()=>values.length,getLastColumn:()=>headers.length,getDataRange:()=>({getValues:()=>values.map(row=>row.slice())}),
    getRange:(row)=>({getDisplayValues:()=>[headers],setValues:(next)=>{values[row-1]=next[0].slice();}})};
  const data={schoolId:'SCH-1',spreadsheet:{getSheetByName:()=>sheet},membership:{userId:'ADMIN-1'}};
  context.readAcademicRows_=(spreadsheet,name)=>name==='Class_Management_Assignments'?
    [{Management_Assignment_ID:'M1',School_ID:'SCH-1',Staff_ID:'STF-1',Class_ID:'CLS-1',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2027-07-31',Assignment_Status:'SUSPENDED'},
     {Management_Assignment_ID:'M2',School_ID:'SCH-1',Staff_ID:'STF-1',Class_ID:'CLS-1',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2027-07-31',Assignment_Status:'SUSPENDED'}]:[];
  const result=context.staffAdjustClassManagementForStatus_(data,'STF-1','ON_LEAVE','ACTIVE','2026-12-25');
  assert.equal(values[1][8],'ACTIVE');
  assert.equal(values[2][8],'SUSPENDED');
  assert.equal(result.restorationConflicts.length,1);
});


function makeTeachingDraftFixture(existingAssignments=[]) {
  const vmContext=vm.createContext({apiError_:(code,message)=>Object.assign(new Error(message),{code})});
  new vm.Script(source).runInContext(vmContext);
  function makeSheet(headers,records=[]){
    const rows=[headers.slice(),...records.map(x=>headers.map(h=>x[h]===undefined?'':x[h]))];
    return {
      rows,
      getLastRow:()=>rows.length,
      getLastColumn:()=>headers.length,
      getDataRange:()=>({getValues:()=>rows.map(row=>row.slice())}),
      getRange:(row)=>({
        getDisplayValues:()=>[rows[row-1].map(value=>String(value??''))],
        setValues:(values)=>values.forEach((value,index)=>{rows[row-1+index]=value.slice();})
      }),
      deleteRow:(row)=>rows.splice(row-1,1)
    };
  }
  const assignmentHeaders=['Assignment_ID','School_ID','Teacher_ID','Class_ID','Subject_ID','Assignment_Type','Academic_Year_ID','Start_Date','End_Date','Assignment_Status','Assigned_By','Created_At','Term_ID','Shared_Group_ID','End_Reason','Ended_By','Ended_At','Scheduled_End_Date'];
  const draftHeaders=['Draft_ID','School_ID','Staff_ID','Draft_Status','Draft_Version','Created_By','Created_At','Updated_By','Updated_At','Confirmed_By','Confirmed_At','Confirmed_Batch_ID','Confirmed_Count'];
  const itemHeaders=['Draft_Item_ID','School_ID','Draft_ID','Class_ID','Subject_ID','Assignment_Type','Academic_Year_ID','Term_ID','Start_Date','End_Date','Shared_Group_ID','Item_Status','Created_By','Created_At','Updated_By','Updated_At','Replaced_By','Replaced_At','Confirmed_Assignment_ID'];
  const sheets={
    Staff:makeSheet(['Staff_ID','School_ID','Teacher_ID','Full_Name','Staff_Category','Staff_Status'],[
      {Staff_ID:'STF-1',School_ID:'SCH-1',Teacher_ID:'STF-1',Full_Name:'Test Teacher',Staff_Category:'TEACHING',Staff_Status:'ACTIVE'}
    ]),
    Teacher_Assignments:makeSheet(assignmentHeaders,existingAssignments),
    Teacher_Assignment_Drafts:makeSheet(draftHeaders),
    Teacher_Assignment_Draft_Items:makeSheet(itemHeaders)
  };
  const spreadsheet={getSheetByName:name=>sheets[name]||null};
  const data={schoolId:'SCH-1',spreadsheet,membership:{userId:'ADMIN-1'}};
  const academicRows={
    Classes:[
      {Class_ID:'CLS-1',Class_Name:'Basic 1',Education_Level:'PRIMARY',Class_Status:'ACTIVE'},
      {Class_ID:'CLS-2',Class_Name:'Basic 2',Education_Level:'PRIMARY',Class_Status:'ACTIVE'}
    ],
    Subjects:[{Subject_ID:'SUB-1',Subject_Name:'Mathematics',Education_Level:'PRIMARY',Applicable_Education_Levels:'PRIMARY',Subject_Status:'ACTIVE'}],
    Academic_Years:[{Academic_Year_ID:'AY-1',Academic_Year_Name:'2026/2027',Academic_Year_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2027-07-31'}],
    Academic_Terms:[{Term_ID:'TERM-1',Academic_Year_ID:'AY-1',Term_Name:'First Term',Term_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2026-12-20'}],
    Class_Subjects:[
      {Class_Subject_ID:'CS-1',Class_ID:'CLS-1',Subject_ID:'SUB-1',Academic_Year_ID:'AY-1',Term_ID:'',Status:'ACTIVE'},
      {Class_Subject_ID:'CS-2',Class_ID:'CLS-2',Subject_ID:'SUB-1',Academic_Year_ID:'AY-1',Term_ID:'',Status:'ACTIVE'}
    ]
  };
  vmContext.getSchoolAcademicContext_=()=>data;
  vmContext.LockService={getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})};
  let id=0;
  vmContext.academicId_=(prefix)=>prefix+'-'+(++id);
  vmContext.readAcademicRows_=(book,name,schoolId)=>{
    if(name==='Teacher_Assignments')return vmContext.staffReadRows_(book,name,schoolId,'Assignment_ID');
    return academicRows[name]||[];
  };
  const fixture={context:vmContext,data,sheets,academicRows,failAudit:false,auditEvents:[]};
  vmContext.writeAcademicAudit_=(ctx,action,category,entity,idValue,description)=>{
    fixture.auditEvents.push({action,idValue,description});
    if(fixture.failAudit)throw new Error('Audit write failed');
  };
  return fixture;
}

const validDraftInputs=[
  {assignmentType:'SUBJECT_TEACHER',classId:'CLS-1',subjectId:'SUB-1',academicYearId:'AY-1',termId:'TERM-1',startDate:'2026-09-01',endDate:'2026-12-20'},
  {assignmentType:'ROTATIONAL_TEACHER',classId:'CLS-2',subjectId:'SUB-1',academicYearId:'AY-1',termId:'TERM-1',startDate:'2026-09-01',endDate:'2026-12-20'}
];

test('direct teaching assignment writes are blocked in favour of persistent draft confirmation',()=>{
  assert.throws(()=>context.createSchoolStaffAssignments_({}),error=>error.code==='TEACHING_DRAFT_REQUIRED');
});

test('teaching draft saves multiple class-subject items without creating active teaching permissions',()=>{
  const fixture=makeTeachingDraftFixture();
  const saved=fixture.context.saveSchoolTeachingAllocationDraft_({staffId:'STF-1',assignments:validDraftInputs,expectedVersion:0});
  assert.equal(saved.draft.Draft_Status,'DRAFT');
  assert.equal(saved.draft.Draft_Version,1);
  assert.equal(saved.items.length,2);
  assert.equal(fixture.sheets.Teacher_Assignments.rows.length,1,'draft save must not create active Teacher_Assignments rows');
  assert.equal(fixture.sheets.Teacher_Assignment_Draft_Items.rows.length,3);
  assert.equal(fixture.auditEvents[0].action,'SAVE_TEACHING_ALLOCATION_DRAFT');
});

test('teaching draft uses optimistic version checks to prevent overwriting a newer draft',()=>{
  const fixture=makeTeachingDraftFixture();
  fixture.context.saveSchoolTeachingAllocationDraft_({staffId:'STF-1',assignments:validDraftInputs,expectedVersion:0});
  assert.throws(()=>fixture.context.saveSchoolTeachingAllocationDraft_({staffId:'STF-1',assignments:validDraftInputs,expectedVersion:0}),error=>error.code==='TEACHING_DRAFT_VERSION_CONFLICT');
});

test('confirming a teacher draft activates every validated allocation in one batch',()=>{
  const fixture=makeTeachingDraftFixture();
  const saved=fixture.context.saveSchoolTeachingAllocationDraft_({staffId:'STF-1',assignments:validDraftInputs,expectedVersion:0});
  assert.equal(fixture.sheets.Teacher_Assignments.rows.length,1);
  const result=fixture.context.confirmSchoolTeachingAllocationDraft_({draftId:saved.draft.Draft_ID,expectedVersion:saved.draft.Draft_Version});
  assert.equal(result.createdCount,2);
  assert.equal(fixture.sheets.Teacher_Assignments.rows.length,3);
  assert.ok(fixture.sheets.Teacher_Assignments.rows.slice(1).every(row=>row[9]==='ACTIVE'));
  assert.equal(fixture.sheets.Teacher_Assignment_Drafts.rows[1][3],'CONFIRMED');
  assert.equal(fixture.sheets.Teacher_Assignment_Drafts.rows[1][12],2);
  assert.ok(fixture.sheets.Teacher_Assignment_Draft_Items.rows.slice(1).every(row=>row[11]==='CONFIRMED'));
  assert.equal(fixture.auditEvents.at(-1).action,'CONFIRM_TEACHING_ALLOCATION_DRAFT');
});

test('a conflict found during confirmation prevents every allocation from being written',()=>{
  const conflict={Assignment_ID:'EXISTING',School_ID:'SCH-1',Teacher_ID:'STF-1',Class_ID:'CLS-2',Subject_ID:'SUB-1',Assignment_Type:'SUBJECT_TEACHER',Academic_Year_ID:'AY-1',Start_Date:'2026-09-01',End_Date:'2026-12-20',Assignment_Status:'ACTIVE',Term_ID:'TERM-1'};
  const fixture=makeTeachingDraftFixture([conflict]);
  const saved=fixture.context.saveSchoolTeachingAllocationDraft_({staffId:'STF-1',assignments:validDraftInputs,expectedVersion:0});
  assert.throws(()=>fixture.context.confirmSchoolTeachingAllocationDraft_({draftId:saved.draft.Draft_ID,expectedVersion:saved.draft.Draft_Version}),error=>error.code==='STAFF_ASSIGNMENT_CONFLICT');
  assert.equal(fixture.sheets.Teacher_Assignments.rows.length,2,'only the pre-existing assignment remains');
  assert.equal(fixture.sheets.Teacher_Assignment_Drafts.rows[1][3],'DRAFT');
  assert.ok(fixture.sheets.Teacher_Assignment_Draft_Items.rows.slice(1).every(row=>row[11]==='ACTIVE'));
});

test('failed confirmation audit rolls back the complete teaching batch and restores the saved draft',()=>{
  const fixture=makeTeachingDraftFixture();
  const saved=fixture.context.saveSchoolTeachingAllocationDraft_({staffId:'STF-1',assignments:validDraftInputs,expectedVersion:0});
  fixture.failAudit=true;
  assert.throws(()=>fixture.context.confirmSchoolTeachingAllocationDraft_({draftId:saved.draft.Draft_ID,expectedVersion:saved.draft.Draft_Version}),/Audit write failed/);
  assert.equal(fixture.sheets.Teacher_Assignments.rows.length,1,'no partial teaching assignments remain');
  assert.equal(fixture.sheets.Teacher_Assignment_Drafts.rows[1][3],'DRAFT','the draft remains available for retry');
  assert.ok(fixture.sheets.Teacher_Assignment_Draft_Items.rows.slice(1).every(row=>row[11]==='ACTIVE'));
});


test('ending a confirmed teaching permission records reason, actor and original scheduled period',()=>{
  const assignment={Assignment_ID:'TAS-1',School_ID:'SCH-1',Teacher_ID:'STF-1',Class_ID:'CLS-1',Subject_ID:'SUB-1',Assignment_Type:'SUBJECT_TEACHER',Academic_Year_ID:'AY-1',Term_ID:'TERM-1',Start_Date:'2026-09-01',End_Date:'2026-12-20',Assignment_Status:'ACTIVE',Assigned_By:'ADMIN-1',Created_At:'2026-09-01T00:00:00Z'};
  const fixture=makeTeachingDraftFixture([assignment]);
  const ended=fixture.context.endSchoolStaffAssignment_({assignmentId:'TAS-1',endDate:'2026-12-10',reason:'Teacher reassigned to another class.'});
  const row=fixture.sheets.Teacher_Assignments.rows[1];
  assert.equal(ended.Assignment_Status,'ENDED');
  assert.equal(row[8],'2026-12-10');
  assert.equal(row[14],'Teacher reassigned to another class.');
  assert.equal(row[15],'ADMIN-1');
  assert.ok(row[16]);
  assert.equal(row[17],'2026-12-20');
  assert.equal(fixture.auditEvents.at(-1).action,'END_STAFF_ASSIGNMENT');
});


test('former staff status ends active teaching permissions and preserves scheduled dates and audit details',()=>{
  const assignment={Assignment_ID:'TAS-FORMER',School_ID:'SCH-1',Teacher_ID:'STF-1',Class_ID:'CLS-1',Subject_ID:'SUB-1',Assignment_Type:'SUBJECT_TEACHER',Academic_Year_ID:'AY-1',Term_ID:'TERM-1',Start_Date:'2026-09-01',End_Date:'2026-12-20',Assignment_Status:'ACTIVE',Assigned_By:'ADMIN-1',Created_At:'2026-09-01T00:00:00Z'};
  const fixture=makeTeachingDraftFixture([assignment]);
  fixture.context.staffAdjustAssignmentsForStatus_(fixture.data,'STF-1','ACTIVE','FORMER','2026-12-15','Employment ended.');
  const row=fixture.sheets.Teacher_Assignments.rows[1];
  assert.equal(row[9],'ENDED');
  assert.equal(row[8],'2026-12-15');
  assert.equal(row[14],'Employment ended.');
  assert.equal(row[15],'ADMIN-1');
  assert.ok(row[16]);
  assert.equal(row[17],'2026-12-20');
});


test('staff creation and profile editing enforce the six approved role values shown in Add Member',()=>{
  assert.match(source,/var role = staffRole_\(input\.role\)/);
  assert.match(source,/record\.Role = staffRole_\(input\.role\)/);
  const panel=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  assert.match(panel,/const STAFF_ROLE_OPTIONS=\['Administrator','Headteacher','Assistant Headteacher','Teacher','Non-teaching Staff','Other'\]/);
  assert.match(panel,/Role \*<select required value=\{form\.role\}/);
  assert.match(panel,/Role \*<select required value=\{draft\.role\}/);
  assert.doesNotMatch(panel,/STAFF_ROLE_OPTIONS\[form\.category/);
  assert.doesNotMatch(panel,/STAFF_ROLE_OPTIONS\[draft\.category/);
  assert.match(panel,/Class management responsibility/);
  assert.match(panel,/classManagerEnabled/);
  assert.match(panel,/Responsibility starts/);
  assert.match(panel,/Responsibility ends/);
  assert.match(source,/CREATE_STAFF_WITH_CLASS_MANAGER/);
  assert.match(source,/staffPrepareClassManagementAssignment_\(context, \{/);
});

test('Staff Register class lists use active classes, academic periods and effective dates',()=>{
  assert.match(source,/String\(schoolClass\.Class_Status\)\.toUpperCase\(\) !== 'ACTIVE'/);
  assert.match(source,/String\(year\.Academic_Year_Status\)\.toUpperCase\(\) !== 'ACTIVE'/);
  assert.match(source,/String\(term\.Term_Status\)\.toUpperCase\(\) !== 'ACTIVE'/);
  assert.match(source,/return \(!end \|\| end >= currentDate\);/);
});


test('future class-management assignments are displayable before their start date but not after their end date',()=>{
  const assignment={Class_ID:'C1',Academic_Year_ID:'AY1',Term_ID:'T1',Start_Date:'2027-01-05',End_Date:'2027-04-09',Assignment_Status:'ACTIVE'};
  const classMap={C1:{Class_Status:'ACTIVE'}};
  const yearMap={AY1:{Academic_Year_Status:'ACTIVE',Start_Date:'2026-09-08',End_Date:'2027-08-07'}};
  const termMap={T1:{Term_Status:'ACTIVE',Academic_Year_ID:'AY1',Start_Date:'2027-01-05',End_Date:'2027-04-09'}};
  assert.equal(context.staffClassManagementAssignmentIsDisplayable_(assignment,classMap,yearMap,termMap,'2026-12-28'),true);
  assert.equal(context.staffClassManagementAssignmentIsDisplayable_(assignment,classMap,yearMap,termMap,'2027-04-10'),false);
  assert.equal(context.staffClassManagementAssignmentIsDisplayable_(assignment,{C1:{Class_Status:'INACTIVE'}},yearMap,termMap,'2026-12-28'),false);
});

test('future class-management responsibilities remain visible as scheduled before their start date',()=>{
  assert.match(source,/function staffClassManagementAssignmentIsDisplayable_/);
  assert.match(source,/return \(!end \|\| end >= currentDate\);/);
  assert.match(source,/Class_Manager_Status/);
  const panel=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  assert.match(panel,/Class_Manager_Status/);
  assert.match(source,/SCHEDULED/);
});

test('staff registration can create an initial class manager in the independent ledger atomically',()=>{
  const fixture=createStaffRegistrationFixture();
  const created=fixture.context.createSchoolStaff_({
    staff:{firstName:'Ama',lastName:'Mensah',category:'TEACHING',role:'Teacher'},
    classManagement:{enabled:true,classId:'CLS-1',academicYearId:'AY-1',termId:'TERM-1',startDate:'2026-09-01',endDate:'2026-12-20'},
    firebaseUid:'ADMIN-1'
  });
  assert.equal(created.Staff_ID,'STAFF-1');
  assert.equal(fixture.staff.length,1);
  assert.equal(fixture.teachers.length,1);
  assert.equal(fixture.managers.length,1);
  assert.equal(fixture.managers[0].Staff_ID,created.Staff_ID);
  assert.equal(fixture.managers[0].Class_ID,'CLS-1');
  assert.equal(fixture.managers[0].Term_ID,'TERM-1');
  assert.equal(fixture.auditEvents[0].action,'CREATE_STAFF_WITH_CLASS_MANAGER');
});

test('initial class manager conflicts are rejected before staff or teacher records are written',()=>{
  const existing={Management_Assignment_ID:'CMA-OLD',School_ID:'SCH-1',Staff_ID:'STAFF-OLD',Class_ID:'CLS-1',Academic_Year_ID:'AY-1',Term_ID:'TERM-1',Start_Date:'2026-09-01',End_Date:'2026-12-20',Assignment_Status:'ACTIVE'};
  const fixture=createStaffRegistrationFixture([existing]);
  assert.throws(()=>fixture.context.createSchoolStaff_({
    staff:{firstName:'Ama',lastName:'Mensah',category:'TEACHING',role:'Teacher'},
    classManagement:{enabled:true,classId:'CLS-1',academicYearId:'AY-1',termId:'TERM-1',startDate:'2026-09-01',endDate:'2026-12-20'}
  }),error=>error.code==='CLASS_MANAGER_CONFLICT');
  assert.equal(fixture.staff.length,0);
  assert.equal(fixture.teachers.length,0);
  assert.equal(fixture.managers.length,1,'existing assignment remains unchanged');
});

test('failed staff registration audit rolls back staff, teacher and initial manager rows',()=>{
  const fixture=createStaffRegistrationFixture();
  fixture.failAudit=true;
  assert.throws(()=>fixture.context.createSchoolStaff_({
    staff:{firstName:'Ama',lastName:'Mensah',category:'TEACHING',role:'Teacher'},
    classManagement:{enabled:true,classId:'CLS-1',academicYearId:'AY-1',termId:'TERM-1',startDate:'2026-09-01',endDate:'2026-12-20'}
  }),/Audit write failed/);
  assert.equal(fixture.staff.length,0);
  assert.equal(fixture.teachers.length,0);
  assert.equal(fixture.managers.length,0);
});

test('Staff Register shows responsibility period and places Staff Archive after class-centred allocation overview',()=>{
  const panel=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  const allocation=fs.readFileSync(path.join(__dirname,'..','frontend/src/components/TeachingAllocationPanel.tsx'),'utf8');
  assert.match(panel,/<th>Responsibility period<\/th>/);
  assert.match(panel,/Class_Manager_Responsibility_Period/);
  assert.match(panel,/staffManagerPeriod/);
  assert.ok(panel.indexOf('<TeachingAllocationPanel')<panel.indexOf('staff-archive-panel'));
  assert.match(allocation,/Class-centred allocation overview/);
  assert.match(allocation,/existingTeachingClassIds/);
  assert.match(allocation,/disabled=\{locked\}/);
  assert.match(allocation,/Already assigned/);
});

function createStaffRegistrationFixture(existingManagers=[]){
  const staff=[],teachers=[],managers=existingManagers.slice(),auditEvents=[];
  const data={schoolId:'SCH-1',spreadsheet:{},membership:{userId:'ADMIN-1'}};
  const fixture={context:null,staff,teachers,managers,auditEvents,failAudit:false};
  const vmContext=vm.createContext({});
  new vm.Script(source).runInContext(vmContext);
  Object.assign(vmContext,{
    apiError_:(code,message)=>Object.assign(new Error(message),{code}),
    getSchoolAcademicContext_:()=>data,
    LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
    staffReadRows_:(book,name)=>name==='Staff'?staff:[],
    readAcademicRows_:(book,name)=>({
      Classes:[{Class_ID:'CLS-1',Class_Name:'Basic 1',Class_Status:'ACTIVE'}],
      Academic_Years:[{Academic_Year_ID:'AY-1',Academic_Year_Name:'2026/2027',Academic_Year_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2027-07-31'}],
      Academic_Terms:[{Term_ID:'TERM-1',Academic_Year_ID:'AY-1',Term_Name:'First Term',Term_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2026-12-20'}],
      Class_Management_Assignments:managers
    }[name]||[]),
    academicId_:(prefix)=>prefix==='STAFF'?'STAFF-1':'CMA-1',
    staffAppendRecord_:(book,name,record)=>{(name==='Staff'?staff:name==='Class_Management_Assignments'?managers:[]).push(record);return 1;},
    staffSyncTeacher_:(book,record)=>{teachers.push(record);return 1;},
    staffDeleteRow_:(book,name,idHeader,id)=>{const list=name==='Staff'?staff:name==='Teachers'?teachers:name==='Class_Management_Assignments'?managers:[];const index=list.findIndex(item=>item[idHeader]===id);if(index>=0)list.splice(index,1);},
    writeAcademicAudit_:(ctx,action)=>{auditEvents.push({action});if(fixture.failAudit)throw new Error('Audit write failed');}
  });
  fixture.context=vmContext;
  return fixture;
}

test('preliminary teaching class selections are validated, deduplicated and stored separately from subject allocations',()=>{
  const schoolClasses=[
    {Class_ID:'CLS-1',Class_Status:'ACTIVE'},
    {Class_ID:'CLS-2',Class_Status:'INACTIVE'}
  ];
  const years=[{Academic_Year_ID:'AY-1',Academic_Year_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2027-07-31'}];
  const terms=[{Term_ID:'TERM-1',Academic_Year_ID:'AY-1',Term_Status:'ACTIVE',Start_Date:'2026-09-01',End_Date:'2026-12-20'}];
  context.readAcademicRows_=(spreadsheet,name)=>({Classes:schoolClasses,Academic_Years:years,Academic_Terms:terms}[name]||[]);
  context.academicId_=(prefix)=>prefix+'-NEW';
  const staff={Staff_ID:'STF-1',Staff_Category:'TEACHING',Staff_Status:'ACTIVE'};
  const result=context.staffPrepareTeachingClassSelections_({schoolId:'SCH-1',spreadsheet:{}},'STF-1',{
    classIds:['CLS-1','CLS-1'],academicYearId:'AY-1',termId:'TERM-1',
    startDate:'2026-09-01',endDate:'2026-12-20'
  },staff,'ADMIN-1');
  assert.equal(result.length,1,'duplicate class IDs are collapsed');
  assert.equal(result[0].Selection_ID,'STC-NEW');
  assert.equal(result[0].Selection_Status,'ACTIVE');
  assert.equal(result[0].Subject_ID,undefined,'a preliminary class selection is not a subject allocation');
  assert.throws(()=>context.staffPrepareTeachingClassSelections_({schoolId:'SCH-1',spreadsheet:{}},'STF-2',{
    classIds:['CLS-1'],academicYearId:'AY-1',startDate:'2026-09-01',endDate:'2027-07-31'
  },{Staff_Category:'NON_TEACHING'},'ADMIN-1'),e=>e.code==='STAFF_NOT_ASSIGNABLE');
  assert.throws(()=>context.staffPrepareTeachingClassSelections_({schoolId:'SCH-1',spreadsheet:{}},'STF-1',{
    classIds:['CLS-2'],academicYearId:'AY-1',startDate:'2026-09-01',endDate:'2027-07-31'
  },staff,'ADMIN-1'),e=>e.code==='CLASS_NOT_FOUND');
});

test('Staff Register and Teaching Allocation expose and lock preliminary classes without a separate Class Management card',()=>{
  const panel=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  const allocation=fs.readFileSync(path.join(__dirname,'..','frontend/src/components/TeachingAllocationPanel.tsx'),'utf8');
  const schema=fs.readFileSync(path.join(__dirname,'..','backend/apps-script/config/SchoolWorkbookSchema.gs'),'utf8');
  assert.match(source,/function staffPrepareTeachingClassSelections_/);
  assert.match(source,/Staff_Teaching_Class_Selections/);
  assert.match(source,/teachingClassSelections/);
  assert.match(panel,/Select teaching classes/);
  assert.match(panel,/teachingClassIds/);
  assert.doesNotMatch(panel,/import ClassManagementPanel/);
  assert.doesNotMatch(panel,/<ClassManagementPanel/);
  assert.match(allocation,/preliminaryClassIds/);
  assert.match(allocation,/disabled=\{locked\}/);
  assert.match(schema,/"Staff_Teaching_Class_Selections": \[/);
  assert.match(schema,/SCHEMA_VERSION_ = '1\.7\.0'/);
});


test('Staff Manage exposes editable class-management and preliminary teaching responsibilities with compact circular class selectors',()=>{
  const panel=fs.readFileSync(path.join(__dirname,'..','frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
  const styles=fs.readFileSync(path.join(__dirname,'..','frontend/src/styles/school-workspace.css'),'utf8');
  const service=fs.readFileSync(path.join(__dirname,'..','backend/apps-script/services/StaffManagementService.gs'),'utf8');
  const routes=fs.readFileSync(path.join(__dirname,'..','api/school-admin/[action].js'),'utf8');
  assert.match(panel,/Class management responsibility/);
  assert.match(panel,/Selected teaching classes/);
  assert.match(panel,/saveResponsibilities/);
  assert.match(panel,/class-management-update/);
  assert.match(panel,/staff-teaching-classes/);
  assert.match(styles,/staff-teaching-class-options .*border-radius:50%/);
  assert.match(styles,/staff-teaching-class-options .*font-size:10px/);
  assert.match(service,/function updateSchoolClassManagementAssignment_/);
  assert.match(service,/function updateSchoolStaffTeachingSelections_/);
  assert.match(service,/requestedIds\.indexOf\(rowId\) >= 0/);
  assert.match(routes,/'staff-teaching-classes'/);
  assert.match(routes,/'class-management-update'/);
});
