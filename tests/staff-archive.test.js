'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Staff Archive contains separate lifecycle containers and does not duplicate active staff', () => {
  const panel = read('frontend/src/pages/StaffManagementPanel.tsx');
  assert.match(panel, /Staff Archive/);
  for (const status of ['SUSPENDED', 'ON_LEAVE', 'FORMER', 'INACTIVE']) assert.ok(panel.includes("status:'" + status + "'"));
  assert.match(panel, /Staff_Status!=='ACTIVE'/);
  assert.match(panel, /members=staff\.filter\(\(item\)=>item\.Staff_Status===group\.status\)/);
  assert.match(panel, /onClick=\{\(\)=>openProfile\(member\)\}/);
});

test('Staff Archive shows the last effective date, reason and responsible administrator', () => {
  const panel = read('frontend/src/pages/StaffManagementPanel.tsx');
  assert.match(panel, /latest\?\.Effective_Date/);
  assert.match(panel, /latest\?\.Reason/);
  assert.match(panel, /latest\?\.Changed_By_Display/);
  assert.match(panel, /Changed_By\?:string/);
});

test('Staff status history resolves administrator identifiers through the same school user directory', () => {
  const service = read('backend/apps-script/services/StaffManagementService.gs');
  assert.match(service, /staffReadRows_\(context\.spreadsheet, 'School_Users', context\.schoolId, 'User_ID'\)/);
  assert.match(service, /user\.Firebase_UID/);
  assert.match(service, /Changed_By_Display/);
  assert.match(service, /Changed_By_Email/);
});

test('Staff archive retains status history and does not add destructive deletion actions', () => {
  const service = read('backend/apps-script/services/StaffManagementService.gs');
  const panel = read('frontend/src/pages/StaffManagementPanel.tsx');
  assert.match(service, /Staff_Status_History/);
  assert.match(panel, /Staff records are retained/);
  assert.doesNotMatch(service, /function deleteSchoolStaff_\(/);
});


test('Former staff cannot be directly reactivated without a rehire workflow', () => {
  const service = read('backend/apps-script/services/StaffManagementService.gs');
  const panel = read('frontend/src/pages/StaffManagementPanel.tsx');
  assert.match(service, /previous === 'FORMER' && nextStatus === 'ACTIVE'/);
  assert.match(service, /STAFF_REHIRE_REQUIRED/);
  assert.match(panel, /disabled=\{selected\.Staff_Status==='FORMER'\}/);
  assert.match(panel, /formal rehire workflow is required to preserve previous employment history/);
});
