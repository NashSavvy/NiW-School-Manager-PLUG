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
