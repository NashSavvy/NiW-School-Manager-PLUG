'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'frontend', 'src', 'pages', 'LearnerManagementPanel.tsx'),
  'utf8'
);
const start = source.indexOf('function detectImportDelimiter');
const end = source.indexOf('\nfunction splitLearnerName', start);
assert.ok(start >= 0 && end > start, 'learner import delimiter parser must exist');
const parserSource = source.slice(start, end)
  .replace(/\(text:string\)/g, '(text)')
  .replace(/:(?:string\[\]\[\]|string\[\])/g, '');
const sandbox = {};
vm.runInNewContext(
  parserSource + '\nglobalThis.parseCsvMatrix = parseCsvMatrix; globalThis.detectImportDelimiter = detectImportDelimiter;',
  sandbox
);
const parse = (text) => JSON.parse(JSON.stringify(sandbox.parseCsvMatrix(text)));

test('comma CSV keeps quoted commas inside residential addresses and preserves empty cells', () => {
  const csv = '\uFEFFLearner Name,Class,Date of Birth,Gender,Admission Date,Admission Number,Nationality,Residential Address,Previous School,Guardian Name,Guardian Phone,Guardian Relationship,Guardian Email\r\n'
    + 'Samuel Osei,Nursery 1,09/07/2024,Male ,24/10/2026,PA-26-A343N1,Ghanaian,"Hse. No. A45, ACP Estate Down.",N/A,Prince Boateng,0249040730,Father,princeb001@gmail.com\r\n'
    + 'Ruth Darko,Basic 1,,,,,,,,,,,\r\n';
  const rows = parse(csv);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].length, 13);
  assert.equal(rows[1].length, 13);
  assert.equal(rows[1][7], 'Hse. No. A45, ACP Estate Down.');
  assert.equal(rows[1][10], '0249040730');
  assert.equal(rows[2].length, 13);
  assert.equal(rows[2][2], '');
});

test('tab-separated 16-column learner files are split into columns, not treated as one field', () => {
  const headers = ['Existing Learner ID (if known)','First Name','Middle Name','Last Name','Class','Date of Birth','Gender','Admission Date','Admission Number','Nationality','Residential Address','Previous School','Guardian Name','Guardian Phone','Guardian Relationship','Guardian Email'];
  const row = ['','Samuel','','Osei','Nursery 1','09/07/2024','Male','24/10/2026','PA-26-A343N1','Ghanaian','Hse. No. A45, ACP Estate Down.','N/A','Prince Boateng','0249040730','Father','princeb001@gmail.com'];
  const tsv = headers.join('\t') + '\r\n' + row.map((value) => value.includes('\t') || value.includes('"') ? '"' + value.replace(/"/g, '""') + '"' : value).join('\t') + '\r\n';
  const rows = parse(tsv);
  assert.equal(rows[0].length, 16);
  assert.equal(rows[1].length, 16);
  assert.equal(rows[1][1], 'Samuel');
  assert.equal(rows[1][3], 'Osei');
  assert.equal(rows[1][10], 'Hse. No. A45, ACP Estate Down.');
  assert.equal(rows[1][13], '0249040730');
});

test('semicolon-delimited text files are detected and parsed', () => {
  const rows = parse('First Name;Last Name;Class\r\nAma;Mensah;Basic 1\r\n');
  assert.equal(rows[0].length, 3);
  assert.deepEqual(rows[1], ['Ama', 'Mensah', 'Basic 1']);
});
