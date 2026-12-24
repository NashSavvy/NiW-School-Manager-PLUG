/**
 * Learner register, progressive profile completion and controlled bulk import.
 * Every operation resolves school membership and workbook server-side.
 */
function getSchoolLearnerWorkspace_(params) {
  var context = getSchoolAcademicContext_(params);
  var learners = readLearnerRows_(context.spreadsheet, context.schoolId);
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var history = readLearnerRowsFromSheet_(context.spreadsheet, 'Learner_Class_History', context.schoolId);
  var classById = {};
  classes.forEach(function (item) { classById[String(item.Class_ID)] = item; });
  learners = learners.map(function (item) {
    var displayName = learnerDisplayName_(item);
    var completeness = learnerCompletion_(item, context.spreadsheet, context.schoolId);
    var guardian = learnerPrimaryGuardian_(context.spreadsheet, context.schoolId, item.Learner_ID);
    return Object.assign({}, item, guardian, {
      Full_Name: displayName,
      Class_Name: classById[String(item.Current_Class_ID || '')] ? classById[String(item.Current_Class_ID)].Class_Name : '',
      Record_Completion_Status: completeness.status,
      Missing_Information: completeness.missing
    });
  });
  learners.sort(function (a,b) { return String(a.Full_Name).localeCompare(String(b.Full_Name)); });
  return {
    learners: learners,
    classes: classes.filter(function (item) { return String(item.Class_Status).toUpperCase() === 'ACTIVE'; }),
    academicYears: years,
    classHistory: history,
    summary: {
      total: learners.length,
      active: learners.filter(function (item) { return String(item.Learner_Status).toUpperCase() === 'ACTIVE'; }).length,
      newAdmissions: learners.filter(function (item) { return String(item.Admission_Date || '').slice(0,7) === new Date().toISOString().slice(0,7); }).length,
      awaitingPlacement: learners.filter(function (item) { return !item.Current_Class_ID || String(item.Learner_Status).toUpperCase() === 'PENDING_PLACEMENT'; }).length,
      complete: learners.filter(function (item) { return item.Record_Completion_Status === 'COMPLETE'; }).length,
      incomplete: learners.filter(function (item) { return item.Record_Completion_Status !== 'COMPLETE'; }).length
    }
  };
}

function createSchoolLearner_(params) {
  var input = params.learner || {};
  var fullName = learnerText_(input.fullName || [input.firstName,input.middleName,input.lastName].filter(Boolean).join(' '), 160);
  if (!fullName) throw apiError_('INVALID_LEARNER_NAME', 'Enter the learner’s name.');
  var classId = String(input.classId || '').trim();
  var yearId = String(input.academicYearId || '').trim();
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var classRecord = classId ? learnerFindClass_(context, classId) : null;
    if (classId && !classRecord) throw apiError_('CLASS_NOT_FOUND', 'Select a class configured for this school.');
    var year = yearId ? readAcademicRows_(context.spreadsheet,'Academic_Years',context.schoolId).find(function(x){return String(x.Academic_Year_ID)===yearId;}) : null;
    if (classId && !year) throw apiError_('ACADEMIC_YEAR_REQUIRED', 'Select the academic year for this class placement.');
    var now = new Date().toISOString(), id = learnerNewId_();
    var record = {
      Learner_ID:id, School_ID:context.schoolId, Admission_Number:learnerText_(input.admissionNumber,60),
      First_Name:learnerNameParts_(fullName,input.firstName,input.middleName,input.lastName).firstName, Middle_Name:learnerNameParts_(fullName,input.firstName,input.middleName,input.lastName).middleName,
      Last_Name:learnerNameParts_(fullName,input.firstName,input.middleName,input.lastName).lastName, Date_of_Birth:learnerDate_(input.dateOfBirth),
      Gender:learnerText_(input.gender,30), Admission_Date:learnerDate_(input.admissionDate),
      Current_Class_ID:classId, Learner_Status:classId?'ACTIVE':'PENDING_PLACEMENT',
      Created_At:now, Updated_At:now, Full_Name:fullName, Nationality:learnerText_(input.nationality,60),
      Residential_Address:learnerText_(input.residentialAddress,300), Previous_School:learnerText_(input.previousSchool,160)
    };
    appendLearnerRecord_(context.spreadsheet,'Learners',record);
    try {
      if (classId) appendLearnerHistory_(context, id, yearId, classId, learnerDate_(input.placementDate) || now.slice(0,10), 'INITIAL_PLACEMENT');
      writeAcademicAudit_(context,'CREATE_LEARNER','LEARNERS','LEARNER',id,'Registered learner '+fullName+' ('+id+').');
    } catch (error) {
      learnerDeleteById_(context.spreadsheet,'Learners','Learner_ID',id,context.schoolId);
      learnerDeleteById_(context.spreadsheet,'Learner_Class_History','Learner_ID',id,context.schoolId);
      throw error;
    }
    return Object.assign({},record,{Record_Completion_Status:learnerCompletion_(record,context.spreadsheet,context.schoolId).status});
  } finally { lock.releaseLock(); }
}

