import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import SchoolWorkspaceNavigation from '../components/SchoolWorkspaceNavigation';
import LearnerManagementPanel from './LearnerManagementPanel';
import StaffManagementPanel from './StaffManagementPanel';
import '../styles/school-workspace.css';

type ModuleKey = 'learners' | 'staff' | 'academics' | 'attendance' | 'finance' | 'reports';

type ModuleDefinition = {
  title: string;
  eyebrow: string;
  description: string;
  singular: string;
  primaryAction: string;
  stats: string[];
  columns: string[];
  guidance: string[];
};

const MODULES: Record<ModuleKey, ModuleDefinition> = {
  learners: {
    title: 'Learner Management',
    eyebrow: 'SCHOOL MANAGEMENT / LEARNERS',
    description: 'Manage learner profiles, admissions, enrolment, class placement and learner records.',
    singular: 'learner',
    primaryAction: 'Register learner',
    stats: ['Total learners', 'Active learners', 'New admissions', 'Awaiting placement'],
    columns: ['Learner ID', 'Learner name', 'Class', 'Gender', 'Admission date', 'Status'],
    guidance: [
      'Register a new learner and capture their admission details.',
      'Maintain a permanent Learner ID throughout the learner’s school journey.',
      'Manage class placement, guardian contacts and enrolment status.',
      'Keep learner records available to academics, attendance, finance and reports.'
    ]
  },
  staff: {
    title: 'Staff Management',
    eyebrow: 'SCHOOL MANAGEMENT / STAFF',
    description: 'Maintain teacher and non-teaching staff profiles, assignments and employment records.',
    singular: 'staff member',
    primaryAction: 'Add staff member',
    stats: ['Total staff', 'Active teachers', 'Non-teaching staff', 'On leave'],
    columns: ['Staff ID', 'Staff name', 'Staff category', 'Role', 'Assigned classes', 'Status'],
    guidance: [
      'Create staff profiles with permanent staff identifiers.',
      'Record qualifications, contacts and employment information.',
      'Assign teachers to classes and subjects.',
      'Maintain active, inactive and leave status history.'
    ]
  },
  academics: {
    title: 'Academics and Assessments',
    eyebrow: 'SCHOOL MANAGEMENT / ACADEMICS',
    description: 'Configure academic years, terms, classes, subjects, assessment structures and results.',
    singular: 'academic record',
    primaryAction: 'Set up academics',
    stats: ['Academic years', 'Current term', 'Classes', 'Subjects'],
    columns: ['Academic year', 'Term', 'Class', 'Subject', 'Assessment scheme', 'Status'],
    guidance: [
      'Configure academic years and terms before recording academic activity.',
      'Set up classes, subjects and teacher-subject assignments.',
      'Define assessment components, grading scales and promotion rules.',
      'Capture, review and approve learner assessment results.'
    ]
  },
  attendance: {
    title: 'Attendance Management',
    eyebrow: 'SCHOOL MANAGEMENT / ATTENDANCE',
    description: 'Record and monitor learner and staff attendance by date, class and academic period.',
    singular: 'attendance session',
    primaryAction: 'Record attendance',
    stats: ['School days', 'Learner attendance', 'Absences', 'Staff attendance'],
    columns: ['Date', 'Class / department', 'Person', 'Attendance status', 'Recorded by', 'Notes'],
    guidance: [
      'Record daily attendance by class and school day.',
      'Track present, absent, late and excused attendance statuses.',
      'Review attendance summaries by learner, class and term.',
      'Use approved attendance records in reports and school monitoring.'
    ]
  },
  finance: {
    title: 'Fees and Finance',
    eyebrow: 'SCHOOL MANAGEMENT / FEES AND FINANCE',
    description: 'Manage fee schedules, learner accounts, payments, receipts, arrears and financial reporting.',
    singular: 'financial transaction',
    primaryAction: 'Record payment',
    stats: ['Fees assessed', 'Fees collected', 'Total arrears', 'Unallocated payments'],
    columns: ['Transaction ID', 'Learner ID', 'Learner name', 'Fee category', 'Debit', 'Credit', 'Status'],
    guidance: [
      'Configure fee schedules by academic year, term and class.',
      'Maintain each learner’s account using their permanent Learner ID.',
      'Record payments and issue traceable receipts.',
      'Calculate arrears from posted ledger entries and preserve reversals and adjustments.'
    ]
  },
  reports: {
    title: 'Reports and Analytics',
    eyebrow: 'SCHOOL MANAGEMENT / REPORTS',
    description: 'Generate reliable school reports from approved academic, attendance and finance records.',
    singular: 'report',
    primaryAction: 'Create report',
    stats: ['Academic reports', 'Attendance reports', 'Finance reports', 'Available report types'],
    columns: ['Report name', 'Module', 'Academic year', 'Term', 'Generated on', 'Status'],
    guidance: [
      'Generate learner report cards and class performance summaries.',
      'Review attendance by learner, class, date range and term.',
      'Produce fee statements, arrears lists and collection summaries.',
      'Filter reports by academic year, term, class, fee category and learner.'
    ]
  }
};



function isModuleKey(value: string): value is ModuleKey {
  return Object.prototype.hasOwnProperty.call(MODULES, value);
}


type AcademicYearRecord = {
  Academic_Year_ID: string; Academic_Year_Name: string; Start_Date: string;
  End_Date: string; Academic_Year_Status: string; Is_Current: boolean | string;
};
type AcademicTermRecord = {
  Term_ID: string; Academic_Year_ID: string; Term_Name: string; Term_Order: number;
  Start_Date: string; End_Date: string; Term_Status: string; Is_Current: boolean | string;
};
type SchoolClassRecord = {
  Class_ID: string; Class_Code: string; Class_Name: string; Education_Level: string;
  Grade_Order: number | string; Section: string; Capacity: number | string; Class_Status: string;
};
type AcademicSubjectRecord = {Subject_ID:string;Subject_Code:string;Subject_Name:string;Education_Level:string;Applicable_Education_Levels?:string;Subject_Category:string;Subject_Status:string;Display_Order:number|string};
type ClassSubjectRecord = {Class_Subject_ID:string;Class_ID:string;Subject_ID:string;Academic_Year_ID:string;Term_ID?:string;Is_Compulsory:boolean|string;Status:string};
type AcademicWorkspaceData = {
  academicYears: AcademicYearRecord[];
  academicTerms: AcademicTermRecord[];
  classes: SchoolClassRecord[];
  activeClasses?: SchoolClassRecord[];
  subjects: AcademicSubjectRecord[];
  activeSubjects?: AcademicSubjectRecord[];
  classSubjects: ClassSubjectRecord[];
  activeClassSubjects?: ClassSubjectRecord[];
};

function csrfToken() {
  const item = document.cookie.split('; ').find((part) => part.startsWith('niw_school_csrf='));
  return item ? decodeURIComponent(item.split('=').slice(1).join('=')) : '';
}

async function academicRequest(url: string, method = 'GET', body?: Record<string, unknown>) {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-Niw-Csrf-Token': csrfToken() } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const payload = await response.json();
  if (!response.ok || payload.ok !== true) {
    if (response.status === 401 || response.status === 403) window.location.assign('/login');
    throw new Error(payload.message || 'The academic setup request could not be completed.');
  }
  return payload.data;
}

