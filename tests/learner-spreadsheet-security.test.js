'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('vulnerable SheetJS dependency is removed and maintained browser XLSX libraries are declared', () => {
  const frontend = JSON.parse(read('frontend/package.json'));
  assert.equal(frontend.dependencies.xlsx, undefined);
  assert.equal(frontend.dependencies['read-excel-file'], '^9.3.32');
  assert.equal(frontend.dependencies['write-excel-file'], '^4.1.23');
  assert.equal(frontend.dependencies.firebase, '^13.5.1');
  const rootPackage = JSON.parse(read('package.json'));
  assert.equal(rootPackage.dependencies['firebase-admin'], '^14.7.0');
  assert.equal(rootPackage.engines.node, '24.x');
});

test('learner import uses browser-safe XLSX reader and writer without changing CSV parsing', () => {
  const panel = read('frontend/src/pages/LearnerManagementPanel.tsx');
  assert.match(panel, /import readXlsxFile from 'read-excel-file\/browser'/);
  assert.match(panel, /import writeExcelFile from 'write-excel-file\/browser'/);
  assert.match(panel, /readXlsxFile\(file,\{worker:false\}\)/);
  assert.match(panel, /parseCsvMatrix\(new TextDecoder\('utf-8'\)\.decode\(buffer\)\)/);
  assert.match(panel, /downloadCsvTemplate/);
  assert.doesNotMatch(panel, /from 'xlsx'|XLSX\./);
});

test('learner Excel template preserves text cells, filter, frozen headings and import instructions', () => {
  const panel = read('frontend/src/pages/LearnerManagementPanel.tsx');
  assert.match(panel, /format:'@'/);
  assert.match(panel, /type:String/);
  assert.match(panel, /autoFilter:\{from:\{row:1,column:1\},to:\{row:101,column:16\}\}/);
  assert.match(panel, /stickyRowsCount:1/);
  assert.match(panel, /Guardian Phone: keep this column as text and preserve the leading zero/);
  assert.match(panel, /niw-learner-import-template\.xlsx/);
});

test('legacy XLS workbooks are rejected with a safe conversion instruction', () => {
  const panel = read('frontend/src/pages/LearnerManagementPanel.tsx');
  assert.match(panel, /Legacy \.xls workbooks are not supported/);
  assert.match(panel, /Save the file as \.xlsx or CSV/);
});

test('XLSX read/write packages round-trip a guardian phone as text and retain the two-sheet template structure', async () => {
  const writeExcelFile = (await import('write-excel-file/node')).default;
  const readXlsxFile = (await import('read-excel-file/node')).default;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'niw-xlsx-test-'));
  const filePath = path.join(directory, 'learner-template.xlsx');
  try {
    const workbook = [
      {
        sheet: 'Learner Import',
        data: [
          ['Guardian Phone', 'First Name'],
          [{ value: '0249040730', type: String, format: '@' }, { value: 'Ama', type: String }]
        ],
        columns: [{ width: 20 }, { width: 20 }],
        autoFilter: { from: { row: 1, column: 1 }, to: { row: 2, column: 2 } },
        stickyRowsCount: 1
      },
      {
        sheet: 'Instructions',
        data: [[{ value: 'NIW SCHOOL MANAGER — LEARNER IMPORT INSTRUCTIONS', type: String }]],
        columns: [{ width: 120 }]
      }
    ];
    await writeExcelFile(workbook, { worker: false }).toFile(filePath);
    const workbookBytes = fs.readFileSync(filePath);
    const rows = await readXlsxFile(workbookBytes, { worker: false });
    console.log('NIW_XLSX_ROUNDTRIP_ROWS', JSON.stringify(rows));
    console.log('NIW_XLSX_ROUNDTRIP_BYTES', workbookBytes.length);
    assert.equal(rows[1][0], '0249040730');
    assert.equal(rows[1][1], 'Ama');
    const instructions = await readXlsxFile(workbookBytes, { sheet: 2, worker: false });
    console.log('NIW_XLSX_INSTRUCTIONS', JSON.stringify(instructions));
    assert.match(String(instructions[0][0]), /NIW SCHOOL MANAGER/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('Firebase Admin server code remains on modular entry points supported by SDK 14', () => {
  const admin = read('server/firebase/admin.js');
  assert.match(admin, /require\('firebase-admin\/app'\)/);
  assert.match(admin, /require\('firebase-admin\/auth'\)/);
  assert.doesNotMatch(admin, /require\('firebase-admin'\)/);
});
