import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';

type StaffOption={Staff_ID:string;Full_Name:string;Staff_Category:string;Staff_Status:string};
type ClassOption={Class_ID:string;Class_Name:string;Class_Code?:string;Education_Level?:string};
type YearOption={Academic_Year_ID:string;Academic_Year_Name:string;Start_Date:string;End_Date:string;Is_Current?:boolean};
type TermOption={Term_ID:string;Academic_Year_ID:string;Term_Name:string;Start_Date:string;End_Date:string};
type ManagementAssignment={
  Management_Assignment_ID:string;Staff_ID:string;Class_ID:string;Academic_Year_ID:string;Term_ID:string;
  Start_Date:string;End_Date:string;Assignment_Status:string;End_Reason?:string;Staff_Name?:string;
  Class_Name?:string;Academic_Year_Name?:string;Term_Name?:string;
};
type Props={staff:StaffOption[];classes:ClassOption[];academicYears:YearOption[];academicTerms:TermOption[];
  assignments:ManagementAssignment[];onRefresh:()=>Promise<unknown>};
type FormState={staffId:string;classId:string;academicYearId:string;termId:string;startDate:string;endDate:string;previousEndDate:string;reason:string};
function today(){return new Date().toISOString().slice(0,10);}
function previousDay(value:string){if(!value)return today();const date=new Date(value+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-1);return date.toISOString().slice(0,10);}
function nextDay(value:string){if(!value)return today();const date=new Date(value+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+1);return date.toISOString().slice(0,10);}
function csrf(){const item=document.cookie.split('; ').find(x=>x.startsWith('niw_school_csrf='));return item?decodeURIComponent(item.split('=').slice(1).join('=')):'';}
async function request(url:string,method:string,body:Record<string,unknown>){
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Niw-Csrf-Token':csrf()},body:JSON.stringify(body)});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true){if(response.status===401||response.status===403)window.location.assign('/login');throw new Error(payload.message||'The class-management operation could not be completed.');}
  return payload.data;
}
const blank:FormState={staffId:'',classId:'',academicYearId:'',termId:'',startDate:today(),endDate:'',previousEndDate:'',reason:''};

