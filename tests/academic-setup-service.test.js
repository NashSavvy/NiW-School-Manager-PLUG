'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'backend', 'apps-script', 'services', 'AcademicSetupService.gs'),
  'utf8'
);

function makeSheet(headers, rows = []) {
  const values = [headers.slice(), ...rows.map((row) => row.slice())];
  function range(row, column, rowCount = 1, columnCount = 1) {
    return {
      getValues: () => values.slice(row - 1, row - 1 + rowCount)
        .map((entry) => entry.slice(column - 1, column - 1 + columnCount)),
      getDisplayValues: () => values.slice(row - 1, row - 1 + rowCount)
        .map((entry) => entry.slice(column - 1, column - 1 + columnCount).map(String)),
      setValues: (incoming) => incoming.forEach((entry, r) => {
        values[row - 1 + r] = entry.slice();
      }),
      setValue: (value) => { values[row - 1][column - 1] = value; }
    };
  }
  return {
    values,
    getLastRow: () => values.length,
    getLastColumn: () => headers.length,
    getDataRange: () => range(1, 1, values.length, headers.length),
    getRange: range,
    appendRow: (row) => values.push(row.slice()),
    deleteRow: (row) => { values.splice(row - 1, 1); },
    insertRowBefore: (row) => { values.splice(row - 1, 0, Array(headers.length).fill('')); }
  };
}

function makeContext() {
  const schoolId = 'SCH-000001';
  const sheets = {
    Academic_Years: makeSheet([
      'Academic_Year_ID', 'School_ID', 'Academic_Year_Name', 'Start_Date',
      'End_Date', 'Academic_Year_Status', 'Is_Current', 'Created_At', 'Updated_At'
    ]),
    Academic_Terms: makeSheet([
      'Term_ID', 'School_ID', 'Academic_Year_ID', 'Term_Name', 'Term_Order',
      'Start_Date', 'End_Date', 'Term_Status', 'Is_Current', 'Score_Entry_Status',
      'Created_At', 'Updated_At'
    ]),
    School_Calendar: makeSheet(['Calendar_Event_ID','School_ID','Academic_Year_ID','Term_ID','Event_Title','Event_Type','Start_Date','End_Date','Applies_To','Description','Event_Status','Created_By','Created_At']),
    School_Attendance_Days: makeSheet(['School_Attendance_Day_ID','School_ID','Academic_Year_ID','Term_ID','Attendance_Date','Attendance_Scope_Type','Scope_ID','Day_Status','Is_Countable_Day']),
    Attendance_Records: makeSheet(['Attendance_ID','School_ID','Learner_ID','Class_ID','Academic_Year_ID','Term_ID','Attendance_Date','Session','Attendance_Status']),
    Attendance_Submissions: makeSheet(['Submission_ID','School_ID','Class_ID','Academic_Year_ID','Term_ID','Attendance_Date','Session','Submission_Status']),

    Subjects: makeSheet(['Subject_ID','School_ID','Subject_Code','Subject_Name','Education_Level','Subject_Category','Display_Order','Subject_Status','Created_At','Updated_At','Applicable_Education_Levels']),
    Class_Subjects: makeSheet(['Class_Subject_ID','School_ID','Class_ID','Subject_ID','Academic_Year_ID','Is_Compulsory','Status','Term_ID']),
    Assessment_Schemes: makeSheet(['Scheme_ID','School_ID','Academic_Year_ID','Education_Level','Class_ID','Subject_ID','Scheme_Name','Maximum_Total','Calculation_Method','Scheme_Status','Created_At','Updated_At']),
    Assessment_Entries: makeSheet(['Entry_ID','School_ID','Learner_ID','Class_ID','Subject_ID','Academic_Year_ID','Term_ID','Component_ID','Score','Maximum_Mark','Teacher_ID','Entry_Date','Last_Updated','Entry_Status','Entry_Revision','Supersedes_Entry_ID','Approved_By','Approved_At']),
    Grading_Scales: makeSheet(['Grade_Scale_ID','School_ID','Academic_Year_ID','Education_Level','Class_ID','Subject_ID','Minimum_Score','Maximum_Score','Grade','Remark','Scale_Status']),
    Classes: makeSheet([
      'Class_ID', 'School_ID', 'Class_Code', 'Class_Name', 'Education_Level',
      'Grade_Order', 'Section', 'Capacity', 'Class_Status', 'Created_At', 'Updated_At'
    ]),
    Teacher_Assignments: makeSheet(['Assignment_ID','School_ID','Teacher_ID','Class_ID','Subject_ID','Assignment_Type','Academic_Year_ID','Start_Date','End_Date','Assignment_Status','Term_ID']),
    Learners: makeSheet(['Learner_ID','School_ID','Current_Class_ID','Learner_Status']),
    School_Audit_Logs: makeSheet([
      'Log_ID', 'School_ID', 'User_ID', 'Action', 'Module', 'Entity_Type',
      'Entity_ID', 'Timestamp', 'Change_Summary', 'Outcome', 'Request_ID'
    ])
  };
  const workbook = { getSheetByName: (name) => sheets[name] || null };
  const central = { getSheetByName: () => ({}) };
  let id = 0;
  const context = vm.createContext({
    SpreadsheetApp: { openById: () => workbook },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => {},
        releaseLock: () => {}
      })
    },
    Utilities: {
      getUuid: () => String(++id).padStart(8, '0') + '-0000-4000-8000-000000000000',
      formatDate: (date) => date.toISOString().slice(0, 10)
    },
    getSchoolAdminMembership_: (params) => {
      if (params && params.schoolId && params.schoolId !== schoolId) {
        const error = new Error('School membership mismatch.');
        error.code = 'FORBIDDEN';
        throw error;
      }
      return {
      schoolId,
      schoolCode: 'NIW-000001',
      schoolName: 'Test School',
      email: 'admin@example.com',
      userId: 'USR-000001'
      };
    },
    getCentralRegistryContext_: () => ({ spreadsheet: central }),
    ensureSchoolWorkbookSchema_: () => ({ missingTabs: [] }),
    ensureSchoolWorkbookSchemaForRequest_: () => ({ migrated: false, missingTabs: [] }),
    findCentralRecord_: () => ({
      School_ID: schoolId,
      Provisioning_Status: 'SUCCEEDED',
      Workbook_ID: 'test-workbook'
    }),
    apiError_: (code, message) => {
      const error = new Error(message);
      error.code = code;
      error.publicMessage = message;
      return error;
    }
  });
  new vm.Script(source).runInContext(context);
  return { context, sheets, schoolId };
}

