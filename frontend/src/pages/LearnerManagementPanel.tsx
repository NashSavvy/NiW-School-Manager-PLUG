import { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import * as XLSX from 'xlsx';
import '../styles/school-workspace.css';

type Learner = {
  Learner_ID:string; Full_Name:string; Current_Class_ID:string; Class_Name:string; Learner_Status:string;
  Date_of_Birth:string; Gender:string; Admission_Date:string; Admission_Number:string; Nationality:string;
  Residential_Address:string; Previous_School:string; Guardian_Name:string; Guardian_Phone:string; Guardian_Relationship:string; Guardian_Email:string; Record_Completion_Status:string; Missing_Information:string[];
};
type ClassRecord = {Class_ID:string;Class_Name:string;Class_Code:string};
type YearRecord = {Academic_Year_ID:string;Academic_Year_Name:string;Is_Current:boolean|string};
type PreviewRow = {sourceRowNumber:number;fullName:string;classId:string;className:string;dateOfBirth:string;gender:string;admissionDate:string;admissionNumber:string;nationality:string;residentialAddress:string;previousSchool:string;guardianName:string;guardianPhone:string;guardianRelationship:string;guardianEmail:string;errors:string[];warnings:string[];possibleDuplicate:boolean;valid:boolean};
type Feedback = {status:'processing'|'success'|'error';title:string;message:string};

function learnerCsrf(){const item=document.cookie.split('; ').find(x=>x.startsWith('niw_school_csrf='));return item?decodeURIComponent(item.split('=').slice(1).join('=')):'';}
async function learnerApi(url:string,method='GET',body?:Record<string,unknown>){
  const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{...(body?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-Niw-Csrf-Token':learnerCsrf()}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const payload=await response.json();
  if(!response.ok||payload.ok!==true){if(response.status===401||response.status===403)window.location.assign('/login');throw new Error(payload.message||'The learner operation could not be completed.');}
  return payload.data;
}
function normaliseHeading(value:unknown){return String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');}
function formatGhanaDate(value:unknown){if(value===null||value===undefined||value==='')return '';if(value instanceof Date&&!Number.isNaN(value.getTime())){const iso=value.toISOString().slice(0,10);const [y,m,d]=iso.split('-');return d+'/'+m+'/'+y;}const s=String(value).trim();const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);if(iso)return iso[3]+'/'+iso[2]+'/'+iso[1];const dmy=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(dmy)return dmy[1].padStart(2,'0')+'/'+dmy[2].padStart(2,'0')+'/'+dmy[3];return s;}
function valueFor(row:Record<string,unknown>,aliases:string[]){const keys=Object.keys(row);const key=keys.find(k=>aliases.includes(normaliseHeading(k)));if(key===undefined||row[key]===null||row[key]===undefined)return '';const value=row[key];return aliases.some(a=>['dateofbirth','dob','birthdate','admissiondate','dateofadmission'].includes(a))?formatGhanaDate(value):String(value).trim();}

export default function LearnerManagementPanel(){
  const [learners,setLearners]=useState<Learner[]>([]);
  const [classes,setClasses]=useState<ClassRecord[]>([]);
  const [years,setYears]=useState<YearRecord[]>([]);
  const [summary,setSummary]=useState({total:0,active:0,newAdmissions:0,awaitingPlacement:0,complete:0,incomplete:0});
  const [loading,setLoading]=useState(true);
  const [saving,setSaving]=useState(false);
  const [feedback,setFeedback]=useState<Feedback|null>(null);
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState('ALL');
  const [completionFilter,setCompletionFilter]=useState('ALL');
  const [tab,setTab]=useState<'register'|'import'|'incomplete'>('register');
  const [showRegister,setShowRegister]=useState(false);
  const [editing,setEditing]=useState<Learner|null>(null);
  const [register,setRegister]=useState({fullName:'',classId:'',academicYearId:'',dateOfBirth:'',gender:'',admissionDate:'',nationality:'',residentialAddress:'',previousSchool:''});
  const [editForm,setEditForm]=useState({fullName:'',dateOfBirth:'',gender:'',admissionDate:'',nationality:'',residentialAddress:'',previousSchool:'',guardianName:'',guardianPhone:'',guardianRelationship:'',guardianEmail:''});
  const [fileName,setFileName]=useState('');
  const [academicYearId,setAcademicYearId]=useState('');
  const [preview,setPreview]=useState<PreviewRow[]>([]);
  const [confirmDuplicates,setConfirmDuplicates]=useState(false);
  const [fileDiagnostics,setFileDiagnostics]=useState<string[]>([]);
  const [diagnosticsAcknowledged,setDiagnosticsAcknowledged]=useState(false);
  const [importBatchId,setImportBatchId]=useState('');
  const [importBatchKey,setImportBatchKey]=useState('');
  const [importProgress,setImportProgress]=useState({done:0,total:0});

  async function load(){
    setLoading(true);
    try{const data=await learnerApi('/api/school-admin/learners');setLearners(data.learners||[]);setClasses(data.classes||[]);setYears(data.academicYears||[]);setSummary(data.summary||{total:0,active:0,newAdmissions:0,awaitingPlacement:0,complete:0,incomplete:0});}
    catch(error){setFeedback({status:'error',title:'Learner records could not be loaded',message:error instanceof Error?error.message:'Please try again.'});}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  useEffect(()=>{if(!feedback||feedback.status==='processing')return;const timer=window.setTimeout(()=>setFeedback(null),5000);return()=>window.clearTimeout(timer);},[feedback]);

  const filtered=useMemo(()=>learners.filter(x=>{
    const q=search.trim().toLowerCase();
    const matches=!q||[x.Full_Name,x.Learner_ID,x.Class_Name].some(v=>String(v||'').toLowerCase().includes(q));
    const status=statusFilter==='ALL'||String(x.Learner_Status).toUpperCase()===statusFilter;
    const completion=completionFilter==='ALL'||x.Record_Completion_Status===completionFilter;
    return matches&&status&&completion;
  }),[learners,search,statusFilter,completionFilter]);

  async function registerLearner(event:FormEvent){
    event.preventDefault();setSaving(true);setFeedback({status:'processing',title:'Registering learner',message:'Generating a permanent Learner ID and saving the learner to this school workbook.'});
    try{await learnerApi('/api/school-admin/learner-register','POST',{learner:register});setFeedback({status:'success',title:'Successfully Completed!',message:'Learner registered and saved. The permanent Learner ID has been assigned.'});setRegister({fullName:'',classId:'',academicYearId:'',dateOfBirth:'',gender:'',admissionDate:'',nationality:'',residentialAddress:'',previousSchool:''});setShowRegister(false);await load();}
    catch(error){setFeedback({status:'error',title:'Learner registration failed',message:error instanceof Error?error.message:'Please correct the details and retry.'});}
    finally{setSaving(false);}
  }
  function openEdit(item:Learner){setEditing(item);setEditForm({fullName:item.Full_Name||'',dateOfBirth:formatGhanaDate(item.Date_of_Birth||''),gender:item.Gender||'',admissionDate:formatGhanaDate(item.Admission_Date||''),nationality:item.Nationality||'',residentialAddress:item.Residential_Address||'',previousSchool:item.Previous_School||'',guardianName:item.Guardian_Name||'',guardianPhone:item.Guardian_Phone||'',guardianRelationship:item.Guardian_Relationship||'',guardianEmail:item.Guardian_Email||''});}
  async function saveEdit(event:React.FormEvent){
    event.preventDefault();if(!editing)return;setSaving(true);setFeedback({status:'processing',title:'Updating learner record',message:'Saving profile changes while preserving the permanent Learner ID.'});
    try{await learnerApi('/api/school-admin/learner-profile','PATCH',{learnerId:editing.Learner_ID,learner:editForm});setFeedback({status:'success',title:'Successfully Completed!',message:'Learner profile updated. The Learner ID remains unchanged.'});setEditing(null);await load();}
    catch(error){setFeedback({status:'error',title:'Learner update failed',message:error instanceof Error?error.message:'Please retry the update.'});}
    finally{setSaving(false);}
  }

  async function readImportFile(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];if(!file)return;
    setFileName(file.name);setPreview([]);setConfirmDuplicates(false);setFileDiagnostics([]);setDiagnosticsAcknowledged(false);const nextBatchId=crypto.randomUUID();const nextImportKey=crypto.randomUUID();setImportBatchId(nextBatchId);setImportBatchKey(nextImportKey);
    try{
      const buffer=await file.arrayBuffer();const isCsv=/\.csv$/i.test(file.name);const workbook=XLSX.read(buffer,{type:'array',cellDates:!isCsv});
      const sheet=workbook.Sheets[workbook.SheetNames[0]];
      const matrix=XLSX.utils.sheet_to_json<unknown[]>(sheet,{header:1,defval:'',raw:true,blankrows:true});const headers=(matrix[0]||[]).map((v)=>String(v??'').replace(/^\uFEFF/,'').trim());if(!headers.length)throw new Error('The spreadsheet has no heading row.');const normalised=headers.map(normaliseHeading);const required=[['learnername','fullname','studentname','name','learner','student'],['classname','class','grade','currentclass']];const missingRequired=required.filter(group=>!group.some(h=>normalised.includes(h)));const duplicateHeaders=normalised.filter((h,i)=>h&&normalised.indexOf(h)!==i);if(duplicateHeaders.length)throw new Error('Duplicate column heading(s) detected: '+Array.from(new Set(duplicateHeaders)).join(', ')+'. Correct the headings before continuing.');const recognised=['learnername','fullname','studentname','name','learner','student','classname','class','grade','currentclass','dateofbirth','dob','birthdate','gender','sex','admissiondate','dateofadmission','admissionnumber','admissionno','studentnumber','rollnumber','nationality','citizenship','residentialaddress','address','homeaddress','previousschool','lastschool','guardianname','parentname','primaryguardian','guardianphone','parentphone','guardiantelephone','parenttelephone','guardianrelationship','relationshiptopupil','parentrelationship','guardianemail','parentemail','email'];const optionalExpected=[['dateofbirth','dob','birthdate'],['gender','sex'],['admissiondate','dateofadmission'],['admissionnumber','admissionno','studentnumber','rollnumber'],['nationality','citizenship'],['residentialaddress','address','homeaddress'],['previousschool','lastschool'],['guardianname','parentname','primaryguardian'],['guardianphone','parentphone','guardiantelephone','parenttelephone'],['guardianrelationship','relationshiptopupil','parentrelationship'],['guardianemail','parentemail','email']];const missingOptional=optionalExpected.filter(group=>!group.some(h=>normalised.includes(h))).map(group=>group[0]);const unknownHeaders=headers.filter((_,i)=>!recognised.includes(normalised[i]));const diagnostics=[...(missingRequired.length?['Critical required column heading(s) missing: learner name and/or class. No rows can be imported until the file is corrected.']:[]),...(missingOptional.length?['Optional column headings not found: '+missingOptional.join(', ')+'. Those details cannot be imported from this file.']:[]),...(unknownHeaders.length?['Unrecognised column headings will be ignored: '+unknownHeaders.join(', ')+'.']:[])];setFileDiagnostics(diagnostics);const source=matrix.slice(1).map((cells,index)=>{const row:Record<string,unknown>=Object.fromEntries(headers.map((h,i)=>[h,cells[i]??'']));row.__sourceRowNumber=index+2;return row;}).filter(row=>headers.some(h=>String(row[h]??'').trim()!==''));
      const rows=source.map((row,index)=>({sourceRowNumber:Number(row.__sourceRowNumber||index+2),fullName:valueFor(row,['learnername','fullname','studentname','name','learner','student']),className:valueFor(row,['classname','class','grade','currentclass']),dateOfBirth:valueFor(row,['dateofbirth','dob','birthdate']),gender:valueFor(row,['gender','sex']),admissionDate:valueFor(row,['admissiondate','dateofadmission']),admissionNumber:valueFor(row,['admissionnumber','admissionno','studentnumber','rollnumber']),nationality:valueFor(row,['nationality','citizenship']),residentialAddress:valueFor(row,['residentialaddress','address','homeaddress']),previousSchool:valueFor(row,['previousschool','lastschool']),guardianName:valueFor(row,['guardianname','parentname','primaryguardian']),guardianPhone:valueFor(row,['guardianphone','parentphone','guardiantelephone','parenttelephone']),guardianRelationship:valueFor(row,['guardianrelationship','relationshiptopupil','parentrelationship']),guardianEmail:valueFor(row,['guardianemail','parentemail','email'])}));
      if(!rows.length)throw new Error('The selected spreadsheet has no learner rows.');
      if(rows.length>500)throw new Error('Please split this spreadsheet into files of 500 learners or fewer.');
      const year=academicYearId||years.find(x=>x.Is_Current===true||String(x.Is_Current).toUpperCase()==='TRUE')?.Academic_Year_ID||'';
      if(!year)throw new Error('Select the academic year before validating this spreadsheet.');
      setAcademicYearId(year);setSaving(true);setFeedback({status:'processing',title:'Validating learner spreadsheet',message:'Checking names, class matches and possible duplicates. No Learner IDs are generated during preview.'});
      const result=await learnerApi('/api/school-admin/learner-import-preview','POST',{importBatchId:nextBatchId,fileDiagnostics:diagnostics,academicYearId:year,rows});
      setPreview((result.rows||[]).map((row:PreviewRow)=>({...row,dateOfBirth:formatGhanaDate(row.dateOfBirth),admissionDate:formatGhanaDate(row.admissionDate)})));const rowWarnings=(result.rows||[]).some((row:PreviewRow)=>Boolean(row.warnings?.length||row.errors?.length));setDiagnosticsAcknowledged(diagnostics.length===0&&!rowWarnings);setFeedback({status:'success',title:'Validation completed',message:(result.validCount||0)+' ready to import, '+(result.possibleDuplicateCount||0)+' possible duplicates and '+(result.rejectedCount||0)+' rows needing correction.'});
    }catch(error){setFeedback({status:'error',title:'Spreadsheet validation failed',message:error instanceof Error?error.message:'Check the file and try again.'});}
    finally{setSaving(false);event.target.value='';}
  }

  async function commitImport(){
    const approved=preview.filter(x=>x.valid);
    if(!approved.length)return;
    if(preview.some(x=>x.valid&&x.possibleDuplicate)&&!confirmDuplicates){setFeedback({status:'error',title:'Confirmation required',message:'Review possible duplicates. Tick the confirmation only when you are sure they are different learners.'});return;}
    setSaving(true);const batchId=importBatchId;const importKey=importBatchKey;if(!batchId||!importKey){setSaving(false);setFeedback({status:'error',title:'Import session unavailable',message:'Please upload the spreadsheet again to create a new diagnostic session.'});return;}setImportProgress({done:0,total:approved.length});
    setFeedback({status:'processing',title:'Importing learner records',message:'The server is generating permanent IDs and saving approved learners in batches.'});
    let completed=0,created=0,failed=0;
    try{
      for(let i=0;i<approved.length;i+=100){
        const chunk=approved.slice(i,i+100).map(x=>({sourceRowNumber:x.sourceRowNumber,fullName:x.fullName,classId:x.classId,dateOfBirth:x.dateOfBirth,gender:x.gender,admissionDate:x.admissionDate,admissionNumber:x.admissionNumber,nationality:x.nationality,residentialAddress:x.residentialAddress,previousSchool:x.previousSchool,guardianName:x.guardianName,guardianPhone:x.guardianPhone,guardianRelationship:x.guardianRelationship,guardianEmail:x.guardianEmail,warnings:x.warnings||[]}));
        const result=await learnerApi('/api/school-admin/learner-import-commit','POST',{importBatchId:batchId,importKey,academicYearId,confirmPossibleDuplicates:confirmDuplicates,skipInvalidOptionalFields:diagnosticsAcknowledged,rows:chunk,totalRows:approved.length});
        created+=result.created?.length||0;failed+=result.failed?.length||0;completed+=result.completedCount||chunk.length;setImportProgress({done:completed,total:approved.length});
        setFeedback({status:'processing',title:'Importing learner records',message:completed+' of '+approved.length+' rows processed. Permanent IDs are issued only after server-side validation and save.'});
      }
      setFeedback({status:failed?'error':'success',title:failed?'Import completed with issues':'Successfully Completed!',message:created+' learners saved. '+failed+' rows need review. '+(preview.filter(x=>!x.valid).length)+' invalid rows were not submitted.'});
      setPreview([]);setFileName('');setFileDiagnostics([]);setDiagnosticsAcknowledged(false);setImportBatchId('');setImportBatchKey('');await load();
    }catch(error){setFeedback({status:'error',title:'Import interrupted',message:(error instanceof Error?error.message:'The import could not be completed.')+' Retry using the same import session where possible.'});}
    finally{setSaving(false);}
  }
  function downloadDiagnosticLog(){const rows=[['Type','Spreadsheet row','Details'],...fileDiagnostics.map(message=>['FILE','',message]),...preview.flatMap(row=>(row.warnings||[]).map(message=>['ROW',row.sourceRowNumber,message])),...preview.flatMap(row=>(row.errors||[]).map(message=>['REJECTED ROW',row.sourceRowNumber,message]))];const csv='\uFEFF'+rows.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='niw-import-diagnostics.csv';a.click();URL.revokeObjectURL(url);}
  function downloadTemplate(){const headers=['Learner Name','Class','Date of Birth','Gender','Admission Date','Admission Number','Nationality','Residential Address','Previous School','Guardian Name','Guardian Phone','Guardian Relationship','Guardian Email'];const csv='\uFEFF'+headers.map(v=>'\"'+v+'\"').join(',')+'\r\n';const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='niw-learner-import-template.csv';a.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function exportLearners(){
    const csv=[['Learner ID','Learner name','Class','Status','Record completion','Date of birth','Gender','Admission date'],...filtered.map(x=>[x.Learner_ID,x.Full_Name,x.Class_Name,x.Learner_Status,x.Record_Completion_Status,formatGhanaDate(x.Date_of_Birth),x.Gender,formatGhanaDate(x.Admission_Date)])].map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='niw-learner-register.csv';a.click();URL.revokeObjectURL(url);
  }

  return <div className="learner-workspace">
    <div className="school-module-breadcrumb"><a href="/school">Dashboard</a><span>/</span><span>Learner Management</span></div>
    <section className="school-module-heading"><div><span className="school-eyebrow">SCHOOL MANAGEMENT / LEARNERS</span><h1>Learner Management</h1><p>Register existing learners in bulk, admit new learners individually and complete learner profiles over time.</p></div><button type="button" className="button button--primary" onClick={()=>{setShowRegister(x=>!x);setTab('register');}} disabled={saving}>Register learner</button></section>
    <section className="school-module-stat-grid" aria-label="Learner summary">
      {[['Total learners',summary.total],['Active learners',summary.active],['New admissions',summary.newAdmissions],['Awaiting placement',summary.awaitingPlacement],['Complete records',summary.complete],['Incomplete records',summary.incomplete]].map(([label,value])=><article className="school-module-stat" key={String(label)}><small>{label}</small><strong>{value}</strong><span>From saved learner records</span></article>)}
    </section>
    <div className="learner-tabs"><button className={tab==='register'?'is-active':''} onClick={()=>setTab('register')}>Learner register</button><button className={tab==='import'?'is-active':''} onClick={()=>setTab('import')}>Bulk import</button><button className={tab==='incomplete'?'is-active':''} onClick={()=>{setTab('incomplete');setCompletionFilter('ALL');}}>Incomplete records <span>{summary.incomplete}</span></button></div>

    {showRegister&&<section className="school-panel"><div className="school-panel-heading"><div><h2>Register a new learner</h2><p>Name is required. Other profile information can be completed later.</p></div></div><form className="learner-form-grid" onSubmit={registerLearner}>
      <label className="learner-wide">Full learner name<input required maxLength={160} value={register.fullName} onChange={e=>setRegister({...register,fullName:e.target.value})}/></label>
      <label>Class placement<select value={register.classId} onChange={e=>setRegister({...register,classId:e.target.value})}><option value="">Pending placement</option>{classes.map(x=><option key={x.Class_ID} value={x.Class_ID}>{x.Class_Name}</option>)}</select></label>
      <label>Academic year{register.classId&&<span className="learner-required">Required for class placement</span>}<select required={Boolean(register.classId)} value={register.academicYearId} onChange={e=>setRegister({...register,academicYearId:e.target.value})}><option value="">Select academic year</option>{years.map(x=><option key={x.Academic_Year_ID} value={x.Academic_Year_ID}>{x.Academic_Year_Name}</option>)}</select></label>
      <label>Date of birth<input inputMode="numeric" placeholder="DD/MM/YYYY" value={register.dateOfBirth} onChange={e=>setRegister({...register,dateOfBirth:e.target.value})}/></label>
      <label>Gender<select value={register.gender} onChange={e=>setRegister({...register,gender:e.target.value})}><option value="">Not provided</option><option>Female</option><option>Male</option><option>Other</option></select></label>
      <label>Admission date<input inputMode="numeric" placeholder="DD/MM/YYYY" value={register.admissionDate} onChange={e=>setRegister({...register,admissionDate:e.target.value})}/></label>
      <label>Nationality<input value={register.nationality} onChange={e=>setRegister({...register,nationality:e.target.value})}/></label>
      <label className="learner-wide">Residential address<input value={register.residentialAddress} onChange={e=>setRegister({...register,residentialAddress:e.target.value})}/></label>
      <label className="learner-wide">Previous school<input value={register.previousSchool} onChange={e=>setRegister({...register,previousSchool:e.target.value})}/></label>
      <div className="learner-form-actions"><button className="button button--primary" disabled={saving}>{saving?'Saving…':'Save learner'}</button><button type="button" className="button button--outline" onClick={()=>setShowRegister(false)} disabled={saving}>Cancel</button></div>
    </form></section>}

    {tab==='import'&&<section className="school-panel"><div className="school-panel-heading"><div><h2>Import existing learners</h2><p>Upload Excel or CSV. Learner name and active class are required; the remaining columns are optional. Preview does not create Learner IDs or save learner records. Upload diagnostics are recorded separately in the import logbook.</p></div></div>
      <div className="learner-import-guidance"><strong>Spreadsheet columns</strong><span>Use the downloaded headings. Only Learner Name and Class are mandatory. Dates should use DD/MM/YYYY (day/month/year); the system also recognises valid ISO dates. Guardian name and phone must be supplied together. Optional details are saved to the school workbook when provided.</span></div>
      <div className="learner-import-controls"><button type="button" className="button button--outline" onClick={downloadTemplate} disabled={saving}>Download CSV template</button><label>Academic year<select value={academicYearId} onChange={e=>setAcademicYearId(e.target.value)}><option value="">Select academic year</option>{years.map(x=><option key={x.Academic_Year_ID} value={x.Academic_Year_ID}>{x.Academic_Year_Name}</option>)}</select></label><label className="learner-file-picker">Choose Excel or CSV<input type="file" accept=".xlsx,.xls,.csv" onChange={readImportFile} disabled={saving}/></label></div>
      {fileName&&<p className="learner-file-name">Selected: {fileName}</p>}
      {preview.length>0&&<>{(fileDiagnostics.length>0||preview.some(x=>x.warnings?.length>0||x.errors?.length>0))&&<div className="learner-import-guidance" role="alert"><strong>Spreadsheet issues detected</strong><span>Some spreadsheet details need attention. The system has prepared valid details, skipped unsafe optional fields and marked rows missing required details for exclusion. Review the diagnostic log before continuing.</span><div className="learner-form-actions"><button type="button" className="button button--outline" onClick={downloadDiagnosticLog}>Download diagnostic log</button>{!diagnosticsAcknowledged&&<><button type="button" className="button button--primary" onClick={()=>setDiagnosticsAcknowledged(true)} disabled={saving}>Skip &amp; Continue</button><button type="button" className="button button--outline" onClick={()=>{setPreview([]);setFileName('');setFileDiagnostics([]);setDiagnosticsAcknowledged(false);setConfirmDuplicates(false);setImportBatchId('');setImportBatchKey('');}}>Cancel</button></>}</div></div>}<div className="learner-preview-summary"><span><strong>{preview.filter(x=>x.valid&&!x.possibleDuplicate).length}</strong> ready</span><span><strong>{preview.filter(x=>x.valid&&x.possibleDuplicate).length}</strong> possible duplicates</span><span><strong>{preview.filter(x=>!x.valid).length}</strong> rejected</span></div>
        {preview.some(x=>x.valid&&x.possibleDuplicate)&&<label className="learner-duplicate-confirm"><input type="checkbox" checked={confirmDuplicates} onChange={e=>setConfirmDuplicates(e.target.checked)}/> I reviewed the flagged rows and confirm that any same-name learners are different individuals.</label>}
        <div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Spreadsheet row</th><th>Learner</th><th>Class</th><th>Supplied details</th><th>Validation</th></tr></thead><tbody>{preview.map(x=><tr key={x.sourceRowNumber}><td>{x.sourceRowNumber}</td><td>{x.fullName||'—'}</td><td>{x.className||'—'}</td><td>{[['Date of birth',x.dateOfBirth],['Gender',x.gender],['Admission date',x.admissionDate],['Admission number',x.admissionNumber],['Nationality',x.nationality],['Address',x.residentialAddress],['Previous school',x.previousSchool],['Guardian',x.guardianName],['Guardian phone',x.guardianPhone],['Relationship',x.guardianRelationship],['Guardian email',x.guardianEmail]].filter(([,value])=>Boolean(value)).map(([label,value])=>label+': '+value).join(' · ')||'No optional details supplied'}</td><td>{!x.valid?<span className="learner-status learner-status--error">{x.errors.join(' ')}</span>:x.possibleDuplicate?<span className="learner-status learner-status--warning">Possible duplicate — review</span>:x.warnings?.length?<span className="learner-status learner-status--warning">Ready; some optional fields skipped: {x.warnings.join(' ')}</span>:<span className="learner-status learner-status--success">Ready</span>}</td></tr>)}</tbody></table></div>
        <button className="button button--primary" disabled={saving||!preview.some(x=>x.valid)||((fileDiagnostics.length>0||preview.some(x=>x.warnings?.length>0||x.errors?.length>0))&&!diagnosticsAcknowledged)||(preview.some(x=>x.valid&&x.possibleDuplicate)&&!confirmDuplicates)} onClick={()=>void commitImport()}>{saving?'Importing…':'Confirm and import '+preview.filter(x=>x.valid).length+' learners'}</button>
      </>}
    </section>}

    {(tab==='register'||tab==='incomplete')&&<section className="school-panel school-module-records"><div className="school-panel-heading"><div><h2>{tab==='incomplete'?'Learner records requiring completion':'Learner register'}</h2><p>{tab==='incomplete'?'Complete missing details without changing the learner’s permanent ID.':'Search and manage the school’s saved learner records.'}</p></div><button type="button" className="button button--outline button--small" onClick={exportLearners}>Export CSV</button></div>
      <div className="school-module-toolbar"><input type="search" placeholder="Search learner name, ID or class" value={search} onChange={e=>setSearch(e.target.value)}/><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="ALL">All enrolment statuses</option><option value="ACTIVE">Active</option><option value="PENDING_PLACEMENT">Pending placement</option><option value="WITHDRAWN">Withdrawn</option><option value="TRANSFERRED_OUT">Transferred out</option><option value="GRADUATED">Graduated</option></select>{tab==='incomplete'&&<select value={completionFilter} onChange={e=>setCompletionFilter(e.target.value)}><option value="ALL">All incomplete</option><option value="BASIC_RECORD">Basic record</option><option value="IN_PROGRESS">In progress</option></select>}</div>
      {loading?<p className="learner-loading">Loading learner records…</p>:<div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Learner ID</th><th>Learner name</th><th>Class</th><th>Enrolment</th><th>Record completion</th><th>Missing information</th><th>Action</th></tr></thead><tbody>{(tab==='incomplete'?filtered.filter(x=>x.Record_Completion_Status!=='COMPLETE'):filtered).map(x=><tr key={x.Learner_ID}><td><strong>{x.Learner_ID}</strong></td><td>{x.Full_Name}</td><td>{x.Class_Name||'Pending placement'}</td><td>{x.Learner_Status}</td><td><span className={'learner-status learner-status--'+(x.Record_Completion_Status==='COMPLETE'?'success':x.Record_Completion_Status==='IN_PROGRESS'?'warning':'muted')}>{x.Record_Completion_Status?.replace('_',' ')||'BASIC RECORD'}</span></td><td>{x.Missing_Information?.join(', ')||'—'}</td><td><button className="button button--outline button--small" onClick={()=>openEdit(x)}>Complete / Edit</button></td></tr>)}
        {!filtered.length&&<tr><td colSpan={7}><div className="school-module-empty"><strong>{tab==='incomplete'?'No incomplete learner records':'No learner records found'}</strong><p>{tab==='incomplete'?'All current learner records meet the completion rules.':'Register a learner or import an existing class list.'}</p></div></td></tr>}</tbody></table></div>}
    </section>}

    {editing&&<div className="learner-modal-backdrop" role="presentation"><section className="school-panel learner-edit-modal" role="dialog" aria-modal="true" aria-labelledby="learner-edit-title"><div className="school-panel-heading"><div><h2 id="learner-edit-title">Complete learner record</h2><p>{editing.Learner_ID} — this permanent ID cannot be changed.</p></div><button className="button button--outline button--small" type="button" onClick={()=>setEditing(null)}>Close</button></div><form className="learner-form-grid" onSubmit={saveEdit}>
      <label className="learner-wide">Full learner name<input required value={editForm.fullName} onChange={e=>setEditForm({...editForm,fullName:e.target.value})}/></label><label>Date of birth<input inputMode="numeric" placeholder="DD/MM/YYYY" value={editForm.dateOfBirth} onChange={e=>setEditForm({...editForm,dateOfBirth:e.target.value})}/></label><label>Gender<select value={editForm.gender} onChange={e=>setEditForm({...editForm,gender:e.target.value})}><option value="">Not provided</option><option>Female</option><option>Male</option><option>Other</option></select></label><label>Admission date<input inputMode="numeric" placeholder="DD/MM/YYYY" value={editForm.admissionDate} onChange={e=>setEditForm({...editForm,admissionDate:e.target.value})}/></label><label>Nationality<input value={editForm.nationality} onChange={e=>setEditForm({...editForm,nationality:e.target.value})}/></label><label className="learner-wide">Residential address<input value={editForm.residentialAddress} onChange={e=>setEditForm({...editForm,residentialAddress:e.target.value})}/></label><label className="learner-wide">Previous school<input value={editForm.previousSchool} onChange={e=>setEditForm({...editForm,previousSchool:e.target.value})}/></label><div className="learner-wide learner-guardian-heading"><strong>Primary guardian details</strong><span>Both name and telephone are required to complete this part of the record.</span></div><label>Guardian full name<input value={editForm.guardianName} onChange={e=>setEditForm({...editForm,guardianName:e.target.value})}/></label><label>Guardian telephone<input value={editForm.guardianPhone} onChange={e=>setEditForm({...editForm,guardianPhone:e.target.value})}/></label><label>Relationship<input placeholder="Parent, guardian…" value={editForm.guardianRelationship} onChange={e=>setEditForm({...editForm,guardianRelationship:e.target.value})}/></label><label>Guardian email<input type="email" value={editForm.guardianEmail} onChange={e=>setEditForm({...editForm,guardianEmail:e.target.value})}/></label><div className="learner-form-actions"><button className="button button--primary" disabled={saving}>{saving?'Saving…':'Save profile'}</button></div>
    </form></section></div>}

    {feedback&&<div className={'academic-operation-float is-'+feedback.status} role={feedback.status==='error'?'alert':'status'} aria-live="polite">{feedback.status==='processing'?<span className="school-loading-spinner" aria-hidden="true"/>:<span className="academic-operation-icon" aria-hidden="true">{feedback.status==='success'?'✓':'!'}</span>}<div className="academic-operation-copy"><strong>{feedback.title}</strong><small>{feedback.message}</small>{feedback.status==='processing'&&importProgress.total>0&&<><div className="academic-progress-track"><span style={{width:Math.min(100,Math.round(importProgress.done/importProgress.total*100))+'%'}}/></div><small>{importProgress.done} of {importProgress.total} records processed. Progress reaches 100% only after server responses.</small></>}</div></div>}
  </div>;
}
