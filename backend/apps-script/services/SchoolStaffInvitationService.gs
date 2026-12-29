/**
 * Staff account invitation and membership lifecycle.
 *
 * Staff accounts are linked to an existing permanent Staff_ID. This service
 * deliberately does not issue school-administrator claims or reuse the
 * school-administrator invitation registry.
 *
 * Only SHA-256 token hashes are stored. All state transitions are serialized.
 */
var NIW_STAFF_INVITATION_HEADERS_ = [
  'Invitation_ID','Token_Hash','School_ID','User_ID','Staff_ID','Email_Address',
  'Role_ID','Status','Expires_At','Created_At','Created_By','Activated_At',
  'Firebase_UID','Last_Error'
];

var NIW_STAFF_ALLOWED_ROLES_ = [
  'ROLE-CLASS-TEACHER','ROLE-SUBJECT-TEACHER','ROLE-FEE-COLLECTOR',
  'ROLE-ATTENDANCE-OFFICER','ROLE-ADMISSIONS-REGISTRAR','ROLE-AUDITOR-READONLY'
];
var NIW_STAFF_NON_TEACHING_ROLES_ = [
  'ROLE-FEE-COLLECTOR','ROLE-ATTENDANCE-OFFICER',
  'ROLE-ADMISSIONS-REGISTRAR','ROLE-AUDITOR-READONLY'
];

function getSchoolStaffInvitationsSheet_() {
  var ss = getCentralRegistryContext_().spreadsheet;
  var sheet = ss.getSheetByName('School_Staff_Invitations');
  if (!sheet) sheet = ss.insertSheet('School_Staff_Invitations');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1,1,1,NIW_STAFF_INVITATION_HEADERS_.length).setValues([NIW_STAFF_INVITATION_HEADERS_]);
    sheet.setFrozenRows(1);
  } else {
    var headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    if (headers.length !== NIW_STAFF_INVITATION_HEADERS_.length ||
        !NIW_STAFF_INVITATION_HEADERS_.every(function(h,i){return String(headers[i]||'')===h;})) {
      throw apiError_('STAFF_INVITATION_SCHEMA_MISMATCH','The staff invitation registry requires administrator review.');
    }
  }
  return sheet;
}

function getExistingSchoolStaffInvitationsSheet_() {
  var ss=getCentralRegistryContext_().spreadsheet;
  var sheet=ss.getSheetByName('School_Staff_Invitations');
  if(!sheet||sheet.getLastRow()<1) throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  var headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  if(headers.length!==NIW_STAFF_INVITATION_HEADERS_.length||
     !NIW_STAFF_INVITATION_HEADERS_.every(function(h,i){return String(headers[i]||'')===h;})) {
    throw apiError_('STAFF_INVITATION_SCHEMA_MISMATCH','The staff invitation registry requires administrator review.');
  }
  return sheet;
}