function updateSchoolLearner_(params) {
  var id = learnerText_(params.learnerId,80);
  var input = params.learner || {};
  if (!id) throw apiError_('INVALID_LEARNER_ID','A valid learner ID is required.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet=context.spreadsheet.getSheetByName('Learners'), values=sheet.getDataRange().getValues();
    var headers=values[0].map(String), schoolIndex=headers.indexOf('School_ID'), idIndex=headers.indexOf('Learner_ID'), row=-1;
    for(var i=1;i<values.length;i++) if(String(values[i][schoolIndex])===context.schoolId && String(values[i][idIndex])===id){if(row!==-1)throw apiError_('DUPLICATE_LEARNER_ID','Duplicate learner IDs were found. No changes were made.');row=i+1;}
    if(row<0)throw apiError_('LEARNER_NOT_FOUND','The learner was not found in this school.');
    var before=values[row-1].slice(), allowed={
      fullName:'Full_Name', firstName:'First_Name', middleName:'Middle_Name', lastName:'Last_Name',
      dateOfBirth:'Date_of_Birth', gender:'Gender', admissionDate:'Admission_Date',
      admissionNumber:'Admission_Number', nationality:'Nationality', residentialAddress:'Residential_Address',
      previousSchool:'Previous_School'
    };
    Object.keys(allowed).forEach(function(key){if(Object.prototype.hasOwnProperty.call(input,key)){var value=input[key];if(key==='dateOfBirth'||key==='admissionDate')value=learnerDate_(value);else value=learnerText_(value,key==='residentialAddress'?300:160);var index=headers.indexOf(allowed[key]);if(index>=0)values[row-1][index]=value;}});
    var fullIndex=headers.indexOf('Full_Name'), firstIndex=headers.indexOf('First_Name'), middleIndex=headers.indexOf('Middle_Name'), lastIndex=headers.indexOf('Last_Name');
    var hasStructuredName=['firstName','middleName','lastName'].some(function(key){return Object.prototype.hasOwnProperty.call(input,key);});
    var submittedFull=Object.prototype.hasOwnProperty.call(input,'fullName')?learnerText_(input.fullName,160):'';
    var existingFull=fullIndex>=0?String(values[row-1][fullIndex]||''):'';
    var sourceFull=submittedFull||existingFull||[firstIndex>=0?values[row-1][firstIndex]:'',middleIndex>=0?values[row-1][middleIndex]:'',lastIndex>=0?values[row-1][lastIndex]:''].filter(Boolean).join(' ');
    var parts=learnerNameParts_(sourceFull,hasStructuredName?input.firstName:'',hasStructuredName?input.middleName:'',hasStructuredName?input.lastName:'');
    var full=parts.fullName;
    if(!full)throw apiError_('INVALID_LEARNER_NAME','A learner name is required.');
    if(firstIndex>=0)values[row-1][firstIndex]=parts.firstName;
    if(middleIndex>=0)values[row-1][middleIndex]=parts.middleName;
    if(lastIndex>=0)values[row-1][lastIndex]=parts.lastName;
    if(fullIndex>=0)values[row-1][fullIndex]=full;
    var updated=headers.indexOf('Updated_At');if(updated>=0)values[row-1][updated]=new Date().toISOString();
    sheet.getRange(row,1,1,headers.length).setValues([values[row-1]]);
    try{if(Object.prototype.hasOwnProperty.call(input,'guardianName')||Object.prototype.hasOwnProperty.call(input,'guardianPhone'))learnerSavePrimaryGuardian_(context,id,input);
      writeAcademicAudit_(context,'UPDATE_LEARNER','LEARNERS','LEARNER',id,'Updated learner profile '+id+'.');}
    catch(error){sheet.getRange(row,1,1,headers.length).setValues([before]);throw error;}
    var saved={};headers.forEach(function(h,j){saved[h]=learnerSerialise_(values[row-1][j]);});
    var completion=learnerCompletion_(saved,context.spreadsheet,context.schoolId), guardian=learnerPrimaryGuardian_(context.spreadsheet,context.schoolId,id);
    return Object.assign({},saved,guardian,{Full_Name:learnerDisplayName_(saved),Record_Completion_Status:completion.status,Missing_Information:completion.missing});
  } finally {lock.releaseLock();}
}

