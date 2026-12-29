const { randomBytes, createHash } = require('node:crypto');
const { getFirebaseAdminAuth } = require('../../server/firebase/admin');
const { callCentralAppsScript } = require('../../server/central/apps-script-proxy');
const { assertSameOrigin, parseCookies, appendSetCookie, safeEqual } = require('../../server/auth/central-session');

const STAFF_SESSION_COOKIE='niw_staff_session';
const STAFF_CSRF_COOKIE='niw_staff_csrf';
const SESSION_SECONDS=8*60*60;
const systemActor=()=>({uid:'niw-staff-activation-service',email:'niwtechnologies@gmail.com',role:'NIW_SYSTEM'});
const tokenHash=(token)=>createHash('sha256').update(String(token),'utf8').digest('hex');
const secure=(req)=>process.env.NODE_ENV==='production'||String(req.headers?.['x-forwarded-proto']||'').split(',')[0].trim()==='https';

function setStaffCookies(req,res,session,csrf) {
  const flag=secure(req)?'; Secure':'';
  appendSetCookie(res,[
    STAFF_SESSION_COOKIE+'='+encodeURIComponent(session)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+SESSION_SECONDS+flag,
    STAFF_CSRF_COOKIE+'='+encodeURIComponent(csrf)+'; Path=/; SameSite=Lax; Max-Age='+SESSION_SECONDS+flag
  ]);
}
function clearStaffCookies(req,res) {
  const flag=secure(req)?'; Secure':'';
  appendSetCookie(res,[
    STAFF_SESSION_COOKIE+'=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'+flag,
    STAFF_CSRF_COOKIE+'=; Path=/; SameSite=Lax; Max-Age=0'+flag
  ]);
}
function assertSchoolAdminCsrf(req) {
  assertSameOrigin(req);
  const cookies=parseCookies(req), header=String(req.headers?.['x-niw-csrf-token']||'');
  if(!cookies.niw_school_csrf||!header||!safeEqual(cookies.niw_school_csrf,header)) {
    const error=new Error('The security token is missing or invalid. Refresh the page and try again.');
    error.statusCode=403;throw error;
  }
}
function assertStaffCsrf(req) {
  assertSameOrigin(req);
  const cookies=parseCookies(req), header=String(req.headers?.['x-niw-csrf-token']||'');
  if(!cookies[STAFF_CSRF_COOKIE]||!header||!safeEqual(cookies[STAFF_CSRF_COOKIE],header)) {
    const error=new Error('The security token is missing or invalid. Refresh the page and try again.');
    error.statusCode=403;throw error;
  }
}
async function verifySchoolAdministrator(req) {
  const cookies=parseCookies(req), cookie=cookies.niw_school_session;
  if(!cookie){const e=new Error('School administrator sign-in is required.');e.statusCode=401;throw e;}
  let decoded;
  try{decoded=await getFirebaseAdminAuth().verifySessionCookie(cookie,true);}
  catch{const e=new Error('Your school administrator session has expired.');e.statusCode=401;throw e;}
  if(decoded.niwSchoolAdmin!==true||!decoded.niwSchoolId||decoded.email_verified!==true) {
    const e=new Error('This account is not authorised to manage staff accounts.');e.statusCode=403;throw e;
  }
  const membership=await callCentralAppsScript('getSchoolAdminMembership',{
    firebaseUid:decoded.uid||decoded.sub,schoolId:String(decoded.niwSchoolId)
  },systemActor());
  if(membership.schoolId!==String(decoded.niwSchoolId)||
     membership.email.toLowerCase()!==String(decoded.email||'').toLowerCase()) {
    const e=new Error('Your school administrator membership could not be verified.');e.statusCode=403;throw e;
  }
  return membership;
}
async function verifyStaffSession(req) {
  const cookie=parseCookies(req)[STAFF_SESSION_COOKIE];
  if(!cookie){const e=new Error('Staff sign-in is required.');e.statusCode=401;throw e;}
  let decoded;
  try{decoded=await getFirebaseAdminAuth().verifySessionCookie(cookie,true);}
  catch{const e=new Error('Your staff session has expired. Please sign in again.');e.statusCode=401;throw e;}
  if(decoded.niwSchoolAdmin===true||decoded.niwStaff!==true||!decoded.niwSchoolId||decoded.email_verified!==true) {
    const e=new Error('This account is not authorised for staff access.');e.statusCode=403;throw e;
  }
  const membership=await callCentralAppsScript('getSchoolStaffMembership',{
    firebaseUid:decoded.uid||decoded.sub,schoolId:String(decoded.niwSchoolId)
  },systemActor());
  if(membership.schoolId!==String(decoded.niwSchoolId)||
     membership.email.toLowerCase()!==String(decoded.email||'').toLowerCase()) {
    const e=new Error('Your staff membership could not be verified.');e.statusCode=403;throw e;
  }
  return {uid:decoded.uid||decoded.sub,...membership};
}

