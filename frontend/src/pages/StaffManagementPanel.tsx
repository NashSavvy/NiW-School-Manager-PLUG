import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import '../styles/school-workspace.css';
import TeachingAllocationPanel from '../components/TeachingAllocationPanel';

type StaffRecord = {
  Staff_ID:string; First_Name:string; Middle_Name:string; Last_Name:string; Full_Name:string;
  Staff_Category:'TEACHING'|'NON_TEACHING'; Role:string; Department:string; Phone_Number:string;
  Email_Address:string; Residential_Address:string; Highest_Qualification:string;
  Professional_Qualification:string; Specialisation:string; Employment_Type:string;
  Employment_Start_Date:string; Employment_End_Date:string; Staff_Status:'ACTIVE'|'INACTIVE'|'ON_LEAVE'|'SUSPENDED'|'FORMER';
  Teacher_ID:string; Assigned_Classes:string; Class_Manager_Classes:string; Class_Manager_Class:string; Class_Manager_Status?:string; Teaching_Classes:string; Teaching_Responsibility_Period?:string; Class_Manager_Academic_Year?:string; Class_Manager_Term?:string; Class_Manager_Start_Date?:string; Class_Manager_End_Date?:string; Class_Manager_Responsibility_Period?:string;
};
type ClassRecord = {Class_ID:string;Class_Name:string;Class_Code:string;Education_Level:string};
type Assignment = {Assignment_ID:string;Teacher_ID:string;Class_ID:string;Subject_ID:string;Assignment_Type:string;Academic_Year_ID:string;Term_ID:string;Assignment_Status:string;Start_Date:string;End_Date:string;Staff_Name:string;Class_Name:string;Subject_Name:string;Academic_Year_Name:string;Term_Name:string};
type ManagementAssignment = {Management_Assignment_ID:string;Staff_ID:string;Class_ID:string;Academic_Year_ID:string;Term_ID:string;Start_Date:string;End_Date:string;Assignment_Status:string;End_Reason?:string;Staff_Name?:string;Class_Name?:string;Academic_Year_Name?:string;Term_Name?:string};
type TeachingClassSelection = {Selection_ID:string;Staff_ID:string;Class_ID:string;Academic_Year_ID:string;Term_ID:string;Start_Date:string;End_Date:string;Selection_Status:string;Class_Name?:string;Academic_Year_Name?:string;Term_Name?:string};
type AcademicYear = {Academic_Year_ID:string;Academic_Year_Name:string;Start_Date:string;End_Date:string;Is_Current?:boolean};
type AcademicTerm = {Term_ID:string;Academic_Year_ID:string;Term_Name:string;Start_Date:string;End_Date:string};
type StatusHistory = {Status_History_ID:string;Staff_ID:string;Previous_Status:string;New_Status:string;Effective_Date:string;Reason:string;Changed_By?:string;Changed_By_Display?:string;Changed_By_Email?:string;Created_At:string};
type FormState = {firstName:string;middleName:string;lastName:string;category:string;role:string;department:string;phone:string;email:string;address:string;highestQualification:string;professionalQualification:string;specialisation:string;employmentType:string;employmentStartDate:string;employmentEndDate:string;classManagerEnabled?:boolean;classManagerClassId?:string;classManagerAcademicYearId?:string;classManagerTermId?:string;classManagerStartDate?:string;classManagerEndDate?:string;teachingClassIds?:string[];teachingAcademicYearId?:string;teachingTermId?:string;teachingStartDate?:string;teachingEndDate?:string};
type Feedback = {kind:'processing'|'success'|'error';message:string;scope:'general'|'register'|'profile'|'status'|'assignment'|'delete'|'responsibilities'};
const emptyForm:FormState={firstName:'',middleName:'',lastName:'',category:'TEACHING',role:'',department:'',phone:'',email:'',address:'',highestQualification:'',professionalQualification:'',specialisation:'',employmentType:'',employmentStartDate:'',employmentEndDate:'',classManagerEnabled:false,classManagerClassId:'',classManagerAcademicYearId:'',classManagerTermId:'',classManagerStartDate:'',classManagerEndDate:'',teachingClassIds:[],teachingAcademicYearId:'',teachingTermId:'',teachingStartDate:'',teachingEndDate:''};
const STAFF_ROLE_OPTIONS=['Administrator','Headteacher','Assistant Headteacher','Teacher','Non-teaching Staff','Other'];
const DEPARTMENT_OPTIONS=['Academic','School Administration','Admissions and Records','Finance and Accounts','Human Resources','Information and Communication Technology','Library and Learning Resources','Guidance and Counselling','Student Affairs','Health and Safety','Transport','Catering','Operations and Facilities','Security','Other'];
const HIGHEST_QUALIFICATION_OPTIONS=['WASSCE / SSCE','Certificate','Diploma','Diploma in Basic Education','Higher National Diploma (HND)','Bachelor’s Degree','Postgraduate Diploma','Master’s Degree','Master of Philosophy (MPhil)','Doctor of Philosophy (PhD)','Other'];
const PROFESSIONAL_QUALIFICATION_OPTIONS=['Teachers’ Certificate A','Diploma in Basic Education (DBE)','Bachelor of Education (B.Ed.)','Postgraduate Diploma in Education (PGDE)','Master of Education (M.Ed.)','National Teaching Council Professional Teacher Licence','Chartered Accountant','Human Resource Certification','ICT Professional Certification','Other'];
const SPECIALISATION_OPTIONS=['Early Childhood Education','Primary Education','Junior High School Education','Educational Leadership and Management','Curriculum and Instruction','Special Education','Mathematics','English Language','Science','Social Studies','Religious and Moral Education','Computing / ICT','Ghanaian Language','French','Creative Arts','Career Technology','Guidance and Counselling','Accounting and Finance','Human Resource Management','Library and Information Science','Other'];



