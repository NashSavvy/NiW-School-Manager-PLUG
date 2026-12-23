import { useEffect, useState } from 'react';
import Brand from '../components/Brand';

type SchoolUser={email:string;schoolId:string;schoolCode:string;schoolName:string;userId:string;roleId:string};
function readCookie(name:string){
  const part=document.cookie.split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='));
  if(!part)return '';
  try{return decodeURIComponent(part.slice(name.length+1));}catch{return part.slice(name.length+1);}
}
export default function SchoolWorkspaceHome(){
  const [user,setUser]=useState<SchoolUser|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    fetch('/api/school-admin/session',{credentials:'same-origin',cache:'no-store'})
      .then(async response=>{const payload=await response.json();if(!response.ok||payload.ok!==true)throw new Error(payload.message||'Please sign in again.');if(active)setUser(payload.user as SchoolUser);})
      .catch(cause=>{if(active){setError(cause instanceof Error?cause.message:'Your school session could not be verified.');window.location.assign('/login');}})
      .finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[]);
  async function logout(){
    await fetch('/api/school-admin/logout',{method:'POST',credentials:'same-origin',headers:{'X-Niw-Csrf-Token':readCookie('niw_school_csrf')}});
    window.location.assign('/login');
  }
  return <main className="entry-page">
    <header className="entry-header"><Brand/><button type="button" className="button button--outline button--small" onClick={()=>void logout()}>Sign out</button></header>
    <section className="entry-card">
      {loading?<p>Verifying your school session…</p>:error?<div className="form-notice form-notice--error">{error}</div>:user&&<>
        <div className="entry-step-label">SCHOOL WORKSPACE</div>
        <h1>{user.schoolName}</h1>
        <p className="entry-intro">Your school administrator session is active.</p>
        <div className="detail-field-grid">
          <div><small>School Code</small><strong>{user.schoolCode}</strong></div>
          <div><small>School ID</small><strong>{user.schoolId}</strong></div>
          <div><small>Administrator</small><strong>{user.email}</strong></div>
          <div><small>Account role</small><strong>School Administrator</strong></div>
        </div>
        <div className="notice-panel"><span>i</span><p><b>Secure access confirmed.</b><br/>Your identity and active school membership were verified against the central registry and your school's user and role records. School management modules will appear here as they are connected.</p></div>
      </>}
    </section>
  </main>;
}
