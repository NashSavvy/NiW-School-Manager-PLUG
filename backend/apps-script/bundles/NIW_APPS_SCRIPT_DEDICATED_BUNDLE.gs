365c91c3e6d75186111686ae1327a02cebf4d756
 * Generated from branch: fix/staff-registration-class-workflow
 * Source commit: 23b79fbbda9eb575416d258882d2d442b3030609
 * Source files: 18 Apps Script .gs files
 * Generated: 2026-12-31
 *
 * This is a consolidated copy of the current repository Apps Script source.
 * Paste the complete contents into ONE .gs file in the existing TEST Apps Script project.
 * Keep appsscript.json settings unchanged.
 * Do not change Script Properties, secrets, spreadsheet IDs, or deployments.
 * Review TEST resource configuration before deploying.
 */

/**
 * Daily learner attendance register and staff submission workflow.
 *
 * Staff submissions are stored separately from Attendance_Records. They remain
 * PENDING until a future administrator review action approves them. Therefore
 * this service never writes unreviewed data into the official attendance ledger.
 */
function staffAttendanceDateText_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, 'UTC', 'yyyy-MM-dd');
  }
  var raw = String(value).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

function getSchoolStaffAttendanceRegister_(params) {
  var scope = getSchoolStaffAttendanceContext_({
    firebaseUid: params.firebaseUid,
    schoolId: params.schoolId
  });
  var assignmentId = String(params.assignmentId || '');
  var assignment = scope.effectiveClassAssignments.filter(function (item) {
    return item.assignmentId === assignmentId;
  })[0];
  if (!assignment) {
    throw apiError_('ATTENDANCE_ASSIGNMENT_NOT_EFFECTIVE',
      'This class responsibility is not currently effective for your staff account.');
  }

  var today = scope.asOfDate;
  var start = String(assignment.startDate || '');
  var end = String(assignment.endDate || '');
  if ((start && today < start) || (end && today > end)) {
    throw apiError_('ATTENDANCE_DATE_OUTSIDE_ASSIGNMENT',
      'The selected class responsibility is not effective today.');
  }

  var central = getCentralRegistryContext_().spreadsheet;
  var directory = central.getSheetByName('School_Directory');
  var workspaces = central.getSheetByName('Workspace_Registry');
  var school = directory ? findCentralRecord_(directory, 'School_ID', params.schoolId) : null;
  var workspace = workspaces ? findCentralRecord_(workspaces, 'School_ID', params.schoolId) : null;
  if (!school || !workspace || String(workspace.Workbook_ID) !== String(school.Workbook_ID) ||
      String(workspace.Provisioning_Status) !== 'SUCCEEDED') {
    throw apiError_('SCHOOL_WORKSPACE_UNAVAILABLE', 'The school workspace is not available.');
  }

  var ss = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  ensureSchoolWorkbookSchemaForRequest_(ss, String(params.schoolId));
  var learnerSheet = ss.getSheetByName('Learners');
  var historySheet = ss.getSheetByName('Learner_Class_History');
  if (!learnerSheet || !historySheet) {
    throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING', 'The learner register is unavailable.');
  }

  function rows(sheet) {
    var values = sheet.getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values[0].map(function (value) { return String(value || '').trim(); });
    var schoolIndex = headers.indexOf('School_ID');
    if (schoolIndex < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH',
      'A required learner worksheet has an invalid structure.');
    return values.slice(1).filter(function (row) {
      return String(row[schoolIndex] || '') === String(params.schoolId);
    }).map(function (row) {
      var item = {};
      headers.forEach(function (header, index) { if (header) item[header] = row[index]; });
      return item;
    });
  }
  function dateText(value) { return staffAttendanceDateText_(value); }

  var history = rows(historySheet).filter(function (item) {
    return String(item.Class_ID) === assignment.classId &&
      String(item.Status || 'ACTIVE').toUpperCase() === 'ACTIVE' &&
      dateText(item.Start_Date) <= today &&
      (!dateText(item.End_Date) || dateText(item.End_Date) >= today);
  });
  var historicalLearnerIds = {};
  history.forEach(function (item) { historicalLearnerIds[String(item.Learner_ID)] = true; });

  var learners = rows(learnerSheet).filter(function (item) {
    if (String(item.Learner_Status || '').toUpperCase() !== 'ACTIVE') return false;
    var currentClass = String(item.Current_Class_ID || '');
    return currentClass === assignment.classId || historicalLearnerIds[String(item.Learner_ID)] === true;
  }).map(function (item) {
    return {
      learnerId: String(item.Learner_ID || ''),
      admissionNumber: String(item.Admission_Number || ''),
      fullName: String(item.Full_Name ||
        [item.First_Name, item.Middle_Name, item.Last_Name].filter(Boolean).join(' ')).trim()
    };
  }).filter(function (item) { return item.learnerId && item.fullName; });

  learners.sort(function (a, b) { return a.fullName.localeCompare(b.fullName); });

  var termId = assignment.termId || '';
  var termName = assignment.termName || 'All terms';
  var attendanceBlockReason = '';
  if (!termId) {
    var terms = ss.getSheetByName('Academic_Terms');
    if (terms) {
      var termRows = rows(terms).filter(function (item) {
        return String(item.Academic_Year_ID) === assignment.academicYearId &&
          String(item.Term_Status || '').toUpperCase() === 'ACTIVE' &&
          dateText(item.Start_Date) <= today &&
          (!dateText(item.End_Date) || dateText(item.End_Date) >= today);
      });
      if (termRows.length > 1) {
        attendanceBlockReason = 'More than one active academic term covers today. The learner list is available, but attendance submission is paused until the school administrator corrects the academic calendar.';
      }
      if (termRows.length === 1) {
        termId = String(termRows[0].Term_ID || '');
        termName = String(termRows[0].Term_Name || termName);
      } else if (termRows.length === 0) {
        attendanceBlockReason = 'No active academic term covers today. The learner list is available, but attendance submission is paused until the school administrator verifies the academic calendar.';
      }
    }
  }

  var existingSubmission = null;
  var submissionSheet = ss.getSheetByName('Attendance_Submissions');
  if (submissionSheet && submissionSheet.getLastRow() > 1) {
    var submissionRows = submissionSheet.getDataRange().getValues();
    var submissionHeaders = submissionRows[0].map(function (value) { return String(value || '').trim(); });
    var submissionIndex = function (name) { return submissionHeaders.indexOf(name); };
    var existingRows = submissionRows.slice(1).filter(function (row) {
      return String(row[submissionIndex('School_ID')] || '') === String(params.schoolId) &&
        String(row[submissionIndex('Class_ID')] || '') === assignment.classId &&
        staffAttendanceDateText_(row[submissionIndex('Attendance_Date')]) === today &&
        String(row[submissionIndex('Session')] || '') === 'FULL_DAY' &&
        ['PENDING', 'APPROVED', 'RETURNED'].indexOf(String(row[submissionIndex('Submission_Status')] || '')) >= 0;
    });
    existingRows.sort(function (a, b) {
      var aStatus = String(a[submissionIndex('Submission_Status')] || '').toUpperCase();
      var bStatus = String(b[submissionIndex('Submission_Status')] || '').toUpperCase();
      var priority = function (status) { return status === 'PENDING' ? 3 : status === 'APPROVED' ? 2 : 1; };
      if (priority(aStatus) !== priority(bStatus)) return priority(bStatus) - priority(aStatus);
      return String(b[submissionIndex('Submitted_At')] || '').localeCompare(String(a[submissionIndex('Submitted_At')] || ''));
    });
    var existingRow = existingRows[0] || null;
    if (existingRow) {
      existingSubmission = {
        submissionId: String(existingRow[submissionIndex('Submission_ID')] || ''),
        submissionStatus: String(existingRow[submissionIndex('Submission_Status')] || ''),
        recordedCount: Number(existingRow[submissionIndex('Recorded_Count')] || 0),
        unrecordedCount: Number(existingRow[submissionIndex('Unrecorded_Count')] || 0),
        reviewNotes: String(existingRow[submissionIndex('Review_Notes')] || '')
      };
    }
  }

  if (!termId && !attendanceBlockReason) {
    attendanceBlockReason = 'An active academic term could not be verified. Attendance submission is paused until the school administrator verifies the academic calendar.';
  }

  return {
    schoolId: scope.schoolId,
    staffId: scope.staffId,
    staffName: scope.staffName,
    assignmentId: assignment.assignmentId,
    classId: assignment.classId,
    className: assignment.className,
    academicYearId: assignment.academicYearId,
    academicYearName: assignment.academicYearName,
    termId: termId,
    termName: termName,
    attendanceReady: Boolean(termId) && !attendanceBlockReason,
    attendanceBlockReason: attendanceBlockReason,
    attendanceDate: today,
    session: 'FULL_DAY',
    existingSubmission: existingSubmission,
    learners: learners
  };
}

function submitSchoolStaffAttendance_(params) {
  var scope = getSchoolStaffAttendanceContext_({
    firebaseUid: params.firebaseUid,
    schoolId: params.schoolId
  });
  var input = params.submission || {};
  var assignmentId = String(input.assignmentId || '');
  var assignment = scope.effectiveClassAssignments.filter(function (item) {
    return item.assignmentId === assignmentId;
  })[0];
  if (!assignment) {
    throw apiError_('ATTENDANCE_ASSIGNMENT_NOT_EFFECTIVE',
      'This class responsibility is not currently effective for your staff account.');
  }

  var entries = Array.isArray(input.entries) ? input.entries : [];
  if (!entries.length || entries.length > 500) {
    throw apiError_('ATTENDANCE_ENTRIES_REQUIRED',
      'Mark at least one learner before submitting attendance.');
  }
  var seen = {};
  entries.forEach(function (entry) {
    var learnerId = String(entry.learnerId || '');
    var status = String(entry.status || '').toUpperCase();
    if (!learnerId || seen[learnerId]) {
      throw apiError_('ATTENDANCE_DUPLICATE_LEARNER',
        'The attendance list contains a missing or duplicate learner.');
    }
    if (['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'].indexOf(status) < 0) {
      throw apiError_('INVALID_ATTENDANCE_STATUS',
        'Use Present, Late, Absent or Excused for marked learners.');
    }
    seen[learnerId] = true;
  });

  var register = getSchoolStaffAttendanceRegister_({
    firebaseUid: params.firebaseUid,
    schoolId: params.schoolId,
    assignmentId: assignmentId
  });
  if (register.existingSubmission && register.existingSubmission.submissionStatus !== 'RETURNED') {
    throw apiError_('ATTENDANCE_ALREADY_SUBMITTED',
      'Attendance for this class has already been submitted for today.');
  }
  if (!register.termId) {
    throw apiError_('ATTENDANCE_TERM_NOT_FOUND',
      'No active academic term covers today. Ask the school administrator to verify the academic calendar.');
  }
  var allowed = {};
  register.learners.forEach(function (item) { allowed[item.learnerId] = true; });
  entries.forEach(function (entry) {
    if (!allowed[String(entry.learnerId)]) {
      throw apiError_('ATTENDANCE_LEARNER_OUT_OF_SCOPE',
        'One or more learners do not belong to your currently assigned class.');
    }
    if (String(entry.reason || '').length > 500) {
      throw apiError_('ATTENDANCE_REASON_TOO_LONG',
        'An attendance note is too long. Keep notes within 500 characters.');
    }
  });

  var central = getCentralRegistryContext_().spreadsheet;
  var directory = central.getSheetByName('School_Directory');
  var workspaces = central.getSheetByName('Workspace_Registry');
  var school = directory ? findCentralRecord_(directory, 'School_ID', params.schoolId) : null;
  var workspace = workspaces ? findCentralRecord_(workspaces, 'School_ID', params.schoolId) : null;
  if (!school || !workspace || String(workspace.Workbook_ID) !== String(school.Workbook_ID) ||
      String(workspace.Provisioning_Status) !== 'SUCCEEDED') {
    throw apiError_('SCHOOL_WORKSPACE_UNAVAILABLE', 'The school workspace is not available.');
  }
  var ss = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  ensureSchoolWorkbookSchemaForRequest_(ss, String(params.schoolId));
  var submissions = ss.getSheetByName('Attendance_Submissions');
  var items = ss.getSheetByName('Attendance_Submission_Items');
  if (!submissions || !items) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE',
      'The attendance submission register is not available. Contact the school administrator.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var all = submissions.getDataRange().getValues();
    var headers = all[0].map(function (value) { return String(value || '').trim(); });
    var ix = function (name) { return headers.indexOf(name); };
    var duplicate = all.slice(1).some(function (row) {
      return String(row[ix('School_ID')] || '') === String(params.schoolId) &&
        String(row[ix('Class_ID')] || '') === register.classId &&
        staffAttendanceDateText_(row[ix('Attendance_Date')]) === register.attendanceDate &&
        String(row[ix('Session')] || '') === register.session &&
        ['PENDING', 'APPROVED'].indexOf(String(row[ix('Submission_Status')] || '')) >= 0;
    });
    if (duplicate) {
      throw apiError_('ATTENDANCE_ALREADY_SUBMITTED',
        'Attendance for this class has already been submitted for today.');
    }

    var now = new Date().toISOString();
    var submissionId = 'ATS-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase();
    var record = {
      Submission_ID: submissionId,
      School_ID: String(params.schoolId),
      Class_ID: register.classId,
      Academic_Year_ID: register.academicYearId,
      Term_ID: register.termId,
      Attendance_Date: register.attendanceDate,
      Session: register.session,
      Submission_Status: 'PENDING',
      Submitted_By: scope.staffId,
      Submitted_At: now,
      Reviewed_By: '',
      Reviewed_At: '',
      Review_Notes: '',
      Learner_Count: register.learners.length,
      Recorded_Count: entries.length,
      Unrecorded_Count: register.learners.length - entries.length,
      Created_At: now,
      Updated_At: now
    };
    var sh = submissions;
    var shHeaders = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });


    var itemHeaders = items.getRange(1, 1, 1, items.getLastColumn()).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });
    var rowsToWrite = entries.map(function (entry) {
      var item = {
        Submission_Item_ID: 'ATI-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase(),
        School_ID: String(params.schoolId),
        Submission_ID: submissionId,
        Learner_ID: String(entry.learnerId),
        Attendance_Status: String(entry.status).toUpperCase(),
        Reason: String(entry.reason || '').trim(),
        Created_At: now
      };
      return itemHeaders.map(function (header) {
        return Object.prototype.hasOwnProperty.call(item, header) ? item[header] : '';
      });
    });
    if (rowsToWrite.length) {
      items.getRange(items.getLastRow() + 1, 1, rowsToWrite.length, itemHeaders.length).setValues(rowsToWrite);
    }

    var audit = ss.getSheetByName('School_Audit_Logs');
    if (audit && audit.getLastColumn() > 0) {
      var auditHeaders = audit.getRange(1, 1, 1, audit.getLastColumn()).getDisplayValues()[0]
        .map(function (value) { return String(value || '').trim(); });
      var auditRecord = {
        Log_ID: 'LOG-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase(),
        School_ID: String(params.schoolId),
        User_ID: scope.userId || '',
        Action: 'SUBMIT_ATTENDANCE',
        Module: 'ATTENDANCE',
        Entity_Type: 'ATTENDANCE_SUBMISSION',
        Entity_ID: submissionId,
        Timestamp: now,
        Change_Summary: 'Submitted ' + entries.length + ' marked learner records; ' +
          (register.learners.length - entries.length) + ' remain unrecorded.',
        Outcome: 'SUCCESS',
        Request_ID: ''
      };
      audit.appendRow(auditHeaders.map(function (header) {
        return Object.prototype.hasOwnProperty.call(auditRecord, header) ? auditRecord[header] : '';
      }));
    }

    // Commit marker is written last: incomplete item/audit writes never appear
    // as a valid PENDING submission in the staff register.
    sh.appendRow(shHeaders.map(function (header) {
      return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
    }));

    return {
      submissionId: submissionId,
      submissionStatus: 'PENDING',
      learnerCount: register.learners.length,
      recordedCount: entries.length,
      unrecordedCount: register.learners.length - entries.length,
      submittedAt: now
    };
  } finally {
    lock.releaseLock();
  }
}


function getSchoolAttendanceReviewWorkspace_(params) {
  var context=getSchoolAcademicContext_(params), ss=context.spreadsheet;
  var names=['Attendance_Submissions','Attendance_Submission_Items','Classes','Staff','Learners'];
  var sheets={};
  names.forEach(function(name){sheets[name]=ss.getSheetByName(name);if(!sheets[name])throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','Attendance review worksheets are unavailable.');});
  function rows(sheet){var v=sheet.getDataRange().getValues(),h=v[0].map(function(x){return String(x||'').trim();});return v.slice(1).map(function(r){var o={};h.forEach(function(k,i){o[k]=r[i];});return o;}).filter(function(o){return String(o.School_ID||'')===String(context.schoolId);});}
  var classes={},staff={},learners={};
  rows(sheets.Classes).forEach(function(x){classes[String(x.Class_ID)]=String(x.Class_Name||'');});
  rows(sheets.Staff).forEach(function(x){staff[String(x.Staff_ID)]=String(x.Full_Name||'');});
  rows(sheets.Learners).forEach(function(x){learners[String(x.Learner_ID)]={name:String(x.Full_Name||[x.First_Name,x.Middle_Name,x.Last_Name].filter(Boolean).join(' ')),admissionNumber:String(x.Admission_Number||'')};});
  var items=rows(sheets.Attendance_Submission_Items);
  var submissions=rows(sheets.Attendance_Submissions).map(function(x){
    var id=String(x.Submission_ID||''), entries=items.filter(function(y){return String(y.Submission_ID)===id;});
    var counts={PRESENT:0,LATE:0,ABSENT:0,EXCUSED:0};
    entries.forEach(function(y){var s=String(y.Attendance_Status||'').toUpperCase();if(counts[s]!==undefined)counts[s]++;});
    return {submissionId:id,classId:String(x.Class_ID||''),className:classes[String(x.Class_ID)]||'Unknown class',academicYearId:String(x.Academic_Year_ID||''),termId:String(x.Term_ID||''),attendanceDate:staffAttendanceDateText_(x.Attendance_Date),session:String(x.Session||''),status:String(x.Submission_Status||'').toUpperCase(),submittedBy:String(x.Submitted_By||''),submittedByName:staff[String(x.Submitted_By)]||String(x.Submitted_By||'Unknown staff'),submittedAt:String(x.Submitted_At||''),reviewedBy:String(x.Reviewed_By||''),reviewedAt:String(x.Reviewed_At||''),reviewNotes:String(x.Review_Notes||''),learnerCount:Number(x.Learner_Count||0),recordedCount:Number(x.Recorded_Count||entries.length),unrecordedCount:Number(x.Unrecorded_Count||0),counts:counts};
  }).sort(function(a,b){return String(b.attendanceDate).localeCompare(String(a.attendanceDate))||String(b.submittedAt).localeCompare(String(a.submittedAt));});
  var selected=submissions.filter(function(x){return x.submissionId===String(params.submissionId||'');})[0]||null;
  if(selected)selected.entries=items.filter(function(x){return String(x.Submission_ID)===selected.submissionId;}).map(function(x){var l=learners[String(x.Learner_ID)]||{};return {learnerId:String(x.Learner_ID||''),fullName:l.name||'Learner record unavailable',admissionNumber:l.admissionNumber||'',status:String(x.Attendance_Status||'').toUpperCase(),reason:String(x.Reason||'')};}).sort(function(a,b){return a.fullName.localeCompare(b.fullName);});
  return {submissions:submissions,selected:selected,summary:{pending:submissions.filter(function(x){return x.status==='PENDING';}).length,approved:submissions.filter(function(x){return x.status==='APPROVED';}).length,returned:submissions.filter(function(x){return x.status==='RETURNED';}).length}};
}

function reviewSchoolStaffAttendanceSubmission_(params) {
  var context=getSchoolAcademicContext_(params), id=String(params.submissionId||''), decision=String(params.decision||'').toUpperCase(), reason=String(params.reason||'').trim();
  if(!id||['APPROVE','RETURN'].indexOf(decision)<0)throw apiError_('INVALID_ATTENDANCE_REVIEW','Select a valid submission and decision.');
  if(decision==='RETURN'&&(!reason||reason.length>1000))throw apiError_('ATTENDANCE_REVIEW_REASON_REQUIRED','A correction reason is required (maximum 1,000 characters).');
  var ss=context.spreadsheet, sh=ss.getSheetByName('Attendance_Submissions'), ih=ss.getSheetByName('Attendance_Submission_Items'), official=ss.getSheetByName('Attendance_Records');
  if(!sh||!ih||!official)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','Attendance review worksheets are unavailable.');
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    function data(sheet){var v=sheet.getDataRange().getValues(),h=v[0].map(function(x){return String(x||'').trim();});return {h:h,r:v.slice(1),ix:function(k){return h.indexOf(k);}};}
    var s=data(sh),it=data(ih),o=data(official),rowIndex=-1;
    for(var i=0;i<s.r.length;i++)if(String(s.r[i][s.ix('School_ID')])===String(context.schoolId)&&String(s.r[i][s.ix('Submission_ID')])===id){rowIndex=i;break;}
    if(rowIndex<0)throw apiError_('ATTENDANCE_SUBMISSION_NOT_FOUND','Submission not found in this school.');
    var row=s.r[rowIndex];if(String(row[s.ix('Submission_Status')]).toUpperCase()!=='PENDING')throw apiError_('ATTENDANCE_SUBMISSION_ALREADY_REVIEWED','This submission has already been reviewed. Refresh the register.');
    var entries=it.r.filter(function(x){return String(x[it.ix('School_ID')])===String(context.schoolId)&&String(x[it.ix('Submission_ID')])===id;});
    if(!entries.length)throw apiError_('ATTENDANCE_SUBMISSION_EMPTY','There are no marked learners to review.');
    var now=new Date().toISOString(), reviewer=String(context.membership.userId||context.membership.email||params.firebaseUid||''), target=rowIndex+2;
    if(decision==='APPROVE'){
      var date=staffAttendanceDateText_(row[s.ix('Attendance_Date')]), classId=String(row[s.ix('Class_ID')]), session=String(row[s.ix('Session')]);
      var duplicate=o.r.some(function(x){return String(x[o.ix('School_ID')])===String(context.schoolId)&&String(x[o.ix('Class_ID')])===classId&&staffAttendanceDateText_(x[o.ix('Attendance_Date')])===date&&String(x[o.ix('Session')])===session;});
      if(duplicate)throw apiError_('ATTENDANCE_OFFICIAL_RECORD_CONFLICT','Official attendance already exists for this class, date and session. Nothing was changed.');
      var ls=ss.getSheetByName('Learners');if(!ls)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','Learner register is unavailable.');
      var lv=ls.getDataRange().getValues(),lh=lv[0].map(function(x){return String(x||'').trim();}),allowed={};
      var historySheet=ss.getSheetByName('Learner_Class_History');
      if(!historySheet)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','Learner class history is unavailable.');
      var hv=historySheet.getDataRange().getValues(),hh=hv[0].map(function(x){return String(x||'').trim();});
      var historyByLearner={};
      hv.slice(1).forEach(function(x){
        if(String(x[hh.indexOf('School_ID')])!==String(context.schoolId)||String(x[hh.indexOf('Class_ID')])!==classId||String(x[hh.indexOf('Status')]||'ACTIVE').toUpperCase()!=='ACTIVE')return;
        var startDate=staffAttendanceDateText_(x[hh.indexOf('Start_Date')]),endDate=staffAttendanceDateText_(x[hh.indexOf('End_Date')]);
        if((!startDate||startDate<=date)&&(!endDate||endDate>=date))historyByLearner[String(x[hh.indexOf('Learner_ID')])]=true;
      });
      lv.slice(1).forEach(function(x){
        if(String(x[lh.indexOf('School_ID')])!==String(context.schoolId)||String(x[lh.indexOf('Learner_Status')]).toUpperCase()!=='ACTIVE')return;
        var learnerId=String(x[lh.indexOf('Learner_ID')]),currentClass=String(x[lh.indexOf('Current_Class_ID')]||'');
        if(currentClass===classId||historyByLearner[learnerId])allowed[learnerId]=true;
      });
      var seen={},rowsToWrite=entries.map(function(x){
        var learnerId=String(x[it.ix('Learner_ID')]),status=String(x[it.ix('Attendance_Status')]).toUpperCase();
        if(!allowed[learnerId]||seen[learnerId]||['PRESENT','LATE','ABSENT','EXCUSED'].indexOf(status)<0)throw apiError_('ATTENDANCE_SUBMISSION_DATA_INVALID','The submission contains an invalid, duplicate, inactive or out-of-class learner.');
        seen[learnerId]=true;
        var record={Attendance_ID:'ATR-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase(),School_ID:String(context.schoolId),Learner_ID:learnerId,Class_ID:classId,Academic_Year_ID:String(row[s.ix('Academic_Year_ID')]),Term_ID:String(row[s.ix('Term_ID')]),Attendance_Date:date,Session:session,Attendance_Status:status,Reason:String(x[it.ix('Reason')]||''),Recorded_By:String(row[s.ix('Submitted_By')]),Recorded_At:String(row[s.ix('Submitted_At')]||now),Updated_At:now,Entry_Revision:1,Supersedes_Attendance_ID:''};
        return o.h.map(function(h){return Object.prototype.hasOwnProperty.call(record,h)?record[h]:'';});
      });
      var start=official.getLastRow()+1;
      try{
        official.getRange(start,1,rowsToWrite.length,o.h.length).setValues(rowsToWrite);
        sh.getRange(target,s.ix('Submission_Status')+1).setValue('APPROVED');
        sh.getRange(target,s.ix('Reviewed_By')+1).setValue(reviewer);
        sh.getRange(target,s.ix('Reviewed_At')+1).setValue(now);
        sh.getRange(target,s.ix('Review_Notes')+1).setValue(reason||'Approved for official attendance reporting.');
        if(s.ix('Updated_At')>=0)sh.getRange(target,s.ix('Updated_At')+1).setValue(now);
        var audit=ss.getSheetByName('School_Audit_Logs');
        if(audit&&audit.getLastColumn()>0){
          var ah=audit.getRange(1,1,1,audit.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim();});
          var log={Log_ID:'LOG-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase(),School_ID:String(context.schoolId),User_ID:reviewer,Action:'APPROVE_ATTENDANCE',Module:'ATTENDANCE',Entity_Type:'ATTENDANCE_SUBMISSION',Entity_ID:id,Timestamp:now,Change_Summary:'Approved '+rowsToWrite.length+' learner attendance entries for '+date+'.',Outcome:'SUCCESS',Request_ID:''};
          audit.appendRow(ah.map(function(h){return Object.prototype.hasOwnProperty.call(log,h)?log[h]:'';}));
        }
      }catch(error){
        if(official.getLastRow()>=start)official.deleteRows(start,official.getLastRow()-start+1);
        sh.getRange(target,s.ix('Submission_Status')+1).setValue('PENDING');
        sh.getRange(target,s.ix('Reviewed_By')+1).setValue('');
        sh.getRange(target,s.ix('Reviewed_At')+1).setValue('');
        sh.getRange(target,s.ix('Review_Notes')+1).setValue('');
        throw error;
      }
      return {submissionId:id,status:'APPROVED',officialRecordsCreated:rowsToWrite.length,reviewedAt:now};
    }
    sh.getRange(target,s.ix('Submission_Status')+1).setValue('RETURNED');sh.getRange(target,s.ix('Reviewed_By')+1).setValue(reviewer);sh.getRange(target,s.ix('Reviewed_At')+1).setValue(now);sh.getRange(target,s.ix('Review_Notes')+1).setValue(reason);if(s.ix('Updated_At')>=0)sh.getRange(target,s.ix('Updated_At')+1).setValue(now);
    var auditSheet=ss.getSheetByName('School_Audit_Logs');
    if(auditSheet&&auditSheet.getLastColumn()>0){var auditHeaders=auditSheet.getRange(1,1,1,auditSheet.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim();});var auditRecord={Log_ID:'LOG-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase(),School_ID:String(context.schoolId),User_ID:reviewer,Action:'RETURN_ATTENDANCE',Module:'ATTENDANCE',Entity_Type:'ATTENDANCE_SUBMISSION',Entity_ID:id,Timestamp:now,Change_Summary:'Returned attendance submission for correction: '+reason,Outcome:'SUCCESS',Request_ID:''};auditSheet.appendRow(auditHeaders.map(function(h){return Object.prototype.hasOwnProperty.call(auditRecord,h)?auditRecord[h]:'';}));}
    return {submissionId:id,status:'RETURNED',reviewedAt:now};
  }finally{lock.releaseLock();}
}




/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/Code.gs
 * SOURCE BLOB: 5ec75c14de2f272012f4d72a18e076157ff5e6a3
 * ============================================================================
 */

/**
 * NiW School Manager PLUG — central Apps Script API.
 *
 * Public requests enter through Vercel. Protected actions require a timestamped
 * HMAC signature over the complete params object, including proxyAction. The
 * HMAC secret is held only in Vercel server environment and Script Properties.
 */
const NIW_APP = Object.freeze({
  NAME: 'NiW School Manager PLUG',
  VERSION: '0.5.0',
  ENVIRONMENT: 'central-review',
});

/**
 * Lightweight endpoint check and list of supported API actions.
 */
function doGet() {
  return jsonResponse_({
    ok: true,
    service: NIW_APP.NAME,
    version: NIW_APP.VERSION,
    status: 'online',
    implementedActions: [
      'health',
      'submitSchoolApplication',
      'listSchoolApplications',
      'getSchoolApplication',
      'startSchoolApplicationReview',
      'requestApplicationClarification',
      'approveSchoolApplication',
      'rejectSchoolApplication',
      'startSchoolWorkspaceProvisioningJob',
      'getSchoolWorkspaceProvisioningJobStatus',
      'startSchoolAdminInvitation',
      'inspectSchoolAdminInvitation',
      'completeSchoolAdminInvitation',
      'getSchoolAdminMembership',
      'startSchoolStaffInvitation',
      'inspectSchoolStaffInvitation',
      'completeSchoolStaffInvitation',
      'getSchoolStaffMembership',
      'getSchoolStaffAttendanceContext',
      'getSchoolStaffAttendanceRegister',
      'submitSchoolStaffAttendance',
      'getSchoolAttendanceReviewWorkspace',
      'reviewSchoolStaffAttendanceSubmission',
      'getSchoolDashboardSummary',
      'getSchoolManagementWorkspace',
      'updateSchoolProfile',
      'getSchoolCrest',
      'uploadSchoolCrest',
      'getSchoolAcademicWorkspace',
      'createSchoolAcademicYear',
      'updateSchoolAcademicYear',
      'createSchoolAcademicTerm',
      'updateSchoolAcademicTerm',
      'setSchoolCurrentAcademicPeriod',
      'createSchoolClass',
      'updateSchoolClassStatus',
      'createSchoolSubject',
      'updateSchoolSubject',
      'updateSchoolSubjectStatus',
      'createSchoolClassSubject',
      'updateSchoolClassSubjectStatus',
      'removeSchoolClassSubject',
      'revokeSchoolAdminInvitation',
      'getSchoolLearnerWorkspace',
      'createSchoolLearner',
      'updateSchoolLearner',
      'previewSchoolLearnerImport',
      'commitSchoolLearnerImport',
      'getSchoolStaffWorkspace',
      'createSchoolStaff',
      'updateSchoolStaff',
      'updateSchoolStaffTeachingSelections',
      'updateSchoolStaffStatus',
      'createSchoolStaffAssignments',
      'endSchoolStaffAssignment',
      'getSchoolTeachingAllocationDraft',
      'saveSchoolTeachingAllocationDraft',
      'confirmSchoolTeachingAllocationDraft',
      'createSchoolClassManagementAssignment',
      'replaceSchoolClassManagementAssignment',
      'updateSchoolClassManagementAssignment',
      'endSchoolClassManagementAssignment',
      'transitionSchoolClassManagementAssignment',
    ],
  });
}

/**
 * Main API dispatcher. All non-health actions require a valid Vercel signature.
 */
function doPost(event) {
  let diagnosticAction = 'unknown';

  try {
    const rawBody =
      event && event.postData && event.postData.contents
        ? event.postData.contents
        : '{}';
    const body = JSON.parse(rawBody);
    const action = String(body.action || '').trim();
    diagnosticAction = action || 'unknown';
    const params = body.params || {};
    let data;

    if (action === 'health') {
      data = {
        service: NIW_APP.NAME,
        version: NIW_APP.VERSION,
        status: 'online',
      };
    } else {
      verifyVercelProxySignature_(action, params, body.proxyTimestamp, body.proxySignature);

      switch (action) {
        case 'submitSchoolApplication':
          data = submitSchoolApplication_(params);
          break;
        case 'listSchoolApplications':
          data = listSchoolApplications_(params);
          break;
        case 'getSchoolApplication':
          data = getSchoolApplication_(params);
          break;
        case 'startSchoolApplicationReview':
          data = startSchoolApplicationReview_(params);
          break;
        case 'requestApplicationClarification':
          data = requestApplicationClarification_(params);
          break;
        case 'approveSchoolApplication':
          data = decideSchoolApplication_(params, 'APPROVED');
          break;
        case 'rejectSchoolApplication':
          data = decideSchoolApplication_(params, 'REJECTED');
          break;
        case 'startSchoolWorkspaceProvisioningJob':
          data = startSchoolWorkspaceProvisioningJob_(params);
          break;
        case 'getSchoolWorkspaceProvisioningJobStatus':
          data = getSchoolWorkspaceProvisioningJobStatus_(params);
          break;
        case 'startSchoolAdminInvitation':
          data = startSchoolAdminInvitation_(params);
          break;
        case 'inspectSchoolAdminInvitation':
          data = inspectSchoolAdminInvitation_(params);
          break;
        case 'completeSchoolAdminInvitation':
          data = completeSchoolAdminInvitation_(params);
          break;
        case 'getSchoolAdminMembership':
          data = getSchoolAdminMembership_(params);
          break;
        case 'startSchoolStaffInvitation':
          data = startSchoolStaffInvitation_(params);
          break;
        case 'inspectSchoolStaffInvitation':
          data = inspectSchoolStaffInvitation_(params);
          break;
        case 'completeSchoolStaffInvitation':
          data = completeSchoolStaffInvitation_(params);
          break;
        case 'getSchoolStaffMembership':
          data = getSchoolStaffMembership_(params);
          break;
        case 'getSchoolStaffAttendanceContext':
          data = getSchoolStaffAttendanceContext_(params);
          break;
        case 'getSchoolStaffAttendanceRegister':
          data = getSchoolStaffAttendanceRegister_(params);
          break;
        case 'submitSchoolStaffAttendance':
          data = submitSchoolStaffAttendance_(params);
          break;
        case 'getSchoolAttendanceReviewWorkspace':
          data = getSchoolAttendanceReviewWorkspace_(params);
          break;
        case 'reviewSchoolStaffAttendanceSubmission':
          data = reviewSchoolStaffAttendanceSubmission_(params);
          break;
        case 'getSchoolDashboardSummary':
          data = getSchoolDashboardSummary_(params);
          break;
        case 'getSchoolManagementWorkspace':
          data = getSchoolManagementWorkspace_(params);
          break;
        case 'updateSchoolProfile':
          data = updateSchoolProfile_(params);
          break;
        case 'getSchoolCrest':
          data = getSchoolCrest_(params);
          break;
        case 'uploadSchoolCrest':
          data = uploadSchoolCrest_(params);
          break;
        case 'getSchoolAcademicWorkspace':
          data = getSchoolAcademicWorkspace_(params);
          break;
        case 'createSchoolAcademicYear':
          data = createSchoolAcademicYear_(params);
          break;
        case 'updateSchoolAcademicYear':
          data = updateSchoolAcademicYear_(params);
          break;
        case 'createSchoolAcademicTerm':
          data = createSchoolAcademicTerm_(params);
          break;
        case 'updateSchoolAcademicTerm':
          data = updateSchoolAcademicTerm_(params);
          break;
        case 'setSchoolCurrentAcademicPeriod':
          data = setSchoolCurrentAcademicPeriod_(params);
          break;
        case 'createSchoolClass':
          data = createSchoolClass_(params);
          break;
        case 'updateSchoolClassStatus':
          data = updateSchoolClassStatus_(params);
          break;
        case 'createSchoolSubject':
          data = createSchoolSubject_(params);
          break;
        case 'updateSchoolSubject':
          data = updateSchoolSubject_(params);
          break;
        case 'updateSchoolSubjectStatus':
          data = updateSchoolSubjectStatus_(params);
          break;
        case 'createSchoolClassSubject':
          data = createSchoolClassSubject_(params);
          break;
        case 'updateSchoolClassSubjectStatus':
          data = updateSchoolClassSubjectStatus_(params);
          break;
        case 'removeSchoolClassSubject':
          data = removeSchoolClassSubject_(params);
          break;
        case 'revokeSchoolAdminInvitation':
          data = revokeSchoolAdminInvitation_(params);
          break;
        case 'getSchoolLearnerWorkspace':
          data = getSchoolLearnerWorkspace_(params);
          break;
        case 'createSchoolLearner':
          data = createSchoolLearner_(params);
          break;
        case 'updateSchoolLearner':
          data = updateSchoolLearner_(params);
          break;
        case 'previewSchoolLearnerImport':
          data = previewSchoolLearnerImport_(params);
          break;
        case 'commitSchoolLearnerImport':
          data = commitSchoolLearnerImport_(params);
          break;
        case 'getSchoolStaffWorkspace':
          data = getSchoolStaffWorkspace_(params);
          break;
        case 'createSchoolStaff':
          data = createSchoolStaff_(params);
          break;
        case 'updateSchoolStaff':
          data = updateSchoolStaff_(params);
          break;
        case 'updateSchoolStaffTeachingSelections':
          data = updateSchoolStaffTeachingSelections_(params);
          break;
        case 'updateSchoolStaffStatus':
          data = updateSchoolStaffStatus_(params);
          break;

        case 'createSchoolStaffAssignments':
          data = createSchoolStaffAssignments_(params);
          break;
        case 'endSchoolStaffAssignment':
          data = endSchoolStaffAssignment_(params);
          break;
        case 'getSchoolTeachingAllocationDraft':
          data = getSchoolTeachingAllocationDraft_(params);
          break;
        case 'saveSchoolTeachingAllocationDraft':
          data = saveSchoolTeachingAllocationDraft_(params);
          break;
        case 'confirmSchoolTeachingAllocationDraft':
          data = confirmSchoolTeachingAllocationDraft_(params);
          break;
        case 'createSchoolClassManagementAssignment':
          data = createSchoolClassManagementAssignment_(params);
          break;
        case 'replaceSchoolClassManagementAssignment':
          data = replaceSchoolClassManagementAssignment_(params);
          break;
        case 'updateSchoolClassManagementAssignment':
          data = updateSchoolClassManagementAssignment_(params);
          break;
        case 'endSchoolClassManagementAssignment':
          data = endSchoolClassManagementAssignment_(params);
          break;
        case 'transitionSchoolClassManagementAssignment':
          data = transitionSchoolClassManagementAssignment_(params);
          break;


        default:
          throw apiError_(
            'ACTION_NOT_IMPLEMENTED',
            'This API action is not implemented.'
          );
      }
    }

    return jsonResponse_({ ok: true, data: data });
  } catch (error) {
    const code = error && error.code ? error.code : 'REQUEST_FAILED';

    if (code === 'REQUEST_FAILED') {
      logNiWApiDiagnostic_(diagnosticAction, error);
    }

    const message =
      error && error.publicMessage
        ? error.publicMessage
        : 'The request could not be completed.';

    return jsonResponse_({
      ok: false,
      code: code,
      error: message,
    });
  }
}

/**
 * Writes diagnostic details for otherwise-unclassified API failures.
 * Request parameters, school records, and credentials are never logged.
 */
function logNiWApiDiagnostic_(action, error) {
  try {
    const redact = function (value, limit) {
      return String(value || '')
        .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+=*/gi, 'Bearer [REDACTED]')
        .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_TOKEN]')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED_EMAIL]')
        .replace(/https?:\/\/\S+/gi, '[REDACTED_URL]')
        .replace(/\b[A-Fa-f0-9]{32,}\b/g, '[REDACTED_ID]')
        .replace(/\b[A-Za-z0-9_-]{25,}\b/g, '[REDACTED_ID]')
        .slice(0, limit);
    };

    const details = {
      action: redact(action, 120),
      errorName: redact(error && error.name ? error.name : 'Error', 120),
      errorMessage: redact(error && error.message ? error.message : error, 2000),
      errorStack: redact(error && error.stack ? error.stack : '', 8000),
    };

    Logger.log('NIW_API_DIAGNOSTIC ' + JSON.stringify(details));
  } catch (loggingError) {
    // Diagnostics must never interfere with the API response.
    Logger.log('NIW_API_DIAGNOSTIC logging_failed');
  }
}

/**
 * Converts an API payload into a JSON response.
 */
function jsonResponse_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Verifies the timestamped HMAC signature from the Vercel server.
 * A short-lived cache entry prevents the same signed request being replayed.
 */
function verifyVercelProxySignature_(
  action,
  params,
  timestampValue,
  signatureValue
) {
  const properties = PropertiesService.getScriptProperties();
  const secret =
    action === 'submitSchoolApplication'
      ? properties.getProperty('NIW_VERCEL_SHARED_SECRET')
      : properties.getProperty('NIW_CENTRAL_API_SHARED_SECRET') ||
        properties.getProperty('NIW_VERCEL_SHARED_SECRET');

  if (!secret) {
    throw apiError_(
      'SERVER_CONFIGURATION_ERROR',
      'The central API is not configured.',
      'REGISTRY_NOT_CONFIGURED'
    );
  }

  if (!params || params.proxyAction !== action) {
    throw apiError_(
      'INVALID_PROXY_REQUEST',
      'The request could not be verified.'
    );
  }

  const timestamp = Number(timestampValue);
  if (
    !Number.isFinite(timestamp) ||
    Math.abs(Date.now() - timestamp) > 5 * 60 * 1000
  ) {
    throw apiError_(
      'INVALID_PROXY_REQUEST',
      'The request could not be verified. Please try again.'
    );
  }

  const message = String(timestampValue) + '.' + canonicalJson_(params);
  const digest = Utilities.computeHmacSha256Signature(
    message,
    secret,
    Utilities.Charset.UTF_8
  );
  const expected = bytesToHex_(digest);

  if (!constantTimeEquals_(expected, String(signatureValue || '').toLowerCase())) {
    throw apiError_(
      'INVALID_PROXY_REQUEST',
      'The request could not be verified. Please try again.'
    );
  }

  const replayLock = LockService.getScriptLock();
  replayLock.waitLock(10000);

  try {
    const cache = CacheService.getScriptCache();
    const key = 'NIW_PROXY_REPLAY_' + sha256Hex_(String(signatureValue));

    if (cache.get(key)) {
      throw apiError_(
        'REPLAYED_PROXY_REQUEST',
        'The request could not be verified. Please submit again.'
      );
    }

    cache.put(key, '1', 300);
  } finally {
    replayLock.releaseLock();
  }
}

/**
 * Produces deterministic JSON by sorting object keys recursively.
 */
function canonicalJson_(value) {
  if (Array.isArray(value)) {
    return '[' + value.map(canonicalJson_).join(',') + ']';
  }

  if (value && typeof value === 'object') {
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map(function (key) {
          return JSON.stringify(key) + ':' + canonicalJson_(value[key]);
        })
        .join(',') +
      '}'
    );
  }

  return JSON.stringify(value);
}

/**
 * Converts a byte array into its hexadecimal representation.
 */
function bytesToHex_(bytes) {
  return bytes
    .map(function (value) {
      return ('0' + ((value + 256) % 256).toString(16)).slice(-2);
    })
    .join('');
}

/**
 * Compares two strings without returning early on a character mismatch.
 */
function constantTimeEquals_(left, right) {
  if (left.length !== right.length) {
    return false;
  }

  let mismatch = 0;
  for (let i = 0; i < left.length; i++) {
    mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }

  return mismatch === 0;
}

/**
 * Creates an API error with a safe public message and optional internal code.
 */
function apiError_(code, publicMessage, internalCode) {
  const error = new Error(code);
  error.code = internalCode || code;
  error.publicMessage = publicMessage;
  return error;
}




/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/config/SchoolWorkbookSchema.gs
 * SOURCE BLOB: 02745b09415ad5a63edbeb0e1991eeefff29fc21
 * ============================================================================
 */

/**
 * NiW School Manager PLUG — school workbook schema and template seeding.
 * Schema upgrades are additive; this code never deletes tabs, rows or columns.
 */
const NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_ = '1.7.0';
const NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_ = '1.6.0';
const NIW_SCHOOL_WORKBOOK_TABS_ = {
  "School_Profile": [
    "School_ID",
    "School_Code",
    "School_Name",
    "School_Category",
    "Ownership_Type",
    "Offers_Creche",
    "Offers_Nursery",
    "Offers_Kindergarten",
    "Offers_Primary",
    "Offers_JHS",
    "Region",
    "District",
    "Community",
    "Street_Address",
    "GhanaPostGPS",
    "GPS_Latitude",
    "GPS_Longitude",
    "School_Phone",
    "Alternate_Phone",
    "Official_Email",
    "Headteacher_Name",
    "Headteacher_Phone",
    "Crest_Drive_File_ID",
    "Crest_Updated_At",
    "Registration_Application_ID",
    "School_Status",
    "Created_At",
    "Updated_At",
    "Schema_Version",
    "School_Motto",
    "Headteacher_Position"
  ],
  "School_Settings": [
    "Setting_Key",
    "Setting_Value",
    "Value_Type",
    "Updated_At",
    "Updated_By"
  ],
  "Learners": [
    "Learner_ID",
    "School_ID",
    "Admission_Number",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Date_of_Birth",
    "Gender",
    "Admission_Date",
    "Current_Class_ID",
    "Learner_Status",
    "Created_At",
    "Updated_At",
    "Full_Name",
    "Nationality",
    "Residential_Address",
    "Previous_School"
  ],
  "Teachers": [
    "Teacher_ID",
    "School_ID",
    "Staff_Number",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Phone_Number",
    "Email_Address",
    "Date_Joined",
    "Teacher_Status",
    "Created_At",
    "Updated_At"
  ],
  "Staff": [
    "Staff_ID",
    "School_ID",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Full_Name",
    "Staff_Category",
    "Role",
    "Department",
    "Phone_Number",
    "Email_Address",
    "Residential_Address",
    "Highest_Qualification",
    "Professional_Qualification",
    "Specialisation",
    "Employment_Type",
    "Employment_Start_Date",
    "Employment_End_Date",
    "Staff_Status",
    "Teacher_ID",
    "Created_At",
    "Updated_At"
  ],
  "Staff_Status_History": [
    "Status_History_ID",
    "School_ID",
    "Staff_ID",
    "Previous_Status",
    "New_Status",
    "Effective_Date",
    "Reason",
    "Changed_By",
    "Created_At"
  ],
  "Class_Management_Assignments": [
    "Management_Assignment_ID",
    "School_ID",
    "Staff_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Start_Date",
    "End_Date",
    "Assignment_Status",
    "Assigned_By",
    "Created_At",
    "Updated_At",
    "End_Reason",
    "Legacy_Assignment_ID",
    "Ended_By",
    "Ended_At",
    "Supersedes_Assignment_ID",
    "Superseded_By",
    "Scheduled_End_Date",
    "Suspension_Reason",
    "Suspended_By",
    "Suspended_At",
    "Resumed_By",
    "Resumed_At"
  ],
  "Staff_Teaching_Class_Selections": [
    "Selection_ID", "School_ID", "Staff_ID", "Class_ID", "Academic_Year_ID", "Term_ID",
    "Start_Date", "End_Date", "Selection_Status", "Selected_By", "Created_At", "Updated_At"
  ],
  "Learner_Class_History": [
    "History_ID",
    "School_ID",
    "Learner_ID",
    "Academic_Year_ID",
    "Class_ID",
    "Start_Date",
    "End_Date",
    "Status",
    "Change_Reason",
    "Changed_By",
    "Created_At"
  ],
  "Classes": [
    "Class_ID",
    "School_ID",
    "Class_Code",
    "Class_Name",
    "Education_Level",
    "Grade_Order",
    "Section",
    "Capacity",
    "Class_Status",
    "Created_At",
    "Updated_At"
  ],
  "Subjects": [
    "Subject_ID",
    "School_ID",
    "Subject_Code",
    "Subject_Name",
    "Education_Level",
    "Subject_Category",
    "Display_Order",
    "Subject_Status",
    "Created_At",
    "Updated_At",
    "Applicable_Education_Levels"
  ],
  "Class_Subjects": [
    "Class_Subject_ID",
    "School_ID",
    "Class_ID",
    "Subject_ID",
    "Academic_Year_ID",
    "Is_Compulsory",
    "Status",
    "Term_ID"
  ],
  "Teacher_Assignments": [
    "Assignment_ID",
    "School_ID",
    "Teacher_ID",
    "Class_ID",
    "Subject_ID",
    "Assignment_Type",
    "Academic_Year_ID",
    "Start_Date",
    "End_Date",
    "Assignment_Status",
    "Assigned_By",
    "Created_At",
    "Term_ID",
    "Shared_Group_ID",
    "End_Reason",
    "Ended_By",
    "Ended_At",
    "Scheduled_End_Date"
  ],
  "Teacher_Assignment_Drafts": [
    "Draft_ID",
    "School_ID",
    "Staff_ID",
    "Draft_Status",
    "Draft_Version",
    "Created_By",
    "Created_At",
    "Updated_By",
    "Updated_At",
    "Confirmed_By",
    "Confirmed_At",
    "Confirmed_Batch_ID",
    "Confirmed_Count"
  ],
  "Teacher_Assignment_Draft_Items": [
    "Draft_Item_ID",
    "School_ID",
    "Draft_ID",
    "Class_ID",
    "Subject_ID",
    "Assignment_Type",
    "Academic_Year_ID",
    "Term_ID",
    "Start_Date",
    "End_Date",
    "Shared_Group_ID",
    "Item_Status",
    "Created_By",
    "Created_At",
    "Updated_By",
    "Updated_At",
    "Replaced_By",
    "Replaced_At",
    "Confirmed_Assignment_ID"
  ],
  "Academic_Years": [
    "Academic_Year_ID",
    "School_ID",
    "Academic_Year_Name",
    "Start_Date",
    "End_Date",
    "Academic_Year_Status",
    "Is_Current",
    "Created_At",
    "Updated_At"
  ],
  "Academic_Terms": [
    "Term_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_Name",
    "Term_Order",
    "Start_Date",
    "End_Date",
    "Term_Status",
    "Is_Current",
    "Score_Entry_Status",
    "Created_At",
    "Updated_At"
  ],
  "School_Calendar": [
    "Calendar_Event_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Event_Title",
    "Event_Type",
    "Start_Date",
    "End_Date",
    "Applies_To",
    "Description",
    "Event_Status",
    "Created_By",
    "Created_At"
  ],
  "Assessment_Schemes": [
    "Scheme_ID",
    "School_ID",
    "Academic_Year_ID",
    "Education_Level",
    "Class_ID",
    "Subject_ID",
    "Scheme_Name",
    "Maximum_Total",
    "Calculation_Method",
    "Scheme_Status",
    "Created_At",
    "Updated_At"
  ],
  "Assessment_Components": [
    "Component_ID",
    "School_ID",
    "Scheme_ID",
    "Component_Name",
    "Component_Type",
    "Maximum_Mark",
    "Weight_Percentage",
    "Display_Order",
    "Is_Required",
    "Component_Status",
    "Created_At",
    "Updated_At"
  ],
  "Assessment_Entries": [
    "Entry_ID",
    "School_ID",
    "Learner_ID",
    "Class_ID",
    "Subject_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Component_ID",
    "Score",
    "Maximum_Mark",
    "Teacher_ID",
    "Entry_Date",
    "Last_Updated",
    "Entry_Status",
    "Entry_Revision",
    "Supersedes_Entry_ID",
    "Approved_By",
    "Approved_At"
  ],
  "Grading_Scales": [
    "Grade_Scale_ID",
    "School_ID",
    "Academic_Year_ID",
    "Education_Level",
    "Class_ID",
    "Subject_ID",
    "Minimum_Score",
    "Maximum_Score",
    "Grade",
    "Remark",
    "Scale_Status"
  ],
  "Report_Settings": [
    "Report_Setting_ID",
    "School_ID",
    "Academic_Year_ID",
    "Education_Level",
    "Setting_Key",
    "Setting_Value",
    "Updated_By",
    "Updated_At"
  ],
  "Report_Publications": [
    "Publication_ID",
    "Batch_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Class_ID",
    "Learner_ID",
    "Report_Version",
    "Drive_File_ID",
    "Batch_Drive_File_ID",
    "Snapshot_Reference",
    "Fee_Balance_At_Publication_Pesewas",
    "Fee_Balance_Type",
    "Number_Attended",
    "Total_School_Attendance_Days",
    "Absent_Days",
    "Excused_Days",
    "Unrecorded_Attendance_Days",
    "Attendance_Percentage",
    "Published_At",
    "Published_By",
    "Publication_Status",
    "Supersedes_Publication_ID"
  ],
  "Attendance_Settings": [
    "Attendance_Setting_ID",
    "School_ID",
    "Attendance_Mode",
    "Default_Session",
    "Allow_Late_Status",
    "Allow_Excused_Status",
    "Attendance_Threshold",
    
    "Updated_At",
    "Updated_By"
  ],
  "School_Attendance_Days": [
    "School_Attendance_Day_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Attendance_Date",
    "Attendance_Scope_Type",
    "Scope_ID",
    "Day_Status",
    "Is_Countable_Day",
    "Scheduled_Session_Count",
    "Day_Notes",
    "Declared_By",
    "Declared_At",
    "Updated_By",
    "Updated_At",
    "Entry_Revision"
  ],
  "Attendance_Records": [
    "Attendance_ID",
    "School_ID",
    "Learner_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Attendance_Date",
    "Session",
    "Attendance_Status",
    "Reason",
    "Recorded_By",
    "Recorded_At",
    "Updated_At",
    "Entry_Revision",
    "Supersedes_Attendance_ID"
  ],
  "Attendance_Submissions": [
    "Submission_ID",
    "School_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Attendance_Date",
    "Session",
    "Submission_Status",
    "Submitted_By",
    "Submitted_At",
    "Reviewed_By",
    "Reviewed_At",
    "Review_Notes",
    "Learner_Count",
    "Recorded_Count",
    "Unrecorded_Count",
    "Created_At",
    "Updated_At"
  ],
  "Attendance_Submission_Items": [
    "Submission_Item_ID",
    "School_ID",
    "Submission_ID",
    "Learner_ID",
    "Attendance_Status",
    "Reason",
    "Created_At"
  ],
  "Fee_Categories": [
    "Fee_Category_ID",
    "School_ID",
    "Category_Name",
    "Description",
    "Category_Status"
  ],
  "Fee_Schedules": [
    "Fee_Schedule_ID",
    "School_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Class_ID",
    "Fee_Category_ID",
    "Amount_Pesewas",
    "Effective_Date",
    "Schedule_Status",
    "Created_By",
    "Created_At"
  ],
  "Learner_Fee_Charges": [
    "Charge_ID",
    "School_ID",
    "Learner_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Fee_Category_ID",
    "Fee_Schedule_ID",
    "Amount_Charged_Pesewas",
    "Due_Date",
    "Charge_Status",
    "Created_By",
    "Created_At"
  ],
  "Fee_Payments": [
    "Payment_ID",
    "School_ID",
    "Learner_ID",
    "Payment_Date",
    "Amount_Received_Pesewas",
    "Payment_Method",
    "Transaction_Reference",
    "Receipt_Number",
    "Received_By",
    "Payment_Status",
    "Confirmed_At",
    "Reversed_At",
    "Reversal_Reason",
    "Created_At"
  ],
  "Fee_Payment_Allocations": [
    "Allocation_ID",
    "School_ID",
    "Payment_ID",
    "Charge_ID",
    "Amount_Allocated_Pesewas",
    "Allocation_Status",
    "Allocated_At",
    "Created_By"
  ],
  "Fee_Adjustments": [
    "Adjustment_ID",
    "School_ID",
    "Charge_ID",
    "Adjustment_Type",
    "Amount_Pesewas",
    "Reason",
    "Requested_By",
    "Approved_By",
    "Adjustment_Date",
    "Adjustment_Status",
    "Approved_At",
    "Created_At"
  ],
  "Learner_Fee_Ledger": [
    "Ledger_Entry_ID",
    "School_ID",
    "Learner_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Transaction_Date",
    "Transaction_Type",
    "Debit_Amount_Pesewas",
    "Credit_Amount_Pesewas",
    "Source_Type",
    "Source_ID",
    "Reversal_Of_Entry_ID",
    "Carry_Forward_Of_Entry_ID",
    "Posting_Status",
    "Posted_By",
    "Posted_At",
    "Idempotency_Key"
  ],
  "School_Users": [
    "User_ID",
    "School_ID",
    "Firebase_UID",
    "First_Name",
    "Last_Name",
    "Email_Address",
    "Phone_Number",
    "Linked_Person_Type",
    "Linked_Person_ID",
    "Account_Status",
    "Invitation_Status",
    "Created_At",
    "Updated_At"
  ],
  "Roles": [
    "Role_ID",
    "School_ID",
    "Role_Name",
    "Role_Description",
    "Role_Type",
    "Role_Status",
    "Created_At"
  ],
  "Permissions": [
    "Permission_ID",
    "Module",
    "Action",
    "Description",
    "Risk_Level",
    "Is_Assignable_To_Schools"
  ],
  "Role_Permissions": [
    "Role_Permission_ID",
    "School_ID",
    "Role_ID",
    "Permission_ID",
    "Grant_Status",
    "Updated_By",
    "Updated_At"
  ],
  "User_Role_Assignments": [
    "Assignment_ID",
    "School_ID",
    "User_ID",
    "Role_ID",
    "Scope_Type",
    "Scope_ID",
    "Academic_Year_ID",
    "Start_Date",
    "End_Date",
    "Assignment_Status",
    "Assigned_By",
    "Created_At"
  ],
  "School_Audit_Logs": [
    "Log_ID",
    "School_ID",
    "User_ID",
    "Action",
    "Module",
    "Entity_Type",
    "Entity_ID",
    "Timestamp",
    "Change_Summary",
    "Outcome",
    "Request_ID"
  ],
  "Admission_Applications": [
    "Application_ID",
    "School_ID",
    "First_Name",
    "Middle_Name",
    "Last_Name",
    "Date_of_Birth",
    "Gender",
    "Requested_Class_ID",
    "Application_Date",
    "Application_Status",
    "Reviewed_By",
    "Review_Date",
    "Decision_Notes",
    "Created_Learner_ID"
  ],
  "Guardian_Contacts": [
    "Guardian_ID",
    "School_ID",
    "First_Name",
    "Last_Name",
    "Phone_Number",
    "Alternate_Phone",
    "Email_Address",
    "Residential_Address",
    "Created_At",
    "Updated_At"
  ],
  "Learner_Guardians": [
    "Learner_Guardian_ID",
    "School_ID",
    "Learner_ID",
    "Guardian_ID",
    "Relationship",
    "Is_Primary_Contact",
    "Is_Emergency_Contact",
    "Can_Collect_Learner",
    "Relationship_Status",
    "Approved_By",
    "Created_At"
  ],
  "Data_Import_Batches": [
    "Import_Batch_ID",
    "School_ID",
    "Import_Type",
    "Source_File_Name",
    "Source_Drive_File_ID",
    "Uploaded_By",
    "Upload_Date",
    "Records_Received",
    "Records_Validated",
    "Records_Rejected",
    "Import_Status",
    "Approved_By",
    "Completed_At",
    "Import_Key",
    "Academic_Year_ID",
    "Created_At",
    "Records_Succeeded",
    "Records_Pending"
  ],
  "Data_Import_Rows": [
    "Import_Row_ID",
    "School_ID",
    "Import_Batch_ID",
    "Import_Key",
    "Source_Row_Number",
    "Row_Fingerprint",
    "Learner_ID",
    "Submitted_Name",
    "Class_ID",
    "Row_Status",
    "Error_Details",
    "Created_At",
    "Updated_At"
  ],
  "Data_Import_Errors": [
    "Error_ID",
    "Import_Batch_ID",
    "School_ID",
    "Row_Number",
    "Field_Name",
    "Submitted_Value",
    "Error_Type",
    "Error_Description",
    "Resolution_Status",
    "Resolved_By",
    "Resolved_At"
  ],
  "Guardian_Accounts": [
    "Guardian_Account_ID",
    "School_ID",
    "Guardian_ID",
    "Firebase_UID",
    "Email_Address",
    "Phone_Number",
    "Account_Status",
    "Last_Login",
    "Created_At"
  ],
  "Guardian_Portal_Permissions": [
    "Access_ID",
    "School_ID",
    "Guardian_ID",
    "Learner_ID",
    "Can_View_Reports",
    "Can_View_Attendance",
    "Can_View_Fees",
    "Can_Receive_Announcements",
    "Access_Status",
    "Approved_By",
    "Approved_At"
  ],
  "School_Announcements": [
    "Announcement_ID",
    "School_ID",
    "Title",
    "Message",
    "Announcement_Type",
    "Target_Type",
    "Published_By",
    "Publish_Date",
    "Expiry_Date",
    "Announcement_Status"
  ],
  "Announcement_Targets": [
    "Target_ID",
    "School_ID",
    "Announcement_ID",
    "Target_Type",
    "Target_Reference_ID",
    "Created_At"
  ],
  "Notification_Queue": [
    "Notification_ID",
    "School_ID",
    "Recipient_ID",
    "Related_Record_ID",
    "Notification_Type",
    "Channel",
    "Message_Content",
    "Scheduled_At",
    "Notification_Status",
    "Attempt_Count",
    "Created_At"
  ],
  "Notification_Delivery_Logs": [
    "Delivery_Log_ID",
    "Notification_ID",
    "School_ID",
    "Delivery_Channel",
    "Provider_Reference",
    "Attempt_Date",
    "Delivery_Status",
    "Failure_Reason"
  ],
  "Learner_Term_Comments": [
    "Comment_ID",
    "School_ID",
    "Learner_ID",
    "Class_ID",
    "Academic_Year_ID",
    "Term_ID",
    "Comment_Type",
    "Comment_Text",
    "Entered_By",
    "Approval_Status",
    "Approved_By",
    "Created_At",
    "Updated_At"
  ],
  "Academic_Year_Rollover_Log": [
    "Rollover_ID",
    "School_ID",
    "Previous_Academic_Year_ID",
    "New_Academic_Year_ID",
    "Rollover_Status",
    "Validation_Summary",
    "Learner_Progression_Summary",
    "Configuration_Copy_Summary",
    "Requested_By",
    "Approved_By",
    "Started_At",
    "Completed_At",
    "Idempotency_Key",
    "Failure_Details"
  ]
};

const NIW_DEFAULT_PERMISSION_ROWS_ = [
  [
    "DASHBOARD_VIEW",
    "DASHBOARD",
    "VIEW",
    "View authorised dashboard indicators",
    "LOW"
  ],
  [
    "LEARNERS_VIEW",
    "LEARNERS",
    "VIEW",
    "View learner records within assigned scope",
    "LOW"
  ],
  [
    "LEARNERS_CREATE",
    "LEARNERS",
    "CREATE",
    "Register learners",
    "MEDIUM"
  ],
  [
    "LEARNERS_UPDATE",
    "LEARNERS",
    "UPDATE",
    "Update learner records",
    "MEDIUM"
  ],
  [
    "TEACHERS_VIEW",
    "TEACHERS",
    "VIEW",
    "View teacher records",
    "LOW"
  ],
  [
    "TEACHERS_MANAGE",
    "TEACHERS",
    "MANAGE",
    "Manage teacher records",
    "HIGH"
  ],
  [
    "CLASSES_VIEW",
    "CLASSES",
    "VIEW",
    "View class records",
    "LOW"
  ],
  [
    "CLASSES_MANAGE",
    "CLASSES",
    "MANAGE",
    "Manage classes and sections",
    "HIGH"
  ],
  [
    "SUBJECTS_MANAGE",
    "SUBJECTS",
    "MANAGE",
    "Manage subject catalogue and class offerings",
    "HIGH"
  ],
  [
    "ASSIGNMENTS_MANAGE",
    "TEACHER_ASSIGNMENTS",
    "MANAGE",
    "Manage teacher assignments",
    "HIGH"
  ],
  [
    "ACADEMIC_CALENDAR_MANAGE",
    "ACADEMIC_CALENDAR",
    "MANAGE",
    "Manage academic years, terms and calendar",
    "HIGH"
  ],
  [
    "ASSESSMENTS_VIEW",
    "ASSESSMENTS",
    "VIEW",
    "View assessment records",
    "LOW"
  ],
  [
    "SCORES_ENTER",
    "ASSESSMENTS",
    "ENTER",
    "Enter assigned assessment scores",
    "MEDIUM"
  ],
  [
    "SCORES_CORRECT",
    "ASSESSMENTS",
    "CORRECT",
    "Request or apply authorised score corrections",
    "HIGH"
  ],
  [
    "SCORES_APPROVE",
    "ASSESSMENTS",
    "APPROVE",
    "Approve submitted assessment records",
    "HIGH"
  ],
  [
    "REPORTS_VIEW",
    "REPORTS",
    "VIEW",
    "View authorised academic reports",
    "LOW"
  ],
  [
    "REPORTS_PUBLISH",
    "REPORTS",
    "PUBLISH",
    "Publish official report snapshots",
    "HIGH"
  ],
  [
    "ATTENDANCE_VIEW",
    "ATTENDANCE",
    "VIEW",
    "View attendance records and summaries",
    "LOW"
  ],
  [
    "ATTENDANCE_RECORD",
    "ATTENDANCE",
    "RECORD",
    "Record learner attendance",
    "MEDIUM"
  ],
  [
    "ATTENDANCE_CORRECT",
    "ATTENDANCE",
    "CORRECT",
    "Correct attendance through revision records",
    "HIGH"
  ],
  [
    "ATTENDANCE_DAYS_MANAGE",
    "ATTENDANCE",
    "MANAGE_SCHOOL_DAYS",
    "Maintain the school instructional-day register",
    "HIGH"
  ],
  [
    "FEES_VIEW",
    "FEES",
    "VIEW",
    "View learner fee accounts and statements",
    "LOW"
  ],
  [
    "FEES_CHARGE",
    "FEES",
    "CHARGE",
    "Create learner fee charges",
    "MEDIUM"
  ],
  [
    "FEES_RECEIVE",
    "FEES",
    "RECEIVE",
    "Record and confirm fee receipts",
    "HIGH"
  ],
  [
    "FEES_ALLOCATE",
    "FEES",
    "ALLOCATE",
    "Allocate confirmed payments to charges",
    "MEDIUM"
  ],
  [
    "FEES_ADJUST_REQUEST",
    "FEES",
    "REQUEST_ADJUSTMENT",
    "Request a fee adjustment",
    "MEDIUM"
  ],
  [
    "FEES_ADJUST_APPROVE",
    "FEES",
    "APPROVE_ADJUSTMENT",
    "Approve a fee adjustment with separation of duties",
    "HIGH"
  ],
  [
    "FEES_REVERSE_PAYMENT",
    "FEES",
    "REVERSE_PAYMENT",
    "Reverse a confirmed payment through a compensating ledger entry",
    "CRITICAL"
  ],
  [
    "FEES_REPORTS",
    "FEES",
    "REPORT",
    "Generate school fee reports",
    "LOW"
  ],
  [
    "ADMISSIONS_VIEW",
    "ADMISSIONS",
    "VIEW",
    "View admission applications",
    "LOW"
  ],
  [
    "ADMISSIONS_REVIEW",
    "ADMISSIONS",
    "REVIEW",
    "Review and decide admission applications",
    "MEDIUM"
  ],
  [
    "IMPORTS_UPLOAD",
    "DATA_IMPORT",
    "UPLOAD",
    "Upload data for staging and validation",
    "MEDIUM"
  ],
  [
    "IMPORTS_APPROVE",
    "DATA_IMPORT",
    "APPROVE",
    "Approve staged data imports",
    "HIGH"
  ],
  [
    "USERS_MANAGE",
    "SCHOOL_USERS",
    "MANAGE",
    "Invite, suspend and manage school users",
    "CRITICAL"
  ],
  [
    "ROLES_MANAGE",
    "ACCESS_CONTROL",
    "MANAGE_ROLES",
    "Assign bounded school roles and scopes",
    "CRITICAL"
  ],
  [
    "SETTINGS_MANAGE",
    "SCHOOL_SETTINGS",
    "MANAGE",
    "Manage school settings",
    "HIGH"
  ],
  [
    "ANNOUNCEMENTS_MANAGE",
    "COMMUNICATIONS",
    "MANAGE",
    "Create and publish school announcements",
    "MEDIUM"
  ],
  [
    "AUDIT_VIEW",
    "AUDIT",
    "VIEW",
    "View authorised school audit records",
    "HIGH"
  ]
];

const NIW_DEFAULT_ROLES_ = [
  [
    "ROLE-SCHOOL-ADMIN",
    "School Administrator",
    "Full administration of this school workspace only."
  ],
  [
    "ROLE-HEADTEACHER",
    "Headteacher / Principal",
    "School leadership and oversight."
  ],
  [
    "ROLE-ACADEMIC-ADMIN",
    "Academic Administrator",
    "Academic configuration and reporting operations."
  ],
  [
    "ROLE-CLASS-TEACHER",
    "Class Teacher",
    "Assigned class operations."
  ],
  [
    "ROLE-SUBJECT-TEACHER",
    "Subject Teacher",
    "Assigned subject and class operations."
  ],
  [
    "ROLE-FEE-COLLECTOR",
    "Fee Collector / Bursar",
    "Fee collection and learner accounts."
  ],
  [
    "ROLE-ATTENDANCE-OFFICER",
    "Attendance Officer",
    "Attendance operations."
  ],
  [
    "ROLE-ADMISSIONS-REGISTRAR",
    "Admissions / Registrar",
    "Admissions and learner registration."
  ],
  [
    "ROLE-AUDITOR-READONLY",
    "Auditor / Read-only Officer",
    "Read-only authorised reports and audit information."
  ]
];

/**
 * Fast-path schema guard for authenticated workspace requests.
 * A current marker plus all expected tabs avoids repeating migration/seeding.
 * Missing/old markers or missing tabs trigger the additive migration once.
 */
function ensureSchoolWorkbookSchemaForRequest_(spreadsheet, expectedSchoolId) {
  if (!spreadsheet) throw apiError_('WORKBOOK_REQUIRED', 'A school workbook is required.');
  var profile = spreadsheet.getSheetByName('School_Profile');
  var currentVersion = false;
  if (profile && profile.getLastRow() >= 2 && profile.getLastColumn() > 0) {
    var headers = profile.getRange(1, 1, 1, profile.getLastColumn()).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });
    var schoolIndex = headers.indexOf('School_ID');
    var versionIndex = headers.indexOf('Schema_Version');
    if (schoolIndex >= 0 && versionIndex >= 0) {
      var values = profile.getRange(2, 1, 1, profile.getLastColumn()).getValues()[0];
      var profileSchoolId = String(values[schoolIndex] || '');
      if (profileSchoolId && profileSchoolId !== String(expectedSchoolId)) {
        throw apiError_('WORKBOOK_TENANT_MISMATCH', 'The school workbook profile does not match the trusted school account.');
      }
      currentVersion = profileSchoolId === String(expectedSchoolId) &&
        String(values[versionIndex] || '') === NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_;
    }
  }

  var names = Object.keys(NIW_SCHOOL_WORKBOOK_TABS_);
  var missingTabs = names.filter(function (name) { return !spreadsheet.getSheetByName(name); });
  if (currentVersion && missingTabs.length === 0) {
    return { schemaVersion: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, migrated: false, missingTabs: [] };
  }

  // Only first access after a schema change (or a detected missing tab) pays
  // the migration cost. Recheck after locking in case another request migrated.
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    profile = spreadsheet.getSheetByName('School_Profile');
    currentVersion = false;
    if (profile && profile.getLastRow() >= 2 && profile.getLastColumn() > 0) {
      var lockedHeaders = profile.getRange(1, 1, 1, profile.getLastColumn()).getDisplayValues()[0]
        .map(function (value) { return String(value || '').trim(); });
      var lockedSchoolIndex = lockedHeaders.indexOf('School_ID');
      var lockedVersionIndex = lockedHeaders.indexOf('Schema_Version');
      if (lockedSchoolIndex >= 0 && lockedVersionIndex >= 0) {
        var lockedValues = profile.getRange(2, 1, 1, profile.getLastColumn()).getValues()[0];
        var lockedSchoolId = String(lockedValues[lockedSchoolIndex] || '');
        if (lockedSchoolId && lockedSchoolId !== String(expectedSchoolId)) {
          throw apiError_('WORKBOOK_TENANT_MISMATCH', 'The school workbook profile does not match the trusted school account.');
        }
        currentVersion = lockedSchoolId === String(expectedSchoolId) &&
          String(lockedValues[lockedVersionIndex] || '') === NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_;
      }
    }
    missingTabs = names.filter(function (name) { return !spreadsheet.getSheetByName(name); });
    if (!currentVersion || missingTabs.length) {
      var result = ensureSchoolWorkbookSchema_(spreadsheet, null);
      if (result.missingTabs.length) {
        throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'The school workbook could not be upgraded to the current schema.');
      }
      return { schemaVersion: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, migrated: true, missingTabs: [] };
    }
    return { schemaVersion: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, migrated: false, missingTabs: [] };
  } finally {
    lock.releaseLock();
  }
}

function ensureSchoolWorkbookSchema_(spreadsheet, schoolProfile) {
  if (!spreadsheet) throw apiError_('WORKBOOK_REQUIRED', 'A school workbook is required.');
  var names = Object.keys(NIW_SCHOOL_WORKBOOK_TABS_);
  names.forEach(function (name,index) {
    var sheet = spreadsheet.getSheetByName(name);
    if (!sheet && index === 0) {
      var blank = spreadsheet.getSheets().find(function (candidate) {
        return candidate.getName() === 'Sheet1' && candidate.getLastRow() === 0 && candidate.getLastColumn() === 0;
      });
      if (blank) { blank.setName(name); sheet = blank; }
    }
    if (!sheet) sheet = spreadsheet.insertSheet(name);
    ensureWorkbookHeaderRow_(sheet,NIW_SCHOOL_WORKBOOK_TABS_[name]);
  });
  if (schoolProfile) writeInitialSchoolProfile_(spreadsheet,schoolProfile);
  seedSchoolDefaults_(spreadsheet);
  seedSchoolAccessDefaults_(spreadsheet);
  updateSchoolProfileSchemaVersion_(spreadsheet);
  return {
    schemaVersion:NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
    templateVersion:NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
    requiredTabCount:names.length,
    requiredTabs:names,
    missingTabs:names.filter(function (name) { return !spreadsheet.getSheetByName(name); })
  };
}

/**
 * Initialise a bounded slice of the school workbook schema.
 * Chunk indexes are zero-based; seeding occurs only after the final slice.
 */
function ensureSchoolWorkbookSchemaChunk_(spreadsheet, schoolProfile, chunkIndex, chunkSize) {
  if (!spreadsheet) throw apiError_('WORKBOOK_REQUIRED','A school workbook is required.');
  var names=Object.keys(NIW_SCHOOL_WORKBOOK_TABS_);
  var start=Number(chunkIndex)*Number(chunkSize);
  var end=Math.min(start+Number(chunkSize),names.length);
  if (!Number.isInteger(start) || start<0 || start>=names.length || end<=start) {
    throw apiError_('INVALID_SCHEMA_CHUNK','The workbook schema chunk is invalid.');
  }
  for (var index=start;index<end;index++) {
    var name=names[index], sheet=spreadsheet.getSheetByName(name);
    if (!sheet && index===0) {
      var blank=spreadsheet.getSheets().find(function(candidate) {
        return candidate.getName()==='Sheet1' && candidate.getLastRow()===0 && candidate.getLastColumn()===0;
      });
      if(blank){blank.setName(name);sheet=blank;}
    }
    if(!sheet)sheet=spreadsheet.insertSheet(name);
    ensureWorkbookHeaderRow_(sheet,NIW_SCHOOL_WORKBOOK_TABS_[name]);
  }
  if(end===names.length) {
    if(schoolProfile)writeInitialSchoolProfile_(spreadsheet,schoolProfile);
    seedSchoolDefaults_(spreadsheet);
    seedSchoolAccessDefaults_(spreadsheet);
  }
  return {start:start,end:end,total:names.length,complete:end===names.length,
    missingTabs:names.filter(function(name){return !spreadsheet.getSheetByName(name);})};
}

function ensureWorkbookHeaderRow_(sheet,expectedHeaders) {
  var lastColumn=sheet.getLastColumn();
  if (lastColumn===0) {
    sheet.getRange(1,1,1,expectedHeaders.length).setValues([expectedHeaders]);
    sheet.setFrozenRows(1);
    return;
  }
  var existing=sheet.getRange(1,1,1,lastColumn).getDisplayValues()[0]
    .map(function (value) { return String(value||'').trim(); });
  while (existing.length && existing[existing.length-1]==='') existing.pop();
  var compatible=existing.every(function (value,index) { return expectedHeaders[index]===value; });
  if (!compatible || existing.length>expectedHeaders.length) {
    throw apiError_('WORKBOOK_SCHEMA_MISMATCH','The school workbook has an incompatible header row in "'+sheet.getName()+'".');
  }
  if (existing.length<expectedHeaders.length) {
    sheet.getRange(1,existing.length+1,1,expectedHeaders.length-existing.length)
      .setValues([expectedHeaders.slice(existing.length)]);
  }
  sheet.setFrozenRows(1);
}

function writeInitialSchoolProfile_(spreadsheet,profile) {
  var sheet=spreadsheet.getSheetByName('School_Profile');
  var headers=NIW_SCHOOL_WORKBOOK_TABS_.School_Profile;
  var last=sheet.getLastRow();
  var rows=last>=2?sheet.getRange(2,1,last-1,headers.length).getValues():[];
  var idIndex=headers.indexOf('School_ID'), rowNumber=-1;
  rows.forEach(function (row,index) {
    var current=String(row[idIndex]||'');
    if (current===String(profile.School_ID)) rowNumber=index+2;
    else if (current) throw apiError_('WORKBOOK_TENANT_MISMATCH','The copied workbook already belongs to another school.');
  });
  if (rowNumber>0) return;
  if (last>=2 && rows.some(function (row) { return row.some(function (value) { return value!=='' && value!==null; }); })) {
    throw apiError_('WORKBOOK_PROFILE_NOT_EMPTY','The school profile contains unexpected data and requires review.');
  }
  var now=new Date().toISOString();
  var record=Object.assign({},profile,{
    Created_At:now,Updated_At:now,Schema_Version:NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_
  });
  sheet.getRange(2,1,1,headers.length).setValues([headers.map(function (header) {
    return Object.prototype.hasOwnProperty.call(record,header)?record[header]:'';
  })]);
}

function seedSchoolDefaults_(spreadsheet) {
  seedDefaultSchoolSubjects_(spreadsheet);
  var sheet=spreadsheet.getSheetByName('School_Settings');
  var last=sheet.getLastRow();
  var existing=last>1?sheet.getRange(2,1,last-1,1).getDisplayValues().map(function (row) { return row[0]; }):[];
  var now=new Date().toISOString();
  [
    ['TIME_ZONE','Africa/Accra','TEXT'],
    ['DATE_FORMAT','DD/MM/YYYY','TEXT'],
    ['CURRENCY','GHS','TEXT'],
    ['CURRENCY_MINOR_UNIT','PESEWAS','TEXT'],
    ['REPORT_SHOW_CREST','TRUE','BOOLEAN'],
    ['REPORT_SHOW_ADDRESS','TRUE','BOOLEAN'],
    ['ATTENDANCE_DENOMINATOR_SOURCE','School_Attendance_Days','TEXT'],
    ['ATTENDANCE_MISSING_ENTRY_POLICY','UNRECORDED_NOT_ABSENT','TEXT']
  ].forEach(function (item) {
    if (existing.indexOf(item[0])===-1) sheet.appendRow([item[0],item[1],item[2],now,'NIW_SYSTEM']);
  });
}

/**
 * Seed the standard NiW Ghana basic-school subject catalogue once per school.
 * Existing school-managed catalogues are never overwritten or supplemented.
 * This is deliberately additive and idempotent for schema upgrades.
 */
function seedDefaultSchoolSubjects_(spreadsheet) {
  var sheet = spreadsheet.getSheetByName('Subjects');
  var profile = spreadsheet.getSheetByName('School_Profile');
  if (!sheet || !profile || profile.getLastRow() < 2) return;
  var profileHeaders = profile.getRange(1, 1, 1, profile.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  var schoolIdIndex = profileHeaders.indexOf('School_ID');
  if (schoolIdIndex < 0) return;
  var schoolId = String(profile.getRange(2, schoolIdIndex + 1).getValue() || '').trim();
  if (!schoolId) return;

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  var subjectSchoolIndex = headers.indexOf('School_ID');
  if (subjectSchoolIndex < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The Subjects worksheet is missing its School_ID column.');
  if (sheet.getLastRow() > 1) {
    var existingRows = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).getDisplayValues();
    if (existingRows.some(function (row) { return String(row[subjectSchoolIndex] || '').trim() === schoolId; })) return;
  }

  var earlyYears = 'CRECHE,NURSERY,KINDERGARTEN';
  var sharedBasic = 'PRIMARY,JHS';
  var definitions = [
    ['PRESCHOOL-PENMANSHIP', 'Penmanship', earlyYears],
    ['PRESCHOOL-NUMERACY', 'Numeracy', earlyYears],
    ['PRESCHOOL-LANGUAGE-LITERACY', 'Language and Literacy', earlyYears],
    ['PRESCHOOL-OUR-WORLD-PEOPLE', 'Our World & Our People', earlyYears],
    ['PRESCHOOL-CREATIVE-ARTS', 'Creative Arts', earlyYears],
    ['BASIC-MATHEMATICS', 'Mathematics', sharedBasic],
    ['BASIC-ENGLISH-LANGUAGE', 'English Language', sharedBasic],
    ['BASIC-SCIENCE', 'Science', sharedBasic],
    ['BASIC-RELIGIOUS-MORAL-EDUCATION', 'Religious & Moral Education', sharedBasic],
    ['BASIC-COMPUTING', 'Computing', sharedBasic],
    ['BASIC-GHANAIAN-LANGUAGE', 'Ghanaian Language', sharedBasic],
    ['BASIC-FRENCH', 'French', sharedBasic],
    ['BASIC-PHYSICAL-EDUCATION', 'Physical Education', sharedBasic],
    ['PRIMARY-HISTORY', 'History', 'PRIMARY'],
    ['PRIMARY-OUR-WORLD-PEOPLE', 'Our World & Our People', 'PRIMARY'],
    ['PRIMARY-CREATIVE-ARTS', 'Creative Arts', 'PRIMARY'],
    ['JHS-SOCIAL-STUDIES', 'Social Studies', 'JHS'],
    ['JHS-CREATIVE-ARTS-DESIGN', 'Creative Arts & Design', 'JHS'],
    ['JHS-CAREER-TECHNOLOGY', 'Career Technology', 'JHS']
  ];
  var now = new Date().toISOString();
  definitions.forEach(function (item, index) {
    var levels = item[2].split(',');
    var record = {
      Subject_ID: 'SUB-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase(),
      School_ID: schoolId,
      Subject_Code: item[0],
      Subject_Name: item[1],
      Education_Level: levels[0],
      Applicable_Education_Levels: item[2],
      Subject_Category: 'OTHER',
      Display_Order: index + 1,
      Subject_Status: 'ACTIVE',
      Created_At: now,
      Updated_At: now
    };
    sheet.appendRow(headers.map(function (header) {
      return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
    }));
  });
}

function seedSchoolAccessDefaults_(spreadsheet) {
  var profileSheet = spreadsheet.getSheetByName('School_Profile');
  var schoolId = profileSheet && profileSheet.getLastRow() >= 2 ? String(profileSheet.getRange(2, 1).getValue() || '') : '';
  var permissionSheet=spreadsheet.getSheetByName('Permissions');
  var existingPermissionIds=readExistingFirstColumn_(permissionSheet);
  NIW_DEFAULT_PERMISSION_ROWS_.forEach(function (item) {
    var permissionId='PERM-'+item[0];
    if (existingPermissionIds.has(permissionId)) return;
    permissionSheet.appendRow([permissionId,item[1],item[2],item[3],item[4],true]);
  });

  // The template carries the global permission catalogue only. School-scoped
  // roles and role grants are seeded after a School_ID is written to the copy.
  if (!schoolId) return;

  var roleSheet=spreadsheet.getSheetByName('Roles');
  var existingRoles=readExistingFirstColumn_(roleSheet);
  NIW_DEFAULT_ROLES_.forEach(function (item) {
    if (existingRoles.has(item[0])) return;
    roleSheet.appendRow([item[0],schoolId,item[1],item[2],'BUILT_IN','ACTIVE',new Date().toISOString()]);
  });
  var rolePermissionSheet=spreadsheet.getSheetByName('Role_Permissions');
  var mapped=new Set();
  if (rolePermissionSheet.getLastRow()>1) {
    rolePermissionSheet.getRange(2,1,rolePermissionSheet.getLastRow()-1,4).getValues().forEach(function (row) {
      mapped.add(String(row[2])+'|'+String(row[3]));
    });
  }
  NIW_DEFAULT_PERMISSION_ROWS_.forEach(function (item) {
    var roleId='ROLE-SCHOOL-ADMIN', permissionId='PERM-'+item[0], key=roleId+'|'+permissionId;
    if (!mapped.has(key)) rolePermissionSheet.appendRow([
      'RP-'+Utilities.getUuid(),schoolId,roleId,permissionId,'GRANTED','NIW_SYSTEM',new Date().toISOString()
    ]);
  });
}

function readExistingFirstColumn_(sheet) {
  var set=new Set();
  if (sheet.getLastRow()>1) sheet.getRange(2,1,sheet.getLastRow()-1,1).getDisplayValues()
    .forEach(function (row) { if (row[0]) set.add(String(row[0])); });
  return set;
}

function nextWorkbookId_(sheet,prefix) {
  var max=0;
  if (sheet.getLastRow()>1) sheet.getRange(2,1,sheet.getLastRow()-1,1).getDisplayValues().forEach(function (row) {
    var match=String(row[0]||'').match(new RegExp('^'+prefix+'-(\\\\d+)$'));
    if (match) max=Math.max(max,Number(match[1]));
  });
  return prefix+'-'+String(max+1).padStart(6,'0');
}

function seedPrimarySchoolAdministrator_(spreadsheet,application,schoolId) {
  var applicant=application.applicant||{};
  var email=String(applicant.email||'').trim().toLowerCase();
  if (!email) throw apiError_('PRIMARY_ADMIN_EMAIL_MISSING','The approved application has no primary administrator email.');
  var userSheet=spreadsheet.getSheetByName('School_Users');
  var userHeaders=NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var last=userSheet.getLastRow(), userId='';
  if (last>1) userSheet.getRange(2,1,last-1,userHeaders.length).getValues().some(function (row) {
    if (String(row[userHeaders.indexOf('Email_Address')]||'').trim().toLowerCase()===email) {
      userId=String(row[userHeaders.indexOf('User_ID')]||'');
      return true;
    }
    return false;
  });
  if (!userId) {
    userId=nextWorkbookId_(userSheet,'USR');
    var parts=String(applicant.fullName||'').trim().replace(/\\\\s+/g,' ').split(' ');
    var record={
      User_ID:userId,School_ID:schoolId,Firebase_UID:'',First_Name:parts.shift()||'',
      Last_Name:parts.join(' '),Email_Address:email,Phone_Number:String(applicant.phone||''),
      Linked_Person_Type:'STAFF',Linked_Person_ID:'',Account_Status:'INVITED',
      Invitation_Status:'PREPARED',Created_At:new Date().toISOString(),Updated_At:new Date().toISOString()
    };
    userSheet.appendRow(userHeaders.map(function (header) { return record[header]||''; }));
  } else if (userSheet.getLastRow()>1) {
    var userRows=userSheet.getRange(2,1,userSheet.getLastRow()-1,userHeaders.length).getValues();
    for (var i=0;i<userRows.length;i++) {
      if (String(userRows[i][userHeaders.indexOf('User_ID')])===userId) {
        var rowNumber=i+2;
        if (String(userRows[i][userHeaders.indexOf('School_ID')])!==String(schoolId)) {
          throw apiError_('PRIMARY_ADMIN_TENANT_MISMATCH','The prepared primary administrator belongs to another school.');
        }
        if (String(userRows[i][userHeaders.indexOf('Account_Status')])!=='ACTIVE') {
          userSheet.getRange(rowNumber,userHeaders.indexOf('Invitation_Status')+1).setValue('PREPARED');
          userSheet.getRange(rowNumber,userHeaders.indexOf('Updated_At')+1).setValue(new Date().toISOString());
        }
        break;
      }
    }
  }

  var roleId='ROLE-SCHOOL-ADMIN';
  var assignments=spreadsheet.getSheetByName('User_Role_Assignments');
  var assignHeaders=NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
  var assignmentExists=false;
  if (assignments.getLastRow()>1) {
    var existing=assignments.getRange(2,1,assignments.getLastRow()-1,assignHeaders.length).getValues();
    assignmentExists=existing.some(function (row) {
      return String(row[assignHeaders.indexOf('User_ID')])===userId &&
        String(row[assignHeaders.indexOf('Role_ID')])===roleId &&
        String(row[assignHeaders.indexOf('School_ID')])===String(schoolId);
    });
  }
  if (!assignmentExists) {
    var assignmentId=nextWorkbookId_(assignments,'URA');
    var assignment={
      Assignment_ID:assignmentId,School_ID:schoolId,User_ID:userId,Role_ID:roleId,
      Scope_Type:'SCHOOL',Scope_ID:'',Academic_Year_ID:'',Start_Date:'',
      End_Date:'',Assignment_Status:'PENDING_ACTIVATION',Assigned_By:'NIW_SYSTEM',
      Created_At:new Date().toISOString()
    };
    assignments.appendRow(assignHeaders.map(function (header) { return assignment[header]||''; }));
  }
  return {userId:userId,email:email,invitationStatus:'PREPARED'};
}

/** Keep the workbook profile's schema marker aligned after additive migrations. */
function updateSchoolProfileSchemaVersion_(spreadsheet) {
  var sheet=spreadsheet.getSheetByName('School_Profile');
  if(!sheet||sheet.getLastRow()<2)return;
  var headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim();});
  var schoolIndex=headers.indexOf('School_ID'),versionIndex=headers.indexOf('Schema_Version'),updatedIndex=headers.indexOf('Updated_At');
  if(schoolIndex<0||versionIndex<0)return;
  var values=sheet.getRange(2,1,Math.max(1,sheet.getLastRow()-1),sheet.getLastColumn()).getValues();
  var schoolId=String(values[0][schoolIndex]||'');
  if(!schoolId)return;
  if(String(values[0][versionIndex]||'')!==NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_){
    sheet.getRange(2,versionIndex+1).setValue(NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_);
    if(updatedIndex>=0)sheet.getRange(2,updatedIndex+1).setValue(new Date().toISOString());
  }
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/repositories/SchoolApplicationRepository.gs
 * SOURCE BLOB: b1aa9d5e9862ae8278f8b89c4ce396285c003a4e
 * ============================================================================
 */

/**
 * Repository abstraction. Domain services use these methods rather than
 * manipulating spreadsheet cells directly. A future PostgreSQL adapter can
 * implement the same interface without changing review business rules.
 */
function getSchoolApplicationRepository_() {
  const provider = String(PropertiesService.getScriptProperties().getProperty('NIW_DATA_STORE_PROVIDER') || 'GOOGLE_SHEETS').toUpperCase();
  if (provider === 'GOOGLE_SHEETS') return createGoogleSheetsSchoolApplicationRepository_();
  if (provider === 'POSTGRES_API') {
    throw apiError_('STORAGE_ADAPTER_NOT_INSTALLED', 'The configured data store is not available yet.');
  }
  throw apiError_('STORAGE_PROVIDER_NOT_SUPPORTED', 'The configured data store is not supported.');
}

function createGoogleSheetsSchoolApplicationRepository_() {
  return {
    insert: function (record) {
      const context = getCentralRegistryContext_();
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
        const headers = schoolApplicationHeaders_();
        const row = headers.map(function (header) {
          return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
        });
        sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
      } finally {
        lock.releaseLock();
      }
    },

    list: function (filters, allowedApplicationIds) {
      const context = getCentralRegistryContext_();
      const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
      const headers = schoolApplicationHeaders_();
      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return { items: [], total: 0, page: filters.page, pageSize: filters.pageSize, stats: emptyApplicationStats_() };

      const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
      const records = values.map(function (row) { return rowToRecord_(headers, row); })
        .filter(function (record) { return Boolean(record.Application_ID); });

      const allowedSet = Array.isArray(allowedApplicationIds) ? new Set(allowedApplicationIds) : null;
      const search = String(filters.search || '').toLowerCase();
      const status = String(filters.status || 'ALL').toUpperCase();
      const visible = records.filter(function (record) {
        if (allowedSet && !allowedSet.has(String(record.Application_ID))) return false;
        if (status !== 'ALL' && String(record.Status).toUpperCase() !== status) return false;
        if (!search) return true;
        const haystack = [
          record.School_Full_Name, record.School_Short_Name, record.Application_Reference,
          record.Region, record.District, record.Community, record.Applicant_Email,
        ].join(' ').toLowerCase();
        return haystack.indexOf(search) !== -1;
      }).sort(function (a, b) {
        return String(b.Submitted_At).localeCompare(String(a.Submitted_At));
      });

      const stats = emptyApplicationStats_();
      visible.forEach(function (record) {
        const current = String(record.Status || 'SUBMITTED').toUpperCase();
        if (Object.prototype.hasOwnProperty.call(stats, current)) stats[current] += 1;
        stats.total += 1;
      });

      const start = (filters.page - 1) * filters.pageSize;
      return {
        items: visible.slice(start, start + filters.pageSize).map(applicationSummaryFromRecord_),
        total: visible.length,
        page: filters.page,
        pageSize: filters.pageSize,
        stats: stats,
      };
    },

    findById: function (applicationId) {
      const context = getCentralRegistryContext_();
      const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
      const headers = schoolApplicationHeaders_();
      const lastRow = sheet.getLastRow();
      if (lastRow < 2) return null;
      const idColumn = headers.indexOf('Application_ID') + 1;
      const idValues = sheet.getRange(2, idColumn, lastRow - 1, 1).getValues();
      for (let index = 0; index < idValues.length; index += 1) {
        if (String(idValues[index][0]) === applicationId) {
          const row = sheet.getRange(index + 2, 1, 1, headers.length).getValues()[0];
          return applicationDetailFromRecord_(rowToRecord_(headers, row));
        }
      }
      return null;
    },

    updateById: function (applicationId, updates) {
      const context = getCentralRegistryContext_();
      const lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        const sheet = ensureSchoolApplicationsSheet_(context.spreadsheet);
        const headers = schoolApplicationHeaders_();
        const lastRow = sheet.getLastRow();
        if (lastRow < 2) return false;
        const idColumn = headers.indexOf('Application_ID') + 1;
        const idValues = sheet.getRange(2, idColumn, lastRow - 1, 1).getValues();
        let sheetRow = -1;
        for (let index = 0; index < idValues.length; index += 1) {
          if (String(idValues[index][0]) === applicationId) { sheetRow = index + 2; break; }
        }
        if (sheetRow === -1) return false;

        Object.keys(updates).forEach(function (key) {
          const column = headers.indexOf(key) + 1;
          if (column > 0) sheet.getRange(sheetRow, column).setValue(safeSheetValue_(updates[key]));
        });
        return true;
      } finally {
        lock.releaseLock();
      }
    },
  };
}

function getCentralRegistryContext_() {
  const spreadsheetId = PropertiesService.getScriptProperties().getProperty('NIW_CENTRAL_SPREADSHEET_ID');
  if (!spreadsheetId) throw apiError_('CENTRAL_REGISTRY_NOT_CONFIGURED', 'The central registry has not been configured.', 'REGISTRY_NOT_CONFIGURED');
  return { spreadsheet: SpreadsheetApp.openById(spreadsheetId) };
}

function ensureSchoolApplicationsSheet_(spreadsheet) {
  const headers = schoolApplicationHeaders_();
  let sheet = spreadsheet.getSheetByName('School_Applications');
  if (!sheet) sheet = spreadsheet.insertSheet('School_Applications');

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  const currentCount = Math.max(sheet.getLastColumn(), 1);
  const currentHeaders = sheet.getRange(1, 1, 1, currentCount).getValues()[0]
    .map(function (value) { return String(value || '').trim(); })
    .filter(function (value) { return value !== ''; });
  const expectedPrefixMatches = currentHeaders.every(function (header, index) { return headers[index] === header; });
  if (!expectedPrefixMatches || currentHeaders.length > headers.length) {
    throw apiError_('REGISTRY_SCHEMA_MISMATCH', 'The School_Applications table has a schema that needs administrator attention.');
  }
  if (currentHeaders.length < headers.length) {
    const additions = headers.slice(currentHeaders.length);
    sheet.getRange(1, currentHeaders.length + 1, 1, additions.length).setValues([additions]);
  }
  return sheet;
}

function schoolApplicationHeaders_() {
  return [
    'Application_ID', 'Application_Reference', 'Status', 'Submitted_At', 'Updated_At',
    'School_Full_Name', 'School_Short_Name', 'School_Category', 'Education_Levels_JSON',
    'Ownership_Type', 'Year_Established', 'School_Email', 'School_Phone', 'School_Website',
    'Region', 'District', 'Community', 'Physical_Address', 'GhanaPostGPS_Address',
    'Latitude', 'Longitude', 'Location_Capture_Method', 'Location_Resolution_Status',
    'School_Leadership_JSON', 'Applicant_Profile_JSON', 'Academic_Profile_JSON',
    'Applicant_Email', 'Applicant_Status_Token_Hash', 'Client_IP_Hash', 'Request_User_Agent',
    'Reviewed_By', 'Reviewed_At', 'Decision_Reason', 'Clarification_History_JSON',
    'Provisioning_Status', 'Last_Review_Action',
  ];
}

function rowToRecord_(headers, row) {
  const record = {};
  headers.forEach(function (header, index) { record[header] = row[index]; });
  return record;
}

function emptyApplicationStats_() {
  return {
    total: 0,
    SUBMITTED: 0,
    UNDER_REVIEW: 0,
    CLARIFICATION_REQUESTED: 0,
    APPROVED: 0,
    REJECTED: 0,
  };
}

function parseJsonCell_(value, fallback) {
  try { return value ? JSON.parse(String(value)) : fallback; } catch (error) { return fallback; }
}

function applicationSummaryFromRecord_(record) {
  const leadership = parseJsonCell_(record.School_Leadership_JSON, {});
  return {
    applicationId: String(record.Application_ID || ''),
    applicationReference: String(record.Application_Reference || ''),
    status: String(record.Status || 'SUBMITTED'),
    submittedAt: String(record.Submitted_At || ''),
    updatedAt: String(record.Updated_At || ''),
    reviewedAt: String(record.Reviewed_At || ''),
    school: {
      schoolFullName: String(record.School_Full_Name || ''),
      schoolShortName: String(record.School_Short_Name || ''),
      schoolCategory: String(record.School_Category || 'BASIC'),
      ownershipType: String(record.Ownership_Type || ''),
      educationLevels: parseJsonCell_(record.Education_Levels_JSON, []),
      region: String(record.Region || ''),
      district: String(record.District || ''),
      community: String(record.Community || ''),
      ghanaPostGpsAddress: String(record.GhanaPostGPS_Address || ''),
      latitude: Number(record.Latitude),
      longitude: Number(record.Longitude),
      locationCaptureMethod: String(record.Location_Capture_Method || ''),
      headOfSchoolFullName: String(leadership.headOfSchoolFullName || ''),
    },
  };
}

function applicationDetailFromRecord_(record) {
  const summary = applicationSummaryFromRecord_(record);
  const applicant = parseJsonCell_(record.Applicant_Profile_JSON, {});
  const leadership = parseJsonCell_(record.School_Leadership_JSON, {});
  const location = {
    ghanaPostGpsAddress: summary.school.ghanaPostGpsAddress,
    latitude: summary.school.latitude,
    longitude: summary.school.longitude,
    locationCaptureMethod: summary.school.locationCaptureMethod,
    locationResolutionStatus: String(record.Location_Resolution_Status || ''),
  };
  return {
    ...summary,
    updatedAt: String(record.Updated_At || ''),
    decisionReason: String(record.Decision_Reason || ''),
    reviewedBy: String(record.Reviewed_By || ''),
    provisioningStatus: String(record.Provisioning_Status || ''),
    school: {
      ...summary.school,
      yearEstablished: record.Year_Established ? Number(record.Year_Established) : null,
      schoolEmail: String(record.School_Email || ''),
      schoolPhone: String(record.School_Phone || ''),
      website: String(record.School_Website || ''),
      physicalAddress: String(record.Physical_Address || ''),
      location: location,
    },
    schoolLeadership: leadership,
    applicant: applicant,
    academicProfile: parseJsonCell_(record.Academic_Profile_JSON, {}),
    clarificationHistory: parseJsonCell_(record.Clarification_History_JSON, []),
  };
}

function safeSheetValue_(value) {
  if (typeof value === 'string' && value.charAt(0) === '=') return "'" + value;
  return value;
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/repositories/WorkspaceProvisioningRepository.gs
 * SOURCE BLOB: f0844d13c9117cb1ea1521bd0a6ff89a573959c5
 * ============================================================================
 */

/**
 * Central registry repository for school identities and workspace provisioning.
 * The service layer never manipulates central spreadsheet cells directly.
 */
function getWorkspaceProvisioningRepository_() {
  var spreadsheet = getCentralRegistryContext_().spreadsheet;
  var definitions = {
    School_Directory: [
      'School_ID','School_Code','Application_ID','School_Full_Name','School_Category','Ownership_Type',
      'Account_Status','Approved_At','Primary_Admin_Name','Primary_Admin_Email','Primary_Admin_Phone',
      'Drive_Folder_ID','Workbook_ID','Created_At','Updated_At'
    ],
    Workspace_Registry: [
      'School_ID','Application_ID','Drive_Folder_ID','Crest_Folder_ID','Reports_Folder_ID',
      'Imports_Folder_ID','Exports_Folder_ID','Backups_Folder_ID','Workbook_ID','Template_Version',
      'Schema_Version','Provisioning_Job_ID','Provisioning_Status','Attempt_Count',
      'Last_Successful_Step','Last_Error_Code','Created_At','Updated_At','Provisioning_Lock_Token','Provisioning_Lock_Until'
    ],
    Workspace_Provisioning_Logs: [
      'Log_ID','Job_ID','School_ID','Application_ID','Step_Code','Step_Status','Attempt_Number',
      'Resource_Type','Resource_ID','Idempotency_Key','Error_Code','Error_Summary',
      'Actor_ID','Actor_Email','Started_At','Completed_At'
    ],
    Counter_Sequences: ['Sequence_Name','Last_Value','Updated_At'],
  };
  var schemaLock = LockService.getScriptLock();
  schemaLock.waitLock(20000);
  try {
    Object.keys(definitions).forEach(function (name) {
      ensureCentralRegistryTable_(spreadsheet, name, definitions[name]);
    });
  } finally {
    schemaLock.releaseLock();
  }

  return {
    spreadsheet: spreadsheet,
    reserveSchoolIdentity: function (application, actor) {
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        var schoolSheet = spreadsheet.getSheetByName('School_Directory');
        var workspaceSheet = spreadsheet.getSheetByName('Workspace_Registry');
        var existing = findCentralRecord_(schoolSheet, 'Application_ID', application.applicationId);
        if (existing) {
          var workspace = findCentralRecord_(workspaceSheet, 'Application_ID', application.applicationId);
          if (!workspace) {
            // Recover a partial reservation if the directory row was written
            // but the workspace row was not.
            var recoveredAt = new Date().toISOString();
            var recoveredJobId = 'PROV-' + String(existing.School_ID);
            var recoveredWorkspace = {
              School_ID: existing.School_ID,
              Application_ID: application.applicationId,
              Drive_Folder_ID: existing.Drive_Folder_ID || '',
              Crest_Folder_ID: '',
              Reports_Folder_ID: '',
              Imports_Folder_ID: '',
              Exports_Folder_ID: '',
              Backups_Folder_ID: '',
              Workbook_ID: existing.Workbook_ID || '',
              Template_Version: NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
              Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
              Provisioning_Job_ID: recoveredJobId,
              Provisioning_Status: 'RETRY_PENDING',
              Attempt_Count: 0,
              Last_Successful_Step: 'IDENTITY_RESERVED',
              Last_Error_Code: '',
              Created_At: recoveredAt,
              Updated_At: recoveredAt,
              Provisioning_Lock_Token: '',
              Provisioning_Lock_Until: '',
            };
            appendCentralRecord_(workspaceSheet, definitions.Workspace_Registry, recoveredWorkspace);
            workspace = recoveredWorkspace;
          }
          return { school: existing, workspace: workspace, created: false };
        }

        var schoolIdNumber = nextCentralSequence_(spreadsheet, 'SCHOOL_ID');
        var schoolCodeNumber = nextCentralSequence_(spreadsheet, 'SCHOOL_CODE');
        var schoolId = 'SCH-' + String(schoolIdNumber).padStart(6, '0');
        var schoolCode = 'NIW-' + String(schoolCodeNumber).padStart(6, '0');
        var now = new Date().toISOString();
        var school = {
          School_ID: schoolId,
          School_Code: schoolCode,
          Application_ID: application.applicationId,
          School_Full_Name: application.school.schoolFullName,
          School_Category: application.school.schoolCategory || 'BASIC',
          Ownership_Type: application.school.ownershipType,
          Account_Status: 'PROVISIONING',
          Approved_At: now,
          Primary_Admin_Name: application.applicant.fullName,
          Primary_Admin_Email: String(application.applicant.email || '').toLowerCase(),
          Primary_Admin_Phone: application.applicant.phone || '',
          Drive_Folder_ID: '',
          Workbook_ID: '',
          Created_At: now,
          Updated_At: now,
        };
        appendCentralRecord_(schoolSheet, definitions.School_Directory, school);
        var jobId = 'PROV-' + schoolId;
        var workspaceRecord = {
          School_ID: schoolId,
          Application_ID: application.applicationId,
          Drive_Folder_ID: '',
          Crest_Folder_ID: '',
          Reports_Folder_ID: '',
          Imports_Folder_ID: '',
          Exports_Folder_ID: '',
          Backups_Folder_ID: '',
          Workbook_ID: '',
          Template_Version: NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
          Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
          Provisioning_Job_ID: jobId,
          Provisioning_Status: 'QUEUED',
          Attempt_Count: 0,
          Last_Successful_Step: 'IDENTITY_RESERVED',
          Last_Error_Code: '',
          Created_At: now,
          Updated_At: now,
          Provisioning_Lock_Token: '',
          Provisioning_Lock_Until: '',
        };
        appendCentralRecord_(workspaceSheet, definitions.Workspace_Registry, workspaceRecord);
        return { school: school, workspace: workspaceRecord, created: true };
      } finally {
        lock.releaseLock();
      }
    },
    findSchoolByApplicationId: function (applicationId) {
      return findCentralRecord_(spreadsheet.getSheetByName('School_Directory'), 'Application_ID', applicationId);
    },
    findWorkspaceByApplicationId: function (applicationId) {
      return findCentralRecord_(spreadsheet.getSheetByName('Workspace_Registry'), 'Application_ID', applicationId);
    },
    claimProvisioning: function (schoolId, token, lockUntil, allowCompletedRecovery) {
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        var sheet = spreadsheet.getSheetByName('Workspace_Registry');
        var workspace = findCentralRecord_(sheet, 'School_ID', schoolId);
        if (!workspace) throw apiError_('WORKSPACE_NOT_FOUND', 'The school workspace registry record was not found.');
        var state = String(workspace.Provisioning_Status || '');
        if (state === 'SUCCEEDED' && !allowCompletedRecovery) {
          return { claimed: false, alreadySucceeded: true, workspace: workspace };
        }
        var currentExpiry = new Date(String(workspace.Provisioning_Lock_Until || '')).getTime();
        if (state === 'IN_PROGRESS' && Number.isFinite(currentExpiry) && currentExpiry > Date.now()) {
          throw apiError_('PROVISIONING_ALREADY_RUNNING', 'Workspace provisioning is already running for this school.');
        }
        var attempt = Number(workspace.Attempt_Count || 0) + 1;
        var now = new Date().toISOString();
        updateCentralRecord_(sheet, 'School_ID', schoolId, {
          Provisioning_Status: 'IN_PROGRESS',
          Attempt_Count: attempt,
          Provisioning_Lock_Token: token,
          Provisioning_Lock_Until: lockUntil,
          Last_Error_Code: '',
          Updated_At: now,
        });
        return { claimed: true, attemptCount: attempt };
      } finally {
        lock.releaseLock();
      }
    },
    releaseProvisioning: function (schoolId, token, updates) {
      var lock = LockService.getScriptLock();
      lock.waitLock(30000);
      try {
        var sheet = spreadsheet.getSheetByName('Workspace_Registry');
        var workspace = findCentralRecord_(sheet, 'School_ID', schoolId);
        if (!workspace || String(workspace.Provisioning_Lock_Token || '') !== String(token)) return false;
        var cleanUpdates = Object.assign({}, updates, {
          Provisioning_Lock_Token: '',
          Provisioning_Lock_Until: '',
          Updated_At: new Date().toISOString(),
        });
        return updateCentralRecord_(sheet, 'School_ID', schoolId, cleanUpdates);
      } finally {
        lock.releaseLock();
      }
    },
    updateWorkspace: function (schoolId, updates) {
      return updateCentralRecord_(spreadsheet.getSheetByName('Workspace_Registry'), 'School_ID', schoolId, updates);
    },
    updateSchool: function (schoolId, updates) {
      return updateCentralRecord_(spreadsheet.getSheetByName('School_Directory'), 'School_ID', schoolId, updates);
    },
    appendLog: function (log) {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try {
        appendCentralRecord_(spreadsheet.getSheetByName('Workspace_Provisioning_Logs'), definitions.Workspace_Provisioning_Logs, log);
      } finally {
        lock.releaseLock();
      }
    },
    listLogs: function (schoolId) {
      var sheet = spreadsheet.getSheetByName('Workspace_Provisioning_Logs');
      var headers = definitions.Workspace_Provisioning_Logs;
      var last = sheet.getLastRow();
      if (last < 2) return [];
      return sheet.getRange(2,1,last-1,headers.length).getValues().map(function (row) {
        var record = {};
        headers.forEach(function (header,index) { record[header] = row[index]; });
        return record;
      }).filter(function (record) { return String(record.School_ID) === String(schoolId); })
        .sort(function (a,b) { return String(a.Started_At).localeCompare(String(b.Started_At)); });
    },
  };
}

function ensureCentralRegistryTable_(spreadsheet, name, headers) {
  var sheet = spreadsheet.getSheetByName(name);
  if (!sheet) sheet = spreadsheet.insertSheet(name);
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1,1,1,headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return sheet;
  }
  var current = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  while (current.length && current[current.length-1] === '') current.pop();
  var matches = current.every(function (header,index) { return headers[index] === header; });
  if (!matches || current.length > headers.length) {
    throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH', 'The central registry table "' + name + '" requires administrator review.');
  }
  if (current.length < headers.length) {
    sheet.getRange(1,current.length+1,1,headers.length-current.length).setValues([headers.slice(current.length)]);
  }
  sheet.setFrozenRows(1);
  return sheet;
}

function findCentralRecord_(sheet, keyHeader, keyValue) {
  if (!sheet || sheet.getLastRow() < 2) return null;
  var headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
  var keyIndex = headers.indexOf(keyHeader);
  if (keyIndex < 0) throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH', 'A required central registry key is missing.');
  var rows = sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for (var index=0; index<rows.length; index++) {
    if (String(rows[index][keyIndex] || '') === String(keyValue)) {
      var record = {};
      headers.forEach(function (header,col) { record[header] = rows[index][col]; });
      record.__rowNumber = index + 2;
      return record;
    }
  }
  return null;
}

function appendCentralRecord_(sheet, headers, record) {
  var row = headers.map(function (header) {
    var value = Object.prototype.hasOwnProperty.call(record,header) ? record[header] : '';
    return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
  });
  sheet.getRange(sheet.getLastRow()+1,1,1,headers.length).setValues([row]);
}

function updateCentralRecord_(sheet, keyHeader, keyValue, updates) {
  var record = findCentralRecord_(sheet,keyHeader,keyValue);
  if (!record) return false;
  var headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
  Object.keys(updates).forEach(function (key) {
    var column = headers.indexOf(key) + 1;
    if (column > 0) {
      var value = updates[key];
      if (typeof value === 'string' && value.charAt(0) === '=') value = "'" + value;
      sheet.getRange(record.__rowNumber,column).setValue(value);
    }
  });
  return true;
}

function nextCentralSequence_(spreadsheet, name) {
  var sheet = spreadsheet.getSheetByName('Counter_Sequences');
  var prefix = name === 'SCHOOL_ID' ? 'SCH-' : 'NIW-';
  var identitySheet = spreadsheet.getSheetByName('School_Directory');
  var idColumn = name === 'SCHOOL_ID' ? 1 : 2;
  var existingMaximum = 0;
  if (identitySheet && identitySheet.getLastRow() >= 2) {
    identitySheet.getRange(2,idColumn,identitySheet.getLastRow()-1,1).getDisplayValues().forEach(function (row) {
      var value = String(row[0] || '');
      if (value.indexOf(prefix) !== 0) return;
      var suffix = value.substring(prefix.length);
      var number = Number(suffix);
      if (suffix.length === 6 && isFinite(number)) existingMaximum = Math.max(existingMaximum,number);
    });
  }
  var last = sheet.getLastRow();
  if (last >= 2) {
    var rows = sheet.getRange(2,1,last-1,3).getValues();
    for (var i=0;i<rows.length;i++) {
      if (String(rows[i][0]) === name) {
        var next = Math.max(Number(rows[i][1] || 0),existingMaximum) + 1;
        sheet.getRange(i+2,2).setValue(next);
        sheet.getRange(i+2,3).setValue(new Date().toISOString());
        return next;
      }
    }
  }
  var initial = existingMaximum + 1;
  sheet.appendRow([name,initial,new Date().toISOString()]);
  return initial;
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/AcademicSetupService.gs
 * SOURCE BLOB: 6598b7e33888b973b5e614558c020fa98e41ab6c
 * ============================================================================
 */

/**
 * Academic setup and class management for an authenticated school workspace.
 * Every operation resolves tenant membership server-side and writes only to
 * the workbook registered for that trusted School_ID.
 */

function getSchoolAcademicWorkspace_(params) {
  var context = getSchoolAcademicContext_(params);
  var academicYears = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var academicTerms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
  var classSubjects = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId);

  academicYears.sort(function (left, right) {
    return String(left.Start_Date).localeCompare(String(right.Start_Date));
  });
  academicTerms.sort(function (left, right) {
    var yearOrder = String(left.Academic_Year_ID).localeCompare(String(right.Academic_Year_ID));
    return yearOrder || Number(left.Term_Order || 0) - Number(right.Term_Order || 0);
  });
  classes.sort(function (left, right) {
    return Number(left.Grade_Order || 0) - Number(right.Grade_Order || 0) ||
      String(left.Class_Name).localeCompare(String(right.Class_Name));
  });

  return {
    academicYears: academicYears,
    academicTerms: academicTerms,
    classes: classes,
    activeClasses: classes.filter(function (item) { return String(item.Class_Status).toUpperCase() === 'ACTIVE'; }),
    subjects: subjects,
    activeSubjects: subjects.filter(function (item) { return String(item.Subject_Status).toUpperCase() === 'ACTIVE'; }),
    classSubjects: classSubjects,
    activeClassSubjects: classSubjects.filter(function (item) { return String(item.Status).toUpperCase() === 'ACTIVE'; })
  };
}

function createSchoolAcademicYear_(params) {
  var input = params.academicYear || {};
  var name = academicText_(input.name, 40, 'Enter an academic year name.');
  var startDate = academicDate_(input.startDate, 'Enter a valid academic year start date.');
  var endDate = academicDate_(input.endDate, 'Enter a valid academic year end date.');
  if (endDate < startDate) {
    throw apiError_('INVALID_ACADEMIC_DATES', 'The academic year end date must be on or after its start date.');
  }

  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var rows = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
    if (rows.some(function (row) { return String(row.Academic_Year_Name).toLowerCase() === name.toLowerCase(); })) {
      throw apiError_('DUPLICATE_ACADEMIC_YEAR', 'An academic year with this name already exists.');
    }
    if (rows.some(function (row) {
      return academicRangesOverlap_(startDate, endDate, row.Start_Date, row.End_Date);
    })) {
      throw apiError_('ACADEMIC_YEAR_OVERLAP', 'The date range overlaps another academic year.');
    }

    var now = new Date().toISOString();
    var record = {
      Academic_Year_ID: academicId_('AY'),
      School_ID: context.schoolId,
      Academic_Year_Name: name,
      Start_Date: startDate,
      End_Date: endDate,
      Academic_Year_Status: 'ACTIVE',
      Is_Current: false,
      Created_At: now,
      Updated_At: now
    };
    appendAcademicRecord_(context.spreadsheet, 'Academic_Years', record);
    writeAcademicAudit_(context, 'CREATE_ACADEMIC_YEAR', 'ACADEMICS', 'ACADEMIC_YEAR', record.Academic_Year_ID, 'Created academic year ' + name);
    return record;
  } finally {
    lock.releaseLock();
  }
}

function createSchoolAcademicTerm_(params) {
  var input = params.term || {};
  var academicYearId = academicText_(input.academicYearId, 80, 'Select an academic year.');
  var name = academicText_(input.name, 40, 'Enter a term name.');
  var order = Number(input.order);
  var startDate = academicDate_(input.startDate, 'Enter a valid term start date.');
  var endDate = academicDate_(input.endDate, 'Enter a valid term end date.');
  if (!Number.isInteger(order) || order < 1 || order > 20) {
    throw apiError_('INVALID_TERM_ORDER', 'Term order must be a whole number between 1 and 20.');
  }
  if (endDate < startDate) {
    throw apiError_('INVALID_TERM_DATES', 'The term end date must be on or after its start date.');
  }

  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
    var year = years.find(function (row) { return String(row.Academic_Year_ID) === academicYearId; });
    if (!year || String(year.Academic_Year_Status).toUpperCase() !== 'ACTIVE') {
      throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'Select an active academic year belonging to this school.');
    }
    if (startDate < String(year.Start_Date) || endDate > String(year.End_Date)) {
      throw apiError_('TERM_OUTSIDE_ACADEMIC_YEAR', 'Term dates must fall within the selected academic year.');
    }

    var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
    if (terms.some(function (row) {
      return String(row.Academic_Year_ID) === academicYearId &&
        (String(row.Term_Name).toLowerCase() === name.toLowerCase() || Number(row.Term_Order) === order);
    })) {
      throw apiError_('DUPLICATE_ACADEMIC_TERM', 'This term name or term order is already used in the selected academic year.');
    }
    if (terms.some(function (row) {
      return String(row.Academic_Year_ID) === academicYearId &&
        academicRangesOverlap_(startDate, endDate, row.Start_Date, row.End_Date);
    })) {
      throw apiError_('ACADEMIC_TERM_OVERLAP', 'The term dates overlap another term in this academic year.');
    }

    var now = new Date().toISOString();
    var record = {
      Term_ID: academicId_('TERM'),
      School_ID: context.schoolId,
      Academic_Year_ID: academicYearId,
      Term_Name: name,
      Term_Order: order,
      Start_Date: startDate,
      End_Date: endDate,
      Term_Status: 'ACTIVE',
      Is_Current: false,
      Score_Entry_Status: 'CLOSED',
      Created_At: now,
      Updated_At: now
    };
    appendAcademicRecord_(context.spreadsheet, 'Academic_Terms', record);
    writeAcademicAudit_(context, 'CREATE_ACADEMIC_TERM', 'ACADEMICS', 'ACADEMIC_TERM', record.Term_ID, 'Created ' + name + ' for ' + year.Academic_Year_Name);
    return record;
  } finally {
    lock.releaseLock();
  }
}


/**
 * Replace an existing academic year without changing its permanent identifier.
 * Dependent records retain their IDs; date changes are blocked when they would
 * invalidate terms or dated academic transactions.
 */
function updateSchoolAcademicYear_(params) {
  var yearId = academicText_(params.academicYearId, 80, 'Select an academic year to edit.');
  var input = params.academicYear || {};
  var name = academicText_(input.name, 40, 'Enter an academic year name.');
  var startDate = academicDate_(input.startDate, 'Enter a valid academic year start date.');
  var endDate = academicDate_(input.endDate, 'Enter a valid academic year end date.');
  var reason = academicText_(params.reason, 500, 'Enter the reason for this academic-year correction.');
  if (endDate < startDate) {
    throw apiError_('INVALID_ACADEMIC_DATES', 'The academic year end date must be on or after its start date.');
  }

  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Academic_Years');
    var found = academicFindRow_(sheet, 'Academic_Year_ID', yearId, context.schoolId);
    if (!found) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'The academic year could not be found in this school workspace.');

    var before = found.values.slice();
    var record = academicObject_(found.headers, before);
    var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
    if (years.some(function (item) {
      return String(item.Academic_Year_ID) !== yearId &&
        String(item.Academic_Year_Name || '').trim().toLowerCase() === name.toLowerCase();
    })) {
      throw apiError_('DUPLICATE_ACADEMIC_YEAR', 'Another academic year already uses this name.');
    }
    if (years.some(function (item) {
      return String(item.Academic_Year_ID) !== yearId &&
        academicRangesOverlap_(startDate, endDate, item.Start_Date, item.End_Date);
    })) {
      throw apiError_('ACADEMIC_YEAR_OVERLAP', 'The replacement dates overlap another academic year.');
    }

    var previousStart = String(record.Start_Date || '');
    var previousEnd = String(record.End_Date || '');
    var datesChanged = previousStart !== startDate || previousEnd !== endDate;
    if (datesChanged) {
      var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId)
        .filter(function (item) { return String(item.Academic_Year_ID) === yearId; });
      var outsideTerms = terms.filter(function (item) {
        return String(item.Start_Date || '') < startDate || String(item.End_Date || '') > endDate;
      });
      if (outsideTerms.length) {
        var termNames = outsideTerms.slice(0, 3).map(function (item) {
          return String(item.Term_Name || item.Term_ID) + ' (' + item.Start_Date + ' to ' + item.End_Date + ')';
        });
        throw apiError_('ACADEMIC_YEAR_HAS_OUTSIDE_TERMS',
          'The proposed year dates would exclude ' + outsideTerms.length +
          ' existing academic term(s): ' + termNames.join('; ') +
          '. Edit the affected term dates first, or choose year dates that contain every term. No records were changed.');
      }
      academicAssertNoDateDependencyConflicts_(
        context.spreadsheet, context.schoolId, yearId, 'Academic_Year_ID',
        startDate, endDate, 'YEAR'
      );
    }

    record.Academic_Year_Name = name;
    record.Start_Date = startDate;
    record.End_Date = endDate;
    record.Updated_At = new Date().toISOString();
    academicWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      writeAcademicAudit_(context, 'UPDATE_ACADEMIC_YEAR', 'ACADEMICS', 'ACADEMIC_YEAR', yearId,
        'Replaced academic year values from [' + String(before[found.headers.indexOf('Academic_Year_Name')]) +
        '; ' + previousStart + ' to ' + previousEnd + '] to [' + name + '; ' +
        startDate + ' to ' + endDate + ']. Reason: ' + reason);
    } catch (error) {
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      throw error;
    }
    return record;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Replace an existing term while retaining its permanent ID and parent year.
 * Re-parenting a term is deliberately excluded because it would require an
 * explicit migration of every record that references the term and its year.
 */
function updateSchoolAcademicTerm_(params) {
  var termId = academicText_(params.termId, 80, 'Select an academic term to edit.');
  var input = params.term || {};
  var name = academicText_(input.name, 40, 'Enter a term name.');
  var order = Number(input.order);
  var startDate = academicDate_(input.startDate, 'Enter a valid term start date.');
  var endDate = academicDate_(input.endDate, 'Enter a valid term end date.');
  var reason = academicText_(params.reason, 500, 'Enter the reason for this academic-term correction.');
  if (!Number.isInteger(order) || order < 1 || order > 20) {
    throw apiError_('INVALID_TERM_ORDER', 'Term order must be a whole number between 1 and 20.');
  }
  if (endDate < startDate) {
    throw apiError_('INVALID_TERM_DATES', 'The term end date must be on or after its start date.');
  }

  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Academic_Terms');
    var found = academicFindRow_(sheet, 'Term_ID', termId, context.schoolId);
    if (!found) throw apiError_('ACADEMIC_TERM_NOT_FOUND', 'The academic term could not be found in this school workspace.');

    var before = found.values.slice();
    var record = academicObject_(found.headers, before);
    var yearId = String(record.Academic_Year_ID || '');
    if (input.academicYearId && String(input.academicYearId) !== yearId) {
      throw apiError_('ACADEMIC_TERM_YEAR_IMMUTABLE',
        'An existing term cannot be moved to another academic year through Edit. Its existing year relationship must be preserved.');
    }
    var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
    var year = years.find(function (item) { return String(item.Academic_Year_ID) === yearId; });
    if (!year) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'The academic year linked to this term could not be found.');
    if (startDate < String(year.Start_Date) || endDate > String(year.End_Date)) {
      throw apiError_('TERM_OUTSIDE_ACADEMIC_YEAR', 'The replacement term dates must remain within ' +
        String(year.Academic_Year_Name) + ' (' + year.Start_Date + ' to ' + year.End_Date + ').');
    }

    var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
    if (terms.some(function (item) {
      return String(item.Term_ID) !== termId && String(item.Academic_Year_ID) === yearId &&
        (String(item.Term_Name || '').trim().toLowerCase() === name.toLowerCase() ||
          Number(item.Term_Order) === order);
    })) {
      throw apiError_('DUPLICATE_ACADEMIC_TERM', 'Another term in this academic year already uses this name or order.');
    }
    if (terms.some(function (item) {
      return String(item.Term_ID) !== termId && String(item.Academic_Year_ID) === yearId &&
        academicRangesOverlap_(startDate, endDate, item.Start_Date, item.End_Date);
    })) {
      throw apiError_('ACADEMIC_TERM_OVERLAP', 'The replacement term dates overlap another term in this academic year.');
    }

    var previousStart = String(record.Start_Date || '');
    var previousEnd = String(record.End_Date || '');
    var datesChanged = previousStart !== startDate || previousEnd !== endDate;
    if (datesChanged) {
      academicAssertNoDateDependencyConflicts_(
        context.spreadsheet, context.schoolId, termId, 'Term_ID',
        startDate, endDate, 'TERM'
      );
    }

    record.Term_Name = name;
    record.Term_Order = order;
    record.Start_Date = startDate;
    record.End_Date = endDate;
    record.Updated_At = new Date().toISOString();
    academicWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      writeAcademicAudit_(context, 'UPDATE_ACADEMIC_TERM', 'ACADEMICS', 'ACADEMIC_TERM', termId,
        'Replaced term values from [' + String(before[found.headers.indexOf('Term_Name')]) +
        '; order ' + String(before[found.headers.indexOf('Term_Order')]) + '; ' +
        previousStart + ' to ' + previousEnd + '] to [' + name + '; order ' + order +
        '; ' + startDate + ' to ' + endDate + ']. Reason: ' + reason);
    } catch (error) {
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      throw error;
    }
    return record;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Checks only date-bearing records whose dates represent activity inside the
 * selected academic period. ID-linked assignments and financial history are
 * not rewritten: their effective scope is recalculated from the updated period.
 */
function academicAssertNoDateDependencyConflicts_(spreadsheet, schoolId, periodId, idHeader, startDate, endDate, scope) {
  var specifications = [
    { sheet: 'School_Calendar', label: 'school calendar event', dateFields: ['Start_Date', 'End_Date'] },
    { sheet: 'School_Attendance_Days', label: 'school attendance day', dateFields: ['Attendance_Date'] },
    { sheet: 'Attendance_Records', label: 'official attendance record', dateFields: ['Attendance_Date'] },
    { sheet: 'Attendance_Submissions', label: 'staff attendance submission', dateFields: ['Attendance_Date'] },
    { sheet: 'Assessment_Entries', label: 'assessment entry', dateFields: ['Entry_Date'] }
  ];
  var conflicts = [];

  specifications.forEach(function (specification) {
    var sheet = spreadsheet.getSheetByName(specification.sheet);
    if (!sheet || sheet.getLastRow() < 2) return;
    var values = sheet.getDataRange().getValues();
    var headers = values[0].map(function (value) { return String(value || '').trim(); });
    var schoolIndex = headers.indexOf('School_ID');
    var periodIndex = headers.indexOf(idHeader);
    var dateIndexes = specification.dateFields.map(function (field) { return headers.indexOf(field); });
    if (schoolIndex < 0 || periodIndex < 0 || dateIndexes.some(function (index) { return index < 0; })) {
      throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH',
        'The ' + specification.sheet + ' worksheet is missing columns required to validate academic-period corrections.');
    }

    var count = 0;
    var examples = [];
    values.slice(1).forEach(function (row) {
      if (String(row[schoolIndex] || '') !== String(schoolId) ||
          String(row[periodIndex] || '') !== String(periodId)) return;
      var dates = dateIndexes.map(function (index) {
        return String(academicSerialise_(row[index]) || '');
      }).filter(Boolean);
      var outside = dates.some(function (date) { return date < startDate || date > endDate; });
      if (outside) {
        count += 1;
        if (examples.length < 3) examples.push(dates.join(' to '));
      }
    });
    if (count) conflicts.push({
      label: specification.label,
      count: count,
      examples: examples
    });
  });

  if (conflicts.length) {
    var details = conflicts.map(function (item) {
      return item.count + ' ' + item.label + (item.count === 1 ? '' : 's') +
        (item.examples.length ? ' (date(s): ' + item.examples.join(', ') + ')' : '');
    });
    throw apiError_('ACADEMIC_PERIOD_HAS_DEPENDENT_RECORDS',
      'The proposed dates would place existing records outside this ' + scope.toLowerCase() +
      ': ' + details.join('; ') +
      '. No records were changed. Review the affected records before changing this period.');
  }
}

function setSchoolCurrentAcademicPeriod_(params) {
  var yearId = academicText_(params.academicYearId, 80, 'Select an academic year.');
  var termId = academicText_(params.termId, 80, 'Select a term.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var yearsSheet = context.spreadsheet.getSheetByName('Academic_Years');
    var termsSheet = context.spreadsheet.getSheetByName('Academic_Terms');
    var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
    var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
    var year = years.find(function (row) { return String(row.Academic_Year_ID) === yearId; });
    var term = terms.find(function (row) {
      return String(row.Term_ID) === termId && String(row.Academic_Year_ID) === yearId;
    });
    if (!year || String(year.Academic_Year_Status).toUpperCase() !== 'ACTIVE') {
      throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'The selected academic year is unavailable.');
    }
    if (!term || String(term.Term_Status).toUpperCase() !== 'ACTIVE') {
      throw apiError_('ACADEMIC_TERM_NOT_FOUND', 'The selected term is unavailable for that academic year.');
    }

    setAcademicCurrentFlag_(yearsSheet, 'Academic_Year_ID', yearId, context.schoolId, 'Is_Current');
    setAcademicCurrentFlag_(termsSheet, 'Term_ID', termId, context.schoolId, 'Is_Current');
    writeAcademicAudit_(context, 'SET_CURRENT_ACADEMIC_PERIOD', 'ACADEMICS', 'ACADEMIC_TERM', termId, 'Set current period to ' + year.Academic_Year_Name + ' / ' + term.Term_Name);
    return { academicYearId: yearId, termId: termId, academicYearName: year.Academic_Year_Name, termName: term.Term_Name };
  } finally {
    lock.releaseLock();
  }
}

function createSchoolClass_(params) {
  var input = params.schoolClass || {};
  var code = academicText_(input.code, 30, 'Enter a class code.').toUpperCase();
  var name = academicText_(input.name, 60, 'Enter a class name.');
  var level = academicText_(input.educationLevel, 30, 'Select an education level.').toUpperCase();
  var section = String(input.section || '').trim().slice(0, 30);
  var gradeOrder = input.gradeOrder === '' || input.gradeOrder === null || input.gradeOrder === undefined ? '' : Number(input.gradeOrder);
  var capacity = input.capacity === '' || input.capacity === null || input.capacity === undefined ? '' : Number(input.capacity);
  if (gradeOrder !== '' && (!Number.isInteger(gradeOrder) || gradeOrder < 0 || gradeOrder > 100)) {
    throw apiError_('INVALID_GRADE_ORDER', 'Grade order must be a whole number from 0 to 100.');
  }
  if (capacity !== '' && (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000)) {
    throw apiError_('INVALID_CLASS_CAPACITY', 'Class capacity must be a whole number between 1 and 10,000.');
  }
  if (['CRECHE', 'NURSERY', 'KINDERGARTEN', 'PRIMARY', 'JHS', 'SHS', 'OTHER'].indexOf(level) < 0) {
    throw apiError_('INVALID_EDUCATION_LEVEL', 'Select a valid education level.');
  }

  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
    if (classes.some(function (row) {
      return String(row.Class_Code).toUpperCase() === code ||
        (String(row.Class_Name).toLowerCase() === name.toLowerCase() &&
          String(row.Section || '').toLowerCase() === section.toLowerCase());
    })) {
      throw apiError_('DUPLICATE_CLASS', 'A class with this code or name and section already exists.');
    }

    var now = new Date().toISOString();
    var record = {
      Class_ID: academicId_('CLASS'),
      School_ID: context.schoolId,
      Class_Code: code,
      Class_Name: name,
      Education_Level: level,
      Grade_Order: gradeOrder,
      Section: section,
      Capacity: capacity,
      Class_Status: 'ACTIVE',
      Created_At: now,
      Updated_At: now
    };
    appendAcademicRecord_(context.spreadsheet, 'Classes', record);
    writeAcademicAudit_(context, 'CREATE_CLASS', 'ACADEMICS', 'CLASS', record.Class_ID, 'Created class ' + name + ' (' + code + ')');
    return record;
  } finally {
    lock.releaseLock();
  }
}

function updateSchoolClassStatus_(params) {
  var classId = academicText_(params.classId, 80, 'Select a valid class.');
  var status = academicText_(params.status, 20, 'Select a class status.').toUpperCase();
  if (['ACTIVE','INACTIVE'].indexOf(status) < 0) {
    throw apiError_('INVALID_CLASS_STATUS', 'Choose Active or Inactive.');
  }
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Classes');
    var found = academicFindRow_(sheet, 'Class_ID', classId, context.schoolId);
    if (!found) throw apiError_('CLASS_NOT_FOUND', 'The selected class could not be found in this school workspace.');
    var before = found.values.slice();
    var record = academicObject_(found.headers, before);
    var previous = String(record.Class_Status || '').toUpperCase();
    if (previous === status) throw apiError_('CLASS_STATUS_UNCHANGED', 'The class already has this status.');

    if (status === 'INACTIVE') {
      var offeringSheet = context.spreadsheet.getSheetByName('Class_Subjects');
      if (offeringSheet && offeringSheet.getLastRow() > 1) {
        var activeOfferings = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId).filter(function (item) {
          return String(item.Class_ID) === classId && String(item.Status).toUpperCase() === 'ACTIVE';
        });
        if (activeOfferings.length) {
          throw apiError_('CLASS_HAS_ACTIVE_OFFERINGS', 'Deactivate the ' + activeOfferings.length + ' active class-subject offering(s) before archiving this class.');
        }
      }
      var assignmentSheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
      if (assignmentSheet && assignmentSheet.getLastRow() > 1) {
        var assignments = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId);
        var dependentAssignments = assignments.filter(function (item) {
          return String(item.Class_ID) === classId &&
            ['ACTIVE','SUSPENDED'].indexOf(String(item.Assignment_Status || '').toUpperCase()) >= 0;
        });
        if (dependentAssignments.length) {
          throw apiError_('CLASS_HAS_ACTIVE_ASSIGNMENTS', 'End or resolve the ' + dependentAssignments.length + ' active or suspended teaching assignment(s) before archiving this class.');
        }
      }
      var learnerSheet = context.spreadsheet.getSheetByName('Learners');
      if (learnerSheet && learnerSheet.getLastRow() > 1) {
        var learners = readAcademicRows_(context.spreadsheet, 'Learners', context.schoolId);
        var placedLearners = learners.filter(function (item) {
          return String(item.Current_Class_ID || '') === classId &&
            ['ACTIVE','PENDING','PENDING_PLACEMENT'].indexOf(String(item.Learner_Status || '').toUpperCase()) >= 0;
        });
        if (placedLearners.length) {
          throw apiError_('CLASS_HAS_CURRENT_LEARNERS', 'Move or update the ' + placedLearners.length + ' currently placed learner(s) before archiving this class.');
        }
      }
    }

    record.Class_Status = status;
    record.Updated_At = new Date().toISOString();
    academicWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      writeAcademicAudit_(context, status === 'INACTIVE' ? 'ARCHIVE_CLASS' : 'REACTIVATE_CLASS',
        'ACADEMICS', 'CLASS', classId, 'Changed class ' + record.Class_Name + ' from ' + previous + ' to ' + status + '.');
    } catch (error) {
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      throw error;
    }
    return { classId: classId, className: record.Class_Name, previousStatus: previous, status: status, archived: status === 'INACTIVE' };
  } finally { lock.releaseLock(); }
}


function createSchoolSubject_(params) {
  var input = params.subject || {};
  var name = academicText_(input.name, 100, 'Enter a subject name.');
  var code = academicText_(input.code, 30, 'Enter a subject code.').toUpperCase().replace(/\s+/g, '-');
  var requestedLevels = Array.isArray(input.educationLevels) ? input.educationLevels : [input.educationLevel];
  var allowedLevels = ['CRECHE','NURSERY','KINDERGARTEN','PRIMARY','JHS','GENERAL'];
  var levels = requestedLevels.map(function (value) { return String(value || '').trim().toUpperCase(); })
    .filter(function (value, index, values) { return value && values.indexOf(value) === index; });
  if (!levels.length || levels.some(function (value) { return allowedLevels.indexOf(value) < 0; })) {
    throw apiError_('INVALID_SUBJECT_LEVEL', 'Select one or more supported education levels.');
  }
  if (levels.indexOf('GENERAL') >= 0) levels = ['GENERAL'];
  var level = levels[0];
  var applicableLevels = levels.join(',');
  var category = academicText_(input.category, 30, 'Select a subject category.').toUpperCase();
  if (['CORE','ELECTIVE','CO_CURRICULAR','OTHER'].indexOf(category) < 0) {
    throw apiError_('INVALID_SUBJECT_CATEGORY', 'Select a supported subject category.');
  }
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
    if (subjects.some(function (x) { return String(x.Subject_Code).toUpperCase() === code; })) {
      throw apiError_('DUPLICATE_SUBJECT_CODE', 'This subject code already exists in the school catalogue.');
    }
    if (subjects.some(function (x) {
      var existingLevels = String(x.Applicable_Education_Levels || x.Education_Level || '').split(/[;,|]/).map(function (value) { return value.trim().toUpperCase(); }).filter(Boolean);
      return String(x.Subject_Name).trim().toLowerCase() === name.toLowerCase() &&
        (!existingLevels.length || existingLevels.indexOf('GENERAL') >= 0 || levels.indexOf('GENERAL') >= 0 ||
          levels.some(function (candidateLevel) { return existingLevels.indexOf(candidateLevel) >= 0; }));
    })) {
      throw apiError_('DUPLICATE_SUBJECT', 'This subject already exists for at least one selected education level.');
    }
    var record = {
      Subject_ID: academicId_('SUB'), School_ID: context.schoolId, Subject_Code: code,
      Subject_Name: name, Education_Level: level, Applicable_Education_Levels: applicableLevels, Subject_Category: category,
      Display_Order: Number(input.displayOrder || subjects.length + 1), Subject_Status: 'ACTIVE',
      Created_At: new Date().toISOString(), Updated_At: new Date().toISOString()
    };
    appendAcademicRecord_(context.spreadsheet, 'Subjects', record);
    try { writeAcademicAudit_(context, 'CREATE_SUBJECT', 'ACADEMICS', 'SUBJECT', record.Subject_ID, 'Created subject ' + name + ' for ' + level + '.'); }
    catch (error) { academicDeleteById_(context.spreadsheet, 'Subjects', 'Subject_ID', record.Subject_ID, context.schoolId); throw error; }
    return record;
  } finally { lock.releaseLock(); }
}

function updateSchoolSubject_(params) {
  var subjectId = academicText_(params.subjectId, 100, 'Select a subject.');
  var input = params.subject || {};
  var name = academicText_(input.name, 100, 'Enter a subject name.');
  var code = academicText_(input.code, 30, 'Enter a subject code.').toUpperCase().replace(/\s+/g, '-');
  var requestedLevels = Array.isArray(input.educationLevels) ? input.educationLevels : [input.educationLevel];
  var allowedLevels = ['CRECHE','NURSERY','KINDERGARTEN','PRIMARY','JHS','GENERAL'];
  var levels = requestedLevels.map(function (value) { return String(value || '').trim().toUpperCase(); })
    .filter(function (value, index, values) { return value && values.indexOf(value) === index; });
  if (!levels.length || levels.some(function (value) { return allowedLevels.indexOf(value) < 0; })) {
    throw apiError_('INVALID_SUBJECT_LEVEL', 'Select one or more supported education levels.');
  }
  if (levels.indexOf('GENERAL') >= 0) levels = ['GENERAL'];
  var level = levels[0], applicableLevels = levels.join(',');
  var category = academicText_(input.category, 30, 'Select a subject category.').toUpperCase();
  if (['CORE','ELECTIVE','CO_CURRICULAR','OTHER'].indexOf(category) < 0) {
    throw apiError_('INVALID_SUBJECT_CATEGORY', 'Select a supported subject category.');
  }
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Subjects');
    var found = academicFindRow_(sheet, 'Subject_ID', subjectId, context.schoolId);
    if (!found) throw apiError_('SUBJECT_NOT_FOUND', 'The selected subject could not be found in this school catalogue.');
    var before = found.values.slice(), record = academicObject_(found.headers, before);
    var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
    if (subjects.some(function (item) { return String(item.Subject_ID) !== subjectId && String(item.Subject_Code).toUpperCase() === code; })) {
      throw apiError_('DUPLICATE_SUBJECT_CODE', 'This subject code already exists in the school catalogue.');
    }
    if (subjects.some(function (item) {
      var existingLevels = String(item.Applicable_Education_Levels || item.Education_Level || '').split(/[;,|]/).map(function (value) { return value.trim().toUpperCase(); }).filter(Boolean);
      return String(item.Subject_ID) !== subjectId && String(item.Subject_Name).trim().toLowerCase() === name.toLowerCase() &&
        (!existingLevels.length || existingLevels.indexOf('GENERAL') >= 0 || levels.indexOf('GENERAL') >= 0 ||
          levels.some(function (candidateLevel) { return existingLevels.indexOf(candidateLevel) >= 0; }));
    })) {
      throw apiError_('DUPLICATE_SUBJECT', 'This subject already exists for at least one selected education level.');
    }
    var offerings = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId).filter(function (item) {
      return String(item.Subject_ID) === subjectId && String(item.Status).toUpperCase() === 'ACTIVE';
    });
    if (offerings.length) {
      var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
      var invalidOffering = offerings.find(function (offering) {
        var cls = classes.find(function (item) { return String(item.Class_ID) === String(offering.Class_ID); });
        return !cls || !academicSubjectAppliesToClass_(applicableLevels, cls.Education_Level);
      });
      if (invalidOffering) {
        throw apiError_('SUBJECT_HAS_INCOMPATIBLE_OFFERINGS', 'Resolve active class-subject offerings that fall outside the revised education levels before updating this subject.');
      }
    }
    var assignmentSheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
    if (assignmentSheet && assignmentSheet.getLastRow() > 1) {
      var activeAssignments = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId).filter(function (item) {
        return String(item.Subject_ID) === subjectId &&
          ['ACTIVE','SUSPENDED'].indexOf(String(item.Assignment_Status || '').toUpperCase()) >= 0;
      });
      if (activeAssignments.length) {
        var assignmentClasses = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
        var invalidAssignment = activeAssignments.find(function (assignment) {
          var cls = assignmentClasses.find(function (item) { return String(item.Class_ID) === String(assignment.Class_ID); });
          return !cls || !academicSubjectAppliesToClass_(applicableLevels, cls.Education_Level);
        });
        if (invalidAssignment) {
          throw apiError_('SUBJECT_HAS_INCOMPATIBLE_ASSIGNMENTS', 'Resolve active or suspended teaching assignments that fall outside the revised education levels before updating this subject.');
        }
      }
    }
    record.Subject_Code = code;
    record.Subject_Name = name;
    record.Education_Level = level;
    record.Applicable_Education_Levels = applicableLevels;
    record.Subject_Category = category;
    record.Display_Order = Number(input.displayOrder || record.Display_Order || 1);
    record.Updated_At = new Date().toISOString();
    academicWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      writeAcademicAudit_(context, 'UPDATE_SUBJECT', 'ACADEMICS', 'SUBJECT', subjectId, 'Updated subject ' + name + ' and its applicable education levels.');
    } catch (error) {
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      throw error;
    }
    return record;
  } finally { lock.releaseLock(); }
}

function updateSchoolSubjectStatus_(params) {
  var subjectId = academicText_(params.subjectId, 100, 'Select a subject.');
  var status = academicText_(params.status, 20, 'Select a subject status.').toUpperCase();
  if (['ACTIVE','INACTIVE'].indexOf(status) < 0) throw apiError_('INVALID_SUBJECT_STATUS', 'Choose Active or Inactive.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Subjects');
    var found = academicFindRow_(sheet, 'Subject_ID', subjectId, context.schoolId);
    if (!found) throw apiError_('SUBJECT_NOT_FOUND', 'The selected subject could not be found in this school catalogue.');
    var before = found.values.slice(), record = academicObject_(found.headers, before);
    if (String(record.Subject_Status).toUpperCase() === status) throw apiError_('SUBJECT_STATUS_UNCHANGED', 'The subject already has this status.');

    var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
    if (status === 'ACTIVE') {
      if (subjects.some(function (item) { return String(item.Subject_ID) !== subjectId && String(item.Subject_Code).toUpperCase() === String(record.Subject_Code).toUpperCase(); })) {
        throw apiError_('DUPLICATE_SUBJECT_CODE', 'Another subject already uses this subject code.');
      }
      var currentLevels = String(record.Applicable_Education_Levels || record.Education_Level || '').split(/[;,|]/).map(function (value) { return value.trim().toUpperCase(); }).filter(Boolean);
      if (subjects.some(function (item) {
        if (String(item.Subject_ID) === subjectId || String(item.Subject_Name).trim().toLowerCase() !== String(record.Subject_Name).trim().toLowerCase()) return false;
        var otherLevels = String(item.Applicable_Education_Levels || item.Education_Level || '').split(/[;,|]/).map(function (value) { return value.trim().toUpperCase(); }).filter(Boolean);
        return !otherLevels.length || !currentLevels.length || otherLevels.indexOf('GENERAL') >= 0 || currentLevels.indexOf('GENERAL') >= 0 ||
          currentLevels.some(function (level) { return otherLevels.indexOf(level) >= 0; });
      })) throw apiError_('DUPLICATE_SUBJECT', 'Another subject already exists for at least one of these education levels.');
    } else {
      var offeringSheet = context.spreadsheet.getSheetByName('Class_Subjects');
      if (offeringSheet && offeringSheet.getLastRow() > 1) {
        var activeOfferings = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId).filter(function (item) {
          return String(item.Subject_ID) === subjectId && String(item.Status).toUpperCase() === 'ACTIVE';
        });
        if (activeOfferings.length) {
          throw apiError_('SUBJECT_HAS_ACTIVE_OFFERINGS', 'Deactivate the ' + activeOfferings.length + ' active class-subject offering(s) before deactivating this subject.');
        }
      }
      var assignmentSheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
      if (assignmentSheet && assignmentSheet.getLastRow() > 1) {
        var activeAssignments = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId).filter(function (item) {
          return String(item.Subject_ID) === subjectId &&
            ['ACTIVE','SUSPENDED'].indexOf(String(item.Assignment_Status || '').toUpperCase()) >= 0;
        });
        if (activeAssignments.length) {
          throw apiError_('SUBJECT_HAS_ACTIVE_ASSIGNMENTS', 'End or resolve the ' + activeAssignments.length + ' active or suspended teaching assignment(s) before deactivating this subject.');
        }
      }
    }

    record.Subject_Status = status;
    record.Updated_At = new Date().toISOString();
    academicWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try { writeAcademicAudit_(context, status === 'ACTIVE' ? 'REACTIVATE_SUBJECT' : 'DEACTIVATE_SUBJECT', 'ACADEMICS', 'SUBJECT', subjectId, 'Changed subject ' + record.Subject_Name + ' status to ' + status + '.'); }
    catch (error) { sheet.getRange(found.rowNumber,1,1,found.headers.length).setValues([before]); throw error; }
    return record;
  } finally { lock.releaseLock(); }
}

function academicSubjectAppliesToClass_(configuredLevels, classLevel) {
  var selected = String(classLevel || '').trim().toUpperCase();
  var applicable = String(configuredLevels || '').split(/[;,|]/).map(function (value) {
    return value.trim().toUpperCase();
  }).filter(Boolean);
  if (!applicable.length || applicable.indexOf('GENERAL') >= 0) return true;
  return applicable.indexOf(selected) >= 0;
}

function createSchoolClassSubject_(params) {
  var classId = academicText_(params.classId, 100, 'Select a class.');
  var subjectId = academicText_(params.subjectId, 100, 'Select a subject.');
  var yearId = academicText_(params.academicYearId, 100, 'Select an academic year.');
  var termId = String(params.termId || '').trim();
  if (termId.length > 100) throw apiError_('INVALID_ACADEMIC_TERM', 'Select a valid academic term.');
  var compulsory = params.isCompulsory === true;
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var cls = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId).find(function (x) { return String(x.Class_ID) === classId && String(x.Class_Status).toUpperCase() === 'ACTIVE'; });
    var subject = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId).find(function (x) { return String(x.Subject_ID) === subjectId && String(x.Subject_Status).toUpperCase() === 'ACTIVE'; });
    var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (x) { return String(x.Academic_Year_ID) === yearId && String(x.Academic_Year_Status).toUpperCase() === 'ACTIVE'; });
    if (!cls) throw apiError_('CLASS_NOT_FOUND', 'Select an active class belonging to this school.');
    if (!subject) throw apiError_('SUBJECT_NOT_FOUND', 'Select an active subject belonging to this school.');
    if (!year) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'Select an active academic year belonging to this school.');
    var term = null;
    if (termId) {
      term = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId).find(function (x) {
        return String(x.Term_ID) === termId && String(x.Academic_Year_ID) === yearId && String(x.Term_Status).toUpperCase() === 'ACTIVE';
      });
      if (!term) throw apiError_('TERM_NOT_FOUND', 'Select an active academic term within the chosen academic year.');
    }
    if (!academicSubjectAppliesToClass_(subject.Applicable_Education_Levels || subject.Education_Level, cls.Education_Level)) {
      throw apiError_('SUBJECT_LEVEL_MISMATCH', 'The subject education level is not configured for the selected class level.');
    }
    var offerings = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId);
    var existingOffering = offerings.find(function (x) {
      return String(x.Class_ID) === classId && String(x.Subject_ID) === subjectId &&
        String(x.Academic_Year_ID) === yearId && String(x.Term_ID || '') === termId;
    });
    var overlappingActiveOffering = offerings.some(function (x) {
      var existingTermId = String(x.Term_ID || '');
      return String(x.Class_ID) === classId && String(x.Subject_ID) === subjectId &&
        String(x.Academic_Year_ID) === yearId && String(x.Status).toUpperCase() === 'ACTIVE' &&
        (!termId || !existingTermId || existingTermId === termId);
    });
    if (overlappingActiveOffering) {
      throw apiError_('DUPLICATE_CLASS_SUBJECT', 'This subject is already offered for an overlapping academic period in the selected class and year.');
    }
    if (existingOffering) {
      var offeringSheet = context.spreadsheet.getSheetByName('Class_Subjects');
      var existingRow = academicFindRow_(offeringSheet, 'Class_Subject_ID', existingOffering.Class_Subject_ID, context.schoolId);
      if (!existingRow) throw apiError_('CLASS_SUBJECT_NOT_FOUND', 'The existing class-subject offering could not be found.');
      var previousValues = existingRow.values.slice();
      var restored = academicObject_(existingRow.headers, previousValues);
      restored.Status = 'ACTIVE';
      restored.Is_Compulsory = compulsory;
      restored.Term_ID = termId;
      academicWriteRecord_(offeringSheet, existingRow.rowNumber, existingRow.headers, restored);
      try {
        writeAcademicAudit_(context, 'REACTIVATE_CLASS_SUBJECT', 'ACADEMICS', 'CLASS_SUBJECT', restored.Class_Subject_ID,
          subject.Subject_Name + ' reactivated for ' + cls.Class_Name + ' in ' + year.Academic_Year_Name + (term ? ' (' + term.Term_Name + ')' : ' (All Terms)') + '.');
      } catch (error) {
        offeringSheet.getRange(existingRow.rowNumber, 1, 1, existingRow.headers.length).setValues([previousValues]);
        throw error;
      }
      return restored;
    }
    var record = {
      Class_Subject_ID: academicId_('CSO'), School_ID: context.schoolId, Class_ID: classId,
      Subject_ID: subjectId, Academic_Year_ID: yearId, Term_ID: termId, Is_Compulsory: compulsory, Status: 'ACTIVE'
    };
    appendAcademicRecord_(context.spreadsheet, 'Class_Subjects', record);
    try { writeAcademicAudit_(context, 'OFFER_SUBJECT_TO_CLASS', 'ACADEMICS', 'CLASS_SUBJECT', record.Class_Subject_ID, subject.Subject_Name + ' offered to ' + cls.Class_Name + ' for ' + year.Academic_Year_Name + (term ? ' (' + term.Term_Name + ')' : ' (All Terms)') + '.'); }
    catch (error) { academicDeleteById_(context.spreadsheet, 'Class_Subjects', 'Class_Subject_ID', record.Class_Subject_ID, context.schoolId); throw error; }
    return record;
  } finally { lock.releaseLock(); }
}

function updateSchoolClassSubjectStatus_(params) {
  var id = academicText_(params.classSubjectId, 100, 'Select a class-subject offering.');
  var status = academicText_(params.status, 20, 'Select an offering status.').toUpperCase();
  if (['ACTIVE','INACTIVE'].indexOf(status) < 0) throw apiError_('INVALID_CLASS_SUBJECT_STATUS', 'Choose Active or Inactive.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Class_Subjects');
    var found = academicFindRow_(sheet, 'Class_Subject_ID', id, context.schoolId);
    if (!found) throw apiError_('CLASS_SUBJECT_NOT_FOUND', 'The class-subject offering was not found.');
    var before = found.values.slice(), record = academicObject_(found.headers, before);
    if (String(record.Status).toUpperCase() === status) throw apiError_('CLASS_SUBJECT_STATUS_UNCHANGED', 'The offering already has this status.');

    if (status === 'ACTIVE') {
      var cls = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId).find(function (item) {
        return String(item.Class_ID) === String(record.Class_ID) && String(item.Class_Status).toUpperCase() === 'ACTIVE';
      });
      var subject = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId).find(function (item) {
        return String(item.Subject_ID) === String(record.Subject_ID) && String(item.Subject_Status).toUpperCase() === 'ACTIVE';
      });
      var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (item) {
        return String(item.Academic_Year_ID) === String(record.Academic_Year_ID) && String(item.Academic_Year_Status).toUpperCase() === 'ACTIVE';
      });
      if (!cls) throw apiError_('CLASS_NOT_FOUND', 'Reactivate the class before restoring this subject offering.');
      if (!subject) throw apiError_('SUBJECT_NOT_FOUND', 'The subject is no longer active in the catalogue.');
      if (!year) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'The academic year is no longer active.');
      if (String(record.Term_ID || '')) {
        var term = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId).find(function (item) {
          return String(item.Term_ID) === String(record.Term_ID) && String(item.Academic_Year_ID) === String(record.Academic_Year_ID) &&
            String(item.Term_Status).toUpperCase() === 'ACTIVE';
        });
        if (!term) throw apiError_('TERM_NOT_FOUND', 'Reactivate the academic term before restoring this subject offering.');
      }
      if (!academicSubjectAppliesToClass_(subject.Applicable_Education_Levels || subject.Education_Level, cls.Education_Level)) {
        throw apiError_('SUBJECT_LEVEL_MISMATCH', 'The subject education level is not configured for the selected class level.');
      }
      var duplicate = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId).some(function (item) {
        return String(item.Class_Subject_ID) !== id && String(item.Class_ID) === String(record.Class_ID) &&
          String(item.Subject_ID) === String(record.Subject_ID) && String(item.Academic_Year_ID) === String(record.Academic_Year_ID) &&
          String(item.Status).toUpperCase() === 'ACTIVE' &&
          (!String(record.Term_ID || '') || !String(item.Term_ID || '') || String(item.Term_ID || '') === String(record.Term_ID || ''));
      });
      if (duplicate) throw apiError_('DUPLICATE_CLASS_SUBJECT', 'Another active offering already exists for this class, subject and academic year.');
    } else {
      var assignmentSheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
      if (assignmentSheet && assignmentSheet.getLastRow() > 1) {
        var dependencies = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId).filter(function (item) {
          return String(item.Class_ID) === String(record.Class_ID) &&
            String(item.Subject_ID) === String(record.Subject_ID) &&
            String(item.Academic_Year_ID) === String(record.Academic_Year_ID) &&
            (!String(record.Term_ID || '') || !String(item.Term_ID || '') || String(item.Term_ID || '') === String(record.Term_ID || '')) &&
            ['ACTIVE','SUSPENDED'].indexOf(String(item.Assignment_Status || '').toUpperCase()) >= 0;
        });
        if (dependencies.length) {
          throw apiError_('OFFERING_HAS_ASSIGNMENTS', 'End or resolve the ' + dependencies.length + ' active or suspended teaching assignment(s) before deactivating this subject offering.');
        }
      }
    }

    record.Status = status;
    academicWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try { writeAcademicAudit_(context, status === 'ACTIVE' ? 'REACTIVATE_CLASS_SUBJECT' : 'DEACTIVATE_CLASS_SUBJECT', 'ACADEMICS', 'CLASS_SUBJECT', id, 'Changed class-subject offering status to ' + status + '.'); }
    catch (error) { sheet.getRange(found.rowNumber,1,1,found.headers.length).setValues([before]); throw error; }
    return record;
  } finally { lock.releaseLock(); }
}


/**
 * Remove an offering only when no historical or assessment records depend on it.
 * If dependencies exist, retain the permanent row as INACTIVE instead.
 */
function removeSchoolClassSubject_(params) {
  var id = academicText_(params.classSubjectId, 100, 'Select a class-subject offering.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Class_Subjects');
    var found = academicFindRow_(sheet, 'Class_Subject_ID', id, context.schoolId);
    if (!found) throw apiError_('CLASS_SUBJECT_NOT_FOUND', 'The class-subject offering was not found.');
    var before = found.values.slice();
    var record = academicObject_(found.headers, before);
    var dependencySheets = ['Teacher_Assignments', 'Assessment_Schemes', 'Assessment_Entries', 'Grading_Scales'];
    var dependencies = [];
    dependencySheets.forEach(function (sheetName) {
      var dependencySheet = context.spreadsheet.getSheetByName(sheetName);
      if (!dependencySheet || dependencySheet.getLastRow() < 2) return;
      readAcademicRows_(context.spreadsheet, sheetName, context.schoolId).forEach(function (item) {
        var dependencyClassId = String(item.Class_ID || '');
        var classMatches = dependencyClassId === String(record.Class_ID) ||
          (!dependencyClassId && ['Assessment_Schemes', 'Grading_Scales'].indexOf(sheetName) >= 0);
        var sameOffering = classMatches &&
          String(item.Subject_ID || '') === String(record.Subject_ID) &&
          String(item.Academic_Year_ID || '') === String(record.Academic_Year_ID);
        var offeringTerm = String(record.Term_ID || '');
        var dependencyTerm = String(item.Term_ID || '');
        var overlappingPeriod = !offeringTerm || !dependencyTerm || offeringTerm === dependencyTerm;
        if (sameOffering && overlappingPeriod) dependencies.push({ sheet: sheetName, record: item });
      });
    });

    if (dependencies.length) {
      var activeAssignments = dependencies.filter(function (item) {
        return item.sheet === 'Teacher_Assignments' &&
          ['ACTIVE', 'SUSPENDED'].indexOf(String(item.record.Assignment_Status || '').toUpperCase()) >= 0;
      });
      if (activeAssignments.length) {
        throw apiError_('OFFERING_HAS_ASSIGNMENTS',
          'This offering cannot be removed or deactivated while ' + activeAssignments.length +
          ' active or suspended teaching assignment(s) depend on it. Resolve those assignments first.');
      }
      if (String(record.Status).toUpperCase() !== 'INACTIVE') {
        record.Status = 'INACTIVE';
        academicWriteRecord_(sheet, found.rowNumber, found.headers, record);
        try {
          writeAcademicAudit_(context, 'DEACTIVATE_CLASS_SUBJECT', 'ACADEMICS', 'CLASS_SUBJECT', id,
            'Retained as inactive because ' + dependencies.length + ' historical teaching or assessment record(s) depend on this offering.');
        } catch (error) {
          sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
          throw error;
        }
      }
      return {
        Class_Subject_ID: id,
        removed: false,
        deactivated: true,
        dependencyCount: dependencies.length
      };
    }

    sheet.deleteRow(found.rowNumber);
    try {
      writeAcademicAudit_(context, 'DELETE_CLASS_SUBJECT_OFFERING', 'ACADEMICS', 'CLASS_SUBJECT', id,
        'Permanently removed a class-subject offering with no teaching or assessment dependencies.');
    } catch (error) {
      sheet.insertRowBefore(found.rowNumber);
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      throw error;
    }
    return { Class_Subject_ID: id, removed: true, deactivated: false, dependencyCount: 0 };
  } finally {
    lock.releaseLock();
  }
}


function academicDeleteById_(spreadsheet, sheetName, idHeader, id, schoolId) {
  var sheet = spreadsheet.getSheetByName(sheetName), headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0].map(String);
  var values = sheet.getDataRange().getValues(), idIndex = headers.indexOf(idHeader), schoolIndex = headers.indexOf('School_ID');
  for (var i=values.length-1;i>=1;i--) if (String(values[i][idIndex])===String(id) && String(values[i][schoolIndex])===String(schoolId)) { sheet.deleteRow(i+1); return; }
}

function academicFindRow_(sheet, idHeader, id, schoolId) {
  var values = sheet.getDataRange().getValues(), headers = values[0].map(function (x) { return String(x || '').trim(); });
  var idIndex = headers.indexOf(idHeader), schoolIndex = headers.indexOf('School_ID');
  if (idIndex < 0 || schoolIndex < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The worksheet is missing its identifier or school column.');
  var matches = [];
  for (var i = 1; i < values.length; i++) if (String(values[i][idIndex]) === String(id) && String(values[i][schoolIndex]) === String(schoolId)) matches.push(i);
  if (matches.length > 1) throw apiError_('DUPLICATE_WORKBOOK_IDENTIFIER', 'The worksheet contains a duplicate identifier and requires review.');
  if (!matches.length) return null;
  return { rowNumber: matches[0] + 1, headers: headers, values: values[matches[0]] };
}
function academicObject_(headers, values) {
  var record = {};
  headers.forEach(function (header, index) { if (header) record[header] = academicSerialise_(values[index]); });
  return record;
}
function academicWriteRecord_(sheet, rowNumber, headers, record) {
  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([headers.map(function (header) {
    var value = Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
    return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
  })]);
}

function getSchoolAcademicContext_(params) {
  var membership = getSchoolAdminMembership_(params);
  var central = getCentralRegistryContext_().spreadsheet;
  var workspace = findCentralRecord_(central.getSheetByName('Workspace_Registry'), 'School_ID', membership.schoolId);
  if (!workspace || String(workspace.Provisioning_Status) !== 'SUCCEEDED' || !workspace.Workbook_ID) {
    throw apiError_('SCHOOL_WORKSPACE_UNAVAILABLE', 'The school workspace is not currently available.');
  }
  var spreadsheet = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  // Migrate only when the workbook version is stale or required tabs are missing.
  // Normal workspace reads use the fast path and do not reseed every worksheet.
  ensureSchoolWorkbookSchemaForRequest_(spreadsheet, String(membership.schoolId));
  return { membership: membership, schoolId: String(membership.schoolId), spreadsheet: spreadsheet };
}

const ACADEMIC_REQUIRED_HEADERS_ = {
  Academic_Years: ['Academic_Year_ID', 'School_ID', 'Academic_Year_Name', 'Start_Date', 'End_Date', 'Academic_Year_Status', 'Is_Current', 'Created_At', 'Updated_At'],
  Academic_Terms: ['Term_ID', 'School_ID', 'Academic_Year_ID', 'Term_Name', 'Term_Order', 'Start_Date', 'End_Date', 'Term_Status', 'Is_Current', 'Score_Entry_Status', 'Created_At', 'Updated_At'],
  Classes: ['Class_ID', 'School_ID', 'Class_Code', 'Class_Name', 'Education_Level', 'Grade_Order', 'Section', 'Capacity', 'Class_Status', 'Created_At', 'Updated_At'],
  Subjects: ['Subject_ID', 'School_ID', 'Subject_Code', 'Subject_Name', 'Education_Level', 'Applicable_Education_Levels', 'Subject_Category', 'Display_Order', 'Subject_Status', 'Created_At', 'Updated_At'],
  Class_Subjects: ['Class_Subject_ID', 'School_ID', 'Class_ID', 'Subject_ID', 'Academic_Year_ID', 'Is_Compulsory', 'Status'],
  School_Audit_Logs: ['Log_ID', 'School_ID', 'User_ID', 'Action', 'Module', 'Entity_Type', 'Entity_ID', 'Timestamp', 'Change_Summary', 'Outcome', 'Request_ID']
};

function validateAcademicHeaders_(headers, sheetName) {
  var required = ACADEMIC_REQUIRED_HEADERS_[sheetName] || [];
  var missing = required.filter(function (header) { return headers.indexOf(header) < 0; });
  if (missing.length) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The ' + sheetName + ' worksheet does not match the approved school workbook schema.');
  }
}

function readAcademicRows_(spreadsheet, sheetName, schoolId) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 1) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'A required academic worksheet is unavailable.');
  }
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (value) { return String(value || '').trim(); });
  validateAcademicHeaders_(headers, sheetName);
  var schoolIndex = headers.indexOf('School_ID');
  if (schoolIndex < 0) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'A required academic worksheet has an invalid structure.');
  }
  return values.slice(1).filter(function (row) {
    return String(row[schoolIndex] || '') === String(schoolId);
  }).map(function (row) {
    var record = {};
    headers.forEach(function (header, index) { if (header) record[header] = academicSerialise_(row[index]); });
    return record;
  });
}

function appendAcademicRecord_(spreadsheet, sheetName, record) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  validateAcademicHeaders_(headers, sheetName);
  var row = headers.map(function (header) {
    var value = Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
    return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setValues([row]);
}

function setAcademicCurrentFlag_(sheet, idHeader, selectedId, schoolId, flagHeader) {
  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (value) { return String(value || '').trim(); });
  var schoolIndex = headers.indexOf('School_ID');
  var idIndex = headers.indexOf(idHeader);
  var flagIndex = headers.indexOf(flagHeader);
  var updatedIndex = headers.indexOf('Updated_At');
  if (schoolIndex < 0 || idIndex < 0 || flagIndex < 0) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The academic period worksheet has an invalid structure.');
  }
  var found = false;
  for (var rowIndex = 1; rowIndex < values.length; rowIndex++) {
    if (String(values[rowIndex][schoolIndex] || '') !== String(schoolId)) continue;
    var selected = String(values[rowIndex][idIndex] || '') === String(selectedId);
    if (selected) found = true;
    sheet.getRange(rowIndex + 1, flagIndex + 1).setValue(selected);
    if (updatedIndex >= 0) sheet.getRange(rowIndex + 1, updatedIndex + 1).setValue(new Date().toISOString());
  }
  if (!found) throw apiError_('ACADEMIC_PERIOD_NOT_FOUND', 'The selected academic period could not be found.');
}

function writeAcademicAudit_(context, action, moduleName, entityType, entityId, summary) {
  var sheet = context.spreadsheet.getSheetByName('School_Audit_Logs');
  if (!sheet || sheet.getLastRow() < 1) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'The school audit log worksheet is unavailable.');
  }
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0]
    .map(function (value) { return String(value || '').trim(); });
  validateAcademicHeaders_(headers, 'School_Audit_Logs');
  var now = new Date().toISOString();
  var record = {
    Log_ID: academicId_('LOG'),
    School_ID: context.schoolId,
    User_ID: context.membership.userId || '',
    Action: action,
    Module: moduleName,
    Entity_Type: entityType,
    Entity_ID: entityId,
    Timestamp: now,
    Change_Summary: summary,
    Outcome: 'SUCCESS',
    Request_ID: ''
  };
  sheet.appendRow(headers.map(function (header) { return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : ''; }));
}

function academicText_(value, maxLength, message) {
  var text = String(value === undefined || value === null ? '' : value).trim();
  if (!text || text.length > maxLength) throw apiError_('INVALID_ACADEMIC_INPUT', message);
  return text;
}

function academicDate_(value, message) {
  var text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw apiError_('INVALID_ACADEMIC_DATE', message);
  var date = new Date(text + 'T00:00:00Z');
  if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw apiError_('INVALID_ACADEMIC_DATE', message);
  }
  return text;
}

function academicRangesOverlap_(startA, endA, startB, endB) {
  return String(startA) <= String(endB) && String(endA) >= String(startB);
}

function academicSerialise_(value) {
  if (value instanceof Date) return Utilities.formatDate(value, 'UTC', 'yyyy-MM-dd');
  return value;
}

function academicId_(prefix) {
  return prefix + '-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase();
}


/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/EmailDeliveryService.gs
 * SOURCE BLOB: d2982387b7f0a488870a4fcc2020fc4dd2d65e12
 * ============================================================================
 */

/**
 * NiW email delivery adapter.
 *
 * Initial provider: Google Apps Script MailApp, authorised by
 * niwtechnologies@gmail.com. Do not invoke this from an unauthenticated
 * browser request. Invitation delivery will call this adapter only after
 * server-side invitation validation and HMAC-proxy verification.
 *
 * Future providers (including Resend) should implement the same logical
 * sendEmail contract behind the Vercel server adapter. Firebase remains the
 * identity provider and is independent of the email transport.
 */
var NIW_EMAIL_CONFIG_ = Object.freeze({
  SENDER_PROPERTY: 'NIW_GMAIL_SENDER_EMAIL',
  EXPECTED_SENDER: 'niwtechnologies@gmail.com',
});

function getNiWEmailSender_() {
  var expected = NIW_EMAIL_CONFIG_.EXPECTED_SENDER;
  var configured = String(PropertiesService.getScriptProperties().getProperty(
    NIW_EMAIL_CONFIG_.SENDER_PROPERTY) || '').trim().toLowerCase();
  var effective = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();

  if (configured !== expected) {
    throw apiError_('EMAIL_SENDER_NOT_CONFIGURED',
      'NiW email delivery has not been configured by the system administrator.');
  }
  if (effective !== expected) {
    throw apiError_('EMAIL_SENDER_ACCOUNT_MISMATCH',
      'The email service must be authorised by the designated NiW email account.');
  }
  return effective;
}

/**
 * Sends a plain-text and HTML message through the authorised NiW Gmail account.
 * This is intentionally private to the Apps Script service layer.
 */
function sendNiWEmail_(message) {
  var sender = getNiWEmailSender_();
  var recipient = String(message && message.to || '').trim().toLowerCase();
  var subject = String(message && message.subject || '').trim();
  var textBody = String(message && message.textBody || '');
  var htmlBody = String(message && message.htmlBody || '');

  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient) ||
      recipient.length > 254) {
    throw apiError_('EMAIL_RECIPIENT_INVALID', 'The invitation recipient address is invalid.');
  }
  if (!subject || subject.length > 180 || !textBody || textBody.length > 12000 ||
      !htmlBody || htmlBody.length > 20000) {
    throw apiError_('EMAIL_CONTENT_INVALID', 'The email content could not be validated.');
  }
  if (MailApp.getRemainingDailyQuota() < 1) {
    throw apiError_('EMAIL_DAILY_QUOTA_EXHAUSTED',
      'NiW has reached its available email sending limit for today.');
  }

  MailApp.sendEmail({
    to: recipient,
    subject: subject,
    body: textBody,
    htmlBody: htmlBody,
    name: 'NiW Technologies',
    replyTo: sender,
  });
  return { sent: true, provider: 'GOOGLE_MAIL_APP', recipient: recipient };
}

/**
 * TEST-only sender check. Run manually in the Apps Script editor while signed
 * in as niwtechnologies@gmail.com. It sends only to that same account.
 *
 * Before running, set Script Property NIW_GMAIL_SENDER_EMAIL to
 * niwtechnologies@gmail.com and accept the MailApp permission prompt.
 */
function runNiWEmailSenderAuthorizationTest() {
  var sender = getNiWEmailSender_();
  var quota = MailApp.getRemainingDailyQuota();
  if (quota < 1) throw apiError_('EMAIL_DAILY_QUOTA_EXHAUSTED',
    'No email sending quota remains for this account today.');

  MailApp.sendEmail({
    to: sender,
    subject: 'NiW School Manager — TEST email sender verification',
    body: 'This is a TEST message confirming that NiW School Manager can send email through the authorised NiW Gmail account. No school administrator has been invited.',
    name: 'NiW Technologies',
    replyTo: sender,
  });
  return {
    status: 'PASS',
    provider: 'GOOGLE_MAIL_APP',
    sender: sender,
    recipient: sender,
    remainingDailyQuota: MailApp.getRemainingDailyQuota(),
    note: 'TEST message sent only to the NiW Gmail account. No school invitation was sent.',
  };
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/LearnerManagementService.gs
 * SOURCE BLOB: 78a996ff2688e6ae9c6cc800b145d45e2551817d
 * ============================================================================
 */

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



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/SchoolAdminInvitationService.gs
 * SOURCE BLOB: 044808398574fa89bd771cd501ef96edaecfa7c9
 * ============================================================================
 */

/**
 * School administrator invitation lifecycle.
 * Tokens are random 256-bit values generated by Vercel; only SHA-256 hashes
 * are stored in the private central registry. All writes are serialized.
 */
var NIW_ADMIN_INVITATION_HEADERS_ = [
  'Invitation_ID','Token_Hash','Application_ID','School_ID','User_ID','Email_Address',
  'Role_ID','Status','Expires_At','Created_At','Created_By','Sent_At','Activated_At',
  'Firebase_UID','Last_Error'
];

function getSchoolAdminInvitationsSheet_() {
  var ss = getCentralRegistryContext_().spreadsheet;
  var sheet = ss.getSheetByName('School_Admin_Invitations');
  if (!sheet) sheet = ss.insertSheet('School_Admin_Invitations');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1,1,1,NIW_ADMIN_INVITATION_HEADERS_.length)
      .setValues([NIW_ADMIN_INVITATION_HEADERS_]);
    sheet.setFrozenRows(1);
  } else {
    var current = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    if (current.length !== NIW_ADMIN_INVITATION_HEADERS_.length ||
        !NIW_ADMIN_INVITATION_HEADERS_.every(function(h,i){return String(current[i]||'')===h;})) {
      throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH','The school invitation registry requires administrator review.');
    }
  }
  return sheet;
}

function startSchoolAdminInvitation_(params) {
  var actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  var applicationId = cleanText_(params.applicationId,100);
  var rawToken = String(params.rawToken || '');
  var activationUrl = String(params.activationUrl || '');
  if (!applicationId || !/^[A-Za-z0-9_-]{40,100}$/.test(rawToken) ||
      activationUrl.length > 2000 || activationUrl.indexOf('https://') !== 0) {
    throw apiError_('INVALID_REQUEST','The invitation request could not be validated.');
  }
  var tokenHash = bytesToHex_(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, rawToken, Utilities.Charset.UTF_8));
  var repo = getWorkspaceProvisioningRepository_();
  var school = repo.findSchoolByApplicationId(applicationId);
  var workspace = repo.findWorkspaceByApplicationId(applicationId);
  if (!school || !workspace || String(workspace.Provisioning_Status) !== 'SUCCEEDED' ||
      !String(workspace.Workbook_ID || '')) {
    throw apiError_('WORKSPACE_NOT_READY','The school workspace must be fully provisioned before invitation.');
  }
  var ss = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  var users = ss.getSheetByName('School_Users');
  var assignments = ss.getSheetByName('User_Role_Assignments');
  if (!users || !assignments) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable.');
  var userHeaders = NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var roleHeaders = NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
  var email = String(school.Primary_Admin_Email || '').trim().toLowerCase();
  var userRecord = findWorkbookRecord_(users,userHeaders,'Email_Address',email);
  if (!userRecord || String(userRecord.School_ID) !== String(school.School_ID) ||
      String(userRecord.Account_Status) === 'ACTIVE') {
    throw apiError_('PRIMARY_ADMIN_NOT_INVITABLE','The prepared school administrator is not eligible for invitation.');
  }
  var assignment = findWorkbookRoleAssignment_(assignments,roleHeaders,String(userRecord.User_ID),String(school.School_ID));
  if (!assignment || String(assignment.School_ID)!==String(school.School_ID) ||
      String(assignment.Role_ID)!=='ROLE-SCHOOL-ADMIN' ||
      String(assignment.Assignment_Status)!=='PENDING_ACTIVATION') {
    throw apiError_('SCHOOL_ADMIN_ROLE_NOT_READY','The school administrator role assignment is not ready.');
  }

  var lock=LockService.getScriptLock(); lock.waitLock(20000);
  var sheet=getSchoolAdminInvitationsSheet_();
  try {
    var existing=findInvitationByUser_(sheet,String(school.School_ID),String(userRecord.User_ID));
    if (existing && ['PENDING','SENT','ACTIVATING'].indexOf(String(existing.Status))!==-1) {
      sheet.getRange(existing.__rowNumber,8).setValue('REVOKED');
    }
    var now=new Date().toISOString();
    var invitationId='INV-'+Utilities.getUuid().replace(/-/g,'').toUpperCase();
    var expiry=new Date(Date.now()+72*60*60*1000).toISOString();
    var row={
      Invitation_ID:invitationId,Token_Hash:tokenHash,Application_ID:applicationId,
      School_ID:String(school.School_ID),User_ID:String(userRecord.User_ID),
      Email_Address:email,Role_ID:'ROLE-SCHOOL-ADMIN',Status:'PENDING',
      Expires_At:expiry,Created_At:now,Created_By:actor.email,Sent_At:'',
      Activated_At:'',Firebase_UID:'',Last_Error:''
    };
    sheet.appendRow(NIW_ADMIN_INVITATION_HEADERS_.map(function(h){return row[h]||'';}));
    try {
      sendNiWEmail_({
        to:email,
        subject:'Activate your NiW School Manager administrator account',
        textBody:'Hello '+String(userRecord.First_Name||'')+',\n\nNiW has prepared your school administrator account. Activate it using this secure link (valid for 72 hours):\n'+activationUrl+'\n\nIf you did not expect this invitation, please ignore this email.\n\nNiW Technologies',
        htmlBody:'<p>Hello '+escapeEmailHtml_(String(userRecord.First_Name||'')) + ',</p><p>NiW has prepared your school administrator account.</p><p><a href="'+escapeEmailHtml_(activationUrl)+'">Activate your school administrator account</a></p><p>This secure link expires in 72 hours and can only be used once.</p><p>If you did not expect this invitation, you may ignore this email.</p><p>NiW Technologies</p>'
      });
      sheet.getRange(sheet.getLastRow(),8).setValue('SENT');
      sheet.getRange(sheet.getLastRow(),12).setValue(new Date().toISOString());
    } catch (mailError) {
      sheet.getRange(sheet.getLastRow(),8).setValue('FAILED');
      sheet.getRange(sheet.getLastRow(),15).setValue(String(mailError && mailError.code || 'EMAIL_DELIVERY_FAILED').substring(0,100));
      throw apiError_('INVITATION_EMAIL_FAILED','The invitation could not be delivered. The account remains inactive and can be safely retried.');
    }
    recordPlatformReviewActivity_(params,'SCHOOL_ADMIN_INVITATION_SENT',getSchoolApplicationRepository_().findById(applicationId),{schoolId:String(school.School_ID),recipient:email,invitationId:invitationId});
    return {invitationId:invitationId,schoolId:String(school.School_ID),recipient:email,status:'SENT',expiresAt:expiry};
  } finally { lock.releaseLock(); }
}

function inspectSchoolAdminInvitation_(params) {
  var hash=String(params.tokenHash||'');
  if (!/^[a-f0-9]{64}$/.test(hash)) throw apiError_('INVITATION_INVALID','This invitation link is invalid or has expired.');
  var sheet=getSchoolAdminInvitationsSheet_();
  var record=findInvitationByHash_(sheet,hash);
  if (!record || !['SENT','PENDING'].includes(String(record.Status)) ||
      new Date(String(record.Expires_At)).getTime()<=Date.now()) {
    throw apiError_('INVITATION_INVALID','This invitation link is invalid or has expired.');
  }
  return {valid:true,email:String(record.Email_Address),schoolId:String(record.School_ID),expiresAt:String(record.Expires_At)};
}

function completeSchoolAdminInvitation_(params) {
  var hash=String(params.tokenHash||''), uid=String(params.firebaseUid||'');
  if (!/^[a-f0-9]{64}$/.test(hash) || !/^[A-Za-z0-9_-]{10,128}$/.test(uid)) {
    throw apiError_('INVITATION_INVALID','This invitation link is invalid or has expired.');
  }
  var lock=LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet=getSchoolAdminInvitationsSheet_(), record=findInvitationByHash_(sheet,hash);
    if (!record || !['SENT','PENDING','ACTIVATING'].includes(String(record.Status)) ||
        new Date(String(record.Expires_At)).getTime()<=Date.now()) {
      throw apiError_('INVITATION_INVALID','This invitation link is invalid, expired or already used.');
    }
    var workspace=getWorkspaceProvisioningRepository_().findWorkspaceByApplicationId(String(record.Application_ID));
    if (!workspace || String(workspace.School_ID)!==String(record.School_ID) ||
        String(workspace.Provisioning_Status)!=='SUCCEEDED') {
      throw apiError_('SCHOOL_MEMBERSHIP_INVALID','The school membership could not be verified.');
    }
    var ss=SpreadsheetApp.openById(String(workspace.Workbook_ID));
    var users=ss.getSheetByName('School_Users'), assignments=ss.getSheetByName('User_Role_Assignments');
    var uh=NIW_SCHOOL_WORKBOOK_TABS_.School_Users, rh=NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
    var user=findWorkbookRecord_(users,uh,'User_ID',String(record.User_ID));
    var role=findWorkbookRoleAssignment_(assignments,rh,String(record.User_ID),String(record.School_ID));
    if (!user || String(user.School_ID)!==String(record.School_ID) ||
        String(user.Account_Status)!=='INVITED' || String(user.Invitation_Status)!=='PREPARED' ||
        String(user.Email_Address).toLowerCase()!==String(record.Email_Address).toLowerCase() ||
        !role || String(role.School_ID)!==String(record.School_ID) ||
        String(role.Role_ID)!=='ROLE-SCHOOL-ADMIN' || String(role.Assignment_Status)!=='PENDING_ACTIVATION') {
      throw apiError_('SCHOOL_MEMBERSHIP_INVALID','The school membership could not be verified.');
    }
    var userRow=user.__rowNumber, roleRow=role.__rowNumber, now=new Date().toISOString();
    var userSnapshot=users.getRange(userRow,1,1,uh.length).getValues()[0];
    var roleStatusCol=rh.indexOf('Assignment_Status')+1, assignedByCol=rh.indexOf('Assigned_By')+1;
    var previousRoleStatus=assignments.getRange(roleRow,roleStatusCol).getValue();
    var previousAssignedBy=assignments.getRange(roleRow,assignedByCol).getValue();
    var registry=getWorkspaceProvisioningRepository_();
    try {
      assignments.getRange(roleRow,roleStatusCol).setValue('ACTIVE');
      assignments.getRange(roleRow,assignedByCol).setValue('NIW_INVITATION');
      users.getRange(userRow,uh.indexOf('Firebase_UID')+1).setValue(uid);
      users.getRange(userRow,uh.indexOf('Account_Status')+1).setValue('ACTIVE');
      users.getRange(userRow,uh.indexOf('Invitation_Status')+1).setValue('ACCEPTED');
      users.getRange(userRow,uh.indexOf('Updated_At')+1).setValue(now);
      if(!registry.updateSchool(String(record.School_ID),{Account_Status:'ACTIVE',Updated_At:now}))
        throw apiError_('SCHOOL_ACTIVATION_WRITE_FAILED','The school account could not be activated.');
      sheet.getRange(record.__rowNumber,8).setValue('ACTIVATED');
      sheet.getRange(record.__rowNumber,13).setValue(now);
      sheet.getRange(record.__rowNumber,14).setValue(uid);
    } catch(activationError) {
      users.getRange(userRow,1,1,uh.length).setValues([userSnapshot]);
      assignments.getRange(roleRow,roleStatusCol).setValue(previousRoleStatus);
      assignments.getRange(roleRow,assignedByCol).setValue(previousAssignedBy);
      registry.updateSchool(String(record.School_ID),{Account_Status:'AWAITING_ADMIN_ACTIVATION',Updated_At:new Date().toISOString()});
      sheet.getRange(record.__rowNumber,8).setValue('SENT');
      sheet.getRange(record.__rowNumber,13).setValue('');
      sheet.getRange(record.__rowNumber,14).setValue('');
      throw activationError;
    }
    return {activated:true,schoolId:String(record.School_ID),userId:String(record.User_ID)};
  } finally { lock.releaseLock(); }
}

function findWorkbookRecord_(sheet,headers,key,value) {
  if (!sheet || sheet.getLastRow()<2) return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for(var i=0;i<rows.length;i++) {
    var actual=String(rows[i][headers.indexOf(key)]||'').trim();
    var expected=String(value||'').trim();
    var matches=key==='Email_Address'?actual.toLowerCase()===expected.toLowerCase():actual===expected;
    if(matches) {
      var out={}; headers.forEach(function(h,j){out[h]=rows[i][j];}); out.__rowNumber=i+2; return out;
    }
  }
  return null;
}
function findInvitationByHash_(sheet,hash) {
  if(sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_ADMIN_INVITATION_HEADERS_.length).getValues();
  for(var i=0;i<rows.length;i++)if(String(rows[i][1])===hash) {
    var out={}; NIW_ADMIN_INVITATION_HEADERS_.forEach(function(h,j){out[h]=rows[i][j];});out.__rowNumber=i+2;return out;
  }
  return null;
}
function findInvitationByUser_(sheet,schoolId,userId) {
  if(sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_ADMIN_INVITATION_HEADERS_.length).getValues();
  for(var i=rows.length-1;i>=0;i--)if(String(rows[i][3])===schoolId&&String(rows[i][4])===userId) {
    var out={};NIW_ADMIN_INVITATION_HEADERS_.forEach(function(h,j){out[h]=rows[i][j];});out.__rowNumber=i+2;return out;
  }
  return null;
}
function escapeEmailHtml_(value) {
  return String(value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});
}

function findWorkbookRoleAssignment_(sheet,headers,userId,schoolId) {
  if (!sheet || sheet.getLastRow()<2) return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for(var i=0;i<rows.length;i++) {
    if(String(rows[i][headers.indexOf('User_ID')])===userId &&
       String(rows[i][headers.indexOf('School_ID')])===schoolId &&
       String(rows[i][headers.indexOf('Role_ID')])==='ROLE-SCHOOL-ADMIN') {
      var out={};headers.forEach(function(h,j){out[h]=rows[i][j];});out.__rowNumber=i+2;return out;
    }
  }
  return null;
}

function getSchoolAdminMembership_(params) {
  var uid=String(params.firebaseUid||''), schoolId=String(params.schoolId||'');
  if(!/^[A-Za-z0-9_-]{10,128}$/.test(uid)||!/^SCH-[0-9]{6}$/.test(schoolId))
    throw apiError_('MEMBERSHIP_NOT_FOUND','School administrator membership could not be verified.');
  var central=getCentralRegistryContext_().spreadsheet;
  var directory=central.getSheetByName('School_Directory');
  var workspaces=central.getSheetByName('Workspace_Registry');
  var school=directory?findCentralRecord_(directory,'School_ID',schoolId):null;
  var workspace=workspaces?findCentralRecord_(workspaces,'School_ID',schoolId):null;
  if(!school||String(school.Account_Status)!=='ACTIVE'||!workspace||String(workspace.Provisioning_Status)!=='SUCCEEDED'||
     !String(workspace.Workbook_ID||'')||String(workspace.Workbook_ID)!==String(school.Workbook_ID||''))
    throw apiError_('MEMBERSHIP_NOT_FOUND','School administrator membership could not be verified.');
  var ss=SpreadsheetApp.openById(String(workspace.Workbook_ID));
  var users=ss.getSheetByName('School_Users');
  var uh=NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var user=findWorkbookRecord_(users,uh,'Firebase_UID',uid);
  if(!user||String(user.School_ID)!==schoolId||String(user.Account_Status)!=='ACTIVE'||
     String(user.Invitation_Status)!=='ACCEPTED')
    throw apiError_('MEMBERSHIP_INACTIVE','School administrator membership is inactive.');
  var assignments=ss.getSheetByName('User_Role_Assignments');
  var role=findWorkbookRoleAssignment_(assignments,NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments,
    String(user.User_ID),schoolId);
  if(!role||String(role.Assignment_Status)!=='ACTIVE')
    throw apiError_('MEMBERSHIP_INACTIVE','School administrator role is inactive.');
  return {uid:uid,userId:String(user.User_ID),schoolId:schoolId,
    schoolCode:String(school.School_Code||''),schoolName:String(school.School_Full_Name||''),
    email:String(user.Email_Address||''),roleId:'ROLE-SCHOOL-ADMIN'};
}

function revokeSchoolAdminInvitation_(params) {
  var actor=assertCentralActor_(params,['NIW_SUPER_ADMIN']);
  var applicationId=cleanText_(params.applicationId,100);
  if(!applicationId)throw apiError_('INVALID_REQUEST','A valid school application reference is required.');
  var sheet=getSchoolAdminInvitationsSheet_();
  var lock=LockService.getScriptLock();lock.waitLock(20000);
  try {
    var record=findLatestInvitationByApplication_(sheet,applicationId);
    if(!record||['SENT','PENDING'].indexOf(String(record.Status))===-1)
      throw apiError_('INVITATION_NOT_ACTIVE','There is no active invitation to revoke.');
    sheet.getRange(record.__rowNumber,8).setValue('REVOKED');
    var application=getSchoolApplicationRepository_().findById(applicationId);
    recordPlatformReviewActivity_(params,'SCHOOL_ADMIN_INVITATION_REVOKED',application,{
      schoolId:String(record.School_ID),recipient:String(record.Email_Address),invitationId:String(record.Invitation_ID)
    });
    return {invitationId:String(record.Invitation_ID),schoolId:String(record.School_ID),status:'REVOKED'};
  } finally {lock.releaseLock();}
}
function findLatestInvitationByApplication_(sheet,applicationId) {
  if(sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_ADMIN_INVITATION_HEADERS_.length).getValues();
  for(var i=rows.length-1;i>=0;i--)if(String(rows[i][2])===applicationId) {
    var out={};NIW_ADMIN_INVITATION_HEADERS_.forEach(function(h,j){out[h]=rows[i][j];});out.__rowNumber=i+2;return out;
  }
  return null;
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/SchoolApplicationReviewService.gs
 * SOURCE BLOB: aa0953a5127a7e3d7e6d6ff85bb50e12df820b8b
 * ============================================================================
 */

/**
 * Central school application review service.
 * Actor identity/role is inserted by the authenticated Vercel proxy and bound
 * into the HMAC signature. Never trust actor fields received directly by Vercel.
 */
function assertCentralActor_(params, roles) {
  const actor = params && params.actor ? params.actor : {};
  const validRole = roles.indexOf(String(actor.role || '')) !== -1;
  const validIdentity = typeof actor.uid === 'string' && actor.uid.length > 3 &&
    typeof actor.email === 'string' && actor.email.indexOf('@') > 0;
  if (!validRole || !validIdentity) {
    throw apiError_('FORBIDDEN', 'You do not have permission to access this central operation.');
  }
  return actor;
}

function assertApplicationScope_(params, applicationId) {
  const actor = params.actor;
  if (actor.role === 'NIW_SUPER_ADMIN') return;
  if (actor.role !== 'NIW_OPERATIONS_ADMIN') {
    throw apiError_('FORBIDDEN', 'You do not have permission to access this application.');
  }
  const assigned = Array.isArray(params.allowedApplicationIds) ? params.allowedApplicationIds : [];
  if (assigned.indexOf(applicationId) === -1) {
    throw apiError_('NOT_FOUND', 'Application not found.');
  }
}

function listSchoolApplications_(params) {
  assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const filters = params.filters || {};
  const status = String(filters.status || 'ALL').toUpperCase();
  const allowedStatuses = ['ALL', 'SUBMITTED', 'UNDER_REVIEW', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED'];
  if (allowedStatuses.indexOf(status) === -1) {
    throw apiError_('INVALID_REQUEST', 'Select a valid application status.');
  }

  const page = Math.max(1, Math.min(1000, Number(filters.page || 1)));
  const pageSize = Math.max(5, Math.min(50, Number(filters.pageSize || 20)));
  const search = cleanText_(filters.search, 100);
  const allowedIds = params.actor.role === 'NIW_OPERATIONS_ADMIN'
    ? (Array.isArray(params.allowedApplicationIds) ? params.allowedApplicationIds : [])
    : null;

  return getSchoolApplicationRepository_().list({
    status: status,
    search: search,
    page: page,
    pageSize: pageSize,
  }, allowedIds);
}

function getSchoolApplication_(params) {
  assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  assertApplicationScope_(params, applicationId);

  const application = getSchoolApplicationRepository_().findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  return application;
}

function startSchoolApplicationReview_(params) {
  const actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  assertApplicationScope_(params, applicationId);

  const repository = getSchoolApplicationRepository_();
  const application = repository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  if (['APPROVED', 'REJECTED'].indexOf(application.status) !== -1) {
    throw apiError_('INVALID_STATE', 'A completed application cannot be reopened from this screen.');
  }

  const now = new Date().toISOString();
  const ok = repository.updateById(applicationId, {
    Status: 'UNDER_REVIEW',
    Updated_At: now,
    Reviewed_By: actor.email,
    Reviewed_At: now,
    Last_Review_Action: 'STARTED_REVIEW',
  });
  if (!ok) throw apiError_('NOT_FOUND', 'Application not found.');
  recordPlatformReviewActivity_(params, 'APPLICATION_REVIEW_STARTED', application);
  return { applicationId: applicationId, status: 'UNDER_REVIEW', updatedAt: now };
}

function requestApplicationClarification_(params) {
  const actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  const message = cleanText_(params.message, 1500);
  if (!applicationId || message.length < 5) {
    throw apiError_('INVALID_REQUEST', 'Enter a clear clarification question.');
  }
  assertApplicationScope_(params, applicationId);

  const repository = getSchoolApplicationRepository_();
  const application = repository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  if (['APPROVED', 'REJECTED'].indexOf(application.status) !== -1) {
    throw apiError_('INVALID_STATE', 'Clarification cannot be requested for a completed application.');
  }

  const history = Array.isArray(application.clarificationHistory) ? application.clarificationHistory : [];
  const now = new Date().toISOString();
  history.push({
    type: 'NIW_CLARIFICATION_REQUEST',
    message: message,
    actorId: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    createdAt: now,
  });

  const ok = repository.updateById(applicationId, {
    Status: 'CLARIFICATION_REQUESTED',
    Updated_At: now,
    Reviewed_By: actor.email,
    Reviewed_At: now,
    Clarification_History_JSON: JSON.stringify(history),
    Last_Review_Action: 'CLARIFICATION_REQUESTED',
  });
  if (!ok) throw apiError_('NOT_FOUND', 'Application not found.');
  recordPlatformReviewActivity_(params, 'APPLICATION_CLARIFICATION_REQUESTED', application, { message: message });
  return { applicationId: applicationId, status: 'CLARIFICATION_REQUESTED', updatedAt: now };
}

function decideSchoolApplication_(params, targetStatus) {
  const actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  const applicationId = cleanText_(params.applicationId, 100);
  const reason = cleanText_(params.reason, 1500);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  if (targetStatus === 'REJECTED' && reason.length < 5) {
    throw apiError_('INVALID_REQUEST', 'A clear reason is required when rejecting an application.');
  }

  const repository = getSchoolApplicationRepository_();
  const application = repository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'Application not found.');
  if (['APPROVED', 'REJECTED'].indexOf(application.status) !== -1) {
    throw apiError_('INVALID_STATE', 'This application already has a final decision.');
  }

  const now = new Date().toISOString();
  const updates = {
    Status: targetStatus,
    Updated_At: now,
    Reviewed_By: actor.email,
    Reviewed_At: now,
    Decision_Reason: reason,
    Last_Review_Action: targetStatus,
  };
  if (targetStatus === 'APPROVED') {
    // Provisioning is implemented in the next phase. This marker makes the
    // approved record visible to the future idempotent provisioning queue.
    updates.Provisioning_Status = 'PENDING';
  }

  const ok = repository.updateById(applicationId, updates);
  if (!ok) throw apiError_('NOT_FOUND', 'Application not found.');
  recordPlatformReviewActivity_(params, targetStatus === 'APPROVED' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED', application, {
    reason: reason,
  });
  return {
    applicationId: applicationId,
    status: targetStatus,
    provisioningStatus: targetStatus === 'APPROVED' ? 'PENDING' : '',
    updatedAt: now,
  };
}

function recordPlatformReviewActivity_(params, action, application, details) {
  try {
    const spreadsheetId = PropertiesService.getScriptProperties().getProperty('NIW_CENTRAL_SPREADSHEET_ID');
    if (!spreadsheetId) return;
    const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
    let sheet = spreadsheet.getSheetByName('Platform_Activity_Logs');
    if (!sheet) {
      sheet = spreadsheet.insertSheet('Platform_Activity_Logs');
      sheet.getRange(1, 1, 1, 8).setValues([[
        'Activity_ID', 'Actor_ID', 'Actor_Email', 'Actor_Role',
        'Action', 'Target_Application_ID', 'Timestamp', 'Details_JSON',
      ]]);
      sheet.setFrozenRows(1);
    }
    const actor = params.actor || {};
    const row = [
      Utilities.getUuid(),
      cleanText_(actor.uid, 100),
      cleanText_(actor.email, 180),
      cleanText_(actor.role, 40),
      cleanText_(action, 80),
      cleanText_(application.applicationId, 100),
      new Date().toISOString(),
      JSON.stringify(details || {}),
    ];
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, row.length).setValues([row.map(safeSheetValue_)]);
  } catch (error) {
    // A review decision must not be rolled back solely because audit append
    // failed; operational monitoring must flag this condition in production.
    console.error('Platform activity append failed: ' + error);
  }
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/SchoolApplicationService.gs
 * SOURCE BLOB: 45ac44830aa84b515cabc1225d6b959e0789295b
 * ============================================================================
 */

/** School application domain service — storage independent. */
const NIW_ALLOWED_LEVELS_ = ['CRECHE', 'NURSERY', 'KINDERGARTEN', 'PRIMARY', 'JUNIOR_HIGH'];
const NIW_ALLOWED_OWNERSHIP_ = ['PRIVATE', 'PUBLIC_GOVERNMENT', 'MISSION_FAITH_BASED', 'COMMUNITY'];
const NIW_ALLOWED_RELATIONSHIPS_ = [
  'PROPRIETOR_OWNER',
  'HEADTEACHER_HEAD_OF_SCHOOL',
  'SCHOOL_ADMINISTRATOR',
  'AUTHORIZED_REPRESENTATIVE',
];

function submitSchoolApplication_(requestParams) {
  const application = requestParams && requestParams.application;
  validateSchoolApplication_(application);

  if (application.websiteUrl) {
    // Return a generic success-shaped response to discourage bot probing, but
    // do not store honeypot submissions or issue a reference.
    throw apiError_('SUBMISSION_NOT_ACCEPTED', 'The application could not be submitted.');
  }

  enforcePublicRegistrationRateLimit_(requestParams.clientIpHash);

  const now = new Date().toISOString();
  const rawStatusCode = createOpaqueToken_();
  const applicationId = Utilities.getUuid();
  const applicationReference = 'NIW-APP-' + Utilities.getUuid().replace(/-/g, '').substring(0, 10).toUpperCase();
  const school = application.school;
  const location = school.location;

  const record = {
    Application_ID: applicationId,
    Application_Reference: applicationReference,
    Status: 'SUBMITTED',
    Submitted_At: now,
    Updated_At: now,
    School_Full_Name: cleanText_(school.schoolFullName, 180),
    School_Short_Name: cleanText_(school.schoolShortName, 80),
    School_Category: 'BASIC',
    Education_Levels_JSON: JSON.stringify(school.educationLevels),
    Ownership_Type: school.ownershipType,
    Year_Established: school.yearEstablished || '',
    School_Email: cleanText_(school.schoolEmail, 180).toLowerCase(),
    School_Phone: cleanText_(school.schoolPhone, 40),
    School_Website: cleanText_(school.website, 240),
    Region: cleanText_(school.region, 80),
    District: cleanText_(school.district, 120),
    Community: cleanText_(school.community, 120),
    Physical_Address: cleanText_(school.physicalAddress, 500),
    GhanaPostGPS_Address: normalizeGpsAddress_(location.ghanaPostGpsAddress),
    Latitude: Number(location.latitude),
    Longitude: Number(location.longitude),
    Location_Capture_Method: location.locationCaptureMethod,
    Location_Resolution_Status: location.locationResolutionStatus,
    School_Leadership_JSON: JSON.stringify(application.schoolLeadership),
    Applicant_Profile_JSON: JSON.stringify(application.applicant),
    Academic_Profile_JSON: JSON.stringify(application.academicProfile || {}),
    Applicant_Email: cleanText_(application.applicant.email, 180).toLowerCase(),
    Applicant_Status_Token_Hash: sha256Hex_(rawStatusCode),
    Client_IP_Hash: cleanText_(requestParams.clientIpHash, 100),
    Request_User_Agent: cleanText_(requestParams.requestUserAgent, 250),
  };

  const repository = getSchoolApplicationRepository_();
  repository.insert(record);

  return {
    ok: true,
    applicationReference: applicationReference,
    statusAccessCode: rawStatusCode,
    status: 'SUBMITTED',
    submittedAt: now,
  };
}

function validateSchoolApplication_(application) {
  if (!application || typeof application !== 'object') {
    throw apiError_('INVALID_APPLICATION', 'Please complete the school application form.');
  }

  const school = application.school || {};
  const location = school.location || {};
  const applicant = application.applicant || {};
  const leadership = application.schoolLeadership || {};
  const levels = school.educationLevels;

  const required = [
    school.schoolFullName, school.ownershipType, school.schoolEmail, school.schoolPhone,
    school.region, school.district, school.community, school.physicalAddress,
    location.ghanaPostGpsAddress, applicant.fullName, applicant.position, applicant.email,
    applicant.phone, applicant.relationshipToSchool, leadership.headOfSchoolFullName,
    leadership.headOfSchoolPosition,
  ];
  if (required.some(function (value) { return typeof value !== 'string' || !value.trim(); })) {
    throw apiError_('INVALID_APPLICATION', 'Some required application details are missing.');
  }

  if (String(school.schoolFullName).trim().length < 3 || String(applicant.fullName).trim().length < 3) {
    throw apiError_('INVALID_APPLICATION', 'Enter the full school and applicant names.');
  }
  if (school.schoolCategory !== 'BASIC') {
    throw apiError_('INVALID_APPLICATION', 'The initial registration service accepts basic schools only.');
  }
  if (school.yearEstablished !== undefined && school.yearEstablished !== '' &&
      (!Number.isInteger(Number(school.yearEstablished)) || Number(school.yearEstablished) < 1800 || Number(school.yearEstablished) > new Date().getFullYear())) {
    throw apiError_('INVALID_APPLICATION', 'Enter a valid school establishment year.');
  }
  if (school.ownershipType !== NIW_ALLOWED_OWNERSHIP_.find(function (value) { return value === school.ownershipType; })) {
    throw apiError_('INVALID_APPLICATION', 'Select a valid school ownership type.');
  }
  if (!Array.isArray(levels) || !levels.length || levels.some(function (level) { return NIW_ALLOWED_LEVELS_.indexOf(level) === -1; })) {
    throw apiError_('INVALID_APPLICATION', 'Select one or more supported basic-school education levels.');
  }
  if (!isValidEmail_(school.schoolEmail) || !isValidEmail_(applicant.email) ||
      !isValidPhone_(school.schoolPhone) || !isValidPhone_(applicant.phone)) {
    throw apiError_('INVALID_APPLICATION', 'Enter valid school and applicant contact details.');
  }
  if (NIW_ALLOWED_RELATIONSHIPS_.indexOf(applicant.relationshipToSchool) === -1) {
    throw apiError_('INVALID_APPLICATION', 'Select your relationship to the school.');
  }
  if (applicant.authorityDeclarationAccepted !== true || applicant.accuracyDeclarationAccepted !== true) {
    throw apiError_('INVALID_APPLICATION', 'Accept both applicant declarations before submitting.');
  }

  const gpsAddress = normalizeGpsAddress_(location.ghanaPostGpsAddress);
  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  if (!gpsAddress || !Number.isFinite(latitude) || latitude < 4 || latitude > 12.5 ||
      !Number.isFinite(longitude) || longitude < -4 || longitude > 2.5) {
    throw apiError_('INVALID_LOCATION', 'Enter a valid GhanaPostGPS address and confirm the school location on the map.');
  }
  if (['GHANAPOSTGPS_RESOLVED', 'MANUAL_MAP_PIN'].indexOf(location.locationCaptureMethod) === -1 ||
      ['RESOLVED', 'MANUAL_CONFIRMED'].indexOf(location.locationResolutionStatus) === -1) {
    throw apiError_('INVALID_LOCATION', 'Confirm the school location using GhanaPostGPS or a manual map pin.');
  }
  if (String(leadership.headOfSchoolFullName).trim().length < 3 || String(leadership.headOfSchoolPosition).trim().length < 2) {
    throw apiError_('INVALID_APPLICATION', 'Enter the head of school’s name and position.');
  }

  if (application.formStartedAt && (Date.now() - Number(application.formStartedAt) < 2500 || Date.now() - Number(application.formStartedAt) > 24 * 60 * 60 * 1000)) {
    throw apiError_('INVALID_APPLICATION', 'Please review the form and try submitting again.');
  }
}

function enforcePublicRegistrationRateLimit_(clientIpHash) {
  if (!clientIpHash || String(clientIpHash).length < 32) {
    throw apiError_('INVALID_PROXY_CONTEXT', 'The application could not be verified. Please try again.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const cache = CacheService.getScriptCache();
    const key = 'NIW_REG_RATE_' + String(clientIpHash).substring(0, 80);
    const current = Number(cache.get(key) || 0);
    if (current >= 5) {
      throw apiError_('RATE_LIMITED', 'Too many applications have been submitted from this connection. Please try again later.');
    }
    cache.put(key, String(current + 1), 3600);
  } finally {
    lock.releaseLock();
  }
}

function createOpaqueToken_() {
  return (Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '')).toUpperCase();
}

function sha256Hex_(value) {
  return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8));
}

function normalizeGpsAddress_(value) {
  const compact = String(value || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-Z]{2}\d{7}$/.test(compact)) return '';
  return compact.substring(0, 2) + '-' + compact.substring(2, 5) + '-' + compact.substring(5);
}

function isValidEmail_(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function isValidPhone_(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

function cleanText_(value, maxLength) {
  let result = String(value === undefined || value === null ? '' : value).trim();
  if (result.length > maxLength) result = result.substring(0, maxLength);
  // Prevent untrusted free text from becoming a spreadsheet formula.
  if (result.charAt(0) === '=') result = "'" + result;
  return result;
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/SchoolDashboardService.gs
 * SOURCE BLOB: 77a231e1d2d632c0be4dd48460b8745fda2bb767
 * ============================================================================
 */

/**
 * Read-only school dashboard summary.
 *
 * The Firebase UID and School ID are revalidated against the central registry
 * before the school workbook is opened. The browser never supplies a workbook
 * ID or Drive resource ID.
 */
function getSchoolDashboardSummary_(params) {
  var membership = getSchoolAdminMembership_(params);
  var central = getCentralRegistryContext_().spreadsheet;
  var workspaceSheet = central.getSheetByName('Workspace_Registry');
  var workspace = findCentralRecord_(workspaceSheet, 'School_ID', membership.schoolId);

  if (!workspace ||
      String(workspace.Provisioning_Status) !== 'SUCCEEDED' ||
      !String(workspace.Workbook_ID || '')) {
    throw apiError_(
      'SCHOOL_WORKSPACE_UNAVAILABLE',
      'The school workspace is not currently available.'
    );
  }

  var spreadsheet = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  var academicYears = readSchoolDashboardRecords_(spreadsheet, 'Academic_Years', membership.schoolId);
  var academicTerms = readSchoolDashboardRecords_(spreadsheet, 'Academic_Terms', membership.schoolId);
  var learners = readSchoolDashboardRecords_(spreadsheet, 'Learners', membership.schoolId);
  var teachers = readSchoolDashboardRecords_(spreadsheet, 'Teachers', membership.schoolId);
  var classes = readSchoolDashboardRecords_(spreadsheet, 'Classes', membership.schoolId);
  var feeLedger = readSchoolDashboardRecords_(spreadsheet, 'Learner_Fee_Ledger', membership.schoolId);
  var auditLogs = readSchoolDashboardRecords_(spreadsheet, 'School_Audit_Logs', membership.schoolId);

  var currentYear = academicYears.find(function (row) {
    return isSchoolDashboardTrue_(row.Is_Current) &&
      String(row.Academic_Year_Status || '').toUpperCase() !== 'INACTIVE';
  }) || null;

  var currentTerm = academicTerms.find(function (row) {
    return isSchoolDashboardTrue_(row.Is_Current) &&
      (!currentYear || String(row.Academic_Year_ID) === String(currentYear.Academic_Year_ID)) &&
      String(row.Term_Status || '').toUpperCase() !== 'INACTIVE';
  }) || null;

  var selectedLedger = feeLedger.filter(function (row) {
    if (String(row.Posting_Status || '').toUpperCase() !== 'POSTED') return false;
    if (currentYear && String(row.Academic_Year_ID) !== String(currentYear.Academic_Year_ID)) return false;
    if (currentTerm && String(row.Term_ID) !== String(currentTerm.Term_ID)) return false;
    return true;
  });

  var totalFeesAssessedPesewas = selectedLedger.reduce(function (total, row) {
    return total + schoolDashboardAmount_(row.Debit_Amount_Pesewas);
  }, 0);

  // Only payment/receipt postings count as money collected. Other credits,
  // such as adjustments or reversals, must not inflate the collection figure.
  var totalCollectedPesewas = selectedLedger.reduce(function (total, row) {
    return isSchoolDashboardPaymentPosting_(row) ?
      total + schoolDashboardAmount_(row.Credit_Amount_Pesewas) :
      total;
  }, 0);

  // Calculate arrears per learner so one learner's credit cannot offset
  // another learner's unpaid balance.
  var learnerBalances = {};

  selectedLedger.forEach(function (row) {
    var learnerId = String(row.Learner_ID || '').trim();
    if (!learnerId) return;

    if (!Object.prototype.hasOwnProperty.call(learnerBalances, learnerId)) {
      learnerBalances[learnerId] = 0;
    }

    learnerBalances[learnerId] +=
      schoolDashboardAmount_(row.Debit_Amount_Pesewas) -
      schoolDashboardAmount_(row.Credit_Amount_Pesewas);
  });

  var outstandingFeesPesewas = Object.keys(learnerBalances).reduce(
    function (total, learnerId) {
      return total + Math.max(0, learnerBalances[learnerId]);
    },
    0
  );

  var recentActivity = auditLogs
    .filter(function (row) { return String(row.Timestamp || '').trim() !== ''; })
    .sort(function (left, right) {
      return new Date(String(right.Timestamp)).getTime() -
        new Date(String(left.Timestamp)).getTime();
    })
    .slice(0, 5)
    .map(function (row) {
      return {
        action: String(row.Action || 'School activity'),
        module: String(row.Module || 'GENERAL'),
        summary: String(row.Change_Summary || ''),
        timestamp: String(row.Timestamp || ''),
        outcome: String(row.Outcome || '')
      };
    });

  var activeLearners = learners.filter(function (row) {
    return String(row.Learner_Status || '').toUpperCase() === 'ACTIVE';
  }).length;

  var activeTeachers = teachers.filter(function (row) {
    return String(row.Teacher_Status || '').toUpperCase() === 'ACTIVE';
  }).length;

  var activeClasses = classes.filter(function (row) {
    return String(row.Class_Status || '').toUpperCase() === 'ACTIVE';
  }).length;

  var feesConfigured = readSchoolDashboardRecords_(spreadsheet, 'Fee_Schedules', membership.schoolId)
    .some(function (row) {
      return String(row.Schedule_Status || '').toUpperCase() === 'ACTIVE';
    });

  return {
    school: {
      schoolId: membership.schoolId,
      schoolCode: membership.schoolCode,
      schoolName: membership.schoolName,
      administratorEmail: membership.email
    },
    period: {
      academicYear: currentYear ? String(currentYear.Academic_Year_Name || '') : '',
      term: currentTerm ? String(currentTerm.Term_Name || '') : '',
      label: currentTerm
        ? (currentYear ? String(currentYear.Academic_Year_Name || '') + ' · ' : '') +
          String(currentTerm.Term_Name || '')
        : currentYear
          ? String(currentYear.Academic_Year_Name || '')
           : 'No academic year or term configured'
    },
    metrics: {
      activeLearners: activeLearners,
      activeTeachers: activeTeachers,
      activeClasses: activeClasses,
      feesAssessedGhs: totalFeesAssessedPesewas / 100,
      feesCollectedGhs: totalCollectedPesewas / 100,
      outstandingFeesGhs: outstandingFeesPesewas / 100
    },
    setup: [
      { key: 'academic-year', label: 'Set up the academic year and terms', complete: Boolean(currentYear) },
      { key: 'classes', label: 'Create the school classes', complete: activeClasses > 0 },
      { key: 'teachers', label: 'Register teachers and staff', complete: activeTeachers > 0 },
      { key: 'learners', label: 'Register learners', complete: activeLearners > 0 },
      { key: 'fees', label: 'Configure fee schedules', complete: feesConfigured }
    ],
    recentActivity: recentActivity
  };
}

/**
 * Reads a workbook tab into header-keyed records and ignores rows belonging
 * to another school. A missing optional tab returns an empty collection.
 */
function readSchoolDashboardRecords_(spreadsheet, sheetName, schoolId) {
  var sheet = spreadsheet.getSheetByName(sheetName);

  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) {
    throw apiError_(
      'SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE',
      'A required school dashboard worksheet is unavailable.'
    );
  }

  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (value) { return String(value || '').trim(); });
  var schoolIdIndex = headers.indexOf('School_ID');

  if (schoolIdIndex < 0) {
    throw apiError_(
      'SCHOOL_WORKBOOK_SCHEMA_MISMATCH',
      'A required school dashboard worksheet has an invalid structure.'
    );
  }

  return values.slice(1).filter(function (row) {
    return String(row[schoolIdIndex] || '') === String(schoolId || '');
  }).map(function (row) {
    var record = {};
    headers.forEach(function (header, index) {
      if (header) record[header] = row[index];
    });
    return record;
  });
}

function isSchoolDashboardPaymentPosting_(row) {
  var transactionType = String(row.Transaction_Type || '').trim().toUpperCase();

  return transactionType === 'PAYMENT' ||
    transactionType === 'FEE_PAYMENT' ||
    transactionType === 'PAYMENT_RECEIVED' ||
    transactionType === 'RECEIPT' ||
    transactionType === 'FEE_RECEIPT';
}

function isSchoolDashboardTrue_(value) {
  return value === true || String(value || '').trim().toUpperCase() === 'TRUE';
}

function schoolDashboardAmount_(value) {
  var amount = Number(value || 0);
  return Number.isFinite(amount) ? amount : 0;
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/SchoolManagementService.gs
 * SOURCE BLOB: 3c9484cf69153a62b1bb020e92c51ceee63cdec4
 * ============================================================================
 */

/**
 * School Management profile services.
 *
 * School identity is provisioned from the approved registration record. School
 * administrators may maintain operational profile fields, but immutable school
 * identifiers and the registered legal name remain under NiW-controlled review.
 * Crest files are stored privately in the school's provisioned Crest folder.
 */

function getSchoolManagementWorkspace_(params) {
  var context = getSchoolAcademicContext_(params);
  var profile = schoolManagementReadProfile_(context);
  profile = schoolManagementBackfillRegistrationFields_(context, profile);
  return { profile: schoolManagementPublicProfile_(profile.record) };
}

function updateSchoolProfile_(params) {
  var context = getSchoolAcademicContext_(params);
  var input = params && params.profile && typeof params.profile === 'object' ? params.profile : {};
  var fieldMap = {
    schoolMotto: 'School_Motto',
    district: 'District',
    streetAddress: 'Street_Address',
    schoolPhone: 'School_Phone',
    alternatePhone: 'Alternate_Phone',
    officialEmail: 'Official_Email',
    headteacherName: 'Headteacher_Name',
    headteacherPosition: 'Headteacher_Position',
    headteacherPhone: 'Headteacher_Phone'
  };
  var keys = Object.keys(input);
  if (!keys.length) throw apiError_('EMPTY_SCHOOL_PROFILE_UPDATE', 'Enter at least one school profile change.');
  var unsupported = keys.filter(function (key) { return !Object.prototype.hasOwnProperty.call(fieldMap, key); });
  if (unsupported.length) throw apiError_('SCHOOL_PROFILE_FIELD_NOT_EDITABLE', 'One or more submitted fields cannot be edited from the school workspace.');

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var profile = schoolManagementReadProfile_(context);
    var updated = profile.values.slice();
    var record = Object.assign({}, profile.record);
    var changed = [];
    keys.forEach(function (key) {
      var header = fieldMap[key];
      var value;
      if (key === 'schoolMotto') value = schoolManagementText_(input[key], 200, false, 'School motto');
      else if (key === 'district') value = schoolManagementText_(input[key], 120, true, 'Operational district');
      else if (key === 'streetAddress') value = schoolManagementText_(input[key], 500, true, 'School address');
      else if (key === 'schoolPhone') value = schoolManagementPhone_(input[key], true, 'School contact number');
      else if (key === 'alternatePhone' || key === 'headteacherPhone') value = schoolManagementPhone_(input[key], false, key === 'alternatePhone' ? 'Alternate contact number' : 'Head of School contact number');
      else if (key === 'officialEmail') value = schoolManagementEmail_(input[key]);
      else if (key === 'headteacherName') value = schoolManagementText_(input[key], 180, true, 'Head of School name');
      else if (key === 'headteacherPosition') value = schoolManagementText_(input[key], 120, true, 'Head of School position');
      record[header] = value;
      var column = profile.headers.indexOf(header);
      if (column < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet is missing a required field.');
      updated[column] = value;
      changed.push(header);
    });

    // Required profile values must remain valid after every partial update.
    schoolManagementText_(record.District, 120, true, 'Operational district');
    schoolManagementText_(record.Street_Address, 500, true, 'School address');
    schoolManagementPhone_(record.School_Phone, true, 'School contact number');
    schoolManagementEmail_(record.Official_Email);
    schoolManagementText_(record.Headteacher_Name, 180, true, 'Head of School name');
    schoolManagementText_(record.Headteacher_Position, 120, true, 'Head of School position');

    var now = new Date().toISOString();
    var updatedColumn = profile.headers.indexOf('Updated_At');
    if (updatedColumn < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet is missing its update timestamp.');
    updated[updatedColumn] = now;
    record.Updated_At = now;
    profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([updated]);

    try {
      writeAcademicAudit_(context, 'UPDATE_SCHOOL_PROFILE', 'SCHOOL_MANAGEMENT', 'SCHOOL_PROFILE',
        context.schoolId, 'Updated school profile fields: ' + changed.join(', ') + '.');
    } catch (auditError) {
      profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([profile.values]);
      throw auditError;
    }
    return { profile: schoolManagementPublicProfile_(record) };
  } finally {
    lock.releaseLock();
  }
}

function getSchoolCrest_(params) {
  var context = getSchoolAcademicContext_(params);
  var profile = schoolManagementReadProfile_(context);
  var fileId = String(profile.record.Crest_Drive_File_ID || '').trim();
  if (!fileId) return { hasCrest: false, dataUrl: '', fileName: '' };

  var folder = schoolManagementCrestFolder_(context);
  var file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (error) {
    throw apiError_('SCHOOL_CREST_NOT_FOUND', 'The saved school logo could not be found in the school workspace.');
  }
  if (!schoolManagementFileBelongsToFolder_(file, folder.getId())) {
    throw apiError_('SCHOOL_CREST_OWNERSHIP_MISMATCH', 'The saved school logo is not stored in this school’s Crest folder.');
  }
  var blob = file.getBlob();
  var bytes = blob.getBytes();
  if (bytes.length > 2 * 1024 * 1024) throw apiError_('SCHOOL_CREST_TOO_LARGE', 'The saved school logo exceeds the allowed file size.');
  var mimeType = String(file.getMimeType() || '');
  if (!schoolManagementImageMatchesMime_(bytes, mimeType)) {
    throw apiError_('SCHOOL_CREST_INVALID_FILE', 'The saved school logo is not a supported PNG, JPEG or WebP image.');
  }
  return {
    hasCrest: true,
    fileName: file.getName(),
    mimeType: mimeType,
    dataUrl: 'data:' + mimeType + ';base64,' + Utilities.base64Encode(bytes),
    updatedAt: String(profile.record.Crest_Updated_At || '')
  };
}

function uploadSchoolCrest_(params) {
  var context = getSchoolAcademicContext_(params);
  var input = params || {};
  var mimeType = String(input.mimeType || '').toLowerCase().trim();
  var base64 = String(input.base64 || '').replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
  if (['image/png', 'image/jpeg', 'image/webp'].indexOf(mimeType) < 0) {
    throw apiError_('SCHOOL_CREST_INVALID_TYPE', 'Upload a PNG, JPEG or WebP image.');
  }
  if (!base64 || base64.length > 2800000) throw apiError_('SCHOOL_CREST_TOO_LARGE', 'The school logo must not exceed 2 MB.');
  var bytes;
  try { bytes = Utilities.base64Decode(base64); }
  catch (decodeError) { throw apiError_('SCHOOL_CREST_INVALID_FILE', 'The selected school logo could not be read.'); }
  if (!bytes.length || bytes.length > 2 * 1024 * 1024 || !schoolManagementImageMatchesMime_(bytes, mimeType)) {
    throw apiError_('SCHOOL_CREST_INVALID_FILE', 'The file contents do not match a supported image or exceed the 2 MB limit.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var createdFile = null;
  var profile = null;
  var updated = null;
  try {
    profile = schoolManagementReadProfile_(context);
    var folder = schoolManagementCrestFolder_(context);
    var fileName = schoolManagementCrestFileName_(input.fileName, mimeType);
    var blob = Utilities.newBlob(bytes, mimeType, fileName);
    createdFile = folder.createFile(blob);
    createdFile.setDescription('NIW_SCHOOL_CREST;SCHOOL_ID=' + context.schoolId);

    updated = profile.values.slice();
    var now = new Date().toISOString();
    var crestColumn = profile.headers.indexOf('Crest_Drive_File_ID');
    var crestUpdatedColumn = profile.headers.indexOf('Crest_Updated_At');
    var updatedColumn = profile.headers.indexOf('Updated_At');
    if (crestColumn < 0 || crestUpdatedColumn < 0 || updatedColumn < 0) {
      throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet is missing logo metadata fields.');
    }
    updated[crestColumn] = createdFile.getId();
    updated[crestUpdatedColumn] = now;
    updated[updatedColumn] = now;
    profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([updated]);
    try {
      writeAcademicAudit_(context, 'UPLOAD_SCHOOL_CREST', 'SCHOOL_MANAGEMENT', 'SCHOOL_CREST',
        createdFile.getId(), 'Uploaded a new school logo. The previous logo file was retained in the school Crest folder.');
    } catch (auditError) {
      profile.sheet.getRange(profile.rowNumber, 1, 1, profile.headers.length).setValues([profile.values]);
      throw auditError;
    }
    return {
      uploaded: true,
      fileName: createdFile.getName(),
      updatedAt: now,
      profile: schoolManagementPublicProfile_(schoolManagementRecordFromRow_(profile.headers, updated))
    };
  } catch (error) {
    if (createdFile) {
      try { createdFile.setTrashed(true); } catch (cleanupError) {
        console.error('Could not roll back an uncommitted school crest file: ' + cleanupError);
      }
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function schoolManagementReadProfile_(context) {
  var sheet = context.spreadsheet.getSheetByName('School_Profile');
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 1) {
    throw apiError_('SCHOOL_PROFILE_NOT_FOUND', 'The school profile has not been provisioned.');
  }
  var rows = sheet.getDataRange().getValues();
  var headers = rows[0].map(function (value) { return String(value || '').trim(); });
  var required = [
    'School_ID','School_Code','School_Name','School_Motto','District','Street_Address',
    'School_Phone','Official_Email','Headteacher_Name','Headteacher_Position',
    'Crest_Drive_File_ID','Crest_Updated_At','Registration_Application_ID','Updated_At'
  ];
  var missing = required.filter(function (header) { return headers.indexOf(header) < 0; });
  if (missing.length) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The school profile worksheet does not match the approved workbook schema.');
  var schoolIndex = headers.indexOf('School_ID');
  var matches = [];
  for (var index = 1; index < rows.length; index++) {
    if (String(rows[index][schoolIndex] || '') === String(context.schoolId)) {
      matches.push({ rowNumber: index + 1, values: rows[index] });
    }
  }
  if (!matches.length) throw apiError_('SCHOOL_PROFILE_NOT_FOUND', 'The school profile record was not found.');
  if (matches.length > 1) throw apiError_('DUPLICATE_SCHOOL_PROFILE', 'Duplicate school profile records were found. No changes were made.');
  return {
    sheet: sheet,
    headers: headers,
    rowNumber: matches[0].rowNumber,
    values: matches[0].values,
    record: schoolManagementRecordFromRow_(headers, matches[0].values)
  };
}

function schoolManagementBackfillRegistrationFields_(context, profile) {
  var needsName = !String(profile.record.Headteacher_Name || '').trim();
  var needsPosition = !String(profile.record.Headteacher_Position || '').trim();
  var applicationId = String(profile.record.Registration_Application_ID || '').trim();
  if ((!needsName && !needsPosition) || !applicationId) return profile;

  var application = getSchoolApplicationRepository_().findById(applicationId);
  if (!application || String(application.status || '').toUpperCase() !== 'APPROVED') return profile;
  var leadership = application.schoolLeadership || {};
  var name = needsName ? String(leadership.headOfSchoolFullName || '').trim() : '';
  var position = needsPosition ? String(leadership.headOfSchoolPosition || '').trim() : '';
  if (!name && !position) return profile;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var latest = schoolManagementReadProfile_(context);
    var updated = latest.values.slice();
    var changed = [];
    if (name && !String(latest.record.Headteacher_Name || '').trim()) {
      updated[latest.headers.indexOf('Headteacher_Name')] = schoolManagementText_(name, 180, true, 'Head of School name');
      changed.push('Headteacher_Name');
    }
    if (position && !String(latest.record.Headteacher_Position || '').trim()) {
      updated[latest.headers.indexOf('Headteacher_Position')] = schoolManagementText_(position, 120, true, 'Head of School position');
      changed.push('Headteacher_Position');
    }
    if (!changed.length) return latest;
    var now = new Date().toISOString();
    updated[latest.headers.indexOf('Updated_At')] = now;
    latest.sheet.getRange(latest.rowNumber, 1, 1, latest.headers.length).setValues([updated]);
    try {
      writeAcademicAudit_(context, 'BACKFILL_SCHOOL_REGISTRATION_PROFILE', 'SCHOOL_MANAGEMENT', 'SCHOOL_PROFILE',
        context.schoolId, 'Restored missing Head of School registration fields from the approved application: ' + changed.join(', ') + '.');
    } catch (auditError) {
      latest.sheet.getRange(latest.rowNumber, 1, 1, latest.headers.length).setValues([latest.values]);
      throw auditError;
    }
    return schoolManagementReadProfile_(context);
  } finally {
    lock.releaseLock();
  }
}

function schoolManagementCrestFolder_(context) {
  var central = getCentralRegistryContext_().spreadsheet;
  var registry = central.getSheetByName('Workspace_Registry');
  var workspace = findCentralRecord_(registry, 'School_ID', context.schoolId);
  if (!workspace || String(workspace.Provisioning_Status || '') !== 'SUCCEEDED' || !workspace.Crest_Folder_ID) {
    throw apiError_('SCHOOL_CREST_FOLDER_UNAVAILABLE', 'The school Crest folder is not available.');
  }
  var folder = DriveApp.getFolderById(String(workspace.Crest_Folder_ID));
  var description = String(folder.getDescription() || '');
  if (description.split(';').indexOf('SCHOOL_ID=' + context.schoolId) < 0 ||
      description.split(';').indexOf('PURPOSE=SCHOOL_CRESTS') < 0) {
    throw apiError_('SCHOOL_CREST_FOLDER_OWNERSHIP_MISMATCH', 'The Crest folder does not belong to this school.');
  }
  return folder;
}

function schoolManagementFileBelongsToFolder_(file, folderId) {
  var parents = file.getParents();
  while (parents.hasNext()) {
    if (String(parents.next().getId()) === String(folderId)) return true;
  }
  return false;
}

function schoolManagementImageMatchesMime_(bytes, mimeType) {
  if (!bytes || !bytes.length) return false;
  var b = bytes.map(function (value) { return value & 255; });
  if (mimeType === 'image/png') return b.length >= 8 && b[0] === 137 && b[1] === 80 && b[2] === 78 && b[3] === 71 && b[4] === 13 && b[5] === 10 && b[6] === 26 && b[7] === 10;
  if (mimeType === 'image/jpeg') return b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255;
  if (mimeType === 'image/webp') return b.length >= 12 && b[0] === 82 && b[1] === 73 && b[2] === 70 && b[3] === 70 && b[8] === 87 && b[9] === 69 && b[10] === 66 && b[11] === 80;
  return false;
}

function schoolManagementCrestFileName_(value, mimeType) {
  var extension = mimeType === 'image/png' ? 'png' : mimeType === 'image/jpeg' ? 'jpg' : 'webp';
  var base = String(value || 'school-crest').replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_-]/g, '_').replace(/^_+|_+$/g, '').substring(0, 50);
  return (base || 'school-crest') + '.' + extension;
}

function schoolManagementText_(value, maxLength, required, label) {
  var text = String(value === undefined || value === null ? '' : value).trim();
  if (text.length > maxLength || (required && !text)) {
    throw apiError_('INVALID_SCHOOL_PROFILE_FIELD', 'Enter a valid ' + label.toLowerCase() + '.');
  }
  return text.charAt(0) === '=' ? "'" + text : text;
}

function schoolManagementEmail_(value) {
  var email = schoolManagementText_(value, 180, true, 'Official email address').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw apiError_('INVALID_SCHOOL_PROFILE_EMAIL', 'Enter a valid official school email address.');
  return email;
}

function schoolManagementPhone_(value, required, label) {
  var phone = schoolManagementText_(value, 40, required, label);
  var digits = phone.replace(/\D/g, '');
  if ((required && digits.length < 9) || (digits.length > 0 && (digits.length < 9 || digits.length > 15))) {
    throw apiError_('INVALID_SCHOOL_PROFILE_PHONE', 'Enter a valid ' + label.toLowerCase() + '.');
  }
  return phone;
}

function schoolManagementRecordFromRow_(headers, values) {
  var record = {};
  headers.forEach(function (header, index) {
    var value = values[index];
    if (value instanceof Date) value = Utilities.formatDate(value, 'UTC', 'yyyy-MM-dd');
    record[header] = value === null || value === undefined ? '' : value;
  });
  return record;
}

function schoolManagementPublicProfile_(record) {
  var fields = [
    'School_ID','School_Code','School_Name','School_Motto','School_Category','Ownership_Type',
    'Region','District','Community','Street_Address','GhanaPostGPS','School_Phone',
    'Alternate_Phone','Official_Email','Headteacher_Name','Headteacher_Position',
    'Headteacher_Phone','Crest_Updated_At','Updated_At'
  ];
  var result = {};
  fields.forEach(function (field) { result[field] = String(record[field] === undefined || record[field] === null ? '' : record[field]); });
  return result;
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/SchoolStaffInvitationService.gs
 * SOURCE BLOB: b7abcbda0e6a1ed97d421e8a819926275c1665af
 * ============================================================================
 */

/**
 * Staff account invitation and membership lifecycle.
 *
 * Staff accounts are linked to an existing permanent Staff_ID. This service
 * deliberately does not issue school-administrator claims or reuse the
 * school-administrator invitation registry.
 *
 * Only SHA-256 token hashes are stored. All state transitions are serialized.
 */
var NIW_STAFF_INVITATION_HEADERS_ = [
  'Invitation_ID','Token_Hash','School_ID','User_ID','Staff_ID','Email_Address',
  'Role_ID','Status','Expires_At','Created_At','Created_By','Activated_At',
  'Firebase_UID','Last_Error'
];

var NIW_STAFF_ALLOWED_ROLES_ = [
  'ROLE-CLASS-TEACHER','ROLE-SUBJECT-TEACHER','ROLE-FEE-COLLECTOR',
  'ROLE-ATTENDANCE-OFFICER','ROLE-ADMISSIONS-REGISTRAR','ROLE-AUDITOR-READONLY'
];
var NIW_STAFF_NON_TEACHING_ROLES_ = [
  'ROLE-FEE-COLLECTOR','ROLE-ATTENDANCE-OFFICER',
  'ROLE-ADMISSIONS-REGISTRAR','ROLE-AUDITOR-READONLY'
];

function getSchoolStaffInvitationsSheet_() {
  var ss = getCentralRegistryContext_().spreadsheet;
  var sheet = ss.getSheetByName('School_Staff_Invitations');
  if (!sheet) sheet = ss.insertSheet('School_Staff_Invitations');
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1,1,1,NIW_STAFF_INVITATION_HEADERS_.length).setValues([NIW_STAFF_INVITATION_HEADERS_]);
    sheet.setFrozenRows(1);
  } else {
    var headers = sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    if (headers.length !== NIW_STAFF_INVITATION_HEADERS_.length ||
        !NIW_STAFF_INVITATION_HEADERS_.every(function(h,i){return String(headers[i]||'')===h;})) {
      throw apiError_('STAFF_INVITATION_SCHEMA_MISMATCH','The staff invitation registry requires administrator review.');
    }
  }
  return sheet;
}

function getExistingSchoolStaffInvitationsSheet_() {
  var ss=getCentralRegistryContext_().spreadsheet;
  var sheet=ss.getSheetByName('School_Staff_Invitations');
  if(!sheet||sheet.getLastRow()<1) throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  var headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  if(headers.length!==NIW_STAFF_INVITATION_HEADERS_.length||
     !NIW_STAFF_INVITATION_HEADERS_.every(function(h,i){return String(headers[i]||'')===h;})) {
    throw apiError_('STAFF_INVITATION_SCHEMA_MISMATCH','The staff invitation registry requires administrator review.');
  }
  return sheet;
}

function startSchoolStaffInvitation_(params) {
  var context = getSchoolAcademicContext_(params);
  var staffId = cleanText_(params.staffId,100);
  var rawToken = String(params.rawToken || '');
  var activationUrl = String(params.activationUrl || '');
  var roleId = String(params.roleId || '');
  if (!staffId || !/^[A-Za-z0-9_-]{40,100}$/.test(rawToken) ||
      activationUrl.indexOf('https://') !== 0 || activationUrl.length > 2000) {
    throw apiError_('INVALID_STAFF_INVITATION','The staff invitation request could not be validated.');
  }

  var staff = getStaffAccountRecord_(context.spreadsheet,context.schoolId,staffId);
  if (!staff || String(staff.Staff_Status || '').toUpperCase() !== 'ACTIVE') {
    throw apiError_('STAFF_NOT_INVITABLE','Only an active staff record can receive an account invitation.');
  }
  var email = staffEmail_(staff.Email_Address || staff.Email || '');
  if (!email) throw apiError_('STAFF_EMAIL_REQUIRED','Add a valid email address to the staff record before activation.');
  var staffCategory = String(staff.Staff_Category||'').toUpperCase();
  var isTeachingStaff = staffCategory === 'TEACHING';
  if ((isTeachingStaff && roleId) ||
      (!isTeachingStaff && NIW_STAFF_NON_TEACHING_ROLES_.indexOf(roleId) < 0)) {
    throw apiError_('INVALID_STAFF_INVITATION',isTeachingStaff
      ? 'Teaching staff invitations activate the staff account only. Assign class and subject responsibilities separately.'
      : 'Select an approved non-teaching account role.');
  }

  var users = context.spreadsheet.getSheetByName('School_Users');
  var roles = context.spreadsheet.getSheetByName('User_Role_Assignments');
  if (!users || !roles) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable.');
  var uh = NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var rh = NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
  var existing = findWorkbookRecord_(users,uh,'Linked_Person_ID',staffId);
  var userId = '';
  if (existing) {
    if (String(existing.School_ID)!==String(context.schoolId) ||
        String(existing.Linked_Person_Type)!=='STAFF' ||
        String(existing.Email_Address||'').toLowerCase()!==email) {
      throw apiError_('STAFF_IDENTITY_CONFLICT','The staff record is already linked to a different account identity.');
    }
    if (String(existing.Account_Status)==='ACTIVE' && String(existing.Invitation_Status)==='ACCEPTED') {
      throw apiError_('STAFF_ACCOUNT_ALREADY_ACTIVE','This staff member already has an active account.');
    }
    if (String(existing.Firebase_UID||'') || String(existing.Account_Status)!=='INVITED' || String(existing.Invitation_Status)!=='PREPARED') {
      throw apiError_('STAFF_IDENTITY_CONFLICT','The existing staff identity is not in a safe, unactivated state.');
    }
    userId = String(existing.User_ID);
  } else {
    var duplicateEmail = findWorkbookRecord_(users,uh,'Email_Address',email);
    if (duplicateEmail) throw apiError_('STAFF_EMAIL_ALREADY_LINKED','This email address is already linked to a school account.');
    userId = 'USR-' + Utilities.getUuid().replace(/-/g,'').substring(0,20).toUpperCase();
  }

  var role = roleId ? findStaffRoleAssignment_(roles,rh,userId,String(context.schoolId),roleId) : null;
  if (role && String(role.Assignment_Status)==='ACTIVE') {
    throw apiError_('STAFF_ROLE_ALREADY_ACTIVE','The selected staff role is already active.');
  }
  // Preserve ended/revoked assignment history; only a pending row is reusable.
  if (role && String(role.Assignment_Status)!=='PENDING_ACTIVATION') role=null;

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // Re-read all identity-critical records after acquiring the lock. The first
    // validation above is intentionally repeated here to close concurrent
    // invitation races that could otherwise create duplicate School_Users rows.
    staff = getStaffAccountRecord_(context.spreadsheet,context.schoolId,staffId);
    if (!staff || String(staff.Staff_Status || '').toUpperCase() !== 'ACTIVE' ||
        String(staff.Staff_Category||'').toUpperCase() !== staffCategory ||
        staffEmail_(staff.Email_Address || staff.Email || '') !== email) {
      throw apiError_('STAFF_NOT_INVITABLE','The staff record changed and is no longer eligible for invitation.');
    }
    var lockedIdentity = findWorkbookRecord_(users,uh,'Linked_Person_ID',staffId);
    if ((!existing && lockedIdentity) ||
        (existing && (!lockedIdentity || String(lockedIdentity.User_ID)!==userId))) {
      throw apiError_('STAFF_IDENTITY_CONFLICT','The staff identity changed during invitation preparation. Retry after refreshing the staff record.');
    }
    var lockedEmail = findWorkbookRecord_(users,uh,'Email_Address',email);
    if (lockedEmail && String(lockedEmail.User_ID)!==userId) {
      throw apiError_('STAFF_EMAIL_ALREADY_LINKED','This email address is already linked to a school account.');
    }
    role = roleId ? findStaffRoleAssignment_(roles,rh,userId,String(context.schoolId),roleId) : null;
    if (role && String(role.Assignment_Status)==='ACTIVE') {
      throw apiError_('STAFF_ROLE_ALREADY_ACTIVE','The selected staff role is already active.');
    }
    if (role && String(role.Assignment_Status)!=='PENDING_ACTIVATION') role=null;

    var sheet = getSchoolStaffInvitationsSheet_();
    var prior = findStaffInvitationByUser_(sheet,String(context.schoolId),userId);
    if (prior && String(prior.Status)==='SENT' && Date.now()-new Date(String(prior.Created_At)).getTime()<5*60*1000) {
      throw apiError_('RATE_LIMITED','A staff invitation was sent recently. Wait five minutes before sending another.');
    }
    var now = new Date().toISOString();
    var expires = new Date(Date.now()+72*60*60*1000).toISOString();
    var invitationId = 'STINV-' + Utilities.getUuid().replace(/-/g,'').toUpperCase();

    var createdUser = false, createdRoleId = '', invitationCreated = false, previousRoleSnapshot = null;
    var roleAssignmentId = '';
    var hash = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,rawToken,Utilities.Charset.UTF_8));
    try {
      if (!existing) {
        var userRecord = {
          User_ID:userId,School_ID:String(context.schoolId),Firebase_UID:'',
          First_Name:String(staff.First_Name||''),Last_Name:String(staff.Last_Name||''),
          Email_Address:email,Phone_Number:String(staff.Phone_Number||''),
          Linked_Person_Type:'STAFF',Linked_Person_ID:staffId,
          Account_Status:'INVITED',Invitation_Status:'PREPARED',
          Created_At:now,Updated_At:now
        };
        users.appendRow(uh.map(function(h){return userRecord[h]===undefined?'':userRecord[h];}));
        createdUser = true;
      }

      if (roleId && !role) {
        roleAssignmentId = 'URA-'+Utilities.getUuid().replace(/-/g,'').toUpperCase();
        var roleRecord = {
          Assignment_ID:roleAssignmentId,
          School_ID:String(context.schoolId),User_ID:userId,Role_ID:roleId,
          Scope_Type:'SCHOOL',Scope_ID:String(context.schoolId),
          Academic_Year_ID:'',Start_Date:new Date().toISOString().slice(0,10),
          End_Date:'',Assignment_Status:'PENDING_ACTIVATION',
          Assigned_By:String(params.actorEmail||'SCHOOL_ADMIN'),Created_At:now
        };
        roles.appendRow(rh.map(function(h){return roleRecord[h]===undefined?'':roleRecord[h];}));
        createdRoleId = roleAssignmentId;
      } else if (roleId && role) {
        previousRoleSnapshot = roles.getRange(role.__rowNumber,1,1,rh.length).getValues()[0];
        roles.getRange(role.__rowNumber,rh.indexOf('Assignment_Status')+1).setValue('PENDING_ACTIVATION');
      }

      var invitationRecord = {
        Invitation_ID:invitationId,Token_Hash:hash,School_ID:String(context.schoolId),
        User_ID:userId,Staff_ID:staffId,Email_Address:email,Role_ID:roleId,
        Status:'PENDING',Expires_At:expires,Created_At:now,
        Created_By:String(params.actorEmail||'SCHOOL_ADMIN'),Activated_At:'',
        Firebase_UID:'',Last_Error:''
      };
      sheet.appendRow(NIW_STAFF_INVITATION_HEADERS_.map(function(h){return invitationRecord[h]||'';}));
      invitationCreated = true;
    } catch (writeError) {
      if (invitationCreated) {
        var createdInvite = findStaffInvitationByHash_(sheet,hash);
        if (createdInvite) sheet.deleteRow(createdInvite.__rowNumber);
      }
      if (createdRoleId) staffDeleteRow_(context.spreadsheet,'User_Role_Assignments','Assignment_ID',createdRoleId,context.schoolId);
      if (previousRoleSnapshot && role) roles.getRange(role.__rowNumber,1,1,rh.length).setValues([previousRoleSnapshot]);
      if (createdUser) staffDeleteRow_(context.spreadsheet,'School_Users','User_ID',userId,context.schoolId);
      throw writeError;
    }
    try {
      sendNiWEmail_({
        to:email,
        subject:'Activate your NiW School Manager staff account',
        textBody:'Hello '+String(staff.First_Name||'')+',\n\nYour school has invited you to activate your NiW staff account. Use this secure link within 72 hours:\n'+activationUrl+'\n\nIf you did not expect this invitation, please ignore this email.\n\nNiW Technologies',
        htmlBody:'<p>Hello '+escapeEmailHtml_(String(staff.First_Name||'')) + ',</p><p>Your school has invited you to activate your NiW staff account.</p><p><a href="'+escapeEmailHtml_(activationUrl)+'">Activate your staff account</a></p><p>This link expires in 72 hours and can only be used once.</p><p>If you did not expect this invitation, please ignore this email.</p><p>NiW Technologies</p>'
      });
      sheet.getRange(sheet.getLastRow(),8).setValue('SENT');
      // Revoke the previous link only after the replacement email is delivered.
      if (prior && ['PENDING','SENT','ACTIVATING'].indexOf(String(prior.Status))>=0) {
        sheet.getRange(prior.__rowNumber,8).setValue('REVOKED');
      }
    } catch (mailError) {
      sheet.getRange(sheet.getLastRow(),8).setValue('FAILED');
      sheet.getRange(sheet.getLastRow(),14).setValue(String(mailError&&mailError.code||'EMAIL_DELIVERY_FAILED').substring(0,100));
      throw apiError_('STAFF_INVITATION_EMAIL_FAILED','The invitation could not be delivered. The account remains inactive and can be safely retried.');
    }
    try { writeAcademicAudit_(context,'STAFF_ACCOUNT_INVITATION_SENT','STAFF','STAFF',staffId,'Sent staff account activation invitation for '+email+' with role '+roleId+'.'); } catch (auditError) { Logger.log('STAFF_INVITATION_AUDIT_WRITE_FAILED'); }
    return {invitationId:invitationId,staffId:staffId,recipient:email,status:'SENT',expiresAt:expires};
  } finally { lock.releaseLock(); }
}

function inspectSchoolStaffInvitation_(params) {
  var hash = String(params.tokenHash||'');
  if (!/^[a-f0-9]{64}$/.test(hash)) throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  var sheet = getExistingSchoolStaffInvitationsSheet_();
  var record = findStaffInvitationByHash_(sheet,hash);
  if (!record || String(record.Status)!=='SENT' || new Date(String(record.Expires_At)).getTime()<=Date.now()) {
    throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  }
  return {valid:true,email:String(record.Email_Address),schoolId:String(record.School_ID),staffId:String(record.Staff_ID),expiresAt:String(record.Expires_At)};
}

function completeSchoolStaffInvitation_(params) {
  var hash=String(params.tokenHash||''), uid=String(params.firebaseUid||'');
  if (!/^[a-f0-9]{64}$/.test(hash)||!/^[A-Za-z0-9_-]{10,128}$/.test(uid)) {
    throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid or has expired.');
  }
  var lock=LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet=getExistingSchoolStaffInvitationsSheet_(), invite=findStaffInvitationByHash_(sheet,hash);
    if (!invite||String(invite.Status)!=='SENT'||new Date(String(invite.Expires_At)).getTime()<=Date.now()) {
      throw apiError_('STAFF_INVITATION_INVALID','This staff invitation is invalid, expired or already used.');
    }
    var context=getStaffInvitationWorkspace_(String(invite.School_ID));
    var staff=getStaffAccountRecord_(context.spreadsheet,String(invite.School_ID),String(invite.Staff_ID));
    if (!staff||String(staff.Staff_Status||'').toUpperCase()!=='ACTIVE'||
        staffEmail_(staff.Email_Address||staff.Email||'')!==String(invite.Email_Address).toLowerCase()) {
      throw apiError_('STAFF_MEMBERSHIP_INVALID','The staff membership could not be verified.');
    }
    var users=context.spreadsheet.getSheetByName('School_Users');
    var roles=context.spreadsheet.getSheetByName('User_Role_Assignments');
    var roleDefinitions=context.spreadsheet.getSheetByName('Roles');
    var staffSheet=context.spreadsheet.getSheetByName('Staff');
    if(!users||!roles||!roleDefinitions||!staffSheet) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable.');
    assertStaffAccessHeaders_(users,['User_ID','School_ID','Firebase_UID','Email_Address','Linked_Person_Type','Linked_Person_ID','Account_Status','Invitation_Status']);
    assertStaffAccessHeaders_(roles,['Assignment_ID','School_ID','User_ID','Role_ID','Scope_Type','Scope_ID','Start_Date','End_Date','Assignment_Status']);
    assertStaffAccessHeaders_(roleDefinitions,['Role_ID','School_ID','Role_Name','Role_Status']);
    assertStaffAccessHeaders_(staffSheet,['Staff_ID','School_ID','Staff_Category','Email_Address','Staff_Status']);
    var uh=NIW_SCHOOL_WORKBOOK_TABS_.School_Users, rh=NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
    var user=findWorkbookRecord_(users,uh,'User_ID',String(invite.User_ID));
    var hasAccountRole = Boolean(String(invite.Role_ID||''));
    var role=hasAccountRole?findStaffRoleAssignment_(roles,rh,String(invite.User_ID),String(invite.School_ID),String(invite.Role_ID)):null;
    var roleDefinition=hasAccountRole?findWorkbookRecord_(roleDefinitions,NIW_SCHOOL_WORKBOOK_TABS_.Roles,'Role_ID',String(invite.Role_ID)):null;
    if (!user||String(user.School_ID)!==String(invite.School_ID)||
        String(user.Linked_Person_Type)!=='STAFF'||String(user.Linked_Person_ID)!==String(invite.Staff_ID)||
        String(user.Email_Address).toLowerCase()!==String(invite.Email_Address).toLowerCase()||
        String(user.Account_Status)!=='INVITED'||String(user.Invitation_Status)!=='PREPARED'||
        String(user.Firebase_UID||'')||
        (hasAccountRole&&(String(staff.Staff_Category||'').toUpperCase()!=='NON_TEACHING'||
          NIW_STAFF_NON_TEACHING_ROLES_.indexOf(String(invite.Role_ID))<0||
          !role||String(role.Assignment_Status)!=='PENDING_ACTIVATION'||
          String(role.Scope_Type)!=='SCHOOL'||String(role.Scope_ID)!==String(invite.School_ID)||
          !roleDefinition||String(roleDefinition.School_ID)!==String(invite.School_ID)||String(roleDefinition.Role_Status)!=='ACTIVE'))||
        (!hasAccountRole&&String(staff.Staff_Category||'').toUpperCase()!=='TEACHING')) {
      throw apiError_('STAFF_MEMBERSHIP_INVALID','The staff membership could not be verified.');
    }
    var now=new Date().toISOString(), userRow=user.__rowNumber, roleRow=role?role.__rowNumber:0;
    var snapshot=users.getRange(userRow,1,1,uh.length).getValues()[0];
    var roleSnapshot=role?roles.getRange(roleRow,1,1,rh.length).getValues()[0]:null;
    var invitationSnapshot=sheet.getRange(invite.__rowNumber,1,1,NIW_STAFF_INVITATION_HEADERS_.length).getValues()[0];
    try {
      users.getRange(userRow,uh.indexOf('Firebase_UID')+1).setValue(uid);
      users.getRange(userRow,uh.indexOf('Account_Status')+1).setValue('ACTIVE');
      users.getRange(userRow,uh.indexOf('Invitation_Status')+1).setValue('ACCEPTED');
      users.getRange(userRow,uh.indexOf('Updated_At')+1).setValue(now);
      if (role) {
        roles.getRange(roleRow,rh.indexOf('Assignment_Status')+1).setValue('ACTIVE');
        roles.getRange(roleRow,rh.indexOf('Assigned_By')+1).setValue('STAFF_INVITATION');
      }
      sheet.getRange(invite.__rowNumber,8).setValue('ACTIVATED');
      sheet.getRange(invite.__rowNumber,12).setValue(now);
      sheet.getRange(invite.__rowNumber,13).setValue(uid);
    } catch (error) {
      users.getRange(userRow,1,1,uh.length).setValues([snapshot]);
      if (roleSnapshot) roles.getRange(roleRow,1,1,rh.length).setValues([roleSnapshot]);
      sheet.getRange(invite.__rowNumber,1,1,NIW_STAFF_INVITATION_HEADERS_.length).setValues([invitationSnapshot]);
      throw error;
    }
    try { writeAcademicAudit_({spreadsheet:context.spreadsheet,schoolId:String(invite.School_ID),membership:{userId:String(invite.User_ID)}},'STAFF_ACCOUNT_ACTIVATED','STAFF','STAFF',String(invite.Staff_ID),'Staff account activation completed for '+String(invite.Email_Address)+'.'); } catch (auditError) { Logger.log('STAFF_ACTIVATION_AUDIT_WRITE_FAILED'); }
    return {activated:true,schoolId:String(invite.School_ID),staffId:String(invite.Staff_ID),userId:String(invite.User_ID)};
  } finally { lock.releaseLock(); }
}

function getSchoolStaffMembership_(params) {
  var uid=String(params.firebaseUid||''), schoolId=String(params.schoolId||'');
  if (!/^[A-Za-z0-9_-]{10,128}$/.test(uid)||!/^SCH-[0-9]{6}$/.test(schoolId)) {
    throw apiError_('STAFF_MEMBERSHIP_NOT_FOUND','Staff membership could not be verified.');
  }
  var central=getCentralRegistryContext_().spreadsheet;
  var directory=central.getSheetByName('School_Directory'), workspaces=central.getSheetByName('Workspace_Registry');
  var school=directory?findCentralRecord_(directory,'School_ID',schoolId):null;
  var workspace=workspaces?findCentralRecord_(workspaces,'School_ID',schoolId):null;
  if (!school||String(school.Account_Status)!=='ACTIVE'||!workspace||
      String(workspace.Provisioning_Status)!=='SUCCEEDED'||!String(workspace.Workbook_ID||'')||
      String(workspace.Workbook_ID)!==String(school.Workbook_ID||'')) {
    throw apiError_('STAFF_MEMBERSHIP_NOT_FOUND','Staff membership could not be verified.');
  }
  var ss=SpreadsheetApp.openById(String(workspace.Workbook_ID));
  var userSheet=ss.getSheetByName('School_Users');
  var staffSheet=ss.getSheetByName('Staff');
  var roleSheet=ss.getSheetByName('User_Role_Assignments');
  var roleDefinitions=ss.getSheetByName('Roles');
  if(!userSheet||!staffSheet||!roleSheet||!roleDefinitions) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable.');
  assertStaffAccessHeaders_(userSheet,['User_ID','School_ID','Firebase_UID','Email_Address','Linked_Person_Type','Linked_Person_ID','Account_Status','Invitation_Status']);
  assertStaffAccessHeaders_(staffSheet,['Staff_ID','School_ID','Staff_Category','Email_Address','Staff_Status']);
  assertStaffAccessHeaders_(roleSheet,['Assignment_ID','School_ID','User_ID','Role_ID','Scope_Type','Scope_ID','Start_Date','End_Date','Assignment_Status']);
  assertStaffAccessHeaders_(roleDefinitions,['Role_ID','School_ID','Role_Name','Role_Status']);
  var uh=NIW_SCHOOL_WORKBOOK_TABS_.School_Users;
  var user=findWorkbookRecord_(userSheet,uh,'Firebase_UID',uid);
  if (!user||String(user.School_ID)!==schoolId||String(user.Linked_Person_Type)!=='STAFF'||
      String(user.Account_Status)!=='ACTIVE'||String(user.Invitation_Status)!=='ACCEPTED') {
    throw apiError_('STAFF_MEMBERSHIP_INACTIVE','Staff membership is inactive.');
  }
  var staff=getStaffAccountRecord_(ss,schoolId,String(user.Linked_Person_ID));
  if (!staff||String(staff.Staff_Status||'').toUpperCase()!=='ACTIVE'||
      staffEmail_(staff.Email_Address||staff.Email||'')!==String(user.Email_Address||'').toLowerCase()) {
    throw apiError_('STAFF_MEMBERSHIP_INACTIVE','The linked staff record is inactive or no longer matches.');
  }
  var rh=NIW_SCHOOL_WORKBOOK_TABS_.User_Role_Assignments;
  var roles=roleSheet.getLastRow()>1?roleSheet.getRange(2,1,roleSheet.getLastRow()-1,rh.length).getValues():[];
  var roleDefinitionRows=roleDefinitions.getLastRow()>1?roleDefinitions.getRange(2,1,roleDefinitions.getLastRow()-1,roleDefinitions.getLastColumn()).getValues():[];
  var activeRoleDefinitions={};
  roleDefinitionRows.forEach(function(row){
    if(String(row[0])&&String(row[1])===schoolId&&String(row[5])==='ACTIVE') activeRoleDefinitions[String(row[0])]=true;
  });
  var activeRoles=[];
  var today=new Date();today.setHours(0,0,0,0);
  roles.forEach(function(row){
    var start=row[rh.indexOf('Start_Date')], end=row[rh.indexOf('End_Date')];
    var startsAt=start?new Date(start).getTime():0;
    var endsAt=end?new Date(end).getTime():Number.MAX_SAFE_INTEGER;
    if (String(row[rh.indexOf('User_ID')])===String(user.User_ID)&&
        String(row[rh.indexOf('School_ID')])===schoolId&&
        String(row[rh.indexOf('Assignment_Status')])==='ACTIVE'&&
        String(row[rh.indexOf('Scope_Type')])==='SCHOOL'&&String(row[rh.indexOf('Scope_ID')])===schoolId&&
        startsAt<=today.getTime()&&endsAt>=today.getTime()&&
        activeRoleDefinitions[String(row[rh.indexOf('Role_ID')])]===true&&
        NIW_STAFF_ALLOWED_ROLES_.indexOf(String(row[rh.indexOf('Role_ID')]))>=0) {
      activeRoles.push(String(row[rh.indexOf('Role_ID')]));
    }
  });
  var staffCategory=String(staff.Staff_Category||'').toUpperCase();
  // Teaching staff authenticate as staff identities; their actual permissions
  // come from effective Class_Management_Assignments and Teacher_Assignments.
  // Non-teaching staff still require an explicit least-privilege account role.
  if (staffCategory!=='TEACHING' && !activeRoles.length) {
    throw apiError_('STAFF_ROLE_INACTIVE','No active staff role is assigned to this account.');
  }
  return {uid:uid,userId:String(user.User_ID),schoolId:schoolId,
    schoolCode:String(school.School_Code||''),schoolName:String(school.School_Full_Name||''),
    email:String(user.Email_Address||''),staffId:String(user.Linked_Person_ID),
    staffCategory:staffCategory,roles:activeRoles};
}

function findStaffInvitationByHash_(sheet,hash) {
  if (sheet.getLastRow()<2) return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_STAFF_INVITATION_HEADERS_.length).getValues();
  for(var i=0;i<rows.length;i++) if(String(rows[i][1])===hash) {
    var out={}; NIW_STAFF_INVITATION_HEADERS_.forEach(function(h,j){out[h]=rows[i][j];});
    out.__rowNumber=i+2; return out;
  }
  return null;
}
function findStaffInvitationByUser_(sheet,schoolId,userId) {
  if (sheet.getLastRow()<2) return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_STAFF_INVITATION_HEADERS_.length).getValues();
  for(var i=rows.length-1;i>=0;i--) if(String(rows[i][2])===schoolId&&String(rows[i][3])===userId) {
    var out={}; NIW_STAFF_INVITATION_HEADERS_.forEach(function(h,j){out[h]=rows[i][j];});
    out.__rowNumber=i+2; return out;
  }
  return null;
}

/** Opens a school workbook using the trusted central registry, without requiring
 * an already-authenticated school administrator (needed for invite acceptance). */
function getStaffInvitationWorkspace_(schoolId) {
  var central=getCentralRegistryContext_().spreadsheet;
  var directory=central.getSheetByName('School_Directory');
  var registry=central.getSheetByName('Workspace_Registry');
  var school=directory?findCentralRecord_(directory,'School_ID',schoolId):null;
  var workspace=registry?findCentralRecord_(registry,'School_ID',schoolId):null;
  if(!school||String(school.Account_Status)!=='ACTIVE'||!workspace||
     String(workspace.Provisioning_Status)!=='SUCCEEDED'||!workspace.Workbook_ID||
     String(workspace.Workbook_ID)!==String(school.Workbook_ID||'')) {
    throw apiError_('STAFF_MEMBERSHIP_INVALID','The staff membership could not be verified.');
  }
  var spreadsheet=SpreadsheetApp.openById(String(workspace.Workbook_ID));
  return {schoolId:schoolId,spreadsheet:spreadsheet};
}

/** Exact role lookup; never uses the administrator-only role helper. */
function findStaffRoleAssignment_(sheet,headers,userId,schoolId,roleId) {
  if(!sheet||sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for(var i=rows.length-1;i>=0;i--) {
    if(String(rows[i][headers.indexOf('User_ID')])===userId &&
       String(rows[i][headers.indexOf('School_ID')])===schoolId &&
       String(rows[i][headers.indexOf('Role_ID')])===roleId) {
      var out={};headers.forEach(function(h,j){out[h]=rows[i][j];});
      out.__rowNumber=i+2;return out;
    }
  }
  return null;
}

/** Return the actual Staff row fields; staffFindRow_ itself returns row metadata. */
function getStaffAccountRecord_(spreadsheet,schoolId,staffId) {
  var sheet=spreadsheet.getSheetByName('Staff');
  if(!sheet) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','The Staff worksheet is unavailable.');
  var found=staffFindRow_(sheet,'Staff_ID',staffId,schoolId);
  if(!found)return null;
  var record=staffObject_(found.headers,found.values);
  record.__rowNumber=found.rowNumber;
  return record;
}

/** Fail closed if a security-sensitive worksheet has missing or reordered columns. */
function assertStaffAccessHeaders_(sheet,required) {
  var lastColumn=sheet.getLastColumn();
  if(!lastColumn||lastColumn<required.length) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable or incompatible.');
  var actual=sheet.getRange(1,1,1,lastColumn).getDisplayValues()[0]
    .map(function(value){return String(value||'').trim();});
  var previous=-1, invalidOrder=required.some(function(header){
    var index=actual.indexOf(header);
    if(index<0||index<=previous)return true;
    previous=index;return false;
  });
  if(invalidOrder) throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING','The school access tables are unavailable or incompatible.');
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/SchoolWorkspaceProvisioningService.gs
 * SOURCE BLOB: f4d319ab5e5ddf4b980a67d52617a503305d9de1
 * ============================================================================
 */

/**
 * Idempotent school workspace provisioning.
 * Only a NiW Super Administrator may initiate or inspect provisioning.
 * Drive and workbook IDs remain server-side and are never returned to the browser.
 */
function provisionApprovedSchoolWorkspace_(params) {
  var actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  var applicationId = cleanText_(params && params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');

  var applicationRepository = getSchoolApplicationRepository_();
  var application = applicationRepository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'The school application was not found.');
  if (String(application.status || '').toUpperCase() !== 'APPROVED') {
    throw apiError_('APPLICATION_NOT_APPROVED', 'Only an approved school application can be provisioned.');
  }
  // Validate Drive configuration before reserving permanent School IDs.
  var rootFolderId = PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID');
  if (!rootFolderId) throw apiError_('DRIVE_ROOT_NOT_CONFIGURED', 'The NiW school Drive root folder has not been configured.');
  var rootFolder = DriveApp.getFolderById(rootFolderId);
  rootFolder.getName();

  var repository = getWorkspaceProvisioningRepository_();
  var reservation = repository.reserveSchoolIdentity(application, actor);
  var school = reservation.school;
  var workspace = repository.findWorkspaceByApplicationId(applicationId);
  if (!school || !workspace) throw apiError_('PROVISIONING_REGISTRY_INCOMPLETE', 'The school provisioning registry could not be prepared.');

  var needsRecovery = false;
  if (String(workspace.Provisioning_Status) === 'SUCCEEDED') {
    if (workspace.Drive_Folder_ID && workspace.Workbook_ID) {
      try {
        DriveApp.getFolderById(String(workspace.Drive_Folder_ID)).getName();
        SpreadsheetApp.openById(String(workspace.Workbook_ID)).getName();
        return workspaceProvisioningResult_(school, workspace, true);
      } catch (alreadyProvisionedError) {
        // Re-acquire a lease and recover resources by deterministic names.
        needsRecovery = true;
      }
    } else {
      needsRecovery = true;
    }
  }

  var attemptToken = Utilities.getUuid();
  var leaseUntil = new Date(Date.now() + 8 * 60 * 1000).toISOString();
  var claim = repository.claimProvisioning(school.School_ID, attemptToken, leaseUntil, needsRecovery);
  if (!claim.claimed) {
    if (claim.alreadySucceeded) return workspaceProvisioningResult_(school, claim.workspace, true);
    throw apiError_('PROVISIONING_ALREADY_RUNNING', 'Workspace provisioning is already running for this school.');
  }
  workspace = repository.findWorkspaceByApplicationId(applicationId);
  var attempt = Number(claim.attemptCount || 1);

  var context = {
    actor: actor,
    school: school,
    application: application,
    workspace: workspace,
    attempt: attempt,
    repository: repository,
  };

  try {
    applicationRepository.updateById(applicationId, { Provisioning_Status: 'IN_PROGRESS', Updated_At: new Date().toISOString() });
    repository.updateSchool(school.School_ID, { Account_Status: 'PROVISIONING', Updated_At: new Date().toISOString() });
    var schoolFolderName = school.School_Code + ' - ' + safeDriveName_(application.school.schoolFullName);
    var schoolFolder = runProvisionStep_(context, 'CREATE_SCHOOL_FOLDER', 'DRIVE_FOLDER',
      'school-folder:' + school.School_ID, function () {
        return ensureOwnedFolder_(rootFolder, schoolFolderName, school.School_ID, 'SCHOOL_ROOT');
      });

    var subfolders = {};
    [
      ['Crest_Folder_ID','Crest','SCHOOL_CRESTS'],
      ['Reports_Folder_ID','Reports','SCHOOL_REPORTS'],
      ['Imports_Folder_ID','Imports','SCHOOL_IMPORTS'],
      ['Exports_Folder_ID','Exports','SCHOOL_EXPORTS'],
      ['Backups_Folder_ID','Backups','SCHOOL_BACKUPS']
    ].forEach(function (item) {
      subfolders[item[0]] = runProvisionStep_(context, 'CREATE_' + item[1].toUpperCase() + '_FOLDER',
        'DRIVE_FOLDER', 'school-folder:' + school.School_ID + ':' + item[2], function () {
          return ensureOwnedFolder_(schoolFolder, item[1], school.School_ID, item[2]);
        }).getId();
    });

    var templateId = runProvisionStep_(context, 'ENSURE_WORKBOOK_TEMPLATE', 'GOOGLE_SHEETS_TEMPLATE',
      'school-template:v' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_, function () {
        return getOrCreateSchoolWorkbookTemplate_(rootFolder);
      });

    var workbookName = school.School_Code + ' - ' + safeDriveName_(application.school.schoolFullName) + ' - School Workbook';
    var workbookFile = runProvisionStep_(context, 'COPY_SCHOOL_WORKBOOK', 'GOOGLE_SHEETS_WORKBOOK',
      'school-workbook:' + school.School_ID, function () {
        return ensureSchoolWorkbookFile_(templateId, schoolFolder, workbookName, school.School_ID);
      });

    var schoolProfile = schoolProfileFromApprovedApplication_(application, school);
    var workbookSetup = runProvisionStep_(context, 'INITIALISE_SCHOOL_WORKBOOK', 'GOOGLE_SHEETS_WORKBOOK',
      'school-workbook-schema:' + school.School_ID + ':v' + NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_, function () {
        var spreadsheet = SpreadsheetApp.openById(workbookFile.getId());
        var schema = ensureSchoolWorkbookSchema_(spreadsheet, schoolProfile);
        var administrator = seedPrimarySchoolAdministrator_(spreadsheet, application, school.School_ID);
        SpreadsheetApp.flush();
        if (schema.missingTabs.length) throw apiError_('WORKBOOK_SCHEMA_INCOMPLETE', 'The school workbook is missing required worksheets.');
        return { schema: schema, administrator: administrator };
      });

    var completedAt = new Date().toISOString();
    repository.updateWorkspace(school.School_ID, {
      Drive_Folder_ID: schoolFolder.getId(),
      Crest_Folder_ID: subfolders.Crest_Folder_ID,
      Reports_Folder_ID: subfolders.Reports_Folder_ID,
      Imports_Folder_ID: subfolders.Imports_Folder_ID,
      Exports_Folder_ID: subfolders.Exports_Folder_ID,
      Backups_Folder_ID: subfolders.Backups_Folder_ID,
      Workbook_ID: workbookFile.getId(),
      Template_Version: NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
      Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
      Last_Successful_Step: 'INITIALISE_SCHOOL_WORKBOOK',
      Last_Error_Code: '',
      Updated_At: completedAt,
    });
    repository.updateSchool(school.School_ID, {
      Drive_Folder_ID: schoolFolder.getId(),
      Workbook_ID: workbookFile.getId(),
      Account_Status: 'AWAITING_ADMIN_ACTIVATION',
      Updated_At: completedAt,
    });
    applicationRepository.updateById(applicationId, {
      Provisioning_Status: 'SUCCEEDED',
      Updated_At: completedAt,
      Last_Review_Action: 'WORKSPACE_PROVISIONED',
    });
    if (!repository.releaseProvisioning(school.School_ID, attemptToken, {
      Provisioning_Status: 'SUCCEEDED',
      Last_Successful_Step: 'INITIALISE_SCHOOL_WORKBOOK',
      Last_Error_Code: '',
    })) {
      throw apiError_('PROVISIONING_LEASE_LOST', 'The provisioning lease expired before completion could be committed.');
    }

    return {
      applicationId: applicationId,
      schoolId: school.School_ID,
      schoolCode: school.School_Code,
      schoolName: school.School_Full_Name,
      accountStatus: 'AWAITING_ADMIN_ACTIVATION',
      provisioningStatus: 'SUCCEEDED',
      schemaVersion: workbookSetup.schema.schemaVersion,
      worksheetCount: workbookSetup.schema.requiredTabCount,
      primaryAdministrator: {
        email: workbookSetup.administrator.email,
        accountStatus: 'INVITED',
        invitationStatus: workbookSetup.administrator.invitationStatus,
      },
      alreadyProvisioned: false,
    };
  } catch (error) {
    var failureCode = String(error && error.code ? error.code : 'PROVISIONING_STEP_FAILED').substring(0, 80);
    var failureAt = new Date().toISOString();
    try {
      var released = repository.releaseProvisioning(school.School_ID, attemptToken, {
        Provisioning_Status: 'FAILED',
        Last_Error_Code: failureCode,
      });
      if (released) {
        repository.updateSchool(school.School_ID, {
          Account_Status: 'PROVISIONING_FAILED',
          Updated_At: failureAt,
        });
        applicationRepository.updateById(applicationId, {
          Provisioning_Status: 'FAILED',
          Updated_At: failureAt,
        });
      }
    } catch (statusError) {
      console.error('Could not persist provisioning failure state: ' + statusError);
    }
    console.error('School workspace provisioning failed (' + failureCode + '): ' + error);
    throw apiError_('PROVISIONING_FAILED', 'School workspace provisioning did not complete. The reserved school identity is retained and a safe retry is available.');
  }
}

function getWorkspaceProvisioningStatus_(params) {
  assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  var applicationId = cleanText_(params && params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  var repository = getWorkspaceProvisioningRepository_();
  var school = repository.findSchoolByApplicationId(applicationId);
  var workspace = repository.findWorkspaceByApplicationId(applicationId);
  if (!school || !workspace) return { applicationId: applicationId, provisioningStatus: 'NOT_STARTED', logs: [] };
  var logs = repository.listLogs(school.School_ID).map(function (item) {
    return {
      stepCode: String(item.Step_Code || ''),
      stepStatus: String(item.Step_Status || ''),
      attemptNumber: Number(item.Attempt_Number || 0),
      resourceType: String(item.Resource_Type || ''),
      errorCode: String(item.Error_Code || ''),
      errorSummary: String(item.Error_Summary || ''),
      startedAt: String(item.Started_At || ''),
      completedAt: String(item.Completed_At || ''),
    };
  });
  return {
    applicationId: applicationId,
    schoolId: String(school.School_ID || ''),
    schoolCode: String(school.School_Code || ''),
    schoolName: String(school.School_Full_Name || ''),
    accountStatus: String(school.Account_Status || ''),
    provisioningStatus: String(workspace.Provisioning_Status || ''),
    attemptCount: Number(workspace.Attempt_Count || 0),
    lastSuccessfulStep: String(workspace.Last_Successful_Step || ''),
    lastErrorCode: String(workspace.Last_Error_Code || ''),
    templateVersion: String(workspace.Template_Version || ''),
    schemaVersion: String(workspace.Schema_Version || ''),
    logs: logs,
  };
}

function workspaceProvisioningResult_(school, workspace, alreadyProvisioned) {
  return {
    schoolId: String(school.School_ID),
    schoolCode: String(school.School_Code),
    schoolName: String(school.School_Full_Name),
    accountStatus: String(school.Account_Status),
    provisioningStatus: String(workspace.Provisioning_Status),
    schemaVersion: String(workspace.Schema_Version || NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_),
    worksheetCount: Object.keys(NIW_SCHOOL_WORKBOOK_TABS_).length,
    primaryAdministrator: { accountStatus: 'INVITED', invitationStatus: 'PREPARED' },
    alreadyProvisioned: Boolean(alreadyProvisioned),
  };
}

function runProvisionStep_(context, stepCode, resourceType, idempotencyKey, callback) {
  var logId = Utilities.getUuid();
  var startedAt = new Date().toISOString();
  var base = {
    Log_ID: logId,
    Job_ID: String(context.workspace.Provisioning_Job_ID || ('PROV-' + context.school.School_ID)),
    School_ID: context.school.School_ID,
    Application_ID: context.application.applicationId,
    Step_Code: stepCode,
    Attempt_Number: context.attempt,
    Resource_Type: resourceType,
    Idempotency_Key: idempotencyKey,
    Actor_ID: context.actor.uid,
    Actor_Email: context.actor.email,
    Started_At: startedAt,
  };
  context.repository.appendLog(Object.assign({}, base, { Step_Status: 'STARTED' }));
  try {
    var resource = callback();
    var resourceId = resource && typeof resource.getId === 'function' ? resource.getId() : '';
    context.repository.appendLog(Object.assign({}, base, {
      Step_Status: 'SUCCEEDED',
      Resource_ID: resourceId,
      Error_Code: '',
      Error_Summary: '',
      Completed_At: new Date().toISOString(),
    }));
    context.repository.updateWorkspace(context.school.School_ID, {
      Last_Successful_Step: stepCode,
      Updated_At: new Date().toISOString(),
    });
    return resource;
  } catch (error) {
    var code = String(error && error.code ? error.code : 'STEP_FAILED').substring(0, 80);
    context.repository.appendLog(Object.assign({}, base, {
      Step_Status: 'FAILED',
      Error_Code: code,
      Error_Summary: 'Provisioning step failed. Review the internal Apps Script execution log.',
      Completed_At: new Date().toISOString(),
    }));
    throw error;
  }
}

function getOrCreateSchoolWorkbookTemplate_(rootFolder) {
  var properties = PropertiesService.getScriptProperties();
  var configuredId = String(properties.getProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID') || '').trim();
  if (configuredId) {
    var configuredFile = DriveApp.getFileById(configuredId);
    if (configuredFile.getMimeType() !== MimeType.GOOGLE_SHEETS) {
      throw apiError_('TEMPLATE_FILE_INVALID', 'The configured school workbook template is not a Google Sheets file.');
    }
    var configuredSpreadsheet = SpreadsheetApp.openById(configuredId);
    ensureSchoolWorkbookSchema_(configuredSpreadsheet, null);
    return configuredFile;
  }

  var templateFolder = ensureOwnedFolder_(rootFolder, 'NiW System Templates', 'NIW_SYSTEM', 'WORKBOOK_TEMPLATES');
  var templateName = 'NiW_School_Workbook_Template_v' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_;
  var templateFile = findUniqueSpreadsheetFile_(templateFolder, templateName, 'NIW_SYSTEM', 'WORKBOOK_TEMPLATE');
  if (!templateFile) {
    var spreadsheet = SpreadsheetApp.create(templateName);
    templateFile = DriveApp.getFileById(spreadsheet.getId());
    templateFile.moveTo(templateFolder);
    templateFile.setDescription('NIW_SYSTEM_RESOURCE;OWNER=NIW;PURPOSE=WORKBOOK_TEMPLATE;VERSION=' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_);
  }
  var templateSpreadsheet = SpreadsheetApp.openById(templateFile.getId());
  ensureSchoolWorkbookSchema_(templateSpreadsheet, null);
  PropertiesService.getScriptProperties().setProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID', templateFile.getId());
  return templateFile;
}

function ensureSchoolWorkbookFile_(templateId, schoolFolder, workbookName, schoolId) {
  var existing = findUniqueSpreadsheetFile_(schoolFolder, workbookName, schoolId, 'SCHOOL_WORKBOOK');
  if (existing) return existing;
  var template = DriveApp.getFileById(templateId);
  if (template.getMimeType() !== MimeType.GOOGLE_SHEETS) {
    throw apiError_('TEMPLATE_FILE_INVALID', 'The school workbook template is not a Google Sheets file.');
  }
  var copy = template.makeCopy(workbookName, schoolFolder);
  copy.setDescription('NIW_SYSTEM_RESOURCE;SCHOOL_ID=' + schoolId + ';PURPOSE=SCHOOL_WORKBOOK;TEMPLATE_VERSION=' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_);
  return copy;
}

function findUniqueSpreadsheetFile_(folder, name, ownerId, purpose) {
  var iterator = folder.getFilesByName(name);
  var matches = [];
  while (iterator.hasNext()) {
    var file = iterator.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) matches.push(file);
  }
  if (matches.length > 1) throw apiError_('DUPLICATE_WORKSPACE_RESOURCE', 'More than one matching workbook resource exists. Manual review is required.');
  if (!matches.length) return null;
  var description = String(matches[0].getDescription() || '');
  if (description && description.indexOf('NIW_SYSTEM_RESOURCE;') !== 0) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'A matching Drive file exists but is not marked as a NiW-managed resource.');
  }
  if (description && ownerId === 'NIW_SYSTEM' && description.indexOf('OWNER=NIW;PURPOSE=' + purpose) === -1) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'The configured workbook template has an unexpected ownership marker.');
  }
  if (description && ownerId !== 'NIW_SYSTEM' && description.indexOf('SCHOOL_ID=' + ownerId) === -1) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'A matching workbook belongs to a different school.');
  }
  if (!description) matches[0].setDescription('NIW_SYSTEM_RESOURCE;' + (ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW;PURPOSE=' + purpose : 'SCHOOL_ID=' + ownerId + ';PURPOSE=' + purpose));
  return matches[0];
}

function ensureOwnedFolder_(parentFolder, name, ownerId, purpose) {
  var iterator = parentFolder.getFoldersByName(name);
  var matches = [];
  while (iterator.hasNext()) matches.push(iterator.next());
  if (matches.length > 1) throw apiError_('DUPLICATE_WORKSPACE_RESOURCE', 'More than one matching Drive folder exists. Manual review is required.');
  if (matches.length === 1) {
    var existingDescription = String(matches[0].getDescription() || '');
    var expectedOwnerMarker = ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW' : 'SCHOOL_ID=' + ownerId;
    if (existingDescription && (existingDescription.indexOf('NIW_SYSTEM_RESOURCE;') !== 0 ||
        existingDescription.indexOf(expectedOwnerMarker) === -1)) {
      throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH', 'A matching Drive folder belongs to a different resource owner.');
    }
    if (!existingDescription) {
      matches[0].setDescription('NIW_SYSTEM_RESOURCE;' + (ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW' : 'SCHOOL_ID=' + ownerId) + ';PURPOSE=' + purpose);
    }
    return matches[0];
  }
  var folder = parentFolder.createFolder(name);
  folder.setDescription('NIW_SYSTEM_RESOURCE;' + (ownerId === 'NIW_SYSTEM' ? 'OWNER=NIW' : 'SCHOOL_ID=' + ownerId) + ';PURPOSE=' + purpose);
  return folder;
}

function schoolProfileFromApprovedApplication_(application, school) {
  var source = application.school || {};
  var location = source.location || {};
  var leadership = application.schoolLeadership || {};
  var levels = Array.isArray(source.educationLevels) ? source.educationLevels : [];
  var now = new Date().toISOString();
  return {
    School_ID: school.School_ID,
    School_Code: school.School_Code,
    School_Name: source.schoolFullName || school.School_Full_Name,
    School_Motto: '',
    School_Category: source.schoolCategory || 'BASIC',
    Ownership_Type: source.ownershipType || '',
    Offers_Creche: levels.indexOf('CRECHE') !== -1,
    Offers_Nursery: levels.indexOf('NURSERY') !== -1,
    Offers_Kindergarten: levels.indexOf('KINDERGARTEN') !== -1,
    Offers_Primary: levels.indexOf('PRIMARY') !== -1,
    Offers_JHS: levels.indexOf('JUNIOR_HIGH') !== -1,
    Region: source.region || '',
    District: source.district || '',
    Community: source.community || '',
    Street_Address: source.physicalAddress || '',
    GhanaPostGPS: location.ghanaPostGpsAddress || '',
    GPS_Latitude: Number(location.latitude || 0),
    GPS_Longitude: Number(location.longitude || 0),
    School_Phone: source.schoolPhone || '',
    Alternate_Phone: '',
    Official_Email: source.schoolEmail || '',
    Headteacher_Name: leadership.headOfSchoolFullName || '',
    Headteacher_Position: leadership.headOfSchoolPosition || '',
    Headteacher_Phone: leadership.headOfSchoolPhone || '',
    Crest_Drive_File_ID: '',
    Crest_Updated_At: '',
    Registration_Application_ID: application.applicationId,
    School_Status: 'AWAITING_ADMIN_ACTIVATION',
    Created_At: now,
    Updated_At: now,
    Schema_Version: NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,
  };
}

function safeDriveName_(value) {
  var text = String(value || 'School').replace(/[\\/:*?"<>|#%{}~&]/g, ' ').replace(/\s+/g, ' ').trim();
  return text.substring(0, 90) || 'School';
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/StaffAttendanceAccessService.gs
 * SOURCE BLOB: aff6a11ff801da89791eeffa401a181d02b6015d
 * ============================================================================
 */

/**
 * Staff Attendance Access
 *
 * Resolves attendance scope from the authenticated staff identity and the
 * Class_Management_Assignments ledger. This endpoint is read-only: it does not
 * create or modify attendance records.
 */
function getSchoolStaffAttendanceContext_(params) {
  var uid = String(params.firebaseUid || '');
  var schoolId = String(params.schoolId || '');
  // Revalidate the UID against School_Users, Staff and the active school registry.
  var membership = getSchoolStaffMembership_({ firebaseUid: uid, schoolId: schoolId });
  if (membership.staffCategory !== 'TEACHING') {
    throw apiError_('ATTENDANCE_CLASS_MANAGER_REQUIRED', 'Learner attendance access is limited to assigned teaching staff.');
  }

  var central = getCentralRegistryContext_().spreadsheet;
  var directory = central.getSheetByName('School_Directory');
  var workspaces = central.getSheetByName('Workspace_Registry');
  var school = directory ? findCentralRecord_(directory, 'School_ID', schoolId) : null;
  var workspace = workspaces ? findCentralRecord_(workspaces, 'School_ID', schoolId) : null;
  if (!school || String(school.Account_Status) !== 'ACTIVE' || !workspace ||
      String(workspace.Provisioning_Status) !== 'SUCCEEDED' ||
      !String(workspace.Workbook_ID || '') ||
      String(workspace.Workbook_ID) !== String(school.Workbook_ID || '')) {
    throw apiError_('SCHOOL_WORKSPACE_UNAVAILABLE', 'The school workspace is not available.');
  }

  var ss = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  var staffSheet = ss.getSheetByName('Staff');
  var assignmentSheet = ss.getSheetByName('Class_Management_Assignments');
  var classSheet = ss.getSheetByName('Classes');
  var yearSheet = ss.getSheetByName('Academic_Years');
  var termSheet = ss.getSheetByName('Academic_Terms');
  if (!staffSheet || !assignmentSheet || !classSheet || !yearSheet || !termSheet) {
    throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING', 'The attendance access tables are unavailable.');
  }

  assertStaffAccessHeaders_(staffSheet, ['Staff_ID','School_ID','Full_Name','Staff_Status']);
  assertStaffAccessHeaders_(assignmentSheet, ['Management_Assignment_ID','School_ID','Staff_ID','Class_ID','Academic_Year_ID','Term_ID','Start_Date','End_Date','Assignment_Status']);
  assertStaffAccessHeaders_(classSheet, ['Class_ID','School_ID','Class_Name','Class_Status']);
  assertStaffAccessHeaders_(yearSheet, ['Academic_Year_ID','School_ID','Academic_Year_Name','Start_Date','End_Date','Academic_Year_Status']);
  assertStaffAccessHeaders_(termSheet, ['Term_ID','School_ID','Academic_Year_ID','Term_Name','Start_Date','End_Date','Term_Status']);

  function readRows(sheet) {
    var values = sheet.getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values[0].map(function (v) { return String(v || '').trim(); });
    return values.slice(1).filter(function (row) {
      return row.some(function (v) { return v !== '' && v !== null; });
    }).map(function (row) {
      var item = {};
      headers.forEach(function (header, index) { if (header) item[header] = row[index]; });
      return item;
    });
  }
  function dateValue(value) {
    if (!value) return '';
    if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
      return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    }
    var raw = String(value).trim();
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(raw)) return raw;
    var parsed = new Date(raw);
    return isNaN(parsed.getTime()) ? '' : Utilities.formatDate(parsed, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }

  var staff = readRows(staffSheet).filter(function (row) {
    return String(row.Staff_ID) === membership.staffId &&
      String(row.School_ID) === schoolId &&
      String(row.Staff_Status || '').toUpperCase() === 'ACTIVE';
  })[0];
  if (!staff) throw apiError_('STAFF_MEMBERSHIP_INACTIVE', 'The linked staff record is no longer active.');

  var classes = readRows(classSheet).filter(function (row) {
    return String(row.School_ID) === schoolId && String(row.Class_Status || '').toUpperCase() === 'ACTIVE';
  });
  var years = readRows(yearSheet).filter(function (row) {
    return String(row.School_ID) === schoolId && String(row.Academic_Year_Status || '').toUpperCase() === 'ACTIVE';
  });
  var terms = readRows(termSheet).filter(function (row) {
    return String(row.School_ID) === schoolId && String(row.Term_Status || '').toUpperCase() === 'ACTIVE';
  });
  var classMap = {}, yearMap = {}, termMap = {};
  classes.forEach(function (row) { classMap[String(row.Class_ID)] = row; });
  years.forEach(function (row) { yearMap[String(row.Academic_Year_ID)] = row; });
  terms.forEach(function (row) { termMap[String(row.Term_ID)] = row; });

  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var effective = [], upcoming = [];
  readRows(assignmentSheet).forEach(function (assignment) {
    if (String(assignment.School_ID) !== schoolId ||
        String(assignment.Staff_ID) !== membership.staffId ||
        String(assignment.Assignment_Status || '').toUpperCase() !== 'ACTIVE') return;

    var schoolClass = classMap[String(assignment.Class_ID)];
    var year = yearMap[String(assignment.Academic_Year_ID)];
    var term = assignment.Term_ID ? termMap[String(assignment.Term_ID)] : null;
    if (!schoolClass || !year || (assignment.Term_ID && (!term ||
        String(term.Academic_Year_ID) !== String(assignment.Academic_Year_ID)))) return;

    var starts = [dateValue(assignment.Start_Date), dateValue(year.Start_Date)];
    var ends = [dateValue(assignment.End_Date), dateValue(year.End_Date)];
    if (term) {
      starts.push(dateValue(term.Start_Date));
      ends.push(dateValue(term.End_Date));
    }
    starts = starts.filter(Boolean).sort();
    ends = ends.filter(Boolean).sort();
    var startDate = starts.length ? starts[starts.length - 1] : '';
    var endDate = ends.length ? ends[0] : '';
    if (endDate && endDate < today) return;

    var item = {
      assignmentId: String(assignment.Management_Assignment_ID),
      classId: String(schoolClass.Class_ID),
      className: String(schoolClass.Class_Name || ''),
      academicYearId: String(year.Academic_Year_ID),
      academicYearName: String(year.Academic_Year_Name || ''),
      termId: term ? String(term.Term_ID) : '',
      termName: term ? String(term.Term_Name || '') : 'All terms',
      startDate: startDate,
      endDate: endDate,
      effectiveFrom: startDate
    };
    if (!startDate || startDate <= today) effective.push(item);
    else upcoming.push(item);
  });

  effective.sort(function (a, b) {
    return a.className.localeCompare(b.className) ||
      a.academicYearName.localeCompare(b.academicYearName) ||
      a.termName.localeCompare(b.termName);
  });
  upcoming.sort(function (a, b) { return a.startDate.localeCompare(b.startDate); });

  return {
    staffId: membership.staffId,
    userId: membership.userId,
    staffName: String(staff.Full_Name || [staff.First_Name, staff.Middle_Name, staff.Last_Name].filter(Boolean).join(' ')),
    schoolId: schoolId,
    schoolCode: membership.schoolCode,
    schoolName: membership.schoolName,
    asOfDate: today,
    accessStatus: effective.length ? 'ACTIVE' : (upcoming.length ? 'UPCOMING' : 'NO_ACTIVE_CLASS_ASSIGNMENT'),
    effectiveClassAssignments: effective,
    upcomingClassAssignments: upcoming
  };
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/StaffDailyAttendanceService.gs
 * SOURCE BLOB: 32cae6de11efdd86bd5e43115c68934410f5528e
 * ============================================================================
 */

/**
 * Daily learner attendance register and staff submission workflow.
 *
 * Staff submissions are stored separately from Attendance_Records. They remain
 * PENDING until a future administrator review action approves them. Therefore
 * this service never writes unreviewed data into the official attendance ledger.
 */
function staffAttendanceDateText_(value) {
  if (!value) return '';
  if (Object.prototype.toString.call(value) === '[object Date]' && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, 'UTC', 'yyyy-MM-dd');
  }
  var raw = String(value).trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

function getSchoolStaffAttendanceRegister_(params) {
  var scope = getSchoolStaffAttendanceContext_({
    firebaseUid: params.firebaseUid,
    schoolId: params.schoolId
  });
  var assignmentId = String(params.assignmentId || '');
  var assignment = scope.effectiveClassAssignments.filter(function (item) {
    return item.assignmentId === assignmentId;
  })[0];
  if (!assignment) {
    throw apiError_('ATTENDANCE_ASSIGNMENT_NOT_EFFECTIVE',
      'This class responsibility is not currently effective for your staff account.');
  }

  var today = scope.asOfDate;
  var start = String(assignment.startDate || '');
  var end = String(assignment.endDate || '');
  if ((start && today < start) || (end && today > end)) {
    throw apiError_('ATTENDANCE_DATE_OUTSIDE_ASSIGNMENT',
      'The selected class responsibility is not effective today.');
  }

  var central = getCentralRegistryContext_().spreadsheet;
  var directory = central.getSheetByName('School_Directory');
  var workspaces = central.getSheetByName('Workspace_Registry');
  var school = directory ? findCentralRecord_(directory, 'School_ID', params.schoolId) : null;
  var workspace = workspaces ? findCentralRecord_(workspaces, 'School_ID', params.schoolId) : null;
  if (!school || !workspace || String(workspace.Workbook_ID) !== String(school.Workbook_ID) ||
      String(workspace.Provisioning_Status) !== 'SUCCEEDED') {
    throw apiError_('SCHOOL_WORKSPACE_UNAVAILABLE', 'The school workspace is not available.');
  }

  var ss = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  ensureSchoolWorkbookSchemaForRequest_(ss, String(params.schoolId));
  var learnerSheet = ss.getSheetByName('Learners');
  var historySheet = ss.getSheetByName('Learner_Class_History');
  if (!learnerSheet || !historySheet) {
    throw apiError_('SCHOOL_ACCESS_SCHEMA_MISSING', 'The learner register is unavailable.');
  }

  function rows(sheet) {
    var values = sheet.getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values[0].map(function (value) { return String(value || '').trim(); });
    var schoolIndex = headers.indexOf('School_ID');
    if (schoolIndex < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH',
      'A required learner worksheet has an invalid structure.');
    return values.slice(1).filter(function (row) {
      return String(row[schoolIndex] || '') === String(params.schoolId);
    }).map(function (row) {
      var item = {};
      headers.forEach(function (header, index) { if (header) item[header] = row[index]; });
      return item;
    });
  }
  function dateText(value) { return staffAttendanceDateText_(value); }

  var history = rows(historySheet).filter(function (item) {
    return String(item.Class_ID) === assignment.classId &&
      String(item.Status || 'ACTIVE').toUpperCase() === 'ACTIVE' &&
      dateText(item.Start_Date) <= today &&
      (!dateText(item.End_Date) || dateText(item.End_Date) >= today);
  });
  var historicalLearnerIds = {};
  history.forEach(function (item) { historicalLearnerIds[String(item.Learner_ID)] = true; });

  var learners = rows(learnerSheet).filter(function (item) {
    if (String(item.Learner_Status || '').toUpperCase() !== 'ACTIVE') return false;
    var currentClass = String(item.Current_Class_ID || '');
    return currentClass === assignment.classId || historicalLearnerIds[String(item.Learner_ID)] === true;
  }).map(function (item) {
    return {
      learnerId: String(item.Learner_ID || ''),
      admissionNumber: String(item.Admission_Number || ''),
      fullName: String(item.Full_Name ||
        [item.First_Name, item.Middle_Name, item.Last_Name].filter(Boolean).join(' ')).trim()
    };
  }).filter(function (item) { return item.learnerId && item.fullName; });

  learners.sort(function (a, b) { return a.fullName.localeCompare(b.fullName); });

  var termId = assignment.termId || '';
  var termName = assignment.termName || 'All terms';
  var attendanceBlockReason = '';
  if (!termId) {
    var terms = ss.getSheetByName('Academic_Terms');
    if (terms) {
      var termRows = rows(terms).filter(function (item) {
        return String(item.Academic_Year_ID) === assignment.academicYearId &&
          String(item.Term_Status || '').toUpperCase() === 'ACTIVE' &&
          dateText(item.Start_Date) <= today &&
          (!dateText(item.End_Date) || dateText(item.End_Date) >= today);
      });
      if (termRows.length > 1) {
        attendanceBlockReason = 'More than one active academic term covers today. The learner list is available, but attendance submission is paused until the school administrator corrects the academic calendar.';
      }
      if (termRows.length === 1) {
        termId = String(termRows[0].Term_ID || '');
        termName = String(termRows[0].Term_Name || termName);
      } else if (termRows.length === 0) {
        attendanceBlockReason = 'No active academic term covers today. The learner list is available, but attendance submission is paused until the school administrator verifies the academic calendar.';
      }
    }
  }

  var existingSubmission = null;
  var submissionSheet = ss.getSheetByName('Attendance_Submissions');
  if (submissionSheet && submissionSheet.getLastRow() > 1) {
    var submissionRows = submissionSheet.getDataRange().getValues();
    var submissionHeaders = submissionRows[0].map(function (value) { return String(value || '').trim(); });
    var submissionIndex = function (name) { return submissionHeaders.indexOf(name); };
    var existingRows = submissionRows.slice(1).filter(function (row) {
      return String(row[submissionIndex('School_ID')] || '') === String(params.schoolId) &&
        String(row[submissionIndex('Class_ID')] || '') === assignment.classId &&
        staffAttendanceDateText_(row[submissionIndex('Attendance_Date')]) === today &&
        String(row[submissionIndex('Session')] || '') === 'FULL_DAY' &&
        ['PENDING', 'APPROVED', 'RETURNED'].indexOf(String(row[submissionIndex('Submission_Status')] || '')) >= 0;
    });
    existingRows.sort(function (a, b) {
      var aStatus = String(a[submissionIndex('Submission_Status')] || '').toUpperCase();
      var bStatus = String(b[submissionIndex('Submission_Status')] || '').toUpperCase();
      var priority = function (status) { return status === 'PENDING' ? 3 : status === 'APPROVED' ? 2 : 1; };
      if (priority(aStatus) !== priority(bStatus)) return priority(bStatus) - priority(aStatus);
      return String(b[submissionIndex('Submitted_At')] || '').localeCompare(String(a[submissionIndex('Submitted_At')] || ''));
    });
    var existingRow = existingRows[0] || null;
    if (existingRow) {
      existingSubmission = {
        submissionId: String(existingRow[submissionIndex('Submission_ID')] || ''),
        submissionStatus: String(existingRow[submissionIndex('Submission_Status')] || ''),
        recordedCount: Number(existingRow[submissionIndex('Recorded_Count')] || 0),
        unrecordedCount: Number(existingRow[submissionIndex('Unrecorded_Count')] || 0),
        reviewNotes: String(existingRow[submissionIndex('Review_Notes')] || '')
      };
    }
  }

  if (!termId && !attendanceBlockReason) {
    attendanceBlockReason = 'An active academic term could not be verified. Attendance submission is paused until the school administrator verifies the academic calendar.';
  }

  return {
    schoolId: scope.schoolId,
    staffId: scope.staffId,
    staffName: scope.staffName,
    assignmentId: assignment.assignmentId,
    classId: assignment.classId,
    className: assignment.className,
    academicYearId: assignment.academicYearId,
    academicYearName: assignment.academicYearName,
    termId: termId,
    termName: termName,
    attendanceReady: Boolean(termId) && !attendanceBlockReason,
    attendanceBlockReason: attendanceBlockReason,
    attendanceDate: today,
    session: 'FULL_DAY',
    existingSubmission: existingSubmission,
    learners: learners
  };
}

function submitSchoolStaffAttendance_(params) {
  var scope = getSchoolStaffAttendanceContext_({
    firebaseUid: params.firebaseUid,
    schoolId: params.schoolId
  });
  var input = params.submission || {};
  var assignmentId = String(input.assignmentId || '');
  var assignment = scope.effectiveClassAssignments.filter(function (item) {
    return item.assignmentId === assignmentId;
  })[0];
  if (!assignment) {
    throw apiError_('ATTENDANCE_ASSIGNMENT_NOT_EFFECTIVE',
      'This class responsibility is not currently effective for your staff account.');
  }

  var entries = Array.isArray(input.entries) ? input.entries : [];
  if (!entries.length || entries.length > 500) {
    throw apiError_('ATTENDANCE_ENTRIES_REQUIRED',
      'Mark at least one learner before submitting attendance.');
  }
  var seen = {};
  entries.forEach(function (entry) {
    var learnerId = String(entry.learnerId || '');
    var status = String(entry.status || '').toUpperCase();
    if (!learnerId || seen[learnerId]) {
      throw apiError_('ATTENDANCE_DUPLICATE_LEARNER',
        'The attendance list contains a missing or duplicate learner.');
    }
    if (['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'].indexOf(status) < 0) {
      throw apiError_('INVALID_ATTENDANCE_STATUS',
        'Use Present, Late, Absent or Excused for marked learners.');
    }
    seen[learnerId] = true;
  });

  var register = getSchoolStaffAttendanceRegister_({
    firebaseUid: params.firebaseUid,
    schoolId: params.schoolId,
    assignmentId: assignmentId
  });
  if (register.existingSubmission && register.existingSubmission.submissionStatus !== 'RETURNED') {
    throw apiError_('ATTENDANCE_ALREADY_SUBMITTED',
      'Attendance for this class has already been submitted for today.');
  }
  if (!register.termId) {
    throw apiError_('ATTENDANCE_TERM_NOT_FOUND',
      'No active academic term covers today. Ask the school administrator to verify the academic calendar.');
  }
  var allowed = {};
  register.learners.forEach(function (item) { allowed[item.learnerId] = true; });
  entries.forEach(function (entry) {
    if (!allowed[String(entry.learnerId)]) {
      throw apiError_('ATTENDANCE_LEARNER_OUT_OF_SCOPE',
        'One or more learners do not belong to your currently assigned class.');
    }
    if (String(entry.reason || '').length > 500) {
      throw apiError_('ATTENDANCE_REASON_TOO_LONG',
        'An attendance note is too long. Keep notes within 500 characters.');
    }
  });

  var central = getCentralRegistryContext_().spreadsheet;
  var directory = central.getSheetByName('School_Directory');
  var workspaces = central.getSheetByName('Workspace_Registry');
  var school = directory ? findCentralRecord_(directory, 'School_ID', params.schoolId) : null;
  var workspace = workspaces ? findCentralRecord_(workspaces, 'School_ID', params.schoolId) : null;
  if (!school || !workspace || String(workspace.Workbook_ID) !== String(school.Workbook_ID) ||
      String(workspace.Provisioning_Status) !== 'SUCCEEDED') {
    throw apiError_('SCHOOL_WORKSPACE_UNAVAILABLE', 'The school workspace is not available.');
  }
  var ss = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  ensureSchoolWorkbookSchemaForRequest_(ss, String(params.schoolId));
  var submissions = ss.getSheetByName('Attendance_Submissions');
  var items = ss.getSheetByName('Attendance_Submission_Items');
  if (!submissions || !items) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE',
      'The attendance submission register is not available. Contact the school administrator.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var all = submissions.getDataRange().getValues();
    var headers = all[0].map(function (value) { return String(value || '').trim(); });
    var ix = function (name) { return headers.indexOf(name); };
    var duplicate = all.slice(1).some(function (row) {
      return String(row[ix('School_ID')] || '') === String(params.schoolId) &&
        String(row[ix('Class_ID')] || '') === register.classId &&
        staffAttendanceDateText_(row[ix('Attendance_Date')]) === register.attendanceDate &&
        String(row[ix('Session')] || '') === register.session &&
        ['PENDING', 'APPROVED'].indexOf(String(row[ix('Submission_Status')] || '')) >= 0;
    });
    if (duplicate) {
      throw apiError_('ATTENDANCE_ALREADY_SUBMITTED',
        'Attendance for this class has already been submitted for today.');
    }

    var now = new Date().toISOString();
    var submissionId = 'ATS-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase();
    var record = {
      Submission_ID: submissionId,
      School_ID: String(params.schoolId),
      Class_ID: register.classId,
      Academic_Year_ID: register.academicYearId,
      Term_ID: register.termId,
      Attendance_Date: register.attendanceDate,
      Session: register.session,
      Submission_Status: 'PENDING',
      Submitted_By: scope.staffId,
      Submitted_At: now,
      Reviewed_By: '',
      Reviewed_At: '',
      Review_Notes: '',
      Learner_Count: register.learners.length,
      Recorded_Count: entries.length,
      Unrecorded_Count: register.learners.length - entries.length,
      Created_At: now,
      Updated_At: now
    };
    var sh = submissions;
    var shHeaders = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });


    var itemHeaders = items.getRange(1, 1, 1, items.getLastColumn()).getDisplayValues()[0]
      .map(function (value) { return String(value || '').trim(); });
    var rowsToWrite = entries.map(function (entry) {
      var item = {
        Submission_Item_ID: 'ATI-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase(),
        School_ID: String(params.schoolId),
        Submission_ID: submissionId,
        Learner_ID: String(entry.learnerId),
        Attendance_Status: String(entry.status).toUpperCase(),
        Reason: String(entry.reason || '').trim(),
        Created_At: now
      };
      return itemHeaders.map(function (header) {
        return Object.prototype.hasOwnProperty.call(item, header) ? item[header] : '';
      });
    });
    if (rowsToWrite.length) {
      items.getRange(items.getLastRow() + 1, 1, rowsToWrite.length, itemHeaders.length).setValues(rowsToWrite);
    }

    var audit = ss.getSheetByName('School_Audit_Logs');
    if (audit && audit.getLastColumn() > 0) {
      var auditHeaders = audit.getRange(1, 1, 1, audit.getLastColumn()).getDisplayValues()[0]
        .map(function (value) { return String(value || '').trim(); });
      var auditRecord = {
        Log_ID: 'LOG-' + Utilities.getUuid().replace(/-/g, '').substring(0, 16).toUpperCase(),
        School_ID: String(params.schoolId),
        User_ID: scope.userId || '',
        Action: 'SUBMIT_ATTENDANCE',
        Module: 'ATTENDANCE',
        Entity_Type: 'ATTENDANCE_SUBMISSION',
        Entity_ID: submissionId,
        Timestamp: now,
        Change_Summary: 'Submitted ' + entries.length + ' marked learner records; ' +
          (register.learners.length - entries.length) + ' remain unrecorded.',
        Outcome: 'SUCCESS',
        Request_ID: ''
      };
      audit.appendRow(auditHeaders.map(function (header) {
        return Object.prototype.hasOwnProperty.call(auditRecord, header) ? auditRecord[header] : '';
      }));
    }

    // Commit marker is written last: incomplete item/audit writes never appear
    // as a valid PENDING submission in the staff register.
    sh.appendRow(shHeaders.map(function (header) {
      return Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
    }));

    return {
      submissionId: submissionId,
      submissionStatus: 'PENDING',
      learnerCount: register.learners.length,
      recordedCount: entries.length,
      unrecordedCount: register.learners.length - entries.length,
      submittedAt: now
    };
  } finally {
    lock.releaseLock();
  }
}


function getSchoolAttendanceReviewWorkspace_(params) {
  var context=getSchoolAcademicContext_(params), ss=context.spreadsheet;
  var names=['Attendance_Submissions','Attendance_Submission_Items','Classes','Staff','Learners'];
  var sheets={};
  names.forEach(function(name){sheets[name]=ss.getSheetByName(name);if(!sheets[name])throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','Attendance review worksheets are unavailable.');});
  function rows(sheet){var v=sheet.getDataRange().getValues(),h=v[0].map(function(x){return String(x||'').trim();});return v.slice(1).map(function(r){var o={};h.forEach(function(k,i){o[k]=r[i];});return o;}).filter(function(o){return String(o.School_ID||'')===String(context.schoolId);});}
  var classes={},staff={},learners={};
  rows(sheets.Classes).forEach(function(x){classes[String(x.Class_ID)]=String(x.Class_Name||'');});
  rows(sheets.Staff).forEach(function(x){staff[String(x.Staff_ID)]=String(x.Full_Name||'');});
  rows(sheets.Learners).forEach(function(x){learners[String(x.Learner_ID)]={name:String(x.Full_Name||[x.First_Name,x.Middle_Name,x.Last_Name].filter(Boolean).join(' ')),admissionNumber:String(x.Admission_Number||'')};});
  var items=rows(sheets.Attendance_Submission_Items);
  var submissions=rows(sheets.Attendance_Submissions).map(function(x){
    var id=String(x.Submission_ID||''), entries=items.filter(function(y){return String(y.Submission_ID)===id;});
    var counts={PRESENT:0,LATE:0,ABSENT:0,EXCUSED:0};
    entries.forEach(function(y){var s=String(y.Attendance_Status||'').toUpperCase();if(counts[s]!==undefined)counts[s]++;});
    return {submissionId:id,classId:String(x.Class_ID||''),className:classes[String(x.Class_ID)]||'Unknown class',academicYearId:String(x.Academic_Year_ID||''),termId:String(x.Term_ID||''),attendanceDate:staffAttendanceDateText_(x.Attendance_Date),session:String(x.Session||''),status:String(x.Submission_Status||'').toUpperCase(),submittedBy:String(x.Submitted_By||''),submittedByName:staff[String(x.Submitted_By)]||String(x.Submitted_By||'Unknown staff'),submittedAt:String(x.Submitted_At||''),reviewedBy:String(x.Reviewed_By||''),reviewedAt:String(x.Reviewed_At||''),reviewNotes:String(x.Review_Notes||''),learnerCount:Number(x.Learner_Count||0),recordedCount:Number(x.Recorded_Count||entries.length),unrecordedCount:Number(x.Unrecorded_Count||0),counts:counts};
  }).sort(function(a,b){return String(b.attendanceDate).localeCompare(String(a.attendanceDate))||String(b.submittedAt).localeCompare(String(a.submittedAt));});
  var selected=submissions.filter(function(x){return x.submissionId===String(params.submissionId||'');})[0]||null;
  if(selected)selected.entries=items.filter(function(x){return String(x.Submission_ID)===selected.submissionId;}).map(function(x){var l=learners[String(x.Learner_ID)]||{};return {learnerId:String(x.Learner_ID||''),fullName:l.name||'Learner record unavailable',admissionNumber:l.admissionNumber||'',status:String(x.Attendance_Status||'').toUpperCase(),reason:String(x.Reason||'')};}).sort(function(a,b){return a.fullName.localeCompare(b.fullName);});
  return {submissions:submissions,selected:selected,summary:{pending:submissions.filter(function(x){return x.status==='PENDING';}).length,approved:submissions.filter(function(x){return x.status==='APPROVED';}).length,returned:submissions.filter(function(x){return x.status==='RETURNED';}).length}};
}

function reviewSchoolStaffAttendanceSubmission_(params) {
  var context=getSchoolAcademicContext_(params), id=String(params.submissionId||''), decision=String(params.decision||'').toUpperCase(), reason=String(params.reason||'').trim();
  if(!id||['APPROVE','RETURN'].indexOf(decision)<0)throw apiError_('INVALID_ATTENDANCE_REVIEW','Select a valid submission and decision.');
  if(decision==='RETURN'&&(!reason||reason.length>1000))throw apiError_('ATTENDANCE_REVIEW_REASON_REQUIRED','A correction reason is required (maximum 1,000 characters).');
  var ss=context.spreadsheet, sh=ss.getSheetByName('Attendance_Submissions'), ih=ss.getSheetByName('Attendance_Submission_Items'), official=ss.getSheetByName('Attendance_Records');
  if(!sh||!ih||!official)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','Attendance review worksheets are unavailable.');
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    function data(sheet){var v=sheet.getDataRange().getValues(),h=v[0].map(function(x){return String(x||'').trim();});return {h:h,r:v.slice(1),ix:function(k){return h.indexOf(k);}};}
    var s=data(sh),it=data(ih),o=data(official),rowIndex=-1;
    for(var i=0;i<s.r.length;i++)if(String(s.r[i][s.ix('School_ID')])===String(context.schoolId)&&String(s.r[i][s.ix('Submission_ID')])===id){rowIndex=i;break;}
    if(rowIndex<0)throw apiError_('ATTENDANCE_SUBMISSION_NOT_FOUND','Submission not found in this school.');
    var row=s.r[rowIndex];if(String(row[s.ix('Submission_Status')]).toUpperCase()!=='PENDING')throw apiError_('ATTENDANCE_SUBMISSION_ALREADY_REVIEWED','This submission has already been reviewed. Refresh the register.');
    var entries=it.r.filter(function(x){return String(x[it.ix('School_ID')])===String(context.schoolId)&&String(x[it.ix('Submission_ID')])===id;});
    if(!entries.length)throw apiError_('ATTENDANCE_SUBMISSION_EMPTY','There are no marked learners to review.');
    var now=new Date().toISOString(), reviewer=String(context.membership.userId||context.membership.email||params.firebaseUid||''), target=rowIndex+2;
    if(decision==='APPROVE'){
      var date=staffAttendanceDateText_(row[s.ix('Attendance_Date')]), classId=String(row[s.ix('Class_ID')]), session=String(row[s.ix('Session')]);
      var duplicate=o.r.some(function(x){return String(x[o.ix('School_ID')])===String(context.schoolId)&&String(x[o.ix('Class_ID')])===classId&&staffAttendanceDateText_(x[o.ix('Attendance_Date')])===date&&String(x[o.ix('Session')])===session;});
      if(duplicate)throw apiError_('ATTENDANCE_OFFICIAL_RECORD_CONFLICT','Official attendance already exists for this class, date and session. Nothing was changed.');
      var ls=ss.getSheetByName('Learners');if(!ls)throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE','Learner register is unavailable.');
      var lv=ls.getDataRange().getValues(),lh=lv[0].map(function(x){return String(x||'').trim();}),allowed={};
      lv.slice(1).forEach(function(x){if(String(x[lh.indexOf('School_ID')])===String(context.schoolId)&&String(x[lh.indexOf('Learner_Status')]).toUpperCase()==='ACTIVE')allowed[String(x[lh.indexOf('Learner_ID')])]=true;});
      var seen={},rowsToWrite=entries.map(function(x){
        var learnerId=String(x[it.ix('Learner_ID')]),status=String(x[it.ix('Attendance_Status')]).toUpperCase();
        if(!allowed[learnerId]||seen[learnerId]||['PRESENT','LATE','ABSENT','EXCUSED'].indexOf(status)<0)throw apiError_('ATTENDANCE_SUBMISSION_DATA_INVALID','The submission contains an invalid, duplicate or inactive learner.');
        seen[learnerId]=true;
        var record={Attendance_ID:'ATR-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase(),School_ID:String(context.schoolId),Learner_ID:learnerId,Class_ID:classId,Academic_Year_ID:String(row[s.ix('Academic_Year_ID')]),Term_ID:String(row[s.ix('Term_ID')]),Attendance_Date:date,Session:session,Attendance_Status:status,Reason:String(x[it.ix('Reason')]||''),Recorded_By:String(row[s.ix('Submitted_By')]),Recorded_At:String(row[s.ix('Submitted_At')]||now),Updated_At:now,Entry_Revision:1,Supersedes_Attendance_ID:''};
        return o.h.map(function(h){return Object.prototype.hasOwnProperty.call(record,h)?record[h]:'';});
      });
      var start=official.getLastRow()+1;
      try{
        official.getRange(start,1,rowsToWrite.length,o.h.length).setValues(rowsToWrite);
        sh.getRange(target,s.ix('Submission_Status')+1).setValue('APPROVED');
        sh.getRange(target,s.ix('Reviewed_By')+1).setValue(reviewer);
        sh.getRange(target,s.ix('Reviewed_At')+1).setValue(now);
        sh.getRange(target,s.ix('Review_Notes')+1).setValue(reason||'Approved for official attendance reporting.');
        if(s.ix('Updated_At')>=0)sh.getRange(target,s.ix('Updated_At')+1).setValue(now);
        var audit=ss.getSheetByName('School_Audit_Logs');
        if(audit&&audit.getLastColumn()>0){
          var ah=audit.getRange(1,1,1,audit.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim();});
          var log={Log_ID:'LOG-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase(),School_ID:String(context.schoolId),User_ID:reviewer,Action:'APPROVE_ATTENDANCE',Module:'ATTENDANCE',Entity_Type:'ATTENDANCE_SUBMISSION',Entity_ID:id,Timestamp:now,Change_Summary:'Approved '+rowsToWrite.length+' learner attendance entries for '+date+'.',Outcome:'SUCCESS',Request_ID:''};
          audit.appendRow(ah.map(function(h){return Object.prototype.hasOwnProperty.call(log,h)?log[h]:'';}));
        }
      }catch(error){
        if(official.getLastRow()>=start)official.deleteRows(start,official.getLastRow()-start+1);
        sh.getRange(target,s.ix('Submission_Status')+1).setValue('PENDING');
        sh.getRange(target,s.ix('Reviewed_By')+1).setValue('');
        sh.getRange(target,s.ix('Reviewed_At')+1).setValue('');
        sh.getRange(target,s.ix('Review_Notes')+1).setValue('');
        throw error;
      }
      return {submissionId:id,status:'APPROVED',officialRecordsCreated:rowsToWrite.length,reviewedAt:now};
    }
    sh.getRange(target,s.ix('Submission_Status')+1).setValue('RETURNED');sh.getRange(target,s.ix('Reviewed_By')+1).setValue(reviewer);sh.getRange(target,s.ix('Reviewed_At')+1).setValue(now);sh.getRange(target,s.ix('Review_Notes')+1).setValue(reason);if(s.ix('Updated_At')>=0)sh.getRange(target,s.ix('Updated_At')+1).setValue(now);
    var auditSheet=ss.getSheetByName('School_Audit_Logs');
    if(auditSheet&&auditSheet.getLastColumn()>0){var auditHeaders=auditSheet.getRange(1,1,1,auditSheet.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim();});var auditRecord={Log_ID:'LOG-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase(),School_ID:String(context.schoolId),User_ID:reviewer,Action:'RETURN_ATTENDANCE',Module:'ATTENDANCE',Entity_Type:'ATTENDANCE_SUBMISSION',Entity_ID:id,Timestamp:now,Change_Summary:'Returned attendance submission for correction: '+reason,Outcome:'SUCCESS',Request_ID:''};auditSheet.appendRow(auditHeaders.map(function(h){return Object.prototype.hasOwnProperty.call(auditRecord,h)?auditRecord[h]:'';}));}
    return {submissionId:id,status:'RETURNED',reviewedAt:now};
  }finally{lock.releaseLock();}
}




/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/StaffManagementService.gs
 * SOURCE BLOB: 1a1ff0c2f2cbc4f53ecdced3cbed67295c82f627
 * ============================================================================
 */

/**
 * Staff register, employment profiles, status history and teacher assignments.
 * Staff_ID is permanent. Teaching staff are mirrored into Teachers using the
 * same ID as Teacher_ID so existing academic assignment/report references stay stable.
 */
function staffAssignmentIsEffective_(assignment, classMap, yearMap, termMap, currentDate) {
  var type = String(assignment.Assignment_Type || (assignment.Subject_ID ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER')).toUpperCase();
  if (['SUBJECT_TEACHER', 'ROTATIONAL_TEACHER'].indexOf(type) < 0 ||
      String(assignment.Assignment_Status || '').toUpperCase() !== 'ACTIVE') return false;
  var schoolClass = classMap[String(assignment.Class_ID)] || null;
  var year = yearMap[String(assignment.Academic_Year_ID)] || null;
  var term = assignment.Term_ID ? (termMap[String(assignment.Term_ID)] || null) : null;
  if (!schoolClass || String(schoolClass.Class_Status).toUpperCase() !== 'ACTIVE' ||
      !year || String(year.Academic_Year_Status).toUpperCase() !== 'ACTIVE') return false;
  if (assignment.Term_ID && (!term || String(term.Term_Status).toUpperCase() !== 'ACTIVE' ||
      String(term.Academic_Year_ID) !== String(assignment.Academic_Year_ID))) return false;
  var startDates = [assignment.Start_Date, term && term.Start_Date, year.Start_Date].filter(Boolean).map(String).sort();
  var endDates = [assignment.End_Date, term && term.End_Date, year.End_Date].filter(Boolean).map(String).sort();
  var start = startDates.length ? startDates[startDates.length - 1] : '';
  var end = endDates.length ? endDates[0] : '';
  return (!start || start <= currentDate) && (!end || end >= currentDate);
}

function staffClassManagementAssignmentIsDisplayable_(assignment, classMap, yearMap, termMap, currentDate) {
  var schoolClass = classMap[String(assignment.Class_ID)] || null;
  var year = yearMap[String(assignment.Academic_Year_ID)] || null;
  var term = assignment.Term_ID ? (termMap[String(assignment.Term_ID)] || null) : null;
  if (!schoolClass || String(schoolClass.Class_Status).toUpperCase() !== 'ACTIVE' ||
      !year || String(year.Academic_Year_Status).toUpperCase() !== 'ACTIVE' ||
      String(assignment.Assignment_Status || '').toUpperCase() !== 'ACTIVE') return false;
  if (assignment.Term_ID && (!term || String(term.Term_Status).toUpperCase() !== 'ACTIVE' ||
      String(term.Academic_Year_ID) !== String(assignment.Academic_Year_ID))) return false;
  var endDates = [assignment.End_Date, term && term.End_Date, year.End_Date].filter(Boolean).map(String).sort();
  var end = endDates.length ? endDates[0] : '';
  // Future assignments remain visible to administrators before their start date.
  // Active academic records and end dates still bound display eligibility.
  return (!end || end >= currentDate);
}

function staffClassManagementAssignmentIsEffective_(assignment, classMap, yearMap, termMap, currentDate) {
  if (!staffClassManagementAssignmentIsDisplayable_(assignment, classMap, yearMap, termMap, currentDate)) return false;
  var year = yearMap[String(assignment.Academic_Year_ID)] || null;
  var term = assignment.Term_ID ? (termMap[String(assignment.Term_ID)] || null) : null;
  var starts = [assignment.Start_Date, term && term.Start_Date, year && year.Start_Date].filter(Boolean).map(String).sort();
  var ends = [assignment.End_Date, term && term.End_Date, year && year.End_Date].filter(Boolean).map(String).sort();
  var start = starts.length ? starts[starts.length - 1] : '';
  var end = ends.length ? ends[0] : '';
  return (!start || start <= currentDate) && (!end || end >= currentDate);
}

function getSchoolStaffWorkspace_(params) {
  var context = getSchoolAcademicContext_(params);
  var migrated = staffMigrateLegacyTeachers_(context);
  var migratedClassManagement = staffMigrateLegacyClassManagementAssignments_(context);
  var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID');
  var classManagementAssignments = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
  var teachingClassSelections = readAcademicRows_(context.spreadsheet, 'Staff_Teaching_Class_Selections', context.schoolId);
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
  var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
  var classSubjects = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId);
  var assignments = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId);
  var history = staffReadRows_(context.spreadsheet, 'Staff_Status_History', context.schoolId, 'Status_History_ID');
  var schoolUsers = staffReadRows_(context.spreadsheet, 'School_Users', context.schoolId, 'User_ID');
  var schoolUserMap = {};
  schoolUsers.forEach(function (user) {
    var userRecord = {
      name: [String(user.First_Name || '').trim(), String(user.Last_Name || '').trim()].filter(Boolean).join(' '),
      email: String(user.Email_Address || '').trim()
    };
    [user.User_ID, user.Firebase_UID, user.Email_Address].forEach(function (key) {
      if (key) schoolUserMap[String(key)] = userRecord;
    });
  });
  history = history.map(function (item) {
    var changedBy = String(item.Changed_By || '').trim();
    var actor = schoolUserMap[changedBy] || null;
    var display = actor ? (actor.name || actor.email || changedBy) : (changedBy || 'Not recorded');
    return Object.assign({}, item, {
      Changed_By_Display: display,
      Changed_By_Email: actor ? actor.email : (/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(changedBy) ? changedBy : '')
    });
  });
  var classMap = {}, subjectMap = {}, yearMap = {}, termMap = {}, staffMap = {};
  classes.forEach(function (x) { classMap[String(x.Class_ID)] = x; });
  subjects.forEach(function (x) { subjectMap[String(x.Subject_ID)] = x; });
  years.forEach(function (x) { yearMap[String(x.Academic_Year_ID)] = x; });
  terms.forEach(function (x) { termMap[String(x.Term_ID)] = x; });
  staff.forEach(function (x) { staffMap[String(x.Staff_ID)] = x; if (x.Teacher_ID) staffMap[String(x.Teacher_ID)] = x; });
  assignments = assignments.map(function (x) {
    return Object.assign({}, x, {
      Staff_Name: staffMap[String(x.Teacher_ID)] ? staffMap[String(x.Teacher_ID)].Full_Name : '',
      Class_Name: classMap[String(x.Class_ID)] ? classMap[String(x.Class_ID)].Class_Name : '',
      Subject_Name: subjectMap[String(x.Subject_ID)] ? subjectMap[String(x.Subject_ID)].Subject_Name : '',
      Academic_Year_Name: yearMap[String(x.Academic_Year_ID)] ? yearMap[String(x.Academic_Year_ID)].Academic_Year_Name : '',
      Term_Name: termMap[String(x.Term_ID)] ? termMap[String(x.Term_ID)].Term_Name : '',
      Assignment_Type: String(x.Assignment_Type || (x.Subject_ID ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER')).toUpperCase(),
      Assignment_Scope: x.Term_ID ? 'TERM' : 'ACADEMIC_YEAR'
    });
  });
  assignments.sort(function (a, b) { return String(a.Staff_Name).localeCompare(String(b.Staff_Name)); });
  classManagementAssignments = classManagementAssignments.map(function (x) {
    return Object.assign({}, x, {
      Staff_Name: staffMap[String(x.Staff_ID)] ? staffMap[String(x.Staff_ID)].Full_Name : '',
      Class_Name: classMap[String(x.Class_ID)] ? classMap[String(x.Class_ID)].Class_Name : '',
      Academic_Year_Name: yearMap[String(x.Academic_Year_ID)] ? yearMap[String(x.Academic_Year_ID)].Academic_Year_Name : '',
      Term_Name: termMap[String(x.Term_ID)] ? termMap[String(x.Term_ID)].Term_Name : ''
    });
  });
  classManagementAssignments.sort(function (a, b) { return String(a.Staff_Name).localeCompare(String(b.Staff_Name)); });
  var currentDate = new Date().toISOString().slice(0, 10);
  teachingClassSelections = teachingClassSelections.map(function (x) {
    return Object.assign({}, x, {
      Class_Name: classMap[String(x.Class_ID)] ? classMap[String(x.Class_ID)].Class_Name : '',
      Academic_Year_Name: yearMap[String(x.Academic_Year_ID)] ? yearMap[String(x.Academic_Year_ID)].Academic_Year_Name : '',
      Term_Name: termMap[String(x.Term_ID)] ? termMap[String(x.Term_ID)].Term_Name : ''
    });
  });
  staff = staff.map(function (x) {
    x.Role = staffRoleForDisplay_(x.Role, x.Staff_Category);
    var managerRecords = classManagementAssignments.filter(function (a) {
      return String(a.Staff_ID) === String(x.Staff_ID) &&
        String(x.Staff_Status).toUpperCase() === 'ACTIVE' &&
        staffClassManagementAssignmentIsDisplayable_(a, classMap, yearMap, termMap, currentDate);
    });
    var managerClasses = managerRecords.map(function (a) { return a.Class_Name; }).filter(Boolean).filter(function (v, i, arr) { return arr.indexOf(v) === i; });
    // A current assignment followed by a future, non-overlapping assignment is
    // a valid administrative schedule, not a conflict.
    var managerConflict = managerRecords.some(function (a, i) {
      return managerRecords.slice(i + 1).some(function (b) {
        return String(a.Start_Date || '') <= String(b.End_Date || '9999-12-31') &&
          String(b.Start_Date || '') <= String(a.End_Date || '9999-12-31');
      });
    });
    x.Class_Manager_Class = managerConflict ? 'Review conflicting assignments' : managerClasses.join(', ');
    x.Class_Manager_Classes = x.Class_Manager_Class;
    var managerStates = managerRecords.map(function (a) {
      return String(a.Start_Date || '') > currentDate ? 'SCHEDULED' : 'ACTIVE';
    }).filter(function (v, i, arr) { return arr.indexOf(v) === i; });
    x.Class_Manager_Status = managerStates.join(' / ');
    x.Class_Manager_Academic_Year = managerRecords.length === 1 ? (managerRecords[0].Academic_Year_Name || '') : '';
    x.Class_Manager_Term = managerRecords.length === 1 ? (managerRecords[0].Term_Name || 'All Terms') : '';
    x.Class_Manager_Start_Date = managerRecords.length === 1 ? String(managerRecords[0].Start_Date || '') : '';
    x.Class_Manager_End_Date = managerRecords.length === 1 ? String(managerRecords[0].End_Date || '') : '';
    x.Class_Manager_Responsibility_Period = managerRecords.map(function (manager) {
      return [manager.Academic_Year_Name || '', manager.Term_Name || 'All Terms',
        manager.Start_Date && manager.End_Date ? manager.Start_Date + ' to ' + manager.End_Date : ''].filter(Boolean).join(' · ');
    }).filter(Boolean).join('; ');

    var confirmedTeachingClasses = assignments.filter(function (a) {
      return String(x.Staff_Status).toUpperCase() === 'ACTIVE' &&
        String(a.Teacher_ID) === String(x.Teacher_ID || x.Staff_ID) &&
        staffAssignmentIsEffective_(a, classMap, yearMap, termMap, currentDate);
    }).map(function (a) { return a.Class_Name; }).filter(Boolean);
    var preliminaryTeachingClasses = teachingClassSelections.filter(function (selection) {
      return String(selection.Staff_ID) === String(x.Staff_ID) &&
        String(selection.Selection_Status || 'ACTIVE').toUpperCase() === 'ACTIVE';
    }).map(function (selection) { return selection.Class_Name; }).filter(Boolean);
    var teachingClasses = confirmedTeachingClasses.concat(preliminaryTeachingClasses).filter(function (v, i, arr) { return v && arr.indexOf(v) === i; });
    x.Teaching_Classes = teachingClasses.join(', ');
    var teachingPeriods = teachingClassSelections.filter(function (selection) { return String(selection.Staff_ID) === String(x.Staff_ID) && String(selection.Selection_Status || 'ACTIVE').toUpperCase() === 'ACTIVE'; }).map(function (selection) { return [selection.Academic_Year_Name, selection.Term_Name || 'All Terms', selection.Start_Date && selection.End_Date ? selection.Start_Date + ' to ' + selection.End_Date : ''].filter(Boolean).join(' · '); }).filter(Boolean);
    x.Teaching_Responsibility_Period = teachingPeriods.filter(function (v, i, arr) { return arr.indexOf(v) === i; }).join('; ');
    x.Assigned_Classes = x.Teaching_Classes;
    return x;
  });
  staff.sort(function (a, b) { return String(a.Full_Name).localeCompare(String(b.Full_Name)); });
  return {
    staff: staff,
    classes: classes.filter(function (x) { return String(x.Class_Status).toUpperCase() === 'ACTIVE'; }),
    subjects: subjects.filter(function (x) { return String(x.Subject_Status).toUpperCase() === 'ACTIVE'; }),
    academicYears: years.filter(function (x) { return String(x.Academic_Year_Status).toUpperCase() === 'ACTIVE'; }),
    academicTerms: terms.filter(function (x) { return String(x.Term_Status).toUpperCase() === 'ACTIVE'; }),
    classSubjects: classSubjects.filter(function (x) { return String(x.Status).toUpperCase() === 'ACTIVE'; }).map(function (x) {
      return Object.assign({}, x, {
        Class_Name: classMap[String(x.Class_ID)] ? classMap[String(x.Class_ID)].Class_Name : '',
        Subject_Name: subjectMap[String(x.Subject_ID)] ? subjectMap[String(x.Subject_ID)].Subject_Name : '',
        Academic_Year_Name: yearMap[String(x.Academic_Year_ID)] ? yearMap[String(x.Academic_Year_ID)].Academic_Year_Name : ''
      });
    }),
    assignments: assignments,
    teachingClassSelections: teachingClassSelections,
    classManagementAssignments: classManagementAssignments,
    statusHistory: history,
    migration: {
      legacyTeachers: migrated,
      legacyClassManagementAssignments: migratedClassManagement.migrated,
      unmappedLegacyClassManagementAssignments: migratedClassManagement.unmapped
    },
    summary: {
      total: staff.length,
      activeTeachers: staff.filter(function (x) { return x.Staff_Category === 'TEACHING' && x.Staff_Status === 'ACTIVE'; }).length,
      nonTeachingStaff: staff.filter(function (x) { return x.Staff_Category === 'NON_TEACHING' && x.Staff_Status === 'ACTIVE'; }).length,
      onLeave: staff.filter(function (x) { return x.Staff_Status === 'ON_LEAVE'; }).length,
      inactive: staff.filter(function (x) { return x.Staff_Status === 'INACTIVE'; }).length,
      former: staff.filter(function (x) { return x.Staff_Status === 'FORMER'; }).length,
      suspended: staff.filter(function (x) { return x.Staff_Status === 'SUSPENDED'; }).length
    },
    migratedLegacyTeachers: migrated
  };
}

function createSchoolStaff_(params) {
  var input = params.staff || {};
  var first = staffText_(input.firstName, 80, 'Enter the staff member’s first name.');
  var middle = staffText_(input.middleName, 80, '');
  var last = staffText_(input.lastName, 80, 'Enter the staff member’s last name.');
  var category = staffText_(input.category, 30, 'Select a staff category.').toUpperCase();
  var role = staffRole_(input.role);
  if (category !== 'TEACHING' && category !== 'NON_TEACHING') throw apiError_('INVALID_STAFF_CATEGORY', 'Choose Teaching or Non-teaching staff.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var existing = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID');
    var email = staffEmail_(input.email);
    if (email && existing.some(function (x) { return String(x.Email_Address || '').toLowerCase() === email; })) {
      throw apiError_('DUPLICATE_STAFF_EMAIL', 'A staff record already uses this email address. Check the existing register before adding another record.');
    }
    var now = new Date().toISOString();
    var id = academicId_('STAFF');
    var record = {
      Staff_ID: id, School_ID: context.schoolId, First_Name: first, Middle_Name: middle, Last_Name: last,
      Full_Name: [first, middle, last].filter(Boolean).join(' '), Staff_Category: category, Role: role,
      Department: staffText_(input.department, 100, ''), Phone_Number: staffText_(input.phone, 40, ''),
      Email_Address: email, Residential_Address: staffText_(input.address, 300, ''),
      Highest_Qualification: staffText_(input.highestQualification, 120, ''),
      Professional_Qualification: staffText_(input.professionalQualification, 160, ''),
      Specialisation: staffText_(input.specialisation, 160, ''), Employment_Type: staffText_(input.employmentType, 50, ''),
      Employment_Start_Date: staffDate_(input.employmentStartDate, 'Enter a valid employment start date.'),
      Employment_End_Date: staffDate_(input.employmentEndDate, 'Enter a valid employment end date.'),
      Staff_Status: 'ACTIVE', Teacher_ID: category === 'TEACHING' ? id : '',
      Created_At: now, Updated_At: now
    };
    if (record.Employment_Start_Date && record.Employment_End_Date && record.Employment_End_Date < record.Employment_Start_Date) {
      throw apiError_('INVALID_EMPLOYMENT_DATES', 'The employment end date must be on or after the start date.');
    }

    // Validate the optional initial class-management responsibility before the
    // first workbook write. It remains a separate ledger record linked by Staff_ID.
    var managerInput = params.classManagement || null;
    var managerCandidate = null;
    var teachingSelectionCandidates = staffPrepareTeachingClassSelections_(context, id, params.teachingClasses || null, record, params.firebaseUid);
    if (managerInput && managerInput.enabled) {
      if (category !== 'TEACHING') throw apiError_('STAFF_NOT_ASSIGNABLE', 'Only teaching staff can be assigned as a class manager.');
      managerCandidate = staffPrepareClassManagementAssignment_(context, {
        staffId: id, classId: managerInput.classId, academicYearId: managerInput.academicYearId,
        termId: managerInput.termId, startDate: managerInput.startDate, endDate: managerInput.endDate,
        firebaseUid: params.firebaseUid
      }, null, record);
      var existingManagers = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
      if (existingManagers.some(function (item) { return staffClassManagementConflicts_(managerCandidate, item, context); })) {
        throw apiError_('CLASS_MANAGER_CONFLICT', 'This staff member already manages another class, or this class already has a manager, during an overlapping period.');
      }
    }

    try {
      staffAppendRecord_(context.spreadsheet, 'Staff', record);
      if (category === 'TEACHING') staffSyncTeacher_(context.spreadsheet, record);
      if (managerCandidate) staffAppendClassManagementRecord_(context, managerCandidate);
      teachingSelectionCandidates.forEach(function (selection) { staffAppendRecord_(context.spreadsheet, 'Staff_Teaching_Class_Selections', selection); });
      writeAcademicAudit_(context, managerCandidate ? 'CREATE_STAFF_WITH_CLASS_MANAGER' : 'CREATE_STAFF',
        'STAFF', 'STAFF', id, 'Registered ' + record.Full_Name + ' as ' + category.toLowerCase() +
        ' staff.' + (managerCandidate ? ' Initial class-management responsibility assigned to class ' + managerCandidate.Class_ID +
        ' for ' + managerCandidate.Academic_Year_ID + (managerCandidate.Term_ID ? ' / ' + managerCandidate.Term_ID : ' / All Terms') + '.' : '') +
        (teachingSelectionCandidates.length ? ' Preliminary teaching classes selected: ' + teachingSelectionCandidates.map(function (x) { return x.Class_ID; }).join(', ') + '.' : ''));
    } catch (error) {
      // Delete by the newly generated IDs even if a sheet write failed before
      // returning its row number. This makes partial writes recoverable too.
      teachingSelectionCandidates.forEach(function (selection) { staffDeleteRow_(context.spreadsheet, 'Staff_Teaching_Class_Selections', 'Selection_ID', selection.Selection_ID, context.schoolId); });
      if (managerCandidate) staffDeleteRow_(context.spreadsheet, 'Class_Management_Assignments', 'Management_Assignment_ID', managerCandidate.Management_Assignment_ID, context.schoolId);
      if (category === 'TEACHING') staffDeleteRow_(context.spreadsheet, 'Teachers', 'Teacher_ID', id, context.schoolId);
      staffDeleteRow_(context.spreadsheet, 'Staff', 'Staff_ID', id, context.schoolId);
      throw error;
    }
    return record;
  } finally { lock.releaseLock(); }
}

function updateSchoolStaff_(params) {
  var id = staffText_(params.staffId, 100, 'A valid Staff ID is required.');
  var input = params.staff || {};
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Staff');
    var found = staffFindRow_(sheet, 'Staff_ID', id, context.schoolId);
    if (!found) throw apiError_('STAFF_NOT_FOUND', 'The staff record could not be found in this school.');
    var before = found.values.slice(), record = staffObject_(found.headers, before);
    var allowed = {
      firstName: ['First_Name', 80], middleName: ['Middle_Name', 80], lastName: ['Last_Name', 80],
      role: ['Role', 100], department: ['Department', 100], phone: ['Phone_Number', 40],
      address: ['Residential_Address', 300], highestQualification: ['Highest_Qualification', 120],
      professionalQualification: ['Professional_Qualification', 160], specialisation: ['Specialisation', 160],
      employmentType: ['Employment_Type', 50]
    };
    Object.keys(allowed).forEach(function (key) {
      if (Object.prototype.hasOwnProperty.call(input, key)) record[allowed[key][0]] = staffText_(input[key], allowed[key][1], '');
    });
    if (Object.prototype.hasOwnProperty.call(input, 'role')) record.Role = staffRole_(input.role);
    if (Object.prototype.hasOwnProperty.call(input, 'email')) record.Email_Address = staffEmail_(input.email);
    if (Object.prototype.hasOwnProperty.call(input, 'employmentStartDate')) record.Employment_Start_Date = staffDate_(input.employmentStartDate, 'Enter a valid employment start date.');
    if (Object.prototype.hasOwnProperty.call(input, 'employmentEndDate')) record.Employment_End_Date = staffDate_(input.employmentEndDate, 'Enter a valid employment end date.');
    record.Full_Name = [record.First_Name, record.Middle_Name, record.Last_Name].filter(Boolean).join(' ');
    if (!record.First_Name || !record.Last_Name || !record.Role) throw apiError_('INVALID_STAFF_PROFILE', 'First name, last name and role are required.');
    if (record.Employment_Start_Date && record.Employment_End_Date && record.Employment_End_Date < record.Employment_Start_Date) throw apiError_('INVALID_EMPLOYMENT_DATES', 'The employment end date must be on or after the start date.');
    var all = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID');
    if (record.Email_Address && all.some(function (x) { return x.Staff_ID !== id && String(x.Email_Address || '').toLowerCase() === record.Email_Address; })) throw apiError_('DUPLICATE_STAFF_EMAIL', 'Another staff record already uses this email address.');
    record.Updated_At = new Date().toISOString();
    staffWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      if (record.Staff_Category === 'TEACHING') staffSyncTeacher_(context.spreadsheet, record);
      writeAcademicAudit_(context, 'UPDATE_STAFF', 'STAFF', 'STAFF', id, 'Updated staff profile ' + id + '.');
    } catch (error) {
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      if (record.Staff_Category === 'TEACHING') staffSyncTeacher_(context.spreadsheet, staffObject_(found.headers, before));
      throw error;
    }
    return record;
  } finally { lock.releaseLock(); }
}


function updateSchoolStaffTeachingSelections_(params) {
  var staffId = staffText_(params.staffId, 100, 'Select a staff member.');
  var input = params.teachingClasses || {};
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID').find(function (x) { return String(x.Staff_ID) === staffId; });
    if (!staff) throw apiError_('STAFF_NOT_FOUND', 'The staff record could not be found in this school.');
    if (String(staff.Staff_Category).toUpperCase() !== 'TEACHING') throw apiError_('STAFF_NOT_ASSIGNABLE', 'Only teaching staff can have preliminary teaching classes.');
    var sheet = context.spreadsheet.getSheetByName('Staff_Teaching_Class_Selections');
    var headers = staffHeaders_(sheet), values = sheet.getDataRange().getValues();
    var staffIndex = headers.indexOf('Staff_ID'), schoolIndex = headers.indexOf('School_ID'), statusIndex = headers.indexOf('Selection_Status'), selectionIndex = headers.indexOf('Selection_ID');
    if (staffIndex < 0 || schoolIndex < 0 || statusIndex < 0 || selectionIndex < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The preliminary teaching class worksheet has an incompatible structure.');
    var snapshots = [], now = new Date().toISOString();
    var requestedIds = Array.isArray(input.selectionIds) ? input.selectionIds.map(String) : [];
    var foundIds = [];
    for (var i = 1; i < values.length; i++) {
      var rowId = String(values[i][selectionIndex] || '');
      if (String(values[i][schoolIndex] || '') === String(context.schoolId) && String(values[i][staffIndex] || '') === staffId && String(values[i][statusIndex] || 'ACTIVE').toUpperCase() === 'ACTIVE' && requestedIds.indexOf(rowId) >= 0) {
        snapshots.push({rowNumber:i+1,values:values[i].slice()}); foundIds.push(rowId);
      }
    }
    if (foundIds.length !== requestedIds.length) throw apiError_('TEACHING_SELECTION_NOT_FOUND', 'One or more preliminary teaching class records are no longer active. Refresh the staff profile and try again.');
    var created = [];
    try {
      snapshots.forEach(function (snapshot) {
        var record = staffObject_(headers, snapshot.values);
        record.Selection_Status = 'ENDED'; record.Updated_At = now;
        staffWriteRecord_(sheet, snapshot.rowNumber, headers, record);
      });
      var prepared = staffPrepareTeachingClassSelections_(context, staffId, input, staff, params.firebaseUid);
      prepared.forEach(function (record) { staffAppendRecord_(context.spreadsheet, 'Staff_Teaching_Class_Selections', record); created.push(record.Selection_ID); });
      writeAcademicAudit_(context, 'UPDATE_STAFF_TEACHING_CLASSES', 'STAFF', 'STAFF', staffId, 'Updated preliminary teaching class selections for staff member ' + staffId + '.');
      return {staffId:staffId, selections:prepared, endedCount:snapshots.length};
    } catch (error) {
      created.forEach(function (id) { staffDeleteRow_(context.spreadsheet, 'Staff_Teaching_Class_Selections', 'Selection_ID', id, context.schoolId); });
      snapshots.forEach(function (snapshot) { sheet.getRange(snapshot.rowNumber,1,1,headers.length).setValues([snapshot.values]); });
      throw error;
    }
  } finally { lock.releaseLock(); }
}

function updateSchoolStaffStatus_(params) {
  var id = staffText_(params.staffId, 100, 'A valid Staff ID is required.');
  var nextStatus = staffText_(params.status, 30, 'Select a staff status.').toUpperCase();
  var effectiveDate = staffDate_(params.effectiveDate || new Date().toISOString().slice(0, 10), 'Enter a valid effective date.');
  var reason = staffText_(params.reason, 300, 'Provide a reason for the status change.');
  if (['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'SUSPENDED', 'FORMER'].indexOf(nextStatus) < 0) throw apiError_('INVALID_STAFF_STATUS', 'Choose Active, On leave, Suspended, Inactive or Former staff.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Staff'), found = staffFindRow_(sheet, 'Staff_ID', id, context.schoolId);
    if (!found) throw apiError_('STAFF_NOT_FOUND', 'The staff record could not be found in this school.');
    var before = found.values.slice(), record = staffObject_(found.headers, before);
    var previous = String(record.Staff_Status || 'ACTIVE').toUpperCase();
    if (previous === 'FORMER' && nextStatus === 'ACTIVE') {
      throw apiError_('STAFF_REHIRE_REQUIRED', 'Former staff cannot be reactivated through a status change. Use a formal rehire process to preserve the previous employment period.');
    }
    if (previous === nextStatus) throw apiError_('STAFF_STATUS_UNCHANGED', 'The staff member already has this status.');
    record.Staff_Status = nextStatus;
    if (nextStatus === 'FORMER' && !record.Employment_End_Date) record.Employment_End_Date = effectiveDate;
    record.Updated_At = new Date().toISOString();
    staffWriteRecord_(sheet, found.rowNumber, found.headers, record);
    var history = {
      Status_History_ID: academicId_('STH'), School_ID: context.schoolId, Staff_ID: id,
      Previous_Status: previous, New_Status: nextStatus, Effective_Date: effectiveDate,
      Reason: reason, Changed_By: context.membership.userId || '', Created_At: new Date().toISOString()
    };
    var historyRow = 0, assignmentSnapshots = [], assignmentRestorationConflicts = [];
    var classManagementSnapshots = [], classManagementRestorationConflicts = [];
    try {
      historyRow = staffAppendRecord_(context.spreadsheet, 'Staff_Status_History', history);
      if (record.Staff_Category === 'TEACHING') {
        assignmentSnapshots = staffAdjustAssignmentsForStatus_(context, id, previous, nextStatus, effectiveDate, reason);
        assignmentRestorationConflicts = assignmentSnapshots.restorationConflicts || [];
        classManagementSnapshots = staffAdjustClassManagementForStatus_(context, id, previous, nextStatus, effectiveDate, reason);
        classManagementRestorationConflicts = classManagementSnapshots.restorationConflicts || [];
        staffSyncTeacher_(context.spreadsheet, record);
      }
      writeAcademicAudit_(context, 'CHANGE_STAFF_STATUS', 'STAFF', 'STAFF', id, 'Changed ' + record.Full_Name + ' from ' + previous + ' to ' + nextStatus + '. Reason: ' + reason);
    } catch (error) {
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      staffRestoreAssignmentSnapshots_(context.spreadsheet, assignmentSnapshots);
      staffRestoreClassManagementSnapshots_(context.spreadsheet, classManagementSnapshots);
      if (historyRow) staffDeleteRow_(context.spreadsheet, 'Staff_Status_History', 'Status_History_ID', history.Status_History_ID, context.schoolId);
      if (record.Staff_Category === 'TEACHING') staffSyncTeacher_(context.spreadsheet, staffObject_(found.headers, before));
      throw error;
    }
    return { staff: record, history: history, assignmentRestorationConflicts: assignmentRestorationConflicts,
      classManagementRestorationConflicts: classManagementRestorationConflicts };
  } finally { lock.releaseLock(); }
}

function createSchoolStaffAssignment_(params) {
  var result = createSchoolStaffAssignments_({
    staffId: params.staffId,
    assignments: [{
      assignmentType: params.assignmentType || (params.subjectId ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER'),
      classId: params.classId, subjectId: params.subjectId,
      academicYearId: params.academicYearId, termId: params.termId,
      startDate: params.startDate, endDate: params.endDate,
      sharedGroupId: params.sharedGroupId
    }]
  });
  return result.assignments[0];
}

function staffSubjectAppliesToClass_(configuredLevels, classLevel) {
  var selected = String(classLevel || '').trim().toUpperCase();
  var applicable = String(configuredLevels || '').split(/[;,|]/).map(function (value) {
    return value.trim().toUpperCase();
  }).filter(Boolean);
  if (!applicable.length || applicable.indexOf('GENERAL') >= 0) return true;
  return applicable.indexOf(selected) >= 0;
}

/**
 * Direct teaching assignment writes are disabled. All new assignments must
 * pass through a saved teacher draft and the explicit batch confirmation action.
 */
function createSchoolStaffAssignments_(params) {
  throw apiError_('TEACHING_DRAFT_REQUIRED',
    'Teaching allocations must be saved as a teacher draft and confirmed as one complete batch.');
}

function staffPrepareTeachingDraftItems_(context, staff, inputs, existingAssignments, checkExistingConflicts) {
  if (!Array.isArray(inputs) || inputs.length > 60) {
    throw apiError_('INVALID_ASSIGNMENT_BATCH', 'A teaching draft may contain up to 60 class-subject allocations.');
  }
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
  var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
  var offerings = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId);
  var prepared = [], now = new Date().toISOString();
  inputs.forEach(function (input, index) {
    var rowNumber = index + 1;
    var type = staffText_(input.assignmentType || input.Assignment_Type, 30, 'Select an assignment type.').toUpperCase();
    var classId = staffText_(input.classId || input.Class_ID, 100, 'Select a class.');
    var yearId = staffText_(input.academicYearId || input.Academic_Year_ID, 100, 'Select an academic year.');
    var termId = String(input.termId || input.Term_ID || '').trim();
    var subjectId = staffText_(input.subjectId || input.Subject_ID, 100, 'Select a subject.');
    if (['SUBJECT_TEACHER','ROTATIONAL_TEACHER'].indexOf(type) < 0) {
      throw apiError_('INVALID_ASSIGNMENT_TYPE', 'Allocation ' + rowNumber + ': choose Subject Teacher or Rotational Teacher.');
    }
    var cls = classes.find(function (x) {
      return String(x.Class_ID) === classId && String(x.Class_Status).toUpperCase() === 'ACTIVE';
    });
    var year = years.find(function (x) {
      return String(x.Academic_Year_ID) === yearId && String(x.Academic_Year_Status).toUpperCase() === 'ACTIVE';
    });
    if (!cls) throw apiError_('CLASS_NOT_FOUND', 'Allocation ' + rowNumber + ': select an active class belonging to this school.');
    if (!year) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'Allocation ' + rowNumber + ': select an active academic year.');
    var term = null;
    if (termId) {
      term = terms.find(function (x) {
        return String(x.Term_ID) === termId && String(x.Academic_Year_ID) === yearId &&
          String(x.Term_Status).toUpperCase() === 'ACTIVE';
      });
      if (!term) throw apiError_('TERM_NOT_FOUND', 'Allocation ' + rowNumber + ': select an active term within the chosen academic year.');
    }
    var subject = subjects.find(function (x) {
      return String(x.Subject_ID) === subjectId && String(x.Subject_Status).toUpperCase() === 'ACTIVE';
    });
    if (!subject) throw apiError_('SUBJECT_NOT_FOUND', 'Allocation ' + rowNumber + ': select an active subject.');
    if (!staffSubjectAppliesToClass_(subject.Applicable_Education_Levels || subject.Education_Level, cls.Education_Level)) {
      throw apiError_('SUBJECT_LEVEL_MISMATCH', 'Allocation ' + rowNumber + ': the subject is not configured for this class level.');
    }
    var offered = offerings.some(function (x) {
      return String(x.Class_ID) === classId && String(x.Subject_ID) === subjectId &&
        String(x.Academic_Year_ID) === yearId && String(x.Status).toUpperCase() === 'ACTIVE' &&
        (!termId ? !String(x.Term_ID || '') : (!String(x.Term_ID || '') || String(x.Term_ID) === termId));
    });
    if (!offered) {
      throw apiError_('SUBJECT_NOT_OFFERED', 'Allocation ' + rowNumber + ': this subject is not actively offered to the selected class for this academic period.');
    }
    var periodStart = String((term && term.Start_Date) || year.Start_Date || '');
    var periodEnd = String((term && term.End_Date) || year.End_Date || '');
    var startDate = staffDate_(input.startDate || input.Start_Date || periodStart,
      'Allocation ' + rowNumber + ': enter a valid start date.');
    var endDate = staffDate_(input.endDate || input.End_Date || '',
      'Allocation ' + rowNumber + ': enter a valid end date.');
    if (!periodStart || !periodEnd || startDate < periodStart || startDate > periodEnd ||
        (endDate && (endDate < startDate || endDate > periodEnd))) {
      throw apiError_('ASSIGNMENT_OUTSIDE_ACADEMIC_PERIOD', 'Allocation ' + rowNumber + ': assignment dates must fall within the selected academic period.');
    }
    var sharedGroupId = staffText_(input.sharedGroupId || input.Shared_Group_ID, 100, '');
    var candidate = {
      School_ID: context.schoolId,
      Teacher_ID: staff.Teacher_ID || staff.Staff_ID,
      Class_ID: classId,
      Subject_ID: subjectId,
      Assignment_Type: type,
      Academic_Year_ID: yearId,
      Term_ID: termId,
      Start_Date: startDate,
      End_Date: endDate,
      Shared_Group_ID: sharedGroupId,
      Assignment_Status: 'ACTIVE'
    };
    var conflictPool = prepared.concat(checkExistingConflicts ? (existingAssignments || []) : []);
    if (sharedGroupId) {
      var invalidGroupReuse = conflictPool.some(function (other) {
        return String(other.Shared_Group_ID || '') === sharedGroupId && (
          String(other.Class_ID) !== classId || String(other.Subject_ID || '') !== subjectId ||
          String(other.Academic_Year_ID) !== yearId || String(other.Term_ID || '') !== termId ||
          String(other.Start_Date || '') !== startDate || String(other.End_Date || '') !== endDate ||
          String(other.Teacher_ID) === String(candidate.Teacher_ID)
        );
      });
      if (invalidGroupReuse) {
        throw apiError_('INVALID_SHARED_ASSIGNMENT_GROUP', 'A shared group must identify different teachers allocated to the same class, subject and academic period with matching dates.');
      }
    }
    var conflict = conflictPool.some(function (other) {
      if (String(other.Assignment_Status || '').toUpperCase() !== 'ACTIVE') return false;
      var otherYear = years.find(function (x) { return String(x.Academic_Year_ID) === String(other.Academic_Year_ID); }) || year;
      var otherTerm = terms.find(function (x) { return String(x.Term_ID) === String(other.Term_ID); }) || null;
      return staffAssignmentConflicts_(candidate, other, otherYear, otherTerm);
    });
    if (conflict) {
      throw apiError_('STAFF_ASSIGNMENT_CONFLICT', 'Allocation ' + rowNumber + ': this class-subject allocation conflicts with an active or another draft allocation.');
    }
    prepared.push(candidate);
  });
  return prepared;
}

function staffGetTeachingAllocationDraftRecord_(context, staffId) {
  var drafts = staffReadRows_(context.spreadsheet, 'Teacher_Assignment_Drafts', context.schoolId, 'Draft_ID')
    .filter(function (x) {
      return String(x.Staff_ID) === String(staffId) && String(x.Draft_Status).toUpperCase() === 'DRAFT';
    });
  if (drafts.length > 1) {
    throw apiError_('DUPLICATE_TEACHING_DRAFT', 'More than one open teaching draft exists for this staff member. Contact the school administrator before editing.');
  }
  if (!drafts.length) return { draft: null, items: [] };
  var draft = drafts[0];
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
  var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
  var classMap = {}, subjectMap = {}, yearMap = {}, termMap = {};
  classes.forEach(function (x) { classMap[String(x.Class_ID)] = x; });
  subjects.forEach(function (x) { subjectMap[String(x.Subject_ID)] = x; });
  years.forEach(function (x) { yearMap[String(x.Academic_Year_ID)] = x; });
  terms.forEach(function (x) { termMap[String(x.Term_ID)] = x; });
  var items = staffReadRows_(context.spreadsheet, 'Teacher_Assignment_Draft_Items', context.schoolId, 'Draft_Item_ID')
    .filter(function (x) {
      return String(x.Draft_ID) === String(draft.Draft_ID) && String(x.Item_Status).toUpperCase() === 'ACTIVE';
    }).map(function (x) {
      return Object.assign({}, x, {
        Class_Name: classMap[String(x.Class_ID)] ? classMap[String(x.Class_ID)].Class_Name : '',
        Subject_Name: subjectMap[String(x.Subject_ID)] ? subjectMap[String(x.Subject_ID)].Subject_Name : '',
        Academic_Year_Name: yearMap[String(x.Academic_Year_ID)] ? yearMap[String(x.Academic_Year_ID)].Academic_Year_Name : '',
        Term_Name: termMap[String(x.Term_ID)] ? termMap[String(x.Term_ID)].Term_Name : ''
      });
    });
  return { draft: draft, items: items };
}

function getSchoolTeachingAllocationDraft_(params) {
  var staffId = staffText_(params.staffId, 100, 'Select a teaching staff member.');
  var context = getSchoolAcademicContext_(params);
  var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID')
    .find(function (x) { return String(x.Staff_ID) === staffId; });
  if (!staff || String(staff.Staff_Category).toUpperCase() !== 'TEACHING') {
    throw apiError_('STAFF_NOT_FOUND', 'The selected teaching staff member was not found.');
  }
  return staffGetTeachingAllocationDraftRecord_(context, staffId);
}

function saveSchoolTeachingAllocationDraft_(params) {
  var staffId = staffText_(params.staffId, 100, 'Select a teaching staff member.');
  var inputs = Array.isArray(params.assignments) ? params.assignments : [];
  if (inputs.length > 60) throw apiError_('INVALID_ASSIGNMENT_BATCH', 'A teaching draft may contain up to 60 class-subject allocations.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  var appendedItems = [], replacedSnapshots = [], headerSnapshot = null, createdHeaderId = '';
  try {
    var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID')
      .find(function (x) { return String(x.Staff_ID) === staffId; });
    if (!staff) throw apiError_('STAFF_NOT_FOUND', 'The selected staff member was not found.');
    if (String(staff.Staff_Category).toUpperCase() !== 'TEACHING' || String(staff.Staff_Status).toUpperCase() !== 'ACTIVE') {
      throw apiError_('STAFF_NOT_ASSIGNABLE', 'Only active teaching staff can have a teaching allocation draft.');
    }
    var prepared = staffPrepareTeachingDraftItems_(context, staff, inputs, [], false);
    var drafts = staffReadRows_(context.spreadsheet, 'Teacher_Assignment_Drafts', context.schoolId, 'Draft_ID')
      .filter(function (x) { return String(x.Staff_ID) === staffId && String(x.Draft_Status).toUpperCase() === 'DRAFT'; });
    if (drafts.length > 1) throw apiError_('DUPLICATE_TEACHING_DRAFT', 'More than one open teaching draft exists for this staff member.');
    var existing = drafts[0] || null;
    var expectedVersion = Number(params.expectedVersion || 0);
    if (existing && Number(existing.Draft_Version || 0) !== expectedVersion) {
      throw apiError_('TEACHING_DRAFT_VERSION_CONFLICT', 'This teaching draft has changed since it was loaded. Reload the draft before saving again.');
    }
    if (!existing && expectedVersion !== 0) {
      throw apiError_('TEACHING_DRAFT_NOT_FOUND', 'The teaching draft no longer exists. Reload the staff member before saving.');
    }
    if (!existing && !prepared.length) throw apiError_('EMPTY_TEACHING_DRAFT', 'Add at least one class and subject before saving a teaching draft.');
    var now = new Date().toISOString(), actor = String(context.membership.userId || params.firebaseUid || 'SCHOOL_ADMIN');
    var headerSheet = context.spreadsheet.getSheetByName('Teacher_Assignment_Drafts');
    var header = existing ? Object.assign({}, existing) : {
      Draft_ID: academicId_('TAD'), School_ID: context.schoolId, Staff_ID: staffId,
      Draft_Status: 'DRAFT', Draft_Version: 0, Created_By: actor, Created_At: now,
      Confirmed_By: '', Confirmed_At: '', Confirmed_Batch_ID: '', Confirmed_Count: 0
    };
    if (existing) {
      var headerFound = staffFindRow_(headerSheet, 'Draft_ID', existing.Draft_ID, context.schoolId);
      if (!headerFound) throw apiError_('TEACHING_DRAFT_NOT_FOUND', 'The teaching draft could not be found.');
      headerSnapshot = { id: existing.Draft_ID, values: headerFound.values.slice() };
    } else {
      createdHeaderId = header.Draft_ID;
    }
    var itemSheet = context.spreadsheet.getSheetByName('Teacher_Assignment_Draft_Items');
    var currentItems = staffReadRows_(context.spreadsheet, 'Teacher_Assignment_Draft_Items', context.schoolId, 'Draft_Item_ID')
      .filter(function (x) {
        return String(x.Draft_ID) === String(header.Draft_ID) && String(x.Item_Status).toUpperCase() === 'ACTIVE';
      });
    currentItems.forEach(function (item) {
      var found = staffFindRow_(itemSheet, 'Draft_Item_ID', item.Draft_Item_ID, context.schoolId);
      if (!found) throw apiError_('TEACHING_DRAFT_ITEM_NOT_FOUND', 'A saved draft item could not be found.');
      replacedSnapshots.push({ id: item.Draft_Item_ID, values: found.values.slice() });
      item.Item_Status = 'REPLACED';
      item.Updated_By = actor;
      item.Updated_At = now;
      item.Replaced_At = now;
      staffWriteRecord_(itemSheet, found.rowNumber, found.headers, item);
    });
    prepared.forEach(function (item) {
      var record = {
        Draft_Item_ID: academicId_('TADI'), School_ID: context.schoolId, Draft_ID: header.Draft_ID,
        Class_ID: item.Class_ID, Subject_ID: item.Subject_ID, Assignment_Type: item.Assignment_Type,
        Academic_Year_ID: item.Academic_Year_ID, Term_ID: item.Term_ID, Start_Date: item.Start_Date,
        End_Date: item.End_Date, Shared_Group_ID: item.Shared_Group_ID, Item_Status: 'ACTIVE',
        Created_By: actor, Created_At: now, Updated_By: actor, Updated_At: now,
        Replaced_By: '', Replaced_At: '', Confirmed_Assignment_ID: ''
      };
      appendedItems.push(record.Draft_Item_ID);
      staffAppendRecord_(context.spreadsheet, 'Teacher_Assignment_Draft_Items', record);
    });
    header.Draft_Version = Number(header.Draft_Version || 0) + 1;
    header.Updated_By = actor;
    header.Updated_At = now;
    if (existing) {
      var updateFound = staffFindRow_(headerSheet, 'Draft_ID', header.Draft_ID, context.schoolId);
      staffWriteRecord_(headerSheet, updateFound.rowNumber, updateFound.headers, header);
    } else {
      staffAppendRecord_(context.spreadsheet, 'Teacher_Assignment_Drafts', header);
    }
    writeAcademicAudit_(context, 'SAVE_TEACHING_ALLOCATION_DRAFT', 'STAFF', 'TEACHING_ALLOCATION_DRAFT',
      header.Draft_ID, 'Saved teaching allocation draft version ' + header.Draft_Version + ' for staff ' + staffId + '.');
    return staffGetTeachingAllocationDraftRecord_(context, staffId);
  } catch (error) {
    appendedItems.slice().reverse().forEach(function (id) {
      try { staffDeleteRow_(context.spreadsheet, 'Teacher_Assignment_Draft_Items', 'Draft_Item_ID', id, context.schoolId); } catch (ignore) {}
    });
    replacedSnapshots.forEach(function (snapshot) {
      try {
        var found = staffFindRow_(context.spreadsheet.getSheetByName('Teacher_Assignment_Draft_Items'), 'Draft_Item_ID', snapshot.id, context.schoolId);
        if (found) staffWriteRecord_(context.spreadsheet.getSheetByName('Teacher_Assignment_Draft_Items'), found.rowNumber, found.headers, staffObject_(found.headers, snapshot.values));
      } catch (ignore) {}
    });
    if (createdHeaderId) {
      try { staffDeleteRow_(context.spreadsheet, 'Teacher_Assignment_Drafts', 'Draft_ID', createdHeaderId, context.schoolId); } catch (ignore) {}
    } else if (headerSnapshot) {
      try {
        var headerFound = staffFindRow_(context.spreadsheet.getSheetByName('Teacher_Assignment_Drafts'), 'Draft_ID', headerSnapshot.id, context.schoolId);
        if (headerFound) staffWriteRecord_(context.spreadsheet.getSheetByName('Teacher_Assignment_Drafts'), headerFound.rowNumber, headerFound.headers, staffObject_(headerFound.headers, headerSnapshot.values));
      } catch (ignore) {}
    }
    throw error;
  } finally { lock.releaseLock(); }
}

function confirmSchoolTeachingAllocationDraft_(params) {
  var draftId = staffText_(params.draftId, 100, 'Select a saved teaching draft.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  var createdAssignments = [], itemSnapshots = [], headerSnapshot = null;
  try {
    var draftSheet = context.spreadsheet.getSheetByName('Teacher_Assignment_Drafts');
    var foundDraft = staffFindRow_(draftSheet, 'Draft_ID', draftId, context.schoolId);
    if (!foundDraft) throw apiError_('TEACHING_DRAFT_NOT_FOUND', 'The saved teaching draft could not be found.');
    var header = staffObject_(foundDraft.headers, foundDraft.values);
    if (String(header.Draft_Status).toUpperCase() !== 'DRAFT') {
      throw apiError_('TEACHING_DRAFT_NOT_CONFIRMABLE', 'Only an open teaching draft can be confirmed.');
    }
    if (Number(header.Draft_Version || 0) !== Number(params.expectedVersion || 0)) {
      throw apiError_('TEACHING_DRAFT_VERSION_CONFLICT', 'This teaching draft has changed. Reload it before confirmation.');
    }
    var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID')
      .find(function (x) { return String(x.Staff_ID) === String(header.Staff_ID); });
    if (!staff || String(staff.Staff_Category).toUpperCase() !== 'TEACHING' || String(staff.Staff_Status).toUpperCase() !== 'ACTIVE') {
      throw apiError_('STAFF_NOT_ASSIGNABLE', 'Only active teaching staff can receive confirmed teaching assignments.');
    }
    var items = staffReadRows_(context.spreadsheet, 'Teacher_Assignment_Draft_Items', context.schoolId, 'Draft_Item_ID')
      .filter(function (x) {
        return String(x.Draft_ID) === draftId && String(x.Item_Status).toUpperCase() === 'ACTIVE';
      });
    if (!items.length) throw apiError_('EMPTY_TEACHING_DRAFT', 'Add at least one class and subject before confirming this draft.');
    var existing = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId);
    var prepared = staffPrepareTeachingDraftItems_(context, staff, items, existing, true);
    var now = new Date().toISOString(), actor = String(context.membership.userId || params.firebaseUid || 'SCHOOL_ADMIN');
    var batchId = academicId_('TAB');
    var assignments = prepared.map(function (item) {
      return {
        Assignment_ID: academicId_('TAS'), School_ID: context.schoolId,
        Teacher_ID: staff.Teacher_ID || staff.Staff_ID, Class_ID: item.Class_ID,
        Subject_ID: item.Subject_ID, Assignment_Type: item.Assignment_Type,
        Academic_Year_ID: item.Academic_Year_ID, Term_ID: item.Term_ID,
        Start_Date: item.Start_Date, End_Date: item.End_Date, Shared_Group_ID: item.Shared_Group_ID,
        Assignment_Status: 'ACTIVE', Assigned_By: actor, Created_At: now
      };
    });
    // The complete batch is validated before the first workbook write.
    // All staff, class, subject, offering, date and conflict checks complete before the first write.
    assignments.forEach(function (record) {
      createdAssignments.push(record);
      staffAppendRecord_(context.spreadsheet, 'Teacher_Assignments', record);
    });
    headerSnapshot = foundDraft.values.slice();
    header.Draft_Status = 'CONFIRMED';
    header.Draft_Version = Number(header.Draft_Version || 0) + 1;
    header.Updated_By = actor;
    header.Updated_At = now;
    header.Confirmed_By = actor;
    header.Confirmed_At = now;
    header.Confirmed_Batch_ID = batchId;
    header.Confirmed_Count = assignments.length;
    staffWriteRecord_(draftSheet, foundDraft.rowNumber, foundDraft.headers, header);
    var itemSheet = context.spreadsheet.getSheetByName('Teacher_Assignment_Draft_Items');
    items.forEach(function (item, index) {
      var foundItem = staffFindRow_(itemSheet, 'Draft_Item_ID', item.Draft_Item_ID, context.schoolId);
      if (!foundItem) throw apiError_('TEACHING_DRAFT_ITEM_NOT_FOUND', 'A saved teaching draft item could not be found.');
      itemSnapshots.push({ id: item.Draft_Item_ID, values: foundItem.values.slice() });
      item.Item_Status = 'CONFIRMED';
      item.Updated_By = actor;
      item.Updated_At = now;
      item.Confirmed_Assignment_ID = assignments[index].Assignment_ID;
      staffWriteRecord_(itemSheet, foundItem.rowNumber, foundItem.headers, item);
    });
    writeAcademicAudit_(context, 'CONFIRM_TEACHING_ALLOCATION_DRAFT', 'STAFF', 'TEACHING_ASSIGNMENT_BATCH',
      batchId, 'Confirmed ' + assignments.length + ' teaching allocation(s) for staff ' + staff.Staff_ID + '.');
    return { draft: header, assignments: assignments, createdCount: assignments.length };
  } catch (error) {
    createdAssignments.slice().reverse().forEach(function (record) {
      try { staffDeleteRow_(context.spreadsheet, 'Teacher_Assignments', 'Assignment_ID', record.Assignment_ID, context.schoolId); } catch (ignore) {}
    });
    itemSnapshots.forEach(function (snapshot) {
      try {
        var itemSheet = context.spreadsheet.getSheetByName('Teacher_Assignment_Draft_Items');
        var foundItem = staffFindRow_(itemSheet, 'Draft_Item_ID', snapshot.id, context.schoolId);
        if (foundItem) staffWriteRecord_(itemSheet, foundItem.rowNumber, foundItem.headers, staffObject_(foundItem.headers, snapshot.values));
      } catch (ignore) {}
    });
    if (headerSnapshot) {
      try {
        var currentDraft = staffFindRow_(draftSheet, 'Draft_ID', draftId, context.schoolId);
        if (currentDraft) staffWriteRecord_(draftSheet, currentDraft.rowNumber, currentDraft.headers, staffObject_(currentDraft.headers, headerSnapshot));
      } catch (ignore) {}
    }
    throw error;
  } finally { lock.releaseLock(); }
}

function staffAssignmentConflicts_(candidate, other, year, term) {
  if (String(other.Assignment_Status || '').toUpperCase() !== 'ACTIVE') return false;
  if (String(other.Academic_Year_ID) !== String(candidate.Academic_Year_ID) ||
      String(other.Class_ID) !== String(candidate.Class_ID)) return false;
  var candidateSubject = String(candidate.Subject_ID || ''), otherSubject = String(other.Subject_ID || '');
  var candidateType = String(candidate.Assignment_Type || (candidate.Subject_ID ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER')).toUpperCase();
  var otherType = String(other.Assignment_Type || (other.Subject_ID ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER')).toUpperCase();
  var conflicts = false;
  if (candidateType === 'CLASS_TEACHER' || otherType === 'CLASS_TEACHER') {
    if (candidateType !== 'CLASS_TEACHER' || otherType !== 'CLASS_TEACHER') return false;
    // One primary class teacher for any overlapping class period.
    conflicts = true;
  } else {
    if (candidateSubject !== otherSubject) return false;
    if (String(other.Teacher_ID) === String(candidate.Teacher_ID)) {
      conflicts = true;
    } else {
      var candidateGroup = String(candidate.Shared_Group_ID || '').trim();
      var otherGroup = String(other.Shared_Group_ID || '').trim();
      // Shared teaching is opt-in: both allocations must carry the same explicit group ID.
      conflicts = !candidateGroup || !otherGroup || candidateGroup !== otherGroup;
    }
  }
  if (!conflicts) return false;
  var otherTerm = String(other.Term_ID || '');
  var candidateTerm = String(candidate.Term_ID || '');
  if (otherTerm && candidateTerm && otherTerm !== candidateTerm) return false;
  var otherStart = String(other.Start_Date || year.Start_Date || '');
  var otherEnd = String(other.End_Date || year.End_Date || '');
  var candidateStart = String(candidate.Start_Date || year.Start_Date || '');
  var candidateEnd = String(candidate.End_Date || (term && term.End_Date) || year.End_Date || '');
  return candidateStart <= otherEnd && otherStart <= candidateEnd;
}

/**
 * Resolve a teacher's effective assignment before a teacher-facing academic action.
 * The caller must supply a context created from the authenticated teacher session;
 * never accept School_ID or workbook IDs directly from the browser.
 */
function assertTeacherAssignmentAccess_(context, params) {
  function deny(message) {
    var error = apiError_('TEACHER_ASSIGNMENT_ACCESS_DENIED', message);
    error.statusCode = 403;
    throw error;
  }
  if (!context || !context.spreadsheet || !context.schoolId) deny('The teacher workspace could not be verified.');
  var teacherId = staffText_(params.teacherId, 100, 'A valid teacher identity is required.');
  var classId = staffText_(params.classId, 100, 'A class is required.');
  var yearId = staffText_(params.academicYearId, 100, 'An academic year is required.');
  var termId = String(params.termId || '').trim();
  var subjectId = String(params.subjectId || '').trim();
  var accessDate = staffDate_(params.accessDate || new Date().toISOString().slice(0, 10), 'A valid access date is required.');
  var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID').find(function (record) {
    return String(record.Staff_ID) === teacherId || String(record.Teacher_ID || '') === teacherId;
  });
  if (!staff || String(staff.Staff_Category).toUpperCase() !== 'TEACHING' || String(staff.Staff_Status).toUpperCase() !== 'ACTIVE') {
    deny('This teacher account is not active for academic access.');
  }
  var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (record) {
    return String(record.Academic_Year_ID) === yearId && String(record.Academic_Year_Status).toUpperCase() === 'ACTIVE';
  });
  if (!year) deny('The selected academic year is not active for teacher access.');
  if ((year.Start_Date && accessDate < String(year.Start_Date)) || (year.End_Date && accessDate > String(year.End_Date))) {
    deny('The requested date falls outside the active academic year.');
  }
  var term = null;
  if (termId) {
    term = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId).find(function (record) {
      return String(record.Term_ID) === termId && String(record.Academic_Year_ID) === yearId && String(record.Term_Status).toUpperCase() === 'ACTIVE';
    });
    if (!term) deny('The selected term is not active within this academic year.');
    if ((term.Start_Date && accessDate < String(term.Start_Date)) || (term.End_Date && accessDate > String(term.End_Date))) {
      deny('The requested date falls outside the selected term.');
    }
  }
  var schoolClass = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId).find(function (record) {
    return String(record.Class_ID) === classId && String(record.Class_Status).toUpperCase() === 'ACTIVE';
  });
  if (!schoolClass) deny('The selected class is not active in this school.');
  if (!subjectId) {
    // Class-level access is a separate responsibility and never comes from
    // Teacher_Assignments. Migrate legacy class-teacher rows before checking.
    staffMigrateLegacyClassManagementAssignments_(context);
    var managementAssignment = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId).find(function (record) {
      var start = String(record.Start_Date || year.Start_Date || '');
      var end = String(record.End_Date || (record.Term_ID && term ? term.End_Date : year.End_Date) || '');
      return String(record.Staff_ID) === String(staff.Staff_ID) &&
        String(record.Class_ID) === classId && String(record.Academic_Year_ID) === yearId &&
        (!record.Term_ID || String(record.Term_ID) === termId) &&
        String(record.Assignment_Status).toUpperCase() === 'ACTIVE' &&
        accessDate >= start && (!end || accessDate <= end);
    });
    if (!managementAssignment) deny('This staff member is not the approved class manager for the requested period.');
    return { staff: staff, assignment: managementAssignment, responsibilityType: 'CLASS_MANAGEMENT',
      schoolId: String(context.schoolId), classId: classId, subjectId: '', academicYearId: yearId,
      termId: termId, accessDate: accessDate };
  }
  if (subjectId) {
    var subject = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId).find(function (record) {
      return String(record.Subject_ID) === subjectId && String(record.Subject_Status).toUpperCase() === 'ACTIVE';
    });
    var offered = readAcademicRows_(context.spreadsheet, 'Class_Subjects', context.schoolId).some(function (record) {
      return String(record.Class_ID) === classId && String(record.Subject_ID) === subjectId &&
        String(record.Academic_Year_ID) === yearId && String(record.Status).toUpperCase() === 'ACTIVE';
    });
    if (!subject || !offered) deny('The selected subject is not currently offered to this class.');
    if (!staffSubjectAppliesToClass_(subject.Applicable_Education_Levels || subject.Education_Level, schoolClass.Education_Level)) {
      deny('The selected subject is not configured for this class education level.');
    }
  }
  var assignment = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId).find(function (record) {
    var type = String(record.Assignment_Type || (record.Subject_ID ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER')).toUpperCase();
    var correctType = (type === 'SUBJECT_TEACHER' || type === 'ROTATIONAL_TEACHER') && String(record.Subject_ID) === subjectId;
    var start = String(record.Start_Date || (record.Term_ID && term ? term.Start_Date : year.Start_Date) || '');
    var end = String(record.End_Date || (record.Term_ID && term ? term.End_Date : year.End_Date) || '');
    return String(record.Teacher_ID) === String(staff.Teacher_ID || staff.Staff_ID) &&
      String(record.Class_ID) === classId && String(record.Academic_Year_ID) === yearId &&
      (!record.Term_ID || String(record.Term_ID) === termId) &&
      String(record.Assignment_Status).toUpperCase() === 'ACTIVE' && correctType &&
      accessDate >= start && (!end || accessDate <= end);
  });
  if (!assignment) deny('This teacher is not assigned to the selected class and subject for the requested period.');
  return { staff: staff, assignment: assignment, responsibilityType: 'TEACHING', schoolId: String(context.schoolId), classId: classId,
    subjectId: subjectId, academicYearId: yearId, termId: termId, accessDate: accessDate };
}

function endSchoolStaffAssignment_(params) {
  var id = staffText_(params.assignmentId, 100, 'Select a valid assignment.');
  var endDate = staffDate_(params.endDate || new Date().toISOString().slice(0, 10), 'Enter a valid assignment end date.');
  var reason = staffText_(params.reason, 300, 'Provide a reason for ending this teaching permission.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
    var found = staffFindRow_(sheet, 'Assignment_ID', id, context.schoolId);
    if (!found) throw apiError_('STAFF_ASSIGNMENT_NOT_FOUND', 'The assignment could not be found.');
    var before = found.values.slice(), record = staffObject_(found.headers, before);
    if (['ACTIVE','SUSPENDED'].indexOf(String(record.Assignment_Status).toUpperCase()) < 0) throw apiError_('STAFF_ASSIGNMENT_NOT_ACTIVE', 'This assignment is not active or suspended.');
    if (!endDate || (record.Start_Date && endDate < String(record.Start_Date))) throw apiError_('INVALID_ASSIGNMENT_DATES', 'The assignment end date cannot be before its start date.');
    var now = new Date().toISOString();
    if (!record.Scheduled_End_Date) record.Scheduled_End_Date = staffClassManagementScheduledEnd_(context, record);
    record.End_Date = endDate;
    record.Assignment_Status = 'ENDED';
    record.End_Reason = reason;
    record.Ended_By = String(context.membership.userId || params.firebaseUid || 'SCHOOL_ADMIN');
    record.Ended_At = now;
    staffWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      writeAcademicAudit_(context, 'END_STAFF_ASSIGNMENT', 'STAFF', 'STAFF_ASSIGNMENT', id,
        'Ended teaching permission. Reason: ' + reason);
    } catch (error) {
      staffWriteRecord_(sheet, found.rowNumber, found.headers, staffObject_(found.headers, before));
      throw error;
    }
    return record;
  } finally { lock.releaseLock(); }
}


/**
 * Destructively removes a staff member and their workbook-linked academic rows.
 * The immutable academic audit event is retained. Staff login revocation is not
 * performed here: the current staff schema has no Firebase/Auth UID linkage.
 */
function staffAdjustAssignmentsForStatus_(context, staffId, previousStatus, nextStatus, effectiveDate, reason) {
  var sheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
  var headers = staffHeaders_(sheet), values = sheet.getDataRange().getValues();
  var allAssignments = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId);
  var allYears = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var allTerms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
  var restorationConflicts = [];
  var schoolIndex = headers.indexOf('School_ID'), teacherIndex = headers.indexOf('Teacher_ID');
  var statusIndex = headers.indexOf('Assignment_Status'), endIndex = headers.indexOf('End_Date');
  if (schoolIndex < 0 || teacherIndex < 0 || statusIndex < 0 || endIndex < 0) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The teacher assignment worksheet has an incompatible structure.');
  }
  var snapshots = [];
  try {
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][schoolIndex] || '') !== context.schoolId || String(values[i][teacherIndex] || '') !== staffId) continue;
      var typeIndex = headers.indexOf('Assignment_Type'), subjectIndex = headers.indexOf('Subject_ID');
      var legacyType = String(typeIndex >= 0 ? values[i][typeIndex] || '' : '').toUpperCase();
      if (!legacyType) legacyType = subjectIndex >= 0 && values[i][subjectIndex] ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER';
      // Legacy CLASS_TEACHER rows are retained as historical compatibility records.
      // Their migrated Class_Management_Assignments rows own the current lifecycle.
      if (legacyType === 'CLASS_TEACHER') continue;
      var current = String(values[i][statusIndex] || '').toUpperCase(), next = current, endDate = values[i][endIndex] || '';
      if ((nextStatus === 'ON_LEAVE' || nextStatus === 'SUSPENDED') && current === 'ACTIVE') next = 'SUSPENDED';
      else if ((nextStatus === 'INACTIVE' || nextStatus === 'FORMER') && (current === 'ACTIVE' || current === 'SUSPENDED')) { next = 'ENDED'; endDate = effectiveDate; }
      else if (nextStatus === 'ACTIVE' && (previousStatus === 'ON_LEAVE' || previousStatus === 'SUSPENDED') && current === 'SUSPENDED') {
        var termId = String(headers.indexOf('Term_ID') >= 0 ? values[i][headers.indexOf('Term_ID')] || '' : '');
        var yearId = String(headers.indexOf('Academic_Year_ID') >= 0 ? values[i][headers.indexOf('Academic_Year_ID')] || '' : '');
        var yearRecord = allYears.find(function (x) { return String(x.Academic_Year_ID) === yearId; });
        var termRecord = termId ? allTerms.find(function (x) { return String(x.Term_ID) === termId; }) : null;
        var periodEnd = String((termRecord && termRecord.End_Date) || (yearRecord && yearRecord.End_Date) || '');
        if ((endDate && effectiveDate > String(endDate)) || (periodEnd && effectiveDate > periodEnd)) {
          next = 'ENDED';
          if (!endDate) endDate = periodEnd;
        } else {
          var candidate = staffObject_(headers, values[i].slice());
          candidate.Assignment_Type = String(candidate.Assignment_Type || (candidate.Subject_ID ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER')).toUpperCase();
          candidate.Assignment_Status = 'ACTIVE';
          var yearForConflict = yearRecord || {Start_Date:candidate.Start_Date,End_Date:periodEnd};
          var termForConflict = termRecord || null;
          var hasConflict = allAssignments.some(function (other) {
            return String(other.Assignment_ID) !== String(candidate.Assignment_ID) &&
              staffAssignmentConflicts_(candidate, other, yearForConflict, termForConflict);
          });
          if (hasConflict) {
            next = 'SUSPENDED';
            restorationConflicts.push({Assignment_ID:candidate.Assignment_ID,Class_ID:candidate.Class_ID,Subject_ID:candidate.Subject_ID});
          } else {
            next = 'ACTIVE';
          }
        }
      }
      if (next === current && endDate === values[i][endIndex]) continue;
      snapshots.push({ rowNumber: i + 1, values: values[i].slice() });
      var updated = values[i].slice();
      updated[statusIndex] = next;
      updated[endIndex] = endDate;
      if (next === 'ENDED') {
        var recordBeforeEnd = staffObject_(headers, values[i]);
        var scheduledEndIndex = headers.indexOf('Scheduled_End_Date');
        var reasonIndex = headers.indexOf('End_Reason');
        var endedByIndex = headers.indexOf('Ended_By');
        var endedAtIndex = headers.indexOf('Ended_At');
        if (scheduledEndIndex >= 0 && !updated[scheduledEndIndex]) updated[scheduledEndIndex] = staffClassManagementScheduledEnd_(context, recordBeforeEnd);
        if (reasonIndex >= 0) updated[reasonIndex] = reason || ('Staff status changed to ' + nextStatus + '.');
        if (endedByIndex >= 0) updated[endedByIndex] = String((context.membership && context.membership.userId) || 'SCHOOL_ADMIN');
        if (endedAtIndex >= 0) updated[endedAtIndex] = new Date().toISOString();
      }
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([updated]);
    }
    snapshots.restorationConflicts = restorationConflicts;
    return snapshots;
  } catch (error) {
    staffRestoreAssignmentSnapshots_(context.spreadsheet, snapshots);
    throw error;
  }
}

function staffRestoreAssignmentSnapshots_(spreadsheet, snapshots) {
  if (!snapshots || !snapshots.length) return;
  var sheet = spreadsheet.getSheetByName('Teacher_Assignments');
  snapshots.forEach(function (snapshot) {
    sheet.getRange(snapshot.rowNumber, 1, 1, snapshot.values.length).setValues([snapshot.values]);
  });
}

function staffMigrateLegacyTeachers_(context) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
  var teachers = staffReadRows_(context.spreadsheet, 'Teachers', context.schoolId, 'Teacher_ID');
  var existing = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID');
  var ids = {}; existing.forEach(function (x) { ids[String(x.Staff_ID)] = true; });
  var migrated = 0;
  teachers.forEach(function (teacher) {
    var id = String(teacher.Teacher_ID || '').trim();
    if (!id || ids[id]) return;
    var first = String(teacher.First_Name || '').trim(), middle = String(teacher.Middle_Name || '').trim(), last = String(teacher.Last_Name || '').trim();
    var record = {
      Staff_ID: id, School_ID: context.schoolId, First_Name: first, Middle_Name: middle, Last_Name: last,
      Full_Name: [first, middle, last].filter(Boolean).join(' '), Staff_Category: 'TEACHING',
      Role: 'Teacher', Department: 'Teaching', Phone_Number: String(teacher.Phone_Number || ''),
      Email_Address: String(teacher.Email_Address || '').toLowerCase(), Residential_Address: '',
      Highest_Qualification: '', Professional_Qualification: '', Specialisation: '', Employment_Type: '',
      Employment_Start_Date: String(teacher.Date_Joined || ''), Employment_End_Date: '',
      Staff_Status: staffStatus_(teacher.Teacher_Status), Teacher_ID: id,
      Created_At: teacher.Created_At || new Date().toISOString(), Updated_At: teacher.Updated_At || new Date().toISOString()
    };
    staffAppendRecord_(context.spreadsheet, 'Staff', record); ids[id] = true; migrated++;
  });
  return migrated;
  } finally { lock.releaseLock(); }
}

/**
 * Copies legacy CLASS_TEACHER rows into the independent class-management ledger.
 * Original Teacher_Assignments rows are intentionally retained as immutable legacy
 * evidence; Legacy_Assignment_ID makes this migration safe to repeat.
 */
function staffMigrateLegacyClassManagementAssignments_(context) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
  var existing = staffReadRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId, 'Management_Assignment_ID');
  var migratedLegacyIds = {};
  existing.forEach(function (record) {
    if (record.Legacy_Assignment_ID) migratedLegacyIds[String(record.Legacy_Assignment_ID)] = true;
  });
  var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID');
  var staffByTeacherId = {};
  staff.forEach(function (record) {
    staffByTeacherId[String(record.Teacher_ID || record.Staff_ID)] = record;
    staffByTeacherId[String(record.Staff_ID)] = record;
  });
  var legacy = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId);
  var migrated = 0, unmapped = 0, now = new Date().toISOString();
  legacy.forEach(function (record) {
    var type = String(record.Assignment_Type || (record.Subject_ID ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER')).toUpperCase();
    if (type !== 'CLASS_TEACHER' || migratedLegacyIds[String(record.Assignment_ID)]) return;
    var owner = staffByTeacherId[String(record.Teacher_ID)];
    if (!owner) { unmapped++; return; }
    staffAppendRecord_(context.spreadsheet, 'Class_Management_Assignments', {
      Management_Assignment_ID: academicId_('CMA'),
      School_ID: context.schoolId,
      Staff_ID: owner.Staff_ID,
      Class_ID: record.Class_ID,
      Academic_Year_ID: record.Academic_Year_ID,
      Term_ID: record.Term_ID || '',
      Start_Date: record.Start_Date || '',
      End_Date: record.End_Date || '',
      Assignment_Status: record.Assignment_Status || 'ACTIVE',
      Assigned_By: record.Assigned_By || '',
      Created_At: record.Created_At || now,
      Updated_At: now,
      End_Reason: '',
      Legacy_Assignment_ID: record.Assignment_ID,
      Scheduled_End_Date: staffClassManagementScheduledEnd_(context, record)
    });
    migratedLegacyIds[String(record.Assignment_ID)] = true;
    migrated++;
  });
  return { migrated: migrated, unmapped: unmapped };
  } finally { lock.releaseLock(); }
}

function staffSyncTeacher_(spreadsheet, staff) {
  var sheet = spreadsheet.getSheetByName('Teachers');
  var headers = staffHeaders_(sheet);
  var found = staffFindRow_(sheet, 'Teacher_ID', staff.Teacher_ID || staff.Staff_ID, staff.School_ID);
  var record = {
    Teacher_ID: staff.Teacher_ID || staff.Staff_ID, School_ID: staff.School_ID,
    Staff_Number: staff.Staff_ID, First_Name: staff.First_Name, Middle_Name: staff.Middle_Name,
    Last_Name: staff.Last_Name, Phone_Number: staff.Phone_Number, Email_Address: staff.Email_Address,
    Date_Joined: staff.Employment_Start_Date, Teacher_Status: staff.Staff_Status,
    Created_At: staff.Created_At, Updated_At: staff.Updated_At
  };
  if (found) staffWriteRecord_(sheet, found.rowNumber, headers, record);
  else return staffAppendRecord_(spreadsheet, 'Teachers', record);
  return found.rowNumber;
}

function staffReadRows_(spreadsheet, sheetName, schoolId, idHeader) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'The ' + sheetName + ' worksheet is unavailable.');
  var values = sheet.getDataRange().getValues(), headers = values[0].map(function (v) { return String(v || '').trim(); });
  if (headers.indexOf('School_ID') < 0 || headers.indexOf(idHeader) < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The ' + sheetName + ' worksheet has an incompatible header row.');
  return values.slice(1).filter(function (row) { return String(row[headers.indexOf('School_ID')] || '') === String(schoolId); }).map(function (row) {
    return staffObject_(headers, row);
  });
}

function staffHeaders_(sheet) {
  if (!sheet || sheet.getLastRow() < 1) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'A required staff worksheet is unavailable.');
  return sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0].map(function (v) { return String(v || '').trim(); });
}

function staffFindRow_(sheet, idHeader, id, schoolId) {
  var headers = staffHeaders_(sheet), values = sheet.getDataRange().getValues();
  var idIndex = headers.indexOf(idHeader), schoolIndex = headers.indexOf('School_ID'), found = null;
  if (idIndex < 0 || schoolIndex < 0) throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'A staff worksheet has an incompatible header row.');
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][schoolIndex] || '') === String(schoolId) && String(values[i][idIndex] || '') === String(id)) {
      if (found) throw apiError_('DUPLICATE_STAFF_IDENTIFIER', 'A duplicate staff identifier was found. No changes were made.');
      found = { rowNumber: i + 1, headers: headers, values: values[i] };
    }
  }
  return found;
}

function staffObject_(headers, values) {
  var result = {}; headers.forEach(function (h, i) { if (h) result[h] = staffSerialise_(values[i]); }); return result;
}

function staffSerialise_(value) {
  if (value instanceof Date) return Utilities.formatDate(value, 'UTC', 'yyyy-MM-dd');
  return value === null || value === undefined ? '' : value;
}

function staffAppendRecord_(spreadsheet, sheetName, record) {
  var sheet = spreadsheet.getSheetByName(sheetName), headers = staffHeaders_(sheet);
  var row = headers.map(function (header) {
    var value = Object.prototype.hasOwnProperty.call(record, header) ? record[header] : '';
    return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
  });
  var rowNumber = sheet.getLastRow() + 1;
  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([row]);
  return rowNumber;
}

function staffWriteRecord_(sheet, rowNumber, headers, record) {
  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([headers.map(function (h) {
    var value = Object.prototype.hasOwnProperty.call(record, h) ? record[h] : '';
    return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
  })]);
}

function staffDeleteRow_(spreadsheet, sheetName, idHeader, id, schoolId) {
  var sheet = spreadsheet.getSheetByName(sheetName), found = staffFindRow_(sheet, idHeader, id, schoolId);
  if (found) sheet.deleteRow(found.rowNumber);
}

function staffText_(value, max, message) {
  var text = String(value === undefined || value === null ? '' : value).trim();
  if (text.length > max || (!text && message)) throw apiError_('INVALID_STAFF_INPUT', message || 'A staff field is too long.');
  return text;
}

var STAFF_ROLE_VALUES_ = ['Administrator', 'Headteacher', 'Assistant Headteacher', 'Teacher', 'Non-teaching Staff', 'Other'];

function staffRoleForDisplay_(value, category) {
  var role = String(value || '').trim();
  if (STAFF_ROLE_VALUES_.indexOf(role) >= 0) return role;
  var legacyTeachingRoles = ['Class Teacher', 'Subject Teacher', 'Rotational Teacher', 'Early Childhood Educator',
    'Teaching Assistant', 'Special Education Needs Teacher', 'Guidance and Counselling Teacher'];
  var legacyNonTeachingRoles = ['School Administrator', 'Administrative Assistant', 'Admissions Officer', 'Accountant',
    'Accounts Officer', 'Human Resource Officer', 'Secretary', 'Librarian', 'ICT Officer', 'Laboratory Technician',
    'School Nurse', 'Guidance Counsellor', 'Transport Officer', 'Driver', 'Security Officer', 'Cleaner',
    'Catering Staff', 'Maintenance Officer'];
  if (legacyTeachingRoles.indexOf(role) >= 0) return 'Teacher';
  if (legacyNonTeachingRoles.indexOf(role) >= 0) return 'Non-teaching Staff';
  return 'Other';
}

function staffRole_(value) {
  var role = staffText_(value, 100, 'Select a staff role.');
  if (STAFF_ROLE_VALUES_.indexOf(role) < 0) {
    throw apiError_('INVALID_STAFF_ROLE', 'Choose Administrator, Headteacher, Assistant Headteacher, Teacher, Non-teaching Staff or Other.');
  }
  return role;
}

function staffDate_(value, message) {
  var text = String(value === undefined || value === null ? '' : value).trim();
  if (!text) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw apiError_('INVALID_STAFF_DATE', message);
  var date = new Date(text + 'T00:00:00Z');
  if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) throw apiError_('INVALID_STAFF_DATE', message);
  return text;
}

function staffEmail_(value) {
  var email = staffText_(value, 160, '');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw apiError_('INVALID_STAFF_EMAIL', 'Enter a valid email address.');
  return email.toLowerCase();
}

function staffStatus_(value) {
  var status = String(value || '').trim().toUpperCase();
  return status === 'ON_LEAVE' || status === 'ON LEAVE' ? 'ON_LEAVE' : status === 'SUSPENDED' ? 'SUSPENDED' : status === 'INACTIVE' ? 'INACTIVE' : status === 'FORMER' ? 'FORMER' : 'ACTIVE';
}


/**
 * Class management is an independent responsibility ledger. It must never be
 * created from, or written to, Teacher_Assignments.
 */
function createSchoolClassManagementAssignment_(params) {
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var candidate = staffPrepareClassManagementAssignment_(context, params, null);
    var existing = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
    if (existing.some(function (record) { return staffClassManagementConflicts_(candidate, record, context); })) {
      throw apiError_('CLASS_MANAGER_CONFLICT', 'This staff member already manages another class, or this class already has a manager, during an overlapping period.');
    }
    var created = staffAppendClassManagementRecord_(context, candidate);
    try {
      writeAcademicAudit_(context, 'ASSIGN_CLASS_MANAGER', 'STAFF', 'CLASS_MANAGEMENT_ASSIGNMENT',
        created.Management_Assignment_ID, 'Assigned staff ' + candidate.Staff_ID + ' to manage class ' + candidate.Class_ID + '.');
    } catch (error) {
      staffDeleteRow_(context.spreadsheet, 'Class_Management_Assignments', 'Management_Assignment_ID', created.Management_Assignment_ID, context.schoolId);
      throw error;
    }
    return created;
  } finally { lock.releaseLock(); }
}

function replaceSchoolClassManagementAssignment_(params) {
  var id = staffText_(params.assignmentId, 100, 'Select a class-management assignment.');
  var reason = staffText_(params.reason, 300, 'Provide a reason for changing this class-management responsibility.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Class_Management_Assignments');
    ensureWorkbookHeaderRow_(sheet, NIW_SCHOOL_WORKBOOK_TABS_.Class_Management_Assignments);
    var found = staffFindRow_(sheet, 'Management_Assignment_ID', id, context.schoolId);
    if (!found) throw apiError_('CLASS_MANAGEMENT_ASSIGNMENT_NOT_FOUND', 'The class-management assignment could not be found.');
    var before = found.values.slice(), original = staffObject_(found.headers, before);
    if (['ACTIVE','SUSPENDED'].indexOf(String(original.Assignment_Status).toUpperCase()) < 0) throw apiError_('CLASS_MANAGEMENT_ASSIGNMENT_NOT_ACTIVE', 'Only an active or suspended class-management assignment can be changed.');
    var candidate = staffPrepareClassManagementAssignment_(context, params, original);
    var originalEnd = staffDate_(params.endDate, 'Enter the end date for the previous responsibility.');
    if (!originalEnd || originalEnd < String(original.Start_Date || '')) throw apiError_('INVALID_ASSIGNMENT_DATES', 'The previous responsibility end date must be on or after its start date.');
    if (candidate.Start_Date <= originalEnd) throw apiError_('INVALID_ASSIGNMENT_DATES', 'The replacement must start after the previous responsibility ends.');
    var existing = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
    if (existing.some(function (record) {
      return String(record.Management_Assignment_ID) !== id && staffClassManagementConflicts_(candidate, record, context);
    })) throw apiError_('CLASS_MANAGER_CONFLICT', "The replacement conflicts with the staff member's other class-management responsibility or another manager of the selected class.");
    var now = new Date().toISOString();
    if (!original.Scheduled_End_Date) original.Scheduled_End_Date = staffClassManagementScheduledEnd_(context, original);
    original.End_Date = originalEnd;
    original.Assignment_Status = 'ENDED';
    original.End_Reason = reason;
    original.Ended_By = String(params.firebaseUid || 'SCHOOL_ADMIN');
    original.Ended_At = now;
    original.Updated_At = now;
    staffWriteRecord_(sheet, found.rowNumber, found.headers, original);
    var replacement = null;
    try {
      candidate.Supersedes_Assignment_ID = id;
      replacement = staffAppendClassManagementRecord_(context, candidate);
      original.Superseded_By = replacement.Management_Assignment_ID;
      staffWriteRecord_(sheet, found.rowNumber, found.headers, original);
      writeAcademicAudit_(context, 'REPLACE_CLASS_MANAGER', 'STAFF', 'CLASS_MANAGEMENT_ASSIGNMENT', id,
        'Changed class-management responsibility. Reason: ' + reason);
    } catch (error) {
      if (replacement) staffDeleteRow_(context.spreadsheet, 'Class_Management_Assignments', 'Management_Assignment_ID', replacement.Management_Assignment_ID, context.schoolId);
      staffWriteRecord_(sheet, found.rowNumber, found.headers, staffObject_(found.headers, before));
      throw error;
    }
    return { previous: original, replacement: replacement };
  } finally { lock.releaseLock(); }
}

function updateSchoolClassManagementAssignment_(params) {
  var id = staffText_(params.assignmentId, 100, 'Select a class-management assignment.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Class_Management_Assignments');
    var found = staffFindRow_(sheet, 'Management_Assignment_ID', id, context.schoolId);
    if (!found) throw apiError_('CLASS_MANAGEMENT_ASSIGNMENT_NOT_FOUND', 'The class-management assignment could not be found.');
    var before = found.values.slice(), original = staffObject_(found.headers, before);
    if (['ACTIVE','SUSPENDED'].indexOf(String(original.Assignment_Status).toUpperCase()) < 0) throw apiError_('CLASS_MANAGEMENT_ASSIGNMENT_NOT_ACTIVE', 'Only an active or suspended class-management assignment can be edited.');
    var candidate = staffPrepareClassManagementAssignment_(context, params, original);
    var existing = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
    if (existing.some(function (record) { return String(record.Management_Assignment_ID) !== id && staffClassManagementConflicts_(candidate, record, context); })) {
      throw apiError_('CLASS_MANAGER_CONFLICT', 'The edited responsibility conflicts with another active class manager or responsibility.');
    }
    var updated = Object.assign({}, original, candidate, {
      Management_Assignment_ID:id, Created_At:original.Created_At || candidate.Created_At,
      Updated_At:new Date().toISOString(), Supersedes_Assignment_ID:original.Supersedes_Assignment_ID || '',
      Superseded_By:original.Superseded_By || ''
    });
    staffWriteRecord_(sheet, found.rowNumber, found.headers, updated);
    try {
      writeAcademicAudit_(context, 'UPDATE_CLASS_MANAGER', 'STAFF', 'CLASS_MANAGEMENT_ASSIGNMENT', id, 'Updated class-management responsibility for staff ' + updated.Staff_ID + '.');
    } catch (error) {
      sheet.getRange(found.rowNumber,1,1,found.headers.length).setValues([before]);
      throw error;
    }
    return updated;
  } finally { lock.releaseLock(); }
}

function endSchoolClassManagementAssignment_(params) {
  var id = staffText_(params.assignmentId, 100, 'Select a class-management assignment.');
  var endDate = staffDate_(params.endDate, 'Enter a valid responsibility end date.');
  var reason = staffText_(params.reason, 300, 'Provide a reason for ending this class-management responsibility.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Class_Management_Assignments');
    var found = staffFindRow_(sheet, 'Management_Assignment_ID', id, context.schoolId);
    if (!found) throw apiError_('CLASS_MANAGEMENT_ASSIGNMENT_NOT_FOUND', 'The class-management assignment could not be found.');
    var before = found.values.slice(), record = staffObject_(found.headers, before);
    if (['ACTIVE','SUSPENDED'].indexOf(String(record.Assignment_Status).toUpperCase()) < 0) throw apiError_('CLASS_MANAGEMENT_ASSIGNMENT_NOT_ACTIVE', 'This responsibility is no longer active or suspended.');
    if (!endDate || (record.Start_Date && endDate < String(record.Start_Date))) throw apiError_('INVALID_ASSIGNMENT_DATES', 'The end date cannot be before the responsibility start date.');
    var now = new Date().toISOString();
    if (!record.Scheduled_End_Date) record.Scheduled_End_Date = staffClassManagementScheduledEnd_(context, record);
    record.End_Date = endDate; record.Assignment_Status = 'ENDED'; record.End_Reason = reason;
    record.Ended_By = String(params.firebaseUid || 'SCHOOL_ADMIN'); record.Ended_At = now; record.Updated_At = now;
    staffWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      writeAcademicAudit_(context, 'END_CLASS_MANAGER', 'STAFF', 'CLASS_MANAGEMENT_ASSIGNMENT', id,
        'Ended class-management responsibility. Reason: ' + reason);
    } catch (error) {
      staffWriteRecord_(sheet, found.rowNumber, found.headers, staffObject_(found.headers, before));
      throw error;
    }
    return record;
  } finally { lock.releaseLock(); }
}


/** Suspend or resume one Class Manager assignment without changing staff-wide status. */
function transitionSchoolClassManagementAssignment_(params) {
  var id = staffText_(params.assignmentId, 100, 'Select a class-management assignment.');
  var transition = String(params.transition || '').trim().toUpperCase();
  var reason = staffText_(params.reason, 300, 'Provide a reason for this Class Manager status change.');
  if (transition !== 'SUSPEND' && transition !== 'RESUME') throw apiError_('INVALID_CLASS_MANAGER_TRANSITION', 'Choose suspend or resume.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Class_Management_Assignments');
    ensureWorkbookHeaderRow_(sheet, NIW_SCHOOL_WORKBOOK_TABS_.Class_Management_Assignments);
    var found = staffFindRow_(sheet, 'Management_Assignment_ID', id, context.schoolId);
    if (!found) throw apiError_('CLASS_MANAGEMENT_ASSIGNMENT_NOT_FOUND', 'The class-management assignment could not be found.');
    var before = found.values.slice(), record = staffObject_(found.headers, before);
    var today = new Date().toISOString().slice(0, 10), status = String(record.Assignment_Status || '').toUpperCase();
    var staffFound = staffFindRow_(context.spreadsheet.getSheetByName('Staff'), 'Staff_ID', record.Staff_ID, context.schoolId);
    if (!staffFound || String(staffObject_(staffFound.headers, staffFound.values).Staff_Status || '').toUpperCase() !== 'ACTIVE') {
      throw apiError_('CLASS_MANAGER_STAFF_NOT_ACTIVE', 'Only an active staff member can hold or resume Class Manager responsibility.');
    }
    if ((record.Start_Date && today < String(record.Start_Date)) || (record.End_Date && today > String(record.End_Date))) {
      throw apiError_('CLASS_MANAGER_OUTSIDE_EFFECTIVE_DATES', 'This assignment is not currently within its effective dates.');
    }
    var now = new Date().toISOString(), actor = String(params.firebaseUid || 'SCHOOL_ADMIN');
    if (transition === 'SUSPEND') {
      if (status !== 'ACTIVE') throw apiError_('CLASS_MANAGER_NOT_ACTIVE', 'Only an active Class Manager assignment can be suspended.');
      record.Assignment_Status = 'SUSPENDED'; record.Suspension_Reason = reason;
      record.Suspended_By = actor; record.Suspended_At = now;
    } else {
      if (status !== 'SUSPENDED') throw apiError_('CLASS_MANAGER_NOT_SUSPENDED', 'Only a suspended Class Manager assignment can be resumed.');
      var candidate = Object.assign({}, record, { Assignment_Status: 'ACTIVE' });
      var existing = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
      if (existing.some(function (other) { return String(other.Management_Assignment_ID) !== id && staffClassManagementConflicts_(candidate, other, context); })) {
        throw apiError_('CLASS_MANAGER_RESUME_CONFLICT', 'This class or staff member now has another overlapping Class Manager responsibility. Resolve the conflict before resuming.');
      }
      record.Assignment_Status = 'ACTIVE'; record.Resumed_By = actor; record.Resumed_At = now;
    }
    record.Updated_At = now;
    staffWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try {
      writeAcademicAudit_(context, transition === 'SUSPEND' ? 'SUSPEND_CLASS_MANAGER' : 'RESUME_CLASS_MANAGER', 'STAFF', 'CLASS_MANAGEMENT_ASSIGNMENT', id,
        (transition === 'SUSPEND' ? 'Suspended' : 'Resumed') + ' Class Manager responsibility. Reason: ' + reason);
    } catch (error) {
      staffWriteRecord_(sheet, found.rowNumber, found.headers, staffObject_(found.headers, before));
      throw error;
    }
    return record;
  } finally { lock.releaseLock(); }
}

/** Validate and prepare preliminary class selections without creating subject permissions. */
function staffPrepareTeachingClassSelections_(context, staffId, input, staffRecord, firebaseUid) {
  if (!input || !Array.isArray(input.classIds) || !input.classIds.length) return [];
  if (String(staffRecord.Staff_Category).toUpperCase() !== 'TEACHING') {
    throw apiError_('STAFF_NOT_ASSIGNABLE', 'Only teaching staff can have preliminary teaching classes.');
  }
  var yearId = staffText_(input.academicYearId, 100, 'Select an academic year for the preliminary teaching classes.');
  var termId = String(input.termId || '').trim();
  var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (x) { return String(x.Academic_Year_ID) === yearId && String(x.Academic_Year_Status).toUpperCase() === 'ACTIVE'; });
  if (!year) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'Select an active academic year for the preliminary teaching classes.');
  var term = null;
  if (termId) {
    term = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId).find(function (x) { return String(x.Term_ID) === termId && String(x.Academic_Year_ID) === yearId && String(x.Term_Status).toUpperCase() === 'ACTIVE'; });
    if (!term) throw apiError_('ACADEMIC_TERM_NOT_FOUND', 'Select an active term belonging to the selected academic year.');
  }
  var startDate = staffDate_(input.startDate || (term ? term.Start_Date : year.Start_Date), 'Enter a valid teaching responsibility start date.');
  var endDate = staffDate_(input.endDate || (term ? term.End_Date : year.End_Date), 'Enter a valid teaching responsibility end date.');
  var lower = String(term ? term.Start_Date || year.Start_Date : year.Start_Date || '');
  var upper = String(term ? term.End_Date || year.End_Date : year.End_Date || '');
  if (!startDate || !endDate || startDate > endDate || (lower && startDate < lower) || (upper && endDate > upper)) throw apiError_('INVALID_ASSIGNMENT_DATES', 'Teaching responsibility dates must fall within the selected academic period.');
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var unique = [];
  input.classIds.forEach(function (raw) { var id = String(raw || '').trim(); if (id && unique.indexOf(id) < 0) unique.push(id); });
  if (unique.length > 30) throw apiError_('TOO_MANY_TEACHING_CLASSES', 'Select no more than 30 preliminary teaching classes.');
  return unique.map(function (classId) {
    var cls = classes.find(function (x) { return String(x.Class_ID) === classId && String(x.Class_Status).toUpperCase() === 'ACTIVE'; });
    if (!cls) throw apiError_('CLASS_NOT_FOUND', 'Every preliminary teaching class must be active and belong to this school.');
    return { Selection_ID: academicId_('STC'), School_ID: context.schoolId, Staff_ID: staffId, Class_ID: classId,
      Academic_Year_ID: yearId, Term_ID: termId, Start_Date: startDate, End_Date: endDate,
      Selection_Status: 'ACTIVE', Selected_By: String(firebaseUid || 'SCHOOL_ADMIN'), Created_At: new Date().toISOString(), Updated_At: new Date().toISOString() };
  });
}

function staffPrepareClassManagementAssignment_(context, params, original, staffOverride) {
  var staffId = staffText_(params.staffId, 100, 'Select a staff member.');
  var classId = staffText_(params.classId, 100, 'Select a class.');
  var yearId = staffText_(params.academicYearId, 100, 'Select an academic year.');
  var termId = String(params.termId || '').trim();
  var staff = staffOverride || staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID').find(function (x) {
    return String(x.Staff_ID) === staffId;
  });
  if (!staff || String(staff.Staff_Category).toUpperCase() !== 'TEACHING' || String(staff.Staff_Status).toUpperCase() !== 'ACTIVE') {
    throw apiError_('STAFF_NOT_ASSIGNABLE', 'Only active teaching staff can be assigned as a class manager.');
  }
  var schoolClass = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId).find(function (x) {
    return String(x.Class_ID) === classId && String(x.Class_Status).toUpperCase() === 'ACTIVE';
  });
  if (!schoolClass) throw apiError_('CLASS_NOT_FOUND', 'Select an active class belonging to this school.');
  var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (x) {
    return String(x.Academic_Year_ID) === yearId && String(x.Academic_Year_Status).toUpperCase() === 'ACTIVE';
  });
  if (!year) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'Select an active academic year.');
  var term = null;
  if (termId) {
    term = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId).find(function (x) {
      return String(x.Term_ID) === termId && String(x.Academic_Year_ID) === yearId && String(x.Term_Status).toUpperCase() === 'ACTIVE';
    });
    if (!term) throw apiError_('ACADEMIC_TERM_NOT_FOUND', 'Select an active term belonging to the selected academic year.');
  }
  var startDate = staffDate_(params.startDate || (term ? term.Start_Date : year.Start_Date), 'Enter a valid responsibility start date.');
  var endDate = staffDate_(params.assignmentEndDate || params.endDate || (term ? term.End_Date : year.End_Date), 'Enter a valid responsibility end date.');
  var lowerBound = term ? String(term.Start_Date || year.Start_Date || '') : String(year.Start_Date || '');
  var upperBound = term ? String(term.End_Date || year.End_Date || '') : String(year.End_Date || '');
  if (!startDate || !endDate || startDate > endDate || (lowerBound && startDate < lowerBound) || (upperBound && endDate > upperBound)) {
    throw apiError_('INVALID_ASSIGNMENT_DATES', 'The responsibility dates must fall within the selected academic period.');
  }
  return {
    Management_Assignment_ID: academicId_('CMA'), School_ID: context.schoolId, Staff_ID: staffId,
    Class_ID: classId, Academic_Year_ID: yearId, Term_ID: termId, Start_Date: startDate, End_Date: endDate,
    Assignment_Status: 'ACTIVE', Assigned_By: String(params.firebaseUid || 'SCHOOL_ADMIN'),
    Created_At: new Date().toISOString(), Updated_At: new Date().toISOString(), End_Reason: '', Scheduled_End_Date: endDate,
    Ended_By: '', Ended_At: '', Legacy_Assignment_ID: '', Supersedes_Assignment_ID: '', Superseded_By: ''
  };
}

function staffClassManagementConflicts_(candidate, other, context) {
  if (String(other.Assignment_Status || '').toUpperCase() !== 'ACTIVE') return false;
  if (String(other.School_ID) !== String(candidate.School_ID) ||
      String(other.Academic_Year_ID) !== String(candidate.Academic_Year_ID) ||
      (String(other.Staff_ID) !== String(candidate.Staff_ID) && String(other.Class_ID) !== String(candidate.Class_ID))) return false;
  var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
  var year = years.find(function (x) { return String(x.Academic_Year_ID) === String(candidate.Academic_Year_ID); }) || {};
  function bounds(record) {
    var term = record.Term_ID ? terms.find(function (x) { return String(x.Term_ID) === String(record.Term_ID); }) : null;
    return {
      start: String(record.Start_Date || (term && term.Start_Date) || year.Start_Date || ''),
      end: String(record.End_Date || (term && term.End_Date) || year.End_Date || '')
    };
  }
  var a = bounds(candidate), b = bounds(other);
  return a.start <= b.end && b.start <= a.end;
}

function staffAppendClassManagementRecord_(context, record) {
  staffAppendRecord_(context.spreadsheet, 'Class_Management_Assignments', record);
  return record;
}


/**
 * Pause or end class-management responsibilities alongside staff lifecycle changes.
 * Restoring a staff member never overrides another manager's active responsibility.
 */
function staffAdjustClassManagementForStatus_(context, staffId, previousStatus, nextStatus, effectiveDate, reason) {
  var sheet = context.spreadsheet.getSheetByName('Class_Management_Assignments');
  var headers = staffHeaders_(sheet), values = sheet.getDataRange().getValues();
  var schoolIndex = headers.indexOf('School_ID'), staffIndex = headers.indexOf('Staff_ID');
  var statusIndex = headers.indexOf('Assignment_Status'), endIndex = headers.indexOf('End_Date');
  if (schoolIndex < 0 || staffIndex < 0 || statusIndex < 0 || endIndex < 0) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The class-management worksheet has an incompatible structure.');
  }
  var all = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
  var snapshots = [], conflicts = [], restored = [], now = new Date().toISOString();
  try {
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][schoolIndex] || '') !== String(context.schoolId) ||
          String(values[i][staffIndex] || '') !== String(staffId)) continue;
      var current = String(values[i][statusIndex] || '').toUpperCase(), next = current;
      var updated = values[i].slice(), endDate = updated[endIndex] || '';
      if ((nextStatus === 'ON_LEAVE' || nextStatus === 'SUSPENDED') && current === 'ACTIVE') {
        next = 'SUSPENDED';
      } else if ((nextStatus === 'INACTIVE' || nextStatus === 'FORMER') && (current === 'ACTIVE' || current === 'SUSPENDED')) {
        next = 'ENDED'; endDate = effectiveDate;
      } else if (nextStatus === 'ACTIVE' &&
          (previousStatus === 'ON_LEAVE' || previousStatus === 'SUSPENDED') && current === 'SUSPENDED') {
        var candidate = staffObject_(headers, updated);
        var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (x) {
          return String(x.Academic_Year_ID) === String(candidate.Academic_Year_ID);
        });
        var term = candidate.Term_ID ? readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId).find(function (x) {
          return String(x.Term_ID) === String(candidate.Term_ID);
        }) : null;
        var periodEnd = String((term && term.End_Date) || (year && year.End_Date) || '');
        if ((endDate && effectiveDate > String(endDate)) || (periodEnd && effectiveDate > periodEnd)) {
          next = 'ENDED'; endDate = endDate || periodEnd;
        } else {
          candidate.Assignment_Status = 'ACTIVE';
          var conflict = all.some(function (other) {
            return String(other.Management_Assignment_ID) !== String(candidate.Management_Assignment_ID) &&
              staffClassManagementConflicts_(candidate, other, context);
          }) || restored.some(function (other) {
            return staffClassManagementConflicts_(candidate, other, context);
          });
          if (conflict) {
            next = 'SUSPENDED';
            conflicts.push({Management_Assignment_ID:candidate.Management_Assignment_ID,Class_ID:candidate.Class_ID});
          } else {
            next = 'ACTIVE';
            restored.push(candidate);
          }
        }
      }
      if (next === current && endDate === updated[endIndex]) continue;
      snapshots.push({rowNumber:i+1,values:values[i].slice()});
      updated[statusIndex] = next; updated[endIndex] = endDate;
      if (next === 'ENDED') {
        var reasonIndex = headers.indexOf('End_Reason'), endedByIndex = headers.indexOf('Ended_By');
        var endedAtIndex = headers.indexOf('Ended_At'), updatedAtIndex = headers.indexOf('Updated_At');
        var scheduledEndIndex = headers.indexOf('Scheduled_End_Date');
        if (scheduledEndIndex >= 0 && !updated[scheduledEndIndex]) updated[scheduledEndIndex] = staffClassManagementScheduledEnd_(context, staffObject_(headers, values[i]));
        if (reasonIndex >= 0) updated[reasonIndex] = reason || ('Staff status changed to ' + nextStatus + '.');
        if (endedByIndex >= 0) updated[endedByIndex] = context.membership && context.membership.userId || '';
        if (endedAtIndex >= 0) updated[endedAtIndex] = now;
        if (updatedAtIndex >= 0) updated[updatedAtIndex] = now;
      }
      sheet.getRange(i+1,1,1,headers.length).setValues([updated]);
    }
    snapshots.restorationConflicts = conflicts;
    return snapshots;
  } catch (error) {
    staffRestoreClassManagementSnapshots_(context.spreadsheet, snapshots);
    throw error;
  }
}

function staffRestoreClassManagementSnapshots_(spreadsheet, snapshots) {
  if (!snapshots || !snapshots.length) return;
  var sheet = spreadsheet.getSheetByName('Class_Management_Assignments');
  snapshots.forEach(function (snapshot) {
    sheet.getRange(snapshot.rowNumber,1,1,snapshot.values.length).setValues([snapshot.values]);
  });
}


/** Resolve the planned end date before a responsibility's effective end date is changed. */
function staffClassManagementScheduledEnd_(context, record) {
  if (record.Scheduled_End_Date) return String(record.Scheduled_End_Date);
  if (record.End_Date) return String(record.End_Date);
  var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (item) {
    return String(item.Academic_Year_ID) === String(record.Academic_Year_ID);
  });
  var term = record.Term_ID ? readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId).find(function (item) {
    return String(item.Term_ID) === String(record.Term_ID);
  }) : null;
  return String((term && term.End_Date) || (year && year.End_Date) || '');
}



/*
 * ============================================================================
 * SOURCE FILE: backend/apps-script/services/WorkspaceProvisioningJobs.gs
 * SOURCE BLOB: d00730f47c931cd1032ed04f332aaa52ccec4f99
 * ============================================================================
 */

/**
 * Durable asynchronous provisioning jobs.
 * Each worker invocation performs one bounded stage, then persists its checkpoint.
 * The browser/Vercel request only reserves identity, creates the job and schedules work.
 */
const NIW_PROVISIONING_JOB_HEADERS_ = [
  'Job_ID','Application_ID','School_ID','Job_Status','Current_Stage','Completed_Stages',
  'Attempt_Count','Stage_Attempt_Count','Lease_Token','Lease_Until','Next_Attempt_At','Last_Error_Code',
  'Actor_ID','Actor_Email','Created_At','Updated_At','Completed_At'
];
const NIW_PROVISIONING_STAGES_ = [
  'CREATE_SCHOOL_FOLDER','CREATE_SCHOOL_SUBFOLDERS','CREATE_WORKBOOK_TEMPLATE_FILE',
  'INITIALISE_TEMPLATE_SCHEMA_1','INITIALISE_TEMPLATE_SCHEMA_2','INITIALISE_TEMPLATE_SCHEMA_3',
  'INITIALISE_TEMPLATE_SCHEMA_4','INITIALISE_TEMPLATE_SCHEMA_5','INITIALISE_TEMPLATE_SCHEMA_6',
  'COPY_SCHOOL_WORKBOOK','INITIALISE_SCHOOL_SCHEMA_1','INITIALISE_SCHOOL_SCHEMA_2',
  'INITIALISE_SCHOOL_SCHEMA_3','INITIALISE_SCHOOL_SCHEMA_4','INITIALISE_SCHOOL_SCHEMA_5',
  'INITIALISE_SCHOOL_SCHEMA_6','SEED_PRIMARY_ADMINISTRATOR','FINALISE_REGISTRY'
];

function startSchoolWorkspaceProvisioningJob_(params) {
  var actor = assertCentralActor_(params, ['NIW_SUPER_ADMIN']);
  var applicationId = cleanText_(params && params.applicationId, 100);
  if (!applicationId) throw apiError_('INVALID_REQUEST', 'A valid application reference is required.');
  var applicationRepository = getSchoolApplicationRepository_();
  var application = applicationRepository.findById(applicationId);
  if (!application) throw apiError_('NOT_FOUND', 'The school application was not found.');
  if (String(application.status || '').toUpperCase() !== 'APPROVED') {
    throw apiError_('APPLICATION_NOT_APPROVED', 'Only an approved school application can be provisioned.');
  }
  var rootId = PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID');
  if (!rootId) throw apiError_('DRIVE_ROOT_NOT_CONFIGURED', 'The NiW school Drive root folder has not been configured.');
  DriveApp.getFolderById(rootId).getName();

  var repo = getWorkspaceProvisioningRepository_();
  var reservation = repo.reserveSchoolIdentity(application, actor);
  var school = reservation.school;
  var workspace = reservation.workspace;
  if (String(workspace.Provisioning_Status) === 'SUCCEEDED') {
    return { applicationId: applicationId, schoolId: school.School_ID,
      jobId: String(workspace.Provisioning_Job_ID || ''), jobStatus: 'SUCCEEDED', alreadyProvisioned: true };
  }
  var jobs = getProvisioningJobsSheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = findProvisioningJobByApplication_(jobs, applicationId);
    if (existing && ['QUEUED','IN_PROGRESS','RETRY_PENDING'].indexOf(String(existing.Job_Status)) !== -1) {
      ensureProvisioningWorkerTrigger_();
      return { applicationId: applicationId, schoolId: school.School_ID,
        jobId: String(existing.Job_ID), jobStatus: String(existing.Job_Status), alreadyProvisioned: false };
    }
    var jobId;
    var now = new Date().toISOString();
    if (existing && String(existing.Job_Status) === 'FAILED') {
      jobId = String(existing.Job_ID);
      updateProvisioningJob_(jobs, existing.__rowNumber, { Job_Status:'QUEUED', Stage_Attempt_Count:0,
        Lease_Token:'', Lease_Until:'', Next_Attempt_At:now, Last_Error_Code:'', Updated_At:now });
    } else {
      jobId = 'JOB-' + Utilities.getUuid().replace(/-/g, '').toUpperCase();
      jobs.appendRow([jobId, applicationId, school.School_ID, 'QUEUED', NIW_PROVISIONING_STAGES_[0],
        '', 0, 0, '', '', now, '', actor.uid, actor.email, now, now, '']);
    }
    repo.updateWorkspace(school.School_ID, {
      Provisioning_Job_ID: jobId, Provisioning_Status: 'QUEUED',
      Last_Error_Code: '', Updated_At: now
    });
    ensureProvisioningWorkerTrigger_();
    return { applicationId: applicationId, schoolId: school.School_ID, jobId: jobId,
      jobStatus: 'QUEUED', alreadyProvisioned: false };
  } finally { lock.releaseLock(); }
}

function processSchoolWorkspaceProvisioningQueue_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  var job;
  var token = Utilities.getUuid();
  try {
    var sheet = getProvisioningJobsSheet_();
    job = findNextRunnableProvisioningJob_(sheet);
    if (!job) { if (!hasPendingProvisioningJobs_(sheet)) removeProvisioningWorkerTriggers_(); return; }
    var now = new Date().toISOString();
    updateProvisioningJob_(sheet, job.__rowNumber, {
      Job_Status: 'IN_PROGRESS', Lease_Token: token,
      Lease_Until: new Date(Date.now() + 8 * 60 * 1000).toISOString(),
      Attempt_Count: Number(job.Attempt_Count || 0) + 1, Stage_Attempt_Count: Number(job.Stage_Attempt_Count || 0) + 1, Updated_At: now
    });
  } catch (claimError) {
    console.error('Provisioning job claim failed: ' + claimError);
    return;
  } finally { lock.releaseLock(); }

  try {
    runOneProvisioningStage_(job);
    var freshSheet = getProvisioningJobsSheet_();
    var current = findProvisioningJobById_(freshSheet, job.Job_ID);
    if (!current || String(current.Lease_Token) !== token) return;
    var completed = String(current.Completed_Stages || '').split(',').filter(Boolean);
    completed.push(String(job.Current_Stage));
    var nextIndex = NIW_PROVISIONING_STAGES_.indexOf(String(job.Current_Stage)) + 1;
    var now = new Date().toISOString();
    if (nextIndex >= NIW_PROVISIONING_STAGES_.length) {
      updateProvisioningJob_(freshSheet, current.__rowNumber, {
        Job_Status: 'SUCCEEDED', Completed_Stages: completed.join(','),
        Lease_Token: '', Lease_Until: '', Completed_At: now, Updated_At: now
      });
    } else {
      updateProvisioningJob_(freshSheet, current.__rowNumber, {
        Job_Status: 'QUEUED', Current_Stage: NIW_PROVISIONING_STAGES_[nextIndex],
        Completed_Stages: completed.join(','), Stage_Attempt_Count: 0, Lease_Token: '', Lease_Until: '',
        Next_Attempt_At: now, Updated_At: now
      });
    }
  } catch (error) {
    var failedSheet = getProvisioningJobsSheet_();
    var latest = findProvisioningJobById_(failedSheet, job.Job_ID);
    if (latest && String(latest.Lease_Token) === token) {
      var attempts = Number(latest.Stage_Attempt_Count || 1);
      var terminal = attempts >= 5;
      var failureAt = new Date().toISOString();
      updateProvisioningJob_(failedSheet, latest.__rowNumber, {
        Job_Status: terminal ? 'FAILED' : 'RETRY_PENDING',
        Lease_Token: '', Lease_Until: '',
        Next_Attempt_At: new Date(Date.now() + Math.min(60, Math.pow(2, attempts)) * 60000).toISOString(),
        Last_Error_Code: String(error && error.code || 'PROVISIONING_STAGE_FAILED').substring(0,80),
        Updated_At: failureAt
      });
      getWorkspaceProvisioningRepository_().updateWorkspace(job.School_ID, {
        Provisioning_Status: terminal ? 'FAILED' : 'RETRY_PENDING',
        Last_Error_Code: String(error && error.code || 'PROVISIONING_STAGE_FAILED').substring(0,80),
        Updated_At: failureAt
      });
    }
    console.error('Provisioning job stage failed: ' + error);
  }
}

function runOneProvisioningStage_(job) {
  var application = getSchoolApplicationRepository_().findById(String(job.Application_ID));
  var repo = getWorkspaceProvisioningRepository_();
  var school = repo.findSchoolByApplicationId(String(job.Application_ID));
  var workspace = repo.findWorkspaceByApplicationId(String(job.Application_ID));
  if (!application || !school || !workspace) throw apiError_('PROVISIONING_CONTEXT_MISSING','Provisioning context is incomplete.');
  var root = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_DRIVE_ROOT_FOLDER_ID'));
  var schoolFolderName = school.School_Code + ' - ' + safeDriveName_(application.school.schoolFullName);
  var folderId = String(workspace.Drive_Folder_ID || '');
  var schoolFolder;
  if (job.Current_Stage === 'CREATE_SCHOOL_FOLDER') {
    schoolFolder = folderId ? DriveApp.getFolderById(folderId) :
      ensureOwnedFolder_(root, schoolFolderName, school.School_ID, 'SCHOOL_ROOT');
    repo.updateWorkspace(school.School_ID,{Drive_Folder_ID:schoolFolder.getId(),Updated_At:new Date().toISOString()});
    repo.updateSchool(school.School_ID,{Drive_Folder_ID:schoolFolder.getId(),Updated_At:new Date().toISOString()});
  } else {
    schoolFolder = DriveApp.getFolderById(folderId);
  }
  if (job.Current_Stage === 'CREATE_SCHOOL_SUBFOLDERS') {
    [['Crest_Folder_ID','Crest','SCHOOL_CRESTS'],['Reports_Folder_ID','Reports','SCHOOL_REPORTS'],
     ['Imports_Folder_ID','Imports','SCHOOL_IMPORTS'],['Exports_Folder_ID','Exports','SCHOOL_EXPORTS'],
     ['Backups_Folder_ID','Backups','SCHOOL_BACKUPS']].forEach(function(item) {
      var existingId = String(workspace[item[0]] || '');
      var folder = existingId ? DriveApp.getFolderById(existingId) :
        ensureOwnedFolder_(schoolFolder,item[1],school.School_ID,item[2]);
      var patch = {}; patch[item[0]]=folder.getId(); patch.Updated_At=new Date().toISOString();
      repo.updateWorkspace(school.School_ID,patch);
    });
  } else if (job.Current_Stage === 'CREATE_WORKBOOK_TEMPLATE_FILE') {
    withSystemTemplateLock_(function () {
      var templateFolder = ensureOwnedFolder_(root,'NiW System Templates','NIW_SYSTEM','WORKBOOK_TEMPLATES');
      var templateName = 'NiW_School_Workbook_Template_v' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_;
      var templateFile = findSystemTemplateFile_(templateName);
      if (!templateFile) {
        var templateSs = SpreadsheetApp.create(templateName);
        templateFile = DriveApp.getFileById(templateSs.getId());
        templateFile.setDescription('NIW_SYSTEM_RESOURCE;OWNER=NIW;PURPOSE=WORKBOOK_TEMPLATE;VERSION=' + NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_);
      }
      if (templateFile.getParents().hasNext()) templateFile.moveTo(templateFolder);
      PropertiesService.getScriptProperties().setProperty('NIW_JOB_TEMPLATE_'+job.Job_ID,templateFile.getId());
      PropertiesService.getScriptProperties().setProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID',templateFile.getId());
    });
  } else if (job.Current_Stage.indexOf('INITIALISE_TEMPLATE_SCHEMA_') === 0) {
    withSystemTemplateLock_(function () {
      var templateSpreadsheet = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('NIW_JOB_TEMPLATE_'+job.Job_ID));
      var templateChunk = Number(job.Current_Stage.split('_').pop()) - 1;
      ensureSchoolWorkbookSchemaChunk_(templateSpreadsheet,null,templateChunk,8);
      SpreadsheetApp.flush();
    });
  } else if (job.Current_Stage === 'COPY_SCHOOL_WORKBOOK') {
    var templateId = PropertiesService.getScriptProperties().getProperty('NIW_JOB_TEMPLATE_'+job.Job_ID) ||
      PropertiesService.getScriptProperties().getProperty('NIW_SCHOOL_WORKBOOK_TEMPLATE_ID');
    var workbook = workspace.Workbook_ID ? DriveApp.getFileById(String(workspace.Workbook_ID)) :
      ensureSchoolWorkbookFile_(templateId,schoolFolder,
        school.School_Code+' - '+safeDriveName_(application.school.schoolFullName)+' - School Workbook',school.School_ID);
    repo.updateWorkspace(school.School_ID,{Workbook_ID:workbook.getId(),Updated_At:new Date().toISOString()});
    repo.updateSchool(school.School_ID,{Workbook_ID:workbook.getId(),Updated_At:new Date().toISOString()});
  } else if (job.Current_Stage.indexOf('INITIALISE_SCHOOL_SCHEMA_') === 0) {
    var fileId = String(workspace.Workbook_ID || repo.findWorkspaceByApplicationId(job.Application_ID).Workbook_ID);
    var profile = schoolProfileFromApprovedApplication_(application,school);
    var ss = SpreadsheetApp.openById(fileId);
    var schoolChunk = Number(job.Current_Stage.split('_').pop()) - 1;
    ensureSchoolWorkbookSchemaChunk_(ss,profile,schoolChunk,8);
    SpreadsheetApp.flush();
  } else if (job.Current_Stage === 'SEED_PRIMARY_ADMINISTRATOR') {
    var adminFileId = String(workspace.Workbook_ID || repo.findWorkspaceByApplicationId(job.Application_ID).Workbook_ID);
    var adminSpreadsheet = SpreadsheetApp.openById(adminFileId);
    seedPrimarySchoolAdministrator_(adminSpreadsheet,application,school.School_ID);
    SpreadsheetApp.flush();
    repo.updateWorkspace(school.School_ID,{Template_Version:NIW_SCHOOL_WORKBOOK_TEMPLATE_VERSION_,
      Schema_Version:NIW_SCHOOL_WORKBOOK_SCHEMA_VERSION_,Last_Successful_Step:'SEED_PRIMARY_ADMINISTRATOR'});
  } else if (job.Current_Stage === 'FINALISE_REGISTRY') {
    var completedAt = new Date().toISOString();
    repo.updateWorkspace(school.School_ID,{Provisioning_Status:'SUCCEEDED',Last_Successful_Step:'FINALISE_REGISTRY',
      Last_Error_Code:'',Updated_At:completedAt});
    repo.updateSchool(school.School_ID,{Account_Status:'AWAITING_ADMIN_ACTIVATION',Updated_At:completedAt});
    getSchoolApplicationRepository_().updateById(job.Application_ID,{
      Provisioning_Status:'SUCCEEDED',Updated_At:completedAt,Last_Review_Action:'WORKSPACE_PROVISIONED'
    });
    PropertiesService.getScriptProperties().deleteProperty('NIW_JOB_TEMPLATE_'+job.Job_ID);
  }
  repo.appendLog({Log_ID:Utilities.getUuid(),Job_ID:job.Job_ID,School_ID:school.School_ID,
    Application_ID:job.Application_ID,Step_Code:job.Current_Stage,Step_Status:'SUCCEEDED',
    Attempt_Number:Number(job.Attempt_Count||1),Resource_Type:'PROVISIONING_STAGE',
    Idempotency_Key:job.Job_ID+':'+job.Current_Stage,Actor_ID:job.Actor_ID,Actor_Email:job.Actor_Email,
    Started_At:new Date().toISOString(),Completed_At:new Date().toISOString()});
}

function getSchoolWorkspaceProvisioningJobStatus_(params) {
  assertCentralActor_(params,['NIW_SUPER_ADMIN']);
  var applicationId=cleanText_(params&&params.applicationId,100);
  var jobId=cleanText_(params&&params.jobId,100);
  if (!applicationId && !jobId) throw apiError_('INVALID_REQUEST','A valid application or job reference is required.');
  var sheet=getProvisioningJobsSheet_();
  var job=jobId?findProvisioningJobById_(sheet,jobId):findProvisioningJobByApplication_(sheet,applicationId);
  if (!job) return {applicationId:applicationId,jobId:jobId,jobStatus:'NOT_STARTED',completedStages:[]};
  var logs=getWorkspaceProvisioningRepository_().listLogs(String(job.School_ID));
  return {applicationId:String(job.Application_ID),jobId:String(job.Job_ID),schoolId:String(job.School_ID),
    jobStatus:String(job.Job_Status),currentStage:String(job.Current_Stage),
    completedStages:String(job.Completed_Stages||'').split(',').filter(Boolean),
    attemptCount:Number(job.Attempt_Count||0),lastErrorCode:String(job.Last_Error_Code||''),
    nextAttemptAt:String(job.Next_Attempt_At||''),createdAt:String(job.Created_At||''),
    updatedAt:String(job.Updated_At||''),completedAt:String(job.Completed_At||''),
    logs:logs.map(function(x){return {stepCode:String(x.Step_Code||''),stepStatus:String(x.Step_Status||''),
      attemptNumber:Number(x.Attempt_Number||0),errorCode:String(x.Error_Code||''),
      startedAt:String(x.Started_At||''),completedAt:String(x.Completed_At||'')};})};
}

function getProvisioningJobsSheet_() {
  var ss=getCentralRegistryContext_().spreadsheet;
  var sheet=ss.getSheetByName('Workspace_Provisioning_Jobs');
  if(!sheet) {
    try {
      sheet=ss.insertSheet('Workspace_Provisioning_Jobs');
    } catch (createError) {
      // Two first-time requests can race to create the table. Re-read the
      // registry before treating the second insert as a real failure.
      sheet=ss.getSheetByName('Workspace_Provisioning_Jobs');
      if(!sheet) throw createError;
    }
  }
  if(sheet.getLastRow()===0) {
    sheet.getRange(1,1,1,NIW_PROVISIONING_JOB_HEADERS_.length).setValues([NIW_PROVISIONING_JOB_HEADERS_]);
    sheet.setFrozenRows(1);
  } else {
    var h=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
    if(h.length!==NIW_PROVISIONING_JOB_HEADERS_.length) {
      throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH','Provisioning job table schema mismatch.');
    }
    NIW_PROVISIONING_JOB_HEADERS_.forEach(function(v,i){
      if(String(h[i]||'')!==v) throw apiError_('CENTRAL_REGISTRY_SCHEMA_MISMATCH','Provisioning job table schema mismatch.');
    });
  }
  return sheet;
}
function findProvisioningJobById_(sheet,id){return findProvisioningJob_(sheet,'Job_ID',id);}
function findProvisioningJobByApplication_(sheet,id){return findProvisioningJob_(sheet,'Application_ID',id);}
function findProvisioningJob_(sheet,key,value){
  if(sheet.getLastRow()<2)return null;
  var h=sheet.getRange(1,1,1,NIW_PROVISIONING_JOB_HEADERS_.length).getDisplayValues()[0];
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,h.length).getValues();
  for(var i=0;i<rows.length;i++){if(String(rows[i][h.indexOf(key)])===String(value)){
    var o={};h.forEach(function(k,j){o[k]=rows[i][j];});o.__rowNumber=i+2;return o;}}
  return null;
}
function findNextRunnableProvisioningJob_(sheet){
  var now=Date.now(), headers=NIW_PROVISIONING_JOB_HEADERS_;
  if(sheet.getLastRow()<2)return null;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  for(var i=0;i<rows.length;i++){
    var o={};headers.forEach(function(k,j){o[k]=rows[i][j];});o.__rowNumber=i+2;
    var state=String(o.Job_Status), due=new Date(String(o.Next_Attempt_At||'')).getTime();
    var expired=state==='IN_PROGRESS' && new Date(String(o.Lease_Until||'')).getTime()<now;
    if((state==='QUEUED'||state==='RETRY_PENDING'||expired) && (!Number.isFinite(due)||due<=now))return o;
  }return null;
}
function updateProvisioningJob_(sheet,row,patch){
  Object.keys(patch).forEach(function(k){var i=NIW_PROVISIONING_JOB_HEADERS_.indexOf(k);if(i>=0)sheet.getRange(row,i+1).setValue(patch[k]);});
}
function ensureProvisioningWorkerTrigger_(){
  var exists=ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='processSchoolWorkspaceProvisioningQueue_';});
  if(!exists)ScriptApp.newTrigger('processSchoolWorkspaceProvisioningQueue_').timeBased().everyMinutes(1).create();
}
function hasPendingProvisioningJobs_(sheet){
  if(sheet.getLastRow()<2)return false;
  var rows=sheet.getRange(2,1,sheet.getLastRow()-1,NIW_PROVISIONING_JOB_HEADERS_.length).getValues();
  return rows.some(function(r){return ['QUEUED','IN_PROGRESS','RETRY_PENDING'].indexOf(String(r[3]))!==-1;});
}
function removeProvisioningWorkerTriggers_(){
  ScriptApp.getProjectTriggers().forEach(function(t){if(t.getHandlerFunction()==='processSchoolWorkspaceProvisioningQueue_')ScriptApp.deleteTrigger(t);});
}


/** Serialize creation and chunk updates of the shared workbook template.
 * Web requests and time-driven workers execute as the same NiW owner account.
 */
function withSystemTemplateLock_(callback) {
  var lock = LockService.getUserLock();
  lock.waitLock(30000);
  try { return callback(); }
  finally { lock.releaseLock(); }
}

/** Find the single NiW-owned template globally so a retry can recover a file
 * created successfully immediately before a prior worker execution failed. */
function findSystemTemplateFile_(name) {
  var iterator=DriveApp.getFilesByName(name), matches=[];
  while(iterator.hasNext()) {
    var file=iterator.next();
    if(file.getMimeType()===MimeType.GOOGLE_SHEETS)matches.push(file);
  }
  if(matches.length>1)throw apiError_('DUPLICATE_WORKSPACE_RESOURCE','Multiple workbook templates share the expected name.');
  if(!matches.length)return null;
  var description=String(matches[0].getDescription()||'');
  if(description.indexOf('NIW_SYSTEM_RESOURCE;OWNER=NIW;PURPOSE=WORKBOOK_TEMPLATE')!==0) {
    throw apiError_('WORKSPACE_RESOURCE_OWNERSHIP_MISMATCH','A workbook template with the expected name is not marked as NiW-managed.');
  }
  return matches[0];
}
