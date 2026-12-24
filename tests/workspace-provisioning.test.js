'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

test('provisioning job creation is restricted to Super Admin and approved applications',()=>{
  const service=read('backend/apps-script/services/WorkspaceProvisioningJobs.gs');
  assert.match(service,/assertCentralActor_\(params,\s*\['NIW_SUPER_ADMIN'\]\)/);
  assert.match(service,/application\.status[^\n]*APPROVED/);
  assert.match(service,/reserveSchoolIdentity/);
  assert.match(service,/ensureProvisioningWorkerTrigger_/);
});

test('provisioning work is durable and divided into independently checkpointed stages',()=>{
  const service=read('backend/apps-script/services/WorkspaceProvisioningJobs.gs');
  assert.match(service,/Workspace_Provisioning_Jobs/);
  assert.match(service,/NIW_PROVISIONING_STAGES_/);
  assert.match(service,/Completed_Stages/);
  assert.match(service,/Lease_Token/);
  assert.match(service,/Lease_Until/);
  assert.match(service,/INITIALISE_TEMPLATE_SCHEMA_6/);
  assert.match(service,/INITIALISE_SCHOOL_SCHEMA_6/);
  assert.match(service,/ensureSchoolWorkbookSchemaChunk_/);
  assert.match(service,/findSystemTemplateFile_/);
  assert.match(service,/function withSystemTemplateLock_/);
  assert.match(service,/LockService\.getUserLock/);
  assert.match(service,/catch \(createError\)/);
});

test('worker supports lease recovery, bounded retries and retry scheduling',()=>{
  const service=read('backend/apps-script/services/WorkspaceProvisioningJobs.gs');
  assert.match(service,/expired=state==='IN_PROGRESS'/);
  assert.match(service,/Stage_Attempt_Count/);
  assert.match(service,/RETRY_PENDING/);
  assert.match(service,/Math\.pow\(2, attempts\)/);
  assert.match(service,/hasPendingProvisioningJobs_/);
});

test('schema chunk helper seeds defaults only after the final chunk',()=>{
  const schema=read('backend/apps-script/config/SchoolWorkbookSchema.gs');
  assert.match(schema,/function ensureSchoolWorkbookSchemaChunk_/);
  assert.match(schema,/if\(end===names\.length\)/);
  assert.match(schema,/seedSchoolAccessDefaults_/);
});

test('Apps Script API exposes asynchronous job actions, not synchronous provisioning',()=>{
  const api=read('backend/apps-script/Code.gs');
  assert.match(api,/startSchoolWorkspaceProvisioningJob/);
  assert.match(api,/getSchoolWorkspaceProvisioningJobStatus/);
  assert.doesNotMatch(api,/data = provisionApprovedSchoolWorkspace_\(params\)/);
});

test('Vercel provisioning endpoint returns accepted and does not wait for workspace completion',()=>{
  const api=read('api/central/workspaces/provision.js');
  assert.match(api,/assertCsrf\(req\)/);
  assert.match(api,/requireCentralRole\(req, \['NIW_SUPER_ADMIN'\]\)/);
  assert.match(api,/startSchoolWorkspaceProvisioningJob/);
  assert.match(api,/status\(202\)/);
  assert.doesNotMatch(api,/provisionApprovedSchoolWorkspace/);
});

test('status endpoint accepts application or job reference and remains role protected',()=>{
  const api=read('api/central/workspaces/status.js');
  assert.match(api,/requireCentralRole\(req, \['NIW_SUPER_ADMIN'\]\)/);
  assert.match(api,/jobId/);
  assert.match(api,/getSchoolWorkspaceProvisioningJobStatus/);
});

test('trigger permission is explicitly declared in Apps Script manifest',()=>{
  const manifest=JSON.parse(read('backend/apps-script/appsscript.json'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.scriptapp'));
});