function startSchoolStaffInvitation_(params) {
  var context = getSchoolAcademicContext_(params);
  var staffId = cleanText_(params.staffId,100);
  var rawToken = String(params.rawToken || '');
  var activationUrl = String(params.activationUrl || '');
  var roleId = String(params.roleId || '');
  if (!staffId || !/^[A-Za-z0-9_-]{40,100}$/.test(rawToken) ||
      activationUrl.indexOf('https://') !== 0 || activationUrl.length > 2000) {
    throw apiError_('INVALID_STAFF_INVITATION','The staff invitation request could not be validated.');
  }

  var staff = getStaffAccountRecord_(context.spreadsheet,context.schoolId,staffId);
  if (!staff || String(staff.Staff_Status || '').toUpperCase() !== 'ACTIVE') {
    throw apiError_('STAFF_NOT_INVITABLE','Only an active staff record can receive an account invitation.');
  }
  var email = staffEmail_(staff.Email_Address || staff.Email || '');
  if (!email) throw apiError_('STAFF_EMAIL_REQUIRED','Add a valid email address to the staff record before activation.');
  var staffCategory = String(staff.Staff_Category||'').toUpperCase();
  var isTeachingStaff = staffCategory === 'TEACHING';
  if ((isTeachingStaff && roleId) ||
      (!isTeachingStaff && NIW_STAFF_NON_TEACHING_ROLES_.indexOf(roleId) < 0)) {
    throw apiError_('INVALID_STAFF_INVITATION',isTeachingStaff
      ? 'Teaching staff invitations activate the staff account only. Assign class and subject responsibilities separately.'
      : 'Select an approved non-teaching account role.');
  }

  var users = context.spreadsheet.getSheetByName('School_Users');
  var roles = context.spreadsheet.getSheetByName('User_Role_Assignments');
  if (!users || !roles) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable.');
  var uh = NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var rh = NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
  var existing = findWorkbookRecord_(users,uh,'Linked_Person_ID',staffId);
  var userId = '';
  if (existing) {
    if (String(existing.School_ID)!==String(context.schoolId) ||
        String(existing.Linked_Person_Type)!=='STAFF' ||
        String(existing.Email_Address||'').toLowerCase()!==email) {
      throw apiError_('STAFF_IDENTITY_CONFLICT','The staff record is already linked to a different account identity.');
    }
    if (String(existing.Account_Status)==='ACTIVE' && String(existing.Invitation_Status)==='ACCEPTED') {
      throw apiError_('STAFF_ACCOUNT_ALREADY_ACTIVE','This staff member already has an active account.');
    }
    if (String(existing.Firebase_UID||'') || String(existing.Account_Status)!=='INVITED' || String(existing.Invitation_Status)!=='PREPARED') {
      throw apiError_('STAFF_IDENTITY_CONFLICT','The existing staff identity is not in a safe, unactivated state.');
    }
    userId = String(existing.User_ID);
  } else {
    var duplicateEmail = findWorkbookRecord_(users,uh,'Email_Address',email);
    if (duplicateEmail) throw apiError_('STAFF_EMAIL_ALREADY_LINKED','This email address is already linked to a school account.');
    userId = 'USR-' + Utilities.getUuid().replace(/-/g,'').substring(0,20).toUpperCase();
  }

  var role = roleId ? findStaffRoleAssignment_(roles,rh,userId,String(context.schoolId),roleId) : null;
  if (role && String(role.Assignment_Status)==='ACTIVE') {
    throw apiError_('STAFF_ROLE_ALREADY_ACTIVE','The selected staff role is already active.');
  }
  // Preserve ended/revoked assignment history; only a pending row is reusable.
  if (role && String(role.Assignment_Status)!=='PENDING_ACTIVATION') role=null;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Re-read all identity-critical records after acquiring the lock. The first
    // validation above is intentionally repeated here to close concurrent
    // invitation races that could otherwise create duplicate School_Users rows.
    staff = getStaffAccountRecord_(context.spreadsheet,context.schoolId,staffId);
    if (!staff || String(staff.Staff_Status || '').toUpperCase() !== 'ACTIVE' ||
        String(staff.Staff_Category||'').toUpperCase() !== staffCategory ||
        staffEmail_(staff.Email_Address || staff.Email || '') !== email) {
      throw apiError_('STAFF_NOT_INVITABLE','The staff record changed and is no longer eligible for invitation.');
    }
    var lockedIdentity = findWorkbookRecord_(users,uh,'Linked_Person_ID',staffId);
    if ((!existing && lockedIdentity) ||
        (existing && (!lockedIdentity || String(lockedIdentity.User_ID)!==userId))) {
      throw apiError_('STAFF_IDENTITY_CONFLICT','The staff identity changed during invitation preparation. Retry after refreshing the staff record.');
    }
    var lockedEmail = findWorkbookRecord_(users,uh,'Email_Address',email);
    if (lockedEmail && String(lockedEmail.User_ID)!==userId) {
      throw apiError_('STAFF_EMAIL_ALREADY_LINKED','This email address is already linked to a school account.');
    }
    role = roleId ? findStaffRoleAssignment_(roles,rh,userId,String(context.schoolId),roleId) : null;
    if (role && String(role.Assignment_Status)==='ACTIVE') {
      throw apiError_('STAFF_ROLE_ALREADY_ACTIVE','The selected staff role is already active.');
    }
    if (role && String(role.Assignment_Status)!=='PENDING_ACTIVATION') role=null;

    var sheet = getSchoolStaffInvitationsSheet_();
    var prior = findStaffInvitationByUser_(sheet,String(context.schoolId),userId);
    if (prior && String(prior.Status)==='SENT' && Date.now()-new Date(String(prior.Created_At)).getTime()<5*60*1000) {
      throw apiError_('RATE_LIMITED','A staff invitation was sent recently. Wait five minutes before sending another.');
    }
    var now = new Date().toISOString();
    var expires = new Date(Date.now()+72*60*60*1000).toISOString();
    var invitationId = 'STINV-' + Utilities.getUuid().replace(/-/g,'').toUpperCase();

    var createdUser = false, createdRoleId = '', invitationCreated = false, previousRoleSnapshot = null;
    var roleAssignmentId = '';
    var hash = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,rawToken,Utilities.Charset.UTF_8));
    try {
      if (!existing) {
        var userRecord = {
          User_ID:userId,School_ID:String(context.schoolId),Firebase_UID:'',
          First_Name:String(staff.First_Name||''),Last_Name:String(staff.Last_Name||''),
          Email_Address:email,Phone_Number:String(staff.Phone_Number||''),
          Linked_Person_Type:'STAFF',Linked_Person_ID:staffId,
          Account_Status:'INVITED',Invitation_Status:'PREPARED',
          Created_At:now,Updated_At:now
        };
        users.appendRow(uh.map(function(h){return userRecord[h]===undefined?'':userRecord[h];}));
        createdUser = true;
      }

      if (roleId && !role) {
        roleAssignmentId = 'URA-'+Utilities.getUuid().replace(/-/g,'').toUpperCase();
        var roleRecord = {
          Assignment_ID:roleAssignmentId,
          School_ID:String(context.schoolId),User_ID:userId,Role_ID:roleId,
          Scope_Type:'SCHOOL',Scope_ID:String(context.schoolId),
          Academic_Year_ID:'',Start_Date:new Date().toISOString().slice(0,10),
          End_Date:'',Assignment_Status:'PENDING_ACTIVATION',
          Assigned_By:String(params.actorEmail||'SCHOOL_ADMIN'),Created_At:now
        };
        roles.appendRow(rh.map(function(h){return roleRecord[h]===undefined?'':roleRecord[h];}));
        createdRoleId = roleAssignmentId;
      } else if (roleId && role) {
        previousRoleSnapshot = roles.getRange(role.__rowNumber,1,1,rh.length).getValues()[0];
        roles.getRange(role.__rowNumber,rh.indexOf('Assignment_Status')+1).setValue('PENDING_ACTIVATION');
      }

      var invitationRecord = {
        Invitation_ID:invitationId,Token_Hash:hash,School_ID:String(context.schoolId),
        User_ID:userId,Staff_ID:staffId,Email_Address:email,Role_ID:roleId,
        Status:'PENDING',Expires_At:expires,Created_At:now,
        Created_By:String(params.actorEmail||'SCHOOL_ADMIN'),Activated_At:'',
        Firebase_UID:'',Last_Error:''
      };
      sheet.appendRow(NIW_STAFF_INVITATION_HEADERS_.map(function(h){return invitationRecord[h]||'';}));
      invitationCreated = true;
    } catch (writeError) {
      if (invitationCreated) {
        var createdInvite = findStaffInvitationByHash_(sheet,hash);
        if (createdInvite) sheet.deleteRow(createdInvite.__rowNumber);
      }
      if (createdRoleId) staffDeleteRow_(context.spreadsheet,'User_Role_Assignments','Assignment_ID',createdRoleId,context.schoolId);
      if (previousRoleSnapshot && role) roles.getRange(role.__rowNumber,1,1,rh.length).setValues([previousRoleSnapshot]);
      if (createdUser) staffDeleteRow_(context.spreadsheet,'School_Users','User_ID',userId,context.schoolId);
      throw writeError;
    }
    try {
      sendNiWEmail_({
        to:email,
        subject:'Activate your NiW School Manager staff account',
        textBody:'Hello '+String(staff.First_Name||'')+',\n\nYour school has invited you to activate your NiW staff account. Use this secure link within 72 hours:\n'+activationUrl+'\n\nIf you did not expect this invitation, please ignore this email.\n\nNiW Technologies',
        htmlBody:'<p>Hello '+escapeEmailHtml_(String(staff.First_Name||'')) + ',</p><p>Your school has invited you to activate your NiW staff account.</p><p><a href="'+escapeEmailHtml_(activationUrl)+'">Activate your staff account</a></p><p>This link expires in 72 hours and can only be used once.</p><p>If you did not expect this invitation, please ignore this email.</p><p>NiW Technologies</p>'
      });
      sheet.getRange(sheet.getLastRow(),8).setValue('SENT');
      // Revoke the previous link only after the replacement email is delivered.
      if (prior && ['PENDING','SENT','ACTIVATING'].indexOf(String(prior.Status))>=0) {
        sheet.getRange(prior.__rowNumber,8).setValue('REVOKED');
      }
    } catch (mailError) {
      sheet.getRange(sheet.getLastRow(),8).setValue('FAILED');
      sheet.getRange(sheet.getLastRow(),14).setValue(String(mailError&&mailError.code||'EMAIL_DELIVERY_FAILED').substring(0,100));
      throw apiError_('STAFF_INVITATION_EMAIL_FAILED','The invitation could not be delivered. The account remains inactive and can be safely retried.');
    }
    try { writeAcademicAudit_(context,'STAFF_ACCOUNT_INVITATION_SENT','STAFF','STAFF',staffId,'Sent staff account activation invitation for '+email+' with role '+roleId+'.'); } catch (auditError) { Logger.log('STAFF_INVITATION_AUDIT_WRITE_FAILED'); }
    return {invitationId:invitationId,staffId:staffId,recipient:email,status:'SENT',expiresAt:expires};
  } finally { lock.releaseLock(); }
}