function learnerImportIdentityMatch_(row,existing,classes,seen){
  var name=learnerNormalise_(row.fullName||row.name||'');
  var classId=String(row.classId||'');
  var admission=String(row.admissionNumber||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  var learnerId=String(row.learnerId||'').trim();
  var dob=String(row.dateOfBirth||'').trim();
  var candidates=[];
  function candidate(x){
    var cls=(classes||[]).find(function(c){return String(c.Class_ID)===String(x.Current_Class_ID);});
    return {learnerId:String(x.Learner_ID||''),fullName:learnerDisplayName_(x),className:cls?String(cls.Class_Name):'',admissionNumber:String(x.Admission_Number||''),dateOfBirth:String(x.Date_of_Birth||'')};
  }
  if(learnerId){
    var idMatches=(existing||[]).filter(function(x){return String(x.Learner_ID)===learnerId;});
    if(idMatches.length===1)return {status:'EXISTING',reason:'The supplied permanent Learner ID identifies an existing school record.',learnerId:learnerId,candidates:idMatches.map(candidate)};
    if(idMatches.length>1)return {status:'REVIEW',hardConflict:true,reason:'The supplied Learner ID appears more than once in this school register. Resolve the duplicate ID before adding this row.',candidates:idMatches.map(candidate)};
    var sameNameForUnknownId=(existing||[]).filter(function(x){return learnerNormalise_(learnerDisplayName_(x))===name;});
    return {status:'REVIEW',hardConflict:true,reason:'The supplied Learner ID was not found in this school register. Correct or clear the ID before adding this row.',candidates:sameNameForUnknownId.map(candidate)};
  }
  if(admission){
    var admissionMatches=(existing||[]).filter(function(x){return String(x.Admission_Number||'').toUpperCase().replace(/[^A-Z0-9]/g,'')===admission;});
    if(admissionMatches.length===1){
      var match=admissionMatches[0],sameName=learnerNormalise_(learnerDisplayName_(match))===name;
      var sameDob=!dob||!match.Date_of_Birth||String(match.Date_of_Birth)===dob;
      if(sameName&&sameDob)return {status:'EXISTING',reason:'The unique admission number matches an existing learner and the supplied identity details are consistent.',learnerId:String(match.Learner_ID),candidates:[candidate(match)]};
      return {status:'REVIEW',hardConflict:true,reason:'The admission number is already assigned to an existing learner, but the supplied name or date of birth differs. Resolve this identifier conflict before adding.',candidates:[candidate(match)]};
    }
    if(admissionMatches.length>1)return {status:'REVIEW',hardConflict:true,reason:'This admission number is already assigned to multiple records. Resolve the duplicate admission number before adding.',candidates:admissionMatches.map(candidate)};
  }
  var possible=(existing||[]).filter(function(x){return learnerNormalise_(learnerDisplayName_(x))===name;});
  if(possible.length)return {status:'REVIEW',reason:'A learner with the same name already exists in this school. Compare class, date of birth and admission details before deciding whether this is a different person.',candidates:possible.map(candidate)};
  var seenAdmission=admission&&seen['admission:'+admission];
  var seenName=name+'|'+classId;
  var seenNameMatch=seen['nameclass:'+seenName];
  if(seenAdmission||seenNameMatch)return {status:'REVIEW',reason:'Another row in this upload has the same admission number or learner name and class. Check both rows before adding.',candidates:[]};
  if(admission)seen['admission:'+admission]=true;
  seen['nameclass:'+seenName]=true;
  return {status:'NEW',reason:'No existing learner match was found. This row is a new learner candidate pending administrator approval.',candidates:[]};
}
function learnerImportOptionalFields_(row) {
  var errors=[];
  function read(key,max,label) {
    var raw=String(row[key]===undefined||row[key]===null?'':row[key]).trim();
    if(raw.length>max){errors.push(label+' exceeds '+max+' characters; this field was skipped.');return '';}
    return raw;
  }
  var dateOfBirth='', admissionDate='';
  try { dateOfBirth=learnerDate_(row.dateOfBirth); } catch(error) { errors.push('Date of birth is invalid; this field was skipped.'); }
  try { admissionDate=learnerDate_(row.admissionDate); } catch(error) { errors.push('Admission date is invalid; this field was skipped.'); }
  var gender=read('gender',30,'Gender');
  if(gender) {
    var canonical={female:'Female',f:'Female',male:'Male',m:'Male',other:'Other'};
    if(!canonical[gender.toLowerCase()]) { errors.push('Gender is not recognised; this field was skipped.'); gender=''; }
    else gender=canonical[gender.toLowerCase()];
  }
  var admissionNumber=read('admissionNumber',60,'Admission number');
  var nationality=read('nationality',60,'Nationality');
  var residentialAddress=read('residentialAddress',300,'Residential address');
  var previousSchool=read('previousSchool',160,'Previous school');
  var guardianName=read('guardianName',160,'Guardian name');
  var guardianPhone=read('guardianPhone',40,'Guardian phone');
  var guardianRelationship=read('guardianRelationship',60,'Guardian relationship');
  var guardianEmail=read('guardianEmail',160,'Guardian email');
  if((guardianName&&!guardianPhone)||(!guardianName&&guardianPhone)) {
    errors.push('Guardian name and phone must be supplied together; guardian details were skipped.');
    guardianName=''; guardianPhone=''; guardianRelationship=''; guardianEmail='';
  }
  if(guardianPhone&&!/^[+0-9()\-\s]{7,40}$/.test(guardianPhone)) {
    errors.push('Guardian phone format is invalid; guardian details were skipped.');
    guardianName=''; guardianPhone=''; guardianRelationship=''; guardianEmail='';
  }
  if(guardianEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guardianEmail)) {
    errors.push('Guardian email is invalid; only the email field was skipped.');
    guardianEmail='';
  }
  if((guardianRelationship||guardianEmail)&&!guardianName) {
    errors.push('Guardian relationship or email requires guardian name and phone; dependent guardian details were skipped.');
    guardianRelationship=''; guardianEmail='';
  }
  return {values:{dateOfBirth:dateOfBirth,gender:gender,admissionDate:admissionDate,admissionNumber:admissionNumber,
    nationality:nationality,residentialAddress:residentialAddress,previousSchool:previousSchool,
    guardianName:guardianName,guardianPhone:guardianPhone,guardianRelationship:guardianRelationship,guardianEmail:guardianEmail},errors:errors};
}
function previewSchoolLearnerImport_(params) {
  var rows=params.rows;
  if(!Array.isArray(rows)||!rows.length||rows.length>500)throw apiError_('INVALID_IMPORT_ROWS','Upload between 1 and 500 learner rows per preview.');
  var yearId=learnerText_(params.academicYearId,80);
  if(!yearId)throw apiError_('ACADEMIC_YEAR_REQUIRED','Select the academic year for this import.');
  var context=getSchoolAcademicContext_(params);
  var years=readAcademicRows_(context.spreadsheet,'Academic_Years',context.schoolId);
  if(!years.some(function(x){return String(x.Academic_Year_ID)===yearId;}))throw apiError_('ACADEMIC_YEAR_NOT_FOUND','Select an academic year belonging to this school.');
  var classes=readAcademicRows_(context.spreadsheet,'Classes',context.schoolId).filter(function(x){return String(x.Class_Status).toUpperCase()==='ACTIVE';});
  var existing=readLearnerRows_(context.spreadsheet,context.schoolId);
  var diagnosticBatchId=learnerText_(params.importBatchId,100);
  if(!diagnosticBatchId)throw apiError_('IMPORT_DIAGNOSTIC_REFERENCE_REQUIRED','A diagnostic reference is required for this upload.');
  learnerRequireHeaders_(context.spreadsheet,'Data_Import_Errors',['Error_ID','Import_Batch_ID','School_ID','Row_Number','Field_Name','Submitted_Value','Error_Type','Error_Description','Resolution_Status','Resolved_By','Resolved_At']);
  var seen={};
  var preview=rows.map(function(row,index){
    var submittedName=learnerText_(row.fullName||row.name||[row.firstName,row.middleName,row.lastName].filter(Boolean).join(' '),160);
    var nameParts=learnerNameParts_(submittedName,row.firstName,row.middleName,row.lastName);
    var name=nameParts.fullName, label=learnerText_(row.className||row.class,80);
    var classRecord=classes.find(function(c){return String(c.Class_ID)===String(row.classId||'');}) ||
      classes.find(function(c){return learnerNormalise_(c.Class_Name)===learnerNormalise_(label)||learnerNormalise_(c.Class_Code)===learnerNormalise_(label);});
    var optional=learnerImportOptionalFields_(row), errors=[];
    if(!name)errors.push('Learner name is required.');
    if(!classRecord)errors.push(label?'Class "'+label+'" does not match an active class in Academic Setup.':'Class is required.');
    var identity=learnerImportIdentityMatch_(Object.assign({},row,optional.values,{fullName:name,classId:classRecord?String(classRecord.Class_ID):''}),existing,classes,seen);
    return Object.assign({sourceRowNumber:Number(row.sourceRowNumber||index+2),fullName:name,firstName:nameParts.firstName,middleName:nameParts.middleName,lastName:nameParts.lastName,classId:classRecord?String(classRecord.Class_ID):'',className:classRecord?classRecord.Class_Name:label,errors:errors,warnings:optional.errors,possibleDuplicate:identity.status!=='NEW',matchStatus:identity.status,matchReason:identity.reason,matchedLearnerId:identity.learnerId||'',matchCandidates:identity.candidates||[],hardConflict:identity.hardConflict===true,resolution:identity.status==='NEW'?'ADD':'SKIP',valid:errors.length===0},optional.values);
  });
  var diagnosticMessages=[];
  (Array.isArray(params.fileDiagnostics)?params.fileDiagnostics:[]).slice(0,50).forEach(function(message){diagnosticMessages.push({row:1,type:'FILE_STRUCTURE',value:'',message:String(message).slice(0,500)});});
  preview.forEach(function(item){(item.errors||[]).forEach(function(message){diagnosticMessages.push({row:item.sourceRowNumber,type:'REQUIRED_FIELD_REJECTED',value:item.fullName,message:message});});(item.warnings||[]).forEach(function(message){diagnosticMessages.push({row:item.sourceRowNumber,type:'OPTIONAL_FIELD_SKIPPED',value:item.fullName,message:message});});});
  diagnosticMessages.forEach(function(item){var logged=learnerRecordImportErrorSafe_(context,diagnosticBatchId,item.row,item.value,item.type,item.message);if(!logged.recorded)throw apiError_('IMPORT_DIAGNOSTIC_LOG_FAILED','The upload diagnostics could not be recorded. No learner data was changed. Please retry or contact support.');});
  return {rows:preview,validCount:preview.filter(function(x){return x.valid&&x.matchStatus==='NEW';}).length,
    possibleDuplicateCount:preview.filter(function(x){return x.valid&&x.matchStatus==='REVIEW';}).length,
    existingMatchCount:preview.filter(function(x){return x.valid&&x.matchStatus==='EXISTING';}).length,
    rejectedCount:preview.filter(function(x){return !x.valid;}).length,diagnosticCount:diagnosticMessages.length,academicYearId:yearId};
}