function serializeStaffForm(form:FormState){const excluded=new Set(['classManagerEnabled','classManagerClassId','classManagerAcademicYearId','classManagerTermId','classManagerStartDate','classManagerEndDate','teachingClassIds','teachingAcademicYearId','teachingTermId','teachingStartDate','teachingEndDate']);return Object.fromEntries(Object.entries(form).filter(([key])=>!excluded.has(key)).map(([key,value])=>[key,String(value).startsWith('__OTHER__:')?String(value).slice(10):value]));}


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
function dateToday(){return new Date().toISOString().slice(0,10);}
function csvCell(value:unknown){return '"'+String(value??'').replace(/"/g,'""')+'"';}
function staffClassManager(record:StaffRecord){return String(record.Class_Manager_Class||record.Class_Manager_Classes||'').trim();}
function staffTeachingClasses(record:StaffRecord){return String(record.Teaching_Classes||record.Assigned_Classes||'').trim();}
function staffManagerPeriod(record:StaffRecord){return [String(record.Class_Manager_Responsibility_Period||'').trim(),String(record.Teaching_Responsibility_Period||'').trim()].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join('; ')||'—';}
function academicPeriod(years:AcademicYear[],terms:AcademicTerm[],yearId:string,termId:string){const year=years.find(item=>item.Academic_Year_ID===yearId);const term=terms.find(item=>item.Term_ID===termId&&item.Academic_Year_ID===yearId);return {start:term?.Start_Date||year?.Start_Date||'',end:term?.End_Date||year?.End_Date||''};}

export default function StaffManagementPanel(){
  const [staff,setStaff]=useState<StaffRecord[]>([]);
  const [classes,setClasses]=useState<ClassRecord[]>([]);
  const [academicYears,setAcademicYears]=useState<AcademicYear[]>([]);
  const [academicTerms,setAcademicTerms]=useState<AcademicTerm[]>([]);
  const [classManagementAssignments,setClassManagementAssignments]=useState<ManagementAssignment[]>([]);
  const [teachingClassSelections,setTeachingClassSelections]=useState<TeachingClassSelection[]>([]);
  const [assignments,setAssignments]=useState<Assignment[]>([]);
  const [history,setHistory]=useState<StatusHistory[]>([]);
  const [summary,setSummary]=useState({total:0,activeTeachers:0,nonTeachingStaff:0,onLeave:0,inactive:0,suspended:0,former:0});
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
  const [feedback,setFeedback]=useState<Feedback|null>(null);
  const [allocationStaffId,setAllocationStaffId]=useState('');
  const [invitationRole,setInvitationRole]=useState('');
  const [invitationBusy,setInvitationBusy]=useState(false);
  const [invitationMessage,setInvitationMessage]=useState('');

  async function load(showLoading=true){
    if(showLoading)setLoading(true);
    try{
      const data=await staffApi('/api/school-admin/staff');
      setStaff(data.staff||[]);setClasses(data.classes||[]);
      setAcademicYears(data.academicYears||[]);setAcademicTerms(data.academicTerms||[]);setClassManagementAssignments(data.classManagementAssignments||[]);setTeachingClassSelections(data.teachingClassSelections||[]);
      setAssignments(data.assignments||[]);setHistory(data.statusHistory||[]);setSummary(data.summary||{total:0,activeTeachers:0,nonTeachingStaff:0,onLeave:0,inactive:0,suspended:0});
      return data;
    }catch(error){setFeedback({kind:'error',scope:'general',message:error instanceof Error?error.message:'Could not load staff records.'});return null;}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{if(!feedback||feedback.kind==='processing')return;const timer=window.setTimeout(()=>setFeedback(null),7000);return()=>window.clearTimeout(timer);},[feedback]);

  const filtered=useMemo(()=>staff.filter(x=>{
    const q=search.trim().toLowerCase();
    const matches=!q||[x.Full_Name,x.Staff_ID,x.Role,x.Department,x.Email_Address,x.Phone_Number,staffTeachingClasses(x),staffClassManager(x),staffManagerPeriod(x)].some(v=>String(v||'').toLowerCase().includes(q));
    const selectedClassName=classes.find(c=>c.Class_ID===classFilter)?.Class_Name||'';
    const inClass=classFilter==='ALL'||staffClassManager(x)===selectedClassName||staffTeachingClasses(x).split(', ').includes(selectedClassName);
    return matches&&inClass&&(categoryFilter==='ALL'||x.Staff_Category===categoryFilter)&&(statusFilter==='ALL'||x.Staff_Status===statusFilter);
  }),[staff,search,categoryFilter,statusFilter,classFilter,assignments,classManagementAssignments]);



  function setFormValue<K extends keyof FormState>(key:K,value:FormState[K]){setForm(current=>({...current,[key]:value}));}
  async function inviteSelectedStaff(){
    if(!selected)return;
    if(selected.Staff_Category==='NON_TEACHING'&&!invitationRole)return;
    setInvitationBusy(true);setInvitationMessage('');
    try{
      const result=await staffApi('/api/school-staff/invite','POST',{staffId:selected.Staff_ID,...(selected.Staff_Category==='NON_TEACHING'?{roleId:invitationRole}:{})}) as {recipient:string;expiresAt:string;status?:string};
      if(result.status!=='SENT')throw new Error('The invitation email was not confirmed as sent. Please try again or contact NiW support.');
      const firstName=String(selected.First_Name||selected.Full_Name||'staff member').trim().split(/\\s+/)[0];
      setInvitationMessage('Invitation successfully sent to '+firstName+'.');
    }catch(error){setInvitationMessage(error instanceof Error?error.message:'The staff invitation could not be sent.');}
    finally{setInvitationBusy(false);}
  }

  function openProfile(record:StaffRecord){
    const manager=classManagementAssignments.filter(x=>x.Staff_ID===record.Staff_ID&&['ACTIVE','SUSPENDED'].includes(String(x.Assignment_Status).toUpperCase())).sort((a,b)=>String(b.Start_Date).localeCompare(String(a.Start_Date)))[0];
    const selections=teachingClassSelections.filter(x=>x.Staff_ID===record.Staff_ID&&String(x.Selection_Status||'ACTIVE').toUpperCase()==='ACTIVE').sort((a,b)=>String(b.Start_Date).localeCompare(String(a.Start_Date)));
    const selectionGroup=selections[0];
    const grouped=selectionGroup?selections.filter(x=>x.Academic_Year_ID===selectionGroup.Academic_Year_ID&&String(x.Term_ID||'')===String(selectionGroup.Term_ID||'')&&x.Start_Date===selectionGroup.Start_Date&&x.End_Date===selectionGroup.End_Date):[];
    setSelected(record);setInvitationRole('');setInvitationMessage('');setDraft({firstName:record.First_Name||'',middleName:record.Middle_Name||'',lastName:record.Last_Name||'',category:record.Staff_Category,role:record.Role||'',department:record.Department||'',phone:record.Phone_Number||'',email:record.Email_Address||'',address:record.Residential_Address||'',highestQualification:record.Highest_Qualification||'',professionalQualification:record.Professional_Qualification||'',specialisation:record.Specialisation||'',employmentType:record.Employment_Type||'',employmentStartDate:record.Employment_Start_Date||'',employmentEndDate:record.Employment_End_Date||'',classManagerEnabled:Boolean(manager),classManagerClassId:manager?.Class_ID||'',classManagerAcademicYearId:manager?.Academic_Year_ID||'',classManagerTermId:manager?.Term_ID||'',classManagerStartDate:manager?.Start_Date||'',classManagerEndDate:manager?.End_Date||'',teachingClassIds:grouped.map(x=>x.Class_ID),teachingAcademicYearId:selectionGroup?.Academic_Year_ID||'',teachingTermId:selectionGroup?.Term_ID||'',teachingStartDate:selectionGroup?.Start_Date||'',teachingEndDate:selectionGroup?.End_Date||''});
    setStatus(record.Staff_Status);setEffectiveDate(dateToday());setStatusReason('');
  }
  function openAddForm(){const year=academicYears.find(item=>item.Is_Current===true||String(item.Is_Current).toUpperCase()==='TRUE')||academicYears[0];setForm({...emptyForm,classManagerAcademicYearId:year?.Academic_Year_ID||'',classManagerStartDate:year?.Start_Date||'',classManagerEndDate:year?.End_Date||'',teachingAcademicYearId:year?.Academic_Year_ID||'',teachingStartDate:year?.Start_Date||'',teachingEndDate:year?.End_Date||''});setShowForm(true);setFeedback(null);}
  function closeAddForm(){if(saving)return;setShowForm(false);setForm(emptyForm);}
  async function register(event:FormEvent){
    event.preventDefault();setSaving(true);let creationCommitted=false;
    setFeedback({kind:'processing',scope:'register',message:'Saving staff profile and its optional class-management responsibility…'});
    try{
      const classManagement=form.classManagerEnabled?{enabled:true,classId:form.classManagerClassId,academicYearId:form.classManagerAcademicYearId,termId:form.classManagerTermId,startDate:form.classManagerStartDate,endDate:form.classManagerEndDate}:null;
      const teachingClasses=form.teachingClassIds?.length?{classIds:form.teachingClassIds,academicYearId:form.teachingAcademicYearId,termId:form.teachingTermId,startDate:form.teachingStartDate,endDate:form.teachingEndDate}:null;
      const created=await staffApi('/api/school-admin/staff-register','POST',{staff:serializeStaffForm(form),classManagement,teachingClasses}) as StaffRecord;
      creationCommitted=true;
      const refreshed=await load(false);
      if(!refreshed?.staff?.some((x:StaffRecord)=>x.Staff_ID===created.Staff_ID))throw new Error('The staff record was created but could not be verified after refresh.');
      if(classManagement){const savedManager=(refreshed?.classManagementAssignments||[]).some((item:ManagementAssignment)=>item.Staff_ID===created.Staff_ID&&item.Class_ID===classManagement.classId&&item.Academic_Year_ID===classManagement.academicYearId&&String(item.Term_ID||'')===classManagement.termId);if(!savedManager)throw new Error('The initial class-management responsibility could not be verified in the refreshed register.');}
      if(teachingClasses){const savedIds=(refreshed?.teachingClassSelections||[]).filter((item:any)=>item.Staff_ID===created.Staff_ID&&item.Selection_Status==='ACTIVE').map((item:any)=>item.Class_ID);if(teachingClasses.classIds.some((id:string)=>!savedIds.includes(id)))throw new Error('One or more preliminary teaching class selections could not be verified in the refreshed register.');}
      setForm(emptyForm);setShowForm(false);
      setFeedback({kind:'success',scope:'general',message:'Staff profile and requested class-management responsibility saved and verified. Permanent Staff ID: '+created.Staff_ID});
    }catch(error){
      if(creationCommitted){
        setForm(emptyForm);setShowForm(false);
        setFeedback({kind:'error',scope:'general',message:'Staff registration was accepted, but the follow-up verification failed: '+(error instanceof Error?error.message:'verification unavailable')+'. Refresh the Staff Register and check the record before attempting another registration.'});
      }else{
        setFeedback({kind:'error',scope:'register',message:error instanceof Error?error.message:'Staff registration failed.'});
      }
    }finally{setSaving(false);}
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
  async function saveResponsibilities(){
    if(!selected)return;
    if(selected.Staff_Category!=='TEACHING'){setFeedback({kind:'error',scope:'responsibilities',message:'Only teaching staff can hold class-management or teaching-class responsibilities.'});return;}
    setSaving(true);setFeedback({kind:'processing',scope:'responsibilities',message:'Saving class-management and preliminary teaching-class changes…'});
    try{
      const currentManager=classManagementAssignments.filter(x=>x.Staff_ID===selected.Staff_ID&&['ACTIVE','SUSPENDED'].includes(String(x.Assignment_Status).toUpperCase())).sort((a,b)=>String(b.Start_Date).localeCompare(String(a.Start_Date)))[0];
      const managerChanged=currentManager?(!draft.classManagerEnabled||currentManager.Class_ID!==draft.classManagerClassId||currentManager.Academic_Year_ID!==draft.classManagerAcademicYearId||String(currentManager.Term_ID||'')!==String(draft.classManagerTermId||'')||currentManager.Start_Date!==draft.classManagerStartDate||currentManager.End_Date!==draft.classManagerEndDate):Boolean(draft.classManagerEnabled);
      if(managerChanged){
        const reason='Updated through Staff Register Manage form.';
        if(currentManager&&draft.classManagerEnabled){
          const newStart=draft.classManagerStartDate||'';
          await staffApi('/api/school-admin/class-management-update','PATCH',{assignmentId:currentManager.Management_Assignment_ID,staffId:selected.Staff_ID,classId:draft.classManagerClassId,academicYearId:draft.classManagerAcademicYearId,termId:draft.classManagerTermId||'',startDate:newStart,endDate:draft.classManagerEndDate});
        }else if(currentManager){
          const today=dateToday();const endDate=today<currentManager.Start_Date?currentManager.Start_Date:today;
          await staffApi('/api/school-admin/class-management-end','PATCH',{assignmentId:currentManager.Management_Assignment_ID,endDate,reason});
        }else if(draft.classManagerEnabled){
          await staffApi('/api/school-admin/class-management-assign','POST',{staffId:selected.Staff_ID,classId:draft.classManagerClassId,academicYearId:draft.classManagerAcademicYearId,termId:draft.classManagerTermId||'',startDate:draft.classManagerStartDate,endDate:draft.classManagerEndDate});
        }
      }
      const activeSelections=teachingClassSelections.filter(x=>x.Staff_ID===selected.Staff_ID&&String(x.Selection_Status||'ACTIVE').toUpperCase()==='ACTIVE');
      const currentGroup=activeSelections[0];
      const sameGroup=currentGroup?activeSelections.filter(x=>x.Academic_Year_ID===currentGroup.Academic_Year_ID&&String(x.Term_ID||'')===String(currentGroup.Term_ID||'')&&x.Start_Date===currentGroup.Start_Date&&x.End_Date===currentGroup.End_Date):[];
      const oldIds=sameGroup.map(x=>x.Class_ID).sort();const newIds=[...(draft.teachingClassIds||[])].sort();
      const teachingChanged=!currentGroup?newIds.length>0:(currentGroup.Academic_Year_ID!==draft.teachingAcademicYearId||String(currentGroup.Term_ID||'')!==String(draft.teachingTermId||'')||currentGroup.Start_Date!==draft.teachingStartDate||currentGroup.End_Date!==draft.teachingEndDate||JSON.stringify(oldIds)!==JSON.stringify(newIds));
      if(teachingChanged)await staffApi('/api/school-admin/staff-teaching-classes','PATCH',{staffId:selected.Staff_ID,teachingClasses:{classIds:newIds,selectionIds:sameGroup.map(x=>x.Selection_ID),academicYearId:draft.teachingAcademicYearId,termId:draft.teachingTermId||'',startDate:draft.teachingStartDate,endDate:draft.teachingEndDate}});
      const refreshed=await load(false);const fresh=refreshed?.staff?.find((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID);
      if(!fresh)throw new Error('Responsibility changes were saved, but the staff record could not be verified.');
      setSelected(fresh);setFeedback({kind:'success',scope:'responsibilities',message:'Class-management and preliminary teaching-class responsibilities saved and refreshed.'});
      setDraft(current=>({...current}));
    }catch(error){setFeedback({kind:'error',scope:'responsibilities',message:error instanceof Error?error.message:'Responsibility changes could not be saved.'});}
    finally{setSaving(false);}
  }

  async function changeStatus(event:FormEvent){
    event.preventDefault();if(!selected)return;if(!statusReason.trim()){setFeedback({kind:'error',scope:'status',message:'Provide a reason for the status change.'});return;}setSaving(true);
    setFeedback({kind:'processing',scope:'status',message:'Updating staff status, assignment lifecycle and history…'});
    try{
      const statusResult=await staffApi('/api/school-admin/staff-status','PATCH',{staffId:selected.Staff_ID,status,effectiveDate,reason:statusReason}) as {assignmentRestorationConflicts?:Array<{Assignment_ID:string}>;classManagementRestorationConflicts?:Array<{Management_Assignment_ID:string}>};
      const refreshed=await load(false);const fresh=refreshed?.staff?.find((x:StaffRecord)=>x.Staff_ID===selected.Staff_ID);
      if(!fresh||fresh.Staff_Status!==status)throw new Error('The status update was accepted, but the refreshed staff status did not match.');
      const linkedAssignments=(refreshed?.assignments||[]).filter((x:Assignment)=>x.Teacher_ID===(fresh.Teacher_ID||fresh.Staff_ID));
      if((status==='SUSPENDED'||status==='ON_LEAVE')&&linkedAssignments.some((x:Assignment)=>x.Assignment_Status==='ACTIVE'))throw new Error('Staff status changed, but one or more active teaching assignments remain. Please review the assignment ledger.');
      if((status==='INACTIVE'||status==='FORMER')&&linkedAssignments.some((x:Assignment)=>['ACTIVE','SUSPENDED'].includes(x.Assignment_Status)))throw new Error('Staff status changed, but some teaching assignments were not ended. Please review the assignment ledger.');
      const linkedManagement=(refreshed?.classManagementAssignments||[]).filter((x:ManagementAssignment)=>x.Staff_ID===fresh.Staff_ID);
      if((status==='ON_LEAVE'||status==='SUSPENDED')&&linkedManagement.some((x:ManagementAssignment)=>x.Assignment_Status==='ACTIVE'))throw new Error('Staff status changed, but an active class-management responsibility remains. Please review Class Management.');
      if((status==='INACTIVE'||status==='FORMER')&&linkedManagement.some((x:ManagementAssignment)=>['ACTIVE','SUSPENDED'].includes(x.Assignment_Status)))throw new Error('Staff status changed, but a class-management responsibility was not ended. Please review Class Management.');
      setSelected(fresh);
      const conflicts=statusResult.assignmentRestorationConflicts||[];const managementConflicts=statusResult.classManagementRestorationConflicts||[];
      setFeedback({kind:'success',scope:'status',message:'✓ Staff status saved and verified.'+(conflicts.length?' '+conflicts.length+' teaching assignment(s) remain suspended because a conflicting allocation exists.':' Teaching assignments were updated.')+(managementConflicts.length?' '+managementConflicts.length+' class-management responsibility(ies) remain suspended because another manager has an overlapping assignment. Review and reassign them in Class Management.':' Class-management responsibilities were also updated.')});
    }catch(error){setFeedback({kind:'error',scope:'status',message:error instanceof Error?error.message:'Status update failed.'});}
    finally{setSaving(false);}
  }

  function exportCsv(){
    const rows=[['Staff ID','Staff name','Category','Role','Class manager','Teaching classes','Responsibility period','Department','Phone','Email','Status'],...filtered.map(x=>[x.Staff_ID,x.Full_Name,x.Staff_Category,x.Role,staffClassManager(x),staffTeachingClasses(x),staffManagerPeriod(x),x.Department,x.Phone_Number,x.Email_Address,x.Staff_Status])];
    const blob=new Blob(['\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='niw-staff-register.csv';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const selectedAssignments=selected?assignments.filter(x=>x.Teacher_ID===(selected.Teacher_ID||selected.Staff_ID)&&x.Assignment_Type!=='CLASS_TEACHER'):[];
  const selectedHistory=selected?history.filter(x=>x.Staff_ID===selected.Staff_ID).sort((a,b)=>String(b.Created_At).localeCompare(String(a.Created_At))):[];
  const archiveGroups=[{status:'SUSPENDED',label:'Suspended'},{status:'ON_LEAVE',label:'On Leave'},{status:'FORMER',label:'Former Staff'},{status:'INACTIVE',label:'Inactive'}];

  return <div className="staff-workspace">
    <div className="school-module-breadcrumb"><a href="/school">Dashboard</a><span>/</span><span>Staff Management</span></div>
    <section className="school-module-heading"><div><span className="school-eyebrow">SCHOOL MANAGEMENT / STAFF</span><h1>Staff Management</h1><p>Manage permanent teaching and non-teaching staff profiles, employment details, class-management responsibilities and teaching allocations.</p></div><button type="button" className="button button--primary" onClick={openAddForm} disabled={saving}>Add staff member</button></section>
    {feedback&&feedback.scope==='general'&&<div className={'staff-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.kind==='processing'?'◌ ':feedback.kind==='success'?'✓ ': '! '}{feedback.message}</div>}
    <section className="school-module-stat-grid" aria-label="Staff summary">
      {[['Total staff',summary.total],['Active teachers',summary.activeTeachers],['Non-teaching staff',summary.nonTeachingStaff],['On leave',summary.onLeave],['Suspended',summary.suspended||0],['Inactive staff',summary.inactive],['Former staff',summary.former||0]].map(([label,value])=><article className="school-module-stat" key={String(label)}><small>{label}</small><strong>{Number(value).toLocaleString('en-GH')}</strong><span>From the school staff register</span></article>)}
    </section>
    {showForm&&<div className="learner-modal-backdrop staff-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)closeAddForm();}}>
      <section className="learner-edit-modal staff-profile-modal staff-add-modal school-panel" role="dialog" aria-modal="true" aria-labelledby="staff-add-title">
        <div className="school-panel-heading"><div><span className="school-eyebrow">STAFF REGISTER / NEW RECORD</span><h2 id="staff-add-title">Add staff member</h2><p>Register the permanent staff profile and, if applicable, assign the initial class-management responsibility. Subject teaching remains a separate allocation.</p></div><button type="button" className="button button--outline button--small" onClick={closeAddForm} disabled={saving}>Close</button></div>
        <form className="staff-form-grid" onSubmit={register}>
          <label>First name *<input required maxLength={80} value={form.firstName} onChange={e=>setFormValue('firstName',e.target.value)}/></label>
          <label>Middle name<input maxLength={80} value={form.middleName} onChange={e=>setFormValue('middleName',e.target.value)}/></label>
          <label>Last name *<input required maxLength={80} value={form.lastName} onChange={e=>setFormValue('lastName',e.target.value)}/></label>
          <label>Staff category *<select required value={form.category} onChange={e=>setForm(current=>({...current,category:e.target.value,classManagerEnabled:e.target.value==='TEACHING'?current.classManagerEnabled:false,teachingClassIds:e.target.value==='TEACHING'?(current.teachingClassIds||[]):[]}))}><option value="TEACHING">Teaching staff</option><option value="NON_TEACHING">Non-teaching staff</option></select></label>
          <label>Role *<select required value={form.role} onChange={e=>setFormValue('role',e.target.value)}><option value="">Select role</option>{STAFF_ROLE_OPTIONS.map(option=><option key={option} value={option}>{option}</option>)}</select></label>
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
          {form.category==='TEACHING'&&<section className="staff-wide staff-initial-manager">
            <div className="staff-section-divider"><h3>Class management responsibility <small>(optional)</small></h3><p>Assign one class for this staff member to manage. This responsibility is stored separately from subject-teaching allocations.</p></div>
            <label className="staff-manager-toggle"><input type="checkbox" checked={form.classManagerEnabled} onChange={event=>setFormValue('classManagerEnabled',event.target.checked)}/> Assign as class manager during registration</label>
            {form.classManagerEnabled&&<>
              <label>Class to manage *<select required value={form.classManagerClassId} onChange={event=>setFormValue('classManagerClassId',event.target.value)}><option value="">Select class</option>{classes.map(item=><option key={item.Class_ID} value={item.Class_ID}>{item.Class_Name}</option>)}</select></label>
              <label>Academic year *<select required value={form.classManagerAcademicYearId} onChange={event=>{const period=academicPeriod(academicYears,academicTerms,event.target.value,'');setForm(current=>({...current,classManagerAcademicYearId:event.target.value,classManagerTermId:'',classManagerStartDate:period.start,classManagerEndDate:period.end}));}}><option value="">Select academic year</option>{academicYears.map(item=><option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
              <label>Term scope *<select value={form.classManagerTermId} onChange={event=>{const period=academicPeriod(academicYears,academicTerms,form.classManagerAcademicYearId||'',event.target.value);setForm(current=>({...current,classManagerTermId:event.target.value,classManagerStartDate:period.start,classManagerEndDate:period.end}));}}><option value="">All Terms</option>{academicTerms.filter(item=>item.Academic_Year_ID===form.classManagerAcademicYearId).map(item=><option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}</select></label>
              <label>Responsibility starts *<input type="date" required min={academicPeriod(academicYears,academicTerms,form.classManagerAcademicYearId||'',form.classManagerTermId||'').start||undefined} max={academicPeriod(academicYears,academicTerms,form.classManagerAcademicYearId||'',form.classManagerTermId||'').end||undefined} value={form.classManagerStartDate} onChange={event=>setFormValue('classManagerStartDate',event.target.value)}/></label>
              <label>Responsibility ends *<input type="date" required min={form.classManagerStartDate||undefined} max={academicPeriod(academicYears,academicTerms,form.classManagerAcademicYearId||'',form.classManagerTermId||'').end||undefined} value={form.classManagerEndDate} onChange={event=>setFormValue('classManagerEndDate',event.target.value)}/></label>
            </>}
          </section>}
          {form.category==='TEACHING'&&<section className="staff-wide staff-initial-manager">
            <div className="staff-section-divider"><h3>Teaching classes <small>(preliminary selections)</small></h3><p>Select the classes this teacher is expected to teach. These selections appear immediately in the Staff Register and are locked in Teaching Allocation until formal subject allocations are completed.</p></div>
            <div className="academic-form-grid">
              <label>Academic year *<select required={Boolean(form.teachingClassIds?.length)} value={form.teachingAcademicYearId||''} onChange={event=>{const period=academicPeriod(academicYears,academicTerms,event.target.value,'');setForm(current=>({...current,teachingAcademicYearId:event.target.value,teachingTermId:'',teachingStartDate:period.start,teachingEndDate:period.end}));}}><option value="">Select academic year</option>{academicYears.map(item=><option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
              <label>Term scope<select value={form.teachingTermId||''} onChange={event=>{const period=academicPeriod(academicYears,academicTerms,form.teachingAcademicYearId||'',event.target.value);setForm(current=>({...current,teachingTermId:event.target.value,teachingStartDate:period.start,teachingEndDate:period.end}));}}><option value="">All Terms</option>{academicTerms.filter(item=>item.Academic_Year_ID===form.teachingAcademicYearId).map(item=><option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}</select></label>
              <label>Responsibility starts *<input type="date" required={Boolean(form.teachingClassIds?.length)} value={form.teachingStartDate||''} min={academicPeriod(academicYears,academicTerms,form.teachingAcademicYearId||'',form.teachingTermId||'').start||undefined} max={academicPeriod(academicYears,academicTerms,form.teachingAcademicYearId||'',form.teachingTermId||'').end||undefined} onChange={event=>setFormValue('teachingStartDate',event.target.value)}/></label>
              <label>Responsibility ends *<input type="date" required={Boolean(form.teachingClassIds?.length)} value={form.teachingEndDate||''} min={form.teachingStartDate||undefined} max={academicPeriod(academicYears,academicTerms,form.teachingAcademicYearId||'',form.teachingTermId||'').end||undefined} onChange={event=>setFormValue('teachingEndDate',event.target.value)}/></label>
            </div>
            <fieldset className="academic-level-options staff-teaching-class-options"><legend>Select teaching classes</legend><div className="academic-level-options__grid">{classes.map(item=><label key={item.Class_ID}><input type="checkbox" checked={(form.teachingClassIds||[]).includes(item.Class_ID)} onChange={event=>setForm(current=>({...current,teachingClassIds:event.target.checked?[...(current.teachingClassIds||[]),item.Class_ID]:(current.teachingClassIds||[]).filter(id=>id!==item.Class_ID)}))}/>{item.Class_Name}</label>)}</div></fieldset>
          </section>}

          <div className="staff-form-actions"><button className="button button--primary" type="submit" disabled={saving}>{saving?'Saving staff profile…':'Save staff member'}</button><button className="button button--outline" type="button" onClick={closeAddForm} disabled={saving}>Cancel</button></div>
          {feedback?.scope==='register'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.message}</p>}
        </form>
      </section>
    </div>}
    <section className="school-panel school-module-records">
      <div className="school-panel-heading"><div><h2>Staff register</h2><p>Permanent staff records for this school. Class management and subject teaching are managed as separate responsibilities.</p></div><button type="button" className="button button--outline button--small" onClick={exportCsv}>Export CSV</button></div>
      <div className="staff-toolbar"><input type="search" placeholder="Search name, Staff ID, role, phone or email" value={search} onChange={e=>setSearch(e.target.value)}/><select value={classFilter} onChange={e=>setClassFilter(e.target.value)}><option value="ALL">All classes</option>{classes.map(c=><option key={c.Class_ID} value={c.Class_ID}>{c.Class_Name}</option>)}</select><select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="ALL">All categories</option><option value="TEACHING">Teaching</option><option value="NON_TEACHING">Non-teaching</option></select><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="ON_LEAVE">On leave</option><option value="SUSPENDED">Suspended</option><option value="INACTIVE">Inactive</option><option value="FORMER">Former staff</option></select></div>
      {loading?<p className="learner-loading"><span className="school-loading-spinner staff-inline-spinner" aria-hidden="true"/> Loading staff records…</p>:<div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Staff ID</th><th>Staff name</th><th>Staff category</th><th>Role</th><th>Class manager</th><th>Teaching classes</th><th>Responsibility period</th><th>Status</th><th>Action</th></tr></thead><tbody>
        {filtered.map(x=><tr key={x.Staff_ID}><td><strong>{x.Staff_ID}</strong></td><td>{x.Full_Name}</td><td>{x.Staff_Category==='TEACHING'?'Teaching':'Non-teaching'}</td><td>{x.Role}</td><td className="staff-register-class-cell">{staffClassManager(x)||'—'}</td><td className="staff-register-class-cell">{staffTeachingClasses(x)||'—'}</td><td className="staff-register-period-cell">{staffManagerPeriod(x)}</td><td><span className={'staff-status staff-status--'+x.Staff_Status.toLowerCase()}>{x.Staff_Status==='ON_LEAVE'?'On leave':x.Staff_Status==='SUSPENDED'?'Suspended':x.Staff_Status==='FORMER'?'Former staff':x.Staff_Status==='INACTIVE'?'Inactive':'Active'}</span></td><td><div className="staff-register-actions"><button type="button" className="button button--outline button--small" onClick={()=>openProfile(x)}>Manage</button>{x.Staff_Category==='TEACHING'&&<button type="button" className={'staff-allocation-trigger'+(staffTeachingClasses(x)?' is-allocated':'')} disabled={x.Staff_Status!=='ACTIVE'} onClick={()=>{setAllocationStaffId(x.Staff_ID);document.getElementById('staff-teaching-allocations')?.scrollIntoView({behavior:'smooth',block:'start'});}}>{staffTeachingClasses(x)?'Teacher allocated':'Allocate Teacher'}</button>}</div></td></tr>)}
        {!filtered.length&&<tr><td colSpan={9}><div className="school-module-empty"><strong>{staff.length?'No staff match these filters':'No staff records yet'}</strong><p>{staff.length?'Change the search or filters.':'Use Add staff member to create the first school staff profile.'}</p></div></td></tr>}
      </tbody></table></div>}
    </section>
    <TeachingAllocationPanel initialStaffId={allocationStaffId} onRefresh={()=>load(false)}/>
    <section className="school-panel staff-archive-panel">
      <div className="school-panel-heading">
        <div><h2>Staff Archive</h2><p>Review staff who are on leave, suspended, inactive or former. Records and status history are retained; nothing is deleted from this archive.</p></div>
        <span className="school-module-count">{staff.filter((item)=>item.Staff_Status!=='ACTIVE').length} archived records</span>
      </div>
      <div className="staff-archive-grid">
        {archiveGroups.map((group)=>{
          const members=staff.filter((item)=>item.Staff_Status===group.status);
          return <section className="staff-archive-group" key={group.status}>
            <div className="staff-archive-group-heading">
              <div><h3>{group.label}</h3><small>{members.length} staff member{members.length===1?'':'s'}</small></div>
              <span className={'staff-status staff-status--'+group.status.toLowerCase()}>{group.label}</span>
            </div>
            {members.length?<div className="staff-archive-list">{members.map((member)=>{
              const latest=history.filter((item)=>item.Staff_ID===member.Staff_ID).sort((a,b)=>String(b.Created_At).localeCompare(String(a.Created_At)))[0];
              return <article className="staff-archive-item" key={member.Staff_ID}>
                <div className="staff-archive-identity"><strong>{member.Full_Name}</strong><small>{member.Staff_ID} · {member.Role||'Role not specified'}</small></div>
                <div className="staff-archive-meta">
                  <span><b>Effective:</b> {latest?.Effective_Date||'—'}</span>
                  <span><b>Reason:</b> {latest?.Reason||'No reason recorded'}</span>
                  <span><b>Administrator:</b> {latest?.Changed_By_Display||latest?.Changed_By||'Not recorded'}</span>
                </div>
                <button type="button" className="button button--outline button--small" onClick={()=>openProfile(member)}>Manage</button>
              </article>;
            })}</div>:<p className="staff-archive-empty">No staff records in this category.</p>}
          </section>;
        })}
      </div>
    </section>
    {selected&&<div className="learner-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!saving)setSelected(null);}}>
      <section className="learner-edit-modal staff-profile-modal school-panel" role="dialog" aria-modal="true" aria-labelledby="staff-profile-title">
        <div className="school-panel-heading"><div><h2 id="staff-profile-title">{selected.Full_Name}</h2><p>{selected.Staff_ID} · {selected.Staff_Category==='TEACHING'?'Teaching staff':'Non-teaching staff'}</p></div><button type="button" className="button button--outline button--small" onClick={()=>setSelected(null)} disabled={saving}>Close</button></div>
        <section className="staff-section-divider staff-responsibility-editor">
          <div><h3>Staff account access</h3><p>Send a secure, single-use activation invitation to the email address saved on this staff record. This does not grant school-administrator access.</p></div>
          <div className="academic-form-grid">
            {selected.Staff_Category==='TEACHING'
              ? <p className="staff-account-invitation-note">Teaching staff receive one account invitation. Class Teacher, Subject Teacher and Rotational Teacher responsibilities are assigned separately through Class Management and Teaching Allocations. A teacher may hold several responsibilities at the same time.</p>
              : <label>Staff access role *
                  <select value={invitationRole} onChange={event=>setInvitationRole(event.target.value)} required>
                    <option value="">Select least-privilege role</option>
                    <option value="ROLE-FEE-COLLECTOR">Fee Collector / Bursar</option>
                    <option value="ROLE-ATTENDANCE-OFFICER">Attendance Officer</option>
                    <option value="ROLE-ADMISSIONS-REGISTRAR">Admissions / Registrar</option>
                    <option value="ROLE-AUDITOR-READONLY">Auditor / Read-only</option>
                  </select>
                </label>}
            <div className="staff-form-actions"><button type="button" className={`button button--primary staff-invitation-button${invitationBusy?' is-sending':''}`} disabled={invitationBusy||saving||selected.Staff_Status!=='ACTIVE'||!selected.Email_Address||(selected.Staff_Category==='NON_TEACHING'&&!invitationRole)} onClick={()=>void inviteSelectedStaff()}>{invitationBusy?<><span className="staff-invitation-spinner" aria-hidden="true"/><span>Sending invitation…</span></>:'Send staff activation invitation'}</button></div>
          </div>
          {invitationMessage&&<p className={`staff-action-feedback staff-invitation-feedback ${invitationMessage.startsWith('Invitation successfully sent')?'is-success':'is-error'}`} role={invitationMessage.startsWith('Invitation successfully sent')?'status':'alert'}>{invitationMessage.startsWith('Invitation successfully sent')&&<span className="staff-invitation-check" aria-hidden="true">✓</span>}{invitationMessage}</p>}
          {!selected.Email_Address&&<p className="staff-delete-panel">Add and save a valid email address before sending an invitation.</p>}
        </section>
        <form className="staff-form-grid" onSubmit={saveProfile}>
          <label>First name *<input required value={draft.firstName} onChange={e=>setDraft(v=>({...v,firstName:e.target.value}))}/></label>
          <label>Middle name<input value={draft.middleName} onChange={e=>setDraft(v=>({...v,middleName:e.target.value}))}/></label>
          <label>Last name *<input required value={draft.lastName} onChange={e=>setDraft(v=>({...v,lastName:e.target.value}))}/></label>
          <label>Role *<select required value={draft.role} onChange={e=>setDraft(v=>({...v,role:e.target.value}))}><option value="">Select role</option>{STAFF_ROLE_OPTIONS.map(option=><option key={option} value={option}>{option}</option>)}</select></label>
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
        {selected.Staff_Category==='TEACHING'&&<section className="staff-section-divider staff-responsibility-editor">
          <div><h3>Class management responsibility</h3><p>Review and edit this staff member’s separate class-management assignment. Previous assignments remain in the history.</p></div>
          {classManagementAssignments.filter(x=>x.Staff_ID===selected.Staff_ID).map(x=><div className="staff-responsibility-record" key={x.Management_Assignment_ID}><strong>{x.Class_Name||x.Class_ID} · {x.Assignment_Status}</strong><span>{x.Academic_Year_Name||x.Academic_Year_ID} · {x.Term_Name||'All Terms'} · {x.Start_Date} to {x.End_Date}</span></div>)}
          <label><input type="checkbox" checked={Boolean(draft.classManagerEnabled)} onChange={e=>setDraft(v=>({...v,classManagerEnabled:e.target.checked}))}/> Assign as Class Manager</label>
          {draft.classManagerEnabled&&<div className="academic-form-grid">
            <label>Class manager class *<select required value={draft.classManagerClassId||''} onChange={e=>setDraft(v=>({...v,classManagerClassId:e.target.value}))}><option value="">Select class</option>{classes.map(x=><option key={x.Class_ID} value={x.Class_ID}>{x.Class_Name}</option>)}</select></label>
            <label>Academic year *<select required value={draft.classManagerAcademicYearId||''} onChange={e=>{const p=academicPeriod(academicYears,academicTerms,e.target.value,'');setDraft(v=>({...v,classManagerAcademicYearId:e.target.value,classManagerTermId:'',classManagerStartDate:p.start,classManagerEndDate:p.end}));}}><option value="">Select year</option>{academicYears.map(x=><option key={x.Academic_Year_ID} value={x.Academic_Year_ID}>{x.Academic_Year_Name}</option>)}</select></label>
            <label>Term scope<select value={draft.classManagerTermId||''} onChange={e=>{const p=academicPeriod(academicYears,academicTerms,draft.classManagerAcademicYearId||'',e.target.value);setDraft(v=>({...v,classManagerTermId:e.target.value,classManagerStartDate:p.start,classManagerEndDate:p.end}));}}><option value="">All Terms</option>{academicTerms.filter(x=>x.Academic_Year_ID===draft.classManagerAcademicYearId).map(x=><option key={x.Term_ID} value={x.Term_ID}>{x.Term_Name}</option>)}</select></label>
            <label>Starts *<input required type="date" value={draft.classManagerStartDate||''} onChange={e=>setDraft(v=>({...v,classManagerStartDate:e.target.value}))}/></label>
            <label>Ends *<input required type="date" min={draft.classManagerStartDate||undefined} value={draft.classManagerEndDate||''} onChange={e=>setDraft(v=>({...v,classManagerEndDate:e.target.value}))}/></label>
          </div>}
          <div><h3>Teaching classes</h3><p>These are preliminary selections, not confirmed subject allocations. Select the classes to retain for the next allocation period.</p></div>
          {teachingClassSelections.filter(x=>x.Staff_ID===selected.Staff_ID).map(x=><div className="staff-responsibility-record" key={x.Selection_ID}><strong>{x.Class_Name||x.Class_ID} · {x.Selection_Status}</strong><span>{x.Academic_Year_Name||x.Academic_Year_ID} · {x.Term_Name||'All Terms'} · {x.Start_Date} to {x.End_Date}</span></div>)}
          <div className="academic-form-grid">
            <label>Teaching academic year *<select value={draft.teachingAcademicYearId||''} onChange={e=>{const p=academicPeriod(academicYears,academicTerms,e.target.value,'');setDraft(v=>({...v,teachingAcademicYearId:e.target.value,teachingTermId:'',teachingStartDate:p.start,teachingEndDate:p.end,teachingClassIds:[]}));}}><option value="">Select year</option>{academicYears.map(x=><option key={x.Academic_Year_ID} value={x.Academic_Year_ID}>{x.Academic_Year_Name}</option>)}</select></label>
            <label>Term scope<select value={draft.teachingTermId||''} onChange={e=>{const p=academicPeriod(academicYears,academicTerms,draft.teachingAcademicYearId||'',e.target.value);setDraft(v=>({...v,teachingTermId:e.target.value,teachingStartDate:p.start,teachingEndDate:p.end}));}}><option value="">All Terms</option>{academicTerms.filter(x=>x.Academic_Year_ID===draft.teachingAcademicYearId).map(x=><option key={x.Term_ID} value={x.Term_ID}>{x.Term_Name}</option>)}</select></label>
            <label>Starts *<input type="date" value={draft.teachingStartDate||''} onChange={e=>setDraft(v=>({...v,teachingStartDate:e.target.value}))}/></label>
            <label>Ends *<input type="date" min={draft.teachingStartDate||undefined} value={draft.teachingEndDate||''} onChange={e=>setDraft(v=>({...v,teachingEndDate:e.target.value}))}/></label>
          </div>
          <fieldset className="academic-level-options staff-teaching-class-options"><legend>Selected teaching classes</legend><div className="academic-level-options__grid">{classes.map(x=><label key={x.Class_ID}><input type="checkbox" checked={(draft.teachingClassIds||[]).includes(x.Class_ID)} onChange={e=>setDraft(v=>({...v,teachingClassIds:e.target.checked?[...(v.teachingClassIds||[]),x.Class_ID]:(v.teachingClassIds||[]).filter(id=>id!==x.Class_ID)}))}/>{x.Class_Name}</label>)}</div></fieldset>
          <div className="staff-form-actions"><button type="button" className="button button--primary" disabled={saving} onClick={()=>void saveResponsibilities()}>{saving&&feedback?.scope==='responsibilities'?'Saving responsibilities…':'Save responsibility changes'}</button></div>
          {feedback?.scope==='responsibilities'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.message}</p>}
        </section>}
        <div className="staff-section-divider staff-danger-zone"><h3>Danger Zone</h3><p>Suspension and deactivation affect staff status and teaching assignments. Staff status changes are audited and preserve linked workbook records and history.</p>{selected.Staff_Status==='FORMER'&&<p className="staff-delete-panel">Direct reactivation is disabled for former staff. A formal rehire workflow is required to preserve previous employment history.</p>}</div>
        <form className="staff-inline-form" onSubmit={changeStatus}>
          <label>New status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="ACTIVE" disabled={selected.Staff_Status==='FORMER'}>Active</option><option value="ON_LEAVE">On leave</option><option value="SUSPENDED">Suspended</option><option value="INACTIVE">Inactive</option><option value="FORMER">Former staff</option></select></label>
          <label>Effective date<input type="date" required value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)}/></label>
          <label className="staff-reason">Reason<input required maxLength={300} value={statusReason} onChange={e=>setStatusReason(e.target.value)} placeholder="Reason for this status change"/></label>
          <button type="submit" className="button button--outline" disabled={saving||status===selected.Staff_Status}>{saving&&feedback?.scope==='status'?'Updating…':'Update status'}</button>
          {feedback?.scope==='status'&&<p className={'staff-action-feedback is-'+feedback.kind} role={feedback.kind==='error'?'alert':'status'}>{feedback.kind==='processing'?'◌ ':feedback.kind==='success'?'✓ ':'! '}{feedback.message}</p>}
        </form>
        <p className="staff-delete-panel">Staff records are retained. Use the status controls above to suspend, place on leave or deactivate a staff member; status history and linked teaching records remain available.</p>
        <div className="staff-history-list">{selectedHistory.length?selectedHistory.map(x=><div key={x.Status_History_ID}><strong>{x.Previous_Status} → {x.New_Status}</strong><span>{x.Effective_Date} · {x.Reason}</span></div>):<p>No status changes recorded.</p>}</div>
        {selected.Staff_Category==='TEACHING'&&<div className="staff-section-divider">
          <h3>Teaching allocation history</h3>
          <p>Manage and confirm new teaching allocations in the Teaching Allocations workspace below. These are the confirmed records linked to this permanent Staff ID.</p>
          <div className="staff-assignment-list">{selectedAssignments.length?selectedAssignments.map(x=><div key={x.Assignment_ID}><div><strong>{x.Class_Name||'Class unavailable'}{x.Assignment_Type==='CLASS_TEACHER'?' · Class teacher':x.Assignment_Type==='ROTATIONAL_TEACHER'?' · Rotational teacher · '+(x.Subject_Name||'Subject unavailable'):(x.Subject_Name?' · '+x.Subject_Name:' · Subject unavailable')}</strong><span>{x.Academic_Year_Name}{x.Term_Name?' · '+x.Term_Name:' · All Terms'} · {x.Start_Date}{x.End_Date?' to '+x.End_Date:''} · {x.Assignment_Status}</span></div></div>):<p>No teaching allocations are recorded for this staff member.</p>}</div>
        </div>}
      </section>
    </div>}
  </div>;
}
