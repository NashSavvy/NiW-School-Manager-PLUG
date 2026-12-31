import { useEffect, useMemo, useState } from 'react';
import ClassManagerControlPanel from '../components/ClassManagerControlPanel';
import '../styles/school-workspace.css';

type AttendanceView = 'oversight' | 'managers' | 'staff' | 'calendar' | 'reports' | 'settings';
type Submission = {
  submissionId:string; classId:string; className:string; academicYearId:string; termId:string;
  attendanceDate:string; session:string; status:string; submittedBy:string; submittedByName:string;
  submittedAt:string; reviewedBy:string; reviewedAt:string; reviewNotes:string;
  learnerCount:number; recordedCount:number; unrecordedCount:number;
  counts:{PRESENT:number;LATE:number;ABSENT:number;EXCUSED:number};
};
type Entry = {learnerId:string;fullName:string;admissionNumber:string;status:string;reason:string;correctionFlag?:boolean;correctionReason?:string};
type ReviewData = {submissions:Submission[];selected:(Submission&{entries:Entry[]})|null;summary:{pending:number;approved:number;returned:number}};
type Feedback = {kind:'success'|'error';message:string};

const VIEWS:{id:AttendanceView;label:string;description:string}[]=[
  {id:'oversight',label:'Learner oversight',description:'Class registers and review'},
  {id:'managers',label:'Class Manager control',description:'Assign, change and withdraw'},
  {id:'staff',label:'Staff attendance',description:'Staff presence monitoring'},
  {id:'calendar',label:'School-day calendar',description:'Open days and closures'},
  {id:'reports',label:'Attendance reports',description:'Summaries and trends'},
  {id:'settings',label:'Attendance settings',description:'Rules and permissions'}
];
function csrf(){const item=document.cookie.split('; ').find(x=>x.startsWith('niw_school_csrf='));return item?decodeURIComponent(item.split('=').slice(1).join('=')):'';}
async function attendanceApi(url:string,method='GET',body?:Record<string,unknown>){
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{...(body?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-Niw-Csrf-Token':csrf()}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true){if(response.status===401||response.status===403)window.location.assign('/login');throw new Error(payload.message||'Attendance review could not be completed.');}
  return payload.data;
}
function Stat({label,value,detail}:{label:string;value:string|number;detail:string}){return <article className="attendance-stat"><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>;}
function dateLabel(value:string){if(!value)return '—';const d=new Date(value+'T00:00:00');return Number.isNaN(d.getTime())?value:d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});}
function timeLabel(value:string){if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?value:d.toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'});}

export default function AttendanceManagementPanel(){
  const [activeView,setActiveView]=useState<AttendanceView>('oversight');
  const [data,setData]=useState<ReviewData>({submissions:[],selected:null,summary:{pending:0,approved:0,returned:0}});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [selectedId,setSelectedId]=useState('');
  const [statusFilter,setStatusFilter]=useState('PENDING');
  const [search,setSearch]=useState('');
  const [decision,setDecision]=useState<'APPROVE'|'RETURN'|null>(null);
  const [reason,setReason]=useState('');
  const [correctionItems,setCorrectionItems]=useState<Record<string,string>>({});
  const [feedback,setFeedback]=useState<Feedback|null>(null);

  async function load(id=selectedId){
    setLoading(true);
    try{
      const query=id?'?submissionId='+encodeURIComponent(id):'';
      const result=await attendanceApi('/api/school-admin/attendance-review'+query) as ReviewData;
      setData(result);setSelectedId(result.selected?.submissionId||'');
      if(result.selected)setCorrectionItems(Object.fromEntries(result.selected.entries.filter(entry=>entry.correctionFlag).map(entry=>[entry.learnerId,entry.correctionReason||''])));
    }catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'Please refresh and try again.'});}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load('');},[]);
  const filtered=useMemo(()=>data.submissions.filter(x=>{
    const status=statusFilter==='ALL'||x.status===statusFilter;
    const q=search.trim().toLowerCase();
    return status&&(!q||[x.className,x.submittedByName,x.submissionId,x.attendanceDate].some(v=>String(v||'').toLowerCase().includes(q)));
  }),[data.submissions,statusFilter,search]);

  async function decide(){
    if(!selectedId||!decision)return;
    if(decision==='RETURN'&&!reason.trim()){setFeedback({kind:'error',message:'Enter a reason before returning this register.'});return;}
    setSaving(true);
    try{
      const result=await attendanceApi('/api/school-admin/attendance-review-decision','POST',{
        submissionId:selectedId,decision,reason:reason.trim(),
        correctionItems:decision==='RETURN'?Object.entries(correctionItems).filter(([learnerId])=>data.selected?.entries.some(entry=>entry.learnerId===learnerId)).map(([learnerId,learnerReason])=>({learnerId,reason:learnerReason.trim()})):[]
      });
      setFeedback({kind:'success',message:decision==='APPROVE'?String(result.officialRecordsCreated)+' learner attendance entries approved and posted to the official register.':'Register returned to the Class Manager with your correction reason.'});
      setDecision(null);setReason('');setCorrectionItems({});await load('');
    }catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'The review action failed.'});}
    finally{setSaving(false);}
  }

  return <div className="attendance-workspace">
    <div className="school-module-breadcrumb"><a href="/school">Dashboard</a><span>/</span><span>Attendance Management</span></div>
    <section className="school-module-heading attendance-heading"><div><span className="school-eyebrow">SCHOOL MANAGEMENT / ATTENDANCE</span><h1>Attendance Management</h1><p>Review staff-submitted learner registers and approve verified attendance for official school records.</p></div></section>
    {feedback&&<div className={feedback.kind==='success'?'school-module-notice':'school-module-notice attendance-review-error'} role="status">{feedback.message}<button type="button" onClick={()=>setFeedback(null)} aria-label="Dismiss">×</button></div>}
    <section className="attendance-stat-grid" aria-label="Attendance review overview">
      <Stat label="Awaiting review" value={data.summary.pending} detail="Submitted by Class Managers"/>
      <Stat label="Approved registers" value={data.summary.approved} detail="Posted to official attendance"/>
      <Stat label="Returned for correction" value={data.summary.returned} detail="Requires staff follow-up"/>
      <Stat label="Registers received" value={data.submissions.length} detail="All submission statuses"/>
    </section>
    <nav className="attendance-view-tabs" aria-label="Attendance administration sections">{VIEWS.map(v=><button type="button" key={v.id} className={activeView===v.id?'attendance-view-tab is-active':'attendance-view-tab'} aria-pressed={activeView===v.id} onClick={()=>setActiveView(v.id)}><strong>{v.label}</strong><small>{v.description}</small></button>)}</nav>
    {activeView==='oversight'&&<section className="school-panel attendance-section">
      <div className="school-panel-heading"><div><h2>Learner attendance review</h2><p>Inspect the submitted learner marks before approving the official register or returning it for correction.</p></div><span className="school-module-count">{filtered.length} registers</span></div>
      <div className="attendance-filter-panel"><div className="attendance-filter-grid">
        <label>Review status<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="PENDING">Awaiting review</option><option value="RETURNED">Returned</option><option value="APPROVED">Approved</option><option value="ALL">All statuses</option></select></label>
        <label>Search<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Class, staff or submission ID"/></label>
      </div></div>
      {loading?<div className="attendance-calendar-empty" role="status" aria-busy="true">Loading attendance submissions…</div>:filtered.length===0?<div className="attendance-empty"><strong>No submissions in this view</strong><p>New staff submissions will appear here automatically after refresh.</p><button type="button" className="button button--outline button--small" onClick={()=>void load('')}>Refresh</button></div>:
      <div className="attendance-table-wrap"><table className="attendance-table"><thead><tr>{['Date','Class','Class Manager','Marked','Unrecorded','Present','Late','Absent','Excused','Status','Action'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
        {filtered.map(x=><tr key={x.submissionId}><td>{dateLabel(x.attendanceDate)}</td><td>{x.className}</td><td>{x.submittedByName}</td><td>{x.recordedCount}</td><td>{x.unrecordedCount}</td><td>{x.counts.PRESENT}</td><td>{x.counts.LATE}</td><td>{x.counts.ABSENT}</td><td>{x.counts.EXCUSED}</td><td><span className="attendance-connection-state">{x.status==='PENDING'?'Pending school review':x.status}</span></td><td><button type="button" className="button button--outline button--small" onClick={()=>{setSelectedId(x.submissionId);void load(x.submissionId);}}>Review</button></td></tr>)}
      </tbody></table></div>}
      {data.selected&&<div className="attendance-review-detail">
        <div className="school-panel-heading"><div><h3>Submission details — {data.selected.className}</h3><p>{dateLabel(data.selected.attendanceDate)} · {data.selected.session} · Submitted by {data.selected.submittedByName} · {timeLabel(data.selected.submittedAt)}</p></div><span className="attendance-connection-state">{data.selected.status}</span></div>
        <div className="attendance-report-grid">
          <article><span>Present</span><strong>{data.selected.counts.PRESENT}</strong></article><article><span>Late</span><strong>{data.selected.counts.LATE}</strong></article><article><span>Absent</span><strong>{data.selected.counts.ABSENT}</strong></article><article><span>Excused</span><strong>{data.selected.counts.EXCUSED}</strong></article>
        </div>
        <div className="attendance-table-wrap"><table className="attendance-table"><thead><tr><th>Learner</th><th>Learner ID</th><th>Status</th><th>Reason / note</th></tr></thead><tbody>{data.selected.entries.map(e=><tr key={e.learnerId} className={e.correctionFlag?'attendance-correction-row':''}><td>{e.fullName}</td><td>{e.learnerId}</td><td>{e.status||'Not recorded'}</td><td>{e.reason||'—'}{e.correctionFlag&&<small className="attendance-correction-note">Correction flagged: {e.correctionReason||'Review required'}</small>}</td></tr>)}</tbody></table></div>
        <p className="attendance-audit-note">Unrecorded learners: <strong>{data.selected.unrecordedCount}</strong>. They remain unrecorded and are not automatically marked absent.</p>
        {data.selected.status==='PENDING'&&<div className="attendance-register-actions"><button type="button" className="button button--primary button--small" disabled={saving} onClick={()=>{setDecision('APPROVE');setReason('');}}>Approve attendance</button><button type="button" className="button button--outline button--small" disabled={saving} onClick={()=>{setDecision('RETURN');setReason('');setCorrectionItems({});}}>Return for correction</button></div>}
        {data.selected.status==='RETURNED'&&<p className="attendance-audit-note">Correction requested: {data.selected.reviewNotes}</p>}
        {data.selected.status==='APPROVED'&&<p className="attendance-audit-note">Approved at {timeLabel(data.selected.reviewedAt)}. {data.selected.reviewNotes}</p>}
      </div>}
      {decision&&<div className="attendance-review-decision" role="dialog" aria-modal="true" aria-labelledby="attendance-decision-title"><div className="school-panel"><h3 id="attendance-decision-title">{decision==='APPROVE'?'Approve official attendance?':'Return register for correction?'}</h3><p>{decision==='APPROVE'?'This will post the marked learner entries to Attendance_Records. This action is protected against duplicate approval.':'The Class Manager will receive the full class register with previous marks restored. Only flagged learners need correction; the complete class register must be resubmitted.'}</p>{decision==='RETURN'&&<>
          <label>Overall correction reason<textarea value={reason} onChange={e=>setReason(e.target.value)} rows={3} maxLength={1000} placeholder="Explain what must be corrected" required/></label>
          <div className="attendance-correction-picker"><strong>Flag specific learners (optional)</strong><p>Select learners whose entries need attention. Their previous marks remain visible to the Class Manager.</p>
            <div className="attendance-correction-picker-list">{data.selected?.entries.map(entry=><label key={entry.learnerId} className="attendance-correction-option">
              <input type="checkbox" checked={Object.prototype.hasOwnProperty.call(correctionItems,entry.learnerId)} onChange={event=>setCorrectionItems(current=>{const next={...current};if(event.target.checked)next[entry.learnerId]='';else delete next[entry.learnerId];return next;})}/>
              <span><b>{entry.fullName}</b><small>{entry.status||'Not recorded'} · {entry.learnerId}</small></span>
              {Object.prototype.hasOwnProperty.call(correctionItems,entry.learnerId)&&<input aria-label={'Correction note for '+entry.fullName} value={correctionItems[entry.learnerId]} maxLength={500} placeholder="Learner-specific correction (optional)" onChange={event=>setCorrectionItems(current=>({...current,[entry.learnerId]:event.target.value}))}/>}
            </label>)}</div>
          </div>
        </>}{decision==='APPROVE'&&<label>Optional review note<textarea value={reason} onChange={e=>setReason(e.target.value)} rows={2} maxLength={1000} placeholder="Add a review note (optional)"/></label>}<div className="attendance-register-actions"><button type="button" className="button button--primary button--small" disabled={saving} onClick={()=>void decide()}>{saving?'Processing…':decision==='APPROVE'?'Confirm approval':'Confirm return'}</button><button type="button" className="button button--outline button--small" disabled={saving} onClick={()=>setDecision(null)}>Cancel</button></div></div></div>}
    </section>}
    {activeView==='managers'&&<ClassManagerControlPanel/>}
    {activeView==='staff'&&<section className="school-panel attendance-section"><div className="school-panel-heading"><div><h2>Staff attendance monitoring</h2><p>Staff presence is separate from learner attendance.</p></div></div><p>Staff attendance monitoring will be connected in a later stage.</p></section>}
    {activeView==='calendar'&&<section className="school-panel attendance-section"><h2>School-day calendar</h2><p>Only confirmed instructional days will contribute to attendance denominators. Calendar management remains a later stage.</p></section>}
    {activeView==='reports'&&<section className="school-panel attendance-section"><h2>Attendance reports</h2><p>Approved records are now written to the official attendance ledger. Present and Late count as attended; Absent and Excused remain separately identifiable. Learner and class reporting will use the permanent Learner ID and the Number Attended / Total School Attendance Days measure.</p></section>}
    {activeView==='settings'&&<section className="school-panel attendance-section"><h2>Attendance settings</h2><p>Attendance policy configuration remains a later stage.</p></section>}
  </div>;
}
