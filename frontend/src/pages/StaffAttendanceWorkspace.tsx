import { useEffect, useMemo, useState } from 'react';
import Brand from '../components/Brand';

type Assignment = {
  assignmentId: string; classId: string; className: string;
  academicYearId: string; academicYearName: string;
  termId: string; termName: string; startDate: string; endDate: string;
};
type AttendanceContext = {
  staffId: string; staffName: string; schoolId: string; schoolName: string;
  schoolCode: string; asOfDate: string; accessStatus: string;
  effectiveClassAssignments: Assignment[]; upcomingClassAssignments: Assignment[];
};
type RegisterLearner = { learnerId: string; admissionNumber: string; fullName: string };
type ReturnedEntry = {learnerId:string;status:string;reason:string;correctionFlag:boolean;correctionReason:string};
type RegisterData = {
  assignmentId: string; classId: string; className: string;
  academicYearName: string; termName: string; attendanceDate: string;
  session: string; attendanceReady?: boolean; attendanceBlockReason?: string;
  existingSubmission?: { submissionId: string; submissionStatus: string; recordedCount: number; unrecordedCount: number; reviewNotes?: string; parentSubmissionId?:string; revisionNumber?:number; entries?:ReturnedEntry[]; correctionLearnerIds?:string[] } | null; learners: RegisterLearner[];
};
type Mark = '' | 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';
type SubmitResult = {
  submissionId: string; submissionStatus: string;
  learnerCount: number; recordedCount: number; unrecordedCount: number;
};

function readCsrfCookie() {
  const entry = document.cookie.split('; ').find(value => value.startsWith('niw_staff_csrf='));
  return entry ? decodeURIComponent(entry.slice('niw_staff_csrf='.length)) : '';
}
function dateLabel(value: string) {
  if (!value) return 'Not specified';
  const date = new Date(value + 'T00:00:00Z');
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('en-GH', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
  }).format(date);
}