function commitSchoolLearnerImport_(params) {
  var batchId=learnerText_(params.importBatchId,100), importKey=learnerText_(params.importKey,120);
  var rows=params.rows;
  if(!batchId||!importKey||!Array.isArray(rows)||!rows.length||rows.length>100)
    throw apiError_('INVALID_IMPORT_BATCH','A batch reference, import key and 1–100 rows are required.');
  var yearId=learnerText_(params.academicYearId,80);
  var context=getSchoolAcademicContext_(params), lock=LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var spreadsheet=context.spreadsheet;
    var batchSheet=spreadsheet.getSheetByName('Data_Import_Batches');
    var rowSheet=spreadsheet.getSheetByName('Data_Import_Rows');
    var errorsSheet=spreadsheet.getSheetByName('Data_Import_Errors');
    if(!batchSheet||!rowSheet||!errorsSheet)
      throw apiError_('IMPORT_SCHEMA_UNAVAILABLE','The import worksheets are unavailable. Update the school workbook schema first.');

    // Validate every destination before the first write. A valid-looking but
    // incomplete header row must never silently discard record properties.
    learnerRequireHeaders_(spreadsheet,'Learners',['Learner_ID','School_ID','Admission_Number','First_Name','Middle_Name','Last_Name','Date_of_Birth','Gender','Admission_Date','Current_Class_ID','Learner_Status','Created_At','Updated_At','Full_Name','Nationality','Residential_Address','Previous_School']);
    learnerRequireHeaders_(spreadsheet,'Learner_Class_History',['History_ID','School_ID','Learner_ID','Academic_Year_ID','Class_ID','Start_Date','End_Date','Status','Change_Reason','Changed_By','Created_At']);
    learnerRequireHeaders_(spreadsheet,'Guardian_Contacts',['Guardian_ID','School_ID','First_Name','Last_Name','Phone_Number','Alternate_Phone','Email_Address','Residential_Address','Created_At','Updated_At']);
    learnerRequireHeaders_(spreadsheet,'Learner_Guardians',['Learner_Guardian_ID','School_ID','Learner_ID','Guardian_ID','Relationship','Is_Primary_Contact','Is_Emergency_Contact','Can_Collect_Learner','Relationship_Status','Approved_By','Created_At']);
    learnerRequireHeaders_(spreadsheet,'Data_Import_Batches',['Import_Batch_ID','School_ID','Import_Type','Uploaded_By','Upload_Date','Records_Received','Records_Validated','Records_Rejected','Import_Status','Approved_By','Completed_At','Import_Key','Academic_Year_ID','Created_At','Records_Succeeded','Records_Pending']);
    learnerRequireHeaders_(spreadsheet,'Data_Import_Rows',['Import_Row_ID','School_ID','Import_Batch_ID','Import_Key','Source_Row_Number','Row_Fingerprint','Learner_ID','Submitted_Name','Class_ID','Row_Status','Error_Details','Created_At','Updated_At']);
    learnerRequireHeaders_(spreadsheet,'Data_Import_Errors',['Error_ID','Import_Batch_ID','School_ID','Row_Number','Field_Name','Submitted_Value','Error_Type','Error_Description','Resolution_Status','Resolved_By','Resolved_At']);
    learnerRequireHeaders_(spreadsheet,'School_Audit_Logs',['Log_ID','School_ID','User_ID','Action','Module','Entity_Type','Entity_ID','Timestamp','Change_Summary','Outcome','Request_ID']);

    var batchRows=learnerReadObjects_(batchSheet);
    var existingBatch=batchRows.find(function(x){return String(x.Import_Batch_ID)===batchId&&String(x.School_ID)===context.schoolId;});
    if(existingBatch&&String(existingBatch.Import_Key)!==importKey)
      throw apiError_('IMPORT_KEY_CONFLICT','This import batch reference is already in use.');
    if(!existingBatch) {
      learnerAppend_(batchSheet,{Import_Batch_ID:batchId,School_ID:context.schoolId,Import_Type:'LEARNERS',Uploaded_By:context.membership.userId||'',Upload_Date:new Date().toISOString(),Records_Received:Number(params.totalRows||rows.length),Records_Validated:0,Records_Rejected:0,Import_Status:'IN_PROGRESS',Approved_By:context.membership.userId||'',Completed_At:'',Import_Key:importKey,Academic_Year_ID:yearId,Created_At:new Date().toISOString(),Records_Succeeded:0,Records_Pending:rows.length});
    }
    var storedRows=learnerReadObjects_(rowSheet), created=[], skipped=[], failed=[];
    var classes=readAcademicRows_(spreadsheet,'Classes',context.schoolId);
    var years=readAcademicRows_(spreadsheet,'Academic_Years',context.schoolId);
    if(!years.some(function(y){return String(y.Academic_Year_ID)===yearId;}))
      throw apiError_('ACADEMIC_YEAR_NOT_FOUND','The academic year is unavailable.');

    rows.forEach(function(item) {
      var sourceRow=Number(item.sourceRowNumber), name=learnerText_(item.fullName,160), classId=learnerText_(item.classId,80);
      var prior=storedRows.find(function(x){return String(x.School_ID)===context.schoolId&&String(x.Import_Key)===importKey&&String(x.Source_Row_Number)===String(sourceRow);});
      if(prior&&String(prior.Row_Status)==='SUCCEEDED') {
        skipped.push({sourceRowNumber:sourceRow,learnerId:prior.Learner_ID}); return;
      }
      if(prior&&String(prior.Row_Status)==='ROLLBACK_FAILED') {
        var integrityMessage='A previous attempt for this row has an unresolved rollback integrity issue. Administrator review is required before retry.';
        failed.push({sourceRowNumber:sourceRow,error:integrityMessage}); return;
      }
      var classRecord=classes.find(function(c){return String(c.Class_ID)===classId&&String(c.Class_Status).toUpperCase()==='ACTIVE';});
      var optional=learnerImportOptionalFields_(item);
      var rowWarnings=(Array.isArray(item.warnings)?item.warnings:[]).concat(optional.errors||[]);
      if(!name||!classRecord||(rowWarnings.length&&params.skipInvalidOptionalFields!==true)) {
        var invalidMessage=(!name?'Learner name is required. ':'')+(!classRecord?'A valid active class is required. ':'')+(rowWarnings.length&&params.skipInvalidOptionalFields!==true?'Optional field issues require explicit Skip & Continue acknowledgement.':'');
        failed.push({sourceRowNumber:sourceRow,error:invalidMessage});
        learnerRecordImportErrorSafe_(context,batchId,sourceRow,name+' / '+classId,'VALIDATION',invalidMessage);
        return;
      }
      var identity=learnerImportIdentityMatch_(item,readLearnerRows_(spreadsheet,context.schoolId),classes,{});
      var resolution=String(item.resolution||'').toUpperCase();
      if(resolution==='SKIP') { skipped.push({sourceRowNumber:sourceRow,learnerId:identity.learnerId||''}); return; }
      if(resolution!=='ADD'&&resolution!=='ADD_AS_NEW') {
        failed.push({sourceRowNumber:sourceRow,error:'This row has not been approved for addition. Select Add as a new learner or Skip.'}); return;
      }
      if(identity.hardConflict) {
        var conflictMessage=identity.reason||'The supplied identifier conflicts with an existing school record. Correct the identifier before adding this row.';
        failed.push({sourceRowNumber:sourceRow,error:conflictMessage,matchedLearnerId:identity.learnerId||''});
        learnerRecordImportErrorSafe_(context,batchId,sourceRow,name,'IDENTITY_CONFLICT',conflictMessage);
        return;
      }
      if(identity.status==='EXISTING') {
        var alreadyExists='This learner is already in the school register. The existing record was not duplicated.';
        failed.push({sourceRowNumber:sourceRow,error:alreadyExists,matchedLearnerId:identity.learnerId});
        learnerRecordImportErrorSafe_(context,batchId,sourceRow,name,'EXISTING_LEARNER_NOT_ADDED',alreadyExists);
        return;
      }
      if(identity.status==='REVIEW'&&(resolution!=='ADD_AS_NEW'||item.confirmDifferentLearner!==true)) {
        var reviewMessage='A possible existing learner was found. Select an existing record to review it, or explicitly confirm Add as a different learner.';
        failed.push({sourceRowNumber:sourceRow,error:reviewMessage});
        learnerRecordImportErrorSafe_(context,batchId,sourceRow,name,'POSSIBLE_DUPLICATE_REVIEW',reviewMessage);
        return;
      }

      var warningLogFailed=false;
      rowWarnings.forEach(function(warning){var logged=learnerRecordImportErrorSafe_(context,batchId,sourceRow,name,'OPTIONAL_FIELD_SKIPPED',String(warning));if(!logged.recorded)warningLogFailed=true;});
      if(warningLogFailed){failed.push({sourceRowNumber:sourceRow,error:'The import diagnostic could not be recorded. No learner record was created for this row; contact the school administrator or NiW support.'});return;}
      var id=learnerNewId_(), now=new Date().toISOString(), fields=optional.values;
      var historyId=learnerNewId_().replace('LRN-','LCH-');
      var importRowId=learnerNewId_().replace('LRN-','LIR-');
      var guardianId='', guardianLinkId='';
      var learnerWritten=false, historyWritten=false, guardianWritten=false, guardianLinkWritten=false, importRowWritten=false;
      var nameParts=learnerNameParts_(name,item.firstName,item.middleName,item.lastName);
      var record={Learner_ID:id,School_ID:context.schoolId,Admission_Number:fields.admissionNumber,First_Name:nameParts.firstName,Middle_Name:nameParts.middleName,Last_Name:nameParts.lastName,Date_of_Birth:fields.dateOfBirth,Gender:fields.gender,Admission_Date:fields.admissionDate,Current_Class_ID:classId,Learner_Status:'ACTIVE',Created_At:now,Updated_At:now,Full_Name:name,Nationality:fields.nationality,Residential_Address:fields.residentialAddress,Previous_School:fields.previousSchool};
      try {
        appendLearnerRecord_(spreadsheet,'Learners',record); learnerWritten=true;
        appendLearnerRecord_(spreadsheet,'Learner_Class_History',{History_ID:historyId,School_ID:context.schoolId,Learner_ID:id,Academic_Year_ID:yearId,Class_ID:classId,Start_Date:now.slice(0,10),End_Date:'',Status:'CURRENT',Change_Reason:'BULK_IMPORT',Changed_By:context.membership.userId||'',Created_At:now}); historyWritten=true;
        if(fields.guardianName&&fields.guardianPhone) {
          guardianId=learnerNewId_().replace('LRN-','GDN-'); guardianLinkId=learnerNewId_().replace('LRN-','LGN-');
          var guardianParts=learnerNameParts_(fields.guardianName);
          appendLearnerRecord_(spreadsheet,'Guardian_Contacts',{Guardian_ID:guardianId,School_ID:context.schoolId,First_Name:guardianParts.firstName,Last_Name:[guardianParts.middleName,guardianParts.lastName].filter(Boolean).join(' '),Phone_Number:fields.guardianPhone,Alternate_Phone:'',Email_Address:fields.guardianEmail,Residential_Address:'',Created_At:now,Updated_At:now}); guardianWritten=true;
          appendLearnerRecord_(spreadsheet,'Learner_Guardians',{Learner_Guardian_ID:guardianLinkId,School_ID:context.schoolId,Learner_ID:id,Guardian_ID:guardianId,Relationship:fields.guardianRelationship||'Guardian',Is_Primary_Contact:true,Is_Emergency_Contact:true,Can_Collect_Learner:false,Relationship_Status:'ACTIVE',Approved_By:context.membership.userId||'',Created_At:now}); guardianLinkWritten=true;
        }
        // Persist import tracking before the success audit. If tracking fails,
        // the learner and related rows are rolled back rather than orphaned.
        learnerAppend_(rowSheet,{Import_Row_ID:importRowId,School_ID:context.schoolId,Import_Batch_ID:batchId,Import_Key:importKey,Source_Row_Number:sourceRow,Row_Fingerprint:learnerNormalise_(name)+'|'+classId,Learner_ID:id,Submitted_Name:name,Class_ID:classId,Row_Status:'SUCCEEDED',Error_Details:'',Created_At:now,Updated_At:now});
        importRowWritten=true;
        var auditLogId=learnerWriteImportAudit_(context,'IMPORT_LEARNER','LEARNER',id,'Import of '+name+' from batch '+batchId+' is being finalised.','PENDING');
        learnerSetImportAuditOutcome_(context,auditLogId,'SUCCESS','Imported '+name+' from batch '+batchId+'.');
        created.push({sourceRowNumber:sourceRow,learnerId:id,name:name});
        storedRows.push({Import_Row_ID:importRowId,School_ID:context.schoolId,Import_Batch_ID:batchId,Import_Key:importKey,Source_Row_Number:sourceRow,Learner_ID:id,Row_Status:'SUCCEEDED'});
      } catch(error) {
        var rollbackErrors=[];
        function cleanup(label,fn) { try { fn(); } catch(cleanupError) { rollbackErrors.push(label+': '+String(cleanupError&&cleanupError.message||cleanupError)); } }
        cleanup('Data_Import_Rows',function(){learnerDeleteById_(spreadsheet,'Data_Import_Rows','Import_Row_ID',importRowId,context.schoolId);});
        if(guardianLinkId) cleanup('Learner_Guardians',function(){learnerDeleteById_(spreadsheet,'Learner_Guardians','Learner_Guardian_ID',guardianLinkId,context.schoolId);});
        if(guardianId) cleanup('Guardian_Contacts',function(){learnerDeleteById_(spreadsheet,'Guardian_Contacts','Guardian_ID',guardianId,context.schoolId);});
        cleanup('Learner_Class_History',function(){learnerDeleteById_(spreadsheet,'Learner_Class_History','History_ID',historyId,context.schoolId);});
        cleanup('Learners',function(){learnerDeleteById_(spreadsheet,'Learners','Learner_ID',id,context.schoolId);});
        var rollbackFailed=rollbackErrors.length>0;
        var failureMessage=rollbackFailed
          ? 'Save failed and rollback could not be fully verified. Administrator review is required. '+rollbackErrors.join(' | ')
          : 'This row could not be saved. No learner, class-history, guardian or success-tracking record remains; retry after checking the import report.';
        failed.push({sourceRowNumber:sourceRow,error:failureMessage});
        if(rollbackFailed) {
          try {
            learnerMarkImportRowRollbackFailed_(rowSheet,importRowId,context.schoolId,{Import_Row_ID:importRowId,School_ID:context.schoolId,Import_Batch_ID:batchId,Import_Key:importKey,Source_Row_Number:sourceRow,Row_Fingerprint:learnerNormalise_(name)+'|'+classId,Learner_ID:id,Submitted_Name:name,Class_ID:classId,Row_Status:'ROLLBACK_FAILED',Error_Details:failureMessage,Created_At:now,Updated_At:new Date().toISOString()});
            storedRows.push({Import_Row_ID:importRowId,School_ID:context.schoolId,Import_Batch_ID:batchId,Import_Key:importKey,Source_Row_Number:sourceRow,Learner_ID:id,Row_Status:'ROLLBACK_FAILED'});
          } catch(trackingError) { failureMessage+=' Import-integrity tracking also failed: '+String(trackingError&&trackingError.message||trackingError); failed[failed.length-1].error=failureMessage; }
        }
        learnerRecordImportErrorSafe_(context,batchId,sourceRow,name,rollbackFailed?'ROLLBACK_FAILED':'SAVE_FAILED',failureMessage);
        if(auditLogId) { try { learnerSetImportAuditOutcome_(context,auditLogId,rollbackFailed?'ROLLBACK_FAILED':'FAILURE',failureMessage); } catch(pendingAuditError) { failureMessage+=' Pending audit outcome could not be finalised: '+String(pendingAuditError&&pendingAuditError.message||pendingAuditError); failed[failed.length-1].error=failureMessage; } }
        try { learnerWriteImportAudit_(context,'IMPORT_LEARNER_FAILED','LEARNER',id,failureMessage,rollbackFailed?'ROLLBACK_FAILED':'FAILURE'); } catch(auditFailure) {}
      }
    });

    // Recompute counters from durable row/error records, so a retry after a
    // counter-update interruption cannot double-count successful learners.
    var durableRows=learnerReadObjects_(rowSheet).filter(function(x){return String(x.School_ID)===context.schoolId&&String(x.Import_Batch_ID)===batchId&&String(x.Import_Key)===importKey;});
    var durableErrors=learnerReadObjects_(errorsSheet).filter(function(x){return String(x.School_ID)===context.schoolId&&String(x.Import_Batch_ID)===batchId;});
    var finalBatch=learnerReadObjects_(batchSheet).find(function(x){return String(x.Import_Batch_ID)===batchId&&String(x.School_ID)===context.schoolId;});
    var succeededRowNumbers={};
    durableRows.forEach(function(x){if(String(x.Row_Status)==='SUCCEEDED')succeededRowNumbers[String(x.Source_Row_Number)]=true;});
    var succeeded=Object.keys(succeededRowNumbers).length;
    var rejectedRowNumbers={};
    durableErrors.forEach(function(x){var rowNumber=String(x.Row_Number||'');if(rowNumber&&!succeededRowNumbers[rowNumber])rejectedRowNumbers[rowNumber]=true;});
    var rejected=Object.keys(rejectedRowNumbers).length;
    var received=Number(finalBatch&&finalBatch.Records_Received||params.totalRows||rows.length);
    var pending=Math.max(0,received-succeeded-rejected);
    learnerUpdateObject_(batchSheet,'Import_Batch_ID',batchId,context.schoolId,{Records_Succeeded:succeeded,Records_Rejected:rejected,Records_Validated:succeeded+rejected,Records_Pending:pending,Import_Status:durableRows.some(function(x){return String(x.Row_Status)==='ROLLBACK_FAILED';})?'REQUIRES_REVIEW':(rejected>0?'PARTIAL':(pending>0?'IN_PROGRESS':'SUCCEEDED')),Completed_At:pending===0?new Date().toISOString():''});
    return {importBatchId:batchId,created:created,skipped:skipped,failed:failed,completedCount:created.length+skipped.length,successCount:succeeded,rejectedCount:rejected};
  } finally { lock.releaseLock(); }
}

