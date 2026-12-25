'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const servicePath = path.join(
  __dirname,
  '..',
  'backend',
  'apps-script',
  'services',
  'SchoolDashboardService.gs'
);

const serviceSource = fs.readFileSync(servicePath, 'utf8');

function makeSheet(headers, rows) {
  const values = [headers].concat(rows || []);

  return {
    getLastRow: () => values.length,
    getLastColumn: () => headers.length,
    getDataRange: () => ({
      getValues: () => values
    })
  };
}

function makeDashboardContext(overrides) {
  const schoolId = 'SCH-000001';
  const sheets = Object.assign({
    Academic_Years: makeSheet(
      ['Academic_Year_ID', 'School_ID', 'Academic_Year_Name', 'Academic_Year_Status', 'Is_Current'],
      []
    ),
    Academic_Terms: makeSheet(
      ['Term_ID', 'School_ID', 'Academic_Year_ID', 'Term_Name', 'Term_Status', 'Is_Current'],
      []
    ),
    Learners: makeSheet(
      ['Learner_ID', 'School_ID', 'Learner_Status'],
      []
    ),
    Teachers: makeSheet(
      ['Teacher_ID', 'School_ID', 'Teacher_Status'],
      []
    ),
    Classes: makeSheet(
      ['Class_ID', 'School_ID', 'Class_Status'],
      []
    ),
    Subjects: makeSheet(
      ['Subject_ID', 'School_ID', 'Subject_Code', 'Subject_Name', 'Education_Level', 'Subject_Category', 'Display_Order', 'Subject_Status', 'Created_At', 'Updated_At', 'Applicable_Education_Levels'],
      []
    ),
    Class_Subjects: makeSheet(
      ['Class_Subject_ID', 'School_ID', 'Class_ID', 'Subject_ID', 'Academic_Year_ID', 'Is_Compulsory', 'Status'],
      []
    ),
    Learner_Fee_Ledger: makeSheet(
      [
        'Ledger_Entry_ID',
        'School_ID',
        'Learner_ID',
        'Academic_Year_ID',
        'Term_ID',
        'Transaction_Type',
        'Debit_Amount_Pesewas',
        'Credit_Amount_Pesewas',
        'Posting_Status'
      ],
      []
    ),
    School_Audit_Logs: makeSheet(
      ['Log_ID', 'School_ID', 'Action', 'Module', 'Timestamp', 'Change_Summary', 'Outcome'],
      []
    ),
    Fee_Schedules: makeSheet(
      ['Fee_Schedule_ID', 'School_ID', 'Schedule_Status'],
      []
    )
  }, overrides || {});

  const workbook = {
    getSheetByName: (name) => sheets[name] || null
  };

  const workspaceSheet = {};
  const central = {
    getSheetByName: (name) => name === 'Workspace_Registry' ? workspaceSheet : null
  };

  const context = vm.createContext({
    SpreadsheetApp: {
      openById: () => workbook
    },
    getSchoolAdminMembership_: () => ({
      schoolId,
      schoolCode: 'NIW-000001',
      schoolName: 'Test School',
      email: 'admin@example.com'
    }),
    getCentralRegistryContext_: () => ({ spreadsheet: central }),
    ensureSchoolWorkbookSchema_: () => ({ missingTabs: [] }),
    ensureSchoolWorkbookSchemaForRequest_: () => ({ migrated: false, missingTabs: [] }),
    findCentralRecord_: () => ({
      School_ID: schoolId,
      Provisioning_Status: 'SUCCEEDED',
      Workbook_ID: 'test-workbook-id'
    }),
    apiError_: (code, message) => {
      const error = new Error(message);
      error.code = code;
      error.publicMessage = message;
      return error;
    }
  });

  new vm.Script(serviceSource).runInContext(context);
  return context;
}

test('dashboard returns a valid zero-data summary for a newly provisioned school', () => {
  const context = makeDashboardContext();
  const result = vm.runInContext(
    'getSchoolDashboardSummary_({})',
    context
  );

  assert.equal(result.school.schoolId, 'SCH-000001');
  assert.equal(result.school.schoolCode, 'NIW-000001');
  assert.equal(result.metrics.activeLearners, 0);
  assert.equal(result.metrics.activeTeachers, 0);
  assert.equal(result.metrics.activeClasses, 0);
  assert.equal(result.metrics.feesAssessedGhs, 0);
  assert.equal(result.metrics.feesCollectedGhs, 0);
  assert.equal(result.metrics.outstandingFeesGhs, 0);
  assert.equal(result.period.label, 'No academic year or term configured');
  assert.equal(result.recentActivity.length, 0);
  assert.equal(result.setup.length, 5);
  assert.ok(result.setup.every((item) => item.complete === false));
});

