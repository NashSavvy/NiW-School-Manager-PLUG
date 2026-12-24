'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { computeLearnerTermAttendance } = require('../server/domain/attendance-summary');
const schoolDays = ['2027-01-04','2027-01-05','2027-01-06','2027-01-07','2027-01-08'].map((date,index)=>({
  School_ID:'SCH-000001',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:date,
  Day_Status:index===4?'CLOSED':'OPEN',Is_Countable_Day:index!==4,Attendance_Scope_Type:'SCHOOL',Scope_ID:''
}));
function input(overrides={}) { return {schoolDays,attendanceRecords:[],learnerId:'LRN-000001',schoolId:'SCH-000001',academicYearId:'AY-2026-27',termId:'TERM-1',classId:'CLASS-BASIC-2',educationLevel:'PRIMARY',...overrides}; }
test('uses school-open days as denominator and distinct learner dates as numerator',()=>{
  const result=computeLearnerTermAttendance(input({attendanceRecords:[
    {School_ID:'SCH-000001',Learner_ID:'LRN-000001',Class_ID:'CLASS-BASIC-2',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-04',Attendance_Status:'PRESENT'},
    {School_ID:'SCH-000001',Learner_ID:'LRN-000001',Class_ID:'CLASS-BASIC-2',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-05',Attendance_Status:'LATE'},
    {School_ID:'SCH-000001',Learner_ID:'LRN-000001',Class_ID:'CLASS-BASIC-2',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-05',Attendance_Status:'PRESENT'},
    {School_ID:'SCH-000001',Learner_ID:'LRN-000001',Class_ID:'CLASS-BASIC-2',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-06',Attendance_Status:'ABSENT'},
    {School_ID:'SCH-000001',Learner_ID:'LRN-000001',Class_ID:'CLASS-BASIC-2',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-07',Attendance_Status:'EXCUSED'}
  ]}));
  assert.equal(result.numberAttended,2); assert.equal(result.totalSchoolAttendanceDays,4);
  assert.equal(result.absentDays,1); assert.equal(result.excusedDays,1);
  assert.equal(result.attendancePercentage,50); assert.equal(result.attendanceRegisterComplete,true);
});
test('missing learner entries are unrecorded, not automatically absent',()=>{
  const result=computeLearnerTermAttendance(input()); assert.equal(result.numberAttended,0);
  assert.equal(result.totalSchoolAttendanceDays,4); assert.equal(result.unrecordedAttendanceDays,4);
  assert.equal(result.attendanceRegisterComplete,false);
});
test('rejects duplicate declarations at the same scope and date',()=>{
  assert.throws(()=>computeLearnerTermAttendance(input({schoolDays:[...schoolDays,{...schoolDays[0]}]})),/Duplicate attendance-day declaration/);
});
test('filters records by school and learner identity',()=>{
  const result=computeLearnerTermAttendance(input({attendanceRecords:[
    {School_ID:'SCH-OTHER',Learner_ID:'LRN-000001',Class_ID:'CLASS-BASIC-2',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-04',Attendance_Status:'PRESENT'},
    {School_ID:'SCH-000001',Learner_ID:'LRN-OTHER',Class_ID:'CLASS-BASIC-2',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-05',Attendance_Status:'PRESENT'}
  ]}));
  assert.equal(result.numberAttended,0); assert.equal(result.unrecordedAttendanceDays,4);
});
test('class-specific closed day overrides a school-wide open day',()=>{
  const days=[...schoolDays,{School_ID:'SCH-000001',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-06',Day_Status:'CLOSED',Is_Countable_Day:false,Attendance_Scope_Type:'CLASS',Scope_ID:'CLASS-BASIC-2'}];
  assert.equal(computeLearnerTermAttendance(input({schoolDays:days})).totalSchoolAttendanceDays,3);
});
test('class-specific half day overrides school-wide closed day and counts once',()=>{
  const days=[...schoolDays,{School_ID:'SCH-000001',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-08',Day_Status:'HALF_DAY',Is_Countable_Day:true,Attendance_Scope_Type:'CLASS',Scope_ID:'CLASS-BASIC-2'}];
  assert.equal(computeLearnerTermAttendance(input({schoolDays:days})).totalSchoolAttendanceDays,5);
});
test('education-level override applies when no class override exists',()=>{
  const days=[...schoolDays,{School_ID:'SCH-000001',Academic_Year_ID:'AY-2026-27',Term_ID:'TERM-1',Attendance_Date:'2027-01-06',Day_Status:'CLOSED',Is_Countable_Day:false,Attendance_Scope_Type:'EDUCATION_LEVEL',Scope_ID:'PRIMARY'}];
  assert.equal(computeLearnerTermAttendance(input({schoolDays:days})).totalSchoolAttendanceDays,3);
});