function learnerRequireHeaders_(spreadsheet,sheetName,required) {
  var sheet=spreadsheet.getSheetByName(sheetName);
  if(!sheet||sheet.getLastColumn()<1||sheet.getLastRow()<1)
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','The '+sheetName+' worksheet is unavailable.');
  var headers=learnerHeaders_(sheet);
  var missing=required.filter(function(h){return headers.indexOf(h)<0;});
  var duplicates=headers.filter(function(h,index){return h&&headers.indexOf(h)!==index;});
  if(missing.length||duplicates.length)
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH','The '+sheetName+' worksheet does not match the approved schema. Missing or duplicate headers require administrator review.');
  return headers;
}

function learnerWriteImportAudit_(context,action,entityType,entityId,summary,outcome) {
  var sheet=context.spreadsheet.getSheetByName('School_Audit_Logs');
  var headers=learnerRequireHeaders_(context.spreadsheet,'School_Audit_Logs',['Log_ID','School_ID','User_ID','Action','Module','Entity_Type','Entity_ID','Timestamp','Change_Summary','Outcome','Request_ID']);
  var logId=learnerNewId_().replace('LRN-','LOG-');
  var record={Log_ID:logId,School_ID:context.schoolId,User_ID:context.membership.userId||'',Action:action,Module:'LEARNERS',Entity_Type:entityType,Entity_ID:entityId,Timestamp:new Date().toISOString(),Change_Summary:summary,Outcome:outcome,Request_ID:''};
  learnerAppend_(sheet,record);
  return logId;
}