test('creates an academic year and prevents duplicate names and overlapping dates', () => {
  const { context, sheets, schoolId } = makeContext();
  const first = vm.runInContext(
    "createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})",
    context
  );
  assert.equal(first.School_ID, schoolId);
  assert.equal(first.Academic_Year_Name, '2026/2027');
  assert.equal(first.Is_Current, false);
  assert.equal(sheets.Academic_Years.values.length, 2);
  assert.equal(sheets.School_Audit_Logs.values.length, 2);

  assert.throws(
    () => vm.runInContext(
      "createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2027-08-01',endDate:'2028-07-31'}})",
      context
    ),
    /academic year/i
  );
  assert.throws(
    () => vm.runInContext(
      "createSchoolAcademicYear_({academicYear:{name:'2027/2028',startDate:'2027-06-01',endDate:'2028-05-31'}})",
      context
    ),
    /overlaps/i
  );
});

test('creates terms only inside their year and prevents overlap or duplicate order', () => {
  const { context, sheets } = makeContext();
  vm.runInContext(
    "createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})",
    context
  );
  const yearId = sheets.Academic_Years.values[1][0];
  const first = vm.runInContext(
    "createSchoolAcademicTerm_({term:{academicYearId:'" + yearId + "',name:'First Term',order:1,startDate:'2026-09-01',endDate:'2026-12-20'}})",
    context
  );
  assert.equal(first.Term_Name, 'First Term');

  assert.throws(
    () => vm.runInContext(
      "createSchoolAcademicTerm_({term:{academicYearId:'" + yearId + "',name:'Second Term',order:2,startDate:'2026-12-15',endDate:'2027-03-20'}})",
      context
    ),
    /overlap/i
  );
  assert.throws(
    () => vm.runInContext(
      "createSchoolAcademicTerm_({term:{academicYearId:'" + yearId + "',name:'Second Term',order:1,startDate:'2027-01-01',endDate:'2027-03-20'}})",
      context
    ),
    /already used/i
  );
});

test('sets exactly one current year and term and audits the change', () => {
  const { context, sheets } = makeContext();
  vm.runInContext(
    "createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})",
    context
  );
  const yearId = sheets.Academic_Years.values[1][0];
  vm.runInContext(
    "createSchoolAcademicTerm_({term:{academicYearId:'" + yearId + "',name:'First Term',order:1,startDate:'2026-09-01',endDate:'2026-12-20'}})",
    context
  );
  const termId = sheets.Academic_Terms.values[1][0];
  const result = vm.runInContext(
    "setSchoolCurrentAcademicPeriod_({academicYearId:'" + yearId + "',termId:'" + termId + "'})",
    context
  );
  assert.equal(result.termName, 'First Term');
  assert.equal(sheets.Academic_Years.values[1][6], true);
  assert.equal(sheets.Academic_Terms.values[1][8], true);
  assert.equal(sheets.School_Audit_Logs.values.at(-1)[3], 'SET_CURRENT_ACADEMIC_PERIOD');
});

test('updates an academic year in place, preserves its ID and current flag, and audits the reason', () => {
  const { context, sheets, schoolId } = makeContext();
  const year = vm.runInContext("createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})", context);
  vm.runInContext("setAcademicCurrentFlag_(SpreadsheetApp.openById('test-workbook').getSheetByName('Academic_Years'),'Academic_Year_ID','" + year.Academic_Year_ID + "','" + schoolId + "','Is_Current')", context);
  const result = vm.runInContext("updateSchoolAcademicYear_({academicYearId:'" + year.Academic_Year_ID + "',academicYear:{name:'2026/2027 Revised',startDate:'2026-08-25',endDate:'2027-08-15'},reason:'Corrected dates from approved calendar',schoolId:'" + schoolId + "'})", context);
  assert.equal(result.Academic_Year_ID, year.Academic_Year_ID);
  assert.equal(result.Academic_Year_Name, '2026/2027 Revised');
  assert.equal(result.Start_Date, '2026-08-25');
  assert.equal(result.Is_Current, true);
  assert.equal(sheets.Academic_Years.values.length, 2);
  assert.equal(sheets.School_Audit_Logs.values.at(-1)[3], 'UPDATE_ACADEMIC_YEAR');
  assert.match(sheets.School_Audit_Logs.values.at(-1)[8], /Corrected dates/);
});

