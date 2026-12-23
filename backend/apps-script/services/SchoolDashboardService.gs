/**
 * Read-only school dashboard summary.
 *
 * The Firebase UID and School ID are revalidated against the central registry
 * before the school workbook is opened. The browser never supplies a workbook
 * ID or Drive resource ID.
 */
function getSchoolDashboardSummary_(params) {
  var membership = getSchoolAdminMembership_(params);
  var central = getCentralRegistryContext_().spreadsheet;
  var workspaceSheet = central.getSheetByName('Workspace_Registry');
  var workspace = findCentralRecord_(workspaceSheet, 'School_ID', membership.schoolId);

  if (!workspace ||
      String(workspace.Provisioning_Status) !== 'SUCCEEDED' ||
      !String(workspace.Workbook_ID || '')) {
    throw apiError_(
      'SCHOOL_WORKSPACE_UNAVAILABLE',
      'The school workspace is not currently available.'
    );
  }

  var spreadsheet = SpreadsheetApp.openById(String(workspace.Workbook_ID));
  var academicYears = readSchoolDashboardRecords_(spreadsheet, 'Academic_Years', membership.schoolId);
  var academicTerms = readSchoolDashboardRecords_(spreadsheet, 'Academic_Terms', membership.schoolId);
  var learners = readSchoolDashboardRecords_(spreadsheet, 'Learners', membership.schoolId);
  var teachers = readSchoolDashboardRecords_(spreadsheet, 'Teachers', membership.schoolId);
  var classes = readSchoolDashboardRecords_(spreadsheet, 'Classes', membership.schoolId);
  var feeLedger = readSchoolDashboardRecords_(spreadsheet, 'Learner_Fee_Ledger', membership.schoolId);
  var auditLogs = readSchoolDashboardRecords_(spreadsheet, 'School_Audit_Logs', membership.schoolId);

  var currentYear = academicYears.find(function (row) {
    return isSchoolDashboardTrue_(row.Is_Current) &&
      String(row.Academic_Year_Status || '').toUpperCase() !== 'INACTIVE';
  }) || null;

  var currentTerm = academicTerms.find(function (row) {
    return isSchoolDashboardTrue_(row.Is_Current) &&
      (!currentYear || String(row.Academic_Year_ID) === String(currentYear.Academic_Year_ID)) &&
      String(row.Term_Status || '').toUpperCase() !== 'INACTIVE';
  }) || null;

  var selectedLedger = feeLedger.filter(function (row) {
    if (String(row.Posting_Status || '').toUpperCase() !== 'POSTED') return false;
    if (currentYear && String(row.Academic_Year_ID) !== String(currentYear.Academic_Year_ID)) return false;
    if (currentTerm && String(row.Term_ID) !== String(currentTerm.Term_ID)) return false;
    return true;
  });

  var totalFeesAssessedPesewas = selectedLedger.reduce(function (total, row) {
    return total + schoolDashboardAmount_(row.Debit_Amount_Pesewas);
  }, 0);

  // Only payment/receipt postings count as money collected. Other credits,
  // such as adjustments or reversals, must not inflate the collection figure.
  var totalCollectedPesewas = selectedLedger.reduce(function (total, row) {
    return isSchoolDashboardPaymentPosting_(row) ?
      total + schoolDashboardAmount_(row.Credit_Amount_Pesewas) :
      total;
  }, 0);

  // Calculate arrears per learner so one learner's credit cannot offset
  // another learner's unpaid balance.
  var learnerBalances = {};

  selectedLedger.forEach(function (row) {
    var learnerId = String(row.Learner_ID || '').trim();
    if (!learnerId) return;

    if (!Object.prototype.hasOwnProperty.call(learnerBalances, learnerId)) {
      learnerBalances[learnerId] = 0;
    }

    learnerBalances[learnerId] +=
      schoolDashboardAmount_(row.Debit_Amount_Pesewas) -
      schoolDashboardAmount_(row.Credit_Amount_Pesewas);
  });

  var outstandingFeesPesewas = Object.keys(learnerBalances).reduce(
    function (total, learnerId) {
      return total + Math.max(0, learnerBalances[learnerId]);
    },
    0
  );

  var recentActivity = auditLogs
    .filter(function (row) { return String(row.Timestamp || '').trim() !== ''; })
    .sort(function (left, right) {
      return new Date(String(right.Timestamp)).getTime() -
        new Date(String(left.Timestamp)).getTime();
    })
    .slice(0, 5)
    .map(function (row) {
      return {
        action: String(row.Action || 'School activity'),
        module: String(row.Module || 'GENERAL'),
        summary: String(row.Change_Summary || ''),
        timestamp: String(row.Timestamp || ''),
        outcome: String(row.Outcome || '')
      };
    });

  var activeLearners = learners.filter(function (row) {
    return String(row.Learner_Status || '').toUpperCase() === 'ACTIVE';
  }).length;

  var activeTeachers = teachers.filter(function (row) {
    return String(row.Teacher_Status || '').toUpperCase() === 'ACTIVE';
  }).length;

  var activeClasses = classes.filter(function (row) {
    return String(row.Class_Status || '').toUpperCase() === 'ACTIVE';
  }).length;

  var feesConfigured = readSchoolDashboardRecords_(spreadsheet, 'Fee_Schedules', membership.schoolId)
    .some(function (row) {
      return String(row.Schedule_Status || '').toUpperCase() === 'ACTIVE';
    });

  return {
    school: {
      schoolId: membership.schoolId,
      schoolCode: membership.schoolCode,
      schoolName: membership.schoolName,
      administratorEmail: membership.email
    },
    period: {
      academicYear: currentYear ? String(currentYear.Academic_Year_Name || '') : '',
      term: currentTerm ? String(currentTerm.Term_Name || '') : '',
      label: currentTerm
        ? (currentYear ? String(currentYear.Academic_Year_Name || '') + ' · ' : '') +
          String(currentTerm.Term_Name || '')
        : currentYear
          ? String(currentYear.Academic_Year_Name || '')
           : 'No academic year or term configured'
    },
    metrics: {
      activeLearners: activeLearners,
      activeTeachers: activeTeachers,
      activeClasses: activeClasses,
      feesAssessedGhs: totalFeesAssessedPesewas / 100,
      feesCollectedGhs: totalCollectedPesewas / 100,
      outstandingFeesGhs: outstandingFeesPesewas / 100
    },
    setup: [
      { key: 'academic-year', label: 'Set up the academic year and terms', complete: Boolean(currentYear) },
      { key: 'classes', label: 'Create the school classes', complete: activeClasses > 0 },
      { key: 'teachers', label: 'Register teachers and staff', complete: activeTeachers > 0 },
      { key: 'learners', label: 'Register learners', complete: activeLearners > 0 },
      { key: 'fees', label: 'Configure fee schedules', complete: feesConfigured }
    ],
    recentActivity: recentActivity
  };
}