function learnerSetImportAuditOutcome_(context,logId,outcome,summary) {
  var sheet=context.spreadsheet.getSheetByName('School_Audit_Logs');
  var values=sheet.getDataRange().getValues(),headers=values[0].map(function(v){return String(v||'').trim();});
  var idIndex=headers.indexOf('Log_ID'),schoolIndex=headers.indexOf('School_ID'),outcomeIndex=headers.indexOf('Outcome'),summaryIndex=headers.indexOf('Change_Summary');
  if(idIndex<0||schoolIndex<0||outcomeIndex<0||summaryIndex<0)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH','The audit log worksheet cannot finalise the import outcome.');
  var found=-1;
  for(var i=1;i<values.length;i++)if(String(values[i][idIndex])===String(logId)&&String(values[i][schoolIndex])===String(context.schoolId)){if(found!==-1)throw apiError_('DUPLICATE_AUDIT_LOG_ID','The import audit identifier is duplicated.');found=i+1;}
  if(found<0)throw apiError_('IMPORT_AUDIT_NOT_FOUND','The pending import audit entry could not be found.');
  var updatedRow=values[found-1].slice();
  updatedRow[outcomeIndex]=outcome;
  updatedRow[summaryIndex]=summary;
  sheet.getRange(found,1,1,headers.length).setValues([updatedRow]);
}

