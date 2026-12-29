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

/**
 * Returns the signed-in staff member's attendance scope.
 * Identity is re-resolved from Firebase UID; no client-supplied Staff ID is trusted.
 * Only effective Class Manager assignments grant daily class-register access.
 */
function getSchoolStaffAttendanceContext_(params) {
  var schoolId = String(params.schoolId || '').trim();
  var firebaseUid = String(params.firebaseUid || '').trim();
  if (!/^SCH-[0-9]{6}$/.test(schoolId) || !/^[A-Za-z0-9_-]{10,128}$/.test(firebaseUid)) {
    throw apiError_('STAFF_MEMBERSHIP_NOT_FOUND', 'Staff attendance access could not be verified.');
  }

  var membership = getSchoolStaffMembership_({ schoolId: schoolId, firebaseUid: firebaseUid });
  var context = getSchoolAcademicContext_({ schoolId: membership.schoolId });
  var today = Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd');
  var assignments = readAcademicRows_(context.spreadsheet, 'Class_Management_Assignments', context.schoolId);
  var classes = readAcademicRows_(context.spreadsheet, 'Classes', context.schoolId);
  var years = readAcademicRows_(context.spreadsheet, 'Academic_Years', context.schoolId);
  var terms = readAcademicRows_(context.spreadsheet, 'Academic_Terms', context.schoolId);
  var classMap = {}, yearMap = {}, termMap = {};
  classes.forEach(function (item) { classMap[String(item.Class_ID)] = item; });
  years.forEach(function (item) { yearMap[String(item.Academic_Year_ID)] = item; });
  terms.forEach(function (item) { termMap[String(item.Term_ID)] = item; });

  var scoped = assignments.filter(function (item) {
    return String(item.School_ID) === context.schoolId &&
      String(item.Staff_ID) === membership.staffId &&
      staffClassManagementAssignmentIsDisplayable_(item, classMap, yearMap, termMap, today);
  }).map(function (item) {
    var effective = staffClassManagementAssignmentIsEffective_(item, classMap, yearMap, termMap, today);
    var schoolClass = classMap[String(item.Class_ID)];
    var year = yearMap[String(item.Academic_Year_ID)];
    var term = item.Term_ID ? termMap[String(item.Term_ID)] : null;
    return {
      assignmentId: String(item.Management_Assignment_ID || ''),
      classId: String(item.Class_ID),
      className: String(schoolClass.Class_Name || ''),
      educationLevel: String(schoolClass.Education_Level || ''),
      academicYearId: String(item.Academic_Year_ID),
      academicYearName: String(year.Academic_Year_Name || ''),
      termId: String(item.Term_ID || ''),
      termName: term ? String(term.Term_Name || '') : 'All terms',
      startDate: String(item.Start_Date || ''),
      endDate: String(item.End_Date || ''),
      status: effective ? 'ACTIVE' : 'SCHEDULED',
      canRecordAttendance: effective
    };
  }).sort(function (a, b) {
    return a.className.localeCompare(b.className) || a.startDate.localeCompare(b.startDate);
  });

  return {
    staffId: membership.staffId,
    schoolId: membership.schoolId,
    schoolCode: membership.schoolCode,
    schoolName: membership.schoolName,
    asOfDate: today,
    assignments: scoped,
    activeAssignments: scoped.filter(function (item) { return item.canRecordAttendance; }),
    scheduledAssignments: scoped.filter(function (item) { return !item.canRecordAttendance; })
  };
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