test('dashboard isolates school rows and calculates financial metrics in GHS', () => {
  const sheets = {
    Academic_Years: makeSheet(
      ['Academic_Year_ID', 'School_ID', 'Academic_Year_Name', 'Academic_Year_Status', 'Is_Current'],
      [['AY-1', 'SCH-000001', '2026/2027', 'ACTIVE', true]]
    ),
    Academic_Terms: makeSheet(
      ['Term_ID', 'School_ID', 'Academic_Year_ID', 'Term_Name', 'Term_Status', 'Is_Current'],
      [['TERM-1', 'SCH-000001', 'AY-1', 'First Term', 'ACTIVE', true]]
    ),
    Learners: makeSheet(
      ['Learner_ID', 'School_ID', 'Learner_Status'],
      [
        ['LRN-1', 'SCH-000001', 'ACTIVE'],
        ['LRN-2', 'SCH-000001', 'INACTIVE'],
        ['LRN-3', 'SCH-000002', 'ACTIVE']
      ]
    ),
    Teachers: makeSheet(
      ['Teacher_ID', 'School_ID', 'Teacher_Status'],
      [['TCH-1', 'SCH-000001', 'ACTIVE']]
    ),
    Classes: makeSheet(
      ['Class_ID', 'School_ID', 'Class_Status'],
      [['CLS-1', 'SCH-000001', 'ACTIVE']]
    ),
    Learner_Fee_Ledger: makeSheet(
      [
        'Ledger_Entry_ID',
        'School_ID',
        'Learner_ID',
        'Academic_Year_ID',
        'Term_ID',
        'Transaction_Type',
        'Debit_Amount_Pesewas',
        'Credit_Amount_Pesewas',
        'Posting_Status'
      ],
      [
        ['LED-1', 'SCH-000001', 'LRN-1', 'AY-1', 'TERM-1', 'FEE_CHARGE', 10000, 0, 'POSTED'],
        ['LED-2', 'SCH-000001', 'LRN-1', 'AY-1', 'TERM-1', 'PAYMENT', 0, 4000, 'POSTED'],
        ['LED-3', 'SCH-000001', 'LRN-2', 'AY-1', 'TERM-1', 'FEE_CHARGE', 5000, 0, 'POSTED'],
        ['LED-4', 'SCH-000001', 'LRN-2', 'AY-1', 'TERM-1', 'PAYMENT', 0, 1000, 'POSTED'],
        ['LED-5', 'SCH-000001', 'LRN-2', 'AY-1', 'TERM-1', 'ADJUSTMENT', 0, 2000, 'POSTED'],
        ['LED-6', 'SCH-000001', 'LRN-1', 'AY-1', 'TERM-1', 'PAYMENT', 0, 9000, 'PENDING'],
        ['LED-7', 'SCH-000002', 'LRN-X', 'AY-1', 'TERM-1', 'PAYMENT', 0, 99999, 'POSTED']
      ]
    ),
    School_Audit_Logs: makeSheet(
      ['Log_ID', 'School_ID', 'Action', 'Module', 'Timestamp', 'Change_Summary', 'Outcome'],
      []
    ),
    Fee_Schedules: makeSheet(
      ['Fee_Schedule_ID', 'School_ID', 'Schedule_Status'],
      [['FEE-1', 'SCH-000001', 'ACTIVE']]
    )
  };

  const context = makeDashboardContext(sheets);
  const result = vm.runInContext(
    'getSchoolDashboardSummary_({})',
    context
  );

  assert.equal(result.period.label, '2026/2027 · First Term');
  assert.equal(result.metrics.activeLearners, 1);
  assert.equal(result.metrics.activeTeachers, 1);
  assert.equal(result.metrics.activeClasses, 1);
  assert.equal(result.metrics.feesAssessedGhs, 150);
  assert.equal(result.metrics.feesCollectedGhs, 50);
  assert.equal(result.metrics.outstandingFeesGhs, 80);
  assert.equal(result.setup.find((item) => item.key === 'fees').complete, true);
});


// Academic setup service coverage. The service is loaded independently so the
// tests exercise its tenant checks, validation, persistence and audit writes.
const academicSource = fs.readFileSync(
  path.join(__dirname, '..', 'backend', 'apps-script', 'services', 'AcademicSetupService.gs'),
  'utf8'
);

