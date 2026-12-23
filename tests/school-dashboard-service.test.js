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
  assert.equal(result.period.label, 'All recorded periods');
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
  assert.equal(result.metrics.outstandingFeesGhs, 100);
  assert.equal(result.setup.find((item) => item.key === 'fees').complete, true);
});
