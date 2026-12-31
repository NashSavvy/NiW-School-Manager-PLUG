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
