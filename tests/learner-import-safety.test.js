'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'backend', 'apps-script', 'services', 'LearnerManagementService.gs'),
  'utf8'
);

function makeSheet(headers, rows = []) {
  const values = [headers.slice(), ...rows.map((row) => row.slice())];
  let setValuesCalls = 0;
  function range(row, column, rowCount = 1, columnCount = 1) {
    return {
      getValues: () => values.slice(row - 1, row - 1 + rowCount)
        .map((entry) => entry.slice(column - 1, column - 1 + columnCount)),
      getDisplayValues: () => values.slice(row - 1, row - 1 + rowCount)
        .map((entry) => entry.slice(column - 1, column - 1 + columnCount).map(String)),
      setValues: (incoming) => { setValuesCalls += 1; incoming.forEach((entry, r) => {
        values[row - 1 + r] = entry.slice();
      }); },
      setValue: (value) => { values[row - 1][column - 1] = value; }
    };
  }
  return {
    values,
    getSetValuesCalls: () => setValuesCalls,
    getName: () => 'Test_Sheet',
    getLastRow: () => values.length,
    getLastColumn: () => headers.length,
    getDataRange: () => range(1, 1, values.length, headers.length),
    getRange: range,
    appendRow: (row) => values.push(row.slice()),
    deleteRow: (row) => { values.splice(row - 1, 1); }
  };
}

function makeContext() {
  const context = vm.createContext({
    apiError_: (code, message) => {
      const error = new Error(message);
      error.code = code;
      return error;
    },
    Utilities: {
      getUuid: () => '00000000-0000-4000-8000-000000000001',
      formatDate: (date) => date.toISOString().slice(0, 10)
    }
  });
  new vm.Script(source).runInContext(context);
  return context;
}

test('preflight rejects missing and duplicate required worksheet headers', () => {
  const context = makeContext();
  const missing = makeSheet(['Learner_ID']);
  const duplicate = makeSheet(['Learner_ID', 'School_ID', 'School_ID']);
  assert.throws(
    () => context.learnerRequireHeaders_({ getSheetByName: () => missing }, 'Learners', ['Learner_ID', 'School_ID']),
    (error) => error.code === 'SCHOOL_WORKBOOK_SCHEMA_MISMATCH'
  );
  assert.throws(
    () => context.learnerRequireHeaders_({ getSheetByName: () => duplicate }, 'Learners', ['Learner_ID', 'School_ID']),
    (error) => error.code === 'SCHOOL_WORKBOOK_SCHEMA_MISMATCH'
  );
});

test('strict append rejects unknown record properties instead of silently dropping them', () => {
  const context = makeContext();
  const sheet = makeSheet(['Learner_ID', 'School_ID', 'Full_Name']);
  assert.throws(
    () => context.learnerAppend_(sheet, { Learner_ID: 'LRN-1', School_ID: 'SCH-1', Unexpected_Field: 'value' }),
    (error) => error.code === 'SCHOOL_WORKBOOK_SCHEMA_MISMATCH'
  );
  context.learnerAppend_(sheet, { Learner_ID: 'LRN-1', School_ID: 'SCH-1', Full_Name: '=IMPORTXML("x")' });
  assert.equal(sheet.values[1][2], "'=IMPORTXML(\"x\")");
});

test('rollback deletes only matching school rows and verifies the target ID is absent', () => {
  const context = makeContext();
  const sheet = makeSheet(
    ['Learner_ID', 'School_ID', 'Full_Name'],
    [
      ['LRN-1', 'SCH-1', 'Test Learner'],
      ['LRN-1', 'SCH-2', 'Other School Learner']
    ]
  );
  const spreadsheet = { getSheetByName: () => sheet };
  const result = context.learnerDeleteById_(spreadsheet, 'Learners', 'Learner_ID', 'LRN-1', 'SCH-1');
  assert.equal(result.verified, true);
  assert.equal(result.deleted, 1);
  assert.equal(sheet.values.length, 2);
  assert.equal(sheet.values[1][1], 'SCH-2');
});

test('rollback fails safely when identifier or School_ID headers are missing', () => {
  const context = makeContext();
  const sheet = makeSheet(['Learner_ID', 'Full_Name'], [['LRN-1', 'Test Learner']]);
  assert.throws(
    () => context.learnerDeleteById_({ getSheetByName: () => sheet }, 'Learners', 'Learner_ID', 'LRN-1', 'SCH-1'),
    (error) => error.code === 'ROLLBACK_SCHEMA_INVALID'
  );
});

