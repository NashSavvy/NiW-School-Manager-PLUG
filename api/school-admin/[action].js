const { createHash } = require('node:crypto');
const { getFirebaseAdminAuth } = require('../../server/firebase/admin');
const { callCentralAppsScript } = require('../../server/central/apps-script-proxy');

function tokenHash(token) {
  return createHash('sha256').update(String(token),'utf8').digest('hex');
}
function systemActor() {
  return { uid:'niw-school-activation-service', email:'niwtechnologies@gmail.com', role:'NIW_SYSTEM' };
}

module.exports = async function schoolAdminActivation(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const action=String(req.query?.action||'').toLowerCase();
  if(req.method!=='POST') {
    res.setHeader('Allow','POST');
    return res.status(405).json({ok:false,message:'Method not allowed.'});
  }
  try {
    const token=String(req.body?.token||'');
    if(!/^[A-Za-z0-9_-]{40,100}$/.test(token)) {
      return res.status(400).json({ok:false,message:'This invitation link is invalid or has expired.'});
    }
    const hash=tokenHash(token);
    if(action==='inspect') {
      const data=await callCentralAppsScript('inspectSchoolAdminInvitation',{tokenHash:hash},systemActor());
      return res.status(200).json({ok:true,data});
    }
    if(action==='activate') {
      const password=String(req.body?.password||'');
      if(password.length<12||password.length>128) {
        return res.status(400).json({ok:false,message:'Choose a password containing at least 12 characters.'});
      }
      const invite=await callCentralAppsScript('inspectSchoolAdminInvitation',{tokenHash:hash},systemActor());
      const auth=getFirebaseAdminAuth();
      let created;
      try {
        created=await auth.createUser({
          email:String(invite.email).toLowerCase(),
          password,
          emailVerified:true,
          disabled:false,
        });
      } catch(error) {
        if(error.code==='auth/email-already-exists') {
          return res.status(409).json({ok:false,message:'An account already exists for this email. Please contact NiW support to link it safely.'});
        }
        throw error;
      }
      try {
        await auth.setCustomUserClaims(created.uid,{niwSchoolAdmin:true,niwSchoolId:String(invite.schoolId||'')});
        const result=await callCentralAppsScript('completeSchoolAdminInvitation',{tokenHash:hash,firebaseUid:created.uid},systemActor());
        return res.status(200).json({ok:true,data:{activated:true,schoolId:result.schoolId,message:'Your school administrator account is active. You can now sign in.'}});
      } catch(error) {
        await auth.deleteUser(created.uid).catch(()=>{});
        throw error;
      }
    }
    return res.status(404).json({ok:false,message:'Activation action not found.'});
  } catch(error) {
    const status=error.statusCode||(
      error.code==='FIREBASE_NOT_CONFIGURED'?503:
      error.code==='auth/weak-password'?400:400
    );
    return res.status(status).json({
      ok:false,
      message:status>=500?'The activation service is temporarily unavailable. Please try again later.':
        error.message||'This invitation link is invalid or has expired.'
    });
  }
};
