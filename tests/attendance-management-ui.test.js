'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Attendance has a dedicated routed workspace rather than the generic module placeholder', () => {
  const workspace = read('frontend/src/pages/SchoolModuleWorkspace.tsx');
  assert.match(workspace, /import AttendanceManagementPanel from '\.\/AttendanceManagementPanel'/);
  assert.match(workspace, /moduleKey === 'attendance'\s*\?\s*\(\s*<AttendanceManagementPanel \/>/);
});

test('Attendance workspace separates learner, staff, calendar and reporting workflows', () => {
  const panel = read('frontend/src/pages/AttendanceManagementPanel.tsx');
  for (const section of ['Learner oversight', 'Class Manager control', 'Staff attendance', 'School-day calendar', 'Attendance reports', 'Attendance settings']) {
    assert.ok(panel.includes(section), section + ' workflow must be present');
  }
  assert.match(panel, /PRESENT/);
  assert.match(panel, /ABSENT/);
  assert.match(panel, /LATE/);
  assert.match(panel, /EXCUSED/);
  assert.match(panel, /attendance-review/);
  assert.match(panel, /Approve attendance/);
  assert.match(panel, /Return for correction/);
  assert.match(panel, /Unrecorded learners/);
  assert.match(panel, /Overall correction reason/);
  assert.ok(panel.includes('Flag specific learners (optional)'));
  assert.match(panel, /Pending school review/);
  assert.match(panel, /Learner attendance review/);
  const manager = read('frontend/src/components/ClassManagerControlPanel.tsx');
  assert.match(manager, /Assign Class Manager/);
  assert.match(manager, /Replace Class Manager/);
  assert.match(manager, /End Class Manager responsibility/);
  assert.match(panel, /Attendance settings/);
});

test('Class Manager delegation is functional in the administrator attendance workspace', () => {
  const panel = read('frontend/src/pages/AttendanceManagementPanel.tsx');
  const manager = read('frontend/src/components/ClassManagerControlPanel.tsx');
  const staffService = read('backend/apps-script/services/StaffManagementService.gs');
  const api = read('api/school-admin/[action].js');
  const dispatcher = read('backend/apps-script/Code.gs');
  const schema = read('backend/apps-script/config/SchoolWorkbookSchema.gs');

  assert.match(panel, /import ClassManagerControlPanel/);
  assert.match(panel, /activeView===\s*'managers'\s*&&\s*<ClassManagerControlPanel\s*\/>/);
  assert.ok(manager.includes("schoolApi('/api/school-admin/staff')"));
  assert.match(manager, /class-management-assign/);
  assert.match(manager, /class-management-replace/);
  assert.match(manager, /class-management-end/);
  assert.match(manager, /Connected to Staff Management/);
  assert.match(manager, /Confirm replacement/);
  assert.match(manager, /Reason for ending/);
  assert.match(manager, /class-management-' \+ mode/);
  assert.match(manager, /Confirm suspension/);
  assert.match(manager, /Confirm resumption/);
  assert.match(api, /'class-management-suspend'/);
  assert.match(api, /'class-management-resume'/);
  assert.match(staffService, /function transitionSchoolClassManagementAssignment_/);
  assert.match(staffService, /CLASS_MANAGER_RESUME_CONFLICT/);
  assert.match(staffService, /SUSPEND_CLASS_MANAGER/);
  assert.match(staffService, /RESUME_CLASS_MANAGER/);
  assert.match(dispatcher, /case 'transitionSchoolClassManagementAssignment'/);
  assert.match(schema, /Suspension_Reason/);
  assert.match(schema, /Resumed_At/);
  assert.match(api, /'class-management-assign'/);
  assert.match(api, /'class-management-replace'/);
  assert.match(api, /'class-management-end'/);
  assert.match(staffService, /function createSchoolClassManagementAssignment_/);
  assert.match(staffService, /function replaceSchoolClassManagementAssignment_/);
  assert.match(staffService, /function endSchoolClassManagementAssignment_/);
  assert.match(staffService, /staffClassManagementConflicts_/);
  assert.match(dispatcher, /case 'createSchoolClassManagementAssignment'/);
  assert.match(dispatcher, /case 'replaceSchoolClassManagementAssignment'/);
  assert.match(dispatcher, /case 'endSchoolClassManagementAssignment'/);
  assert.doesNotMatch(panel + manager, /Mark all present|Submit register/);
});

test('Learner attendance is explicitly designed for permanent-ID terminal report integration', () => {
  const panel = read('frontend/src/pages/AttendanceManagementPanel.tsx');
  assert.match(panel, /permanent Learner ID/);
  assert.match(panel, /permanent Learner ID/);
  assert.match(panel, /Number Attended \/ Total School Attendance Days/);
  assert.match(panel, /Unrecorded learners/i);
});

test('Attendance UI reflects the approved attendance-summary domain and school-day calendar rules', () => {
  const summary = read('server/domain/attendance-summary.js');
  assert.match(summary, /numberAttended/);
  assert.match(summary, /totalSchoolAttendanceDays/);
  assert.match(summary, /unrecordedAttendanceDays/);
  assert.match(summary, /attendancePercentage/);
  const schema = read('backend/apps-script/config/SchoolWorkbookSchema.gs');
  assert.match(schema, /School_Attendance_Days/);
});


test('Staff workspace consumes the exact attendance-context API contract without blank-screen field errors', () => {
  const workspace = read('frontend/src/pages/SchoolStaffWorkspaceHome.tsx');
  const api = read('api/school-staff/[action].js');
  const service = read('backend/apps-script/services/StaffAttendanceAccessService.gs');

  assert.match(api, /return res\.status\(200\)\.json\(\{ok:true,data\}\)/);
  assert.match(service, /effectiveClassAssignments:\s*effective/);
  assert.match(service, /upcomingClassAssignments:\s*upcoming/);
  assert.match(workspace, /effectiveClassAssignments/);
  assert.match(workspace, /upcomingClassAssignments/);
  assert.match(workspace, /parseAttendanceContext\(contextPayload\.data, sessionUser\)/);
  assert.match(workspace, /data\.staffId !== user\.staffId/);
  assert.match(workspace, /data\.schoolId !== user\.schoolId/);
  assert.match(workspace, /Staff workspace could not be displayed/);
  assert.doesNotMatch(workspace, /scope\.activeAssignments|scope\.scheduledAssignments|scope\.assignments/);
});