test('blocks academic-year date changes that exclude existing terms or attendance dates', () => {
  const { context, sheets, schoolId } = makeContext();
  const year = vm.runInContext("createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})", context);
  const term = vm.runInContext("createSchoolAcademicTerm_({term:{academicYearId:'" + year.Academic_Year_ID + "',name:'First Term',order:1,startDate:'2026-09-01',endDate:'2026-12-20'}})", context);
  assert.throws(() => vm.runInContext("updateSchoolAcademicYear_({academicYearId:'" + year.Academic_Year_ID + "',academicYear:{name:'2026/2027',startDate:'2026-10-01',endDate:'2027-07-31'},reason:'Correction'})", context), /exclude .*academic term/i);
  sheets.Academic_Terms.values[1][5] = '2026-10-01';
  sheets.Attendance_Records.appendRow(['ATT-1',schoolId,'LRN-1','CLS-1',year.Academic_Year_ID,term.Term_ID,'2026-09-15','FULL_DAY','PRESENT']);
  assert.throws(() => vm.runInContext("updateSchoolAcademicYear_({academicYearId:'" + year.Academic_Year_ID + "',academicYear:{name:'2026/2027',startDate:'2026-10-01',endDate:'2027-07-31'},reason:'Correction'})", context), /attendance record/i);
  assert.equal(sheets.Academic_Years.values[1][3], '2026-09-01');
});

test('rejects academic-year overlap and cross-school edits', () => {
  const { context, sheets, schoolId } = makeContext();
  const first = vm.runInContext("createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})", context);
  vm.runInContext("createSchoolAcademicYear_({academicYear:{name:'2027/2028',startDate:'2027-08-01',endDate:'2028-07-31'}})", context);
  assert.throws(() => vm.runInContext("updateSchoolAcademicYear_({academicYearId:'" + first.Academic_Year_ID + "',academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-08-15'},reason:'Correction'})", context), /overlap/i);
  sheets.Academic_Years.appendRow(['AY-OTHER','SCH-000002','Other','2025-09-01','2026-07-31','ACTIVE',false,'','']);
  assert.throws(() => vm.runInContext("updateSchoolAcademicYear_({academicYearId:'AY-OTHER',academicYear:{name:'Other',startDate:'2025-09-01',endDate:'2026-07-31'},reason:'Correction'})", context), /could not be found/i);
});

test('updates a term in place and rejects dates that conflict with existing attendance', () => {
  const { context, sheets, schoolId } = makeContext();
  const year = vm.runInContext("createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})", context);
  const term = vm.runInContext("createSchoolAcademicTerm_({term:{academicYearId:'" + year.Academic_Year_ID + "',name:'First Term',order:1,startDate:'2026-09-01',endDate:'2026-12-20'}})", context);
  vm.runInContext("setAcademicCurrentFlag_(SpreadsheetApp.openById('test-workbook').getSheetByName('Academic_Terms'),'Term_ID','" + term.Term_ID + "','" + schoolId + "','Is_Current')", context);
  const updated = vm.runInContext("updateSchoolAcademicTerm_({termId:'" + term.Term_ID + "',term:{name:'First Term Revised',order:1,startDate:'2026-09-05',endDate:'2026-12-22'},reason:'Corrected term dates'})", context);
  assert.equal(updated.Term_ID, term.Term_ID);
  assert.equal(updated.Academic_Year_ID, year.Academic_Year_ID);
  assert.equal(updated.Term_Name, 'First Term Revised');
  assert.equal(updated.Is_Current, true);
  assert.equal(sheets.School_Audit_Logs.values.at(-1)[3], 'UPDATE_ACADEMIC_TERM');
  sheets.Attendance_Records.appendRow(['ATT-2',schoolId,'LRN-1','CLS-1',year.Academic_Year_ID,term.Term_ID,'2026-12-24','FULL_DAY','PRESENT']);
  assert.throws(() => vm.runInContext("updateSchoolAcademicTerm_({termId:'" + term.Term_ID + "',term:{name:'First Term Revised',order:1,startDate:'2026-09-05',endDate:'2026-12-23'},reason:'Correction'})", context), /attendance record/i);
  assert.equal(sheets.Academic_Terms.values[1][6], '2026-12-22');
});