function inspectSchoolStaffInvitation_(params) {
  var hash = String(params.tokenHash||'');
  if (!/^[a-f0-9]{64}$/.test(hash)) throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  var sheet = getExistingSchoolStaffInvitationsSheet_();
  var record = findStaffInvitationByHash_(sheet,hash);
  if (!record || String(record.Status)!=='SENT' || new Date(String(record.Expires_At)).getTime()<=Date.now()) {
    throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  }
  return {valid:true,email:String(record.Email_Address),schoolId:String(record.School_ID),staffId:String(record.Staff_ID),expiresAt:String(record.Expires_At)};
}

function completeSchoolStaffInvitation_(params) {
  var hash=String(params.tokenHash||''), uid=String(params.firebaseUid||'');
  if (!/^[a-f0-9]{64}$/.test(hash)||!/^[A-Za-z0-9_-]{10,128}$/.test(uid)) {
    throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  }
  var lock=LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet=getExistingSchoolStaffInvitationsSheet_(), invite=findStaffInvitationByHash_(sheet,hash);
    if (!invite||String(invite.Status)!=='SENT'||new Date(String(invite.Expires_At)).getTime()<=Date.now()) {
      throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid, expired or already used.');
    }
    var context=getStaffInvitationWorkspace_(String(invite.School_ID));
    var staff=getStaffAccountRecord_(context.spreadsheet,String(invite.School_ID),String(invite.Staff_ID));
    if (!staff||String(staff.Staff_Status||'').toUpperCase()!=='ACTIVE'||
        staffEmail_(staff.Email_Address||staff.Email||'')!==String(invite.Email_Address).toLowerCase()) {
      throw apiError_('STAFF_MEMBERSHIP_INVALID','The staff membership could not be verified.');
    }
    var users=context.spreadsheet.getSheetByName('School_Users');
    var roles=context.spreadsheet.getSheetByName('User_Role_Assignments');
    var roleDefinitions=context.spreadsheet.getSheetByName('Roles');
    var staffSheet=context.spreadsheet.getSheetByName('Staff');
    if(!users||!roles||!roleDefinitions||!staffSheet) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable.');
    assertStaffAccessHeaders_(users,['User_ID','School_ID','Firebase_UID','Email_Address','Linked_Person_Type','Linked_Person_ID','Account_Status','Invitation_Status']);
    assertStaffAccessHeaders_(roles,['Assignment_ID','School_ID','User_ID','Role_ID','Scope_Type','Scope_ID','Start_Date','End_Date','Assignment_Status']);
    assertStaffAccessHeaders_(roleDefinitions,['Role_ID','School_ID','Role_Name','Role_Status']);
    assertStaffAccessHeaders_(staffSheet,['Staff_ID','School_ID','Staff_Category','Email_Address','Staff_Status']);
    var uh=NIW_SCHOOL_WORKBOOK_TABS_.School_Users, rh=NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
    var user=findWorkbookRecord_(users,uh,'User_ID',String(invite.User_ID));
    var hasAccountRole = Boolean(String(invite.Role_ID||''));
    var role=hasAccountRole?findStaffRoleAssignment_(roles,rh,String(invite.User_ID),String(invite.School_ID),String(invite.Role_ID)):null;
    var roleDefinition=hasAccountRole?findWorkbookRecord_(roleDefinitions,NIW_SCHOOL_WORKBOOK_TABS_.Roles,'Role_ID',String(invite.Role_ID)):null;
    if (!user||String(user.School_ID)!==String(invite.School_ID)||
        String(user.Linked_Person_Type)!=='STAFF'||String(user.Linked_Person_ID)!==String(invite.Staff_ID)||
        String(user.Email_Address).toLowerCase()!==String(invite.Email_Address).toLowerCase()||
        String(user.Account_Status)!=='INVITED'||String(user.Invitation_Status)!=='PREPARED'||
        String(user.Firebase_UID||'')||
        (hasAccountRole&&(String(staff.Staff_Category||'').toUpperCase()!=='NON_TEACHING'||
          NIW_STAFF_NON_TEACHING_ROLES_.indexOf(String(invite.Role_ID))<0||
          !role||String(role.Assignment_Status)!=='PENDING_ACTIVATION'||
          String(role.Scope_Type)!=='SCHOOL'||String(role.Scope_ID)!==String(invite.School_ID)||
          !roleDefinition||String(roleDefinition.School_ID)!==String(invite.School_ID)||String(roleDefinition.Role_Status)!=='ACTIVE'))||
        (!hasAccountRole&&String(staff.Staff_Category||'').toUpperCase()!=='TEACHING')) {
      throw apiError_('STAFF_MEMBERSHIP_INVALID','The staff membership could not be verified.');
    }
    var now=new Date().toISOString(), userRow=user.__rowNumber, roleRow=role?role.__rowNumber:0;
    var snapshot=users.getRange(userRow,1,1,uh.length).getValues()[0];
    var roleSnapshot=role?roles.getRange(roleRow,1,1,rh.length).getValues()[0]:null;
    var invitationSnapshot=sheet.getRange(invite.__rowNumber,1,1,NIW_STAFF_INVITATION_HEADERS_.length).getValues()[0];
    try {
      users.getRange(userRow,uh.indexOf('Firebase_UID')+1).setValue(uid);
      users.getRange(userRow,uh.indexOf('Account_Status')+1).setValue('ACTIVE');
      users.getRange(userRow,uh.indexOf('Invitation_Status')+1).setValue('ACCEPTED');
      users.getRange(userRow,uh.indexOf('Updated_At')+1).setValue(now);
      if (role) {
        roles.getRange(roleRow,rh.indexOf('Assignment_Status')+1).setValue('ACTIVE');
        roles.getRange(roleRow,rh.indexOf('Assigned_By')+1).setValue('STAFF_INVITATION');
      }
      sheet.getRange(invite.__rowNumber,8).setValue('ACTIVATED');
      sheet.getRange(invite.__rowNumber,12).setValue(now);
      sheet.getRange(invite.__rowNumber,13).setValue(uid);
    } catch (error) {
      users.getRange(userRow,1,1,uh.length).setValues([snapshot]);
      if (roleSnapshot) roles.getRange(roleRow,1,1,rh.length).setValues([roleSnapshot]);
      sheet.getRange(invite.__rowNumber,1,1,NIW_STAFF_INVITATION_HEADERS_.length).setValues([invitationSnapshot]);
      throw error;
    }
    try { writeAcademicAudit_({spreadsheet:context.spreadsheet,schoolId:String(invite.School_ID),membership:{userId:String(invite.User_ID)}},'STAFF_ACCOUNT_ACTIVATED','STAFF','STAFF',String(invite.Staff_ID),'Staff account activation completed for '+String(invite.Email_Address)+'.'); } catch (auditError) { Logger.log('STAFF_ACTIVATION_AUDIT_WRITE_FAILED'); }
    return {activated:true,schoolId:String(invite.School_ID),staffId:String(invite.Staff_ID),userId:String(invite.User_ID)};
  } finally { lock.releaseLock(); }
}