test('rollback integrity status updates an existing import row rather than creating a duplicate', () => {
  const context = makeContext();
  const headers = ['Import_Row_ID', 'School_ID', 'Row_Status', 'Error_Details', 'Updated_At'];
  const sheet = makeSheet(headers, [['LIR-1', 'SCH-1', 'SUCCEEDED', '', '2026-12-24T00:00:00.000Z']]);
  const writesBefore = sheet.getSetValuesCalls();
  context.learnerMarkImportRowRollbackFailed_(sheet, 'LIR-1', 'SCH-1', {
    Import_Row_ID: 'LIR-1',
    School_ID: 'SCH-1',
    Row_Status: 'ROLLBACK_FAILED',
    Error_Details: 'Could not verify rollback.',
    Updated_At: '2026-12-24T01:00:00.000Z'
  });
  assert.equal(sheet.values.length, 2);
  assert.equal(sheet.getSetValuesCalls() - writesBefore, 1);
  assert.equal(sheet.values[1][2], 'ROLLBACK_FAILED');
  assert.match(sheet.values[1][3], /Could not verify/);
});

test('audit outcome is finalised only on the matching school-scoped log row', () => {
  const context = makeContext();
  const sheet = makeSheet(
    ['Log_ID', 'School_ID', 'Outcome', 'Change_Summary'],
    [
      ['LOG-1', 'SCH-OTHER', 'PENDING', 'Other school'],
      ['LOG-1', 'SCH-1', 'PENDING', 'Import pending']
    ]
  );
  const auditContext = { spreadsheet: { getSheetByName: () => sheet }, schoolId: 'SCH-1' };
  const writesBefore = sheet.getSetValuesCalls();
  context.learnerSetImportAuditOutcome_(auditContext, 'LOG-1', 'SUCCESS', 'Imported learner.');
  assert.equal(sheet.getSetValuesCalls() - writesBefore, 1);
  assert.equal(sheet.values[1][2], 'PENDING');
  assert.equal(sheet.values[2][2], 'SUCCESS');
  assert.equal(sheet.values[2][3], 'Imported learner.');
});

test('audit writes escape formula-like user-controlled summary text', () => {
  const context = makeContext();
  const headers = ['Log_ID', 'School_ID', 'User_ID', 'Action', 'Module', 'Entity_Type', 'Entity_ID', 'Timestamp', 'Change_Summary', 'Outcome', 'Request_ID'];
  const sheet = makeSheet(headers);
  const auditContext = {
    spreadsheet: { getSheetByName: () => sheet },
    schoolId: 'SCH-1',
    membership: { userId: 'USR-1' }
  };
  context.learnerWriteImportAudit_(auditContext, 'IMPORT_LEARNER', 'LEARNER', 'LRN-1', '=IMPORTXML("x")', 'PENDING');
  assert.equal(sheet.values[1][8], "'=IMPORTXML(\"x\")");
});

test('learner dates accept Ghanaian DD/MM/YYYY and store an unambiguous ISO date', () => {
  const context = makeContext();
  assert.equal(context.learnerDate_('09/07/2024'), '2024-07-09');
  assert.equal(context.learnerDate_('24/10/2026'), '2026-10-24');
  assert.equal(context.learnerDate_('2024-07-09'), '2024-07-09');
});

test('learner date parser rejects impossible or ambiguous date formats', () => {
  const context = makeContext();
  assert.throws(() => context.learnerDate_('31/02/2024'), (error) => error.code === 'INVALID_LEARNER_DATE');
  assert.throws(() => context.learnerDate_('07-09-2024'), (error) => error.code === 'INVALID_LEARNER_DATE');
  assert.throws(() => context.learnerDate_('2024-13-01'), (error) => error.code === 'INVALID_LEARNER_DATE');
});

test('optional learner fields preserve valid Ghanaian dates and canonicalise gender', () => {
  const context = makeContext();
  const result = context.learnerImportOptionalFields_({
    dateOfBirth: '09/07/2024',
    admissionDate: '24/10/2026',
    gender: 'Male ',
    guardianName: 'Prince Boateng',
    guardianPhone: '249040730',
    guardianRelationship: 'Father',
    guardianEmail: 'princeb001@gmail.com'
  });
  assert.equal(result.values.dateOfBirth, '2024-07-09');
  assert.equal(result.values.admissionDate, '2026-10-24');
  assert.equal(result.values.gender, 'Male');
  assert.equal(result.values.guardianName, 'Prince Boateng');
  assert.equal(result.values.guardianPhone, '249040730');
  assert.equal(result.errors.length, 0);
});

