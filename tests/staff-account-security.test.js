'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.join(__dirname,'..');
const service=fs.readFileSync(path.join(root,'backend/apps-script/services/SchoolStaffInvitationService.gs'),'utf8');
const api=fs.readFileSync(path.join(root,'api/school-staff/[action].js'),'utf8');
const panel=fs.readFileSync(path.join(root,'frontend/src/pages/StaffManagementPanel.tsx'),'utf8');
const app=fs.readFileSync(path.join(root,'frontend/src/App.tsx'),'utf8');
const context=vm.createContext({apiError_:(code,message)=>Object.assign(new Error(message),{code})});
new vm.Script(service).runInContext(context);

function fakeSheet(headers,rows) {
  return {
    getLastRow:()=>rows.length+1,
    getRange:(startRow,startCol,numRows,numCols)=>({
      getValues:()=>rows.slice(startRow-2,startRow-2+numRows).map(row=>row.slice(startCol-1,startCol-1+numCols))
    })
  };
}

test('staff role lookup is exact to user, school and role and does not use administrator role lookup',()=>{
  const headers=['Assignment_ID','School_ID','User_ID','Role_ID','Assignment_Status'];
  const rows=[
    ['A1','SCH-000001','USR-1','ROLE-CLASS-TEACHER','ENDED'],
    ['A2','SCH-000001','USR-1','ROLE-SUBJECT-TEACHER','ACTIVE'],
    ['A3','SCH-000002','USR-1','ROLE-CLASS-TEACHER','ACTIVE'],
    ['A4','SCH-000001','USR-2','ROLE-CLASS-TEACHER','ACTIVE']
  ];
  const sheet=fakeSheet(headers,rows);
  const found=context.findStaffRoleAssignment_(sheet,headers,'USR-1','SCH-000001','ROLE-CLASS-TEACHER');
  assert.equal(found.Assignment_ID,'A1');
  assert.equal(found.Assignment_Status,'ENDED');
  assert.equal(context.findStaffRoleAssignment_(sheet,headers,'USR-1','SCH-000001','ROLE-SCHOOL-ADMIN'),null);
});