export default function ClassManagementPanel({staff,classes,academicYears,academicTerms,assignments,onRefresh}:Props){
  const [mode,setMode]=useState<'create'|'replace'|'end'|null>(null);
  const [selected,setSelected]=useState<ManagementAssignment|null>(null);
  const [form,setForm]=useState<FormState>(blank);
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState('');
  const activeStaff=useMemo(()=>staff.filter(x=>x.Staff_Category==='TEACHING'&&x.Staff_Status==='ACTIVE'),[staff]);
  const terms=academicTerms.filter(x=>x.Academic_Year_ID===form.academicYearId);
  function openCreate(){
    const year=academicYears.find(x=>x.Is_Current===true||String(x.Is_Current).toUpperCase()==='TRUE')||academicYears[0];
    setSelected(null);setForm({...blank,staffId:activeStaff[0]?.Staff_ID||'',classId:classes[0]?.Class_ID||'',academicYearId:year?.Academic_Year_ID||'',startDate:year?.Start_Date||today(),endDate:year?.End_Date||''});
    setFeedback('');setMode('create');
  }
  function openReplace(record:ManagementAssignment){
    setSelected(record);
    const newStart=record.Start_Date&&record.Start_Date>=today()?nextDay(record.Start_Date):today();
    const year=academicYears.find(x=>x.Academic_Year_ID===record.Academic_Year_ID);
    const term=academicTerms.find(x=>x.Term_ID===record.Term_ID);
    const periodEnd=term?.End_Date||year?.End_Date||record.End_Date;
    setForm({staffId:record.Staff_ID,classId:record.Class_ID,academicYearId:record.Academic_Year_ID,termId:record.Term_ID||'',
      startDate:newStart,endDate:record.End_Date&&record.End_Date>=newStart?record.End_Date:(periodEnd&&periodEnd>=newStart?periodEnd:newStart),
      previousEndDate:previousDay(newStart),reason:''});
    setFeedback('');setMode('replace');
  }
  function openEnd(record:ManagementAssignment){
    setSelected(record);setForm({...blank,endDate:record.Start_Date&&record.Start_Date>today()?record.Start_Date:today()});setFeedback('');setMode('end');
  }
  function close(){if(!saving){setMode(null);setSelected(null);}}
  function change<K extends keyof FormState>(key:K,value:FormState[K]){setForm(current=>({...current,[key]:value}));}
  async function submit(event:FormEvent){
    event.preventDefault();setSaving(true);setFeedback('');
    try{
      if(mode==='create'){
        await request('/api/school-admin/class-management-assign','POST',{staffId:form.staffId,classId:form.classId,academicYearId:form.academicYearId,termId:form.termId,startDate:form.startDate,endDate:form.endDate});
      }else if(mode==='replace'&&selected){
        await request('/api/school-admin/class-management-replace','PATCH',{assignmentId:selected.Management_Assignment_ID,staffId:form.staffId,classId:form.classId,academicYearId:form.academicYearId,termId:form.termId,startDate:form.startDate,newEndDate:form.endDate,endDate:form.previousEndDate,reason:form.reason});
      }else if(mode==='end'&&selected){
        await request('/api/school-admin/class-management-end','PATCH',{assignmentId:selected.Management_Assignment_ID,endDate:form.endDate,reason:form.reason});
      }
      await onRefresh();setMode(null);setSelected(null);setFeedback('');
    }catch(error){setFeedback(error instanceof Error?error.message:'The operation failed.');}
    finally{setSaving(false);}
  }
  return <section className="school-panel staff-class-management">
    <div className="school-panel-heading"><div><span className="school-eyebrow">STAFF MANAGEMENT / RESPONSIBILITIES</span><h2>Class Management</h2><p>Assign and manage class administration independently from subject teaching allocations.</p></div><button type="button" className="button button--primary" onClick={openCreate} disabled={!activeStaff.length||!classes.length||!academicYears.length}>Assign class manager</button></div>
    <div className="staff-management-note"><strong>Separate responsibilities</strong><span>A class manager may also teach subjects, but teaching allocations do not automatically make a staff member a class manager.</span></div>
    <div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Class</th><th>Class manager</th><th>Academic year</th><th>Term scope</th><th>Responsibility period</th><th>Status</th><th>Action</th></tr></thead><tbody>
      {assignments.map(record=><tr key={record.Management_Assignment_ID}><td><strong>{record.Class_Name||classes.find(x=>x.Class_ID===record.Class_ID)?.Class_Name||'Class unavailable'}</strong></td><td>{record.Staff_Name||staff.find(x=>x.Staff_ID===record.Staff_ID)?.Full_Name||'Staff unavailable'}</td><td>{record.Academic_Year_Name||academicYears.find(x=>x.Academic_Year_ID===record.Academic_Year_ID)?.Academic_Year_Name||'—'}</td><td>{record.Term_Name||(!record.Term_ID?'All Terms':'Term unavailable')}</td><td>{record.Start_Date||'—'}{record.End_Date?' to '+record.End_Date:''}</td><td><span className={'staff-status staff-status--'+record.Assignment_Status.toLowerCase()}>{record.Assignment_Status}</span></td><td>{['ACTIVE','SUSPENDED'].includes(record.Assignment_Status)?<div className="staff-management-actions"><button type="button" className="button button--outline button--small" onClick={()=>openReplace(record)}>Manage</button><button type="button" className="button button--outline button--small staff-management-end" onClick={()=>openEnd(record)}>End</button></div>:<span className="staff-overview-muted">{record.End_Reason||'History retained'}</span>}</td></tr>)}
      {!assignments.length&&<tr><td colSpan={7}><div className="school-module-empty"><strong>No class-management responsibilities yet</strong><p>Assign an active teaching staff member to an active class to begin.</p></div></td></tr>}
    </tbody></table></div>
    {mode&&<div className="learner-modal-backdrop staff-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)close();}}>
      <section className="learner-edit-modal staff-profile-modal school-panel" role="dialog" aria-modal="true" aria-labelledby="class-management-title">
        <div className="school-panel-heading"><div><span className="school-eyebrow">CLASS MANAGEMENT</span><h2 id="class-management-title">{mode==='create'?'Assign class manager':mode==='replace'?'Change responsibility':'End responsibility'}</h2><p>{mode==='replace'?'The existing record will be ended and a replacement record will preserve the history.':mode==='end'?'Ending a responsibility retains its record and audit history.':'Choose the staff member, class and academic period.'}</p></div><button type="button" className="button button--outline button--small" onClick={close} disabled={saving}>Close</button></div>
        <form className="staff-form-grid" onSubmit={submit}>
          {mode!=='end'?<>
            <label>Class manager *<select required value={form.staffId} onChange={event=>change('staffId',event.target.value)}><option value="">Select active teaching staff</option>{activeStaff.map(x=><option key={x.Staff_ID} value={x.Staff_ID}>{x.Full_Name} · {x.Staff_ID}</option>)}</select></label>
            <label>Class *<select required value={form.classId} onChange={event=>change('classId',event.target.value)}><option value="">Select active class</option>{classes.map(x=><option key={x.Class_ID} value={x.Class_ID}>{x.Class_Name}</option>)}</select></label>
            <label>Academic year *<select required value={form.academicYearId} onChange={event=>{const year=academicYears.find(x=>x.Academic_Year_ID===event.target.value);change('academicYearId',event.target.value);change('termId','');if(year){change('startDate',year.Start_Date||today());change('endDate',year.End_Date||'');}}}><option value="">Select academic year</option>{academicYears.map(x=><option key={x.Academic_Year_ID} value={x.Academic_Year_ID}>{x.Academic_Year_Name}</option>)}</select></label>
            <label>Term scope<select value={form.termId} onChange={event=>{const term=terms.find(x=>x.Term_ID===event.target.value);change('termId',event.target.value);if(term){change('startDate',term.Start_Date||form.startDate);change('endDate',term.End_Date||form.endDate);}else{const year=academicYears.find(x=>x.Academic_Year_ID===form.academicYearId);if(year){change('startDate',year.Start_Date||form.startDate);change('endDate',year.End_Date||form.endDate);}}}}><option value="">All Terms (academic year)</option>{terms.map(x=><option key={x.Term_ID} value={x.Term_ID}>{x.Term_Name}</option>)}</select></label>
            <label>New responsibility starts *<input type="date" required value={form.startDate} onChange={event=>change('startDate',event.target.value)}/></label>
            <label>New responsibility ends *<input type="date" required value={form.endDate} onChange={event=>change('endDate',event.target.value)}/></label>
            {mode==='replace'&&<><label>Previous responsibility ends *<input type="date" required value={form.previousEndDate} onChange={event=>change('previousEndDate',event.target.value)}/></label><label className="staff-wide">Reason for change *<input required maxLength={300} value={form.reason} onChange={event=>change('reason',event.target.value)} placeholder="Explain why this responsibility is changing"/></label></>}
          </>:<><label>Responsibility end date *<input type="date" required value={form.endDate} onChange={event=>change('endDate',event.target.value)}/></label><label className="staff-wide">Reason for ending *<input required maxLength={300} value={form.reason} onChange={event=>change('reason',event.target.value)} placeholder="Reason for ending this responsibility"/></label></>}
          {feedback&&<p className="staff-action-feedback is-error" role="alert">{feedback}</p>}
          <div className="staff-form-actions"><button type="submit" className="button button--primary" disabled={saving}>{saving?'Saving…':mode==='create'?'Save class manager':mode==='replace'?'Save replacement':'End responsibility'}</button><button type="button" className="button button--outline" onClick={close} disabled={saving}>Cancel</button></div>
        </form>
      </section>
    </div>}
  </section>;
}