test('rejects term moves, overlaps, invalid parent boundaries and audit failures safely', () => {
  const { context, sheets } = makeContext();
  const year = vm.runInContext("createSchoolAcademicYear_({academicYear:{name:'2026/2027',startDate:'2026-09-01',endDate:'2027-07-31'}})", context);
  const first = vm.runInContext("createSchoolAcademicTerm_({term:{academicYearId:'" + year.Academic_Year_ID + "',name:'First Term',order:1,startDate:'2026-09-01',endDate:'2026-12-20'}})", context);
  vm.runInContext("createSchoolAcademicTerm_({term:{academicYearId:'" + year.Academic_Year_ID + "',name:'Second Term',order:2,startDate:'2027-01-01',endDate:'2027-03-20'}})", context);
  assert.throws(() => vm.runInContext("updateSchoolAcademicTerm_({termId:'" + first.Term_ID + "',term:{academicYearId:'OTHER',name:'First Term',order:1,startDate:'2026-09-01',endDate:'2026-12-20'},reason:'Correction'})", context), /cannot be moved/i);
  assert.throws(() => vm.runInContext("updateSchoolAcademicTerm_({termId:'" + first.Term_ID + "',term:{name:'First Term',order:1,startDate:'2026-12-01',endDate:'2027-01-10'},reason:'Correction'})", context), /overlap/i);
  assert.throws(() => vm.runInContext("updateSchoolAcademicTerm_({termId:'" + first.Term_ID + "',term:{name:'First Term',order:1,startDate:'2026-08-01',endDate:'2026-12-20'},reason:'Correction'})", context), /within/i);
  sheets.School_Audit_Logs.appendRow = () => { throw new Error('Audit store unavailable'); };
  assert.throws(() => vm.runInContext("updateSchoolAcademicTerm_({termId:'" + first.Term_ID + "',term:{name:'First Term Corrected',order:1,startDate:'2026-09-01',endDate:'2026-12-20'},reason:'Correction'})", context), /Audit store unavailable/);
  assert.equal(sheets.Academic_Terms.values[1][3], 'First Term');
});

test('creates school-scoped classes and rejects duplicate class codes', () => {
  const { context, sheets, schoolId } = makeContext();
  const created = vm.runInContext(
    "createSchoolClass_({schoolClass:{code:'BASIC-1',name:'Basic 1',educationLevel:'PRIMARY',gradeOrder:1,section:'A',capacity:35}})",
    context
  );
  assert.equal(created.School_ID, schoolId);
  assert.equal(created.Class_Status, 'ACTIVE');
  assert.equal(sheets.Classes.values.length, 2);

  assert.throws(
    () => vm.runInContext(
      "createSchoolClass_({schoolClass:{code:'basic-1',name:'Basic One',educationLevel:'PRIMARY'}})",
      context
    ),
    /already exists/i
  );
});

test('rejects invalid dates and unsupported education levels', () => {
  const { context } = makeContext();
  assert.throws(
    () => vm.runInContext(
      "createSchoolAcademicYear_({academicYear:{name:'Bad year',startDate:'2026-02-30',endDate:'2027-01-01'}})",
      context
    ),
    /valid academic year/i
  );
  assert.throws(
    () => vm.runInContext(
      "createSchoolClass_({schoolClass:{code:'X',name:'Example',educationLevel:'UNLISTED'}})",
      context
    ),
    /valid education level/i
  );
});


test('rejects a client-supplied different School_ID and isolates listed rows', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Classes.values.push(
    ['CLASS-OWN', schoolId, 'BASIC-1', 'Basic 1', 'PRIMARY', 1, '', 30, 'ACTIVE', '', ''],
    ['CLASS-OTHER', 'SCH-000002', 'BASIC-1', 'Basic 1', 'PRIMARY', 1, '', 30, 'ACTIVE', '', '']
  );

  assert.throws(
    () => vm.runInContext("getSchoolAcademicWorkspace_({schoolId:'SCH-000002'})", context),
    /membership mismatch/i
  );

  const workspace = vm.runInContext("getSchoolAcademicWorkspace_({schoolId:'" + schoolId + "'})", context);
  assert.equal(workspace.classes.length, 1);
  assert.equal(workspace.classes[0].School_ID, schoolId);
  assert.equal(workspace.activeClasses.length, 1);
});


test('archives a class without deleting its permanent row or identifier', () => {
  const { context, sheets, schoolId } = makeContext();
  const created = vm.runInContext(
    "createSchoolClass_({schoolClass:{code:'BASIC-2',name:'Basic 2',educationLevel:'PRIMARY',gradeOrder:2}})",
    context
  );
  const result = vm.runInContext(
    "updateSchoolClassStatus_({classId:'" + created.Class_ID + "',status:'INACTIVE',schoolId:'" + schoolId + "'})",
    context
  );
  assert.equal(result.archived, true);
  assert.equal(result.status, 'INACTIVE');
  assert.equal(sheets.Classes.values.length, 2);
  assert.equal(sheets.Classes.values[1][0], created.Class_ID);
  assert.equal(sheets.Classes.values[1][8], 'INACTIVE');
  assert.equal(sheets.School_Audit_Logs.values.at(-1)[3], 'ARCHIVE_CLASS');
  const workspace = vm.runInContext("getSchoolAcademicWorkspace_({schoolId:'" + schoolId + "'})", context);
  assert.equal(workspace.classes.length, 1);
  assert.equal(workspace.activeClasses.length, 0);
});

test('class lifecycle cannot change a class belonging to another school', () => {
  const { context, sheets } = makeContext();
  sheets.Classes.values.push(
    ['CLASS-OTHER', 'SCH-000002', 'BASIC-4', 'Basic 4', 'PRIMARY', 4, '', 30, 'ACTIVE', '', '']
  );
  assert.throws(
    () => vm.runInContext("updateSchoolClassStatus_({classId:'CLASS-OTHER',status:'INACTIVE'})", context),
    /could not be found/i
  );
  assert.equal(sheets.Classes.values.length, 2);
  assert.equal(sheets.Classes.values[1][0], 'CLASS-OTHER');
  assert.equal(sheets.Classes.values[1][8], 'ACTIVE');
  assert.equal(sheets.School_Audit_Logs.values.length, 1);
});

