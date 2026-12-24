/**
 * Staff register, employment profiles, status history and teacher assignments.
 * Staff_ID is permanent. Teaching staff are mirrored into Teachers using the
 * same ID as Teacher_ID so existing academic assignment/report references stay stable.
 */
function getSchoolStaffWorkspace_(params) {
  var context = getSchoolAcademicContext_(params);
  var migrated = staffMigrateLegacyTeachers_(context);
  var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID');
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var subjects = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId);
  var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var assignments = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId);
  var history = staffReadRows_(context.spreadsheet, 'Staff_Status_History', context.schoolId, 'Status_History_ID');
  var classMap = {}, subjectMap = {}, yearMap = {}, staffMap = {};
  classes.forEach(function (x) { classMap[String(x.Class_ID)] = x; });
  subjects.forEach(function (x) { subjectMap[String(x.Subject_ID)] = x; });
  years.forEach(function (x) { yearMap[String(x.Academic_Year_ID)] = x; });
  staff.forEach(function (x) { staffMap[String(x.Staff_ID)] = x; });
  assignments = assignments.map(function (x) {
    return Object.assign({}, x, {
      Staff_Name: staffMap[String(x.Teacher_ID)] ? staffMap[String(x.Teacher_ID)].Full_Name : '',
      Class_Name: classMap[String(x.Class_ID)] ? classMap[String(x.Class_ID)].Class_Name : '',
      Subject_Name: subjectMap[String(x.Subject_ID)] ? subjectMap[String(x.Subject_ID)].Subject_Name : '',
      Academic_Year_Name: yearMap[String(x.Academic_Year_ID)] ? yearMap[String(x.Academic_Year_ID)].Academic_Year_Name : ''
    });
  });
  assignments.sort(function (a, b) { return String(a.Staff_Name).localeCompare(String(b.Staff_Name)); });
  staff = staff.map(function (x) {
    x.Assigned_Classes = assignments.filter(function (a) {
      return String(a.Teacher_ID) === String(x.Teacher_ID || x.Staff_ID) &&
        String(a.Assignment_Status).toUpperCase() === 'ACTIVE';
    }).map(function (a) { return a.Class_Name; }).filter(Boolean).filter(function (v, i, arr) { return arr.indexOf(v) === i; }).join(', ');
    return x;
  });
  staff.sort(function (a, b) { return String(a.Full_Name).localeCompare(String(b.Full_Name)); });
  return {
    staff: staff,
    classes: classes.filter(function (x) { return String(x.Class_Status).toUpperCase() === 'ACTIVE'; }),
    subjects: subjects.filter(function (x) { return String(x.Subject_Status).toUpperCase() === 'ACTIVE'; }),
    academicYears: years.filter(function (x) { return String(x.Academic_Year_Status).toUpperCase() === 'ACTIVE'; }),
    assignments: assignments,
    statusHistory: history,
    summary: {
      total: staff.length,
      activeTeachers: staff.filter(function (x) { return x.Staff_Category === 'TEACHING' && x.Staff_Status === 'ACTIVE'; }).length,
      nonTeachingStaff: staff.filter(function (x) { return x.Staff_Category === 'NON_TEACHING' && x.Staff_Status === 'ACTIVE'; }).length,
      onLeave: staff.filter(function (x) { return x.Staff_Status === 'ON_LEAVE'; }).length,
      inactive: staff.filter(function (x) { return x.Staff_Status === 'INACTIVE'; }).length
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
  var role = staffText_(input.role, 100, 'Enter the staff member’s role or designation.');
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
    var staffRow = staffAppendRecord_(context.spreadsheet, 'Staff', record);
    var teacherRow = 0;
    try {
      if (category === 'TEACHING') teacherRow = staffSyncTeacher_(context.spreadsheet, record);
      writeAcademicAudit_(context, 'CREATE_STAFF', 'STAFF', 'STAFF', id, 'Registered ' + record.Full_Name + ' as ' + category.toLowerCase() + ' staff.');
    } catch (error) {
      if (teacherRow) staffDeleteRow_(context.spreadsheet, 'Teachers', 'Teacher_ID', id, context.schoolId);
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

function updateSchoolStaffStatus_(params) {
  var id = staffText_(params.staffId, 100, 'A valid Staff ID is required.');
  var nextStatus = staffText_(params.status, 30, 'Select a staff status.').toUpperCase();
  var effectiveDate = staffDate_(params.effectiveDate || new Date().toISOString().slice(0, 10), 'Enter a valid effective date.');
  var reason = staffText_(params.reason, 300, 'Provide a reason for the status change.');
  if (['ACTIVE', 'INACTIVE', 'ON_LEAVE'].indexOf(nextStatus) < 0) throw apiError_('INVALID_STAFF_STATUS', 'Choose Active, Inactive or On leave.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Staff'), found = staffFindRow_(sheet, 'Staff_ID', id, context.schoolId);
    if (!found) throw apiError_('STAFF_NOT_FOUND', 'The staff record could not be found in this school.');
    var before = found.values.slice(), record = staffObject_(found.headers, before);
    var previous = String(record.Staff_Status || 'ACTIVE').toUpperCase();
    if (previous === nextStatus) throw apiError_('STAFF_STATUS_UNCHANGED', 'The staff member already has this status.');
    record.Staff_Status = nextStatus; record.Updated_At = new Date().toISOString();
    staffWriteRecord_(sheet, found.rowNumber, found.headers, record);
    var history = {
      Status_History_ID: academicId_('STH'), School_ID: context.schoolId, Staff_ID: id,
      Previous_Status: previous, New_Status: nextStatus, Effective_Date: effectiveDate,
      Reason: reason, Changed_By: context.membership.userId || '', Created_At: new Date().toISOString()
    };
    var historyRow = 0, assignmentSnapshots = [];
    try {
      historyRow = staffAppendRecord_(context.spreadsheet, 'Staff_Status_History', history);
      if (record.Staff_Category === 'TEACHING') {
        assignmentSnapshots = staffAdjustAssignmentsForStatus_(context, id, previous, nextStatus, effectiveDate);
        staffSyncTeacher_(context.spreadsheet, record);
      }
      writeAcademicAudit_(context, 'CHANGE_STAFF_STATUS', 'STAFF', 'STAFF', id, 'Changed ' + record.Full_Name + ' from ' + previous + ' to ' + nextStatus + '. Reason: ' + reason);
    } catch (error) {
      sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]);
      staffRestoreAssignmentSnapshots_(context.spreadsheet, assignmentSnapshots);
      if (historyRow) staffDeleteRow_(context.spreadsheet, 'Staff_Status_History', 'Status_History_ID', history.Status_History_ID, context.schoolId);
      if (record.Staff_Category === 'TEACHING') staffSyncTeacher_(context.spreadsheet, staffObject_(found.headers, before));
      throw error;
    }
    return { staff: record, history: history };
  } finally { lock.releaseLock(); }
}

