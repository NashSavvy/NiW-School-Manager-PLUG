import { useEffect, useMemo, useState } from 'react';
import '../styles/school-workspace.css';

type StaffOption = { Staff_ID:string; Teacher_ID?:string; Full_Name:string; Staff_Category:string; Staff_Status:string };
type ClassOption = { Class_ID:string; Class_Name:string; Education_Level:string; Class_Status:string };
type SubjectOption = { Subject_ID:string; Subject_Name:string; Education_Level?:string; Applicable_Education_Levels?:string; Subject_Status:string };
type YearOption = { Academic_Year_ID:string; Academic_Year_Name:string; Start_Date:string; End_Date:string; Academic_Year_Status:string; Is_Current?:boolean };
type TermOption = { Term_ID:string; Academic_Year_ID:string; Term_Name:string; Start_Date:string; End_Date:string; Term_Status:string; Is_Current?:boolean };
type OfferingOption = { Class_Subject_ID:string; Class_ID:string; Subject_ID:string; Academic_Year_ID:string; Term_ID:string; Status:string };
type AssignmentOption = { Assignment_ID:string; Teacher_ID:string; Class_ID:string; Subject_ID:string; Assignment_Type:string; Academic_Year_ID:string; Term_ID:string; Assignment_Status:string; Start_Date:string; End_Date:string; Staff_Name:string; Class_Name:string; Subject_Name:string; Academic_Year_Name:string; Term_Name:string };
type ManagerOption = { Management_Assignment_ID:string; Staff_ID:string; Class_ID:string; Academic_Year_ID:string; Term_ID:string; Assignment_Status:string; Staff_Name:string };
type TeachingClassSelection = { Selection_ID:string; Staff_ID:string; Class_ID:string; Academic_Year_ID:string; Term_ID:string; Start_Date:string; End_Date:string; Selection_Status:string; Class_Name?:string };
type Workspace = { staff:StaffOption[]; classes:ClassOption[]; subjects:SubjectOption[]; academicYears:YearOption[]; academicTerms:TermOption[]; classSubjects:OfferingOption[]; assignments:AssignmentOption[]; classManagementAssignments:ManagerOption[]; teachingClassSelections:TeachingClassSelection[] };
type DraftRecord = { Draft_ID:string; Staff_ID:string; Draft_Status:string; Draft_Version:number; Confirmed_Count?:number };
type DraftItem = { Draft_Item_ID:string; Class_ID:string; Subject_ID:string; Assignment_Type:string; Academic_Year_ID:string; Term_ID:string; Start_Date:string; End_Date:string; Shared_Group_ID:string; Class_Name:string; Subject_Name:string; Academic_Year_Name:string; Term_Name:string };
type Feedback = { kind:'error'|'success'|'processing'; message:string };

