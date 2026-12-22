'use strict';
const COUNTABLE_DAY_STATUSES = new Set(['OPEN', 'HALF_DAY']);
const ATTENDED_STATUSES = new Set(['PRESENT', 'LATE']);
const VALID_ATTENDANCE_STATUSES = new Set(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED']);
function normaliseDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  const text = String(value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '';
}
function asBoolean(value) { return value === true || String(value).toUpperCase() === 'TRUE'; }
/** School_Attendance_Days defines the denominator; Attendance_Records supplies the learner numerator. */
function computeLearnerTermAttendance({ schoolDays, attendanceRecords, learnerId, schoolId, academicYearId, termId, classId, educationLevel }) {
  if (!learnerId || !schoolId || !academicYearId || !termId) throw new TypeError('learnerId, schoolId, academicYearId and termId are required.');
  const days = Array.isArray(schoolDays) ? schoolDays : [];
  const records = Array.isArray(attendanceRecords) ? attendanceRecords : [];
  const candidatesByDate = new Map();
  for (const day of days) {
    if (String(day.School_ID || day.schoolId || '') !== String(schoolId)) continue;
    if (String(day.Academic_Year_ID || day.academicYearId || '') !== String(academicYearId)) continue;
    if (String(day.Term_ID || day.termId || '') !== String(termId)) continue;
    const date = normaliseDate(day.Attendance_Date || day.attendanceDate);
    if (!date) continue;
    const scopeType = String(day.Attendance_Scope_Type || day.attendanceScopeType || 'SCHOOL').toUpperCase();
    const scopeId = String(day.Scope_ID || day.scopeId || '');
    let specificity = -1;
    if (scopeType === 'SCHOOL' && !scopeId) specificity = 0;
    if (scopeType === 'EDUCATION_LEVEL' && educationLevel && scopeId === String(educationLevel)) specificity = 1;
    if (scopeType === 'CLASS' && classId && scopeId === String(classId)) specificity = 2;
    if (specificity < 0) continue;
    if (!candidatesByDate.has(date)) candidatesByDate.set(date, []);
    candidatesByDate.get(date).push({ day, specificity });
  }
  const applicableDayByDate = new Map();
  for (const [date, candidates] of candidatesByDate.entries()) {
    const maxSpecificity = Math.max(...candidates.map((candidate) => candidate.specificity));
    const highest = candidates.filter((candidate) => candidate.specificity === maxSpecificity);
    if (highest.length > 1) throw new Error(`Duplicate attendance-day declaration for ${date} at the same scope.`);
    const selected = highest[0].day;
    const status = String(selected.Day_Status || selected.dayStatus || '').toUpperCase();
    if (COUNTABLE_DAY_STATUSES.has(status) && asBoolean(selected.Is_Countable_Day ?? selected.isCountableDay)) applicableDayByDate.set(date, selected);
  }
  const statusByDate = new Map();
  for (const record of records) {
    if (String(record.School_ID || record.schoolId || '') !== String(schoolId)) continue;
    if (String(record.Learner_ID || record.learnerId || '') !== String(learnerId)) continue;
    if (String(record.Academic_Year_ID || record.academicYearId || '') !== String(academicYearId)) continue;
    if (String(record.Term_ID || record.termId || '') !== String(termId)) continue;
    if (classId && String(record.Class_ID || record.classId || '') !== String(classId)) continue;
    const date = normaliseDate(record.Attendance_Date || record.attendanceDate);
    if (!date || !applicableDayByDate.has(date)) continue;
    const status = String(record.Attendance_Status || record.attendanceStatus || '').toUpperCase();
    if (!VALID_ATTENDANCE_STATUSES.has(status)) continue;
    if (!statusByDate.has(date)) statusByDate.set(date, new Set());
    statusByDate.get(date).add(status);
  }
  let attendedDays = 0, absentDays = 0, excusedDays = 0, unrecordedDays = 0;
  for (const date of applicableDayByDate.keys()) {
    const statuses = statusByDate.get(date);
    if (!statuses || statuses.size === 0) unrecordedDays += 1;
    else if ([...statuses].some((status) => ATTENDED_STATUSES.has(status))) attendedDays += 1;
    else if (statuses.has('ABSENT')) absentDays += 1;
    else if (statuses.has('EXCUSED')) excusedDays += 1;
    else unrecordedDays += 1;
  }
  const totalSchoolAttendanceDays = applicableDayByDate.size;
  return {
    learnerId: String(learnerId), academicYearId: String(academicYearId), termId: String(termId),
    numberAttended: attendedDays, totalSchoolAttendanceDays, absentDays, excusedDays,
    unrecordedAttendanceDays: unrecordedDays,
    attendancePercentage: totalSchoolAttendanceDays === 0 ? null : Number(((attendedDays / totalSchoolAttendanceDays) * 100).toFixed(1)),
    attendanceRegisterComplete: unrecordedDays === 0,
  };
}
module.exports = { computeLearnerTermAttendance, normaliseDate };