function createSchoolStaffAssignment_(params) {
  var staffId = staffText_(params.staffId, 100, 'Select a teaching staff member.');
  var classId = staffText_(params.classId, 100, 'Select a class.');
  var yearId = staffText_(params.academicYearId, 100, 'Select an academic year.');
  var subjectId = String(params.subjectId || '').trim();
  var startDate = staffDate_(params.startDate || new Date().toISOString().slice(0, 10), 'Enter a valid assignment start date.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var staff = staffReadRows_(context.spreadsheet, 'Staff', context.schoolId, 'Staff_ID').find(function (x) { return String(x.Staff_ID) === staffId; });
    if (!staff) throw apiError_('STAFF_NOT_FOUND', 'The selected staff member was not found.');
    if (staff.Staff_Category !== 'TEACHING' || staff.Staff_Status !== 'ACTIVE') throw apiError_('STAFF_NOT_ASSIGNABLE', 'Only active teaching staff can receive class or subject assignments.');
    var cls = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId).find(function (x) { return String(x.Class_ID) === classId && String(x.Class_Status).toUpperCase() === 'ACTIVE'; });
    if (!cls) throw apiError_('CLASS_NOT_FOUND', 'Select an active class belonging to this school.');
    var year = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId).find(function (x) { return String(x.Academic_Year_ID) === yearId && String(x.Academic_Year_Status).toUpperCase() === 'ACTIVE'; });
    if (!year) throw apiError_('ACADEMIC_YEAR_NOT_FOUND', 'Select an active academic year belonging to this school.');
    var subject = null;
    if (subjectId) {
      subject = readAcademicRows_(context.spreadsheet, 'Subjects', context.schoolId).find(function (x) { return String(x.Subject_ID) === subjectId && String(x.Subject_Status).toUpperCase() === 'ACTIVE'; });
      if (!subject) throw apiError_('SUBJECT_NOT_FOUND', 'Select an active subject belonging to this school.');
    }
    var assignments = readAcademicRows_(context.spreadsheet, 'Teacher_Assignments', context.schoolId);
    if (assignments.some(function (x) {
      return String(x.Teacher_ID) === staffId && String(x.Class_ID) === classId &&
        String(x.Subject_ID || '') === subjectId && String(x.Academic_Year_ID) === yearId &&
        String(x.Assignment_Status).toUpperCase() === 'ACTIVE';
    })) throw apiError_('DUPLICATE_STAFF_ASSIGNMENT', 'This teaching assignment already exists.');
    var now = new Date().toISOString();
    var record = {
      Assignment_ID: academicId_('TAS'), School_ID: context.schoolId, Teacher_ID: staff.Teacher_ID || staff.Staff_ID,
      Class_ID: classId, Subject_ID: subjectId, Assignment_Type: subjectId ? 'SUBJECT_TEACHER' : 'CLASS_TEACHER',
      Academic_Year_ID: yearId, Start_Date: startDate, End_Date: '', Assignment_Status: 'ACTIVE',
      Assigned_By: context.membership.userId || '', Created_At: now
    };
    var row = staffAppendRecord_(context.spreadsheet, 'Teacher_Assignments', record);
    try {
      writeAcademicAudit_(context, 'ASSIGN_STAFF', 'STAFF', 'STAFF_ASSIGNMENT', record.Assignment_ID,
        'Assigned ' + staff.Full_Name + ' to ' + cls.Class_Name + (subject ? ' / ' + subject.Subject_Name : ' as class teacher') + '.');
    } catch (error) {
      staffDeleteRow_(context.spreadsheet, 'Teacher_Assignments', 'Assignment_ID', record.Assignment_ID, context.schoolId);
      throw error;
    }
    return record;
  } finally { lock.releaseLock(); }
}