test('invalid optional learner fields are skipped without discarding valid profile details', () => {
  const context = makeContext();
  const result = context.learnerImportOptionalFields_({
    dateOfBirth: '31/02/2024',
    gender: 'Unknown',
    nationality: 'Ghanaian',
    guardianName: 'Prince Boateng',
    guardianPhone: 'bad-phone',
    guardianRelationship: 'Father',
    guardianEmail: 'not-an-email'
  });
  assert.equal(result.values.dateOfBirth, '');
  assert.equal(result.values.gender, '');
  assert.equal(result.values.nationality, 'Ghanaian');
  assert.equal(result.values.guardianName, '');
  assert.equal(result.values.guardianPhone, '');
  assert.equal(result.values.guardianRelationship, '');
  assert.equal(result.values.guardianEmail, '');
  assert.ok(result.errors.length >= 3);
});

test('upload diagnostic log entries are idempotent for the same batch and issue', () => {
  const context = makeContext();
  const headers = ['Error_ID','Import_Batch_ID','School_ID','Row_Number','Field_Name','Submitted_Value','Error_Type','Error_Description','Resolution_Status','Resolved_By','Resolved_At'];
  const sheet = makeSheet(headers);
  const auditContext = { spreadsheet: { getSheetByName: () => sheet }, schoolId: 'SCH-1' };
  context.learnerRecordImportError_(auditContext, 'BATCH-1', 2, 'Samuel Osei', 'OPTIONAL_FIELD_SKIPPED', 'Gender was skipped.');
  context.learnerRecordImportError_(auditContext, 'BATCH-1', 2, 'Samuel Osei', 'OPTIONAL_FIELD_SKIPPED', 'Gender was skipped.');
  assert.equal(sheet.values.length, 2);
  assert.equal(sheet.values[1][1], 'BATCH-1');
  assert.equal(sheet.values[1][6], 'OPTIONAL_FIELD_SKIPPED');
});
test('combined learner names are split into first, middle and last name components', () => {
  const context = makeContext();
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.learnerNameParts_('Samuel Osei'))),
    { firstName: 'Samuel', middleName: '', lastName: 'Osei', fullName: 'Samuel Osei' }
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.learnerNameParts_('Ama Serwaa Mensah'))),
    { firstName: 'Ama', middleName: 'Serwaa', lastName: 'Mensah', fullName: 'Ama Serwaa Mensah' }
  );
});

test('explicit learner name components take precedence and generate a consistent full name', () => {
  const context = makeContext();
  assert.deepEqual(
    JSON.parse(JSON.stringify(context.learnerNameParts_('ignored legacy value', 'Samuel', '', 'Osei'))),
    { firstName: 'Samuel', middleName: '', lastName: 'Osei', fullName: 'Samuel Osei' }
  );
});

test('combined guardian names are split for the two-column guardian contact schema', () => {
  const context = makeContext();
  const parts = context.learnerNameParts_('Prince Boateng');
  assert.equal(parts.firstName, 'Prince');
  assert.equal(parts.lastName, 'Boateng');
  assert.equal([parts.middleName, parts.lastName].filter(Boolean).join(' '), 'Boateng');
});
test('learner import identifies an exact permanent Learner ID as an existing record', () => {
  const context = makeContext();
  const existing = [{ Learner_ID: 'LRN-EXISTING', Full_Name: 'Samuel Osei', Current_Class_ID: 'CLASS-1', Admission_Number: 'PA-26-A343N1', Date_of_Birth: '2024-07-09' }];
  const result = context.learnerImportIdentityMatch_({ learnerId: 'LRN-EXISTING', fullName: 'Samuel Osei', classId: 'CLASS-1' }, existing, [], {});
  assert.equal(result.status, 'EXISTING');
  assert.equal(result.learnerId, 'LRN-EXISTING');
});

test('unique admission number plus consistent name identifies an existing learner', () => {
  const context = makeContext();
  const existing = [{ Learner_ID: 'LRN-SAMUEL', Full_Name: 'Samuel Osei', Current_Class_ID: 'CLASS-1', Admission_Number: 'PA-26-A343N1', Date_of_Birth: '2024-07-09' }];
  const result = context.learnerImportIdentityMatch_({ fullName: 'Samuel Osei', classId: 'CLASS-1', admissionNumber: 'PA-26-A343N1', dateOfBirth: '2024-07-09' }, existing, [], {});
  assert.equal(result.status, 'EXISTING');
  assert.equal(result.learnerId, 'LRN-SAMUEL');
});