function getSchoolStaffMembership_(params) {
  var uid=String(params.firebaseUid||''), schoolId=String(params.schoolId||'');
  if (!/^[A-Za-z0-9_-]{10,128}$/.test(uid)||!/^SCH-[0-9]{6}$/.test(schoolId)) {
    throw apiError_('STAFF_MEMBERSHIP_NOT_FOUND','Staff membership could not be verified.');
  }
  var central=getCentralRegistryContext_().spreadsheet;
  var directory=central.getSheetByName('School_Directory'), workspaces=central.getSheetByName('Workspace_Registry');
  var school=directory?findCentralRecord_(directory,'School_ID',schoolId):null;
  var workspace=workspaces?findCentralRecord_(workspaces,'School_ID',schoolId):null;
  if (!school||String(school.Account_Status)!=='ACTIVE'||!workspace||
      String(workspace.Provisioning_Status)!=='SUCCEEDED'||!String(workspace.Workbook_ID||'')||
      String(workspace.Workbook_ID)!==String(school.Workbook_ID||'')) {
    throw apiError_('STAFF_MEMBERSHIP_NOT_FOUND','Staff membership could not be verified.');
  }
  var ss=SpreadsheetApp.openById(String(workspace.Workbook_ID));
  var userSheet=ss.getSheetByName('School_Users');
  var staffSheet=ss.getSheetByName('Staff');
  var roleSheet=ss.getSheetByName('User_Role_Assignments');
  var roleDefinitions=ss.getSheetByName('Roles');
  if(!userSheet||!staffSheet||!roleSheet||!roleDefinitions) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable.');
  assertStaffAccessHeaders_(userSheet,['User_ID','School_ID','Firebase_UID','Email_Address','Linked_Person_Type','Linked_Person_ID','Account_Status','Invitation_Status']);
  assertStaffAccessHeaders_(staffSheet,['Staff_ID','School_ID','Staff_Category','Email_Address','Staff_Status']);
  assertStaffAccessHeaders_(roleSheet,['Assignment_ID','School_ID','User_ID','Role_ID','Scope_Type','Scope_ID','Start_Date','End_Date','Assignment_Status']);
  assertStaffAccessHeaders_(roleDefinitions,['Role_ID','School_ID','Role_Name','Role_Status']);
  var uh=NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var user=findWorkbookRecord_(userSheet,uh,'Firebase_UID',uid);
  if (!user||String(user.School_ID)!==schoolId||String(user.Linked_Person_Type)!=='STAFF'||
      String(user.Account_Status)!=='ACTIVE'||String(user.Invitation_Status)!=='ACCEPTED') {
    throw apiError_('STAFF_MEMBERSHIP_INACTIVE','Staff membership is inactive.');
  }
  var staff=getStaffAccountRecord_(ss,schoolId,String(user.Linked_Person_ID));
  if (!staff||String(staff.Staff_Status||'').toUpperCase()!=='ACTIVE'||
      staffEmail_(staff.Email_Address||staff.Email||'')!==String(user.Email_Address||'').toLowerCase()) {
    throw apiError_('STAFF_MEMBERSHIP_INACTIVE','The linked staff record is inactive or no longer matches.');
  }
  var rh=NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
  var roles=roleSheet.getLastRow()>1?roleSheet.getRange(2,1,roleSheet.getLastRow()-1,rh.length).getValues():[];
  var roleDefinitionRows=roleDefinitions.getLastRow()>1?roleDefinitions.getRange(2,1,roleDefinitions.getLastRow()-1,roleDefinitions.getLastColumn()).getValues():[];
  var activeRoleDefinitions={};
  roleDefinitionRows.forEach(function(row){
    if(String(row[0])&&String(row[1])===schoolId&&String(row[5])==='ACTIVE') activeRoleDefinitions[String(row[0])]=true;
  });
  var activeRoles=[];
  var today=new Date();today.setHours(0,0,0,0);
  roles.forEach(function(row){
    var start=row[rh.indexOf('Start_Date')], end=row[rh.indexOf('End_Date')];
    var startsAt=start?new Date(start).getTime():0;
    var endsAt=end?new Date(end).getTime():Number.MAX_SAFE_INTEGER;
    if (String(row[rh.indexOf('User_ID')])===String(user.User_ID)&&
        String(row[rh.indexOf('School_ID')])===schoolId&&
        String(row[rh.indexOf('Assignment_Status')])==='ACTIVE'&&
        String(row[rh.indexOf('Scope_Type')])==='SCHOOL'&&String(row[rh.indexOf('Scope_ID')])===schoolId&&
        startsAt<=today.getTime()&&endsAt>=today.getTime()&&
        activeRoleDefinitions[String(row[rh.indexOf('Role_ID')])]===true&&
        NIW_STAFF_ALLOWED_ROLES_.indexOf(String(row[rh.indexOf('Role_ID')]))>=0) {
      activeRoles.push(String(row[rh.indexOf('Role_ID')]));
    }
  });
  var staffCategory=String(staff.Staff_Category||'').toUpperCase();
  // Teaching staff authenticate as staff identities; their actual permissions
  // come from effective Class_Management_Assignments and Teacher_Assignments.
  // Non-teaching staff still require an explicit least-privilege account role.
  if (staffCategory!=='TEACHING' && !activeRoles.length) {
    throw apiError_('STAFF_ROLE_INACTIVE','No active staff role is assigned to this account.');
  }
  return {uid:uid,userId:String(user.User_ID),schoolId:schoolId,
    schoolCode:String(school.School_Code||''),schoolName:String(school.School_Full_Name||''),
    email:String(user.Email_Address||''),staffId:String(user.Linked_Person_ID),
    staffCategory:staffCategory,roles:activeRoles};
}