function AcademicSetupPanel({ schoolCode }: { schoolCode: string }) {
  const [data, setData] = useState<AcademicWorkspaceData>({ academicYears: [], academicTerms: [], classes: [], subjects: [], classSubjects: [] });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [operation, setOperation] = useState('');
  const [bulkProgress, setBulkProgress] = useState<number | null>(null);
  const [bulkCompleted, setBulkCompleted] = useState(0);
  const [bulkTotal, setBulkTotal] = useState(0);
  const [feedback, setFeedback] = useState<{ status: 'processing' | 'success' | 'error'; title: string; message: string } | null>(null);

  useEffect(() => {
    if (!feedback || feedback.status === 'processing') return;
    const timeout = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [feedback]);
  const [customTerm, setCustomTerm] = useState(false);
  const [customYear, setCustomYear] = useState(false);
  const [selectedClassGroups, setSelectedClassGroups] = useState<string[]>([]);
  const [yearForm, setYearForm] = useState({ name: '', startDate: '', endDate: '' });
  const [termForm, setTermForm] = useState({ academicYearId: '', name: '', order: '1', startDate: '', endDate: '' });
  const [currentForm, setCurrentForm] = useState({ academicYearId: '', termId: '' });
  const [classOfferingForm, setClassOfferingForm] = useState({classId:'',academicYearId:'',termId:'ALL',subjectIds:[] as string[],isCompulsory:true});
  const [overviewYearId, setOverviewYearId] = useState('');
  const [overviewTermId, setOverviewTermId] = useState('ALL');
  const [editingOverviewClassId, setEditingOverviewClassId] = useState('');
  const [overviewSubjectIds, setOverviewSubjectIds] = useState<string[]>([]);
  const levels = [
    { value: 'CRECHE', label: 'Creche', classes: ['Creche'] },
    { value: 'NURSERY', label: 'Nursery', classes: ['Nursery 1', 'Nursery 2'] },
    { value: 'KINDERGARTEN', label: 'Kindergarten (KG)', classes: ['KG 1', 'KG 2'] },
    { value: 'PRIMARY', label: 'Primary', classes: ['Basic 1', 'Basic 2', 'Basic 3', 'Basic 4', 'Basic 5', 'Basic 6'] },
    { value: 'JHS', label: 'Junior High School (JHS)', classes: ['JHS 1', 'JHS 2', 'JHS 3'] },
    { value: 'SHS', label: 'Senior High School (SHS)', classes: ['SHS 1', 'SHS 2', 'SHS 3'] },
    { value: 'OTHER', label: 'Other / Custom', classes: [] }
  ];
  const standardTerms = ['First Term', 'Second Term', 'Third Term'];
  const yearChoices = Array.from({length: 5}, (_, index) => { const y = new Date().getFullYear() - 1 + index; return y + '/' + (y + 1); });
  const classCode = (name: string) => name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

  async function refresh(showInitialLoading = false) {
    if (showInitialLoading && !data.academicYears.length && !data.academicTerms.length && !data.classes.length) setLoading(true);
    try {
      const result = await academicRequest('/api/school-admin/academics') as AcademicWorkspaceData;
      setData(result);
      const currentYear = result.academicYears.find((item) =>
        item.Is_Current === true || String(item.Is_Current).toUpperCase() === 'TRUE'
      );
      const currentTerm = result.academicTerms.find((item) =>
        (item.Is_Current === true || String(item.Is_Current).toUpperCase() === 'TRUE') &&
        (!currentYear || item.Academic_Year_ID === currentYear.Academic_Year_ID)
      );
      setCurrentForm({
        academicYearId: currentYear?.Academic_Year_ID || '',
        termId: currentTerm?.Term_ID || ''
      });
      setClassOfferingForm((previous) => ({
        ...previous,
        academicYearId: previous.academicYearId || currentYear?.Academic_Year_ID || result.academicYears[0]?.Academic_Year_ID || ''
      }));
      setTermForm((previous) => ({
        ...previous,
        academicYearId: previous.academicYearId || currentYear?.Academic_Year_ID || result.academicYears[0]?.Academic_Year_ID || ''
      }));
      setOverviewYearId((previous) => previous || currentYear?.Academic_Year_ID || result.academicYears[0]?.Academic_Year_ID || '');
      return true;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Unable to load academic records.';
      setFeedback({ status: 'error', title: 'Unable to load academic records', message });
      return false;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(true);
  }, [schoolCode]);

  async function refreshRecords() {
    setFeedback({ status: 'processing', title: 'Refreshing academic records', message: 'Loading the latest records from the school workbook…' });
    const refreshed = await refresh();
    if (refreshed) {
      setFeedback({ status: 'success', title: 'Refresh completed', message: 'The latest academic records have been loaded.' });
    }
  }

  async function submit(url: string, method: string, body: Record<string, unknown>, success: string): Promise<boolean> {
    setSaving(true);
    setOperation(success);
    setBulkProgress(null);
    setFeedback({ status: 'processing', title: success, message: 'Saving your changes…' });
    try {
      await academicRequest(url, method, body);
      const verified = await refresh();
      if (!verified) throw new Error('The server accepted the request, but the workspace could not be refreshed for confirmation. Please refresh and verify the record.');
      setFeedback({ status: 'success', title: 'Successfully completed', message: success + ' The updated workspace has been refreshed.' });
      return true;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'The change could not be saved.';
      setFeedback({ status: 'error', title: 'Action not completed', message });
      return false;
    } finally {
      setSaving(false);
      setOperation('');
    }
  }

  const preschoolClasses = [{ level: 'CRECHE', names: ['Creche'] }, { level: 'NURSERY', names: ['Nursery 1', 'Nursery 2'] }];
  const kindergartenClasses = [{ level: 'KINDERGARTEN', names: ['KG 1', 'KG 2'] }];
  const basicClasses = [{ level: 'PRIMARY', names: ['Basic 1', 'Basic 2', 'Basic 3', 'Basic 4', 'Basic 5', 'Basic 6'] }];
  const classGroups = [
    { id: 'preschool', label: 'Preschool', description: 'Creche, Nursery 1 and Nursery 2', classes: preschoolClasses },
    { id: 'kindergarten', label: 'Kindergarten', description: 'KG 1 and KG 2', classes: kindergartenClasses },
    { id: 'basic-all', label: 'Basic – All Levels', description: 'Preschool, Kindergarten and Basic 1–6', classes: [...preschoolClasses, ...kindergartenClasses, ...basicClasses] },
    { id: 'basic-exclusive', label: 'Basic – Exclusive', description: 'Kindergarten and Basic 1–6 (Preschool excluded)', classes: [...kindergartenClasses, ...basicClasses] },
    { id: 'jhs', label: 'Junior High', description: 'JHS 1–3', classes: [{ level: 'JHS', names: ['JHS 1', 'JHS 2', 'JHS 3'] }] },
    { id: 'shs', label: 'Senior High', description: 'SHS 1–3 — planned separately; inactive until Basic School is fully functional.', classes: [], inactive: true }
  ]; 
  function subjectAppliesToClass(subject: AcademicSubjectRecord, cls: SchoolClassRecord) {
    const configured = String(subject.Applicable_Education_Levels || subject.Education_Level || '')
      .split(/[;,|]/).map((value) => value.trim().toUpperCase()).filter(Boolean);
    return !configured.length || configured.includes('GENERAL') || configured.includes(String(cls.Education_Level || '').toUpperCase());
  }

  const selectedOfferingClass = data.classes.find((item) => item.Class_ID === classOfferingForm.classId);
  const selectedOfferingTermId = classOfferingForm.termId === 'ALL' ? '' : classOfferingForm.termId;
  const selectedOfferingTerm = data.academicTerms.find((item) => item.Term_ID === selectedOfferingTermId);
  const termsForOfferingYear = data.academicTerms.filter((item) =>
    item.Academic_Year_ID === classOfferingForm.academicYearId && item.Term_Status === 'ACTIVE'
  );
  const offeringsForSelection = data.classSubjects.filter((item) =>
    item.Class_ID === classOfferingForm.classId && item.Academic_Year_ID === classOfferingForm.academicYearId &&
    (!selectedOfferingTermId || !item.Term_ID || item.Term_ID === selectedOfferingTermId)
  );
  const activeOfferingIds = new Set(offeringsForSelection.filter((item) => String(item.Status).toUpperCase() === 'ACTIVE').map((item) => item.Subject_ID));

  const selectedOverviewTermId = overviewTermId === 'ALL' ? '' : overviewTermId;
  const overviewTermsForYear = data.academicTerms.filter((item) =>
    item.Academic_Year_ID === overviewYearId && item.Term_Status === 'ACTIVE'
  );
  const overviewOfferings = data.classSubjects.filter((item) =>
    item.Academic_Year_ID === overviewYearId &&
    (!selectedOverviewTermId ? !item.Term_ID : (!item.Term_ID || item.Term_ID === selectedOverviewTermId))
  );
  const overviewRows = data.classes
    .filter((schoolClass) => String(schoolClass.Class_Status).toUpperCase() === 'ACTIVE' ||
      overviewOfferings.some((item) => item.Class_ID === schoolClass.Class_ID))
    .map((schoolClass) => ({
      schoolClass,
      offerings: overviewOfferings.filter((item) => item.Class_ID === schoolClass.Class_ID)
    }));
  const editingOverviewClass = data.classes.find((item) => item.Class_ID === editingOverviewClassId);
  const editingOverviewOfferings = overviewOfferings.filter((item) => item.Class_ID === editingOverviewClassId);
  const lockedAllTermsSubjectIds = new Set(selectedOverviewTermId
    ? data.classSubjects.filter((item) =>
      item.Class_ID === editingOverviewClassId && item.Academic_Year_ID === overviewYearId &&
      !item.Term_ID && String(item.Status).toUpperCase() === 'ACTIVE'
    ).map((item) => item.Subject_ID)
    : []);
  const overviewSubjectOptions = editingOverviewClass
    ? data.subjects.filter((subject) => subject.Subject_Status === 'ACTIVE' &&
      subjectAppliesToClass(subject, editingOverviewClass))
    : [];

  function educationLevelLabel(value: string) {
    const labels: Record<string, string> = {
      CRECHE: 'Preschool', NURSERY: 'Preschool', KINDERGARTEN: 'Kindergarten',
      PRIMARY: 'Primary', JHS: 'Junior High School', SHS: 'Senior High School'
    };
    return labels[String(value || '').toUpperCase()] || String(value || '—').replace(/_/g, ' ');
  }

  function openOverviewManage(classId: string) {
    const records = overviewOfferings.filter((item) => item.Class_ID === classId);
    setOverviewSubjectIds([...new Set(records
      .filter((item) => String(item.Status).toUpperCase() === 'ACTIVE')
      .map((item) => item.Subject_ID))]);
    setEditingOverviewClassId(classId);
  }

  async function saveOverviewSubjects() {
    if (!editingOverviewClass || !overviewYearId) return;
    const selectedIds = new Set(overviewSubjectIds);
    const activeRecords = editingOverviewOfferings.filter((item) => String(item.Status).toUpperCase() === 'ACTIVE');
    const toRemove = activeRecords.filter((item) =>
      !selectedIds.has(item.Subject_ID) && !(selectedOverviewTermId && !item.Term_ID)
    );
    const toAdd = [...selectedIds].filter((subjectId) =>
      !activeRecords.some((item) => item.Subject_ID === subjectId)
    );
    if (!toRemove.length && !toAdd.length) {
      setEditingOverviewClassId('');
      return;
    }
    const yearName = data.academicYears.find((item) => item.Academic_Year_ID === overviewYearId)?.Academic_Year_Name || '';
    const termName = data.academicTerms.find((item) => item.Term_ID === selectedOverviewTermId)?.Term_Name || 'All Terms';
    if (!window.confirm('Save subject changes for ' + editingOverviewClass.Class_Name + ' in ' + yearName + ' · ' + termName +
      '? Subjects without dependencies will be removed. Subjects with historical or assessment dependencies will be retained as inactive.')) return;

    setSaving(true);
    setOperation('Updating class subject overview');
    setFeedback({ status: 'processing', title: 'Updating class subjects', message: 'Applying the selected subject changes safely…' });
    let removed = 0;
    let deactivated = 0;
    let added = 0;
    let failure = '';
    try {
      for (const offering of toRemove) {
        const result = await academicRequest('/api/school-admin/class-subject-delete', 'DELETE', {
          classSubjectId: offering.Class_Subject_ID
        }) as { removed?: boolean; deactivated?: boolean };
        if (result.removed) removed += 1;
        else if (result.deactivated) deactivated += 1;
      }
      for (const subjectId of toAdd) {
        const inactive = data.classSubjects.find((item) =>
          item.Class_ID === editingOverviewClassId && item.Subject_ID === subjectId &&
          item.Academic_Year_ID === overviewYearId && String(item.Term_ID || '') === selectedOverviewTermId &&
          String(item.Status).toUpperCase() === 'INACTIVE'
        );
        if (inactive) {
          await academicRequest('/api/school-admin/class-subject-status', 'PATCH', {
            classSubjectId: inactive.Class_Subject_ID, status: 'ACTIVE'
          });
        } else {
          await academicRequest('/api/school-admin/class-subjects', 'POST', {
            classId: editingOverviewClassId,
            subjectId,
            academicYearId: overviewYearId,
            termId: selectedOverviewTermId,
            isCompulsory: true
          });
        }
        added += 1;
      }
    } catch (cause) {
      failure = cause instanceof Error ? cause.message : 'The subject changes could not be completed.';
    }
    const refreshed = await refresh();
    if (!refreshed && !failure) failure = 'The changes were submitted, but the updated overview could not be refreshed for confirmation.';
    setSaving(false);
    setOperation('');
    setEditingOverviewClassId('');
    if (failure) {
      setFeedback({ status: 'error', title: 'Some subject changes were not completed', message: failure + ' Successfully completed changes have been retained and the overview has been refreshed.' });
    } else {
      setFeedback({ status: 'success', title: 'Class subjects updated', message:
        added + ' added/reactivated, ' + removed + ' permanently removed, ' + deactivated + ' retained as inactive.' });
    }
  }
  async function removeInactiveOverviewOffering(offering: ClassSubjectRecord) {
    const subjectName = data.subjects.find((item) => item.Subject_ID === offering.Subject_ID)?.Subject_Name || offering.Subject_ID;
    if (!window.confirm('Remove the inactive ' + subjectName + ' offering record? It will be permanently removed only if no teaching or assessment history depends on it.')) return;
    setSaving(true);
    setOperation('Removing inactive subject record');
    try {
      const result = await academicRequest('/api/school-admin/class-subject-delete', 'DELETE', {
        classSubjectId: offering.Class_Subject_ID
      }) as { removed?: boolean; dependencyCount?: number };
      const refreshed = await refresh();
      if (!refreshed) {
        setFeedback({ status: 'error', title: 'Refresh required', message: 'The removal request completed, but the overview could not be refreshed. Please refresh the page to verify the record.' });
      } else if (result.removed) {
        setFeedback({ status: 'success', title: 'Inactive record removed', message: subjectName + ' was permanently removed because no dependent records were found.' });
      } else {
        setFeedback({ status: 'success', title: 'Inactive record retained', message: subjectName + ' remains inactive because ' + (result.dependencyCount || 0) + ' historical or assessment record(s) depend on it.' });
      }
    } catch (cause) {
      setFeedback({ status: 'error', title: 'Record not removed', message: cause instanceof Error ? cause.message : 'The inactive offering could not be removed.' });
    } finally {
      setSaving(false);
      setOperation('');
      setEditingOverviewClassId('');
    }
  }

  const availableOfferingSubjects = selectedOfferingClass
    ? data.subjects.filter((subject) => subject.Subject_Status === 'ACTIVE' &&
      subjectAppliesToClass(subject, selectedOfferingClass) && !activeOfferingIds.has(subject.Subject_ID))
    : [];

  async function saveSelectedSubjects() {
    const selectedIds = classOfferingForm.subjectIds.slice();
    if (!classOfferingForm.academicYearId || !classOfferingForm.classId || !selectedIds.length) {
      setFeedback({ status: 'error', title: 'Select subjects first', message: 'Choose an academic year, term scope, class and at least one subject to save.' });
      return;
    }
    const className = selectedOfferingClass?.Class_Name || 'the selected class';
    const yearName = data.academicYears.find((item) => item.Academic_Year_ID === classOfferingForm.academicYearId)?.Academic_Year_Name || '';
    const termName = selectedOfferingTerm?.Term_Name || 'All Terms';
    if (!window.confirm('Save ' + selectedIds.length + ' subject(s) for ' + className + ' in ' + yearName + ' · ' + termName + '? Each offering will be validated and audited separately.')) return;
    setSaving(true);
    setOperation('Saving class subject offerings');
    setBulkCompleted(0);
    setBulkTotal(selectedIds.length);
    setBulkProgress(0);
    setFeedback({ status: 'processing', title: 'Saving class subject offerings', message: 'Validating and saving the selected offerings…' });
    let completed = 0;
    let failure = '';
    try {
      for (const subjectId of selectedIds) {
        try {
          const inactive = offeringsForSelection.find((item) =>
            item.Subject_ID === subjectId && String(item.Term_ID || '') === selectedOfferingTermId && String(item.Status).toUpperCase() === 'INACTIVE'
          );
          if (inactive) {
            await academicRequest('/api/school-admin/class-subject-status', 'PATCH', {
              classSubjectId: inactive.Class_Subject_ID, status: 'ACTIVE'
            });
          } else {
            await academicRequest('/api/school-admin/class-subjects', 'POST', {
              classId: classOfferingForm.classId,
              subjectId,
              academicYearId: classOfferingForm.academicYearId,
              termId: selectedOfferingTermId,
              isCompulsory: classOfferingForm.isCompulsory
            });
          }
          completed += 1;
          setBulkCompleted(completed);
          setBulkProgress(Math.round((completed / selectedIds.length) * 100));
        } catch (cause) {
          failure = cause instanceof Error ? cause.message : 'An offering could not be saved.';
          break;
        }
      }
      const refreshed = await refresh();
      if (!refreshed) {
        failure = (failure ? failure + ' ' : '') + 'The workbook changed, but the refreshed offering list could not be verified.';
      }
      const remaining = selectedIds.slice(completed);
      setClassOfferingForm((previous) => ({ ...previous, subjectIds: remaining }));
      if (failure) {
        setFeedback({ status: 'error', title: 'Partial save — ' + completed + ' of ' + selectedIds.length + ' saved', message: failure + (remaining.length ? ' The remaining subjects are still selected so you can review and retry them.' : '') });
      } else {
        setFeedback({ status: 'success', title: 'Successfully completed', message: completed + ' class-subject offering(s) saved and verified.' });
        setClassOfferingForm((previous) => ({ ...previous, subjectIds: [] }));
      }
    } finally {
      setSaving(false);
      setOperation('');
      setBulkProgress(null);
    }
  }

  async function addSelectedClassGroups() {
    const selected = classGroups.filter((group) => selectedClassGroups.includes(group.id) && !group.inactive);
    const standardByCode = new Map<string, { code: string; name: string; educationLevel: string; gradeOrder: number; section: string; capacity: string }>();
    selected.forEach((group) => group.classes.forEach((levelGroup) => levelGroup.names.forEach((name, index) => { const code = classCode(name); if (!standardByCode.has(code)) standardByCode.set(code, { code, name, educationLevel: levelGroup.level, gradeOrder: (levels.findIndex((level) => level.value === levelGroup.level) * 10) + index + 1, section: '', capacity: '' }); })));
    const standard = [...standardByCode.values()];
    const existingCodes = new Set(data.classes.map((item) => String(item.Class_Code).trim().toUpperCase()));
    const missing = standard.filter((item) => !existingCodes.has(item.code.toUpperCase()));
    if (!selected.length) {
      setFeedback({ status: 'error', title: 'No class group selected', message: 'Select at least one active class group before continuing.' });
      return;
    }
    if (!missing.length) {
      setFeedback({ status: 'success', title: 'No changes needed', message: 'All classes in the selected groups are already present. No duplicates were created.' });
      return;
    }
    if (!window.confirm('Add ' + missing.length + ' missing classes from ' + selected.map((group) => group.label).join(', ') + '? Existing classes will be retained.')) return;
    setSaving(true); setOperation('Adding selected class groups'); setBulkProgress(0); setBulkCompleted(0); setBulkTotal(missing.length); setFeedback({ status: 'processing', title: 'Adding selected class groups', message: 'Preparing ' + missing.length + ' classes…' });
    let completed = 0;
    try {
      for (const schoolClass of missing) {
        setOperation('Adding ' + schoolClass.name);
        setFeedback({ status: 'processing', title: 'Adding ' + schoolClass.name, message: 'Saving class ' + (completed + 1) + ' of ' + missing.length + '…' });
        await academicRequest('/api/school-admin/classes', 'POST', { schoolClass });
        completed += 1;
        setBulkCompleted(completed);
        setBulkProgress(Math.round(completed / missing.length * 100));
      }
      setOperation('Verifying saved classes');
      setFeedback({ status: 'processing', title: 'Verifying saved classes', message: 'All ' + completed + ' save requests were accepted. Refreshing the school workspace…' });
      const verified = await refresh();
      if (!verified) throw new Error('The class save requests were accepted, but the refreshed workspace could not be verified.');
      setFeedback({ status: 'success', title: 'Successfully completed', message: completed + ' classes were saved and confirmed in the school workspace. Existing classes were retained and duplicates were skipped.' });
      setSelectedClassGroups([]);
    } catch (cause) {
      const message = (cause instanceof Error ? cause.message : 'Bulk class creation stopped.') + ' ' + completed + ' of ' + missing.length + ' new classes received successful server responses. Refresh and verify before retrying; existing classes will be skipped.';
      setFeedback({ status: 'error', title: 'Bulk addition not fully completed', message });
      await refresh();
    } finally { setSaving(false); setOperation(''); setBulkProgress(null); setBulkCompleted(0); setBulkTotal(0); }
  }

  const selectedYear = data.academicYears.find((item) => item.Academic_Year_ID === currentForm.academicYearId);
  const termsForSelectedYear = data.academicTerms.filter((item) => item.Academic_Year_ID === currentForm.academicYearId);

  if (loading) return <div className="school-loading"><p>Loading academic records…</p></div>;

  return (
    <div className="academic-setup">
      <div className="school-module-breadcrumb"><a href="/school">Dashboard</a><span>/</span><span>Academics and Assessments</span></div>
      <section className="school-module-heading">
        <div>
          <span className="school-eyebrow">SCHOOL MANAGEMENT / ACADEMIC CONFIGURATION</span>
          <h1>Academic Setup and Classes</h1>
          <p>Configure the school calendar and class structure. These records will be used by learner placement, attendance, assessments and fees.</p>
        </div>
        <button type="button" className="button button--outline" onClick={() => void refreshRecords()} disabled={saving}>Refresh records</button>
      </section>



      <section className="school-panel academic-calendar-panel">
        <div className="school-panel-heading">
          <div>
            <h2>Academic Calendar</h2>
            <p>Manage academic years, terms and the current academic period together.</p>
          </div>
          <span className="school-module-count">{data.academicYears.length} years · {data.academicTerms.length} terms</span>
        </div>

        <div className="academic-calendar-management-grid">
          <div className="academic-calendar-section">
            <div className="academic-calendar-section-heading">
              <div><h3>Academic Years</h3><p>Create and maintain the school's academic years.</p></div>
            </div>
            <form className="academic-form-grid" onSubmit={(event) => {
              event.preventDefault();
              void (async () => {
                const saved = await submit('/api/school-admin/academic-years', 'POST', { academicYear: yearForm }, 'Academic year created.');
                if (saved) setYearForm({ name: '', startDate: '', endDate: '' });
              })();
            }}>
              <label>Academic year<select required value={customYear ? "__custom__" : yearForm.name} onChange={(event) => { if (event.target.value === "__custom__") { setCustomYear(true); setYearForm({ ...yearForm, name: "" }); } else { setCustomYear(false); setYearForm({ ...yearForm, name: event.target.value }); } }}><option value="">Select year</option>{yearChoices.map((year) => <option key={year} value={year}>{year}</option>)}<option value="__custom__">Other / custom year</option></select>{customYear && <input required maxLength={40} placeholder="Enter academic year" value={yearForm.name} onChange={(event) => setYearForm({ ...yearForm, name: event.target.value })} />}</label>
              <label>Start date<input required type="date" value={yearForm.startDate} onChange={(event) => setYearForm({ ...yearForm, startDate: event.target.value })} /></label>
              <label>End date<input required type="date" min={yearForm.startDate || undefined} value={yearForm.endDate} onChange={(event) => setYearForm({ ...yearForm, endDate: event.target.value })} /></label>
              <button className="button button--primary" type="submit" disabled={saving}>Add academic year</button>
            </form>
            <div className="school-module-table-wrap"><table className="school-module-table">
              <thead><tr><th>Academic year</th><th>Start</th><th>End</th><th>Status</th></tr></thead>
              <tbody>{data.academicYears.length ? data.academicYears.map((item) => <tr key={item.Academic_Year_ID}><td>{item.Academic_Year_Name}</td><td>{item.Start_Date}</td><td>{item.End_Date}</td><td>{item.Academic_Year_Status}</td></tr>) : <tr><td colSpan={4}>No academic years configured yet.</td></tr>}</tbody>
            </table></div>
          </div>

          <div className="academic-calendar-section">
            <div className="academic-calendar-section-heading">
              <div><h3>Academic Terms</h3><p>Terms must fall within their academic year and cannot overlap.</p></div>
            </div>
            <form className="academic-form-grid" onSubmit={(event) => {
              event.preventDefault();
              void (async () => {
                const saved = await submit('/api/school-admin/academic-terms', 'POST', { term: { ...termForm, order: Number(termForm.order) } }, 'Academic term created.');
                if (saved) setTermForm((previous) => ({ ...previous, name: '', startDate: '', endDate: '' }));
              })();
            }}>
              <label>Academic year<select required value={termForm.academicYearId} onChange={(event) => setTermForm({ ...termForm, academicYearId: event.target.value })}><option value="">Select year</option>{data.academicYears.filter((item) => item.Academic_Year_Status === 'ACTIVE').map((item) => <option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
              <label>Term name<select required value={customTerm ? "__custom__" : termForm.name} onChange={(event) => { const value = event.target.value; if (value === "__custom__") { setCustomTerm(true); setTermForm({ ...termForm, name: "" }); } else { setCustomTerm(false); setTermForm({ ...termForm, name: value, order: String(standardTerms.indexOf(value) + 1) }); } }}>{standardTerms.map((term) => <option key={term} value={term}>{term}</option>)}<option value="__custom__">Other / custom term</option></select>{customTerm && <input required maxLength={40} placeholder="Enter custom term" value={termForm.name} onChange={(event) => setTermForm({ ...termForm, name: event.target.value })} />}</label>
              <label>Term order<input required type="number" min="1" max="20" value={termForm.order} onChange={(event) => setTermForm({ ...termForm, order: event.target.value })} /></label>
              <label>Start date<input required type="date" value={termForm.startDate} onChange={(event) => setTermForm({ ...termForm, startDate: event.target.value })} /></label>
              <label>End date<input required type="date" min={termForm.startDate || undefined} value={termForm.endDate} onChange={(event) => setTermForm({ ...termForm, endDate: event.target.value })} /></label>
              <button className="button button--primary" type="submit" disabled={saving || !data.academicYears.length}>Add academic term</button>
            </form>
            <div className="school-module-table-wrap"><table className="school-module-table">
              <thead><tr><th>Term</th><th>Academic year</th><th>Start</th><th>End</th><th>Status</th></tr></thead>
              <tbody>{data.academicTerms.length ? data.academicTerms.map((item) => <tr key={item.Term_ID}><td>{item.Term_Name}</td><td>{data.academicYears.find((year) => year.Academic_Year_ID === item.Academic_Year_ID)?.Academic_Year_Name || '—'}</td><td>{item.Start_Date}</td><td>{item.End_Date}</td><td>{item.Term_Status}</td></tr>) : <tr><td colSpan={5}>No terms configured yet.</td></tr>}</tbody>
            </table></div>
          </div>
        </div>

        <div className="academic-current-period">
          <div className="academic-calendar-section-heading">
            <div><h3>Current Academic Period</h3><p>Select the one academic year and term that the school is currently operating.</p></div>
          </div>
          <form className="academic-current-period-form" onSubmit={(event) => {
            event.preventDefault();
            void submit('/api/school-admin/academic-current', 'PATCH', currentForm, 'Current academic period updated.');
          }}>
            <label>Academic year<select required value={currentForm.academicYearId} onChange={(event) => {
              const nextYear = event.target.value;
              const firstTerm = data.academicTerms.find((item) =>
                item.Academic_Year_ID === nextYear && item.Term_Status === 'ACTIVE'
              );
              setCurrentForm({ academicYearId: nextYear, termId: firstTerm?.Term_ID || '' });
            }}><option value="">Select year</option>{data.academicYears.filter((item) => item.Academic_Year_Status === 'ACTIVE').map((item) => <option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
            <label>Current term<select required value={currentForm.termId} onChange={(event) => setCurrentForm({ ...currentForm, termId: event.target.value })}><option value="">Select term</option>{termsForSelectedYear.filter((item) => item.Term_Status === 'ACTIVE').map((item) => <option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}</select></label>
            <button className="button button--primary" type="submit" disabled={saving || !selectedYear || !termsForSelectedYear.length}>Set current academic period</button>
          </form>
        </div>
      </section>

      <section className="school-panel academic-school-classes">
        <div className="school-panel-heading">
          <div>
            <h2>School Classes</h2>
            <p>Select the standard class groups the school operates. Existing classes are retained and overlapping selections never create duplicates.</p>
          </div>
          <span className="school-module-count">{data.classes.length} classes</span>
        </div>
        <div className="academic-bulk-action academic-group-picker">
          <div>
            <strong>Select class groups</strong>
            <small>Choose one or more groups, then add the missing classes to the school register.</small>
          </div>
          <div className="academic-group-options">
            {classGroups.map((group) => (
              <label key={group.id} className={'academic-group-option' + (group.inactive ? ' is-inactive' : '')}>
                <input
                  type="checkbox"
                  checked={selectedClassGroups.includes(group.id)}
                  disabled={saving || Boolean(group.inactive)}
                  onChange={(event) => setSelectedClassGroups((current) =>
                    event.target.checked ? [...current, group.id] : current.filter((id) => id !== group.id)
                  )}
                />
                <span>
                  <strong>{group.label}{group.inactive ? ' — Coming later' : ''}</strong>
                  <small>{group.description}</small>
                </span>
              </label>
            ))}
          </div>
          <button
            type="button"
            className="button button--primary"
            disabled={saving || selectedClassGroups.length === 0}
            onClick={() => void addSelectedClassGroups()}
          >
            {saving && bulkProgress !== null ? 'Adding… ' + bulkCompleted + '/' + bulkTotal : 'Add selected groups'}
          </button>
        </div>
      </section>

      <section className="school-panel">
        <div className="school-panel-heading"><div><h2>Class Subject Offerings</h2><p>Select the subjects taught in each active class for an academic year and term. All Terms applies the offering across the full year.</p></div><span className="school-module-count">{data.classSubjects.length} saved offerings</span></div>
        <form className="academic-form-grid" onSubmit={(event) => { event.preventDefault(); void saveSelectedSubjects(); }}>
          <label>Academic year<select required value={classOfferingForm.academicYearId} onChange={(event) => setClassOfferingForm({ ...classOfferingForm, academicYearId: event.target.value, termId: 'ALL', subjectIds: [] })}><option value="">Select academic year</option>{data.academicYears.filter((item) => item.Academic_Year_Status === 'ACTIVE').map((item) => <option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
          <label>Academic term<select required disabled={!classOfferingForm.academicYearId} value={classOfferingForm.termId} onChange={(event) => setClassOfferingForm({ ...classOfferingForm, termId: event.target.value, subjectIds: [] })}><option value="ALL">All Terms</option>{termsForOfferingYear.map((item) => <option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}</select></label>
          <label>Class<select required value={classOfferingForm.classId} onChange={(event) => setClassOfferingForm({ ...classOfferingForm, classId: event.target.value, subjectIds: [] })}><option value="">Select class</option>{data.classes.filter((item) => item.Class_Status === 'ACTIVE').map((item) => <option key={item.Class_ID} value={item.Class_ID}>{item.Class_Name}</option>)}</select></label>
          <label>Default requirement<select value={classOfferingForm.isCompulsory ? 'TRUE' : 'FALSE'} onChange={(event) => setClassOfferingForm({ ...classOfferingForm, isCompulsory: event.target.value === 'TRUE' })}><option value="TRUE">Compulsory</option><option value="FALSE">Optional</option></select></label>
          <fieldset className="academic-level-options">
            <legend>Subjects for {selectedOfferingClass?.Class_Name || 'the selected class'} · {selectedOfferingTerm?.Term_Name || 'All Terms'}</legend>
            <div className="academic-level-options__grid">
              {availableOfferingSubjects.map((subject) => {
                const previous = offeringsForSelection.find((item) => item.Subject_ID === subject.Subject_ID && String(item.Term_ID || '') === selectedOfferingTermId && String(item.Status).toUpperCase() === 'INACTIVE');
                return <label key={subject.Subject_ID}><input type="checkbox" checked={classOfferingForm.subjectIds.includes(subject.Subject_ID)} onChange={(event) => setClassOfferingForm((current) => ({ ...current, subjectIds: event.target.checked ? [...current.subjectIds, subject.Subject_ID] : current.subjectIds.filter((id) => id !== subject.Subject_ID) }))}/>{subject.Subject_Name}{previous ? ' · Reactivate' : ''}</label>;
              })}
            </div>
            {!classOfferingForm.academicYearId && <small>Select an academic year to begin.</small>}
            {classOfferingForm.academicYearId && !classOfferingForm.classId && <small>Select a class to view its applicable curriculum.</small>}
            {classOfferingForm.classId && !availableOfferingSubjects.length && <small>All applicable active subjects are already offered for this period, or no active catalogue subjects match this class level.</small>}
            {classOfferingForm.classId && <small>{activeOfferingIds.size} subject(s) already active for the selected period. Previously deactivated offerings can be reactivated without creating a new ID.</small>}
          </fieldset>
          <div className="academic-allocation-actions">
            <button className="button button--primary" type="submit" disabled={saving || !classOfferingForm.academicYearId || !classOfferingForm.classId || !classOfferingForm.subjectIds.length}>{saving && operation === 'Saving class subject offerings' ? 'Saving…' : 'Save Subjects'}</button>
            <button className="button button--outline" type="button" disabled={saving || !classOfferingForm.subjectIds.length} onClick={() => setClassOfferingForm((current) => ({ ...current, subjectIds: [] }))}>Clear selection</button>
          </div>
        </form>

      </section>

      <section className="school-panel academic-class-subject-overview">
        <div className="school-panel-heading">
          <div>
            <h2>General Class and Subjects Overview</h2>
            <p>Review saved subjects by individual class. Manage lets you update offerings while protecting teaching and assessment history.</p>
          </div>
          <span className="school-module-count">{overviewRows.length} classes</span>
        </div>
        <div className="academic-overview-filters">
          <label>Academic year
            <select value={overviewYearId} onChange={(event) => {
              setOverviewYearId(event.target.value);
              setOverviewTermId('ALL');
              setEditingOverviewClassId('');
            }}>
              <option value="">Select academic year</option>
              {data.academicYears.map((item) => <option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}
            </select>
          </label>
          <label>Academic term
            <select value={overviewTermId} disabled={!overviewYearId} onChange={(event) => {
              setOverviewTermId(event.target.value);
              setEditingOverviewClassId('');
            }}>
              <option value="ALL">All Terms</option>
              {overviewTermsForYear.map((item) => <option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}
            </select>
          </label>
        </div>
        <div className="school-module-table-wrap">
          <table className="school-module-table academic-overview-table">
            <thead><tr><th>Class</th><th>Code</th><th>Education Level</th><th>Subjects</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              {!overviewYearId ? (
                <tr><td colSpan={6}>Select an academic year to view the class subject overview.</td></tr>
              ) : overviewRows.length ? overviewRows.map(({ schoolClass, offerings }) => {
                const activeCount = offerings.filter((item) => String(item.Status).toUpperCase() === 'ACTIVE').length;
                const statusLabel = activeCount ? 'Active' : offerings.length ? 'Inactive' : 'Not configured';
                return (
                  <tr key={schoolClass.Class_ID}>
                    <td>{schoolClass.Class_Name}</td>
                    <td>{schoolClass.Class_Code}</td>
                    <td>{educationLevelLabel(schoolClass.Education_Level)}</td>
                    <td>
                      {offerings.length ? (
                        <div className="academic-overview-subjects">
                          {offerings.map((offering) => {
                            const subject = data.subjects.find((item) => item.Subject_ID === offering.Subject_ID);
                            return <span key={offering.Class_Subject_ID} className={String(offering.Status).toUpperCase() === 'ACTIVE' ? '' : 'is-inactive'}>
                              {subject?.Subject_Name || offering.Subject_ID}{String(offering.Status).toUpperCase() === 'ACTIVE' ? '' : ' · Inactive'}
                            </span>;
                          })}
                        </div>
                      ) : <span className="academic-overview-empty">No subject recorded yet</span>}
                    </td>
                    <td><span className={'academic-overview-status is-' + statusLabel.toLowerCase().replace(/\s+/g, '-')}>{statusLabel}</span></td>
                    <td>
                      <button type="button" className="button button--outline button--small" disabled={saving}
                        onClick={() => openOverviewManage(schoolClass.Class_ID)}>
                        Manage
                      </button>
                    </td>
                  </tr>
                );
              }) : (
                <tr><td colSpan={6}>No saved classes are available for this overview.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {editingOverviewClass && (
          <div className="academic-overview-editor">
            <div className="academic-overview-editor-heading">
              <div><strong>Manage subjects · {editingOverviewClass.Class_Name}</strong><small>{data.academicYears.find((item) => item.Academic_Year_ID === overviewYearId)?.Academic_Year_Name} · {data.academicTerms.find((item) => item.Term_ID === selectedOverviewTermId)?.Term_Name || 'All Terms'}</small></div>
              <button type="button" className="button button--outline button--small" disabled={saving} onClick={() => setEditingOverviewClassId('')}>Close</button>
            </div>
            <fieldset className="academic-level-options">
              <legend>Subjects for {educationLevelLabel(editingOverviewClass.Education_Level)}</legend>
              <div className="academic-level-options__grid">
                {overviewSubjectOptions.map((subject) => {
                  const locked = lockedAllTermsSubjectIds.has(subject.Subject_ID);
                  return <label key={subject.Subject_ID}>
                    <input type="checkbox" checked={overviewSubjectIds.includes(subject.Subject_ID)} disabled={saving || locked}
                      onChange={(event) => setOverviewSubjectIds((current) =>
                        event.target.checked ? [...current, subject.Subject_ID] : current.filter((id) => id !== subject.Subject_ID)
                      )}/>
                    {subject.Subject_Name}{locked ? ' · All Terms' : ''}
                  </label>;
                })}
              </div>
              {!overviewSubjectOptions.length && <small>No active curriculum subjects apply to this class level.</small>}
            </fieldset>
            <small className="academic-overview-editor-note">Unchecking a subject removes it when no records depend on it. Historical teaching or assessment records retain the offering as inactive. Active or suspended teaching assignments must be resolved first.</small>
            {editingOverviewOfferings.some((item) => String(item.Status).toUpperCase() === 'INACTIVE') && (
              <div className="academic-overview-inactive-list">
                <strong>Inactive offering records</strong>
                {editingOverviewOfferings.filter((item) => String(item.Status).toUpperCase() === 'INACTIVE').map((item) => (
                  <div key={item.Class_Subject_ID}>
                    <span>{data.subjects.find((subject) => subject.Subject_ID === item.Subject_ID)?.Subject_Name || item.Subject_ID}</span>
                    <button type="button" className="button button--outline button--small" disabled={saving}
                      onClick={() => void removeInactiveOverviewOffering(item)}>Remove record</button>
                  </div>
                ))}
              </div>
            )}
            <div className="academic-allocation-actions">
              <button type="button" className="button button--primary" disabled={saving} onClick={() => void saveOverviewSubjects()}>
                {saving && operation === 'Updating class subject overview' ? 'Saving…' : 'Save changes'}
              </button>
              <button type="button" className="button button--outline" disabled={saving}
                onClick={() => setOverviewSubjectIds([...lockedAllTermsSubjectIds])}>
                Remove all editable subjects
              </button>
            </div>
          </div>
        )}
      </section>

      {feedback && (
        <div className={'academic-operation-float is-' + feedback.status} role={feedback.status === 'error' ? 'alert' : 'status'} aria-live="polite">
          {feedback.status === 'processing' ? <span className="school-loading-spinner" aria-hidden="true" /> : <span className="academic-operation-icon" aria-hidden="true">{feedback.status === 'success' ? '✓' : '!'}</span>}
          <div className="academic-operation-copy">
            <strong>{feedback.title}</strong>
            <small>{feedback.message}</small>
            {feedback.status === 'processing' && bulkProgress !== null && (
              <>
                <div className="academic-progress-track"><span style={{ width: bulkProgress + '%' }} /></div>
                <small>{bulkCompleted} of {bulkTotal} classes saved ({bulkProgress}%). Progress advances after each successful server response.</small>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


type AcademicTeachingStaff = {
  Staff_ID: string;
  Teacher_ID: string;
  Full_Name: string;
  Staff_Category: string;
  Staff_Status: string;
};
type AcademicTeachingAssignment = {
  Assignment_ID: string;
  Teacher_ID: string;
  Class_ID: string;
  Subject_ID: string;
  Assignment_Type: string;
  Academic_Year_ID: string;
  Term_ID: string;
  Assignment_Status: string;
  Start_Date: string;
  End_Date: string;
  Staff_Name: string;
  Class_Name: string;
  Subject_Name: string;
  Academic_Year_Name: string;
  Term_Name: string;
};
type AcademicTeachingWorkspace = {
  staff: AcademicTeachingStaff[];
  classes: SchoolClassRecord[];
  subjects: AcademicSubjectRecord[];
  academicYears: AcademicYearRecord[];
  academicTerms: AcademicTermRecord[];
  classSubjects: ClassSubjectRecord[];
  assignments: AcademicTeachingAssignment[];
};

function AcademicTeachingAllocationPanel() {
  const [data, setData] = useState<AcademicTeachingWorkspace>({
    staff: [], classes: [], subjects: [], academicYears: [], academicTerms: [], classSubjects: [], assignments: []
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [staffId, setStaffId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [termId, setTermId] = useState('');
  const [classIds, setClassIds] = useState<string[]>([]);
  const [responsibilities, setResponsibilities] = useState<string[]>([]);
  const [subjectIdsByClass, setSubjectIdsByClass] = useState<Record<string, string[]>>({});
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sharedGroupId, setSharedGroupId] = useState('');
  const [viewYearId, setViewYearId] = useState('');
  const [viewTermId, setViewTermId] = useState('');
  const [viewClassId, setViewClassId] = useState('');
  

  async function refresh() {
    setError('');
    try {
      const result = await academicRequest('/api/school-admin/academic-teaching') as AcademicTeachingWorkspace;
      setData(result);
      const currentYear = result.academicYears.find((year) =>
        year.Is_Current === true || String(year.Is_Current).toUpperCase() === 'TRUE'
      ) || result.academicYears[0];
      const nextYearId = academicYearId || currentYear?.Academic_Year_ID || '';
      setAcademicYearId(nextYearId);
      setViewYearId((previous) => previous || nextYearId);
      const currentTerm = result.academicTerms.find((term) =>
        term.Academic_Year_ID === nextYearId &&
        (term.Is_Current === true || String(term.Is_Current).toUpperCase() === 'TRUE')
      );
      setTermId((previous) => previous || currentTerm?.Term_ID || '');
      setViewTermId((previous) => previous || currentTerm?.Term_ID || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Teaching allocation records could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void refresh(); }, []);

  const eligibleTeachers = data.staff.filter((item) =>
    item.Staff_Category === 'TEACHING' && item.Staff_Status === 'ACTIVE'
  );
  const termsForYear = data.academicTerms.filter((term) => term.Academic_Year_ID === academicYearId && term.Term_Status === 'ACTIVE');
  const classesForYear = data.classes.filter((item) => item.Class_Status === 'ACTIVE');
  const selectedClass = data.classes.find((item) => item.Class_ID === viewClassId);
  const activeViewAssignments = data.assignments.filter((item) =>
    item.Academic_Year_ID === viewYearId &&
    (!viewTermId || !item.Term_ID || item.Term_ID === viewTermId) &&
    String(item.Assignment_Status).toUpperCase() === 'ACTIVE'
  );
  const classTeacherAssignments = activeViewAssignments.filter((item) =>
    item.Class_ID === viewClassId && item.Assignment_Type === 'CLASS_TEACHER'
  );
  const offeredSubjects = data.classSubjects.filter((item) =>
    item.Class_ID === viewClassId && item.Academic_Year_ID === viewYearId && item.Status === 'ACTIVE' &&
    (!viewTermId ? !item.Term_ID : (!item.Term_ID || item.Term_ID === viewTermId))
  );
  const subjectRows = offeredSubjects.map((offering) => {
    const subject = data.subjects.find((item) => item.Subject_ID === offering.Subject_ID);
    const assignments = activeViewAssignments.filter((item) =>
      item.Class_ID === viewClassId && item.Subject_ID === offering.Subject_ID &&
      ['SUBJECT_TEACHER', 'ROTATIONAL_TEACHER'].includes(item.Assignment_Type)
    );
    return { offering, subject, assignments };
  });
  const unassignedCount = subjectRows.filter((item) => item.assignments.length === 0).length;

  function toggleResponsibility(value: string) {
    setResponsibilities((current) => {
      if (current.includes(value)) return current.filter((item) => item !== value);
      if (value === 'SUBJECT_TEACHER') return [...current.filter((item) => item !== 'ROTATIONAL_TEACHER'), value];
      if (value === 'ROTATIONAL_TEACHER') return [...current.filter((item) => item !== 'SUBJECT_TEACHER'), value];
      return [...current, value];
    });
  }

  function toggleClass(classId: string) {
    setClassIds((current) => current.includes(classId)
      ? current.filter((item) => item !== classId)
      : [...current, classId]);
    setSubjectIdsByClass((current) => ({ ...current, [classId]: current[classId] || [] }));
  }

  function toggleSubject(classId: string, subjectId: string) {
    setSubjectIdsByClass((current) => {
      const selected = current[classId] || [];
      return {
        ...current,
        [classId]: selected.includes(subjectId)
          ? selected.filter((item) => item !== subjectId)
          : [...selected, subjectId]
      };
    });
  }

  function buildAssignments() {
    const batch: Record<string, unknown>[] = [];
    classIds.forEach((classId) => {
      if (responsibilities.includes('CLASS_TEACHER')) {
        batch.push({
          assignmentType: 'CLASS_TEACHER', classId, academicYearId, termId,
          startDate, endDate
        });
      }
      if (responsibilities.includes('SUBJECT_TEACHER') || responsibilities.includes('ROTATIONAL_TEACHER')) {
        (subjectIdsByClass[classId] || []).forEach((subjectId) => {
          batch.push({
            assignmentType: responsibilities.includes('ROTATIONAL_TEACHER') ? 'ROTATIONAL_TEACHER' : 'SUBJECT_TEACHER',
            classId, subjectId, academicYearId, termId, startDate, endDate, sharedGroupId
          });
        });
      }
    });
    return batch;
  }

  async function saveAssignments(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const batch = buildAssignments();
    if (!staffId || !academicYearId || !classIds.length || !responsibilities.length || !batch.length) {
      setError('Select an eligible teacher, academic year, at least one class and responsibility. Subject responsibilities also require at least one offered subject.');
      return;
    }
    if (batch.length > 60) {
      setError('This allocation contains more than 60 rows. Split it into smaller batches so each change can be reviewed safely.');
      return;
    }
    const teacher = eligibleTeachers.find((item) => item.Staff_ID === staffId);
    const summary = batch.map((item) => {
      const cls = data.classes.find((record) => record.Class_ID === item.classId)?.Class_Name || 'Class';
      const subject = item.subjectId ? data.subjects.find((record) => record.Subject_ID === item.subjectId)?.Subject_Name : '';
      return cls + (subject ? ' — ' + subject : ' — Class Teacher') + ' (' + String(item.assignmentType).replace(/_/g, ' ') + ')';
    });
    if (!window.confirm('Review teaching allocation for ' + (teacher?.Full_Name || staffId) + ':\n\n' + summary.join('\n') + '\n\nAcademic year: ' + (data.academicYears.find((item) => item.Academic_Year_ID === academicYearId)?.Academic_Year_Name || '') + '\nTerm: ' + (termsForYear.find((item) => item.Term_ID === termId)?.Term_Name || 'All Terms') + '\n\nSave ' + batch.length + ' allocation(s)?')) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await academicRequest('/api/school-admin/academic-assignments', 'POST', { staffId, assignments: batch });
      setNotice(batch.length + ' teaching allocation(s) were saved and verified.');
      setClassIds([]);
      setResponsibilities([]);
      setSubjectIdsByClass({});
      setSharedGroupId('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The teaching allocations could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function endAssignment(assignmentId: string) {
    if (!window.confirm('End this teaching assignment? The historical record will be retained.')) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await academicRequest('/api/school-admin/academic-assignment-status', 'PATCH', {
        assignmentId, endDate: new Date().toISOString().slice(0, 10)
      });
      setNotice('The teaching assignment was ended.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The assignment could not be ended.');
    } finally {
      setSaving(false);
    }
  }

  function prepareClassTeacher() {
    if (!viewClassId) return;
    setClassIds([viewClassId]);
    setResponsibilities(['CLASS_TEACHER']);
    setSubjectIdsByClass({});
    setAcademicYearId(viewYearId);
    setTermId(viewTermId);
    setNotice('Class Teacher allocation selected. Complete the teacher field above and review before saving.');
  }

  function prepareSubjectTeacher() {
    if (!viewClassId) return;
    setClassIds([viewClassId]);
    setResponsibilities(['SUBJECT_TEACHER']);
    setSubjectIdsByClass({ [viewClassId]: [] });
    setAcademicYearId(viewYearId);
    setTermId(viewTermId);
    setNotice('Subject Teacher allocation selected. Choose the offered subject(s) for this class above.');
  }

  return (
    <div className="academic-setup">
      <section className="school-panel">
        <div className="school-panel-heading">
          <div><h2>Teaching allocations</h2><p>Academics owns approved class, subject and rotational teaching assignments. Staff records remain managed in Staff Management.</p></div>
          <span className="school-module-count">{data.assignments.filter((item) => item.Assignment_Status === 'ACTIVE').length} active assignments</span>
        </div>
        {loading ? <p className="learner-loading">Loading teaching allocation records…</p> : (
          <>
            <form className="academic-form-grid" onSubmit={saveAssignments}>
              <label>Academic year<select required value={academicYearId} onChange={(event) => { setAcademicYearId(event.target.value); setTermId(''); setClassIds([]); setSubjectIdsByClass({}); setStartDate(''); setEndDate(''); }}><option value="">Select academic year</option>{data.academicYears.map((item) => <option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
              <label>Term scope<select value={termId} onChange={(event) => setTermId(event.target.value)}><option value="">All Terms</option>{termsForYear.map((item) => <option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}</select></label>
              <label>Teacher / Staff ID<select required value={staffId} onChange={(event) => setStaffId(event.target.value)}><option value="">Select eligible teaching staff</option>{eligibleTeachers.map((item) => <option key={item.Staff_ID} value={item.Staff_ID}>{item.Full_Name} · {item.Staff_ID}</option>)}</select></label>
              <label>Effective start date<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
              <label>Effective end date<input type="date" min={startDate || undefined} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
              <label>Shared teaching group ID (optional)<input maxLength={100} value={sharedGroupId} onChange={(event) => setSharedGroupId(event.target.value)} placeholder="Use the same ID for approved shared teaching" /></label>
              <fieldset className="academic-level-options">
                <legend>Assignment responsibility *</legend>
                <div className="academic-level-options__grid">
                  {[
                    { value: 'CLASS_TEACHER', label: 'Class Teacher' },
                    { value: 'SUBJECT_TEACHER', label: 'Subject Teacher' },
                    { value: 'ROTATIONAL_TEACHER', label: 'Rotational Teacher' }
                  ].map((item) => <label key={item.value}><input type="checkbox" checked={responsibilities.includes(item.value)} onChange={() => toggleResponsibility(item.value)} />{item.label}</label>)}
                </div>
                <small>Class Teacher responsibility does not automatically grant subject permissions. Select subjects explicitly.</small>
              </fieldset>
              <fieldset className="academic-level-options">
                <legend>Class assignment *</legend>
                <div className="academic-level-options__grid">
                  {classesForYear.map((item) => <label key={item.Class_ID}><input type="checkbox" checked={classIds.includes(item.Class_ID)} onChange={() => toggleClass(item.Class_ID)} />{item.Class_Name}</label>)}
                </div>
              </fieldset>
              {(responsibilities.includes('SUBJECT_TEACHER') || responsibilities.includes('ROTATIONAL_TEACHER')) && classIds.map((classId) => {
                const cls = data.classes.find((item) => item.Class_ID === classId);
                const offered = data.classSubjects.filter((item) => item.Class_ID === classId && item.Academic_Year_ID === academicYearId && item.Status === 'ACTIVE' &&
                  (!termId ? !item.Term_ID : (!item.Term_ID || item.Term_ID === termId)));
                return (
                  <fieldset className="academic-level-options" key={classId}>
                    <legend>Offered subjects · {cls?.Class_Name || 'Selected class'}</legend>
                    <div className="academic-level-options__grid">
                      {offered.map((offering) => {
                        const subject = data.subjects.find((item) => item.Subject_ID === offering.Subject_ID);
                        return subject ? <label key={subject.Subject_ID}><input type="checkbox" checked={(subjectIdsByClass[classId] || []).includes(subject.Subject_ID)} onChange={() => toggleSubject(classId, subject.Subject_ID)} />{subject.Subject_Name}</label> : null;
                      })}
                    </div>
                    {!offered.length && <small>No active subject offerings exist for this class and academic year. Configure the offering above first.</small>}
                  </fieldset>
                );
              })}
              <div className="academic-allocation-actions">
                <button className="button button--primary" type="submit" disabled={saving || loading}>{saving ? 'Saving allocations…' : 'Review and save allocations'}</button>
                <button className="button button--outline" type="button" disabled={saving} onClick={() => { setClassIds([]); setResponsibilities([]); setSubjectIdsByClass({}); }}>Clear selections</button>
              </div>
            </form>
            <div className="school-panel-heading"><div><h3>Class-centred allocation overview</h3><p>Review the approved class teacher and every subject offering for the selected academic period.</p></div></div>
            <div className="academic-form-grid">
              <label>Academic year<select value={viewYearId} onChange={(event) => { setViewYearId(event.target.value); setViewTermId(''); setViewClassId(''); }}><option value="">Select year</option>{data.academicYears.map((item) => <option key={item.Academic_Year_ID} value={item.Academic_Year_ID}>{item.Academic_Year_Name}</option>)}</select></label>
              <label>Term<select value={viewTermId} onChange={(event) => setViewTermId(event.target.value)}><option value="">All Terms</option>{data.academicTerms.filter((item) => item.Academic_Year_ID === viewYearId).map((item) => <option key={item.Term_ID} value={item.Term_ID}>{item.Term_Name}</option>)}</select></label>
              <label>Class<select value={viewClassId} onChange={(event) => setViewClassId(event.target.value)}><option value="">Select class</option>{data.classes.map((item) => <option key={item.Class_ID} value={item.Class_ID}>{item.Class_Name}</option>)}</select></label>
            </div>
            {selectedClass && (
              <>
                <div className="academic-allocation-summary"><strong>{selectedClass.Class_Name}</strong><span>Class teacher: {classTeacherAssignments.map((item) => item.Staff_Name || item.Teacher_ID).join(', ') || 'Unassigned'}</span><span>Unassigned subjects: {unassignedCount} of {subjectRows.length}</span></div>
                <div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Class</th><th>Class teacher</th><th>Subject</th><th>Assigned teacher(s)</th><th>Allocation status</th><th>Action</th></tr></thead><tbody>
                  {subjectRows.map((row) => <tr key={row.offering.Class_Subject_ID}><td>{selectedClass.Class_Name}</td><td>{classTeacherAssignments.map((item) => item.Staff_Name || item.Teacher_ID).join(', ') || 'Unassigned'}</td><td>{row.subject?.Subject_Name || row.offering.Subject_ID}</td><td>{row.assignments.map((item) => item.Staff_Name || item.Teacher_ID).join(', ') || 'Unassigned'}</td><td>{row.assignments.length ? 'Assigned' : 'Unassigned'}</td><td>{row.assignments.filter((item) => ['ACTIVE','SUSPENDED'].includes(item.Assignment_Status)).map((item) => <button key={item.Assignment_ID} type="button" className="button button--outline button--small" disabled={saving} onClick={() => void endAssignment(item.Assignment_ID)}>End</button>)}</td></tr>)}
                  {!subjectRows.length && <tr><td colSpan={6}>No active subject offerings exist for this class and academic year.</td></tr>}
                </tbody></table></div>
                <div className="academic-allocation-actions">
                  <button type="button" className="button button--outline button--small" onClick={prepareClassTeacher}>Allocate Class Teacher</button>
                  <button type="button" className="button button--outline button--small" onClick={prepareSubjectTeacher}>Allocate Subject Teacher</button>
                </div>
              </>
            )}
            <div className="school-module-table-wrap"><table className="school-module-table"><thead><tr><th>Teacher</th><th>Class</th><th>Subject / responsibility</th><th>Academic period</th><th>Dates</th><th>Status</th><th>Action</th></tr></thead><tbody>
              {activeViewAssignments.map((item) => <tr key={item.Assignment_ID}><td>{item.Staff_Name || item.Teacher_ID}</td><td>{item.Class_Name}</td><td>{item.Assignment_Type === 'CLASS_TEACHER' ? 'Class Teacher' : (item.Assignment_Type === 'ROTATIONAL_TEACHER' ? 'Rotational · ' : '') + (item.Subject_Name || 'Subject')}</td><td>{item.Academic_Year_Name}{item.Term_Name ? ' · ' + item.Term_Name : ' · All Terms'}</td><td>{item.Start_Date || '—'}{item.End_Date ? ' to ' + item.End_Date : ''}</td><td>{item.Assignment_Status}</td><td><button type="button" className="button button--outline button--small" disabled={saving} onClick={() => void endAssignment(item.Assignment_ID)}>End</button></td></tr>)}
              {!activeViewAssignments.length && <tr><td colSpan={7}>No active assignments exist for this academic period.</td></tr>}
            </tbody></table></div>
          </>
        )}
        {error && <p className="staff-action-feedback is-error" role="alert">{error}</p>}
        {notice && <p className="staff-action-feedback is-success" role="status">{notice}</p>}
      </section>
    </div>
  );
}

export default function SchoolModuleWorkspace({ moduleKey }: { moduleKey: string }) {
  const [administratorEmail, setAdministratorEmail] = useState('School Administrator');
  const [schoolName, setSchoolName] = useState('School Workspace');
  const [schoolCode, setSchoolCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    fetch('/api/school-admin/session', {
      credentials: 'same-origin',
      cache: 'no-store'
    })
      .then(async (response) => {
        const payload = await response.json();

        if (!response.ok || payload.ok !== true) {
          const cause = new Error(payload.message || 'Your school session could not be verified.');
          (cause as Error & { status?: number }).status = response.status;
          throw cause;
        }

        if (!active) return;

        setAdministratorEmail(payload.user.email || 'School Administrator');
        setSchoolName(payload.user.schoolName || 'School Workspace');
        setSchoolCode(payload.user.schoolCode || '');
      })
      .catch((cause: Error & { status?: number }) => {
        if (!active) return;

        if (cause.status === 401 || cause.status === 403) {
          window.location.assign('/login');
          return;
        }

        setError(cause.message || 'Your school session could not be verified.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const module = isModuleKey(moduleKey) ? MODULES[moduleKey] : null;

  if (!module) {
    return (
      <main className="school-module-error">
        <h1>Module not found</h1>
        <a className="button button--primary" href="/school">Return to dashboard</a>
      </main>
    );
  }

  return (
    <div className="school-shell">
      <SchoolWorkspaceNavigation activePath={"/school/" + moduleKey} administratorEmail={administratorEmail} />

      <main className="school-main">
        <header className="school-topbar">
          <div>
            <span className="school-topbar-label">SCHOOL WORKSPACE</span>
            <strong>{schoolCode || schoolName}</strong>
          </div>
          <span className="school-module-preview-label">{moduleKey === 'staff' ? 'STAFF MANAGEMENT' : 'MODULE SETUP / PREVIEW'}</span>
        </header>

        <div className="school-content">
          {loading ? (
            <div className="school-loading">
              <span className="school-loading-mark">NiW</span>
              <p>Verifying your school session…</p>
            </div>
          ) : error ? (
            <div className="school-error-panel">
              <strong>School workspace unavailable</strong>
              <p>{error}</p>
              <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
                Try again
              </button>
            </div>
          ) : (
            <>
              {moduleKey === 'learners' ? (
                <LearnerManagementPanel />
              ) : moduleKey === 'staff' ? (
                <StaffManagementPanel />
              ) : moduleKey === 'academics' ? (
                <>
                  <AcademicSetupPanel schoolCode={schoolCode} />
                  <AcademicTeachingAllocationPanel />
                </>
              ) : (
                <>
              <div className="school-module-breadcrumb">
                <a href="/school">Dashboard</a>
                <span>/</span>
                <span>{module.title}</span>
              </div>

              <section className="school-module-heading">
                <div>
                  <span className="school-eyebrow">{module.eyebrow}</span>
                  <h1>{module.title}</h1>
                  <p>{module.description}</p>
                </div>
                <button type="button" className="button button--primary" disabled title="This action will be enabled after the module data service is connected.">
                  {module.primaryAction}
                </button>
              </section>

              <div className="school-module-notice">
                <strong>Interface ready — data connection pending</strong>
                <span>
                  This module is open for layout and workflow review. No school records are being displayed or created yet.
                  Data entry and save actions will be enabled after the required backend and Apps Script services are connected.
                </span>
              </div>

              <section className="school-module-stat-grid" aria-label={module.title + ' summary'}>
                {module.stats.map((label, index) => (
                  <article className="school-module-stat" key={label}>
                    <small>{label}</small>
                    <strong>—</strong>
                    <span>{index === 0 ? 'Awaiting school data' : 'Not yet connected'}</span>
                  </article>
                ))}
              </section>

              <section className="school-panel school-module-records">
                <div className="school-panel-heading">
                  <div>
                    <h2>{module.title} records</h2>
                    <p>Records will appear here when this module is connected to the school workbook.</p>
                  </div>
                  <span className="school-module-count">0 records</span>
                </div>

                <div className="school-module-toolbar">
                  <input type="search" placeholder={'Search ' + module.singular + ' records'} disabled aria-label="Search records" />
                  <select disabled aria-label="Filter records">
                    <option>All statuses</option>
                  </select>
                  <button type="button" className="button button--outline button--small" disabled>Export</button>
                </div>

                <div className="school-module-table-wrap">
                  <table className="school-module-table">
                    <thead>
                      <tr>
                        {module.columns.map((column) => <th key={column}>{column}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td colSpan={module.columns.length}>
                          <div className="school-module-empty">
                            <span aria-hidden="true">▤</span>
                            <strong>No {module.title.toLowerCase()} records yet</strong>
                            <p>The table structure is prepared. Records will load after the module’s data service is implemented.</p>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="school-panel school-module-guidance">
                <div className="school-panel-heading">
                  <div>
                    <h2>What this module will cover</h2>
                    <p>Planned capabilities for {schoolName}.</p>
                  </div>
                </div>
                <div className="school-module-guidance-grid">
                  {module.guidance.map((item, index) => (
                    <div className="school-module-guidance-item" key={item}>
                      <span>{String(index + 1).padStart(2, '0')}</span>
                      <p>{item}</p>
                    </div>
                  ))}
                </div>
              </section>
                </>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