/**
 * Reads a workbook tab into header-keyed records and ignores rows belonging
 * to another school. A missing optional tab returns an empty collection.
 */
function readSchoolDashboardRecords_(spreadsheet, sheetName, schoolId) {
  var sheet = spreadsheet.getSheetByName(sheetName);

  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) {
    throw apiError_(
      'SCHOOL_WORKBOOK_SCHEMA_INCOMPLETE',
      'A required school dashboard worksheet is unavailable.'
    );
  }

  var values = sheet.getDataRange().getValues();
  var headers = values[0].map(function (value) { return String(value || '').trim(); });
  var schoolIdIndex = headers.indexOf('School_ID');

  if (schoolIdIndex < 0) {
    throw apiError_(
      'SCHOOL_WORKBOOK_SCHEMA_MISMATCH',
      'A required school dashboard worksheet has an invalid structure.'
    );
  }

  return values.slice(1).filter(function (row) {
    return String(row[schoolIdIndex] || '') === String(schoolId || '');
  }).map(function (row) {
    var record = {};
    headers.forEach(function (header, index) {
      if (header) record[header] = row[index];
    });
    return record;
  });
}

function isSchoolDashboardPaymentPosting_(row) {
  var transactionType = String(row.Transaction_Type || '').trim().toUpperCase();

  return transactionType === 'PAYMENT' ||
    transactionType === 'FEE_PAYMENT' ||
    transactionType === 'PAYMENT_RECEIVED' ||
    transactionType === 'RECEIPT' ||
    transactionType === 'FEE_RECEIPT';
}

function isSchoolDashboardTrue_(value) {
  return value === true || String(value || '').trim().toUpperCase() === 'TRUE';
}

function schoolDashboardAmount_(value) {
  var amount = Number(value || 0);
  return Number.isFinite(amount) ? amount : 0;
}