function findStaffInvitationByHash_(sheet,hash) {
  if (sheet.getLastRow()<2) return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_STAFF_INVITATION_HEADERS_.length).getValues();
  for(var i=0;i<rows.length;i++) if(String(rows[i][1])===hash) {
    var out={}; NIW_STAFF_INVITATION_HEADERS_.forEach(function(h,j){out[h]=rows[i][j];});
    out.__rowNumber=i+2; return out;
  }
  return null;
}
function findStaffInvitationByUser_(sheet,schoolId,userId) {
  if (sheet.getLastRow()<2) return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_STAFF_INVITATION_HEADERS_.length).getValues();
  for(var i=rows.length-1;i>=0;i--) if(String(rows[i][2])===schoolId&&String(rows[i][3])===userId) {
    var out={}; NIW_STAFF_INVITATION_HEADERS_.forEach(function(h,j){out[h]=rows[i][j];});
    out.__rowNumber=i+2; return out;
  }
  return null;
}

/** Opens a school workbook using the trusted central registry, without requiring
 * an already-authenticated school administrator (needed for invite acceptance). */
function getStaffInvitationWorkspace_(schoolId) {
  var central=getCentralRegistryContext_().spreadsheet;
  var directory=central.getSheetByName('School_Directory');
  var registry=central.getSheetByName('Workspace_Registry');
  var school=directory?findCentralRecord_(directory,'School_ID',schoolId):null;
  var workspace=registry?findCentralRecord_(registry,'School_ID',schoolId):null;
  if(!school||String(school.Account_Status)!=='ACTIVE'||!workspace||
     String(workspace.Provisioning_Status)!=='SUCCEEDED'||!workspace.Workbook_ID||
     String(workspace.Workbook_ID)!==String(school.Workbook_ID||'')) {
    throw apiError_('STAFF_MEMBERSHIP_INVALID','The staff membership could not be verified.');
  }
  var spreadsheet=SpreadsheetApp.openById(String(workspace.Workbook_ID));
  return {schoolId:schoolId,spreadsheet:spreadsheet};
}

