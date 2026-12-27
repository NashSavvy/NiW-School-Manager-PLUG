'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'backend/apps-script/services/SchoolManagementService.gs'), 'utf8');

const headers = [
  'School_ID','School_Code','School_Name','School_Category','Ownership_Type',
  'Region','District','Community','Street_Address','GhanaPostGPS',
  'School_Phone','Alternate_Phone','Official_Email','Headteacher_Name',
  'Headteacher_Phone','Crest_Drive_File_ID','Crest_Updated_At',
  'Registration_Application_ID','School_Status','Created_At','Updated_At',
  'Schema_Version','School_Motto','Headteacher_Position'
];

function fixture(options = {}) {
  const profile = {
    School_ID: 'SCH-000001',
    School_Code: 'NIW-000001',
    School_Name: 'Example Basic School',
    School_Category: 'BASIC',
    Ownership_Type: 'PRIVATE',
    Region: 'Eastern',
    District: 'Ayensuano',
    Community: 'Coaltar',
    Street_Address: 'Main Road',
    GhanaPostGPS: 'ER-123-4567',
    School_Phone: '+233 24 000 0000',
    Alternate_Phone: '',
    Official_Email: 'office@example.edu.gh',
    Headteacher_Name: 'Ama Mensah',
    Headteacher_Phone: '',
    Crest_Drive_File_ID: '',
    Crest_Updated_At: '',
    Registration_Application_ID: 'APP-1',
    School_Status: 'ACTIVE',
    Created_At: '2026-01-01T00:00:00.000Z',
    Updated_At: '2026-01-01T00:00:00.000Z',
    Schema_Version: '1.4.8',
    School_Motto: '',
    Headteacher_Position: options.missingPosition ? '' : 'Headteacher'
  };
  const row = headers.map((header) => profile[header] ?? '');
  const rows = [headers.slice(), row];
  if (options.duplicate) rows.push(row.slice());
  const sheet = {
    getLastRow: () => rows.length,
    getLastColumn: () => headers.length,
    getDataRange: () => ({ getValues: () => rows.map((item) => item.slice()) }),
    getRange: (rowNumber) => ({
      setValues: (values) => { rows[rowNumber - 1] = values[0].slice(); }
    })
  };
  const auditEvents = [];
  const schoolContext = {
    schoolId: 'SCH-000001',
    membership: { userId: 'ADMIN-1', email: 'admin@example.edu.gh' },
    spreadsheet: { getSheetByName: (name) => name === 'School_Profile' ? sheet : null }
  };
  const context = vm.createContext({
    apiError_: (code, message) => Object.assign(new Error(message), { code }),
    getSchoolAcademicContext_: () => schoolContext,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    writeAcademicAudit_: (_context, action, moduleName, entityType, entityId, summary) => {
      if (options.auditFailure) throw new Error('Audit write failed');
      auditEvents.push({ action, moduleName, entityType, entityId, summary });
    },
    getSchoolApplicationRepository_: () => ({
      findById: () => options.application || null
    }),
    Utilities: {
      formatDate: (value) => String(value),
      base64Decode: (value) => Array.from(Buffer.from(value, 'base64')),
      base64Encode: (value) => Buffer.from(value).toString('base64')
    }
  });
  new vm.Script(source).runInContext(context);
  return { context, rows, sheet, auditEvents, schoolContext };
}

test('school profile updates only permitted fields and records an audit event', () => {
  const f = fixture();
  const result = f.context.updateSchoolProfile_({
    profile: {
      schoolMotto: 'Learning with purpose',
      district: 'Ayensuano',
      streetAddress: 'Updated Main Road',
      schoolPhone: '+233 24 111 2222',
      officialEmail: 'NEW@EXAMPLE.EDU.GH',
      headteacherName: 'Ama Mensah',
      headteacherPosition: 'Head of School'
    }
  });
  assert.equal(result.profile.School_Motto, 'Learning with purpose');
  assert.equal(result.profile.Street_Address, 'Updated Main Road');
  assert.equal(result.profile.Official_Email, 'new@example.edu.gh');
  assert.equal(result.profile.Headteacher_Position, 'Head of School');
  assert.equal(f.auditEvents.length, 1);
  assert.equal(f.auditEvents[0].action, 'UPDATE_SCHOOL_PROFILE');
  assert.equal(f.rows[1][headers.indexOf('School_Code')], 'NIW-000001');
});

