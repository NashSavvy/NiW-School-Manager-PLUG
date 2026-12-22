'use strict';
const test=require('node:test'); const assert=require('node:assert/strict');
const fs=require('node:fs'); const path=require('node:path'); const root=path.join(__dirname,'..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');
test('provisioning requires Super Admin and an approved application',()=>{
  const service=read('backend/apps-script/services/SchoolWorkspaceProvisioningService.gs');
  assert.match(service,/assertCentralActor_\(params, \['NIW_SUPER_ADMIN'\]\)/);
  assert.match(service,/application\.status.*APPROVED/); assert.match(service,/reserveSchoolIdentity/);
});
test('provisioning is idempotent and Drive identifiers remain server-side',()=>{
  const service=read('backend/apps-script/services/SchoolWorkspaceProvisioningService.gs');
  assert.match(service,/ensureOwnedFolder_/); assert.match(service,/makeCopy\(workbookName, schoolFolder\)/);
  assert.match(service,/alreadyProvisioned/); assert.match(service,/getWorkspaceProvisioningStatus_/);
  assert.doesNotMatch(service,/return \{[^}]*Drive_Folder_ID[^}]*Workbook_ID/);
});
test('school identity reservation is lock-protected and sequence-backed',()=>{
  const repo=read('backend/apps-script/repositories/WorkspaceProvisioningRepository.gs');
  assert.match(repo,/LockService\.getScriptLock/); assert.match(repo,/nextCentralSequence_/); assert.match(repo,/claimProvisioning/); assert.match(repo,/Provisioning_Lock_Until/);
});
test('Vercel workspace provisioning API checks CSRF and Super Admin role',()=>{
  const api=read('api/central/workspaces/provision.js');
  assert.match(api,/assertCsrf\(req\)/); assert.match(api,/requireCentralRole\(req, \['NIW_SUPER_ADMIN'\]\)/);
  assert.match(api,/callCentralAppsScript\('provisionApprovedSchoolWorkspace'/);
  assert.doesNotMatch(api,/workbookId|driveFolderId/i);
});