function learnerMarkImportRowRollbackFailed_(sheet,importRowId,schoolId,record) {
  var values=sheet.getDataRange().getValues(),headers=values[0].map(function(v){return String(v||'').trim();});
  var idIndex=headers.indexOf('Import_Row_ID'),schoolIndex=headers.indexOf('School_ID'),statusIndex=headers.indexOf('Row_Status'),errorIndex=headers.indexOf('Error_Details'),updatedIndex=headers.indexOf('Updated_At');
  if(idIndex<0||schoolIndex<0||statusIndex<0||errorIndex<0||updatedIndex<0)throw apiError_('ROLLBACK_SCHEMA_INVALID','The import tracking worksheet cannot record rollback status.');
  var found=-1;
  for(var i=1;i<values.length;i++)if(String(values[i][idIndex])===String(importRowId)&&String(values[i][schoolIndex])===String(schoolId)){if(found!==-1)throw apiError_('DUPLICATE_IMPORT_ROW_ID','The import row identifier is duplicated.');found=i+1;}
  if(found<0){learnerAppend_(sheet,record);return;}
  var updatedRow=values[found-1].slice();
  updatedRow[statusIndex]='ROLLBACK_FAILED';
  updatedRow[errorIndex]=record.Error_Details;
  updatedRow[updatedIndex]=record.Updated_At;
  sheet.getRange(found,1,1,headers.length).setValues([updatedRow]);
}

function learnerRecordImportErrorSafe_(context,batchId,rowNumber,submittedValue,errorType,message) {
  try { learnerRecordImportError_(context,batchId,rowNumber,submittedValue,errorType,message); }
  catch(error) { return {recorded:false,error:String(error&&error.message||error)}; }
  return {recorded:true};
}