test('class status is restored when its audit entry cannot be written', () => {
  const { context, sheets } = makeContext();
  const created = vm.runInContext(
    "createSchoolClass_({schoolClass:{code:'BASIC-5',name:'Basic 5',educationLevel:'PRIMARY'}})",
    context
  );
  sheets.School_Audit_Logs.appendRow = () => { throw new Error('Audit store unavailable'); };
  assert.throws(
    () => vm.runInContext("updateSchoolClassStatus_({classId:'" + created.Class_ID + "',status:'INACTIVE'})", context),
    /Audit store unavailable/
  );
  assert.equal(sheets.Classes.values.length, 2);
  assert.equal(sheets.Classes.values[1][0], created.Class_ID);
  assert.equal(sheets.Classes.values[1][8], 'ACTIVE');
});

test('creates a subject catalogue record with controlled education level and category',()=>{
  const {context,sheets,schoolId}=makeContext();
  const created=vm.runInContext("createSchoolSubject_({subject:{name:'Science',code:'SCI',educationLevel:'PRIMARY',category:'CORE',displayOrder:1}})",context);
  assert.equal(created.School_ID,schoolId);
  assert.equal(created.Subject_Name,'Science');
  assert.equal(sheets.Subjects.values.length,2);
  assert.equal(sheets.School_Audit_Logs.values.length,2);
  assert.throws(()=>vm.runInContext("createSchoolSubject_({subject:{name:'Science',code:'SCI',educationLevel:'PRIMARY',category:'CORE'}})",context),/code already exists/i);
});
test('class-subject offering requires active same-level class, subject and academic year',()=>{
  const {context,sheets,schoolId}=makeContext();
  sheets.Academic_Years.appendRow(['AY-1',schoolId,'2026/2027','2026-09-01','2027-07-31','ACTIVE',false,'','']);
  sheets.Classes.appendRow(['CLASS-1',schoolId,'B4','Basic 4','PRIMARY',4,'','', 'ACTIVE','','']);
  sheets.Subjects.appendRow(['SUB-1',schoolId,'SCI','Science','PRIMARY','CORE',1,'ACTIVE','','','PRIMARY']);
  const created=vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1',isCompulsory:true})",context);
  assert.equal(created.Class_ID,'CLASS-1');
  assert.equal(created.Subject_ID,'SUB-1');
  assert.equal(sheets.Class_Subjects.values.length,2);
  assert.throws(()=>vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})",context),/already offered/i);
});
test('class-subject offerings support term scope while retaining All Terms compatibility', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Academic_Terms.appendRow(['TERM-1', schoolId, 'AY-1', 'First Term', 1, '2026-09-01', '2026-12-18', 'ACTIVE', false, 'OPEN', '', '']);
  sheets.Academic_Terms.appendRow(['TERM-2', schoolId, 'AY-1', 'Second Term', 2, '2027-01-05', '2027-04-02', 'ACTIVE', false, 'OPEN', '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);

  const first = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1',termId:'TERM-1'})", context);
  const second = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1',termId:'TERM-2'})", context);
  assert.equal(first.Term_ID, 'TERM-1');
  assert.equal(second.Term_ID, 'TERM-2');
  assert.equal(sheets.Class_Subjects.values.length, 3);

  assert.throws(
    () => vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1',termId:'TERM-1'})", context),
    /already offered/i
  );
  assert.throws(
    () => vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})", context),
    /overlapping academic period/i
  );
});

test('term-specific offerings reject a term from another academic year', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Academic_Years.appendRow(['AY-2', schoolId, '2027/2028', '2027-09-01', '2028-07-31', 'ACTIVE', false, '', '']);
  sheets.Academic_Terms.appendRow(['TERM-2', schoolId, 'AY-2', 'First Term', 1, '2027-09-01', '2027-12-18', 'ACTIVE', false, 'OPEN', '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);
  assert.throws(
    () => vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1',termId:'TERM-2'})", context),
    /active academic term within the chosen academic year/i
  );
});

test('class-subject offering rejects an education-level mismatch',()=>{
  const {context,sheets,schoolId}=makeContext();
  sheets.Academic_Years.appendRow(['AY-1',schoolId,'2026/2027','2026-09-01','2027-07-31','ACTIVE',false,'','']);
  sheets.Classes.appendRow(['CLASS-1',schoolId,'B4','Basic 4','PRIMARY',4,'','', 'ACTIVE','','']);
  sheets.Subjects.appendRow(['SUB-1',schoolId,'SCI','Science','JHS','CORE',1,'ACTIVE','','','JHS']);
  assert.throws(()=>vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})",context),/education level/i);
});

