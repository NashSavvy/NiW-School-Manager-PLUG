const { createHash, randomBytes, timingSafeEqual } = require('node:crypto');
const { getFirebaseAdminAuth } = require('../../server/firebase/admin');
const { callCentralAppsScript } = require('../../server/central/apps-script-proxy');
const { assertSameOrigin, parseCookies, appendSetCookie, safeEqual } = require('../../server/auth/central-session');

const SESSION_COOKIE='niw_school_session';
const CSRF_COOKIE='niw_school_csrf';
const SESSION_SECONDS=8*60*60;
function tokenHash(token){return createHash('sha256').update(String(token),'utf8').digest('hex');}
function systemActor(){return {uid:'niw-school-activation-service',email:'niwtechnologies@gmail.com',role:'NIW_SYSTEM'};}
function secure(req){return process.env.NODE_ENV==='production'||String(req.headers?.['x-forwarded-proto']||'').split(',')[0].trim()==='https';}
function setSchoolCookies(req,res,session,csrf){
  const flag=secure(req)?'; Secure':'';
  appendSetCookie(res,[
    SESSION_COOKIE+'='+encodeURIComponent(session)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+SESSION_SECONDS+flag,
    CSRF_COOKIE+'='+encodeURIComponent(csrf)+'; Path=/; SameSite=Lax; Max-Age='+SESSION_SECONDS+flag
  ]);
}
function clearSchoolCookies(req,res){
  const flag=secure(req)?'; Secure':'';
  appendSetCookie(res,[
    SESSION_COOKIE+'=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+flag,
    CSRF_COOKIE+'=; Path=/; SameSite=Lax; Max-Age=0'+flag
  ]);
}
function assertSchoolCsrf(req){
  assertSameOrigin(req);
  const cookies=parseCookies(req), header=String(req.headers?.['x-niw-csrf-token']||'');
  if(!cookies[CSRF_COOKIE]||!header||!safeEqual(cookies[CSRF_COOKIE],header)){
    const error=new Error('The security token is missing or invalid. Refresh the page and try again.');
    error.statusCode=403;throw error;
  }
}
async function trustedMembership(uid,schoolId){
  return callCentralAppsScript('getSchoolAdminMembership',{firebaseUid:uid,schoolId:String(schoolId||'')},systemActor());
}
async function verifySchoolSession(req){
  const cookie=parseCookies(req)[SESSION_COOKIE];
  if(!cookie){const e=new Error('School administrator sign-in is required.');e.statusCode=401;throw e;}
  let decoded;
  try{decoded=await getFirebaseAdminAuth().verifySessionCookie(cookie,true);}
  catch{const e=new Error('Your school session has expired. Please sign in again.');e.statusCode=401;throw e;}
  if(decoded.niwSchoolAdmin!==true||!decoded.niwSchoolId||decoded.email_verified!==true){
    const e=new Error('This account is not authorised for a school workspace.');e.statusCode=403;throw e;
  }
  const membership=await trustedMembership(decoded.uid||decoded.sub,decoded.niwSchoolId);
  if(membership.schoolId!==String(decoded.niwSchoolId)||membership.email.toLowerCase()!==String(decoded.email||'').toLowerCase()){
    const e=new Error('Your school membership could not be verified.');e.statusCode=403;throw e;
  }
  return {uid:decoded.uid||decoded.sub,email:membership.email,schoolId:membership.schoolId,
    schoolCode:membership.schoolCode,schoolName:membership.schoolName,userId:membership.userId,roleId:membership.roleId};
}