function academicSheet(headers, rows = []) {
  const values = [headers.slice(), ...rows.map((row) => row.slice())];
  const range = (row, column, rowCount = 1, columnCount = 1) => ({
    getValues: () => values.slice(row - 1, row - 1 + rowCount)
      .map((entry) => entry.slice(column - 1, column - 1 + columnCount)),
    getDisplayValues: () => values.slice(row - 1, row - 1 + rowCount)
      .map((entry) => entry.slice(column - 1, column - 1 + columnCount)
        .map((value) => String(value ?? ''))),
    setValues(nextRows) {
      nextRows.forEach((entry, offset) => {
        values[row - 1 + offset] = entry.slice();
      });
    },
    setValue(value) {
      while (values.length < row) values.push([]);
      while (values[row - 1].length < column) values[row - 1].push('');
      values[row - 1][column - 1] = value;
    }
  });

  return {
    values,
    getLastRow: () => values.length,
    getLastColumn: () => headers.length,
    getDataRange: () => range(1, 1, values.length, headers.length),
    getRange: range,
    appendRow: (entry) => values.push(entry.slice())
  };
}

function academicHarness(seed = {}) {
  const schoolId = 'SCH-000001';
  const sheets = {
    Academic_Years: academicSheet(
      ['Academic_Year_ID', 'School_ID', 'Academic_Year_Name', 'Start_Date', 'End_Date',
        'Academic_Year_Status', 'Is_Current', 'Created_At', 'Updated_At'],
      seed.years || []
    ),
    Academic_Terms: academicSheet(
      ['Term_ID', 'School_ID', 'Academic_Year_ID', 'Term_Name', 'Term_Order', 'Start_Date',
        'End_Date', 'Term_Status', 'Is_Current', 'Score_Entry_Status', 'Created_At', 'Updated_At'],
      seed.terms || []
    ),
    Classes: academicSheet(
      ['Class_ID', 'School_ID', 'Class_Code', 'Class_Name', 'Education_Level', 'Grade_Order',
        'Section', 'Capacity', 'Class_Status', 'Created_At', 'Updated_At'],
      seed.classes || []
    ),
    Subjects: academicSheet(
      ['Subject_ID', 'School_ID', 'Subject_Code', 'Subject_Name', 'Education_Level', 'Subject_Category', 'Display_Order', 'Subject_Status', 'Created_At', 'Updated_At', 'Applicable_Education_Levels']
    ),
    Class_Subjects: academicSheet(
      ['Class_Subject_ID', 'School_ID', 'Class_ID', 'Subject_ID', 'Academic_Year_ID', 'Is_Compulsory', 'Status']
    ),
    School_Audit_Logs: academicSheet(
      ['Log_ID', 'School_ID', 'User_ID', 'Action', 'Module', 'Entity_Type', 'Entity_ID',
        'Timestamp', 'Change_Summary', 'Outcome', 'Request_ID']
    )
  };
  const workbook = { getSheetByName: (name) => sheets[name] || null };
  let uuid = 0;
  const schemaGuardCalls = [];
  const context = vm.createContext({
    SpreadsheetApp: { openById: () => workbook },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: () => '00000000-0000-4000-8000-' + String(++uuid).padStart(12, '0'),
      formatDate: (date) => date.toISOString().slice(0, 10)
    },
    getSchoolAdminMembership_: () => ({ schoolId, userId: 'USR-1' }),
    getCentralRegistryContext_: () => ({
      spreadsheet: { getSheetByName: () => ({}) }
    }),
    ensureSchoolWorkbookSchema_: () => ({ missingTabs: [] }),
    ensureSchoolWorkbookSchemaForRequest_: (spreadsheet, expectedSchoolId) => {
      schemaGuardCalls.push({ spreadsheet, expectedSchoolId: String(expectedSchoolId) });
      if (String(expectedSchoolId) !== schoolId) {
        throw new Error('Schema guard must receive the authenticated school ID.');
      }
      return { migrated: false, missingTabs: [] };
    },
    findCentralRecord_: () => ({
      Provisioning_Status: 'SUCCEEDED',
      Workbook_ID: 'school-workbook'
    }),
    apiError_: (code, message) => {
      const error = new Error(message);
      error.code = code;
      error.publicMessage = message;
      return error;
    }
  });
  new vm.Script(academicSource).runInContext(context);
  return { context, sheets, schemaGuardCalls, schoolId };
}

test('academic setup lists only the authenticated school records', () => {
  const { context, schemaGuardCalls, schoolId } = academicHarness({
    years: [
      ['AY-1', 'SCH-000001', '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', true, '', ''],
      ['AY-2', 'SCH-000002', 'Other school', '2026-09-01', '2027-07-31', 'ACTIVE', true, '', '']
    ]
  });
  const result = vm.runInContext('getSchoolAcademicWorkspace_({})', context);
  assert.equal(result.academicYears.length, 1);
  assert.equal(result.academicYears[0].Academic_Year_Name, '2026/2027');
  assert.equal(schemaGuardCalls.length, 1);
  assert.equal(schemaGuardCalls[0].expectedSchoolId, schoolId);
});