test('school profile rejects immutable or unknown fields', () => {
  const f = fixture();
  assert.throws(
    () => f.context.updateSchoolProfile_({ profile: { schoolName: 'Different School' } }),
    (error) => error.code === 'SCHOOL_PROFILE_FIELD_NOT_EDITABLE'
  );
  assert.equal(f.rows[1][headers.indexOf('School_Name')], 'Example Basic School');
});

test('school profile rejects invalid email and phone values without writing', () => {
  const f = fixture();
  assert.throws(
    () => f.context.updateSchoolProfile_({ profile: { officialEmail: 'not-an-email' } }),
    (error) => error.code === 'INVALID_SCHOOL_PROFILE_EMAIL'
  );
  assert.throws(
    () => f.context.updateSchoolProfile_({ profile: { schoolPhone: '123' } }),
    (error) => error.code === 'INVALID_SCHOOL_PROFILE_PHONE'
  );
  assert.equal(f.rows[1][headers.indexOf('Official_Email')], 'office@example.edu.gh');
});

test('school profile update rolls back if its audit record cannot be written', () => {
  const f = fixture({ auditFailure: true });
  assert.throws(
    () => f.context.updateSchoolProfile_({ profile: { schoolMotto: 'A new motto' } }),
    /Audit write failed/
  );
  assert.equal(f.rows[1][headers.indexOf('School_Motto')], '');
});

test('duplicate school profile rows are rejected before data is returned', () => {
  const f = fixture({ duplicate: true });
  assert.throws(
    () => f.context.getSchoolManagementWorkspace_({}),
    (error) => error.code === 'DUPLICATE_SCHOOL_PROFILE'
  );
});

test('missing Head of School position is backfilled from the approved registration record', () => {
  const f = fixture({
    missingPosition: true,
    application: {
      status: 'APPROVED',
      schoolLeadership: { headOfSchoolFullName: 'Ama Mensah', headOfSchoolPosition: 'Head of School' }
    }
  });
  const result = f.context.getSchoolManagementWorkspace_({});
  assert.equal(result.profile.Headteacher_Position, 'Head of School');
  assert.equal(f.rows[1][headers.indexOf('Headteacher_Position')], 'Head of School');
  assert.equal(f.auditEvents[0].action, 'BACKFILL_SCHOOL_REGISTRATION_PROFILE');
});

test('school crest image validation checks file signatures, not only declared MIME types', () => {
  const f = fixture();
  assert.equal(f.context.schoolManagementImageMatchesMime_([137,80,78,71,13,10,26,10], 'image/png'), true);
  assert.equal(f.context.schoolManagementImageMatchesMime_([255,216,255,0], 'image/jpeg'), true);
  assert.equal(f.context.schoolManagementImageMatchesMime_([1,2,3,4], 'image/png'), false);
  assert.equal(f.context.schoolManagementImageMatchesMime_([1,2,3,4], 'image/svg+xml'), false);
});

test('school crest upload rejects unsupported MIME types before attempting Drive access', () => {
  const f = fixture();
  assert.throws(
    () => f.context.uploadSchoolCrest_({ mimeType: 'image/svg+xml', base64: 'PHN2Zz4=' }),
    (error) => error.code === 'SCHOOL_CREST_INVALID_TYPE'
  );
});

test('school management backend uses the registered Crest folder and preserves prior logo files', () => {
  assert.match(source, /Workspace_Registry/);
  assert.match(source, /Crest_Folder_ID/);
  assert.match(source, /SCHOOL_ID=/);
  assert.match(source, /PURPOSE=SCHOOL_CRESTS/);
  assert.match(source, /The previous logo file was retained/);
  assert.match(source, /schoolManagementFileBelongsToFolder_/);
});

test('school profile provisioning transfers Head of School position from the original application', () => {
  const provisioning = fs.readFileSync(path.join(root, 'backend/apps-script/services/SchoolWorkspaceProvisioningService.gs'), 'utf8');
  assert.match(provisioning, /Headteacher_Position:\s*leadership\.headOfSchoolPosition\s*\|\|\s*''/);
  assert.match(provisioning, /School_Motto:\s*''/);
});