test('one subject can apply to Creche, Nursery and Kindergarten without duplicate subject records', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-C', schoolId, 'CRECHE', 'Creche', 'CRECHE', 1, '', '', 'ACTIVE', '', '']);
  sheets.Classes.appendRow(['CLASS-N', schoolId, 'NUR1', 'Nursery 1', 'NURSERY', 2, '', '', 'ACTIVE', '', '']);
  sheets.Classes.appendRow(['CLASS-K', schoolId, 'KG1', 'KG 1', 'KINDERGARTEN', 3, '', '', 'ACTIVE', '', '']);
  const subject = vm.runInContext(
    "createSchoolSubject_({subject:{name:'Penmanship',code:'PEN',educationLevels:['CRECHE','NURSERY','KINDERGARTEN'],category:'CORE',displayOrder:1}})",
    context
  );
  assert.equal(subject.Education_Level, 'CRECHE');
  assert.equal(subject.Applicable_Education_Levels, 'CRECHE,NURSERY,KINDERGARTEN');
  for (const classId of ['CLASS-C', 'CLASS-N', 'CLASS-K']) {
    const offering = vm.runInContext(
      "createSchoolClassSubject_({classId:'" + classId + "',subjectId:'" + subject.Subject_ID + "',academicYearId:'AY-1'})",
      context
    );
    assert.equal(offering.Subject_ID, subject.Subject_ID);
  }
  sheets.Classes.appendRow(['CLASS-P', schoolId, 'B1', 'Basic 1', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  assert.throws(
    () => vm.runInContext("createSchoolClassSubject_({classId:'CLASS-P',subjectId:'" + subject.Subject_ID + "',academicYearId:'AY-1'})", context),
    /configured for the selected class level/i
  );
  assert.equal(sheets.Subjects.values.length, 2);
  assert.throws(
    () => vm.runInContext("createSchoolSubject_({subject:{name:'Penmanship',code:'PEN2',educationLevels:['NURSERY'],category:'CORE'}})", context),
    /already exists/i
  );
  assert.throws(
    () => vm.runInContext("createSchoolSubject_({subject:{name:'Penmanship',code:'PEN3',educationLevels:['GENERAL'],category:'CORE'}})", context),
    /already exists/i
  );
});

test('legacy single-level and GENERAL subject records remain compatible', () => {
  const { context } = makeContext();
  assert.equal(vm.runInContext("academicSubjectAppliesToClass_('PRIMARY','PRIMARY')", context), true);
  assert.equal(vm.runInContext("academicSubjectAppliesToClass_('GENERAL','JHS')", context), true);
  assert.equal(vm.runInContext("academicSubjectAppliesToClass_('JHS','PRIMARY')", context), false);
});

test('class archive is blocked while active teaching assignments or current learners depend on it', () => {
  const { context, sheets, schoolId } = makeContext();
  const created = vm.runInContext(
    "createSchoolClass_({schoolClass:{code:'BASIC-6',name:'Basic 6',educationLevel:'PRIMARY'}})",
    context
  );
  sheets.Teacher_Assignments.appendRow(['ASN-1', schoolId, 'T-1', created.Class_ID, 'SUB-1', 'SUBJECT_TEACHER', 'AY-1', '2026-09-01', '', 'ACTIVE']);
  assert.throws(
    () => vm.runInContext("updateSchoolClassStatus_({classId:'" + created.Class_ID + "',status:'INACTIVE'})", context),
    /active or suspended teaching assignment/i
  );
  sheets.Teacher_Assignments.values.pop();
  sheets.Learners.appendRow(['LRN-1', schoolId, created.Class_ID, 'ACTIVE']);
  assert.throws(
    () => vm.runInContext("updateSchoolClassStatus_({classId:'" + created.Class_ID + "',status:'INACTIVE'})", context),
    /currently placed learner/i
  );
  assert.equal(sheets.Classes.values[1][8], 'ACTIVE');
});

test('class-subject offering cannot be deactivated while active or suspended teacher assignments depend on it', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);
  const offering = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})", context);
  sheets.Teacher_Assignments.appendRow(['ASN-1', schoolId, 'T-1', 'CLASS-1', 'SUB-1', 'SUBJECT_TEACHER', 'AY-1', '2026-09-01', '', 'ACTIVE']);
  assert.throws(
    () => vm.runInContext("updateSchoolClassSubjectStatus_({classSubjectId:'" + offering.Class_Subject_ID + "',status:'INACTIVE'})", context),
    /active or suspended teaching assignment/i
  );
  assert.equal(sheets.Class_Subjects.values[1][6], 'ACTIVE');
});

test('class-subject offering is permanently removed when no teaching or assessment dependencies exist', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);
  const offering = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})", context);
  const result = vm.runInContext("removeSchoolClassSubject_({classSubjectId:'" + offering.Class_Subject_ID + "'})", context);
  assert.equal(result.removed, true);
  assert.equal(result.deactivated, false);
  assert.equal(sheets.Class_Subjects.values.length, 1);
  assert.equal(sheets.School_Audit_Logs.values.at(-1)[3], 'DELETE_CLASS_SUBJECT_OFFERING');
});

test('class-subject offering with historical teaching or assessment dependencies is retained as inactive', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);
  const offering = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})", context);
  sheets.Teacher_Assignments.appendRow(['ASN-1', schoolId, 'T-1', 'CLASS-1', 'SUB-1', 'SUBJECT_TEACHER', 'AY-1', '2026-09-01', '', 'ENDED', '', '', '']);
  const result = vm.runInContext("removeSchoolClassSubject_({classSubjectId:'" + offering.Class_Subject_ID + "'})", context);
  assert.equal(result.removed, false);
  assert.equal(result.deactivated, true);
  assert.equal(result.dependencyCount, 1);
  assert.equal(sheets.Class_Subjects.values.length, 2);
  assert.equal(sheets.Class_Subjects.values[1][6], 'INACTIVE');
});