test('academic year creation validates dates, prevents overlap and writes an audit record', () => {
  const { context, sheets } = academicHarness({
    years: [
      ['AY-1', 'SCH-000001', '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']
    ]
  });
  assert.throws(
    () => vm.runInContext(`createSchoolAcademicYear_({academicYear:{
      name:'2027/2028',startDate:'2027-06-01',endDate:'2028-05-31'
    }})`, context),
    (error) => error.code === 'ACADEMIC_YEAR_OVERLAP'
  );
  const result = vm.runInContext(`createSchoolAcademicYear_({academicYear:{
    name:'2028/2029',startDate:'2028-09-01',endDate:'2029-07-31'
  }})`, context);
  assert.equal(result.School_ID, 'SCH-000001');
  assert.equal(sheets.Academic_Years.values.length, 3);
  assert.equal(sheets.School_Audit_Logs.values[1][3], 'CREATE_ACADEMIC_YEAR');
});

test('term creation requires an active parent year and prevents duplicate term order', () => {
  const { context, sheets } = academicHarness({
    years: [
      ['AY-1', 'SCH-000001', '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', '']
    ]
  });
  const term = vm.runInContext(`createSchoolAcademicTerm_({term:{
    academicYearId:'AY-1',name:'First Term',order:1,
    startDate:'2026-09-01',endDate:'2026-12-18'
  }})`, context);
  assert.equal(term.Academic_Year_ID, 'AY-1');
  assert.equal(sheets.Academic_Terms.values.length, 2);
  assert.throws(
    () => vm.runInContext(`createSchoolAcademicTerm_({term:{
      academicYearId:'AY-1',name:'Second Term',order:1,
      startDate:'2027-01-05',endDate:'2027-04-10'
    }})`, context),
    (error) => error.code === 'DUPLICATE_ACADEMIC_TERM'
  );
});

test('current academic period selection clears prior flags without touching another school', () => {
  const { context, sheets } = academicHarness({
    years: [
      ['AY-1', 'SCH-000001', '2025/2026', '2025-09-01', '2026-07-31', 'ACTIVE', true, '', ''],
      ['AY-2', 'SCH-000001', '2026/2027', '2026-09-01', '2027-07-31', 'ACTIVE', false, '', ''],
      ['AY-X', 'SCH-000002', 'Other school', '2026-09-01', '2027-07-31', 'ACTIVE', true, '', '']
    ],
    terms: [
      ['TERM-1', 'SCH-000001', 'AY-1', 'First Term', 1, '2025-09-01', '2025-12-18', 'ACTIVE', true, 'CLOSED', '', ''],
      ['TERM-2', 'SCH-000001', 'AY-2', 'First Term', 1, '2026-09-01', '2026-12-18', 'ACTIVE', false, 'CLOSED', '', ''],
      ['TERM-X', 'SCH-000002', 'AY-X', 'First Term', 1, '2026-09-01', '2026-12-18', 'ACTIVE', true, 'CLOSED', '', '']
    ]
  });
  vm.runInContext(`setSchoolCurrentAcademicPeriod_({
    academicYearId:'AY-2',termId:'TERM-2'
  })`, context);
  assert.equal(sheets.Academic_Years.values[1][6], false);
  assert.equal(sheets.Academic_Years.values[2][6], true);
  assert.equal(sheets.Academic_Years.values[3][6], true);
  assert.equal(sheets.Academic_Terms.values[1][8], false);
  assert.equal(sheets.Academic_Terms.values[2][8], true);
  assert.equal(sheets.Academic_Terms.values[3][8], true);
});

test('class creation normalizes class codes and rejects duplicates', () => {
  const { context, sheets } = academicHarness();
  const created = vm.runInContext(`createSchoolClass_({schoolClass:{
    code:'basic-1',name:'Basic 1',educationLevel:'PRIMARY',
    gradeOrder:1,section:'A',capacity:40
  }})`, context);
  assert.equal(created.Class_Code, 'BASIC-1');
  assert.equal(created.School_ID, 'SCH-000001');
  assert.equal(sheets.Classes.values.length, 2);
  assert.throws(
    () => vm.runInContext(`createSchoolClass_({schoolClass:{
      code:'BASIC-1',name:'Basic One',educationLevel:'PRIMARY'
    }})`, context),
    (error) => error.code === 'DUPLICATE_CLASS'
  );
});