function csrfToken(){
  const item=document.cookie.split('; ').find(x=>x.startsWith('niw_school_csrf='));
  return item?decodeURIComponent(item.split('=').slice(1).join('=')):'';
}
async function teachingApi(url:string,method='GET',body?:Record<string,unknown>){
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{...(body?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-Niw-Csrf-Token':csrfToken()}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true){
    if(response.status===401||response.status===403)window.location.assign('/login');
    throw new Error(payload.message||'The teaching allocation operation could not be completed.');
  }
  return payload.data;
}
function currentDate(){return new Date().toISOString().slice(0,10);}
function periodFor(years:YearOption[],terms:TermOption[],yearId:string,termId:string){
  const year=years.find(x=>x.Academic_Year_ID===yearId);
  const term=terms.find(x=>x.Term_ID===termId&&x.Academic_Year_ID===yearId);
  return {start:term?.Start_Date||year?.Start_Date||'',end:term?.End_Date||year?.End_Date||''};
}
function itemKey(item:{Class_ID:string;Subject_ID:string;Assignment_Type:string;Academic_Year_ID:string;Term_ID:string;Start_Date:string;End_Date:string;Shared_Group_ID:string}){
  return [item.Class_ID,item.Subject_ID,item.Assignment_Type,item.Academic_Year_ID,item.Term_ID,item.Start_Date,item.End_Date,item.Shared_Group_ID].join('|');
}

export default function TeachingAllocationPanel({initialStaffId='',onRefresh}:{initialStaffId?:string;onRefresh?:()=>void}){
  const [data,setData]=useState<Workspace>({staff:[],classes:[],subjects:[],academicYears:[],academicTerms:[],classSubjects:[],assignments:[],classManagementAssignments:[],teachingClassSelections:[]});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [draftLoading,setDraftLoading]=useState(false);
  const [feedback,setFeedback]=useState<Feedback|null>(null);
  const [staffId,setStaffId]=useState(initialStaffId);
  const [academicYearId,setAcademicYearId]=useState('');
  const [termId,setTermId]=useState('');
  const [assignmentType,setAssignmentType]=useState('SUBJECT_TEACHER');
  const [selectedClassIds,setSelectedClassIds]=useState<string[]>([]);
  const [subjectIdsByClass,setSubjectIdsByClass]=useState<Record<string,string[]>>({});
  const [startDate,setStartDate]=useState('');
  const [endDate,setEndDate]=useState('');
  const [sharedGroupId,setSharedGroupId]=useState('');
  const [draft,setDraft]=useState<DraftRecord|null>(null);
  const [draftItems,setDraftItems]=useState<DraftItem[]>([]);
  const [viewYearId,setViewYearId]=useState('');
  const [viewTermId,setViewTermId]=useState('');
  const [viewClassId,setViewClassId]=useState('');

  useEffect(()=>{setStaffId(initialStaffId);},[initialStaffId]);

  async function refreshWorkspace(){
    setLoading(true);
    try{
      const result=await teachingApi('/api/school-admin/staff') as Workspace;
      setData(result);
      const currentYear=result.academicYears.find(x=>x.Is_Current===true||String(x.Is_Current).toUpperCase()==='TRUE')||result.academicYears[0];
      const nextYear=academicYearId||currentYear?.Academic_Year_ID||'';
      setAcademicYearId(nextYear);
      setViewYearId(previous=>previous||nextYear);
      const currentTerm=result.academicTerms.find(x=>x.Academic_Year_ID===nextYear&&(x.Is_Current===true||String(x.Is_Current).toUpperCase()==='TRUE'));
      setTermId(previous=>previous||currentTerm?.Term_ID||'');
      setViewTermId(previous=>previous||currentTerm?.Term_ID||'');
      const period=periodFor(result.academicYears,result.academicTerms,nextYear,currentTerm?.Term_ID||'');
      setStartDate(previous=>previous||period.start);
    }catch(error){
      setFeedback({kind:'error',message:error instanceof Error?error.message:'Teaching allocation records could not be loaded.'});
    }finally{setLoading(false);}
  }
  useEffect(()=>{void refreshWorkspace();},[]);

  async function loadDraft(id:string){
    if(!id){setDraft(null);setDraftItems([]);return;}
    setDraftLoading(true);
    try{
      const result=await teachingApi('/api/school-admin/teaching-draft?staffId='+encodeURIComponent(id)) as {draft:DraftRecord|null;items:DraftItem[]};
      setDraft(result.draft||null);
      setDraftItems(result.items||[]);
      if(result.items?.length){
        const first=result.items[0];
        setAcademicYearId(first.Academic_Year_ID);
        setTermId(first.Term_ID||'');
        setStartDate(first.Start_Date||'');
        setEndDate('');
      }
    }catch(error){
      setFeedback({kind:'error',message:error instanceof Error?error.message:'The saved teaching draft could not be loaded.'});
      setDraft(null);setDraftItems([]);
    }finally{setDraftLoading(false);}
  }
  useEffect(()=>{if(staffId)void loadDraft(staffId);else{setDraft(null);setDraftItems([]);}},[staffId]);

  const eligibleTeachers=useMemo(()=>data.staff.filter(x=>x.Staff_Category==='TEACHING'&&x.Staff_Status==='ACTIVE'),[data.staff]);
  const termsForYear=data.academicTerms.filter(x=>x.Academic_Year_ID===academicYearId&&x.Term_Status==='ACTIVE');
  const classesForYear=data.classes.filter(x=>x.Class_Status==='ACTIVE');
  const activeAssignments=data.assignments.filter(x=>(x.Teacher_ID===((eligibleTeachers.find(s=>s.Staff_ID===staffId)?.Teacher_ID)||staffId))&&['ACTIVE','SUSPENDED'].includes(String(x.Assignment_Status).toUpperCase())&&['SUBJECT_TEACHER','ROTATIONAL_TEACHER'].includes(x.Assignment_Type));
  const selectedTeacher=eligibleTeachers.find(x=>x.Staff_ID===staffId);
  const period=periodFor(data.academicYears,data.academicTerms,academicYearId,termId);
  const periodTeachingAssignments=data.assignments.filter(x=>x.Teacher_ID===(selectedTeacher?.Teacher_ID||staffId)&&['ACTIVE','SUSPENDED'].includes(String(x.Assignment_Status).toUpperCase())&&['SUBJECT_TEACHER','ROTATIONAL_TEACHER'].includes(x.Assignment_Type)&&x.Academic_Year_ID===academicYearId&&(!termId||!x.Term_ID||x.Term_ID===termId)&&(!period.end||!x.Start_Date||x.Start_Date<=period.end)&&(!period.start||!x.End_Date||x.End_Date>=period.start));
  const existingTeachingClassIds=Array.from(new Set(periodTeachingAssignments.map(x=>x.Class_ID)));
  const preliminaryClassIds=Array.from(new Set((data.teachingClassSelections||[]).filter(x=>x.Staff_ID===staffId&&x.Academic_Year_ID===academicYearId&&String(x.Selection_Status||'ACTIVE').toUpperCase()==='ACTIVE'&&(!termId||!x.Term_ID||x.Term_ID===termId)&&(!period.end||!x.Start_Date||x.Start_Date<=period.end)&&(!period.start||!x.End_Date||x.End_Date>=period.start)).map(x=>x.Class_ID)));
  const lockedClassIds=Array.from(new Set([...existingTeachingClassIds,...preliminaryClassIds]));
  const allSelectedClassIds=Array.from(new Set([...lockedClassIds,...selectedClassIds]));
  useEffect(()=>{setSelectedClassIds([]);setSubjectIdsByClass({});},[staffId,academicYearId,termId]);

  function toggleClass(classId:string){
    if(lockedClassIds.includes(classId))return;
    setSelectedClassIds(current=>current.includes(classId)?current.filter(x=>x!==classId):[...current,classId]);
    setSubjectIdsByClass(current=>({...current,[classId]:current[classId]||[]}));
  }
  function toggleSubject(classId:string,subjectId:string){
    setSubjectIdsByClass(current=>{
      const selected=current[classId]||[];
      return {...current,[classId]:selected.includes(subjectId)?selected.filter(x=>x!==subjectId):[...selected,subjectId]};
    });
  }
  function offeringsFor(classId:string){
    return data.classSubjects.filter(x=>x.Class_ID===classId&&x.Academic_Year_ID===academicYearId&&x.Status==='ACTIVE'&&(!termId?!x.Term_ID:(!x.Term_ID||x.Term_ID===termId)));
  }
  async function persistDraft(nextItems:DraftItem[]){
    if(!staffId)throw new Error('Select an active teaching staff member first.');
    if(nextItems.length>60)throw new Error('A teacher draft cannot contain more than 60 class-subject allocations.');
    const assignments=nextItems.map(x=>({assignmentType:x.Assignment_Type,classId:x.Class_ID,subjectId:x.Subject_ID,academicYearId:x.Academic_Year_ID,termId:x.Term_ID,startDate:x.Start_Date,endDate:x.End_Date,sharedGroupId:x.Shared_Group_ID}));
    const result=await teachingApi('/api/school-admin/teaching-draft-save','POST',{staffId,expectedVersion:draft?.Draft_Version||0,assignments}) as {draft:DraftRecord;items:DraftItem[]};
    setDraft(result.draft);setDraftItems(result.items||[]);
    return result;
  }
  async function addSelectedToDraft(){
    if(!staffId||!selectedTeacher){setFeedback({kind:'error',message:'Select an active teaching staff member before adding allocations.'});return;}
    if(!allSelectedClassIds.length){setFeedback({kind:'error',message:'Select at least one class.'});return;}
    const additions:DraftItem[]=[];
    allSelectedClassIds.forEach(classId=>{
      (subjectIdsByClass[classId]||[]).forEach(subjectId=>{
        const cls=data.classes.find(x=>x.Class_ID===classId);
        const subject=data.subjects.find(x=>x.Subject_ID===subjectId);
        additions.push({
          Draft_Item_ID:'',Class_ID:classId,Subject_ID:subjectId,Assignment_Type:assignmentType,
          Academic_Year_ID:academicYearId,Term_ID:termId,Start_Date:startDate||period.start,
          End_Date:endDate,Shared_Group_ID:sharedGroupId.trim(),
          Class_Name:cls?.Class_Name||'',Subject_Name:subject?.Subject_Name||'',
          Academic_Year_Name:data.academicYears.find(x=>x.Academic_Year_ID===academicYearId)?.Academic_Year_Name||'',
          Term_Name:termsForYear.find(x=>x.Term_ID===termId)?.Term_Name||'All Terms'
        });
      });
    });
    if(!additions.length){setFeedback({kind:'error',message:'Choose at least one offered subject for the selected class or classes.'});return;}
    const merged=[...draftItems];
    const keys=new Set(merged.map(itemKey));
    additions.forEach(item=>{if(!keys.has(itemKey(item))){merged.push(item);keys.add(itemKey(item));}});
    if(merged.length===draftItems.length){setFeedback({kind:'error',message:'Those class-subject allocations are already in this draft.'});return;}
    setSaving(true);setFeedback({kind:'processing',message:'Saving the teacher’s allocation draft…'});
    try{
      const result=await persistDraft(merged);
      setFeedback({kind:'success',message:'Draft saved. '+result.items.length+' class-subject allocation(s) are awaiting review and confirmation.'});
      setSelectedClassIds([]);setSubjectIdsByClass({});setSharedGroupId('');setEndDate('');
    }catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'The teaching draft could not be saved.'});}
    finally{setSaving(false);}
  }
  async function removeDraftItem(itemId:string){
    const next=draftItems.filter(x=>x.Draft_Item_ID!==itemId);
    setSaving(true);setFeedback({kind:'processing',message:'Updating the saved draft…'});
    try{
      const result=await persistDraft(next);
      setFeedback({kind:'success',message:'Draft updated. '+result.items.length+' allocation(s) remain in the draft.'});
    }catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'The draft could not be updated.'});}
    finally{setSaving(false);}
  }
  async function confirmDraft(){
    if(!draft||!draftItems.length)return;
    const lines=draftItems.map(x=>(x.Class_Name||x.Class_ID)+' — '+(x.Subject_Name||x.Subject_ID)+' ('+x.Assignment_Type.replace(/_/g,' ')+') · '+(x.Academic_Year_Name||x.Academic_Year_ID)+' · '+(x.Term_Name||'All Terms'));
    const review='Teacher: '+(selectedTeacher?.Full_Name||staffId)+'\\n\\n'+lines.join('\\n')+'\\n\\nTotal: '+draftItems.length+' allocation(s).\\n\\nConfirm the complete batch?';
    if(!window.confirm(review))return;
    setSaving(true);setFeedback({kind:'processing',message:'Validating and confirming the complete teaching allocation batch…'});
    try{
      const result=await teachingApi('/api/school-admin/teaching-draft-confirm','POST',{draftId:draft.Draft_ID,expectedVersion:draft.Draft_Version}) as {createdCount:number};
      setDraft(null);setDraftItems([]);
      await refreshWorkspace();
      onRefresh?.();
      setFeedback({kind:'success',message:'Confirmed successfully. '+result.createdCount+' teaching allocation(s) are now active.'});
    }catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'The teaching allocation batch could not be confirmed. No partial allocation should be activated.'});}
    finally{setSaving(false);}
  }
  async function endAssignment(assignmentId:string){
    const reason=window.prompt('Enter the reason for ending this teaching permission:');
    if(!reason||!reason.trim())return;
    setSaving(true);setFeedback({kind:'processing',message:'Ending teaching permission…'});
    try{
      await teachingApi('/api/school-admin/teaching-assignment-end','PATCH',{assignmentId,endDate:currentDate(),reason:reason.trim()});
      await refreshWorkspace();
      setFeedback({kind:'success',message:'Teaching permission ended and its history retained.'});
    }catch(error){setFeedback({kind:'error',message:error instanceof Error?error.message:'The teaching permission could not be ended.'});}
    finally{setSaving(false);}
  }

  const viewClass=data.classes.find(x=>x.Class_ID===viewClassId);
  const viewAssignments=data.assignments.filter(x=>x.Academic_Year_ID===viewYearId&&(!viewTermId||!x.Term_ID||x.Term_ID===viewTermId)&&String(x.Assignment_Status).toUpperCase()==='ACTIVE'&&['SUBJECT_TEACHER','ROTATIONAL_TEACHER'].includes(x.Assignment_Type));
  const viewManagers=data.classManagementAssignments.filter(x=>x.Class_ID===viewClassId&&x.Academic_Year_ID===viewYearId&&(!viewTermId||!x.Term_ID||x.Term_ID===viewTermId)&&String(x.Assignment_Status).toUpperCase()==='ACTIVE');
  const viewOfferings=data.classSubjects.filter(x=>x.Class_ID===viewClassId&&x.Academic_Year_ID===viewYearId&&x.Status==='ACTIVE'&&(!viewTermId?!x.Term_ID:(!x.Term_ID||x.Term_ID===viewTermId)));
  const overviewRows=viewOfferings.map(offering=>({
    offering,
    subject:data.subjects.find(x=>x.Subject_ID===offering.Subject_ID),
    assignments:viewAssignments.filter(x=>x.Class_ID===viewClassId&&x.Subject_ID===offering.Subject_ID)
  }));
  const unassignedCount=overviewRows.filter(x=>x.assignments.length===0).length;

  return <div className="academic-setup teaching-allocation-workspace" id="staff-teaching-allocations">
    <section className="school-panel">
      <div className="school-panel-heading"><div><h2>Teaching Allocations</h2><p>Build one saved draft for each teacher, add all relevant classes and subjects, review the complete batch, then confirm it once.</p></div><span className="school-module-count">{data.assignments.filter(x=>x.Assignment_Status==='ACTIVE'&&['SUBJECT_TEACHER','ROTATIONAL_TEACHER'].includes(x.Assignment_Type)).length} active teaching permissions</span></div>
      {feedback&&<div className={'staff-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.kind==='processing'?'◌ ':feedback.kind==='success'?'✓ ':'! '}{feedback.message}</div>}
      {loading?<p className="learner-loading">Loading teaching allocation workspace…</p>:<>
        <div className="academic-form-grid">
          <label>Teacher / Staff ID<select required value={staffId} onChange={e=>setStaffId(e.target.value)}><option value="">Select active teaching staff</option>{eligibleTeachers.map(x=><option key={x.Staff_ID} value={x.Staff_ID}>{x.Full_Name} · {x.Staff_ID}</option>)}</select></label>
          <label>Academic year<select value={academicYearId} onChange={e=>{setAcademicYearId(e.target.value);setTermId('');setSelectedClassIds([]);setSubjectIdsByClass({});const p=periodFor(data.academicYears,data.academicTerms,e.target.value,'');setStartDate(p.start);setEndDate('');}}><option value="">Select academic year</option>{data.academicYears.map(x=><option key={x.Academic_Year_ID} value={x.Academic_Year_ID}>{x.Academic_Year_Name}</option>)}</select></label>
          <label>Term scope<select value={termId} onChange={e=>{setTermId(e.target.value);setSelectedClassIds([]);setSubjectIdsByClass({});const p=periodFor(data.academicYears,data.academicTerms,academicYearId,e.target.value);setStartDate(p.start);setEndDate('');}}><option value="">All Terms</option>{termsForYear.map(x=><option key={x.Term_ID} value={x.Term_ID}>{x.Term_Name}</option>)}</select></label>
          <label>Assignment type<select value={assignmentType} onChange={e=>setAssignmentType(e.target.value)}><option value="SUBJECT_TEACHER">Subject Teacher</option><option value="ROTATIONAL_TEACHER">Rotational Teacher</option></select></label>
          <label>Effective start date<input type="date" min={period.start||undefined} max={period.end||undefined} value={startDate} onChange={e=>setStartDate(e.target.value)}/></label>
          <label>Effective end date<input type="date" min={startDate||period.start||undefined} max={period.end||undefined} value={endDate} onChange={e=>setEndDate(e.target.value)}/></label>
          <label>Shared teaching group ID (optional)<input maxLength={100} value={sharedGroupId} onChange={e=>setSharedGroupId(e.target.value)} placeholder="Same ID for approved shared teaching"/></label>
        </div>
        <fieldset className="academic-level-options">
          <legend>Class selection</legend>
          <p className="staff-overview-muted">Classes selected during staff registration and classes with confirmed teaching allocations are automatically selected and locked. Select additional classes only where new teaching responsibilities are required.</p>
          <div className="academic-level-options__grid">{classesForYear.map(x=>{const confirmed=existingTeachingClassIds.includes(x.Class_ID);const preliminary=preliminaryClassIds.includes(x.Class_ID);const locked=confirmed||preliminary;return <label key={x.Class_ID}><input type="checkbox" checked={allSelectedClassIds.includes(x.Class_ID)} disabled={locked} onChange={()=>toggleClass(x.Class_ID)}/>{x.Class_Name}{preliminary&&<small>Selected during registration · locked</small>}{confirmed&&<small>Confirmed allocation · locked</small>}</label>;})}</div>
        </fieldset>
        {allSelectedClassIds.map(classId=>{
          const cls=data.classes.find(x=>x.Class_ID===classId);
          const offerings=offeringsFor(classId);
          return <fieldset className="academic-level-options" key={classId}>
            <legend>Applicable offered subjects · {cls?.Class_Name||classId}</legend>
            <div className="academic-level-options__grid">{offerings.map(offering=>{
              const subject=data.subjects.find(x=>x.Subject_ID===offering.Subject_ID);
              const alreadyAssigned=periodTeachingAssignments.some(x=>x.Class_ID===classId&&x.Subject_ID===offering.Subject_ID);
              return subject?<label key={subject.Subject_ID}><input type="checkbox" checked={(subjectIdsByClass[classId]||[]).includes(subject.Subject_ID)} disabled={alreadyAssigned} onChange={()=>toggleSubject(classId,subject.Subject_ID)}/>{subject.Subject_Name}{alreadyAssigned&&<small>Already assigned</small>}</label>:null;
            })}</div>
            {!offerings.length&&<small>No active subject offerings exist for this class and period. Configure the class-subject offering in Academics first.</small>}
          </fieldset>;
        })}
        <div className="academic-allocation-actions"><button type="button" className="button button--primary" disabled={saving||draftLoading||!staffId||!allSelectedClassIds.length} onClick={()=>void addSelectedToDraft()}>{saving?'Saving…':'Add selected subjects to draft'}</button><button type="button" className="button button--outline" disabled={saving} onClick={()=>{setSelectedClassIds([]);setSubjectIdsByClass({});setSharedGroupId('');}}>Clear selection</button></div>
        <div className="school-panel-heading"><div><h3>Saved teacher draft</h3><p>{draft?('Draft '+draft.Draft_ID+' · Version '+draft.Draft_Version):'Select a teacher and add class-subject allocations to create a persistent draft.'}</p></div><span className="school-module-count">{draftItems.length} draft item(s)</span></div>
        {draftLoading?<p className="learner-loading">Loading saved draft…</p>:draftItems.length?<div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Class</th><th>Subject</th><th>Type</th><th>Academic period</th><th>Effective dates</th><th>Action</th></tr></thead><tbody>{draftItems.map(x=><tr key={x.Draft_Item_ID}><td>{x.Class_Name||x.Class_ID}</td><td>{x.Subject_Name||x.Subject_ID}</td><td>{x.Assignment_Type==='ROTATIONAL_TEACHER'?'Rotational Teacher':'Subject Teacher'}</td><td>{x.Academic_Year_Name||x.Academic_Year_ID} · {x.Term_Name||'All Terms'}</td><td>{x.Start_Date}{x.End_Date?' to '+x.End_Date:''}</td><td><button type="button" className="button button--outline button--small" disabled={saving} onClick={()=>void removeDraftItem(x.Draft_Item_ID)}>Remove</button></td></tr>)}</tbody></table></div>:<div className="school-module-empty"><strong>No saved allocations in this draft yet.</strong><p>Add subjects for one or more classes. The draft remains inactive until the complete batch is confirmed.</p></div>}
        <div className="academic-allocation-actions"><span className="staff-overview-muted">Drafts do not activate permissions. Confirmation validates the entire batch before any active assignment is written.</span><button type="button" className="button button--primary" disabled={saving||draftLoading||!draft||!draftItems.length} onClick={()=>void confirmDraft()}>Review and confirm complete batch</button></div>
        <div className="school-panel-heading"><div><h3>Confirmed teaching allocation register</h3><p>Only confirmed teaching assignments appear here. Each subject permission is stored as its own record.</p></div></div>
        {!staffId?<p className="staff-overview-muted">Select a teacher to view their confirmed teaching allocations.</p>:<div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Class</th><th>Subject / responsibility</th><th>Academic period</th><th>Effective dates</th><th>Status</th><th>Action</th></tr></thead><tbody>{activeAssignments.map(x=><tr key={x.Assignment_ID}><td>{x.Class_Name||x.Class_ID}</td><td>{x.Assignment_Type==='ROTATIONAL_TEACHER'?'Rotational · ':''}{x.Subject_Name||x.Subject_ID}</td><td>{x.Academic_Year_Name} · {x.Term_Name||'All Terms'}</td><td>{x.Start_Date||'—'}{x.End_Date?' to '+x.End_Date:''}</td><td>{x.Assignment_Status}</td><td>{['ACTIVE','SUSPENDED'].includes(x.Assignment_Status)&&<button type="button" className="button button--outline button--small" disabled={saving} onClick={()=>void endAssignment(x.Assignment_ID)}>End permission</button>}</td></tr>)}{!activeAssignments.length&&<tr><td colSpan={6}>No confirmed teaching allocations for this teacher.</td></tr>}</tbody></table></div>}
        <div className="school-panel-heading"><div><h3>Class-centred allocation overview</h3><p>Review the approved class manager and subject coverage for an academic period.</p></div></div>
        <div className="academic-form-grid">
          <label>Academic year<select value={viewYearId} onChange={e=>{setViewYearId(e.target.value);setViewTermId('');setViewClassId('');}}><option value="">Select year</option>{data.academicYears.map(x=><option key={x.Academic_Year_ID} value={x.Academic_Year_ID}>{x.Academic_Year_Name}</option>)}</select></label>
          <label>Term<select value={viewTermId} onChange={e=>setViewTermId(e.target.value)}><option value="">All Terms</option>{data.academicTerms.filter(x=>x.Academic_Year_ID===viewYearId).map(x=><option key={x.Term_ID} value={x.Term_ID}>{x.Term_Name}</option>)}</select></label>
          <label>Class<select value={viewClassId} onChange={e=>setViewClassId(e.target.value)}><option value="">Select class</option>{data.classes.map(x=><option key={x.Class_ID} value={x.Class_ID}>{x.Class_Name}</option>)}</select></label>
        </div>
        {viewClass&&<><div className="academic-allocation-summary"><strong>{viewClass.Class_Name}</strong><span>Class manager: {viewManagers.map(x=>x.Staff_Name||x.Staff_ID).join(', ')||'Unassigned'}</span><span>Unassigned subjects: {unassignedCount} of {overviewRows.length}</span></div><div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Class</th><th>Class manager</th><th>Subject</th><th>Assigned teacher(s)</th><th>Status</th></tr></thead><tbody>{overviewRows.map(x=><tr key={x.offering.Class_Subject_ID}><td>{viewClass.Class_Name}</td><td>{viewManagers.map(y=>y.Staff_Name||y.Staff_ID).join(', ')||'Unassigned'}</td><td>{x.subject?.Subject_Name||x.offering.Subject_ID}</td><td>{x.assignments.map(y=>y.Staff_Name||y.Teacher_ID).join(', ')||'Unassigned'}</td><td>{x.assignments.length?'Assigned':'Unassigned'}</td></tr>)}{!overviewRows.length&&<tr><td colSpan={5}>No active subject offerings exist for this class and academic year.</td></tr>}</tbody></table></div></>}
      </>}
    </section>
  </div>;
}
