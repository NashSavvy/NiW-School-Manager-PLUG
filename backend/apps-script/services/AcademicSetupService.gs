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
    activeClasses: classes.filter(function (item) { return String(item.Class_Status).toUpperCase() === 'ACTIVE'; })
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

function deactivateSchoolClass_(params) {
  var classId = academicText_(params.classId, 80, 'Select a valid class.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Classes');
    if (!sheet || sheet.getLastRow() < 1) {
      throw apiError_('SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE', 'The Classes worksheet is unavailable.');
    }
    var values = sheet.getDataRange().getValues();
    var headers = values[0].map(function (value) { return String(value || '').trim(); });
    validateAcademicHeaders_(headers, 'Classes');
    var schoolIndex = headers.indexOf('School_ID');
    var idIndex = headers.indexOf('Class_ID');
    var statusIndex = headers.indexOf('Class_Status');
    var updatedIndex = headers.indexOf('Updated_At');
    var rowNumber = -1;
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][schoolIndex] || '') === context.schoolId &&
          String(values[i][idIndex] || '') === classId) {
        if (rowNumber !== -1) {
          throw apiError_('DUPLICATE_CLASS_ID', 'The class identifier is duplicated in this school workbook. No changes were made.');
        }
        rowNumber = i + 1;
      }
    }
    if (rowNumber < 0) {
      throw apiError_('CLASS_NOT_FOUND', 'The selected class could not be found in this school workspace.');
    }

    var previousStatus = String(values[rowNumber - 1][statusIndex] || '').trim().toUpperCase();
    if (previousStatus === 'INACTIVE') {
      return { classId: classId, classStatus: 'INACTIVE', alreadyInactive: true };
    }
    if (previousStatus !== 'ACTIVE') {
      throw apiError_('INVALID_CLASS_STATUS', 'Only an active class can be deactivated.');
    }

    var previousUpdatedAt = updatedIndex >= 0 ? values[rowNumber - 1][updatedIndex] : null;
    var now = new Date().toISOString();
    sheet.getRange(rowNumber, statusIndex + 1).setValue('INACTIVE');
    if (updatedIndex >= 0) sheet.getRange(rowNumber, updatedIndex + 1).setValue(now);
    try {
      var className = String(values[rowNumber - 1][headers.indexOf('Class_Name')] || classId);
      var classCode = String(values[rowNumber - 1][headers.indexOf('Class_Code')] || '');
      writeAcademicAudit_(context, 'DEACTIVATE_CLASS', 'ACADEMICS', 'CLASS', classId,
        'Class ' + className + (classCode ? ' (' + classCode + ')' : '') +
        ' status changed from ' + previousStatus + ' to INACTIVE.');
    } catch (auditError) {
      sheet.getRange(rowNumber, statusIndex + 1).setValue(values[rowNumber - 1][statusIndex]);
      if (updatedIndex >= 0) sheet.getRange(rowNumber, updatedIndex + 1).setValue(previousUpdatedAt);
      throw auditError;
    }
    return { classId: classId, classStatus: 'INACTIVE', previousStatus: previousStatus, deactivatedAt: now };
  } finally {
    lock.releaseLock();
  }
}

function getSchoolAcademicContext_(params) {
  var membership = getSchoolAdminMembership_(params);
  var central = getCentralRegistryContext_().spreadsheet;
  var workspace = findCentralRecord_(central.getSheetByName('Workspace_Registry'), 'School_ID', membership.schoolId);
  if (!workspace || String(workspace.Provisioning_Status) !== 'SUCCEEDED' || !workspace.Workbook_ID) {
    throw apiError_('SCHOOL_WORKSPACE_UNAVAILABLE', 'The school workspace is not currently available.');
  }
  var spreadsheet = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  return { membership: membership, schoolId: String(membership.schoolId), spreadsheet: spreadsheet };
}

const ACADEMIC_REQUIRED_HEADERS_ = {
  Academic_Years: ['Academic_Year_ID', 'School_ID', 'Academic_Year_Name', 'Start_Date', 'End_Date', 'Academic_Year_Status', 'Is_Current', 'Created_At', 'Updated_At'],
  Academic_Terms: ['Term_ID', 'School_ID', 'Academic_Year_ID', 'Term_Name', 'Term_Order', 'Start_Date', 'End_Date', 'Term_Status', 'Is_Current', 'Score_Entry_Status', 'Created_At', 'Updated_At'],
  Classes: ['Class_ID', 'School_ID', 'Class_Code', 'Class_Name', 'Education_Level', 'Grade_Order', 'Section', 'Capacity', 'Class_Status', 'Created_At', 'Updated_At'],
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