test('staff invitation lifecycle uses a distinct registry and hashed tokens',()=>{
  assert.match(service,/School_Staff_Invitations/);
  assert.match(service,/computeDigest\(Utilities\.DigestAlgorithm\.SHA_256,rawToken/);
  assert.match(service,/Expires_At/);
  assert.match(service,/String\(record\.Status\)!=='SENT'/);
  assert.match(service,/String\(invite\.Status\)!=='SENT'/);
  assert.match(service,/String\(user\.Linked_Person_ID\)!==String\(invite\.Staff_ID\)/);
  assert.match(service,/Staff_Status/);
});

test('staff activation never reuses the school administrator invitation role or identity claim',()=>{
  assert.doesNotMatch(service,/ROLE-SCHOOL-ADMIN/);
  assert.match(api,/setCustomUserClaims\(created\.uid,\{niwStaff:true,niwSchoolId:/);
  assert.match(api,/decoded\.niwSchoolAdmin===true\|\|decoded\.niwStaff!==true/);
  assert.match(api,/niw_staff_session/);
  assert.match(api,/niw_staff_csrf/);
  assert.match(api,/assertSchoolAdminCsrf\(req\)/);
});

test('staff session membership is checked against active linked staff record and school role',()=>{
  assert.match(service,/function getSchoolStaffMembership_\(params\)/);
  assert.match(service,/String\(user\.Linked_Person_Type\)!=='STAFF'/);
  assert.match(service,/String\(user\.Account_Status\)!=='ACTIVE'/);
  assert.match(service,/String\(user\.Invitation_Status\)!=='ACCEPTED'/);
  assert.match(service,/Staff_Status/);
  assert.match(service,/staff\.Staff_Category/);
  assert.match(service,/function assertStaffAccessHeaders_/);
  assert.match(service,/function getStaffAccountRecord_/);
  assert.match(service,/staffCategory!=='TEACHING' && !activeRoles\.length/);
  assert.match(service,/Teaching staff authenticate as staff identities/);
  assert.match(service,/Class_Management_Assignments and Teacher_Assignments/);
  assert.match(service,/activeRoleDefinitions\[String\(row\[rh\.indexOf\('Role_ID'\)\]\)\]===true/);
  assert.match(service,/Scope_Type/);
});

test('staff account activation is exposed separately from administrator sign-in',()=>{
  assert.match(panel,/api\/school-staff\/invite/);
  assert.match(panel,/Send staff activation invitation/);
  assert.match(panel,/selected\.Staff_Category==='TEACHING'/);
  assert.match(panel,/Teaching staff receive one account invitation/);
  assert.match(panel,/Class Teacher, Subject Teacher and Rotational Teacher responsibilities are assigned separately/);
  assert.match(panel,/selected\.Staff_Category==='NON_TEACHING'\?\{roleId:invitationRole\}/);
  assert.match(app,/\/activate-staff-account/);
  assert.match(app,/\/staff\/login/);
  assert.match(app,/\/staff'\) return <SchoolStaffWorkspaceHome/);
});


test('teaching staff invitations activate identity without selecting a single teaching responsibility',()=>{
  assert.match(service,/isTeachingStaff && roleId/);
  assert.match(service,/var hasAccountRole = Boolean\(String\(invite\.Role_ID\|\|''\)\)/);
  assert.match(service,/if \(role\) \{/);
  assert.match(api,/if\(!staffId\|\|staffId\.length>100\)/);
  assert.doesNotMatch(panel,/<option value="ROLE-CLASS-TEACHER">Class Teacher<\/option>/);
  assert.doesNotMatch(panel,/<option value="ROLE-SUBJECT-TEACHER">Subject Teacher<\/option>/);
});


test('staff attendance scope is resolved server-side from Firebase identity and effective Class Manager assignments',()=>{
  const staffManagement=fs.readFileSync(path.join(root,'backend/apps-script/services/StaffManagementService.gs'),'utf8');
  const attendanceAccess=fs.readFileSync(path.join(root,'backend/apps-script/services/StaffAttendanceAccessService.gs'),'utf8');
  const attendanceApi=fs.readFileSync(path.join(root,'api/school-staff/[action].js'),'utf8');
  const workspace=fs.readFileSync(path.join(root,'frontend/src/pages/SchoolStaffWorkspaceHome.tsx'),'utf8');
  assert.equal((staffManagement.match(/function getSchoolStaffAttendanceContext_/g)||[]).length,0);
  assert.equal((attendanceAccess.match(/function getSchoolStaffAttendanceContext_/g)||[]).length,1);
  assert.ok(attendanceAccess.includes('getSchoolStaffMembership_({ firebaseUid: uid, schoolId: schoolId })'));
  assert.ok(attendanceAccess.includes('String(row.Staff_ID) === membership.staffId'));
  assert.ok(attendanceAccess.includes('effectiveClassAssignments: effective'));
  assert.ok(attendanceAccess.includes('upcomingClassAssignments: upcoming'));
  assert.ok(attendanceAccess.includes('accessStatus: effective.length'));
  assert.ok(attendanceAccess.includes('String(assignment.School_ID) !== schoolId'));
  assert.ok(attendanceAccess.includes('String(assignment.Staff_ID) !== membership.staffId'));
  assert.match(attendanceApi,/action==='attendance-context'/);
  assert.match(attendanceApi,/verifyStaffSession\(req\)/);
  assert.match(attendanceApi,/data\.staffId!==user\.staffId\|\|data\.schoolId!==user\.schoolId/);
  assert.match(workspace,/api\/school-staff\/attendance-context/);
  assert.match(workspace,/No effective Class Manager assignment/);
  assert.match(workspace,/future assignments remain visible/i);
});