test('class-subject offering with assessment scheme dependencies is retained as inactive', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);
  const offering = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})", context);
  sheets.Assessment_Schemes.appendRow(['SCHEME-1', schoolId, 'AY-1', 'PRIMARY', 'CLASS-1', 'SUB-1', 'Science assessment', 100, 'SUM', 'ACTIVE', '', '']);
  const result = vm.runInContext("removeSchoolClassSubject_({classSubjectId:'" + offering.Class_Subject_ID + "'})", context);
  assert.equal(result.removed, false);
  assert.equal(result.deactivated, true);
  assert.equal(sheets.Class_Subjects.values[1][6], 'INACTIVE');
});

test('class-subject removal is blocked while active or suspended teacher assignments still depend on it', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);
  const offering = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})", context);
  sheets.Teacher_Assignments.appendRow(['ASN-1', schoolId, 'T-1', 'CLASS-1', 'SUB-1', 'SUBJECT_TEACHER', 'AY-1', '2026-09-01', '', 'ACTIVE', '', '', '']);
  assert.throws(
    () => vm.runInContext("removeSchoolClassSubject_({classSubjectId:'" + offering.Class_Subject_ID + "'})", context),
    /active or suspended teaching assignment/i
  );
  assert.equal(sheets.Class_Subjects.values[1][6], 'ACTIVE');
});

test('class archive is blocked until active class-subject offerings are deactivated', () => {
  const { context, sheets, schoolId } = makeContext();
  const created = vm.runInContext(
    "createSchoolClass_({schoolClass:{code:'BASIC-7',name:'Basic 7',educationLevel:'PRIMARY'}})",
    context
  );
  sheets.Class_Subjects.appendRow(['CSO-1', schoolId, created.Class_ID, 'SUB-1', 'AY-1', true, 'ACTIVE']);
  assert.throws(
    () => vm.runInContext("updateSchoolClassStatus_({classId:'" + created.Class_ID + "',status:'INACTIVE'})", context),
    /active class-subject offering/i
  );
  assert.equal(sheets.Classes.values[1][8], 'ACTIVE');
});

test('reactivating a class-subject offering preserves its original permanent ID', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  sheets.Subjects.appendRow(['SUB-1', schoolId, 'SCI', 'Science', 'PRIMARY', 'CORE', 1, 'ACTIVE', '', '', 'PRIMARY']);
  const first = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1'})", context);
  vm.runInContext("updateSchoolClassSubjectStatus_({classSubjectId:'" + first.Class_Subject_ID + "',status:'INACTIVE'})", context);
  const restored = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'SUB-1',academicYearId:'AY-1',isCompulsory:true})", context);
  assert.equal(restored.Class_Subject_ID, first.Class_Subject_ID);
  assert.equal(restored.Status, 'ACTIVE');
  assert.equal(restored.Is_Compulsory, true);
  assert.equal(sheets.Class_Subjects.values.length, 2);
});

test('subject updates preserve the permanent Subject_ID while expanding applicable levels', () => {
  const { context, sheets } = makeContext();
  const created = vm.runInContext(
    "createSchoolSubject_({subject:{name:'Penmanship',code:'PEN',educationLevels:['CRECHE'],category:'CORE',displayOrder:1}})",
    context
  );
  const updated = vm.runInContext(
    "updateSchoolSubject_({subjectId:'" + created.Subject_ID + "',subject:{name:'Penmanship',code:'PEN',educationLevels:['CRECHE','NURSERY','KINDERGARTEN'],category:'CORE',displayOrder:1}})",
    context
  );
  assert.equal(updated.Subject_ID, created.Subject_ID);
  assert.equal(updated.Education_Level, 'CRECHE');
  assert.equal(updated.Applicable_Education_Levels, 'CRECHE,NURSERY,KINDERGARTEN');
  assert.equal(sheets.Subjects.values.length, 2);
  assert.equal(sheets.School_Audit_Logs.values.at(-1)[3], 'UPDATE_SUBJECT');
});

test('subject update is blocked if revised applicability would invalidate an active class offering', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-N', schoolId, 'NUR1', 'Nursery 1', 'NURSERY', 2, '', '', 'ACTIVE', '', '']);
  const subject = vm.runInContext(
    "createSchoolSubject_({subject:{name:'Numeracy',code:'NUM',educationLevels:['CRECHE','NURSERY'],category:'CORE'}})",
    context
  );
  vm.runInContext("createSchoolClassSubject_({classId:'CLASS-N',subjectId:'" + subject.Subject_ID + "',academicYearId:'AY-1'})", context);
  assert.throws(
    () => vm.runInContext("updateSchoolSubject_({subjectId:'" + subject.Subject_ID + "',subject:{name:'Numeracy',code:'NUM',educationLevels:['CRECHE'],category:'CORE'}})", context),
    /active class-subject offerings/i
  );
  assert.equal(sheets.Subjects.values[1][10], 'CRECHE,NURSERY');
});