function readLearnerRows_(spreadsheet,schoolId){return readLearnerRowsFromSheet_(spreadsheet,'Learners',schoolId);}
function readLearnerRowsFromSheet_(spreadsheet,name,schoolId){
  var sheet=spreadsheet.getSheetByName(name);if(!sheet||sheet.getLastRow()<1)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','The '+name+' worksheet is unavailable.');
  var values=sheet.getDataRange().getValues(),headers=values[0].map(function(v){return String(v||'').trim();});
  if(headers.indexOf('School_ID')<0)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH','The '+name+' worksheet has an invalid structure.');
  return values.slice(1).filter(function(row){return String(row[headers.indexOf('School_ID')]||'')===String(schoolId);}).map(function(row){var o={};headers.forEach(function(h,i){if(h)o[h]=learnerSerialise_(row[i]);});return o;});
}
function learnerHeaders_(sheet){return sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(function(x){return String(x||'').trim();});}
function learnerReadObjects_(sheet){var v=sheet.getDataRange().getValues(),h=v[0].map(String);return v.slice(1).map(function(r){var o={};h.forEach(function(k,i){o[k]=learnerSerialise_(r[i]);});return o;});}
function appendLearnerRecord_(spreadsheet,name,record){learnerAppend_(spreadsheet.getSheetByName(name),record);}
function learnerAppend_(sheet,record){if(!sheet)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','A required worksheet is unavailable.');var h=learnerHeaders_(sheet);if(!h.length||h.some(function(k){return !k;})||h.some(function(k,i){return h.indexOf(k)!==i;}))throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH','The worksheet header row is invalid.');var unknown=Object.keys(record).filter(function(k){return h.indexOf(k)<0;});if(unknown.length)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH','The '+sheet.getName()+' worksheet is missing fields required by this operation.');var row=h.map(function(k){var v=Object.prototype.hasOwnProperty.call(record,k)?record[k]:'';return typeof v==='string'&&v.charAt(0)==='='?"'"+v:v;});sheet.getRange(sheet.getLastRow()+1,1,1,h.length).setValues([row]);}
function learnerUpdateObject_(sheet,idHeader,id,schoolId,patch){var v=sheet.getDataRange().getValues(),h=v[0].map(String),idI=h.indexOf(idHeader),schoolI=h.indexOf('School_ID');for(var i=1;i<v.length;i++)if(String(v[i][idI])===String(id)&&String(v[i][schoolI])===String(schoolId)){Object.keys(patch).forEach(function(k){var j=h.indexOf(k);if(j>=0)v[i][j]=patch[k];});sheet.getRange(i+1,1,1,h.length).setValues([v[i]]);return;}throw apiError_('IMPORT_BATCH_NOT_FOUND','The import batch could not be found.');}
function learnerDeleteById_(spreadsheet,name,idHeader,id,schoolId){var s=spreadsheet.getSheetByName(name);if(!s)throw apiError_('ROLLBACK_SHEET_MISSING','Rollback worksheet '+name+' is unavailable.');if(s.getLastRow()<1)throw apiError_('ROLLBACK_SCHEMA_INVALID','Rollback worksheet '+name+' has no header row.');var v=s.getDataRange().getValues(),h=v[0].map(function(x){return String(x||'').trim();}),ii=h.indexOf(idHeader),si=h.indexOf('School_ID');if(ii<0||si<0)throw apiError_('ROLLBACK_SCHEMA_INVALID','Rollback worksheet '+name+' is missing its identifier or School_ID column.');var matches=[];for(var i=v.length-1;i>=1;i--)if(String(v[i][ii])===String(id)&&String(v[i][si])===String(schoolId))matches.push(i+1);matches.forEach(function(row){s.deleteRow(row);});var remaining=s.getDataRange().getValues(),stillPresent=remaining.slice(1).some(function(row){return String(row[ii])===String(id)&&String(row[si])===String(schoolId);});if(stillPresent)throw apiError_('ROLLBACK_VERIFICATION_FAILED','Rollback could not verify removal from '+name+'.');return {deleted:matches.length,verified:true};}
function appendLearnerHistory_(context,id,yearId,classId,startDate,reason){learnerAppend_(context.spreadsheet.getSheetByName('Learner_Class_History'),{History_ID:learnerNewId_().replace('LRN-','LCH-'),School_ID:context.schoolId,Learner_ID:id,Academic_Year_ID:yearId,Class_ID:classId,Start_Date:startDate,End_Date:'',Status:'CURRENT',Change_Reason:reason,Changed_By:context.membership.userId||'',Created_At:new Date().toISOString()});}
function learnerFindClass_(context,id){return readAcademicRows_(context.spreadsheet,'Classes',context.schoolId).find(function(x){return String(x.Class_ID)===String(id)&&String(x.Class_Status).toUpperCase()==='ACTIVE';})||null;}
function learnerCompletion_(learner,spreadsheet,schoolId){
  var missing=[];if(!learner.Date_of_Birth)missing.push('Date of birth');if(!learner.Gender)missing.push('Gender');if(!learner.Admission_Date)missing.push('Admission date');if(!learner.Current_Class_ID)missing.push('Class placement');
  var guardian=learnerPrimaryGuardian_(spreadsheet,schoolId,learner.Learner_ID);
  if(!guardian.Guardian_Name||!guardian.Guardian_Phone)missing.push('Guardian name and telephone');
  var status=missing.length===0?'COMPLETE':(learner.Date_of_Birth||learner.Gender||learner.Admission_Date||learner.Residential_Address?'IN_PROGRESS':'BASIC_RECORD');
  return {status:status,missing:missing};
}
function learnerNameParts_(fullName,firstName,middleName,lastName){
  var first=learnerText_(firstName,80),middle=learnerText_(middleName,80),last=learnerText_(lastName,80);
  if(first||middle||last){var composed=[first,middle,last].filter(Boolean).join(' ');return {firstName:first,middleName:middle,lastName:last,fullName:composed||learnerText_(fullName,160)};}
  var clean=learnerText_(fullName,160).replace(/\s+/g,' '),tokens=clean?clean.split(' '):[];
  if(tokens.length<=1)return {firstName:tokens[0]||'',middleName:'',lastName:'',fullName:clean};
  return {firstName:tokens[0],middleName:tokens.length>2?tokens.slice(1,-1).join(' '):'',lastName:tokens[tokens.length-1],fullName:clean};
}
function learnerDisplayName_(x){return String(x.Full_Name||[x.First_Name,x.Middle_Name,x.Last_Name].filter(Boolean).join(' ')||'').trim();}
function learnerText_(v,max){var s=String(v===undefined||v===null?'':v).trim();return s.length<=max?s:'';}
function learnerDate_(v){if(v===undefined||v===null||v==='')return '';var s=String(v).trim(),iso=s;if(/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)){var p=s.split('/'),day=Number(p[0]),month=Number(p[1]),year=Number(p[2]);var dmy=new Date(Date.UTC(year,month-1,day));if(dmy.getUTCFullYear()!==year||dmy.getUTCMonth()!==month-1||dmy.getUTCDate()!==day)throw apiError_('INVALID_LEARNER_DATE','Enter a valid date in DD/MM/YYYY format.');iso=String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');}if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))throw apiError_('INVALID_LEARNER_DATE','Use the Ghanaian date format DD/MM/YYYY.');var parsed=new Date(iso+'T00:00:00Z');if(isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==iso)throw apiError_('INVALID_LEARNER_DATE','Enter a valid date.');return iso;}
function learnerNormalise_(v){return String(v||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
function learnerNewId_(){return 'LRN-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase();}
function learnerSerialise_(v){return v instanceof Date?Utilities.formatDate(v,'UTC','yyyy-MM-dd'):v;}

function learnerPrimaryGuardian_(spreadsheet,schoolId,learnerId){
  var links=readLearnerRowsFromSheet_(spreadsheet,'Learner_Guardians',schoolId).filter(function(x){return String(x.Learner_ID)===String(learnerId)&&String(x.Relationship_Status||'ACTIVE').toUpperCase()==='ACTIVE';});
  var link=links.find(function(x){return x.Is_Primary_Contact===true||String(x.Is_Primary_Contact).toUpperCase()==='TRUE';})||links[0];
  if(!link)return {Guardian_Name:'',Guardian_Phone:'',Guardian_Relationship:'',Guardian_Email:''};
  var contact=readLearnerRowsFromSheet_(spreadsheet,'Guardian_Contacts',schoolId).find(function(x){return String(x.Guardian_ID)===String(link.Guardian_ID);});
  return {Guardian_Name:contact?String(contact.First_Name||'')+' '+String(contact.Last_Name||''): '',Guardian_Phone:contact?String(contact.Phone_Number||''):'',Guardian_Relationship:String(link.Relationship||''),Guardian_Email:contact?String(contact.Email_Address||''):''};
}
function learnerSavePrimaryGuardian_(context,learnerId,input){
  var name=learnerText_(input.guardianName,160),phone=learnerText_(input.guardianPhone,40),guardianParts=learnerNameParts_(name);
  if(!name&&!phone)return;
  if(!name||!phone)throw apiError_('GUARDIAN_DETAILS_REQUIRED','Enter both the primary guardian name and telephone number, or leave both blank.');
  var links=readLearnerRowsFromSheet_(context.spreadsheet,'Learner_Guardians',context.schoolId).filter(function(x){return String(x.Learner_ID)===String(learnerId)&&String(x.Relationship_Status||'ACTIVE').toUpperCase()==='ACTIVE';});
  var link=links.find(function(x){return x.Is_Primary_Contact===true||String(x.Is_Primary_Contact).toUpperCase()==='TRUE';})||links[0];
  var now=new Date().toISOString(),guardianId=link?String(link.Guardian_ID):learnerNewId_().replace('LRN-','GDN-');
  var contact={Guardian_ID:guardianId,School_ID:context.schoolId,First_Name:guardianParts.firstName,Last_Name:[guardianParts.middleName,guardianParts.lastName].filter(Boolean).join(' '),Phone_Number:phone,Alternate_Phone:'',Email_Address:learnerText_(input.guardianEmail,160),Residential_Address:'',Created_At:now,Updated_At:now};
  if(link)learnerUpdateObject_(context.spreadsheet.getSheetByName('Guardian_Contacts'),'Guardian_ID',guardianId,context.schoolId,contact);
  else{
    learnerAppend_(context.spreadsheet.getSheetByName('Guardian_Contacts'),contact);
    learnerAppend_(context.spreadsheet.getSheetByName('Learner_Guardians'),{Learner_Guardian_ID:learnerNewId_().replace('LRN-','LGN-'),School_ID:context.schoolId,Learner_ID:learnerId,Guardian_ID:guardianId,Relationship:learnerText_(input.guardianRelationship,60)||'Guardian',Is_Primary_Contact:true,Is_Emergency_Contact:true,Can_Collect_Learner:false,Relationship_Status:'ACTIVE',Approved_By:context.membership.userId||'',Created_At:now});
  }
}

function learnerRecordImportError_(context,batchId,rowNumber,submittedValue,errorType,message){
  var sheet=context.spreadsheet.getSheetByName('Data_Import_Errors');
  if(!sheet)throw apiError_('IMPORT_DIAGNOSTIC_LOG_UNAVAILABLE','The import diagnostic logbook is unavailable.');
  var duplicate=learnerReadObjects_(sheet).some(function(item){return String(item.School_ID)===String(context.schoolId)&&String(item.Import_Batch_ID)===String(batchId)&&String(item.Row_Number)===String(rowNumber)&&String(item.Error_Type)===String(errorType)&&String(item.Error_Description)===String(message);});
  if(duplicate)return;
  learnerAppend_(sheet,{Error_ID:learnerNewId_().replace('LRN-','LIE-'),Import_Batch_ID:batchId,School_ID:context.schoolId,Row_Number:rowNumber,Field_Name:String(errorType||'IMPORT'),Submitted_Value:String(submittedValue||'').slice(0,300),Error_Type:errorType,Error_Description:String(message||'').slice(0,1000),Resolution_Status:'OPEN',Resolved_By:'',Resolved_At:''});
}