module.exports = async function schoolAdminAction(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const action=String(req.query?.action||'').toLowerCase();
  try{
    if(action==='dashboard'){
      if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      const user=await verifySchoolSession(req);
      const data=await callCentralAppsScript('getSchoolDashboardSummary',{
        firebaseUid:user.uid,
        schoolId:user.schoolId
      },systemActor());
      return res.status(200).json({ok:true,data});
    }
    const academicRoutes = {
      academics: {
        method: 'GET',
        scriptAction: 'getSchoolAcademicWorkspace',
        params: () => ({})
      },
      'academic-years': {
        method: 'POST',
        scriptAction: 'createSchoolAcademicYear',
        params: (body) => ({ academicYear: body.academicYear || {} })
      },
      'academic-terms': {
        method: 'POST',
        scriptAction: 'createSchoolAcademicTerm',
        params: (body) => ({ term: body.term || {} })
      },
      'academic-current': {
        method: 'PATCH',
        scriptAction: 'setSchoolCurrentAcademicPeriod',
        params: (body) => ({
          academicYearId: body.academicYearId,
          termId: body.termId
        })
      },
      classes: {
        method: 'POST',
        scriptAction: 'createSchoolClass',
        params: (body) => ({ schoolClass: body.schoolClass || {} })
      },
      'class-status': {
        method: 'PATCH',
        scriptAction: 'updateSchoolClassStatus',
        params: (body) => ({ classId: body.classId, status: body.status })
      },
      'subjects': {
        method: 'POST',
        scriptAction: 'createSchoolSubject',
        params: (body) => ({ subject: body.subject || {} })
      },
      'class-subjects': {
        method: 'POST',
        scriptAction: 'createSchoolClassSubject',
        params: (body) => ({ classId: body.classId, subjectId: body.subjectId, academicYearId: body.academicYearId, isCompulsory: body.isCompulsory === true })
      },
      'class-subject-status': {
        method: 'PATCH',
        scriptAction: 'updateSchoolClassSubjectStatus',
        params: (body) => ({ classSubjectId: body.classSubjectId, status: body.status })
      },
      'academic-teaching': {
        method: 'GET',
        scriptAction: 'getSchoolStaffWorkspace',
        params: () => ({})
      },
      'academic-assignments': {
        method: 'POST',
        scriptAction: 'createSchoolStaffAssignments',
        params: (body) => ({ staffId: body.staffId, assignments: body.assignments || [] })
      },
      'academic-assignment-status': {
        method: 'PATCH',
        scriptAction: 'endSchoolStaffAssignment',
        params: (body) => ({ assignmentId: body.assignmentId, endDate: body.endDate })
      }
    };

    const staffRoutes = {
      staff: { method: 'GET', scriptAction: 'getSchoolStaffWorkspace', params: () => ({}) },
      'staff-register': { method: 'POST', scriptAction: 'createSchoolStaff', params: (body) => ({ staff: body.staff || {} }) },
      'staff-profile': { method: 'PATCH', scriptAction: 'updateSchoolStaff', params: (body) => ({ staffId: body.staffId, staff: body.staff || {} }) },
      'staff-status': { method: 'PATCH', scriptAction: 'updateSchoolStaffStatus', params: (body) => ({ staffId: body.staffId, status: body.status, effectiveDate: body.effectiveDate, reason: body.reason }) },
      'staff-assignment': { method: 'POST', scriptAction: 'createSchoolStaffAssignment', params: (body) => ({ staffId: body.staffId, classId: body.classId, subjectId: body.subjectId, assignmentType: body.assignmentType, academicYearId: body.academicYearId, termId: body.termId, startDate: body.startDate, endDate: body.endDate, sharedGroupId: body.sharedGroupId }) },
      'staff-assignments': { method: 'POST', scriptAction: 'createSchoolStaffAssignments', params: (body) => ({ staffId: body.staffId, assignments: body.assignments || [] }) },
      'staff-assignment-status': { method: 'PATCH', scriptAction: 'endSchoolStaffAssignment', params: (body) => ({ assignmentId: body.assignmentId, endDate: body.endDate }) },
      'staff-delete': { method: 'DELETE', scriptAction: 'deleteSchoolStaff', params: (body) => ({ staffId: body.staffId, reason: body.reason }) }
    };
    const staffRoute = staffRoutes[action];
    if (staffRoute) {
      if (req.method !== staffRoute.method) { res.setHeader('Allow', staffRoute.method); return res.status(405).json({ ok:false, message:'Method not allowed.' }); }
      if (staffRoute.method !== 'GET') assertSchoolCsrf(req);
      const user = await verifySchoolSession(req);
      const input = staffRoute.params(req.body || {});
      if (action === 'staff-delete') {
        const trustedParams = Object.assign({}, input, { firebaseUid:user.uid, schoolId:user.schoolId });
        const link = await callCentralAppsScript('getSchoolStaffAccountLink', trustedParams, systemActor());
        if (link.isSchoolAdmin) {
          const error = new Error('This staff member is linked to a school administrator role. Transfer or remove that role before permanently deleting the staff record.');
          error.statusCode = 409; throw error;
        }
        if (link.firebaseUid && link.firebaseUid === user.uid) {
          const error = new Error('You cannot permanently delete the staff record linked to your currently signed-in administrator account. Transfer administrator access first.');
          error.statusCode = 409; throw error;
        }
        const auth = link.firebaseUid ? getFirebaseAdminAuth() : null;
        let disabledUid = '', authAlreadyMissing = false;
        if (auth && link.firebaseUid) {
          try { await auth.updateUser(link.firebaseUid, { disabled: true }); disabledUid = link.firebaseUid; }
          catch (authError) {
            if (authError && authError.code === 'auth/user-not-found') authAlreadyMissing = true;
            else throw authError;
          }
        }
        trustedParams.authRevocationConfirmed = true;
        try {
          const data = await callCentralAppsScript('deleteSchoolStaff', trustedParams, systemActor());
          let authRevocationStatus = authAlreadyMissing ? 'REVOKED' : 'NOT_LINKED';
          if (auth && disabledUid) {
            try {
              await auth.deleteUser(disabledUid);
              authRevocationStatus = 'REVOKED';
            } catch (authError) {
              if (authError && authError.code === 'auth/user-not-found') authRevocationStatus = 'REVOKED';
              else authRevocationStatus = 'DISABLED_PENDING_DELETE';
            }
          }
          data.authRevocationStatus = authRevocationStatus;
          return res.status(200).json({ok:true,data});
        } catch (deleteError) {
          if (auth && disabledUid) {
            try { await auth.updateUser(disabledUid, { disabled: false }); }
            catch (restoreError) {
              deleteError.message = 'Staff workbook deletion failed and the linked login could not be automatically re-enabled. Contact NiW support before restoring access.';
            }
          }
          throw deleteError;
        }
      }
      const data = await callCentralAppsScript(staffRoute.scriptAction, Object.assign({}, input, { firebaseUid:user.uid, schoolId:user.schoolId }), systemActor());
      return res.status(staffRoute.method === 'POST' ? 201 : 200).json({ok:true,data});
    }

    const learnerRoutes = {
      learners: { method: 'GET', scriptAction: 'getSchoolLearnerWorkspace', params: () => ({}) },
      'learner-register': { method: 'POST', scriptAction: 'createSchoolLearner', params: (body) => ({ learner: body.learner || {} }) },
      'learner-profile': { method: 'PATCH', scriptAction: 'updateSchoolLearner', params: (body) => ({ learnerId: body.learnerId, learner: body.learner || {} }) },
      'learner-import-preview': { method: 'POST', scriptAction: 'previewSchoolLearnerImport', params: (body) => ({ importBatchId: body.importBatchId, fileDiagnostics: body.fileDiagnostics || [], academicYearId: body.academicYearId, rows: body.rows || [] }) },
      'learner-import-commit': { method: 'POST', scriptAction: 'commitSchoolLearnerImport', params: (body) => ({ importBatchId: body.importBatchId, importKey: body.importKey, academicYearId: body.academicYearId, confirmPossibleDuplicates: body.confirmPossibleDuplicates === true, skipInvalidOptionalFields: body.skipInvalidOptionalFields === true, totalRows: body.totalRows, rows: body.rows || [] }) }
    };
    const learnerRoute = learnerRoutes[action];
    if (learnerRoute) {
      if (req.method !== learnerRoute.method) { res.setHeader('Allow', learnerRoute.method); return res.status(405).json({ ok:false, message:'Method not allowed.' }); }
      if (learnerRoute.method !== 'GET') assertSchoolCsrf(req);
      const user = await verifySchoolSession(req);
      const input = learnerRoute.params(req.body || {});
      const data = await callCentralAppsScript(learnerRoute.scriptAction, Object.assign({}, input, { firebaseUid:user.uid, schoolId:user.schoolId }), systemActor());
      return res.status(learnerRoute.method === 'POST' ? 201 : 200).json({ok:true,data});
    }

    const academicRoute = academicRoutes[action];
    if (academicRoute) {
      if (req.method !== academicRoute.method) {
        res.setHeader('Allow', academicRoute.method);
        return res.status(405).json({ ok: false, message: 'Method not allowed.' });
      }

      if (academicRoute.method !== 'GET') {
        assertSchoolCsrf(req);
      }

      const user = await verifySchoolSession(req);
      const input = academicRoute.params(req.body || {});
      const data = await callCentralAppsScript(
        academicRoute.scriptAction,
        Object.assign({}, input, {
          firebaseUid: user.uid,
          schoolId: user.schoolId
        }),
        systemActor()
      );

      return res.status(academicRoute.method === 'POST' ? 201 : 200).json({ ok: true, data });
    }

    if(action==='inspect'||action==='activate'){
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      const token=String(req.body?.token||'');
      if(!/^[A-Za-z0-9_-]{40,100}$/.test(token))return res.status(400).json({ok:false,message:'This invitation link is invalid or has expired.'});
      const hash=tokenHash(token);
      if(action==='inspect'){
        const data=await callCentralAppsScript('inspectSchoolAdminInvitation',{tokenHash:hash},systemActor());
        return res.status(200).json({ok:true,data});
      }
      const password=String(req.body?.password||'');
      if(password.length<12||password.length>128)return res.status(400).json({ok:false,message:'Choose a password containing at least 12 characters.'});
      const invite=await callCentralAppsScript('inspectSchoolAdminInvitation',{tokenHash:hash},systemActor());
      const auth=getFirebaseAdminAuth();
      let created;
      try{created=await auth.createUser({email:String(invite.email).toLowerCase(),password,emailVerified:true,disabled:false});}
      catch(error){
        if(error.code==='auth/email-already-exists')return res.status(409).json({ok:false,message:'An account already exists for this email. Please contact NiW support to link it safely.'});
        throw error;
      }
      try{
        await auth.setCustomUserClaims(created.uid,{niwSchoolAdmin:true,niwSchoolId:String(invite.schoolId)});
        const result=await callCentralAppsScript('completeSchoolAdminInvitation',{tokenHash:hash,firebaseUid:created.uid},systemActor());
        return res.status(200).json({ok:true,data:{activated:true,schoolId:result.schoolId,message:'Your school administrator account is active. You can now sign in.'}});
      }catch(error){await auth.deleteUser(created.uid).catch(()=>{});throw error;}
    }
    if(action==='login'){
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertSameOrigin(req);
      const idToken=String(req.body?.idToken||''), schoolCode=String(req.body?.schoolCode||'').trim().toUpperCase();
      if(!idToken||idToken.length>12000||!schoolCode)return res.status(400).json({ok:false,message:'Enter your School Code and sign-in details.'});
      const auth=getFirebaseAdminAuth(), decoded=await auth.verifyIdToken(idToken,true);
      const authTime=Number(decoded.auth_time)*1000;
      if(!Number.isFinite(authTime)||Date.now()-authTime>5*60*1000||decoded.email_verified!==true||
         decoded.niwSchoolAdmin!==true||!decoded.niwSchoolId){
        return res.status(403).json({ok:false,message:'This account is not authorised for school administrator access.'});
      }
      const membership=await trustedMembership(decoded.uid||decoded.sub,decoded.niwSchoolId);
      if(membership.schoolId!==String(decoded.niwSchoolId)||membership.schoolCode.toUpperCase()!==schoolCode||
         membership.email.toLowerCase()!==String(decoded.email||'').toLowerCase()){
        return res.status(403).json({ok:false,message:'The School Code does not match this administrator account.'});
      }
      const session=await auth.createSessionCookie(idToken,{expiresIn:SESSION_SECONDS*1000});
      setSchoolCookies(req,res,session,randomBytes(32).toString('base64url'));
      return res.status(200).json({ok:true,user:{uid:decoded.uid||decoded.sub,email:membership.email,
        schoolId:membership.schoolId,schoolCode:membership.schoolCode,schoolName:membership.schoolName,
        userId:membership.userId,roleId:membership.roleId}});
    }
    if(action==='session'){
      if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      const user=await verifySchoolSession(req);
      return res.status(200).json({ok:true,user});
    }
    if(action==='logout'){
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertSchoolCsrf(req);clearSchoolCookies(req,res);return res.status(200).json({ok:true});
    }
    return res.status(404).json({ok:false,message:'School account action not found.'});
  }catch(error){
    if(action==='session'&&(error.statusCode===401||error.statusCode===403))clearSchoolCookies(req,res);
    const status=error.statusCode||(error.code==='FIREBASE_NOT_CONFIGURED'?503:400);
    return res.status(status).json({ok:false,message:status>=500?'The school account service is temporarily unavailable. Please try again later.':error.message||'The request could not be completed.'});
  }
};