test('subject update is blocked if revised applicability would invalidate active teaching assignments', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Classes.appendRow(['CLASS-C', schoolId, 'CRECHE', 'Creche', 'CRECHE', 1, '', '', 'ACTIVE', '', '']);
  const subject = vm.runInContext(
    "createSchoolSubject_({subject:{name:'Penmanship',code:'PEN',educationLevels:['CRECHE'],category:'CORE'}})",
    context
  );
  sheets.Teacher_Assignments.appendRow(['ASN-1', schoolId, 'T-1', 'CLASS-C', subject.Subject_ID, 'SUBJECT_TEACHER', 'AY-1', '2026-09-01', '', 'ACTIVE']);
  assert.throws(
    () => vm.runInContext("updateSchoolSubject_({subjectId:'" + subject.Subject_ID + "',subject:{name:'Penmanship',code:'PEN',educationLevels:['PRIMARY'],category:'CORE'}})", context),
    /active or suspended teaching assignments/i
  );
  assert.equal(sheets.Subjects.values[1][10], 'CRECHE');
});

test('subject deactivation is blocked until active offerings and teaching assignments are resolved', () => {
  const { context, sheets, schoolId } = makeContext();
  sheets.Academic_Years.appendRow(['AY-1', schoolId, '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']);
  sheets.Classes.appendRow(['CLASS-1', schoolId, 'B4', 'Basic 4', 'PRIMARY', 4, '', '', 'ACTIVE', '', '']);
  const subject = vm.runInContext("createSchoolSubject_({subject:{name:'Science',code:'SCI',educationLevels:['PRIMARY'],category:'CORE'}})", context);
  const offering = vm.runInContext("createSchoolClassSubject_({classId:'CLASS-1',subjectId:'" + subject.Subject_ID + "',academicYearId:'AY-1'})", context);
  assert.throws(
    () => vm.runInContext("updateSchoolSubjectStatus_({subjectId:'" + subject.Subject_ID + "',status:'INACTIVE'})", context),
    /active class-subject offering/i
  );
  vm.runInContext("updateSchoolClassSubjectStatus_({classSubjectId:'" + offering.Class_Subject_ID + "',status:'INACTIVE'})", context);
  sheets.Teacher_Assignments.appendRow(['ASN-1', schoolId, 'T-1', 'CLASS-1', subject.Subject_ID, 'SUBJECT_TEACHER', 'AY-1', '2026-09-01', '', 'ACTIVE']);
  assert.throws(
    () => vm.runInContext("updateSchoolSubjectStatus_({subjectId:'" + subject.Subject_ID + "',status:'INACTIVE'})", context),
    /active or suspended teaching assignment/i
  );
  sheets.Teacher_Assignments.values.pop();
  const inactive = vm.runInContext("updateSchoolSubjectStatus_({subjectId:'" + subject.Subject_ID + "',status:'INACTIVE'})", context);
  assert.equal(inactive.Subject_Status, 'INACTIVE');
  assert.equal(sheets.Subjects.values[1][7], 'INACTIVE');
});


test('academic year and term replacements are exposed only through authenticated CSRF-protected PATCH routes', () => {
  const apiSource = fs.readFileSync(path.join(__dirname, '..', 'api', 'school-admin', '[action].js'), 'utf8');
  const centralSource = fs.readFileSync(path.join(__dirname, '..', 'backend', 'apps-script', 'Code.gs'), 'utf8');
  assert.match(apiSource, /'academic-year':\s*\{\s*method:\s*'PATCH',\s*scriptAction:\s*'updateSchoolAcademicYear'/);
  assert.match(apiSource, /'academic-term':\s*\{\s*method:\s*'PATCH',\s*scriptAction:\s*'updateSchoolAcademicTerm'/);
  assert.match(apiSource, /if \(academicRoute\.method !== 'GET'\)\s*\{\s*assertSchoolCsrf\(req\);/);
  assert.match(apiSource, /const user = await verifySchoolSession\(req\);/);
  assert.match(centralSource, /'updateSchoolAcademicYear'/);
  assert.match(centralSource, /'updateSchoolAcademicTerm'/);
  assert.match(centralSource, /case 'updateSchoolAcademicYear':\s*data = updateSchoolAcademicYear_\(params\);/);
  assert.match(centralSource, /case 'updateSchoolAcademicTerm':\s*data = updateSchoolAcademicTerm_\(params\);/);
});


test('academic configuration tables expose inline Edit and Replace panels with no reset action', () => {
  const frontend = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'src', 'pages', 'SchoolModuleWorkspace.tsx'), 'utf8');
  const styles = fs.readFileSync(path.join(__dirname, '..', 'frontend', 'src', 'styles', 'school-workspace.css'), 'utf8');
  assert.match(frontend, /Edit academic year/);
  assert.match(frontend, /Replace academic year/);
  assert.match(frontend, /Edit academic term/);
  assert.match(frontend, /Replace term name/);
  assert.match(frontend, /api\/school-admin\/academic-year', 'PATCH'/);
  assert.match(frontend, /api\/school-admin\/academic-term', 'PATCH'/);
  assert.match(frontend, /Current saved values:/);
  assert.match(frontend, /Reason for correction/);
  assert.match(frontend, /Cancel academic year edit/);
  assert.match(frontend, /Cancel academic term edit/);
  assert.match(styles, /\.academic-edit-form/);
  assert.doesNotMatch(frontend, /reset academic year|reset academic term/i);
});
