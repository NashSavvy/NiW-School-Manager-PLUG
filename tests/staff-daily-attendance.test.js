'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const root=path.join(__dirname,'..');
const read=(name)=>fs.readFileSync(path.join(root,name),'utf8');
const service=read('backend/apps-script/services/StaffDailyAttendanceService.gs');
const access=read('backend/apps-script/services/StaffAttendanceAccessService.gs');
const schema=read('backend/apps-script/config/SchoolWorkbookSchema.gs');
const code=read('backend/apps-script/Code.gs');
const api=read('api/school-staff/[action].js');
const page=read('frontend/src/pages/StaffAttendanceWorkspace.tsx');

test('daily register requires a currently effective server-resolved class manager assignment',()=>{
  assert.match(service,/getSchoolStaffAttendanceContext_\(\{/);
  assert.match(service,/effectiveClassAssignments\.filter/);
  assert.match(service,/ATTENDANCE_ASSIGNMENT_NOT_EFFECTIVE/);
  assert.match(service,/String\(item\.Learner_Status \|\| ''\)\.toUpperCase\(\) !== 'ACTIVE'/);
  assert.match(access,/getSchoolStaffMembership_\(\{ firebaseUid: uid, schoolId: schoolId \}\)/);
});

test('attendance submission validates statuses, learner scope and duplicate class-date-session submissions',()=>{
  assert.match(service,/\['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'\]/);
  assert.match(service,/ATTENDANCE_LEARNER_OUT_OF_SCOPE/);
  assert.match(service,/ATTENDANCE_ALREADY_SUBMITTED/);
  assert.match(service,/LockService\.getScriptLock\(\)/);
  assert.match(service,/Submission_Status: 'PENDING'/);
  assert.match(service,/Attendance_Submission_Items/);
  const itemWrite=service.indexOf('items.getRange(items.getLastRow() + 1');
  const submissionCommit=service.indexOf('sh.appendRow(shHeaders.map');
  assert.ok(itemWrite>=0 && submissionCommit>itemWrite,'submission header is the final commit marker after detail rows');
  assert.match(service,/staffAttendanceDateText_\(row\[ix\('Attendance_Date'\)\]\)/);
});

test('unmarked learners are counted as unrecorded and never automatically marked absent',()=>{
  assert.match(service,/Unrecorded_Count: register\.learners\.length - markedEntries\.length/);
  assert.doesNotMatch(service,/Attendance_Status:\s*'ABSENT'/);
  assert.match(page,/Unmarked learners will remain unrecorded/);
  assert.match(page,/value="">Not recorded/);
});

test('returned registers restore prior marks and require a full-class resubmission with correction flags',()=>{
  assert.match(service,/existingSubmission\.entries = itemValues/);
  assert.match(service,/correctionLearnerIds/);
  assert.match(service,/Correction_Flag/);
  assert.match(service,/Parent_Submission_ID/);
  assert.match(service,/entries\.length !== register\.learners\.length/);
  assert.match(service,/Attendance_Status: String\(entry\.status \|\| ''\)\.toUpperCase\(\)/);
  assert.match(service,/markedEntries=entries\.filter/);
  assert.match(page,/setMarks\(Object\.fromEntries\(previousEntries/);
  assert.match(page,/register\.learners\.map\(item=>\(\{/);
  assert.match(page,/disabled=\{locked\}/);
});
test('pending submissions are kept outside the official attendance ledger',()=>{
  assert.match(schema,/"Attendance_Submissions"/);
  assert.match(schema,/"Attendance_Submission_Items"/);
  assert.match(schema,/NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_ = '1\.8\.0'/);
  assert.doesNotMatch(service.split('function getSchoolAttendanceReviewWorkspace_')[0],/getSheetByName\('Attendance_Records'\)/);
});

test('staff API protects attendance submission with the staff CSRF check and revalidates session',()=>{
  assert.match(api,/action==='attendance-register'/);
  assert.match(api,/action==='attendance-submit'/);
  assert.match(api,/assertStaffCsrf\(req\)/);
  assert.match(api,/verifyStaffSession\(req\)/);
  assert.match(code,/case 'getSchoolStaffAttendanceRegister'/);
  assert.match(code,/case 'submitSchoolStaffAttendance'/);
});

test('register UI exposes only explicit attendance statuses and requires a deliberate submit',()=>{
  assert.match(page,/PRESENT/);
  assert.match(page,/LATE/);
  assert.match(page,/ABSENT/);
  assert.match(page,/EXCUSED/);
  assert.match(page,/disabled=\{!register\.attendanceReady\|\|!markedCount/);
  assert.match(page,/Pending school review/);
});


test('ISO date strings are parsed correctly and missing or ambiguous terms do not hide the learner roster',()=>{
  assert.match(service,/return \/\^\\d\{4\}-\\d\{2\}-\\d\{2\}\$\//);
  assert.match(service,/attendanceReady: Boolean\(termId\)/);
  assert.match(service,/attendanceBlockReason: attendanceBlockReason/);
  assert.doesNotMatch(service,/if \(!termId\)\s*\{\s*throw apiError_\('ATTENDANCE_TERM_NOT_FOUND'/);
});

test('daily register navigation and attendance submit controls expose accessible progress states',()=>{
  const home=read('frontend/src/pages/SchoolStaffWorkspaceHome.tsx');
  const css=read('frontend/src/styles/central.css');
  assert.match(home,/attendanceOpening/);
  assert.match(home,/aria-busy=\{attendanceOpening\}/);
  assert.match(home,/staff-workspace-button-spinner/);
  assert.match(page,/attendanceReady/);
  assert.match(page,/aria-busy=\{submitBusy\}/);
  assert.match(css,/@keyframes niw-staff-spin/);
});

test('administrator attendance review is school-scoped, locked, duplicate-safe and writes only approved records',()=>{
  const adminApi=read('api/school-admin/[action].js');
  assert.match(service,/function getSchoolAttendanceReviewWorkspace_/);
  assert.match(service,/function reviewSchoolStaffAttendanceSubmission_/);
  assert.match(service,/getSchoolAcademicContext_\(params\)/);
  assert.match(service,/LockService\.getScriptLock\(\)/);
  assert.match(service,/Submission_Status.*toUpperCase\(\)!=='PENDING'/);
  assert.match(service,/ATTENDANCE_OFFICIAL_RECORD_CONFLICT/);
  assert.match(service,/Attendance_ID:/);
  assert.match(service,/APPROVE_ATTENDANCE/);
  assert.match(service,/RETURN_ATTENDANCE/);
  assert.match(service,/ATTENDANCE_REVIEW_REASON_REQUIRED/);
  assert.match(service,/correctionItems=Array\.isArray\(params\.correctionItems\)/);
  assert.match(service,/ATTENDANCE_CORRECTION_LEARNER_INVALID/);
  assert.match(adminApi,/'attendance-review'/);
  assert.match(adminApi,/'attendance-review-decision'/);
  assert.match(adminApi,/assertSchoolCsrf\(req\)/);
  assert.match(code,/case 'getSchoolAttendanceReviewWorkspace'/);
  assert.match(code,/case 'reviewSchoolStaffAttendanceSubmission'/);
  assert.match(page,/Correction requested by school management/);
  assert.match(service,/register\.existingSubmission/);
});

test('consolidated Apps Script bundle exactly matches all source files without duplicate globals',()=>{
  const crypto=require('node:crypto');
  const bundle=read('backend/apps-script/bundles/NIW_APPS_SCRIPT_DEDICATED_BUNDLE.gs');
  const markers=[...bundle.matchAll(/SOURCE FILE: ([^\n]+)\n \* SOURCE BLOB: ([a-f0-9]+)/g)];
  assert.equal(markers.length,18,'the bundle must include the complete 18-file Apps Script source set');
  for(const marker of markers){
    const source=read(marker[1]);
    const blob=Buffer.from('blob '+Buffer.byteLength(source)+'\0'+source);
    const sha=crypto.createHash('sha1').update(blob).digest('hex');
    assert.equal(sha,marker[2],marker[1]+' must match the consolidated bundle');
  }
  const functions=[...bundle.matchAll(/^function\s+([A-Za-z_$][\w$]*)\s*\(/gm)].map(x=>x[1]);
  assert.equal(new Set(functions).size,functions.length,'the bundle must not declare duplicate global functions');
  assert.match(bundle,/function getSchoolAttendanceReviewWorkspace_/);
  assert.match(bundle,/function reviewSchoolStaffAttendanceSubmission_/);
});
