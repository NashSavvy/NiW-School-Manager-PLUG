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
        reviewNotes: String(existingRow[submissionIndex('Review_Notes')] || ''),
        parentSubmissionId: submissionIndex('Parent_Submission_ID') >= 0 ? String(existingRow[submissionIndex('Parent_Submission_ID')] || '') : '',
        revisionNumber: submissionIndex('Revision_Number') >= 0 ? Number(existingRow[submissionIndex('Revision_Number')] || 1) : 1
      };
    }
  }

  if (existingSubmission && existingSubmission.submissionStatus === 'RETURNED') {
    var submissionItemsSheet = ss.getSheetByName('Attendance_Submission_Items');
    if (submissionItemsSheet && submissionItemsSheet.getLastRow() > 1) {
      var itemValues = submissionItemsSheet.getDataRange().getValues();
      var itemHeaders = itemValues[0].map(function (value) { return String(value || '').trim(); });
      var itemIndex = function (name) { return itemHeaders.indexOf(name); };
      existingSubmission.entries = itemValues.slice(1).filter(function (row) {
        return String(row[itemIndex('School_ID')] || '') === String(params.schoolId) &&
          String(row[itemIndex('Submission_ID')] || '') === existingSubmission.submissionId;
      }).map(function (row) {
        return {
          learnerId: String(row[itemIndex('Learner_ID')] || ''),
          status: String(row[itemIndex('Attendance_Status')] || '').toUpperCase(),
          reason: String(row[itemIndex('Reason')] || ''),
          correctionFlag: itemIndex('Correction_Flag') >= 0 && String(row[itemIndex('Correction_Flag')] || '').toUpperCase() === 'YES',
          correctionReason: itemIndex('Correction_Reason') >= 0 ? String(row[itemIndex('Correction_Reason')] || '') : ''
        };
      });
      existingSubmission.correctionLearnerIds = existingSubmission.entries.filter(function (entry) {
        return entry.correctionFlag;
      }).map(function (entry) { return entry.learnerId; });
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
      'Submit the complete class register with at least one marked learner.');
  }
  var seen = {}, markedEntries = [];
  entries.forEach(function (entry) {
    var learnerId = String(entry.learnerId || '');
    var status = String(entry.status || '').toUpperCase();
    if (!learnerId || seen[learnerId]) {
      throw apiError_('ATTENDANCE_DUPLICATE_LEARNER',
        'The attendance list contains a missing or duplicate learner.');
    }
    if (status && ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'].indexOf(status) < 0) {
      throw apiError_('INVALID_ATTENDANCE_STATUS',
        'Use Present, Late, Absent or Excused for marked learners.');
    }
    if (status) markedEntries.push(entry);
    seen[learnerId] = true;
  });
  if (!markedEntries.length) {
    throw apiError_('ATTENDANCE_ENTRIES_REQUIRED',
      'Mark at least one learner before submitting attendance.');
  }

  var register = getSchoolStaffAttendanceRegister_({
    firebaseUid: params.firebaseUid,
    schoolId: params.schoolId,
    assignmentId: assignmentId
  });
  if (entries.length !== register.learners.length ||
      register.learners.some(function (learner) { return !seen[learner.learnerId]; })) {
    throw apiError_('ATTENDANCE_REGISTER_INCOMPLETE',
      'Resubmit every learner in the class register, including unchanged and unmarked learners.');
  }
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
      Recorded_Count: markedEntries.length,
      Unrecorded_Count: register.learners.length - markedEntries.length,
      Created_At: now,
      Updated_At: now,
      Parent_Submission_ID: register.existingSubmission && register.existingSubmission.submissionStatus === 'RETURNED'
        ? (register.existingSubmission.parentSubmissionId || register.existingSubmission.submissionId) : '',
      Revision_Number: register.existingSubmission && register.existingSubmission.submissionStatus === 'RETURNED'
        ? Number(register.existingSubmission.revisionNumber || 1) + 1 : 1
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
        Attendance_Status: String(entry.status || '').toUpperCase(),
        Reason: String(entry.reason || '').trim(),
        Created_At: now,
        Correction_Flag: '',
        Correction_Reason: ''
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
        Change_Summary: 'Submitted full class register with ' + markedEntries.length + ' marked learner records; ' +
          (register.learners.length - markedEntries.length) + ' remain unrecorded.',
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
      recordedCount: markedEntries.length,
      unrecordedCount: register.learners.length - markedEntries.length,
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
    return {submissionId:id,classId:String(x.Class_ID||''),className:classes[String(x.Class_ID)]||'Unknown class',academicYearId:String(x.Academic_Year_ID||''),termId:String(x.Term_ID||''),attendanceDate:staffAttendanceDateText_(x.Attendance_Date),session:String(x.Session||''),status:String(x.Submission_Status||'').toUpperCase(),submittedBy:String(x.Submitted_By||''),submittedByName:staff[String(x.Submitted_By)]||String(x.Submitted_By||'Unknown staff'),submittedAt:String(x.Submitted_At||''),reviewedBy:String(x.Reviewed_By||''),reviewedAt:String(x.Reviewed_At||''),reviewNotes:String(x.Review_Notes||''),learnerCount:Number(x.Learner_Count||0),recordedCount:Number(x.Recorded_Count||entries.filter(function(y){return String(y.Attendance_Status||'').trim();}).length),unrecordedCount:Number(x.Unrecorded_Count||0),parentSubmissionId:String(x.Parent_Submission_ID||''),revisionNumber:Number(x.Revision_Number||1),counts:counts};
  }).sort(function(a,b){return String(b.attendanceDate).localeCompare(String(a.attendanceDate))||String(b.submittedAt).localeCompare(String(a.submittedAt));});
  var selected=submissions.filter(function(x){return x.submissionId===String(params.submissionId||'');})[0]||null;
  if(selected)selected.entries=items.filter(function(x){return String(x.Submission_ID)===selected.submissionId;}).map(function(x){var l=learners[String(x.Learner_ID)]||{};return {learnerId:String(x.Learner_ID||''),fullName:l.name||'Learner record unavailable',admissionNumber:l.admissionNumber||'',status:String(x.Attendance_Status||'').toUpperCase(),reason:String(x.Reason||''),correctionFlag:String(x.Correction_Flag||'').toUpperCase()==='YES',correctionReason:String(x.Correction_Reason||'')};}).sort(function(a,b){return a.fullName.localeCompare(b.fullName);});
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
    var markedEntries=entries.filter(function(x){return String(x[it.ix('Attendance_Status')]||'').trim()!=='';});
    if(!markedEntries.length)throw apiError_('ATTENDANCE_SUBMISSION_EMPTY','There are no marked learners to review.');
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
      var seen={},rowsToWrite=markedEntries.map(function(x){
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
    var correctionItems=Array.isArray(params.correctionItems)?params.correctionItems:[];
    var correctionByLearner={};
    correctionItems.forEach(function(item){
      var learnerId=String(item.learnerId||''), learnerReason=String(item.reason||'').trim();
      if(!learnerId||correctionByLearner[learnerId]!==undefined||learnerReason.length>500)throw apiError_('ATTENDANCE_CORRECTION_FLAGS_INVALID','Correction flags must contain unique learner IDs and notes within 500 characters.');
      correctionByLearner[learnerId]=learnerReason;
    });
    var allowedItemIds={};
    entries.forEach(function(entry){allowedItemIds[String(entry[it.ix('Learner_ID')])]=true;});
    Object.keys(correctionByLearner).forEach(function(learnerId){
      if(!allowedItemIds[learnerId])throw apiError_('ATTENDANCE_CORRECTION_LEARNER_INVALID','A correction flag references a learner outside this submission.');
    });
    var itemCorrectionFlagIndex=it.ix('Correction_Flag'), itemCorrectionReasonIndex=it.ix('Correction_Reason');
    var oldCorrectionValues=entries.map(function(entry){
      return {row:it.r.indexOf(entry)+2,flag:itemCorrectionFlagIndex>=0?entry[itemCorrectionFlagIndex]:'',reason:itemCorrectionReasonIndex>=0?entry[itemCorrectionReasonIndex]:''};
    });
    entries.forEach(function(entry){
      var learnerId=String(entry[it.ix('Learner_ID')]), sheetRow=it.r.indexOf(entry)+2;
      if(itemCorrectionFlagIndex>=0)ih.getRange(sheetRow,itemCorrectionFlagIndex+1).setValue(Object.prototype.hasOwnProperty.call(correctionByLearner,learnerId)?'YES':'');
      if(itemCorrectionReasonIndex>=0)ih.getRange(sheetRow,itemCorrectionReasonIndex+1).setValue(correctionByLearner[learnerId]||'');
    });
    var updateIndex=s.ix('Updated_At');
    sh.getRange(target,s.ix('Submission_Status')+1).setValue('RETURNED');sh.getRange(target,s.ix('Reviewed_By')+1).setValue(reviewer);sh.getRange(target,s.ix('Reviewed_At')+1).setValue(now);sh.getRange(target,s.ix('Review_Notes')+1).setValue(reason);if(s.ix('Updated_At')>=0)sh.getRange(target,s.ix('Updated_At')+1).setValue(now);
    try {
      var auditSheet=ss.getSheetByName('School_Audit_Logs');
      if(auditSheet&&auditSheet.getLastColumn()>0){var auditHeaders=auditSheet.getRange(1,1,1,auditSheet.getLastColumn()).getDisplayValues()[0].map(function(v){return String(v||'').trim();});var auditRecord={Log_ID:'LOG-'+Utilities.getUuid().replace(/-/g,'').substring(0,16).toUpperCase(),School_ID:String(context.schoolId),User_ID:reviewer,Action:'RETURN_ATTENDANCE',Module:'ATTENDANCE',Entity_Type:'ATTENDANCE_SUBMISSION',Entity_ID:id,Timestamp:now,Change_Summary:'Returned attendance submission for correction: '+reason,Outcome:'SUCCESS',Request_ID:''};auditSheet.appendRow(auditHeaders.map(function(h){return Object.prototype.hasOwnProperty.call(auditRecord,h)?auditRecord[h]:'';}));}
    } catch (auditError) {
      sh.getRange(target,s.ix('Submission_Status')+1).setValue('PENDING');
      sh.getRange(target,s.ix('Reviewed_By')+1).setValue('');
      sh.getRange(target,s.ix('Reviewed_At')+1).setValue('');
      sh.getRange(target,s.ix('Review_Notes')+1).setValue('');
      if(updateIndex>=0)sh.getRange(target,updateIndex+1).setValue(String(row[updateIndex]||''));
      oldCorrectionValues.forEach(function(value){
        if(itemCorrectionFlagIndex>=0)ih.getRange(value.row,itemCorrectionFlagIndex+1).setValue(value.flag);
        if(itemCorrectionReasonIndex>=0)ih.getRange(value.row,itemCorrectionReasonIndex+1).setValue(value.reason);
      });
      throw auditError;
    }
    return {submissionId:id,status:'RETURNED',reviewedAt:now,correctionLearnerCount:Object.keys(correctionByLearner).length};
  }finally{lock.releaseLock();}
}