function endSchoolStaffAssignment_(params) {
  var id = staffText_(params.assignmentId, 100, 'Select a valid assignment.');
  var endDate = staffDate_(params.endDate || new Date().toISOString().slice(0, 10), 'Enter a valid assignment end date.');
  var context = getSchoolAcademicContext_(params);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
    var found = staffFindRow_(sheet, 'Assignment_ID', id, context.schoolId);
    if (!found) throw apiError_('STAFF_ASSIGNMENT_NOT_FOUND', 'The assignment could not be found.');
    var before = found.values.slice(), record = staffObject_(found.headers, before);
    if (String(record.Assignment_Status).toUpperCase() !== 'ACTIVE') throw apiError_('STAFF_ASSIGNMENT_NOT_ACTIVE', 'This assignment is not active.');
    if (record.Start_Date && endDate < String(record.Start_Date)) throw apiError_('INVALID_ASSIGNMENT_DATES', 'The assignment end date cannot be before its start date.');
    record.End_Date = endDate; record.Assignment_Status = 'ENDED';
    staffWriteRecord_(sheet, found.rowNumber, found.headers, record);
    try { writeAcademicAudit_(context, 'END_STAFF_ASSIGNMENT', 'STAFF', 'STAFF_ASSIGNMENT', id, 'Ended teaching assignment ' + id + '.'); }
    catch (error) { sheet.getRange(found.rowNumber, 1, 1, found.headers.length).setValues([before]); throw error; }
    return record;
  } finally { lock.releaseLock(); }
}

function staffAdjustAssignmentsForStatus_(context, staffId, previousStatus, nextStatus, effectiveDate) {
  var sheet = context.spreadsheet.getSheetByName('Teacher_Assignments');
  var headers = staffHeaders_(sheet), values = sheet.getDataRange().getValues();
  var schoolIndex = headers.indexOf('School_ID'), teacherIndex = headers.indexOf('Teacher_ID');
  var statusIndex = headers.indexOf('Assignment_Status'), endIndex = headers.indexOf('End_Date');
  if (schoolIndex < 0 || teacherIndex < 0 || statusIndex < 0 || endIndex < 0) {
    throw apiError_('SCHOOL_WORKBOOK_SCHEMA_MISMATCH', 'The teacher assignment worksheet has an incompatible structure.');
  }
  var snapshots = [];
  try {
    for (var i = 1; i < values.length; i++) {
      if (String(values[i][schoolIndex] || '') !== context.schoolId || String(values[i][teacherIndex] || '') !== staffId) continue;
      var current = String(values[i][statusIndex] || '').toUpperCase(), next = current, endDate = values[i][endIndex] || '';
      if (nextStatus === 'ON_LEAVE' && current === 'ACTIVE') next = 'SUSPENDED';
      else if (nextStatus === 'INACTIVE' && (current === 'ACTIVE' || current === 'SUSPENDED')) { next = 'ENDED'; endDate = effectiveDate; }
      else if (nextStatus === 'ACTIVE' && previousStatus === 'ON_LEAVE' && current === 'SUSPENDED') { next = 'ACTIVE'; endDate = ''; }
      if (next === current && endDate === values[i][endIndex]) continue;
      snapshots.push({ rowNumber: i + 1, values: values[i].slice() });
      var updated = values[i].slice(); updated[statusIndex] = next; updated[endIndex] = endDate;
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([updated]);
    }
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
  return status === 'ON_LEAVE' || status === 'ON LEAVE' ? 'ON_LEAVE' : status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
}
