import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import '../styles/school-workspace.css';

type StaffRecord = {
  Staff_ID:string; First_Name:string; Middle_Name:string; Last_Name:string; Full_Name:string;
  Staff_Category:'TEACHING'|'NON_TEACHING'; Role:string; Department:string; Phone_Number:string;
  Email_Address:string; Residential_Address:string; Highest_Qualification:string;
  Professional_Qualification:string; Specialisation:string; Employment_Type:string;
  Employment_Start_Date:string; Employment_End_Date:string; Staff_Status:'ACTIVE'|'INACTIVE'|'ON_LEAVE';
  Teacher_ID:string; Assigned_Classes:string;
};
type ClassRecord = {Class_ID:string;Class_Name:string;Class_Code:string};
type SubjectRecord = {Subject_ID:string;Subject_Name:string;Subject_Code:string};
type YearRecord = {Academic_Year_ID:string;Academic_Year_Name:string;Is_Current:boolean|string};
type Assignment = {Assignment_ID:string;Teacher_ID:string;Class_ID:string;Subject_ID:string;Academic_Year_ID:string;Assignment_Type:string;Assignment_Status:string;Start_Date:string;End_Date:string;Staff_Name:string;Class_Name:string;Subject_Name:string;Academic_Year_Name:string};
type StatusHistory = {Status_History_ID:string;Staff_ID:string;Previous_Status:string;New_Status:string;Effective_Date:string;Reason:string;Created_At:string};
type FormState = {firstName:string;middleName:string;lastName:string;category:string;role:string;department:string;phone:string;email:string;address:string;highestQualification:string;professionalQualification:string;specialisation:string;employmentType:string;employmentStartDate:string;employmentEndDate:string};
type Feedback = {kind:'success'|'error';message:string};
const emptyForm:FormState={firstName:'',middleName:'',lastName:'',category:'TEACHING',role:'',department:'',phone:'',email:'',address:'',highestQualification:'',professionalQualification:'',specialisation:'',employmentType:'',employmentStartDate:'',employmentEndDate:''};
function csrf(){const item=document.cookie.split('; ').find(x=>x.startsWith('niw_school_csrf='));return item?decodeURIComponent(item.split('=').slice(1).join('=')):'';}
async function staffApi(url:string,method='GET',body?:Record<string,unknown>){
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{...(body?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-Niw-Csrf-Token':csrf()}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true){if(response.status===401||response.status===403)window.location.assign('/login');throw new Error(payload.message||'The staff operation could not be completed.');}
  return payload.data;
}
function dateToday(){return new Date().toISOString().slice(0,10);}
function csvCell(value:unknown){return '"'+String(value??'').replace(/"/g,'""')+'"';}

export default function StaffManagementPanel(){
  const [staff,setStaff]=useState<StaffRecord[]>([]);
  const [classes,setClasses]=useState<ClassRecord[]>([]);
  const [subjects,setSubjects]=useState<SubjectRecord[]>([]);
  const [years,setYears]=useState<YearRecord[]>([]);
  const [assignments,setAssignments]=useState<Assignment[]>([]);
  const [history,setHistory]=useState<StatusHistory[]>([]);
  const [summary,setSummary]=useState({total:0,activeTeachers:0,nonTeachingStaff:0,onLeave:0,inactive:0});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [showForm,setShowForm]=useState(false);
  const [form,setForm]=useState<FormState>(emptyForm);
  const [selected,setSelected]=useState<StaffRecord|null>(null);
  const [draft,setDraft]=useState<FormState>(emptyForm);
  const [status,setStatus]=useState('ACTIVE');
  const [effectiveDate,setEffectiveDate]=useState(dateToday());
  const [statusReason,setStatusReason]=useState('');
  const [assignmentClass,setAssignmentClass]=useState('');
  const [assignmentSubject,setAssignmentSubject]=useState('');
  const [assignmentYear,setAssignmentYear]=useState('');
  const [assignmentStart,setAssignmentStart]=useState(dateToday());
  const [search,setSearch]=useState('');
  const [categoryFilter,setCategoryFilter]=useState('ALL');
  const [statusFilter,setStatusFilter]=useState('ALL');
  const [feedback,setFeedback]=useState<Feedback|null>(null);

  async function load(){
    setLoading(true);
    try{
      const data=await staffApi('/api/school-admin/staff');
      setStaff(data.staff||[]);setClasses(data.classes||[]);setSubjects(data.subjects||[]);setYears(data.academicYears||[]);
      setAssignments(data.assignments||[]);setHistory(data.statusHistory||[]);setSummary(data.summary||{total:0,activeTeachers:0,nonTeachingStaff:0,onLeave:0,inactive:0});
    }catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'Could not load staff records.'});}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{if(!feedback)return;const timer=window.setTimeout(()=>setFeedback(null),6000);return()=>window.clearTimeout(timer);},[feedback]);

  const filtered=useMemo(()=>staff.filter(x=>{
    const q=search.trim().toLowerCase();
    const matches=!q||[x.Full_Name,x.Staff_ID,x.Role,x.Department,x.Email_Address,x.Phone_Number,x.Assigned_Classes].some(v=>String(v||'').toLowerCase().includes(q));
    return matches&&(categoryFilter==='ALL'||x.Staff_Category===categoryFilter)&&(statusFilter==='ALL'||x.Staff_Status===statusFilter);
  }),[staff,search,categoryFilter,statusFilter]);

  function setFormValue<K extends keyof FormState>(key:K,value:FormState[K]){setForm(current=>({...current,[key]:value}));}
  function openProfile(record:StaffRecord){
    setSelected(record);setDraft({firstName:record.First_Name||'',middleName:record.Middle_Name||'',lastName:record.Last_Name||'',category:record.Staff_Category,role:record.Role||'',department:record.Department||'',phone:record.Phone_Number||'',email:record.Email_Address||'',address:record.Residential_Address||'',highestQualification:record.Highest_Qualification||'',professionalQualification:record.Professional_Qualification||'',specialisation:record.Specialisation||'',employmentType:record.Employment_Type||'',employmentStartDate:record.Employment_Start_Date||'',employmentEndDate:record.Employment_End_Date||''});
    setStatus(record.Staff_Status);setEffectiveDate(dateToday());setStatusReason('');setAssignmentClass('');setAssignmentSubject('');setAssignmentYear(years.find(y=>y.Is_Current===true||String(y.Is_Current).toUpperCase()==='TRUE')?.Academic_Year_ID||years[0]?.Academic_Year_ID||'');setAssignmentStart(dateToday());
  }
  async function register(event:FormEvent){
    event.preventDefault();setSaving(true);
    try{await staffApi('/api/school-admin/staff-register','POST',{staff:form});setForm(emptyForm);setShowForm(false);setFeedback({kind:'success',message:'Staff profile created and permanent Staff ID generated.'});await load();}
    catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'Staff registration failed.'});}
    finally{setSaving(false);}
  }
  async function saveProfile(event:FormEvent){
    event.preventDefault();if(!selected)return;setSaving(true);
    try{await staffApi('/api/school-admin/staff-profile','PATCH',{staffId:selected.Staff_ID,staff:draft});setFeedback({kind:'success',message:'Staff profile updated.'});await load();const fresh=(await staffApi('/api/school-admin/staff')).staff.find((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID);if(fresh)openProfile(fresh);}
    catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'Profile update failed.'});}
    finally{setSaving(false);}
  }
  async function changeStatus(event:FormEvent){
    event.preventDefault();if(!selected)return;if(!statusReason.trim()){setFeedback({kind:'error',message:'Provide a reason for the status change.'});return;}setSaving(true);
    try{await staffApi('/api/school-admin/staff-status','PATCH',{staffId:selected.Staff_ID,status,effectiveDate,reason:statusReason});setFeedback({kind:'success',message:'Staff status updated and history recorded.'});await load();const fresh=(await staffApi('/api/school-admin/staff')).staff.find((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID);if(fresh)openProfile(fresh);}
    catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'Status update failed.'});}
    finally{setSaving(false);}
  }
  async function addAssignment(event:FormEvent){
    event.preventDefault();if(!selected)return;setSaving(true);
    try{await staffApi('/api/school-admin/staff-assignment','POST',{staffId:selected.Staff_ID,classId:assignmentClass,subjectId:assignmentSubject,academicYearId:assignmentYear,startDate:assignmentStart});setFeedback({kind:'success',message:'Teaching assignment saved.'});await load();}
    catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'Assignment could not be saved.'});}
    finally{setSaving(false);}
  }
  async function endAssignment(id:string){
    if(!window.confirm('End this teaching assignment? The historical record will be retained.'))return;setSaving(true);
    try{await staffApi('/api/school-admin/staff-assignment-status','PATCH',{assignmentId:id,endDate:dateToday()});setFeedback({kind:'success',message:'Teaching assignment ended.'});await load();}
    catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'Assignment could not be ended.'});}
    finally{setSaving(false);}
  }
  function exportCsv(){
    const rows=[['Staff ID','Staff name','Category','Role','Department','Phone','Email','Assigned classes','Status'],...filtered.map(x=>[x.Staff_ID,x.Full_Name,x.Staff_Category,x.Role,x.Department,x.Phone_Number,x.Email_Address,x.Assigned_Classes,x.Staff_Status])];
    const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='niw-staff-register.csv';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const selectedAssignments=selected?assignments.filter(x=>x.Teacher_ID===selected.Staff_ID):[];
  const selectedHistory=selected?history.filter(x=>x.Staff_ID===selected.Staff_ID).sort((a,b)=>String(b.Created_At).localeCompare(String(a.Created_At))):[];

  return <div className="staff-workspace">
    <div className="school-module-breadcrumb"><a href="/school">Dashboard</a><span>/</span><span>Staff Management</span></div>
    <section className="school-module-heading"><div><span className="school-eyebrow">SCHOOL MANAGEMENT / STAFF</span><h1>Staff Management</h1><p>Manage teaching and non-teaching staff, employment profiles, teaching assignments and staff status history.</p></div><button type="button" className="button button--primary" onClick={()=>{setShowForm(v=>!v);setForm(emptyForm);}} disabled={saving}>{showForm?'Close registration':'Add staff member'}</button></section>
    {feedback&&<div className={'staff-feedback '+(feedback.kind==='error'?'is-error':'is-success')} role="status">{feedback.message}</div>}
    <section className="school-module-stat-grid" aria-label="Staff summary">
      {[['Total staff',summary.total],['Active teachers',summary.activeTeachers],['Non-teaching staff',summary.nonTeachingStaff],['On leave',summary.onLeave],['Inactive staff',summary.inactive]].map(([label,value])=><article className="school-module-stat" key={String(label)}><small>{label}</small><strong>{Number(value).toLocaleString('en-GH')}</strong><span>From the school staff register</span></article>)}
    </section>
    {showForm&&<section className="school-panel"><div className="school-panel-heading"><div><h2>Register staff member</h2><p>A permanent Staff ID is generated by the system after successful registration.</p></div></div>
      <form className="staff-form-grid" onSubmit={register}>
        <label>First name *<input required maxLength={80} value={form.firstName} onChange={e=>setFormValue('firstName',e.target.value)}/></label>
        <label>Middle name<input maxLength={80} value={form.middleName} onChange={e=>setFormValue('middleName',e.target.value)}/></label>
        <label>Last name *<input required maxLength={80} value={form.lastName} onChange={e=>setFormValue('lastName',e.target.value)}/></label>
        <label>Staff category *<select required value={form.category} onChange={e=>setFormValue('category',e.target.value)}><option value="TEACHING">Teaching staff</option><option value="NON_TEACHING">Non-teaching staff</option></select></label>
        <label>Role / designation *<input required maxLength={100} placeholder="e.g. Class Teacher, Administrator" value={form.role} onChange={e=>setFormValue('role',e.target.value)}/></label>
        <label>Department<input maxLength={100} placeholder="e.g. Academic, Administration" value={form.department} onChange={e=>setFormValue('department',e.target.value)}/></label>
        <label>Phone number<input type="tel" maxLength={40} value={form.phone} onChange={e=>setFormValue('phone',e.target.value)}/></label>
        <label>Email address<input type="email" maxLength={160} value={form.email} onChange={e=>setFormValue('email',e.target.value)}/></label>
        <label>Highest qualification<input maxLength={120} value={form.highestQualification} onChange={e=>setFormValue('highestQualification',e.target.value)}/></label>
        <label>Professional qualification<input maxLength={160} value={form.professionalQualification} onChange={e=>setFormValue('professionalQualification',e.target.value)}/></label>
        <label>Specialisation<input maxLength={160} value={form.specialisation} onChange={e=>setFormValue('specialisation',e.target.value)}/></label>
        <label>Employment type<select value={form.employmentType} onChange={e=>setFormValue('employmentType',e.target.value)}><option value="">Select if known</option><option>Permanent</option><option>Contract</option><option>Part-time</option><option>Temporary</option><option>Volunteer</option></select></label>
        <label>Employment start date<input type="date" value={form.employmentStartDate} onChange={e=>setFormValue('employmentStartDate',e.target.value)}/></label>
        <label>Employment end date<input type="date" value={form.employmentEndDate} onChange={e=>setFormValue('employmentEndDate',e.target.value)}/></label>
        <label className="staff-wide">Residential address<textarea rows={2} maxLength={300} value={form.address} onChange={e=>setFormValue('address',e.target.value)}/></label>
        <div className="staff-form-actions"><button className="button button--primary" type="submit" disabled={saving}>{saving?'Saving…':'Save staff profile'}</button><button className="button button--outline" type="button" onClick={()=>setShowForm(false)} disabled={saving}>Cancel</button></div>
      </form>
    </section>}
    <section className="school-panel school-module-records">
      <div className="school-panel-heading"><div><h2>Staff register</h2><p>Permanent staff records for this school. Teaching assignments are linked to the existing academic teacher register.</p></div><button type="button" className="button button--outline button--small" onClick={exportCsv}>Export CSV</button></div>
      <div className="staff-toolbar"><input type="search" placeholder="Search name, Staff ID, role, phone or email" value={search} onChange={e=>setSearch(e.target.value)}/><select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="ALL">All categories</option><option value="TEACHING">Teaching</option><option value="NON_TEACHING">Non-teaching</option></select><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="INACTIVE">Inactive</option></select></div>
      {loading?<p className="learner-loading">Loading staff records…</p>:<div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Staff ID</th><th>Staff name</th><th>Staff category</th><th>Role</th><th>Assigned classes</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {filtered.map(x=><tr key={x.Staff_ID}><td><strong>{x.Staff_ID}</strong></td><td>{x.Full_Name}</td><td>{x.Staff_Category==='TEACHING'?'Teaching':'Non-teaching'}</td><td>{x.Role}</td><td>{x.Assigned_Classes||'—'}</td><td><span className={'staff-status staff-status--'+x.Staff_Status.toLowerCase()}>{x.Staff_Status==='ON_LEAVE'?'On leave':x.Staff_Status}</span></td><td><button type="button" className="button button--outline button--small" onClick={()=>openProfile(x)}>Manage</button></td></tr>)}
        {!filtered.length&&<tr><td colSpan={7}><div className="school-module-empty"><strong>{staff.length?'No staff match these filters':'No staff records yet'}</strong><p>{staff.length?'Change the search or filters.':'Use Add staff member to create the first school staff profile.'}</p></div></td></tr>}
      </tbody></table></div>}
    </section>
    {selected&&<div className="learner-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setSelected(null);}}>
      <section className="learner-edit-modal staff-profile-modal school-panel" role="dialog" aria-modal="true" aria-labelledby="staff-profile-title">
        <div className="school-panel-heading"><div><h2 id="staff-profile-title">{selected.Full_Name}</h2><p>{selected.Staff_ID} · {selected.Staff_Category==='TEACHING'?'Teaching staff':'Non-teaching staff'}</p></div><button type="button" className="button button--outline button--small" onClick={()=>setSelected(null)} disabled={saving}>Close</button></div>
        <form className="staff-form-grid" onSubmit={saveProfile}>
          <label>First name *<input required value={draft.firstName} onChange={e=>setDraft(v=>({...v,firstName:e.target.value}))}/></label>
          <label>Middle name<input value={draft.middleName} onChange={e=>setDraft(v=>({...v,middleName:e.target.value}))}/></label>
          <label>Last name *<input required value={draft.lastName} onChange={e=>setDraft(v=>({...v,lastName:e.target.value}))}/></label>
          <label>Role / designation *<input required value={draft.role} onChange={e=>setDraft(v=>({...v,role:e.target.value}))}/></label>
          <label>Department<input value={draft.department} onChange={e=>setDraft(v=>({...v,department:e.target.value}))}/></label>
          <label>Phone number<input type="tel" value={draft.phone} onChange={e=>setDraft(v=>({...v,phone:e.target.value}))}/></label>
          <label>Email address<input type="email" value={draft.email} onChange={e=>setDraft(v=>({...v,email:e.target.value}))}/></label>
          <label>Highest qualification<input value={draft.highestQualification} onChange={e=>setDraft(v=>({...v,highestQualification:e.target.value}))}/></label>
          <label>Professional qualification<input value={draft.professionalQualification} onChange={e=>setDraft(v=>({...v,professionalQualification:e.target.value}))}/></label>
          <label>Specialisation<input value={draft.specialisation} onChange={e=>setDraft(v=>({...v,specialisation:e.target.value}))}/></label>
          <label>Employment type<select value={draft.employmentType} onChange={e=>setDraft(v=>({...v,employmentType:e.target.value}))}><option value="">Not specified</option><option>Permanent</option><option>Contract</option><option>Part-time</option><option>Temporary</option><option>Volunteer</option></select></label>
          <label>Employment start<input type="date" value={draft.employmentStartDate} onChange={e=>setDraft(v=>({...v,employmentStartDate:e.target.value}))}/></label>
          <label>Employment end<input type="date" value={draft.employmentEndDate} onChange={e=>setDraft(v=>({...v,employmentEndDate:e.target.value}))}/></label>
          <label className="staff-wide">Residential address<textarea rows={2} value={draft.address} onChange={e=>setDraft(v=>({...v,address:e.target.value}))}/></label>
          <div className="staff-form-actions"><button type="submit" className="button button--primary" disabled={saving}>{saving?'Saving…':'Save profile changes'}</button></div>
        </form>
        <div className="staff-section-divider"><h3>Staff status and history</h3><p>Changes are recorded with an effective date and reason. Staff records are never deleted through this control.</p></div>
        <form className="staff-inline-form" onSubmit={changeStatus}>
          <label>New status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="INACTIVE">Inactive</option></select></label>
          <label>Effective date<input type="date" required value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)}/></label>
          <label className="staff-reason">Reason<input required maxLength={300} value={statusReason} onChange={e=>setStatusReason(e.target.value)} placeholder="Reason for this status change"/></label>
          <button type="submit" className="button button--outline" disabled={saving||status===selected.Staff_Status}>Update status</button>
        </form>
        <div className="staff-history-list">{selectedHistory.length?selectedHistory.map(x=><div key={x.Status_History_ID}><strong>{x.Previous_Status} → {x.New_Status}</strong><span>{x.Effective_Date} · {x.Reason}</span></div>):<p>No status changes recorded.</p>}</div>
        {selected.Staff_Category==='TEACHING'&&<><div className="staff-section-divider"><h3>Class and subject assignments</h3><p>Assignments are saved in the existing Teacher_Assignments register for use by academic workflows.</p></div>
          <form className="staff-inline-form" onSubmit={addAssignment}>
            <label>Academic year<select required value={assignmentYear} onChange={e=>setAssignmentYear(e.target.value)}><option value="">Select year</option>{years.map(y=><option key={y.Academic_Year_ID} value={y.Academic_Year_ID}>{y.Academic_Year_Name}</option>)}</select></label>
            <label>Class<select required value={assignmentClass} onChange={e=>setAssignmentClass(e.target.value)}><option value="">Select class</option>{classes.map(c=><option key={c.Class_ID} value={c.Class_ID}>{c.Class_Name}</option>)}</select></label>
            <label>Subject (optional)<select value={assignmentSubject} onChange={e=>setAssignmentSubject(e.target.value)}><option value="">Class teacher / general class assignment</option>{subjects.map(x=><option key={x.Subject_ID} value={x.Subject_ID}>{x.Subject_Name}</option>)}</select></label>
            <label>Start date<input type="date" required value={assignmentStart} onChange={e=>setAssignmentStart(e.target.value)}/></label>
            <button type="submit" className="button button--primary" disabled={saving||selected.Staff_Status!=='ACTIVE'}>Add assignment</button>
          </form>
          <div className="staff-assignment-list">{selectedAssignments.map(x=><div key={x.Assignment_ID}><div><strong>{x.Class_Name||'Class unavailable'}{x.Subject_Name?' · '+x.Subject_Name:' · Class teacher'}</strong><span>{x.Academic_Year_Name} · {x.Assignment_Status}</span></div>{x.Assignment_Status==='ACTIVE'&&<button type="button" className="button button--outline button--small" onClick={()=>void endAssignment(x.Assignment_ID)} disabled={saving}>End assignment</button>}</div>)}{!selectedAssignments.length&&<p>No teaching assignments recorded.</p>}</div>
        </>}
      </section>
    </div>}
  </div>;
}