test('same name and class without a unique identifier is sent for review, not silently rejected', () => {
  const context = makeContext();
  const existing = [{ Learner_ID: 'LRN-RUTH', Full_Name: 'Ruth Darko', Current_Class_ID: 'CLASS-2', Admission_Number: '', Date_of_Birth: '' }];
  const result = context.learnerImportIdentityMatch_({ fullName: 'Ruth Darko', classId: 'CLASS-2' }, existing, [], {});
  assert.equal(result.status, 'REVIEW');
  assert.equal(result.candidates[0].learnerId, 'LRN-RUTH');
  assert.match(result.reason, /same name/i);
});

test('a genuinely new learner is classified for administrator approval', () => {
  const context = makeContext();
  const existing = [{ Learner_ID: 'LRN-OTHER', Full_Name: 'Ama Mensah', Current_Class_ID: 'CLASS-1', Admission_Number: 'PA-001', Date_of_Birth: '2015-01-01' }];
  const result = context.learnerImportIdentityMatch_({ fullName: 'Samuel Osei', classId: 'CLASS-1', admissionNumber: 'PA-26-A343N1' }, existing, [], {});
  assert.equal(result.status, 'NEW');
  assert.match(result.reason, /new learner candidate/i);
});

test('admission-number collision with conflicting identity requires review', () => {
  const context = makeContext();
  const existing = [{ Learner_ID: 'LRN-SAMUEL', Full_Name: 'Samuel Osei', Current_Class_ID: 'CLASS-1', Admission_Number: 'PA-26-A343N1', Date_of_Birth: '2024-07-09' }];
  const result = context.learnerImportIdentityMatch_({ fullName: 'Samuel Boateng', classId: 'CLASS-1', admissionNumber: 'PA-26-A343N1', dateOfBirth: '2023-04-12' }, existing, [], {});
  assert.equal(result.status, 'REVIEW');
  assert.equal(result.hardConflict, true);
  assert.equal(result.candidates.length, 1);
  assert.match(result.reason, /conflict/i);
});

test('repeated rows in one upload are flagged for review instead of silently dropped', () => {
  const context = makeContext();
  const seen = {};
  const row = { fullName: 'Samuel Osei', classId: 'CLASS-1', admissionNumber: 'PA-26-A343N1' };
  assert.equal(context.learnerImportIdentityMatch_(row, [], [], seen).status, 'NEW');
  const second = context.learnerImportIdentityMatch_(row, [], [], seen);
  assert.equal(second.status, 'REVIEW');
  assert.match(second.reason, /another row/i);
});
test('same-name learners in different classes are still surfaced for identity review', () => {
  const context = makeContext();
  const existing = [{ Learner_ID: 'LRN-OLD', Full_Name: 'Ruth Darko', Current_Class_ID: 'CLASS-2', Admission_Number: '', Date_of_Birth: '' }];
  const result = context.learnerImportIdentityMatch_({ fullName: 'Ruth Darko', classId: 'CLASS-3' }, existing, [], {});
  assert.equal(result.status, 'REVIEW');
  assert.equal(result.candidates[0].learnerId, 'LRN-OLD');
});

test('an unrecognised supplied Learner ID cannot silently become a new learner', () => {
  const context = makeContext();
  const result = context.learnerImportIdentityMatch_({ learnerId: 'LRN-NOT-FOUND', fullName: 'New Person', classId: 'CLASS-1' }, [], [], {});
  assert.equal(result.status, 'REVIEW');
  assert.equal(result.hardConflict, true);
  assert.match(result.reason, /not found/i);
});
test('duplicate admission numbers are a blocking identity conflict, not an overrideable possible match', () => {
  const context = makeContext();
  const existing = [
    { Learner_ID: 'LRN-A', Full_Name: 'Learner A', Current_Class_ID: 'CLASS-1', Admission_Number: 'PA-100', Date_of_Birth: '' },
    { Learner_ID: 'LRN-B', Full_Name: 'Learner B', Current_Class_ID: 'CLASS-2', Admission_Number: 'PA-100', Date_of_Birth: '' }
  ];
  const result = context.learnerImportIdentityMatch_({ fullName: 'New Learner', classId: 'CLASS-1', admissionNumber: 'PA-100' }, existing, [], {});
  assert.equal(result.status, 'REVIEW');
  assert.equal(result.hardConflict, true);
  assert.equal(result.candidates.length, 2);
});
