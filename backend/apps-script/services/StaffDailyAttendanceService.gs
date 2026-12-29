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
    var existingRow = submissionRows.slice(1).filter(function (row) {
      return String(row[submissionIndex('School_ID')] || '') === String(params.schoolId) &&
        String(row[submissionIndex('Class_ID')] || '') === assignment.classId &&
        staffAttendanceDateText_(row[submissionIndex('Attendance_Date')]) === today &&
        String(row[submissionIndex('Session')] || '') === 'FULL_DAY' &&
        ['PENDING', 'APPROVED'].indexOf(String(row[submissionIndex('Submission_Status')] || '')) >= 0;
    })[0];
    if (existingRow) {
      existingSubmission = {
        submissionId: String(existingRow[submissionIndex('Submission_ID')] || ''),
        submissionStatus: String(existingRow[submissionIndex('Submission_Status')] || ''),
        recordedCount: Number(existingRow[submissionIndex('Recorded_Count')] || 0),
        unrecordedCount: Number(existingRow[submissionIndex('Unrecorded_Count')] || 0)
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
  if (register.existingSubmission) {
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
