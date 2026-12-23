const { randomBytes } = require('node:crypto');
const { getFirebaseAdminAuth } = require('../../../server/firebase/admin');
const {
  SESSION_MAX_AGE_SECONDS, assertSameOrigin, assertCsrf, clearCentralCookies,
  setCentralSessionCookies, userFromClaims, verifyCentralSession,
} = require('../../../server/auth/central-session');

module.exports = async function centralAuthAction(req,res) {
  res.setHeader('Cache-Control','no-store');
  const action=String(req.query?.action||'').toLowerCase();
  try {
    if(action==='login') {
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertSameOrigin(req);
      const idToken=String(req.body?.idToken||'');
      if(!idToken||idToken.length>12000)return res.status(400).json({ok:false,message:'Sign in again and try once more.'});
      const auth=getFirebaseAdminAuth(), decoded=await auth.verifyIdToken(idToken,true);
      const authTime=Number(decoded.auth_time)*1000;
      if(!Number.isFinite(authTime)||Date.now()-authTime>5*60*1000)return res.status(401).json({ok:false,message:'Please sign in again before opening the NiW Control Centre.'});
      const user=userFromClaims(decoded);
      if(decoded.email_verified!==true)return res.status(403).json({ok:false,message:'Verify your email address before accessing the NiW Control Centre.'});
      if(!user)return res.status(403).json({ok:false,message:'This account has not been authorised as a NiW central administrator.'});
      const cookie=await auth.createSessionCookie(idToken,{expiresIn:SESSION_MAX_AGE_SECONDS*1000});
      setCentralSessionCookies(req,res,cookie,randomBytes(32).toString('base64url'));
      return res.status(200).json({ok:true,user:{uid:user.uid,email:user.email,displayName:user.displayName,role:user.role},expiresInSeconds:SESSION_MAX_AGE_SECONDS});
    }
    if(action==='session') {
      if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      const user=await verifyCentralSession(req);
      return res.status(200).json({ok:true,user:{uid:user.uid,email:user.email,displayName:user.displayName,role:user.role}});
    }
    if(action==='logout') {
      if(req.method!=='POST'){res.setHeader('Allow','POST');return res.status(405).json({ok:false,message:'Method not allowed.'});}
      assertCsrf(req); clearCentralCookies(req,res); return res.status(200).json({ok:true});
    }
    return res.status(404).json({ok:false,message:'Authentication action not found.'});
  } catch(error) {
    if(action==='session'&&(error.statusCode===401||error.statusCode===403))clearCentralCookies(req,res);
    return res.status(error.statusCode||(action==='login'?401:403)).json({ok:false,message:error.message||'Authentication request failed.'});
  }
};
