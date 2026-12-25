import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import '../styles/school-workspace.css';

type StaffRecord = {
  Staff_ID:string; First_Name:string; Middle_Name:string; Last_Name:string; Full_Name:string;
  Staff_Category:'TEACHING'|'NON_TEACHING'; Role:string; Department:string; Phone_Number:string;
  Email_Address:string; Residential_Address:string; Highest_Qualification:string;
  Professional_Qualification:string; Specialisation:string; Employment_Type:string;
  Employment_Start_Date:string; Employment_End_Date:string; Staff_Status:'ACTIVE'|'INACTIVE'|'ON_LEAVE'|'SUSPENDED';
  Teacher_ID:string; Assigned_Classes:string;
};
type ClassRecord = {Class_ID:string;Class_Name:string;Class_Code:string;Education_Level:string};
type SubjectRecord = {Subject_ID:string;Subject_Name:string;Subject_Code:string;Education_Level:string};
type YearRecord = {Academic_Year_ID:string;Academic_Year_Name:string;Start_Date:string;End_Date:string;Is_Current:boolean|string};
type TermRecord = {Term_ID:string;Academic_Year_ID:string;Term_Name:string;Start_Date:string;End_Date:string};
type ClassSubjectRecord = {Class_Subject_ID:string;Class_ID:string;Subject_ID:string;Academic_Year_ID:string;Status:string;Class_Name:string;Subject_Name:string;Academic_Year_Name:string};
type AllocationSetup = {academicYearId:string;termIds:string[];classIds:string[];responsibilities:string[];subjectIdsByClass:Record<string,string[]>};
type ClassAssignmentDraft = {classId:string;staffId:string;assignmentType:'CLASS_TEACHER'|'SUBJECT_TEACHER';subjectId:string};
type Assignment = {Assignment_ID:string;Teacher_ID:string;Class_ID:string;Subject_ID:string;Assignment_Type:string;Academic_Year_ID:string;Term_ID:string;Assignment_Status:string;Start_Date:string;End_Date:string;Staff_Name:string;Class_Name:string;Subject_Name:string;Academic_Year_Name:string;Term_Name:string};
type StatusHistory = {Status_History_ID:string;Staff_ID:string;Previous_Status:string;New_Status:string;Effective_Date:string;Reason:string;Created_At:string};
type FormState = {firstName:string;middleName:string;lastName:string;category:string;role:string;department:string;phone:string;email:string;address:string;highestQualification:string;professionalQualification:string;specialisation:string;employmentType:string;employmentStartDate:string;employmentEndDate:string};
type Feedback = {kind:'processing'|'success'|'error';message:string;scope:'general'|'register'|'profile'|'status'|'assignment'|'delete'};
const emptyForm:FormState={firstName:'',middleName:'',lastName:'',category:'TEACHING',role:'',department:'',phone:'',email:'',address:'',highestQualification:'',professionalQualification:'',specialisation:'',employmentType:'',employmentStartDate:'',employmentEndDate:''};
const STAFF_ROLE_OPTIONS={
  TEACHING:['Headteacher','Assistant Headteacher','Class Teacher','Subject Teacher','Rotational Teacher','Early Childhood Educator','Teaching Assistant','Special Education Needs Teacher','Guidance and Counselling Teacher','Other'],
  NON_TEACHING:['School Administrator','Administrative Assistant','Admissions Officer','Accountant','Accounts Officer','Human Resource Officer','Secretary','Librarian','ICT Officer','Laboratory Technician','School Nurse','Guidance Counsellor','Transport Officer','Driver','Security Officer','Cleaner','Catering Staff','Maintenance Officer','Other']
};
const DEPARTMENT_OPTIONS=['Academic','School Administration','Admissions and Records','Finance and Accounts','Human Resources','Information and Communication Technology','Library and Learning Resources','Guidance and Counselling','Student Affairs','Health and Safety','Transport','Catering','Operations and Facilities','Security','Other'];
const HIGHEST_QUALIFICATION_OPTIONS=['WASSCE / SSCE','Certificate','Diploma','Diploma in Basic Education','Higher National Diploma (HND)','Bachelor’s Degree','Postgraduate Diploma','Master’s Degree','Master of Philosophy (MPhil)','Doctor of Philosophy (PhD)','Other'];
const PROFESSIONAL_QUALIFICATION_OPTIONS=['Teachers’ Certificate A','Diploma in Basic Education (DBE)','Bachelor of Education (B.Ed.)','Postgraduate Diploma in Education (PGDE)','Master of Education (M.Ed.)','National Teaching Council Professional Teacher Licence','Chartered Accountant','Human Resource Certification','ICT Professional Certification','Other'];
const SPECIALISATION_OPTIONS=['Early Childhood Education','Primary Education','Junior High School Education','Educational Leadership and Management','Curriculum and Instruction','Special Education','Mathematics','English Language','Science','Social Studies','Religious and Moral Education','Computing / ICT','Ghanaian Language','French','Creative Arts','Career Technology','Guidance and Counselling','Accounting and Finance','Human Resource Management','Library and Information Science','Other'];
const PRESCHOOL_SUBJECTS=['Penmanship','Numeracy','Language and Literacy','Our World & Our People','Creative Arts'];
const PRIMARY_SUBJECTS=['Mathematics','English Language','Science','Religious & Moral Education','History','Computing','Our World & Our People','Creative Arts','Ghanaian Language','French','Physical Education'];
const JHS_SUBJECTS=['Mathematics','English Language','Science','Social Studies','Religious & Moral Education','Computing','Creative Arts & Design','Career Technology','Ghanaian Language','French','Physical Education'];
function serializeStaffForm(form:FormState){return Object.fromEntries(Object.entries(form).map(([key,value])=>[key,String(value).startsWith('__OTHER__:')?String(value).slice(10):value]));}
function curriculumLevel(cls:ClassRecord){const value=(cls.Education_Level+' '+cls.Class_Name).toLowerCase();if(/preschool|pre-school|early childhood|creche|nursery|kindergarten|(^|[^a-z])kg([_ -]?\d)?($|[^a-z])/.test(value))return 'preschool';if(/jhs|junior high/.test(value))return 'jhs';return 'primary';}
function curriculumSubjectAllowed(cls:ClassRecord,name:string){const level=curriculumLevel(cls);const list=level==='preschool'?PRESCHOOL_SUBJECTS:level==='jhs'?JHS_SUBJECTS:PRIMARY_SUBJECTS;const normalise=(value:string)=>value.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,' ').trim();return list.some(item=>normalise(item)===normalise(name));}
function StaffChoiceField({label,value,options,onChange,required=false}:{label:string;value:string;options:string[];onChange:(value:string)=>void;required?:boolean}){
  const other=value.startsWith('__OTHER__:')||value==='Other'||Boolean(value&&!options.includes(value));
  const otherText=value.startsWith('__OTHER__:')?value.slice(10):value==='Other'?'':other?value:'';
  return <label>{label}<select required={required&&!other} value={other?'__OTHER__':value} onChange={event=>onChange(event.target.value==='__OTHER__'?'__OTHER__:':event.target.value)}><option value="">Select {label.toLowerCase()}</option>{options.filter(option=>option!=='Other').map(option=><option key={option} value={option}>{option}</option>)}<option value="__OTHER__">Other</option></select>{other&&<input required={required} maxLength={160} value={otherText} placeholder={'Specify '+label.toLowerCase()} aria-label={'Other '+label} onChange={event=>onChange('__OTHER__:'+event.target.value)}/>}</label>;
}
function csrf(){const item=document.cookie.split('; ').find(x=>x.startsWith('niw_school_csrf='));return item?decodeURIComponent(item.split('=').slice(1).join('=')):'';}
async function staffApi(url:string,method='GET',body?:Record<string,unknown>){
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{...(body?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-Niw-Csrf-Token':csrf()}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true){if(response.status===401||response.status===403)window.location.assign('/login');throw new Error(payload.message||'The staff operation could not be completed.');}
  return payload.data;
}
function termLabel(term:TermRecord){const name=String(term.Term_Name||'').toLowerCase();if(/first|1st|term *1/.test(name))return 'First Term';if(/second|2nd|term *2/.test(name))return 'Second Term';if(/third|3rd|term *3/.test(name))return 'Third Term';return term.Term_Name;}
function dateToday(){return new Date().toISOString().slice(0,10);}
function csvCell(value:unknown){return '"'+String(value??'').replace(/"/g,'""')+'"';}

export default function StaffManagementPanel(){
  const [staff,setStaff]=useState<StaffRecord[]>([]);
  const [classes,setClasses]=useState<ClassRecord[]>([]);
  const [subjects,setSubjects]=useState<SubjectRecord[]>([]);
  const [years,setYears]=useState<YearRecord[]>([]);
  const [terms,setTerms]=useState<TermRecord[]>([]);
  const [classSubjects,setClassSubjects]=useState<ClassSubjectRecord[]>([]);
  const [assignments,setAssignments]=useState<Assignment[]>([]);
  const [history,setHistory]=useState<StatusHistory[]>([]);
  const [summary,setSummary]=useState({total:0,activeTeachers:0,nonTeachingStaff:0,onLeave:0,inactive:0,suspended:0});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [showForm,setShowForm]=useState(false);
  const [form,setForm]=useState<FormState>(emptyForm);
  const [selected,setSelected]=useState<StaffRecord|null>(null);
  const [draft,setDraft]=useState<FormState>(emptyForm);
  const [status,setStatus]=useState('ACTIVE');
  const [effectiveDate,setEffectiveDate]=useState(dateToday());
  const [statusReason,setStatusReason]=useState('');
  const [search,setSearch]=useState('');
  const [categoryFilter,setCategoryFilter]=useState('ALL');
  const [statusFilter,setStatusFilter]=useState('ALL');
  const [classFilter,setClassFilter]=useState('ALL');
  const [allocationSetup,setAllocationSetup]=useState<AllocationSetup>({academicYearId:'',termIds:[''],classIds:[],responsibilities:[],subjectIdsByClass:{}});
  const [createdStaffId,setCreatedStaffId]=useState('');
  const [deleteReason,setDeleteReason]=useState('');
  const [allocationYear,setAllocationYear]=useState('');
  const [allocationTerm,setAllocationTerm]=useState('');
  const [allocationClass,setAllocationClass]=useState('ALL');
  const [classAssignmentDraft,setClassAssignmentDraft]=useState<ClassAssignmentDraft|null>(null);
  const [feedback,setFeedback]=useState<Feedback|null>(null);

  async function load(showLoading=true){
    if(showLoading)setLoading(true);
    try{
      const data=await staffApi('/api/school-admin/staff');
      setStaff(data.staff||[]);setClasses(data.classes||[]);setSubjects(data.subjects||[]);setYears(data.academicYears||[]);
      setTerms(data.academicTerms||[]);setClassSubjects(data.classSubjects||[]);
      setAssignments(data.assignments||[]);setHistory(data.statusHistory||[]);setSummary(data.summary||{total:0,activeTeachers:0,nonTeachingStaff:0,onLeave:0,inactive:0,suspended:0});
      return data;
    }catch(error){setFeedback({kind:'error',scope:'general',message:error instanceof Error?error.message:'Could not load staff records.'});return null;}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{if(!feedback||feedback.kind==='processing')return;const timer=window.setTimeout(()=>setFeedback(null),7000);return()=>window.clearTimeout(timer);},[feedback]);

  const filtered=useMemo(()=>staff.filter(x=>{
    const q=search.trim().toLowerCase();
    const matches=!q||[x.Full_Name,x.Staff_ID,x.Role,x.Department,x.Email_Address,x.Phone_Number,x.Assigned_Classes].some(v=>String(v||'').toLowerCase().includes(q));
    const inClass=classFilter==='ALL'||assignments.some(a=>a.Teacher_ID===(x.Teacher_ID||x.Staff_ID)&&a.Class_ID===classFilter&&a.Assignment_Status==='ACTIVE');
    return matches&&inClass&&(categoryFilter==='ALL'||x.Staff_Category===categoryFilter)&&(statusFilter==='ALL'||x.Staff_Status===statusFilter);
  }),[staff,search,categoryFilter,statusFilter,classFilter,assignments]);

  useEffect(()=>{
    if(allocationYear||!years.length)return;
    const current=years.find(y=>y.Is_Current===true||String(y.Is_Current).toUpperCase()==='TRUE')||years[0];
    setAllocationYear(current.Academic_Year_ID);
  },[allocationYear,years]);

  const classTeachingOverview=useMemo(()=>{
    const year=years.find(y=>y.Academic_Year_ID===allocationYear);
    if(!year)return [];
    const term=terms.find(t=>t.Term_ID===allocationTerm&&t.Academic_Year_ID===allocationYear);
    const periodStart=term?.Start_Date||year.Start_Date;
    const periodEnd=term?.End_Date||year.End_Date;
    const eligible=assignments.filter(a=>{
      if(a.Academic_Year_ID!==allocationYear||String(a.Assignment_Status).toUpperCase()!=='ACTIVE')return false;
      if(allocationTerm&&a.Term_ID&&a.Term_ID!==allocationTerm)return false;
      const start=a.Start_Date||periodStart;
      const end=a.End_Date||(a.Term_ID?(terms.find(t=>t.Term_ID===a.Term_ID)?.End_Date||year.End_Date):year.End_Date);
      return start<=periodEnd&&end>=periodStart;
    });
    return classes.filter(cls=>allocationClass==='ALL'||cls.Class_ID===allocationClass).map(cls=>{
      const classAssignments=eligible.filter(a=>a.Class_ID===cls.Class_ID);
      const classTeachers=classAssignments.filter(a=>a.Assignment_Type==='CLASS_TEACHER').map(a=>a.Staff_Name||a.Teacher_ID).filter((v,i,all)=>all.indexOf(v)===i);
      const offered=classSubjects.filter(x=>x.Class_ID===cls.Class_ID&&x.Academic_Year_ID===allocationYear&&String(x.Status).toUpperCase()==='ACTIVE'&&curriculumSubjectAllowed(cls,subjects.find(subject=>subject.Subject_ID===x.Subject_ID)?.Subject_Name||x.Subject_Name||''));
      // Include approved subject assignments even when an Academics class-subject offering
      // is missing, so existing teacher allocations remain visible in this overview.
      const assignedSubjectIds=classAssignments.filter(a=>(a.Assignment_Type==='SUBJECT_TEACHER'||a.Assignment_Type==='ROTATIONAL_TEACHER')&&a.Subject_ID).map(a=>a.Subject_ID);
      const subjectIds=[...new Set([...offered.map(x=>x.Subject_ID),...assignedSubjectIds])];
      const subjectRows=subjectIds.map(subjectId=>{
        const item=offered.find(x=>x.Subject_ID===subjectId);
        const subject=subjects.find(x=>x.Subject_ID===subjectId);
        const name=subject?.Subject_Name||item?.Subject_Name||subjectId;
        if(!curriculumSubjectAllowed(cls,name))return null;
        const assigned=classAssignments.filter(a=>(a.Assignment_Type==='SUBJECT_TEACHER'||a.Assignment_Type==='ROTATIONAL_TEACHER')&&a.Subject_ID===subjectId).map(a=>a.Staff_Name||a.Teacher_ID).filter((v,i,all)=>all.indexOf(v)===i);
        return {id:item?.Class_Subject_ID||('assigned-'+subjectId),subjectId,name,teachers:assigned};
      }).filter((x):x is {id:string;subjectId:string;name:string;teachers:string[]}=>Boolean(x));
      return {id:cls.Class_ID,name:cls.Class_Name,classTeachers,subjects:subjectRows,unassigned:subjectRows.filter(x=>!x.teachers.length).map(x=>x.name)};
    });
  },[years,terms,classes,subjects,classSubjects,assignments,allocationYear,allocationTerm,allocationClass]);

  function setFormValue<K extends keyof FormState>(key:K,value:FormState[K]){setForm(current=>({...current,[key]:value}));}
  function openProfile(record:StaffRecord){
    setSelected(record);setDraft({firstName:record.First_Name||'',middleName:record.Middle_Name||'',lastName:record.Last_Name||'',category:record.Staff_Category,role:record.Role||'',department:record.Department||'',phone:record.Phone_Number||'',email:record.Email_Address||'',address:record.Residential_Address||'',highestQualification:record.Highest_Qualification||'',professionalQualification:record.Professional_Qualification||'',specialisation:record.Specialisation||'',employmentType:record.Employment_Type||'',employmentStartDate:record.Employment_Start_Date||'',employmentEndDate:record.Employment_End_Date||''});
    setStatus(record.Staff_Status);setEffectiveDate(dateToday());setStatusReason('');
    const currentYear=years.find(y=>y.Is_Current===true||String(y.Is_Current).toUpperCase()==='TRUE')||years[0];
    setAllocationSetup({academicYearId:currentYear?.Academic_Year_ID||'',termIds:[''],classIds:[],responsibilities:[],subjectIdsByClass:{}});setDeleteReason('');
  }
  function defaultAllocationSetup():AllocationSetup{const y=years.find(x=>x.Is_Current===true||String(x.Is_Current).toUpperCase()==='TRUE')||years[0];return {academicYearId:y?.Academic_Year_ID||'',termIds:[''],classIds:[],responsibilities:[],subjectIdsByClass:{}};}
  function toggleValue(values:string[],value:string){return values.includes(value)?values.filter(x=>x!==value):[...values,value];}
  function toggleResponsibility(role:string){setAllocationSetup(v=>{let next=toggleValue(v.responsibilities,role);if(role==='SUBJECT_TEACHER'&&next.includes(role))next=next.filter(x=>x!=='ROTATIONAL_TEACHER');if(role==='ROTATIONAL_TEACHER'&&next.includes(role))next=next.filter(x=>x!=='SUBJECT_TEACHER');return {...v,responsibilities:next};});}
  function buildAllocationPayload():Array<Record<string,string>>{
    const setup=allocationSetup,year=years.find(x=>x.Academic_Year_ID===setup.academicYearId),termIds=setup.termIds;
    if(!termIds.length)return [];
    const rows:Array<Record<string,string>>=[];
    setup.classIds.forEach(classId=>termIds.forEach(termId=>{
      const term=terms.find(x=>x.Term_ID===termId),startDate=term?.Start_Date||year?.Start_Date||dateToday();
      if(setup.responsibilities.includes('CLASS_TEACHER'))rows.push({assignmentType:'CLASS_TEACHER',academicYearId:setup.academicYearId,termId,classId,subjectId:'',startDate,endDate:''});
      const type=setup.responsibilities.includes('ROTATIONAL_TEACHER')?'ROTATIONAL_TEACHER':'SUBJECT_TEACHER';
      if(setup.responsibilities.includes('SUBJECT_TEACHER')||setup.responsibilities.includes('ROTATIONAL_TEACHER'))(setup.subjectIdsByClass[classId]||[]).forEach(subjectId=>rows.push({assignmentType:type,academicYearId:setup.academicYearId,termId,classId,subjectId,startDate,endDate:''}));
    }));
    return rows;
  }
  function openAddForm(){setForm(emptyForm);setCreatedStaffId('');setAllocationSetup(defaultAllocationSetup());setShowForm(true);setFeedback(null);}
  function openAddStaffForClassAllocation(){if(!classAssignmentDraft)return;const pending=classAssignmentDraft;const setup=defaultAllocationSetup();setForm(emptyForm);setCreatedStaffId('');setAllocationSetup({...setup,academicYearId:allocationYear||setup.academicYearId,termIds:[allocationTerm],classIds:[pending.classId],responsibilities:[pending.assignmentType==='CLASS_TEACHER'?'CLASS_TEACHER':'SUBJECT_TEACHER'],subjectIdsByClass:pending.subjectId?{[pending.classId]:[pending.subjectId]}:{}});setClassAssignmentDraft(null);setShowForm(true);setFeedback(null);}
  function closeAddForm(){if(saving)return;setShowForm(false);setCreatedStaffId('');setForm(emptyForm);}
  async function register(event:FormEvent){
    event.preventDefault();setSaving(true);setFeedback({kind:'processing',scope:'register',message:createdStaffId?'Completing teaching allocations…':'Saving staff profile and generating its permanent Staff ID…'});
    try{
      let id=createdStaffId;
      if(!id){const created=await staffApi('/api/school-admin/staff-register','POST',{staff:serializeStaffForm(form)}) as StaffRecord;id=created.Staff_ID;setCreatedStaffId(id);}else{await staffApi('/api/school-admin/staff-profile','PATCH',{staffId:id,staff:serializeStaffForm(form)});}
      const rows=form.category==='TEACHING'?buildAllocationPayload():[];
      if(rows.length>60)throw new Error('This setup creates more than 60 allocations. The staff profile is saved as '+id+'; reduce the batch and complete allocations from Manage.');
      let expectedAssignmentIds:string[]=[];
      if(rows.length){
        setFeedback({kind:'processing',scope:'register',message:'Profile saved. Saving '+rows.length+' explicit teaching allocation(s)…'});
        const saved=await staffApi('/api/school-admin/staff-assignments','POST',{staffId:id,assignments:rows}) as {assignments:Assignment[]};
        expectedAssignmentIds=(saved.assignments||[]).map(x=>x.Assignment_ID);
        if(expectedAssignmentIds.length!==rows.length)throw new Error('The server did not confirm every requested teaching allocation. The staff profile is saved; review and complete allocations from Manage.');
      }
      const refreshed=await load(false);
      if(!refreshed?.staff?.some((x:StaffRecord)=>x.Staff_ID===id))throw new Error('The staff record was saved but could not be verified after refresh.');
      if(expectedAssignmentIds.length&&!expectedAssignmentIds.every(aid=>refreshed.assignments?.some((x:Assignment)=>x.Assignment_ID===aid)))throw new Error('The staff profile is saved, but one or more teaching allocations could not be verified after refresh. Review the staff member in Manage.');
      setForm(emptyForm);setShowForm(false);setCreatedStaffId('');setFeedback({kind:'success',scope:'general',message:'Staff member and '+rows.length+' allocation(s) saved and verified. Permanent Staff ID: '+id});
    }catch(error){setFeedback({kind:'error',scope:'register',message:(createdStaffId?'Staff profile '+createdStaffId+' is saved, but allocation completion needs attention: ':'')+(error instanceof Error?error.message:'Staff registration failed.')});if(createdStaffId)void load(false);}
    finally{setSaving(false);}
  }
  async function saveProfile(event:FormEvent){
    event.preventDefault();if(!selected)return;setSaving(true);setFeedback({kind:'processing',scope:'profile',message:'Saving profile changes…'});
    try{
      await staffApi('/api/school-admin/staff-profile','PATCH',{staffId:selected.Staff_ID,staff:serializeStaffForm(draft)});
      const refreshed=await load(false);const fresh=refreshed?.staff?.find((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID);
      if(!fresh)throw new Error('Profile update was accepted, but the staff record could not be verified after refresh.');
      setSelected(fresh);setDraft({firstName:fresh.First_Name||'',middleName:fresh.Middle_Name||'',lastName:fresh.Last_Name||'',category:fresh.Staff_Category,role:fresh.Role||'',department:fresh.Department||'',phone:fresh.Phone_Number||'',email:fresh.Email_Address||'',address:fresh.Residential_Address||'',highestQualification:fresh.Highest_Qualification||'',professionalQualification:fresh.Professional_Qualification||'',specialisation:fresh.Specialisation||'',employmentType:fresh.Employment_Type||'',employmentStartDate:fresh.Employment_Start_Date||'',employmentEndDate:fresh.Employment_End_Date||''});
      setFeedback({kind:'success',scope:'profile',message:'✓ Profile changes saved and verified.'});
    }catch(error){setFeedback({kind:'error',scope:'profile',message:error instanceof Error?error.message:'Profile update failed.'});}
    finally{setSaving(false);}
  }
  async function changeStatus(event:FormEvent){
    event.preventDefault();if(!selected)return;if(!statusReason.trim()){setFeedback({kind:'error',scope:'status',message:'Provide a reason for the status change.'});return;}setSaving(true);
    setFeedback({kind:'processing',scope:'status',message:'Updating staff status, assignment lifecycle and history…'});
    try{
      const statusResult=await staffApi('/api/school-admin/staff-status','PATCH',{staffId:selected.Staff_ID,status,effectiveDate,reason:statusReason}) as {assignmentRestorationConflicts?:Array<{Assignment_ID:string}>};
      const refreshed=await load(false);const fresh=refreshed?.staff?.find((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID);
      if(!fresh||fresh.Staff_Status!==status)throw new Error('The status update was accepted, but the refreshed staff status did not match.');
      const linkedAssignments=(refreshed?.assignments||[]).filter((x:Assignment)=>x.Teacher_ID===(fresh.Teacher_ID||fresh.Staff_ID));
      if((status==='SUSPENDED'||status==='ON_LEAVE')&&linkedAssignments.some((x:Assignment)=>x.Assignment_Status==='ACTIVE'))throw new Error('Staff status changed, but one or more active teaching assignments remain. Please review the assignment ledger.');
      if(status==='INACTIVE'&&linkedAssignments.some((x:Assignment)=>['ACTIVE','SUSPENDED'].includes(x.Assignment_Status)))throw new Error('Staff status changed, but some teaching assignments were not ended. Please review the assignment ledger.');
      setSelected(fresh);
      const conflicts=statusResult.assignmentRestorationConflicts||[];
      setFeedback({kind:'success',scope:'status',message:'✓ Staff status saved and verified.'+(conflicts.length?' '+conflicts.length+' previous assignment(s) remain suspended because a conflicting class-teacher allocation now exists. Review and reassign them if required.':' Related teaching assignments were also updated.')});
    }catch(error){setFeedback({kind:'error',scope:'status',message:error instanceof Error?error.message:'Status update failed.'});}
    finally{setSaving(false);}
  }
  async function saveConfiguredAssignments(event:FormEvent){
    event.preventDefault();if(!selected)return;const payload=buildAllocationPayload();
    if(!payload.length){setFeedback({kind:'error',scope:'assignment',message:'Choose at least one responsibility, class and (for subject or rotational teaching) subject.'});return;}
    if(payload.length>60){setFeedback({kind:'error',scope:'assignment',message:'This selection creates '+payload.length+' allocations. Save 60 or fewer at a time.'});return;}
    setSaving(true);setFeedback({kind:'processing',scope:'assignment',message:'Validating and saving '+payload.length+' teaching allocation(s)…'});
    try{
      const result=await staffApi('/api/school-admin/staff-assignments','POST',{staffId:selected.Staff_ID,assignments:payload}) as {assignments:Assignment[]};
      const refreshed=await load(false),ids=(result.assignments||[]).map(x=>x.Assignment_ID);
      if(!refreshed||!ids.length||!ids.every(id=>refreshed.assignments?.some((x:Assignment)=>x.Assignment_ID===id)))throw new Error('The allocations were submitted but could not all be confirmed after refresh.');
      setSelected(refreshed.staff.find((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID)||selected);setAllocationSetup(defaultAllocationSetup());
      setFeedback({kind:'success',scope:'assignment',message:'✓ '+ids.length+' teaching allocation(s) saved and verified.'});
    }catch(error){setFeedback({kind:'error',scope:'assignment',message:error instanceof Error?error.message:'Teaching allocations could not be saved.'});}
    finally{setSaving(false);}
  }
  async function deleteStaff(){
    if(!selected||!deleteReason.trim())return;
    if(!window.confirm('PERMANENT DELETION\n\nThis removes the staff record, linked teacher row, teaching assignments and staff status history from this school workbook. This cannot be undone. Continue?'))return;
    setSaving(true);setFeedback({kind:'processing',scope:'delete',message:'Removing staff and linked workbook records…'});
    try{
      const result=await staffApi('/api/school-admin/staff-delete','DELETE',{staffId:selected.Staff_ID,reason:deleteReason}) as {deleted:boolean;authRevocationStatus:string};
      if(!result.deleted)throw new Error('The server did not confirm deletion.');
      const refreshed=await load(false);if(!refreshed||refreshed.staff?.some((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID))throw new Error('The delete request was accepted, but the refreshed register could not confirm that the staff record is absent. Recheck the register before retrying.');
      setSelected(null);setFeedback({kind:'success',scope:'general',message:'Staff workbook records deleted and verified. '+(result.authRevocationStatus==='REVOKED'?'The linked Firebase login was also revoked.':result.authRevocationStatus==='DISABLED_PENDING_DELETE'?'The linked Firebase login is disabled; final Auth cleanup needs administrator follow-up.':'No linked staff login was found.')});
    }catch(error){setFeedback({kind:'error',scope:'delete',message:error instanceof Error?error.message:'Staff deletion failed.'});}
    finally{setSaving(false);}
  }
  async function saveClassAllocation(event:FormEvent){
    event.preventDefault();
    if(!classAssignmentDraft||!allocationYear)return;
    if(classAssignmentDraft.assignmentType==='SUBJECT_TEACHER'&&!classAssignmentDraft.subjectId){setFeedback({kind:'error',scope:'assignment',message:'Select a subject for this subject-teacher allocation.'});return;}
    const year=years.find(x=>x.Academic_Year_ID===allocationYear);
    const term=terms.find(x=>x.Term_ID===allocationTerm);
    const startDate=term?.Start_Date||year?.Start_Date||dateToday();
    setSaving(true);setFeedback({kind:'processing',scope:'assignment',message:'Saving class teaching allocation…'});
    try{
      const result=await staffApi('/api/school-admin/staff-assignments','POST',{staffId:classAssignmentDraft.staffId,assignments:[{assignmentType:classAssignmentDraft.assignmentType,academicYearId:allocationYear,termId:allocationTerm,classId:classAssignmentDraft.classId,subjectId:classAssignmentDraft.assignmentType==='CLASS_TEACHER'?'':classAssignmentDraft.subjectId,startDate,endDate:''}]}) as {assignments:Assignment[]};
      const refreshed=await load(false);const id=result.assignments?.[0]?.Assignment_ID;
      if(!refreshed||!id||!refreshed.assignments?.some((x:Assignment)=>x.Assignment_ID===id))throw new Error('The allocation was accepted, but it could not be confirmed after refreshing the class overview.');
      setClassAssignmentDraft(null);setFeedback({kind:'success',scope:'assignment',message:'✓ Class teaching allocation saved and verified.'});
    }catch(error){setFeedback({kind:'error',scope:'assignment',message:error instanceof Error?error.message:'Class teaching allocation failed.'});}
    finally{setSaving(false);}
  }
  async function endAssignment(id:string){
    if(!window.confirm('End this teaching assignment? The historical record will be retained.'))return;
    setSaving(true);setFeedback({kind:'processing',scope:'assignment',message:'Ending teaching assignment…'});
    try{
      await staffApi('/api/school-admin/staff-assignment-status','PATCH',{assignmentId:id,endDate:dateToday()});
      const refreshed=await load(false);const ended=refreshed?.assignments?.find((x:Assignment)=>x.Assignment_ID===id);
      if(!ended||ended.Assignment_Status!=='ENDED')throw new Error('The assignment end was accepted, but its new status was not confirmed.');
      setFeedback({kind:'success',scope:'assignment',message:'✓ Teaching assignment ended and verified. Its history remains available.'});
    }catch(error){setFeedback({kind:'error',scope:'assignment',message:error instanceof Error?error.message:'Assignment could not be ended.'});}
    finally{setSaving(false);}
  }
  function exportCsv(){
    const rows=[['Staff ID','Staff name','Category','Role','Department','Phone','Email','Assigned classes','Status'],...filtered.map(x=>[x.Staff_ID,x.Full_Name,x.Staff_Category,x.Role,x.Department,x.Phone_Number,x.Email_Address,x.Assigned_Classes,x.Staff_Status])];
    const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='niw-staff-register.csv';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const selectedAssignments=selected?assignments.filter(x=>x.Teacher_ID===(selected.Teacher_ID||selected.Staff_ID)):[];
  const selectedHistory=selected?history.filter(x=>x.Staff_ID===selected.Staff_ID).sort((a,b)=>String(b.Created_At).localeCompare(String(a.Created_At))):[];

  return <div className="staff-workspace">
    <div className="school-module-breadcrumb"><a href="/school">Dashboard</a><span>/</span><span>Staff Management</span></div>
    <section className="school-module-heading"><div><span className="school-eyebrow">SCHOOL MANAGEMENT / STAFF</span><h1>Staff Management</h1><p>Manage teaching and non-teaching staff, employment profiles, teaching assignments and staff status history.</p></div><button type="button" className="button button--primary" onClick={openAddForm} disabled={saving}>Add staff member</button></section>
    {feedback&&feedback.scope==='general'&&<div className={'staff-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.kind==='processing'?'◌ ':feedback.kind==='success'?'✓ ': '! '}{feedback.message}</div>}
    <section className="school-module-stat-grid" aria-label="Staff summary">
      {[['Total staff',summary.total],['Active teachers',summary.activeTeachers],['Non-teaching staff',summary.nonTeachingStaff],['On leave',summary.onLeave],['Suspended',summary.suspended||0],['Inactive staff',summary.inactive]].map(([label,value])=><article className="school-module-stat" key={String(label)}><small>{label}</small><strong>{Number(value).toLocaleString('en-GH')}</strong><span>From the school staff register</span></article>)}
    </section>
    <section className="school-panel staff-class-overview">
      <div className="school-panel-heading"><div><h2>Class-centred teaching overview</h2><p>Review each class teacher, subject allocation and subjects that still need a teacher. This view uses the same approved assignment records.</p></div></div>
      <div className="staff-overview-filters">
        <label>Academic year<select value={allocationYear} onChange={e=>{setAllocationYear(e.target.value);setAllocationTerm('');setAllocationClass('ALL');}}><option value="">Select academic year</option>{years.map(y=><option key={y.Academic_Year_ID} value={y.Academic_Year_ID}>{y.Academic_Year_Name}{y.Is_Current===true||String(y.Is_Current).toUpperCase()==='TRUE'?' · Current':''}</option>)}</select></label>
        <label>Term scope<select value={allocationTerm} onChange={e=>setAllocationTerm(e.target.value)} disabled={!allocationYear}><option value="">All Terms</option>{terms.filter(t=>t.Academic_Year_ID===allocationYear).map(t=><option key={t.Term_ID} value={t.Term_ID}>{termLabel(t)}</option>)}</select></label>
        <label>Class<select value={allocationClass} onChange={e=>setAllocationClass(e.target.value)} disabled={!allocationYear}><option value="ALL">All Classes</option>{classes.map(cls=><option key={cls.Class_ID} value={cls.Class_ID}>{cls.Class_Name}</option>)}</select></label>
      </div>
      {classAssignmentDraft&&<form className="staff-allocation-row" onSubmit={saveClassAllocation}>
        <div className="staff-allocation-row-heading"><strong>{classAssignmentDraft.assignmentType==='CLASS_TEACHER'?'Allocate class teacher':'Allocate '+(subjects.find(x=>x.Subject_ID===classAssignmentDraft.subjectId)?.Subject_Name||'subject')+' teacher'} · {classes.find(x=>x.Class_ID===classAssignmentDraft.classId)?.Class_Name||'selected class'}</strong><button type="button" className="button button--outline button--small" disabled={saving} onClick={()=>setClassAssignmentDraft(null)}>Cancel</button></div>
        <label>Teaching staff<select required value={classAssignmentDraft.staffId} onChange={e=>setClassAssignmentDraft(x=>x?({...x,staffId:e.target.value}):x)}><option value="">Select active teacher</option>{staff.filter(x=>x.Staff_Category==='TEACHING'&&x.Staff_Status==='ACTIVE').map(x=><option key={x.Staff_ID} value={x.Staff_ID}>{x.Full_Name} · {x.Staff_ID}</option>)}</select></label>
        <label>Responsibility<select value={classAssignmentDraft.assignmentType} onChange={e=>setClassAssignmentDraft(x=>x?({...x,assignmentType:e.target.value as ClassAssignmentDraft['assignmentType'],subjectId:''}):x)}><option value="CLASS_TEACHER">Class teacher</option><option value="SUBJECT_TEACHER">Subject teacher</option></select></label>
        <label>Subject<select required={classAssignmentDraft.assignmentType==='SUBJECT_TEACHER'} disabled={classAssignmentDraft.assignmentType==='CLASS_TEACHER'} value={classAssignmentDraft.subjectId} onChange={e=>setClassAssignmentDraft(x=>x?({...x,subjectId:e.target.value}):x)}><option value="">Select offered subject</option>{classSubjects.filter(x=>x.Class_ID===classAssignmentDraft.classId&&x.Academic_Year_ID===allocationYear&&String(x.Status).toUpperCase()==='ACTIVE'&&curriculumSubjectAllowed(classes.find(cls=>cls.Class_ID===classAssignmentDraft.classId) as ClassRecord,subjects.find(subject=>subject.Subject_ID===x.Subject_ID)?.Subject_Name||'')).map(x=>subjects.find(s=>s.Subject_ID===x.Subject_ID)).filter((x):x is SubjectRecord=>Boolean(x)).map(x=><option key={x.Subject_ID} value={x.Subject_ID}>{x.Subject_Name}</option>)}</select></label>
        <div className="staff-form-actions"><button type="submit" className="button button--primary" disabled={saving||!classAssignmentDraft.staffId}>{saving&&feedback?.scope==='assignment'?'Saving allocation…':'Save allocation'}</button><button type="button" className="button button--outline" disabled={saving} onClick={openAddStaffForClassAllocation}>Add new staff member</button></div>
        {feedback?.scope==='assignment'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.kind==='processing'?'◌ ':feedback.kind==='success'?'✓ ':'! '}{feedback.message}</p>}
      </form>}
      {!allocationYear?<p className="school-module-empty">Select an academic year to review class teaching allocations.</p>:<div className="staff-overview-table-wrap"><table className="staff-overview-table"><thead><tr><th>Class</th><th>Class teacher</th><th>Subject allocations</th><th>Unassigned subjects</th><th>Action</th></tr></thead><tbody>
        {classTeachingOverview.map(row=><tr key={row.id}>
          <td><strong>{row.name}</strong></td>
          <td>{row.classTeachers.length?<div className="staff-overview-assignees">{row.classTeachers.map(name=><span key={name}>{name}</span>)}</div>:<span className="staff-unassigned-label">Not assigned</span>}</td>
          <td>{row.subjects.length?<ul className="staff-overview-subject-list">{row.subjects.filter(x=>x.teachers.length).map(x=><li key={x.id}><span>{x.name}</span><span className="staff-overview-assignees">{x.teachers.join(', ')}</span><span className="staff-allocated">Allocated</span></li>)}{!row.subjects.some(x=>x.teachers.length)&&<li className="staff-overview-muted">No subjects allocated yet</li>}</ul>:<span className="staff-overview-muted">No subjects yet</span>}</td>
          <td>{row.unassigned.length?<ul className="staff-overview-unassigned-list">{row.subjects.filter(x=>!x.teachers.length).map(x=><li key={x.id}><span>{x.name}</span><button type="button" className="staff-allocate-link" disabled={saving} onClick={()=>setClassAssignmentDraft({classId:row.id,staffId:'',assignmentType:'SUBJECT_TEACHER',subjectId:x.subjectId})}>Allocate Teacher</button></li>)}</ul>:row.subjects.length?<span className="staff-allocated">All subjects allocated</span>:<span className="staff-overview-muted">—</span>}</td>
          <td>{row.classTeachers.length?<span className="staff-allocated">Allocated</span>:<button type="button" className="staff-allocate-link" disabled={saving} onClick={()=>setClassAssignmentDraft({classId:row.id,staffId:'',assignmentType:'CLASS_TEACHER',subjectId:''})}>Allocate Class Teacher</button>}</td>
        </tr>)}
        {!classTeachingOverview.length&&<tr><td colSpan={5}>No active classes are available for this selection.</td></tr>}
      </tbody></table></div>}
    </section>

    {showForm&&<div className="learner-modal-backdrop staff-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeAddForm();}}>
      <section className="learner-edit-modal staff-profile-modal staff-add-modal school-panel" role="dialog" aria-modal="true" aria-labelledby="staff-add-title">
        <div className="school-panel-heading"><div><span className="school-eyebrow">STAFF REGISTER / NEW RECORD</span><h2 id="staff-add-title">Add staff member</h2><p>{createdStaffId?'Profile saved · '+createdStaffId+' · complete teaching allocations below.':'Complete the staff profile and, where applicable, the teaching allocation.'}</p></div><button type="button" className="button button--outline button--small" onClick={closeAddForm} disabled={saving}>Close</button></div>
        <form className="staff-form-grid" onSubmit={register}>
          <label>First name *<input required maxLength={80} value={form.firstName} onChange={e=>setFormValue('firstName',e.target.value)}/></label>
          <label>Middle name<input maxLength={80} value={form.middleName} onChange={e=>setFormValue('middleName',e.target.value)}/></label>
          <label>Last name *<input required maxLength={80} value={form.lastName} onChange={e=>setFormValue('lastName',e.target.value)}/></label>
          <label>Staff category *<select required value={form.category} onChange={e=>setFormValue('category',e.target.value)} disabled={Boolean(createdStaffId)}><option value="TEACHING">Teaching staff</option><option value="NON_TEACHING">Non-teaching staff</option></select></label>
          <StaffChoiceField label="Role / designation *" value={form.role} options={STAFF_ROLE_OPTIONS[form.category as keyof typeof STAFF_ROLE_OPTIONS]} required onChange={value=>setFormValue('role',value)}/>
          <StaffChoiceField label="Department" value={form.department} options={DEPARTMENT_OPTIONS} onChange={value=>setFormValue('department',value)}/>
          <label>Phone number<input type="tel" maxLength={40} value={form.phone} onChange={e=>setFormValue('phone',e.target.value)}/></label>
          <label>Email address<input type="email" maxLength={160} value={form.email} onChange={e=>setFormValue('email',e.target.value)}/></label>
          <StaffChoiceField label="Highest qualification" value={form.highestQualification} options={HIGHEST_QUALIFICATION_OPTIONS} onChange={value=>setFormValue('highestQualification',value)}/>
          <StaffChoiceField label="Professional qualification" value={form.professionalQualification} options={PROFESSIONAL_QUALIFICATION_OPTIONS} onChange={value=>setFormValue('professionalQualification',value)}/>
          <StaffChoiceField label="Specialisation" value={form.specialisation} options={SPECIALISATION_OPTIONS} onChange={value=>setFormValue('specialisation',value)}/>
          <label>Employment type<select value={form.employmentType} onChange={e=>setFormValue('employmentType',e.target.value)}><option value="">Select if known</option><option>Permanent</option><option>Contract</option><option>Part-time</option><option>Temporary</option><option>Volunteer</option></select></label>
          <label>Employment start date<input type="date" value={form.employmentStartDate} onChange={e=>setFormValue('employmentStartDate',e.target.value)}/></label>
          <label>Employment end date<input type="date" value={form.employmentEndDate} onChange={e=>setFormValue('employmentEndDate',e.target.value)}/></label>
          <label className="staff-wide">Residential address<textarea rows={2} maxLength={300} value={form.address} onChange={e=>setFormValue('address',e.target.value)}/></label>
          {form.category==='TEACHING'&&<div className="staff-allocation-builder staff-wide">
            <div className="staff-section-divider"><h3>Teaching responsibility and allocation</h3><p>Select the academic period, applicable responsibilities, classes and offered subjects. The class-subject list is drawn from this school's active academic setup, not a hard-coded subject list.</p></div>
            <div className="staff-builder-grid">
              <label>Academic year *<select required value={allocationSetup.academicYearId} onChange={e=>setAllocationSetup(v=>({...v,academicYearId:e.target.value,termIds:[''],classIds:[],subjectIdsByClass:{}}))}><option value="">Select academic year</option>{years.map(y=><option key={y.Academic_Year_ID} value={y.Academic_Year_ID}>{y.Academic_Year_Name}</option>)}</select></label>
              <label>Term scope<select value={allocationSetup.termIds[0]||''} onChange={e=>setAllocationSetup(v=>({...v,termIds:[e.target.value]}))}><option value="">All Term</option>{terms.filter(t=>t.Academic_Year_ID===allocationSetup.academicYearId).map(t=><option key={t.Term_ID} value={t.Term_ID}>{termLabel(t)}</option>)}</select></label>
              <div className="staff-check-group"><strong>Responsibility</strong><div className="staff-check-options">{['CLASS_TEACHER','SUBJECT_TEACHER','ROTATIONAL_TEACHER'].map(role=><label key={role}><input type="checkbox" checked={allocationSetup.responsibilities.includes(role)} onChange={()=>toggleResponsibility(role)}/>{role==='CLASS_TEACHER'?'Class Teacher':role==='SUBJECT_TEACHER'?'Subject Teacher':'Rotational Teacher'}</label>)}</div><small>Rotational teaching is still restricted to the subjects explicitly selected below.</small></div>
              <div className="staff-check-group staff-check-group--wide"><strong>Class assignment <small>Check as many classes as applicable</small></strong><div className="staff-class-checks">{classes.map(c=><label key={c.Class_ID}><input type="checkbox" checked={allocationSetup.classIds.includes(c.Class_ID)} onChange={()=>setAllocationSetup(v=>({...v,classIds:toggleValue(v.classIds,c.Class_ID),subjectIdsByClass:{...v.subjectIdsByClass,[c.Class_ID]:v.subjectIdsByClass[c.Class_ID]||[]}}))}/>{c.Class_Name}</label>)}</div></div>
              {(allocationSetup.responsibilities.includes('SUBJECT_TEACHER')||allocationSetup.responsibilities.includes('ROTATIONAL_TEACHER'))&&allocationSetup.classIds.map(classId=>{const cls=classes.find(c=>c.Class_ID===classId),offered=classSubjects.filter(x=>x.Class_ID===classId&&x.Academic_Year_ID===allocationSetup.academicYearId&&String(x.Status).toUpperCase()==='ACTIVE'&&curriculumSubjectAllowed(cls as ClassRecord,subjects.find(subject=>subject.Subject_ID===x.Subject_ID)?.Subject_Name||x.Subject_Name||''));return <div className="staff-check-group staff-subject-checks" key={classId}><strong>Subjects · {cls?.Class_Name}</strong><div className="staff-subject-options">{offered.map(x=>{const subject=subjects.find(q=>q.Subject_ID===x.Subject_ID);return subject?<label key={x.Subject_ID}><input type="checkbox" checked={(allocationSetup.subjectIdsByClass[classId]||[]).includes(x.Subject_ID)} onChange={()=>setAllocationSetup(v=>({...v,subjectIdsByClass:{...v.subjectIdsByClass,[classId]:toggleValue(v.subjectIdsByClass[classId]||[],x.Subject_ID)}}))}/>{subject.Subject_Name}</label>:null;})}</div>{!offered.length&&<small>No active subjects are configured for this class and academic year.</small>}</div>;})}
            </div>
          </div>}
          <div className="staff-form-actions"><button className="button button--primary" type="submit" disabled={saving}>{saving?'Saving staff and allocations…':createdStaffId?'Complete allocations':'Save staff member'}</button><button className="button button--outline" type="button" onClick={closeAddForm} disabled={saving}>Cancel</button></div>
          {feedback?.scope==='register'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.message}</p>}
        </form>
      </section>
    </div>}
    <section className="school-panel school-module-records">
      <div className="school-panel-heading"><div><h2>Staff register</h2><p>Permanent staff records for this school. Teaching assignments are linked to the existing academic teacher register.</p></div><button type="button" className="button button--outline button--small" onClick={exportCsv}>Export CSV</button></div>
      <div className="staff-toolbar"><input type="search" placeholder="Search name, Staff ID, role, phone or email" value={search} onChange={e=>setSearch(e.target.value)}/><select value={classFilter} onChange={e=>setClassFilter(e.target.value)}><option value="ALL">All classes</option>{classes.map(c=><option key={c.Class_ID} value={c.Class_ID}>{c.Class_Name}</option>)}</select><select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="ALL">All categories</option><option value="TEACHING">Teaching</option><option value="NON_TEACHING">Non-teaching</option></select><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="SUSPENDED">Suspended</option><option value="INACTIVE">Inactive</option></select></div>
      {loading?<p className="learner-loading"><span className="school-loading-spinner staff-inline-spinner" aria-hidden="true"/> Loading staff records…</p>:<div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Staff ID</th><th>Staff name</th><th>Staff category</th><th>Role</th><th>Assigned classes</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {filtered.map(x=><tr key={x.Staff_ID}><td><strong>{x.Staff_ID}</strong></td><td>{x.Full_Name}</td><td>{x.Staff_Category==='TEACHING'?'Teaching':'Non-teaching'}</td><td>{x.Role}</td><td>{x.Assigned_Classes||'—'}</td><td><span className={'staff-status staff-status--'+x.Staff_Status.toLowerCase()}>{x.Staff_Status==='ON_LEAVE'?'On leave':x.Staff_Status==='SUSPENDED'?'Suspended':x.Staff_Status}</span></td><td><button type="button" className="button button--outline button--small" onClick={()=>openProfile(x)}>Manage</button></td></tr>)}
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
          <StaffChoiceField label="Role / designation *" value={draft.role} options={STAFF_ROLE_OPTIONS[draft.category as keyof typeof STAFF_ROLE_OPTIONS]} required onChange={value=>setDraft(v=>({...v,role:value}))}/>
          <StaffChoiceField label="Department" value={draft.department} options={DEPARTMENT_OPTIONS} onChange={value=>setDraft(v=>({...v,department:value}))}/>
          <label>Phone number<input type="tel" value={draft.phone} onChange={e=>setDraft(v=>({...v,phone:e.target.value}))}/></label>
          <label>Email address<input type="email" value={draft.email} onChange={e=>setDraft(v=>({...v,email:e.target.value}))}/></label>
          <StaffChoiceField label="Highest qualification" value={draft.highestQualification} options={HIGHEST_QUALIFICATION_OPTIONS} onChange={value=>setDraft(v=>({...v,highestQualification:value}))}/>
          <StaffChoiceField label="Professional qualification" value={draft.professionalQualification} options={PROFESSIONAL_QUALIFICATION_OPTIONS} onChange={value=>setDraft(v=>({...v,professionalQualification:value}))}/>
          <StaffChoiceField label="Specialisation" value={draft.specialisation} options={SPECIALISATION_OPTIONS} onChange={value=>setDraft(v=>({...v,specialisation:value}))}/>
          <label>Employment type<select value={draft.employmentType} onChange={e=>setDraft(v=>({...v,employmentType:e.target.value}))}><option value="">Not specified</option><option>Permanent</option><option>Contract</option><option>Part-time</option><option>Temporary</option><option>Volunteer</option></select></label>
          <label>Employment start<input type="date" value={draft.employmentStartDate} onChange={e=>setDraft(v=>({...v,employmentStartDate:e.target.value}))}/></label>
          <label>Employment end<input type="date" value={draft.employmentEndDate} onChange={e=>setDraft(v=>({...v,employmentEndDate:e.target.value}))}/></label>
          <label className="staff-wide">Residential address<textarea rows={2} value={draft.address} onChange={e=>setDraft(v=>({...v,address:e.target.value}))}/></label>
          <div className="staff-form-actions"><button type="submit" className="button button--primary" disabled={saving}>{saving&&feedback?.scope==='profile'?'Saving…':'Save profile changes'}</button></div>{feedback?.scope==='profile'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.kind==='processing'?'◌ ':feedback.kind==='success'?'✓ ':'! '}{feedback.message}</p>}
        </form>
        <div className="staff-section-divider staff-danger-zone"><h3>Danger Zone</h3><p>Suspension and deactivation affect staff status and teaching assignments. Permanent deletion removes linked workbook records and cannot be undone.</p></div>
        <form className="staff-inline-form" onSubmit={changeStatus}>
          <label>New status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="SUSPENDED">Suspended</option><option value="INACTIVE">Inactive</option></select></label>
          <label>Effective date<input type="date" required value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)}/></label>
          <label className="staff-reason">Reason<input required maxLength={300} value={statusReason} onChange={e=>setStatusReason(e.target.value)} placeholder="Reason for this status change"/></label>
          <button type="submit" className="button button--outline" disabled={saving||status===selected.Staff_Status}>{saving&&feedback?.scope==='status'?'Updating…':'Update status'}</button>
          {feedback?.scope==='status'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.kind==='processing'?'◌ ':feedback.kind==='success'?'✓ ':'! '}{feedback.message}</p>}
        </form>
        <div className="staff-delete-panel"><strong>Delete staff permanently</strong><p>The staff record, linked teacher row, assignments, school-user link, role assignments and staff status history will be removed from this workbook. A permanent audit event will be retained. Any linked Firebase login will be disabled and revoked.</p><label>Deletion note *<input maxLength={300} value={deleteReason} onChange={e=>setDeleteReason(e.target.value)} placeholder="Brief reason for permanent deletion"/></label><button type="button" className="button button--danger" disabled={saving||!deleteReason.trim()} onClick={()=>void deleteStaff()}>{saving&&feedback?.scope==='delete'?'Deleting staff…':'Delete staff permanently'}</button>{feedback?.scope==='delete'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.message}</p>}</div>
        <div className="staff-history-list">{selectedHistory.length?selectedHistory.map(x=><div key={x.Status_History_ID}><strong>{x.Previous_Status} → {x.New_Status}</strong><span>{x.Effective_Date} · {x.Reason}</span></div>):<p>No status changes recorded.</p>}</div>
        {selected.Staff_Category==='TEACHING'&&<><div className="staff-section-divider"><h3>Class and subject assignments</h3><p>Assignments are saved in the existing Teacher_Assignments register for use by academic workflows.</p></div>
          <form className="staff-allocation-form" onSubmit={saveConfiguredAssignments}>
            <p className="staff-allocation-help">Use the same allocation controls as Add Staff. Each subject is explicitly selected for a class and period; class-teacher responsibility does not automatically grant subject permissions.</p>
            <div className="staff-builder-grid">
              <label>Academic year *<select required value={allocationSetup.academicYearId} onChange={e=>setAllocationSetup(v=>({...v,academicYearId:e.target.value,termIds:[''],classIds:[],subjectIdsByClass:{}}))}><option value="">Select academic year</option>{years.map(y=><option key={y.Academic_Year_ID} value={y.Academic_Year_ID}>{y.Academic_Year_Name}</option>)}</select></label>
              <label>Term scope<select value={allocationSetup.termIds[0]||''} onChange={e=>setAllocationSetup(v=>({...v,termIds:[e.target.value]}))}><option value="">All Term</option>{terms.filter(t=>t.Academic_Year_ID===allocationSetup.academicYearId).map(t=><option key={t.Term_ID} value={t.Term_ID}>{termLabel(t)}</option>)}</select></label>
              <div className="staff-check-group"><strong>Responsibility</strong><div className="staff-check-options">{['CLASS_TEACHER','SUBJECT_TEACHER','ROTATIONAL_TEACHER'].map(role=><label key={role}><input type="checkbox" checked={allocationSetup.responsibilities.includes(role)} onChange={()=>setAllocationSetup(v=>({...v,responsibilities:toggleValue(v.responsibilities,role)}))}/>{role==='CLASS_TEACHER'?'Class Teacher':role==='SUBJECT_TEACHER'?'Subject Teacher':'Rotational Teacher'}</label>)}</div><small>Rotational teaching remains restricted to the subjects explicitly selected.</small></div>
              <div className="staff-check-group staff-check-group--wide"><strong>Class assignment <small>Check as many classes as applicable</small></strong><div className="staff-class-checks">{classes.map(c=><label key={c.Class_ID}><input type="checkbox" checked={allocationSetup.classIds.includes(c.Class_ID)} onChange={()=>setAllocationSetup(v=>({...v,classIds:toggleValue(v.classIds,c.Class_ID),subjectIdsByClass:{...v.subjectIdsByClass,[c.Class_ID]:v.subjectIdsByClass[c.Class_ID]||[]}}))}/>{c.Class_Name}</label>)}</div></div>
              {(allocationSetup.responsibilities.includes('SUBJECT_TEACHER')||allocationSetup.responsibilities.includes('ROTATIONAL_TEACHER'))&&allocationSetup.classIds.map(classId=>{const cls=classes.find(c=>c.Class_ID===classId),offered=classSubjects.filter(x=>x.Class_ID===classId&&x.Academic_Year_ID===allocationSetup.academicYearId&&String(x.Status).toUpperCase()==='ACTIVE'&&curriculumSubjectAllowed(cls as ClassRecord,subjects.find(subject=>subject.Subject_ID===x.Subject_ID)?.Subject_Name||x.Subject_Name||''));return <div className="staff-check-group staff-subject-checks" key={classId}><strong>Subjects · {cls?.Class_Name}</strong><div className="staff-subject-options">{offered.map(x=>{const subject=subjects.find(q=>q.Subject_ID===x.Subject_ID);return subject?<label key={x.Subject_ID}><input type="checkbox" checked={(allocationSetup.subjectIdsByClass[classId]||[]).includes(x.Subject_ID)} onChange={()=>setAllocationSetup(v=>({...v,subjectIdsByClass:{...v.subjectIdsByClass,[classId]:toggleValue(v.subjectIdsByClass[classId]||[],x.Subject_ID)}}))}/>{subject.Subject_Name}</label>:null;})}</div>{!offered.length&&<small>No active subjects are configured for this class and year.</small>}</div>;})}
            </div>
            <div className="staff-form-actions"><button type="submit" className="button button--primary" disabled={saving||selected.Staff_Status!=='ACTIVE'}>{saving&&feedback?.scope==='assignment'?'Saving allocations…':'Save allocations'}</button></div>
            {feedback?.scope==='assignment'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.message}</p>}
          </form>
          <div className="staff-assignment-list">{selectedAssignments.map(x=><div key={x.Assignment_ID}><div><strong>{x.Class_Name||'Class unavailable'}{x.Assignment_Type==='CLASS_TEACHER'?' · Class teacher':x.Assignment_Type==='ROTATIONAL_TEACHER'?' · Rotational teacher · '+(x.Subject_Name||'Subject unavailable'):(x.Subject_Name?' · '+x.Subject_Name:' · Subject unavailable')}</strong><span>{x.Academic_Year_Name}{x.Term_Name?' · '+x.Term_Name:' · Entire academic year'} · {x.Start_Date}{x.End_Date?' to '+x.End_Date:''} · {x.Assignment_Status}</span></div>{['ACTIVE','SUSPENDED'].includes(x.Assignment_Status)&&<button type="button" className="button button--outline button--small" onClick={()=>void endAssignment(x.Assignment_ID)} disabled={saving}>{saving&&feedback?.scope==='assignment'?'Updating…':'End assignment'}</button>}</div>)}{!selectedAssignments.length&&<p>No teaching assignments recorded.</p>}</div>
        </>}
      </section>
    </div>}
  </div>;
}