export default function StaffAttendanceWorkspace() {
  const [context,setContext]=useState<AttendanceContext|null>(null);
  const [assignmentId,setAssignmentId]=useState('');
  const [register,setRegister]=useState<RegisterData|null>(null);
  const [marks,setMarks]=useState<Record<string,Mark>>({});
  const [reasons,setReasons]=useState<Record<string,string>>({});
  const [correctionLearnerIds,setCorrectionLearnerIds]=useState<string[]>([]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const [registerBusy,setRegisterBusy]=useState(false);
  const [submitBusy,setSubmitBusy]=useState(false);
  const [submitted,setSubmitted]=useState<SubmitResult|null>(null);

  useEffect(()=>{
    let active=true;
    fetch('/api/school-staff/attendance-context',{credentials:'same-origin',cache:'no-store'})
      .then(async response=>{
        const payload=await response.json().catch(()=>({}));
        if(!response.ok||payload.ok!==true||!payload.data)throw new Error(payload.message||'Attendance access could not be verified.');
        if(active){
          const data=payload.data as AttendanceContext;
          setContext(data);
          if(data.effectiveClassAssignments.length)setAssignmentId(data.effectiveClassAssignments[0].assignmentId);
        }
      })
      .catch(cause=>{if(active)setError(cause instanceof Error?cause.message:'Unable to load your attendance access.');})
      .finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[]);

  useEffect(()=>{
    if(!assignmentId)return;
    let active=true;
    setRegisterBusy(true);setError('');setRegister(null);setMarks({});setReasons({});setCorrectionLearnerIds([]);setSubmitted(null);
    fetch('/api/school-staff/attendance-register?assignmentId='+encodeURIComponent(assignmentId),{
      credentials:'same-origin',cache:'no-store'
    }).then(async response=>{
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||payload.ok!==true||!payload.data)throw new Error(payload.message||'The daily learner register could not be loaded.');
      if(active){
        const data=payload.data as RegisterData;
        setRegister(data);
        if(data.existingSubmission?.submissionStatus==='RETURNED'){
          const previousEntries=data.existingSubmission.entries||[];
          setMarks(Object.fromEntries(previousEntries.filter(entry=>entry.status).map(entry=>[entry.learnerId,entry.status as Mark])));
          setReasons(Object.fromEntries(previousEntries.filter(entry=>entry.reason).map(entry=>[entry.learnerId,entry.reason])));
          setCorrectionLearnerIds(data.existingSubmission.correctionLearnerIds||[]);
        }
        if(data.existingSubmission&&data.existingSubmission.submissionStatus!=='RETURNED')setSubmitted({
          submissionId:data.existingSubmission.submissionId,
          submissionStatus:data.existingSubmission.submissionStatus,
          learnerCount:data.learners.length,
          recordedCount:data.existingSubmission.recordedCount,
          unrecordedCount:data.existingSubmission.unrecordedCount
        });
      }
    }).catch(cause=>{
      if(active)setError(cause instanceof Error?cause.message:'Unable to load the learner register.');
    }).finally(()=>{if(active)setRegisterBusy(false);});
    return ()=>{active=false;};
  },[assignmentId]);

  const markedCount=useMemo(()=>Object.values(marks).filter(Boolean).length,[marks]);
  const unrecordedCount=Math.max(0,(register?.learners.length||0)-markedCount);
  function setMark(learnerId:string,value:Mark){setMarks(current=>({...current,[learnerId]:value}));}
  function setReason(learnerId:string,value:string){setReasons(current=>({...current,[learnerId]:value}));}

  async function submitAttendance(){
    if(!register||!markedCount)return;
    if(!window.confirm((register.existingSubmission?.submissionStatus==='RETURNED'?'Resubmit the complete ':'Submit ')+register.learners.length+' learner register rows for '+register.className+'? '+markedCount+' will be marked and '+unrecordedCount+' will remain unrecorded. Unmarked learners will remain unrecorded.'))return;
    setSubmitBusy(true);setError('');
    try{
      const entries=register.learners.map(item=>({
        learnerId:item.learnerId,status:marks[item.learnerId]||'',reason:(reasons[item.learnerId]||'').trim()
      }));
      const response=await fetch('/api/school-staff/attendance-submit',{
        method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json','x-niw-csrf-token':readCsrfCookie()},
        body:JSON.stringify({submission:{assignmentId:register.assignmentId,entries}})
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||payload.ok!==true||!payload.data)throw new Error(payload.message||'Attendance could not be submitted.');
      setSubmitted(payload.data as SubmitResult);
    }catch(cause){
      setError(cause instanceof Error?cause.message:'Attendance submission failed. Please try again.');
    }finally{setSubmitBusy(false);}
  }

  async function logout(){
    const response=await fetch('/api/school-staff/logout',{method:'POST',credentials:'same-origin',
      headers:{'x-niw-csrf-token':readCsrfCookie()}});
    if(response.ok)window.location.assign('/staff/login');
    else setError('Sign out could not be completed. Refresh and try again.');
  }

  return <main className="entry-page staff-daily-page">
    <header className="entry-header"><Brand/><div className="staff-daily-header-actions"><a href="/staff">My workspace</a><button className="button button--outline" type="button" onClick={logout}>Sign out</button></div></header>
    <section className="entry-card staff-daily-card">
      <div className="entry-step-label">STAFF PORTAL · DAILY LEARNER ATTENDANCE</div>
      {busy?<div className="staff-daily-state" role="status">Verifying your identity and class responsibilities…</div>:
       error&&!context?<div className="form-notice form-notice--error" role="alert"><h1>Attendance access unavailable</h1><p>{error}</p><a href="/staff">Return to staff workspace</a></div>:
       context?<>
        <div className="staff-daily-heading"><div><h1>Daily learner register</h1><p>Welcome, {context.staffName}. Only your effective Class Manager assignments are available.</p></div><div className="staff-daily-date">{dateLabel(context.asOfDate)}</div></div>
        <div className="staff-daily-school">{context.schoolName} <span>·</span> {context.schoolCode} <span>·</span> Staff ID: {context.staffId}</div>
        {!context.effectiveClassAssignments.length?
          <div className="staff-daily-empty"><h2>No effective class responsibility</h2><p>Future assignments do not grant attendance access before their effective dates.</p></div>:
          <>
            <label className="staff-daily-field">Class responsibility
              <select value={assignmentId} onChange={event=>setAssignmentId(event.target.value)}>
                {context.effectiveClassAssignments.map(item=><option key={item.assignmentId} value={item.assignmentId}>{item.className} · {item.academicYearName} · {item.termName}</option>)}
              </select>
            </label>
            {registerBusy?<div className="staff-daily-state" role="status">Loading the class learner register…</div>:
             register?<>
              <div className="staff-daily-register-meta"><strong>{register.className}</strong><span>{register.academicYearName} · {register.termName}</span><span>{dateLabel(register.attendanceDate)}</span><span>{register.learners.length} learners</span></div>
              {submitted?
                <div className="staff-daily-success" role="status"><h2>Attendance submitted successfully</h2><p>Submission reference: <strong>{submitted.submissionId}</strong></p><p>{submitted.recordedCount} marked · {submitted.unrecordedCount} unrecorded.</p><strong>{submitted.submissionStatus==='APPROVED'?'Approved attendance record.':'Pending school review — these entries are not yet official attendance records.'}</strong></div>:
                <>
                 {register.existingSubmission?.submissionStatus==='RETURNED'&&<div className="staff-daily-error" role="status"><strong>Correction requested by school management</strong><p>{register.existingSubmission.reviewNotes||'Please review the learner marks and submit the corrected register.'}</p><small>Previous submission: {register.existingSubmission.submissionId} · Revision {Number(register.existingSubmission.revisionNumber||1)+1}</small><p>All previous marks and notes have been restored. Only flagged learner rows need editing; resubmit the complete class register.</p></div>}
                 <p className="staff-daily-guidance">{register.existingSubmission?.submissionStatus==='RETURNED'?'Review the flagged learner rows. Existing marks for all other learners are retained and will be included in the full-class resubmission.':'Select a status only for learners whose attendance you have verified. Leaving a learner blank keeps that learner unrecorded; the system will not mark them absent automatically.'}</p>
                 {register.learners.length?
                  <div className="staff-daily-table-wrap"><table className="staff-daily-table"><thead><tr><th>Learner</th><th>Admission no.</th><th>Attendance status</th><th>Note (optional)</th></tr></thead>
                    <tbody>{register.learners.map((learner,index)=>{
                      const isReturned=register.existingSubmission?.submissionStatus==='RETURNED';
                      const locked=isReturned&&correctionLearnerIds.length>0&&!correctionLearnerIds.includes(learner.learnerId);
                      const correction=register.existingSubmission?.entries?.find(entry=>entry.learnerId===learner.learnerId);
                      return <tr key={learner.learnerId} className={isReturned&&correctionLearnerIds.includes(learner.learnerId)?'staff-daily-correction-row':''}>
                        <td><span className="staff-daily-row-number">{index+1}</span>{learner.fullName}{isReturned&&correctionLearnerIds.includes(learner.learnerId)&&<small className="staff-daily-correction-label">Correction required</small>}</td>
                        <td>{learner.admissionNumber||'—'}</td>
                        <td><select aria-label={'Attendance status for '+learner.fullName} value={marks[learner.learnerId]||''} disabled={locked} onChange={event=>setMark(learner.learnerId,event.target.value as Mark)}><option value="">Not recorded</option><option value="PRESENT">Present</option><option value="LATE">Late</option><option value="ABSENT">Absent</option><option value="EXCUSED">Excused</option></select>{correction?.correctionReason&&<small className="staff-daily-correction-label">{correction.correctionReason}</small>}</td>
                        <td><input aria-label={'Optional note for '+learner.fullName} maxLength={500} disabled={locked} value={reasons[learner.learnerId]||''} onChange={event=>setReason(learner.learnerId,event.target.value)} placeholder="Optional note"/></td>
                      </tr>;
                    })}</tbody>
                  </table></div>:
                  <div className="staff-daily-empty"><h2>No active learners found</h2><p>There are no active learner records currently assigned to this class.</p></div>}
                 {!register.attendanceReady?<div className="form-notice form-notice--error staff-daily-calendar-notice" role="status"><strong>Attendance submission is paused</strong><p>{register.attendanceBlockReason||'The active academic term could not be verified. Contact the school administrator before submitting attendance.'}</p></div>:null}
                 <div className="staff-daily-submit-row"><div><strong>{markedCount} marked</strong><span>{unrecordedCount} unrecorded</span></div><button className="button button--primary" type="button" onClick={submitAttendance} disabled={!register.attendanceReady||!markedCount||submitBusy||!register.learners.length} aria-busy={submitBusy}>{submitBusy?<><span className="staff-workspace-button-spinner" aria-hidden="true"/>Submitting…</>:'Submit attendance'}</button></div>
                </>}
             </>:null}
          </>}
        {error&&context?<div className="form-notice form-notice--error" role="alert">{error}</div>:null}
       </>:null}
    </section>
    <footer className="staff-daily-footer">NiW School Manager PLUG · Your school, your private workspace</footer>
  </main>;
}
