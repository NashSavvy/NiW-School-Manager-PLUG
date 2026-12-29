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
  assert.match(panel, /Present/);
  assert.match(panel, /Absent/);
  assert.match(panel, /Late/);
  assert.match(panel, /Excused/);
  assert.match(panel, /Administrator workspace — data connection pending/);
  assert.match(panel, /Teachers assigned as Class Managers complete the daily learner registers from their staff login/);
  assert.match(panel, /Assign Class Manager/);
  assert.match(panel, /reassign, suspend, end or withdraw/i);
  assert.match(panel, /Attendance mode/);
  assert.match(panel, /Attendance threshold/);
  assert.match(panel, /Allow Late status/);
});

test('Attendance preview cannot create or modify school records before services are connected', () => {
  const panel = read('frontend/src/pages/AttendanceManagementPanel.tsx');
  assert.match(panel, /Interface ready — data connection pending/);
  assert.match(panel, /disabled title="Assignment controls will be enabled/);
  assert.doesNotMatch(panel, /Mark all present|Submit register/);
  assert.doesNotMatch(panel, /fetch\(|localStorage|SpreadsheetApp|google\.script/);
});

test('Learner attendance is explicitly designed for permanent-ID terminal report integration', () => {
  const panel = read('frontend/src/pages/AttendanceManagementPanel.tsx');
  assert.match(panel, /permanent Learner ID/);
  assert.match(panel, /learner’s permanent Learner ID/);
  assert.match(panel, /Number Attended \/ Total School Attendance Days/);
  assert.match(panel, /Missing attendance is reported as unrecorded, not absent/);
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
