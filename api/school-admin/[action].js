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
      'academic-year': {
        method: 'PATCH',
        scriptAction: 'updateSchoolAcademicYear',
        params: (body) => ({ academicYearId: body.academicYearId, academicYear: body.academicYear || {}, reason: body.reason })
      },
      'academic-terms': {
        method: 'POST',
        scriptAction: 'createSchoolAcademicTerm',
        params: (body) => ({ term: body.term || {} })
      },
      'academic-term': {
        method: 'PATCH',
        scriptAction: 'updateSchoolAcademicTerm',
        params: (body) => ({ termId: body.termId, term: body.term || {}, reason: body.reason })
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
      'subject': {
        method: 'PATCH',
        scriptAction: 'updateSchoolSubject',
        params: (body) => ({ subjectId: body.subjectId, subject: body.subject || {} })
      },
      'subject-status': {
        method: 'PATCH',
        scriptAction: 'updateSchoolSubjectStatus',
        params: (body) => ({ subjectId: body.subjectId, status: body.status })
      },
      'class-subjects': {
        method: 'POST',
        scriptAction: 'createSchoolClassSubject',
        params: (body) => ({ classId: body.classId, subjectId: body.subjectId, academicYearId: body.academicYearId, termId: body.termId || '', isCompulsory: body.isCompulsory === true })
      },
      'class-subject-status': {
        method: 'PATCH',
        scriptAction: 'updateSchoolClassSubjectStatus',
        params: (body) => ({ classSubjectId: body.classSubjectId, status: body.status })
      },
      'class-subject-delete': {
        method: 'DELETE',
        scriptAction: 'removeSchoolClassSubject',
        params: (body) => ({ classSubjectId: body.classSubjectId })
      },
    };

    const schoolRoutes = {
      'school-profile': {
        GET: { scriptAction: 'getSchoolManagementWorkspace', params: () => ({}) },
        PATCH: { scriptAction: 'updateSchoolProfile', params: (body) => ({ profile: body.profile || {} }) }
      },
      'school-logo': {
        GET: { scriptAction: 'getSchoolCrest', params: () => ({}) },
        POST: { scriptAction: 'uploadSchoolCrest', params: (body) => ({ fileName: body.fileName, mimeType: body.mimeType, base64: body.base64 }) }
      }
    };
    const schoolRoute = schoolRoutes[action];
    if (schoolRoute) {
      const route = schoolRoute[req.method];
      if (!route) {
        res.setHeader('Allow', Object.keys(schoolRoute).join(', '));
        return res.status(405).json({ ok: false, message: 'Method not allowed.' });
      }
      if (req.method !== 'GET') assertSchoolCsrf(req);
      const user = await verifySchoolSession(req);
      const input = route.params(req.body || {});
      const data = await callCentralAppsScript(
        route.scriptAction,
        Object.assign({}, input, { firebaseUid: user.uid, schoolId: user.schoolId }),
        systemActor()
      );
      return res.status(req.method === 'POST' ? 201 : 200).json({ ok: true, data });
    }

    const attendanceRoutes = {
      'attendance-review': { method: 'GET', scriptAction: 'getSchoolAttendanceReviewWorkspace', params: () => ({ submissionId: req.query?.submissionId || '' }) },
      'attendance-review-decision': { method: 'POST', scriptAction: 'reviewSchoolStaffAttendanceSubmission', params: (body) => ({ submissionId: body.submissionId, decision: body.decision, reason: body.reason || '', correctionItems: Array.isArray(body.correctionItems) ? body.correctionItems : [] }) }
    };
    const attendanceRoute = attendanceRoutes[action];
    if (attendanceRoute) {
      if (req.method !== attendanceRoute.method) { res.setHeader('Allow', attendanceRoute.method); return res.status(405).json({ok:false,message:'Method not allowed.'}); }
      if (attendanceRoute.method !== 'GET') assertSchoolCsrf(req);
      const user = await verifySchoolSession(req);
      const input = attendanceRoute.params(req.body || {});
      const data = await callCentralAppsScript(attendanceRoute.scriptAction, Object.assign({}, input, {firebaseUid:user.uid,schoolId:user.schoolId}), systemActor());
      return res.status(200).json({ok:true,data});
    }

    const staffRoutes = {
      staff: { method: 'GET', scriptAction: 'getSchoolStaffWorkspace', params: () => ({}) },
      'staff-register': { method: 'POST', scriptAction: 'createSchoolStaff', params: (body) => ({ staff: body.staff || {}, classManagement: body.classManagement || null, teachingClasses: body.teachingClasses || null }) },
      'staff-profile': { method: 'PATCH', scriptAction: 'updateSchoolStaff', params: (body) => ({ staffId: body.staffId, staff: body.staff || {} }) },
      'staff-teaching-classes': { method: 'PATCH', scriptAction: 'updateSchoolStaffTeachingSelections', params: (body) => ({ staffId: body.staffId, teachingClasses: body.teachingClasses || {} }) },
      'staff-status': { method: 'PATCH', scriptAction: 'updateSchoolStaffStatus', params: (body) => ({ staffId: body.staffId, status: body.status, effectiveDate: body.effectiveDate, reason: body.reason }) },
      'class-management-assign': { method: 'POST', scriptAction: 'createSchoolClassManagementAssignment', params: (body) => ({ staffId: body.staffId, classId: body.classId, academicYearId: body.academicYearId, termId: body.termId || '', startDate: body.startDate, endDate: body.endDate }) },
      'class-management-replace': { method: 'PATCH', scriptAction: 'replaceSchoolClassManagementAssignment', params: (body) => ({ assignmentId: body.assignmentId, staffId: body.staffId, classId: body.classId, academicYearId: body.academicYearId, termId: body.termId || '', startDate: body.startDate, assignmentEndDate: body.newEndDate, endDate: body.endDate, reason: body.reason }) },
      'class-management-update': { method: 'PATCH', scriptAction: 'updateSchoolClassManagementAssignment', params: (body) => ({ assignmentId: body.assignmentId, staffId: body.staffId, classId: body.classId, academicYearId: body.academicYearId, termId: body.termId || '', startDate: body.startDate, endDate: body.endDate }) },
      'class-management-end': { method: 'PATCH', scriptAction: 'endSchoolClassManagementAssignment', params: (body) => ({ assignmentId: body.assignmentId, endDate: body.endDate, reason: body.reason }) },
      'class-management-suspend': { method: 'PATCH', scriptAction: 'transitionSchoolClassManagementAssignment', params: (body) => ({ assignmentId: body.assignmentId, transition: 'SUSPEND', reason: body.reason }) },
      'class-management-resume': { method: 'PATCH', scriptAction: 'transitionSchoolClassManagementAssignment', params: (body) => ({ assignmentId: body.assignmentId, transition: 'RESUME', reason: body.reason }) },
      'teaching-draft': { method: 'GET', scriptAction: 'getSchoolTeachingAllocationDraft', params: () => ({ staffId: req.query?.staffId }) },
      'teaching-draft-save': { method: 'POST', scriptAction: 'saveSchoolTeachingAllocationDraft', params: (body) => ({ staffId: body.staffId, assignments: body.assignments || [], expectedVersion: body.expectedVersion }) },
      'teaching-draft-confirm': { method: 'POST', scriptAction: 'confirmSchoolTeachingAllocationDraft', params: (body) => ({ draftId: body.draftId, expectedVersion: body.expectedVersion }) },
      'teaching-assignment-end': { method: 'PATCH', scriptAction: 'endSchoolStaffAssignment', params: (body) => ({ assignmentId: body.assignmentId, endDate: body.endDate, reason: body.reason }) },
    };
    const staffRoute = staffRoutes[action];
    if (staffRoute) {
      if (req.method !== staffRoute.method) { res.setHeader('Allow', staffRoute.method); return res.status(405).json({ ok:false, message:'Method not allowed.' }); }
      if (staffRoute.method !== 'GET') assertSchoolCsrf(req);
      const user = await verifySchoolSession(req);
      const input = staffRoute.params(req.body || {});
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
    // Log only the route and safe error identifiers. Never log cookies, tokens,
    // request bodies, school data or shared-secret material.
    console.error('School admin request failed', {
      action,
      code: error.code || 'UNCLASSIFIED_ERROR',
      statusCode: status
    });
    return res.status(status).json({ok:false,message:status>=500?'The school account service is temporarily unavailable. Please try again later.':error.message||'The request could not be completed.'});
  }
};