/** Exact role lookup; never uses the administrator-only role helper. */
function findStaffRoleAssignment_(sheet,headers,userId,schoolId,roleId) {
  if(!sheet||sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for(var i=rows.length-1;i>=0;i--) {
    if(String(rows[i][headers.indexOf('User_ID')])===userId &&
       String(rows[i][headers.indexOf('School_ID')])===schoolId &&
       String(rows[i][headers.indexOf('Role_ID')])===roleId) {
      var out={};headers.forEach(function(h,j){out[h]=rows[i][j];});
      out.__rowNumber=i+2;return out;
    }
  }
  return null;
}

/** Return the actual Staff row fields; staffFindRow_ itself returns row metadata. */
function getStaffAccountRecord_(spreadsheet,schoolId,staffId) {
  var sheet=spreadsheet.getSheetByName('Staff');
  if(!sheet) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','The Staff worksheet is unavailable.');
  var found=staffFindRow_(sheet,'Staff_ID',staffId,schoolId);
  if(!found)return null;
  var record=staffObject_(found.headers,found.values);
  record.__rowNumber=found.rowNumber;
  return record;
}

/** Fail closed if a security-sensitive worksheet has missing or reordered columns. */
function assertStaffAccessHeaders_(sheet,required) {
  var lastColumn=sheet.getLastColumn();
  if(!lastColumn||lastColumn<required.length) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable or incompatible.');
  var actual=sheet.getRange(1,1,1,lastColumn).getDisplayValues()[0]
    .map(function(value){return String(value||'').trim();});
  var previous=-1, invalidOrder=required.some(function(header){
    var index=actual.indexOf(header);
    if(index<0||index<=previous)return true;
    previous=index;return false;
  });
  if(invalidOrder) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable or incompatible.');
}