module.exports=async function schoolStaffAction(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const action=String(req.query?.action||'').toLowerCase();
  try {
    if(action==='invite') {
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertSchoolAdminCsrf(req);
      const admin=await verifySchoolAdministrator(req);
      const staffId=String(req.body?.staffId||'').trim();
      const roleId=String(req.body?.roleId||'');
      if(!staffId||staffId.length>100)return res.status(400).json({ok:false,message:'Select a staff record.'});
      const rawToken=randomBytes(32).toString('base64url');
      const origin=String(req.headers?.origin||'');
      const host=String(req.headers?.host||'');
      const protocol=secure(req)?'https':'http';
      const safeOrigin=origin&&new URL(origin).host===host?origin:protocol+'://'+host;
      const activationUrl=safeOrigin+'/activate-staff-account?token='+encodeURIComponent(rawToken);
      const data=await callCentralAppsScript('startSchoolStaffInvitation',{
        schoolId:admin.schoolId,firebaseUid:admin.uid,staffId,roleId,rawToken,activationUrl,actorEmail:admin.email
      },systemActor());
      return res.status(201).json({ok:true,data});
    }
    if(action==='inspect'||action==='activate') {
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertSameOrigin(req);
      const token=String(req.body?.token||'');
      if(!/^[A-Za-z0-9_-]{40,100}$/.test(token))return res.status(400).json({ok:false,message:'This staff invitation is invalid or has expired.'});
      const hash=tokenHash(token);
      if(action==='inspect') {
        const data=await callCentralAppsScript('inspectSchoolStaffInvitation',{tokenHash:hash},systemActor());
        return res.status(200).json({ok:true,data});
      }
      const password=String(req.body?.password||'');
      if(password.length<12||password.length>128)return res.status(400).json({ok:false,message:'Choose a password containing at least 12 characters.'});
      const invite=await callCentralAppsScript('inspectSchoolStaffInvitation',{tokenHash:hash},systemActor());
      const auth=getFirebaseAdminAuth();
      let created;
      try{created=await auth.createUser({email:String(invite.email).toLowerCase(),password,emailVerified:true,disabled:false});}
      catch(error){
        if(error.code==='auth/email-already-exists')return res.status(409).json({ok:false,message:'A Firebase account already exists for this email. Contact the school administrator to resolve the existing identity safely.'});
        throw error;
      }
      try {
        // Staff receives only a staff marker and school binding; never an admin claim.
        await auth.setCustomUserClaims(created.uid,{niwStaff:true,niwSchoolId:String(invite.schoolId)});
        const result=await callCentralAppsScript('completeSchoolStaffInvitation',{tokenHash:hash,firebaseUid:created.uid},systemActor());
        return res.status(200).json({ok:true,data:{activated:true,staffId:result.staffId,schoolId:result.schoolId}});
      } catch(error) {
        await auth.deleteUser(created.uid).catch(()=>{});
        throw error;
      }
    }
    if(action==='login') {
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertSameOrigin(req);
      const idToken=String(req.body?.idToken||''), schoolCode=String(req.body?.schoolCode||'').trim().toUpperCase();
      if(!idToken||idToken.length>12000||!schoolCode)return res.status(400).json({ok:false,message:'Enter your School Code and sign-in details.'});
      const auth=getFirebaseAdminAuth(), decoded=await auth.verifyIdToken(idToken,true);
      const authTime=Number(decoded.auth_time)*1000;
      if(!Number.isFinite(authTime)||Date.now()-authTime>5*60*1000||decoded.email_verified!==true||decoded.niwSchoolAdmin===true||decoded.niwStaff!==true||!decoded.niwSchoolId) {
        return res.status(403).json({ok:false,message:'This account is not authorised for staff access.'});
      }
      const membership=await callCentralAppsScript('getSchoolStaffMembership',{
        firebaseUid:decoded.uid||decoded.sub,schoolId:String(decoded.niwSchoolId)
      },systemActor());
      if(membership.schoolCode.toUpperCase()!==schoolCode||
         membership.email.toLowerCase()!==String(decoded.email||'').toLowerCase()) {
        return res.status(403).json({ok:false,message:'The School Code does not match this staff account.'});
      }
      const session=await auth.createSessionCookie(idToken,{expiresIn:SESSION_SECONDS*1000});
      setStaffCookies(req,res,session,randomBytes(32).toString('base64url'));
      return res.status(200).json({ok:true,user:{uid:decoded.uid||decoded.sub,email:membership.email,
        schoolId:membership.schoolId,schoolCode:membership.schoolCode,schoolName:membership.schoolName,
        userId:membership.userId,staffId:membership.staffId,roles:membership.roles}});
    }
    if(action==='session') {
      if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      const user=await verifyStaffSession(req);
      return res.status(200).json({ok:true,user});
    }
    if(action==='attendance-context') {
      if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      const user=await verifyStaffSession(req);
      const data=await callCentralAppsScript('getSchoolStaffAttendanceContext',{
        firebaseUid:user.uid,schoolId:user.schoolId
      },systemActor());
      if(data.staffId!==user.staffId||data.schoolId!==user.schoolId) {
        const e=new Error('Staff attendance scope could not be verified.');e.statusCode=403;throw e;
      }
      return res.status(200).json({ok:true,data});
    }
    if(action==='attendance-register') {
      if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      const user=await verifyStaffSession(req);
      const assignmentId=String(req.query?.assignmentId||'');
      if(!assignmentId||assignmentId.length>120)return res.status(400).json({ok:false,message:'Select an assigned class.'});
      const data=await callCentralAppsScript('getSchoolStaffAttendanceRegister',{
        firebaseUid:user.uid,schoolId:user.schoolId,assignmentId
      },systemActor());
      if(data.staffId!==user.staffId||data.schoolId!==user.schoolId) {
        const e=new Error('Staff attendance scope could not be verified.');e.statusCode=403;throw e;
      }
      return res.status(200).json({ok:true,data});
    }
    if(action==='attendance-submit') {
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertStaffCsrf(req);
      const user=await verifyStaffSession(req);
      const submission=req.body?.submission||{};
      const data=await callCentralAppsScript('submitSchoolStaffAttendance',{
        firebaseUid:user.uid,schoolId:user.schoolId,submission
      },systemActor());
      if(!data.submissionId||data.submissionStatus!=='PENDING') {
        const e=new Error('Attendance submission could not be verified.');e.statusCode=502;throw e;
      }
      return res.status(201).json({ok:true,data});
    }
    if(action==='logout') {
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertStaffCsrf(req);clearStaffCookies(req,res);return res.status(200).json({ok:true});
    }
    return res.status(404).json({ok:false,message:'Staff account action not found.'});
  } catch(error) {
    if(action==='session'&&(error.statusCode===401||error.statusCode===403))clearStaffCookies(req,res);
    const status=error.statusCode||(error.code==='FIREBASE_NOT_CONFIGURED'?503:400);
    console.error('School staff request failed',{action,code:error.code||'UNCLASSIFIED_ERROR',statusCode:status});
    return res.status(status).json({ok:false,message:status>=500?'The staff account service is temporarily unavailable. Please try again later.':error.message||'The request could not be completed.'});
  }
};
