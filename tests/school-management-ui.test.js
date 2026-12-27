'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('School Management is placed above Learners in the school workspace navigation', () => {
  const navigation = read('frontend/src/components/SchoolWorkspaceNavigation.tsx');
  const school = navigation.indexOf("key: '/school/school-management'");
  const learners = navigation.indexOf("key: '/school/learners'");
  assert.ok(school >= 0, 'School Management navigation entry must exist');
  assert.ok(learners > school, 'School Management must appear before Learners');
});

test('School Management has its own routed workspace and reuses the approved profile service', () => {
  const workspace = read('frontend/src/pages/SchoolModuleWorkspace.tsx');
  assert.match(workspace, /'school-management'/);
  assert.match(workspace, /view="school-management"/);
  assert.match(workspace, /<SchoolProfilePanel\s*\/>/);
  assert.match(workspace, /moduleKey === 'school-management'/);
  assert.match(workspace, /<StaffManagementPanel\s*\/>/, 'Staff Management remains a separate module');
});

test('Academic Years and School Classes are owned by School Management only', () => {
  const workspace = read('frontend/src/pages/SchoolModuleWorkspace.tsx');
  const yearsStart = workspace.indexOf('<h3>Academic Years</h3>');
  const termsStart = workspace.indexOf('<h3>Academic Terms</h3>');
  const classesStart = workspace.indexOf('<h2>School Classes</h2>');
  const offeringsStart = workspace.indexOf('<h2>Class Subject Offerings</h2>');
  assert.ok(yearsStart >= 0 && termsStart > yearsStart);
  assert.ok(classesStart > termsStart && offeringsStart > classesStart);
  assert.match(workspace.slice(yearsStart - 150, termsStart), /hidden=\{view !== 'school-management'\}/);
  assert.match(workspace.slice(classesStart - 150, offeringsStart), /hidden=\{view !== 'school-management'\}/);
});

test('Current Academic Period, Terms, Class Subject Offerings and Overview remain in Academics', () => {
  const workspace = read('frontend/src/pages/SchoolModuleWorkspace.tsx');
  for (const heading of ['Academic Terms', 'Current Academic Period', 'Class Subject Offerings', 'General Class and Subjects Overview']) {
    const index = workspace.indexOf(heading);
    assert.ok(index >= 0, heading + ' must remain available');
    assert.match(workspace.slice(Math.max(0, index - 180), index + 100), /hidden=\{view !== 'academics'\}/, heading + ' must be visible in Academics only');
  }
  assert.match(workspace, /Academic years and school classes are maintained in School Management/);
});

test('school profile UI uses authenticated server routes and does not select a workbook', () => {
  const profile = read('frontend/src/components/SchoolProfilePanel.tsx');
  assert.match(profile, /\/api\/school-admin\/school-profile/);
  assert.match(profile, /\/api\/school-admin\/school-logo/);
  assert.match(profile, /X-Niw-Csrf-Token/);
  assert.match(profile, /credentials: 'same-origin'/);
  assert.match(profile, /file.size > 2 \* 1024 \* 1024/);
  assert.match(profile, /image\/png.*image\/jpeg.*image\/webp/);
  assert.doesNotMatch(profile, /Workbook_ID|SpreadsheetApp|DriveApp/);
});

test('school profile API routes require a verified school session and CSRF on writes', () => {
  const api = read('api/school-admin/[action].js');
  const route = api.slice(api.indexOf('const schoolRoutes'), api.indexOf('const staffRoutes'));
  assert.match(route, /GET:.*getSchoolManagementWorkspace/);
  assert.match(route, /PATCH:.*updateSchoolProfile/);
  assert.match(route, /GET:.*getSchoolCrest/);
  assert.match(route, /POST:.*uploadSchoolCrest/);
  assert.match(route, /assertSchoolCsrf\(req\)/);
  assert.match(route, /verifySchoolSession\(req\)/);
  assert.match(route, /schoolId: user\.schoolId/);
});

test('school crest backend validates tenant-owned folder, image signature and audit rollback', () => {
  const service = read('backend/apps-script/services/SchoolManagementService.gs');
  assert.match(service, /getSchoolAcademicContext_\(params\)/);
  assert.match(service, /PURPOSE=SCHOOL_CRESTS/);
  assert.match(service, /schoolManagementFileBelongsToFolder_/);
  assert.match(service, /schoolManagementImageMatchesMime_/);
  assert.match(service, /setTrashed\(true\)/);
  assert.match(service, /writeAcademicAudit_/);
  assert.match(service, /schoolManagementBackfillRegistrationFields_/);
});
