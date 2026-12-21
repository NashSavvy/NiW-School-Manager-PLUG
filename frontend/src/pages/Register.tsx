import { useMemo, useState } from 'react';
import Brand from '../components/Brand';
import '../styles/registration.css';
import SchoolLocationPicker, { type Coordinates } from '../components/location/SchoolLocationPicker';
import {
  APPLICANT_RELATIONSHIPS,
  EDUCATION_LEVELS,
  EDUCATION_LEVEL_LABELS,
  OWNERSHIP_LABELS,
  OWNERSHIP_TYPES,
  isValidLatitude,
  isValidLongitude,
  normalizeGhanaPostGpsAddress,
  type ApplicantRelationship,
  type EducationLevel,
  type OwnershipType,
  type SchoolApplicationDraft,
} from '../domain/school';
import { submitSchoolApplication, type SchoolApplicationSubmissionResult } from '../services/applicationService';
import { resolveGhanaPostGpsAddress, reverseResolveGhanaPostGps } from '../services/locationService';

const REGIONS = [
  'Ahafo', 'Ashanti', 'Bono', 'Bono East', 'Central', 'Eastern', 'Greater Accra', 'North East',
  'Northern', 'Oti', 'Savannah', 'Upper East', 'Upper West', 'Volta', 'Western', 'Western North',
];

interface RegistrationFormState {
  schoolFullName: string;
  schoolShortName: string;
  ownershipType: OwnershipType | '';
  educationLevels: EducationLevel[];
  yearEstablished: string;
  schoolEmail: string;
  schoolPhone: string;
  website: string;
  region: string;
  district: string;
  community: string;
  physicalAddress: string;
  ghanaPostGpsAddress: string;
  latitude: number | null;
  longitude: number | null;
  locationCaptureMethod: 'GHANAPOSTGPS_RESOLVED' | 'MANUAL_MAP_PIN' | '';
  locationResolutionStatus: 'RESOLVED' | 'MANUAL_CONFIRMED' | '';
  headOfSchoolFullName: string;
  headOfSchoolPosition: string;
  headOfSchoolPhone: string;
  applicantFullName: string;
  applicantPosition: string;
  applicantEmail: string;
  applicantPhone: string;
  relationshipToSchool: ApplicantRelationship | '';
  learnerPopulationEstimate: string;
  teacherPopulationEstimate: string;
  classLevels: string;
  academicCalendarNotes: string;
  authorityDeclarationAccepted: boolean;
  accuracyDeclarationAccepted: boolean;
  websiteUrl: string;
}

const INITIAL_FORM: RegistrationFormState = {
  schoolFullName: '', schoolShortName: '', ownershipType: '', educationLevels: [], yearEstablished: '',
  schoolEmail: '', schoolPhone: '', website: '', region: '', district: '', community: '',
  physicalAddress: '', ghanaPostGpsAddress: '', latitude: null, longitude: null,
  locationCaptureMethod: '', locationResolutionStatus: '', headOfSchoolFullName: '',
  headOfSchoolPosition: 'Headteacher / Head of School', headOfSchoolPhone: '',
  applicantFullName: '', applicantPosition: '', applicantEmail: '', applicantPhone: '',
  relationshipToSchool: '', learnerPopulationEstimate: '', teacherPopulationEstimate: '',
  classLevels: '', academicCalendarNotes: '', authorityDeclarationAccepted: false,
  accuracyDeclarationAccepted: false, websiteUrl: '',
};

const STEPS = [
  { title: 'School profile', subtitle: 'Tell us about the school.' },
  { title: 'School location', subtitle: 'Identify the actual school premises.' },
  { title: 'School contacts', subtitle: 'Provide the school’s official contacts and leadership details.' },
  { title: 'Applicant details', subtitle: 'Tell us who is submitting the application.' },
];

function emailLooksValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function phoneLooksValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 9 && digits.length <= 15;
}

export default function Register() {
  const [form, setForm] = useState<RegistrationFormState>(INITIAL_FORM);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const [locationBusy, setLocationBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submission, setSubmission] = useState<SchoolApplicationSubmissionResult | null>(null);
  const startedAt = useMemo(() => Date.now(), []);

  const update = <K extends keyof RegistrationFormState>(key: K, value: RegistrationFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: '' }));
    setNotice('');
  };

  const validateStep = (targetStep: number): boolean => {
    const nextErrors: Record<string, string> = {};
    if (targetStep === 0) {
      if (form.schoolFullName.trim().length < 3) nextErrors.schoolFullName = 'Enter the school’s full official name.';
      if (!form.ownershipType) nextErrors.ownershipType = 'Select the school ownership type.';
      if (!form.educationLevels.length) nextErrors.educationLevels = 'Select at least one education level.';
      if (form.yearEstablished && (!/^\d{4}$/.test(form.yearEstablished) || Number(form.yearEstablished) < 1800 || Number(form.yearEstablished) > new Date().getFullYear())) {
        nextErrors.yearEstablished = 'Enter a valid year.';
      }
    }
    if (targetStep === 1) {
      if (!form.region) nextErrors.region = 'Select the school’s region.';
      if (form.district.trim().length < 2) nextErrors.district = 'Enter the district or municipality.';
      if (form.community.trim().length < 2) nextErrors.community = 'Enter the town or community.';
      if (form.physicalAddress.trim().length < 4) nextErrors.physicalAddress = 'Enter the street address or a helpful landmark.';
      if (!normalizeGhanaPostGpsAddress(form.ghanaPostGpsAddress)) nextErrors.ghanaPostGpsAddress = 'Enter a valid GhanaPostGPS digital address, for example GA-123-4567.';
      if (form.latitude === null || !isValidLatitude(form.latitude)) nextErrors.latitude = 'Select the school premises on the map.';
      if (form.longitude === null || !isValidLongitude(form.longitude)) nextErrors.latitude = 'Select the school premises on the map.';
    }
    if (targetStep === 2) {
      if (!emailLooksValid(form.schoolEmail)) nextErrors.schoolEmail = 'Enter a valid school email address.';
      if (!phoneLooksValid(form.schoolPhone)) nextErrors.schoolPhone = 'Enter a valid school contact number.';
      if (form.website && !/^https?:\/\//i.test(form.website.trim())) nextErrors.website = 'Include https:// or http:// in the website address.';
      if (form.headOfSchoolFullName.trim().length < 3) nextErrors.headOfSchoolFullName = 'Enter the head of school’s full name.';
      if (form.headOfSchoolPosition.trim().length < 2) nextErrors.headOfSchoolPosition = 'Enter the head of school’s position.';
    }
    if (targetStep === 3) {
      if (form.applicantFullName.trim().length < 3) nextErrors.applicantFullName = 'Enter your full name.';
      if (form.applicantPosition.trim().length < 2) nextErrors.applicantPosition = 'Enter your position or designation.';
      if (!emailLooksValid(form.applicantEmail)) nextErrors.applicantEmail = 'Enter a valid email address.';
      if (!phoneLooksValid(form.applicantPhone)) nextErrors.applicantPhone = 'Enter a valid telephone number.';
      if (!form.relationshipToSchool) nextErrors.relationshipToSchool = 'Select your relationship to the school.';
      if (!form.authorityDeclarationAccepted) nextErrors.authorityDeclarationAccepted = 'Confirm that you are authorised to submit this application.';
      if (!form.accuracyDeclarationAccepted) nextErrors.accuracyDeclarationAccepted = 'Confirm that the information supplied is accurate.';
      if (form.learnerPopulationEstimate && (!/^\d+$/.test(form.learnerPopulationEstimate) || Number(form.learnerPopulationEstimate) < 0)) {
        nextErrors.learnerPopulationEstimate = 'Enter a valid learner estimate.';
      }
      if (form.teacherPopulationEstimate && (!/^\d+$/.test(form.teacherPopulationEstimate) || Number(form.teacherPopulationEstimate) < 0)) {
        nextErrors.teacherPopulationEstimate = 'Enter a valid teacher estimate.';
      }
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const goNext = () => {
    if (!validateStep(step)) return;
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResolveAddress = async () => {
    const address = normalizeGhanaPostGpsAddress(form.ghanaPostGpsAddress);
    if (!address) {
      setErrors((current) => ({ ...current, ghanaPostGpsAddress: 'Enter a valid GhanaPostGPS address first.' }));
      return;
    }
    setLocationBusy(true);
    setNotice('');
    try {
      const location = await resolveGhanaPostGpsAddress(address);
      setForm((current) => ({
        ...current,
        ghanaPostGpsAddress: location.ghanaPostGpsAddress,
        latitude: location.latitude,
        longitude: location.longitude,
        region: location.region || current.region,
        district: location.district || current.district,
        community: location.area || current.community,
        locationCaptureMethod: 'GHANAPOSTGPS_RESOLVED',
        locationResolutionStatus: 'RESOLVED',
      }));
      setErrors((current) => ({ ...current, ghanaPostGpsAddress: '', latitude: '' }));
      setNotice('GhanaPostGPS address resolved. Confirm that the pin identifies the school premises.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The GhanaPostGPS resolver is unavailable. You can still place the map pin and enter the digital address.');
    } finally {
      setLocationBusy(false);
    }
  };

  const handleManualCoordinateChange = (field: 'latitude' | 'longitude', rawValue: string) => {
    const parsed = rawValue.trim() === '' ? null : Number(rawValue);
    setForm((current) => {
      const next = { ...current, [field]: parsed };
      if (next.latitude !== null && next.longitude !== null &&
          isValidLatitude(next.latitude) && isValidLongitude(next.longitude)) {
        next.locationCaptureMethod = 'MANUAL_MAP_PIN';
        next.locationResolutionStatus = 'MANUAL_CONFIRMED';
        next.ghanaPostGpsAddress = '';
      }
      return next;
    });
  };

  const handleReverseCoordinates = async () => {
    if (form.latitude === null || form.longitude === null ||
        !isValidLatitude(form.latitude) || !isValidLongitude(form.longitude)) {
      setNotice('Enter valid coordinates within Ghana first.');
      return;
    }
    setLocationBusy(true);
    try {
      const location = await reverseResolveGhanaPostGps(form.latitude, form.longitude);
      setForm((current) => ({
        ...current,
        ghanaPostGpsAddress: location.ghanaPostGpsAddress,
        region: location.region || current.region,
        district: location.district || current.district,
        community: location.area || current.community,
        locationCaptureMethod: 'MANUAL_MAP_PIN',
        locationResolutionStatus: 'RESOLVED',
      }));
      setNotice('GhanaPostGPS address found for the selected coordinates.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'No GhanaPostGPS address could be found. Enter the digital address manually.');
    } finally {
      setLocationBusy(false);
    }
  };

  const handleMapPinChange = async (coordinates: Coordinates) => {
    setForm((current) => ({
      ...current,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      ghanaPostGpsAddress: '',
      locationCaptureMethod: 'MANUAL_MAP_PIN',
      locationResolutionStatus: 'MANUAL_CONFIRMED',
    }));
    setNotice('Map pin saved. Checking whether a GhanaPostGPS address can be found for this location…');
    try {
      const location = await reverseResolveGhanaPostGps(coordinates.latitude, coordinates.longitude);
      setForm((current) => ({
        ...current,
        ghanaPostGpsAddress: location.ghanaPostGpsAddress,
        region: location.region || current.region,
        district: location.district || current.district,
        community: location.area || current.community,
        locationCaptureMethod: 'MANUAL_MAP_PIN',
        locationResolutionStatus: 'RESOLVED',
      }));
      setNotice('Map pin saved and GhanaPostGPS address found for the selected location.');
    } catch {
      setNotice('Map pin saved. Enter the school’s GhanaPostGPS digital address in the field above if it was not filled automatically.');
    }
  };

  const buildPayload = (): SchoolApplicationDraft => ({
    school: {
      schoolFullName: form.schoolFullName.trim(),
      ...(form.schoolShortName.trim() ? { schoolShortName: form.schoolShortName.trim() } : {}),
      schoolCategory: 'BASIC',
      educationLevels: form.educationLevels,
      ownershipType: form.ownershipType as OwnershipType,
      ...(form.yearEstablished ? { yearEstablished: Number(form.yearEstablished) } : {}),
      schoolEmail: form.schoolEmail.trim().toLowerCase(),
      schoolPhone: form.schoolPhone.trim(),
      ...(form.website.trim() ? { website: form.website.trim() } : {}),
      region: form.region,
      district: form.district.trim(),
      community: form.community.trim(),
      physicalAddress: form.physicalAddress.trim(),
      location: {
        ghanaPostGpsAddress: normalizeGhanaPostGpsAddress(form.ghanaPostGpsAddress),
        latitude: form.latitude as number,
        longitude: form.longitude as number,
        locationCaptureMethod: form.locationCaptureMethod as 'GHANAPOSTGPS_RESOLVED' | 'MANUAL_MAP_PIN',
        locationResolutionStatus: form.locationResolutionStatus as 'RESOLVED' | 'MANUAL_CONFIRMED',
      },
    },
    schoolLeadership: {
      headOfSchoolFullName: form.headOfSchoolFullName.trim(),
      headOfSchoolPosition: form.headOfSchoolPosition.trim(),
      ...(form.headOfSchoolPhone.trim() ? { headOfSchoolPhone: form.headOfSchoolPhone.trim() } : {}),
    },
    applicant: {
      fullName: form.applicantFullName.trim(),
      position: form.applicantPosition.trim(),
      email: form.applicantEmail.trim().toLowerCase(),
      phone: form.applicantPhone.trim(),
      relationshipToSchool: form.relationshipToSchool as ApplicantRelationship,
      authorityDeclarationAccepted: true,
      accuracyDeclarationAccepted: true,
    },
    academicProfile: {
      ...(form.learnerPopulationEstimate ? { learnerPopulationEstimate: Number(form.learnerPopulationEstimate) } : {}),
      ...(form.teacherPopulationEstimate ? { teacherPopulationEstimate: Number(form.teacherPopulationEstimate) } : {}),
      ...(form.classLevels.trim() ? { classLevels: form.classLevels.split(',').map((item) => item.trim()).filter(Boolean) } : {}),
      ...(form.academicCalendarNotes.trim() ? { academicCalendarNotes: form.academicCalendarNotes.trim() } : {}),
    },
    formStartedAt: startedAt,
    websiteUrl: form.websiteUrl,
  });

  const handleSubmit = async () => {
    if (!validateStep(3)) return;
    setSubmitting(true);
    setNotice('');
    try {
      const result = await submitSchoolApplication(buildPayload());
      setSubmission(result);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The application could not be submitted.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyStatusCode = async () => {
    if (!submission) return;
    try {
      await navigator.clipboard.writeText(`${submission.applicationReference}\n${submission.statusAccessCode}`);
      setNotice('Application reference and status access code copied. Keep them private.');
    } catch {
      setNotice('Copy is unavailable in this browser. Please copy the details manually.');
    }
  };

  const selectedEducationLabels = useMemo(
    () => form.educationLevels.map((level) => EDUCATION_LEVEL_LABELS[level]).join(', '),
    [form.educationLevels],
  );

  if (submission) {
    return (
      <main className="entry-page">
        <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
        <section className="entry-card entry-card--success">
          <div className="success-mark">✓</div>
          <div className="entry-step-label">APPLICATION RECEIVED</div>
          <h1>Your school application has been submitted.</h1>
          <p className="entry-intro">NiW will review the information supplied. Approval is required before your school workspace is created.</p>
          <div className="application-reference-card">
            <span>APPLICATION REFERENCE</span>
            <strong>{submission.applicationReference}</strong>
            <span>PRIVATE STATUS ACCESS CODE</span>
            <strong className="status-secret">{submission.statusAccessCode}</strong>
            <p>Save these details securely. The status access code is shown only once and should not be shared.</p>
          </div>
          <button type="button" className="button button--primary button--full" onClick={copyStatusCode}>Copy application details</button>
          {notice && <div className="form-notice form-notice--success" role="status">{notice}</div>}
          <a className="entry-back-link" href="/">Return to NiW School Manager PLUG</a>
        </section>
        <footer className="entry-footer">NiW School Manager PLUG · Innovating Intelligence</footer>
      </main>
    );
  }

  const fieldError = (key: keyof RegistrationFormState) => errors[key] ? <small className="field-error">{errors[key]}</small> : null;

  return (
    <main className="entry-page registration-page">
      <header className="entry-header"><Brand /><a href="/">← Back to home</a></header>
      <section className="entry-card registration-card">
        <div className="entry-step-label">SCHOOL ONBOARDING · APPLICATION</div>
        <h1>Register your school</h1>
        <p className="entry-intro">Complete the school application below. NiW reviews each application privately before creating the school workspace.</p>
        <div className="honeypot-field" aria-hidden="true"><label htmlFor="websiteUrl">Leave this field empty</label><input id="websiteUrl" tabIndex={-1} autoComplete="off" value={form.websiteUrl} onChange={(event) => update('websiteUrl', event.target.value)} /></div>

        <div className="registration-progress" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          <div className="registration-progress-track"><span style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} /></div>
          <div className="registration-progress-meta"><span>Step {step + 1} of {STEPS.length}</span><strong>{STEPS[step].title}</strong></div>
          <div className="registration-step-labels">
            {STEPS.map((item, index) => (
              <button key={item.title} type="button" className={index === step ? 'step-label step-label--active' : index < step ? 'step-label step-label--complete' : 'step-label'} onClick={() => index < step && setStep(index)} disabled={index > step}>
                <span>{index < step ? '✓' : `0${index + 1}`}</span>{item.title}
              </button>
            ))}
          </div>
        </div>

        {step === 0 && (
          <div className="form-step">
            <div className="form-section-heading"><span>01</span><div><h2>School identity</h2><p>Enter the name and basic profile of the school.</p></div></div>
            <div className="form-grid">
              <div className="field-preview field-preview--wide"><label htmlFor="schoolFullName">Official school name <i>*</i></label><input id="schoolFullName" value={form.schoolFullName} onChange={(event) => update('schoolFullName', event.target.value)} placeholder="Enter the full registered or commonly used name" />{fieldError('schoolFullName')}</div>
              <div className="field-preview"><label htmlFor="schoolShortName">Short name <span>Optional</span></label><input id="schoolShortName" value={form.schoolShortName} onChange={(event) => update('schoolShortName', event.target.value)} placeholder="e.g. BFA" /></div>
              <div className="field-preview"><label htmlFor="yearEstablished">Year established <span>Optional</span></label><input id="yearEstablished" type="number" min="1800" max={new Date().getFullYear()} value={form.yearEstablished} onChange={(event) => update('yearEstablished', event.target.value)} placeholder="e.g. 2012" />{fieldError('yearEstablished')}</div>
            </div>
            <div className="field-preview field-preview--wide"><label>School category</label><div className="fixed-category"><strong>Basic School</strong><span>Initial release: Creche through Junior High School</span></div></div>
            <div className="field-preview field-preview--wide"><label>Ownership type <i>*</i></label><div className="choice-grid choice-grid--two">
              {OWNERSHIP_TYPES.map((ownership) => <label className={`choice-card ${form.ownershipType === ownership ? 'choice-card--selected' : ''}`} key={ownership}><input type="radio" name="ownershipType" checked={form.ownershipType === ownership} onChange={() => update('ownershipType', ownership)} /><span>{OWNERSHIP_LABELS[ownership]}</span></label>)}
            </div>{fieldError('ownershipType')}</div>
            <div className="field-preview field-preview--wide"><label>Education levels provided <i>*</i></label><p className="field-help">Select every level offered at this school.</p><div className="choice-grid choice-grid--two">
              {EDUCATION_LEVELS.map((level) => <label className={`choice-card ${form.educationLevels.includes(level) ? 'choice-card--selected' : ''}`} key={level}><input type="checkbox" checked={form.educationLevels.includes(level)} onChange={(event) => update('educationLevels', event.target.checked ? [...form.educationLevels, level] : form.educationLevels.filter((item) => item !== level))} /><span>{EDUCATION_LEVEL_LABELS[level]}</span></label>)}
            </div>{fieldError('educationLevels')}</div>
          </div>
        )}

        {step === 1 && (
          <div className="form-step">
            <div className="form-section-heading"><span>02</span><div><h2>School location</h2><p>Provide the school address and identify its premises on the map.</p></div></div>
            <div className="location-instruction"><strong>GhanaPostGPS address and map location</strong><p>Enter the school's digital address and resolve it automatically, or place a pin on the map. Both methods are supported. You can adjust the pin manually.</p></div>
            <div className="field-preview field-preview--wide"><label htmlFor="ghanaPostGpsAddress">GhanaPostGPS digital address <i>*</i></label><div className="gps-input-row"><input id="ghanaPostGpsAddress" value={form.ghanaPostGpsAddress} onChange={(event) => update('ghanaPostGpsAddress', event.target.value.toUpperCase())} placeholder="e.g. GA-123-4567" autoCapitalize="characters" /><button type="button" className="button button--outline" onClick={handleResolveAddress} disabled={locationBusy}>{locationBusy ? 'Resolving…' : 'Resolve address'}</button></div>{fieldError('ghanaPostGpsAddress')}</div>
            <SchoolLocationPicker value={form.latitude !== null && form.longitude !== null ? { latitude: form.latitude, longitude: form.longitude } : null} onChange={handleMapPinChange} />
            <div className="manual-coordinate-panel">
              <div className="manual-coordinate-heading"><strong>Manual coordinate entry</strong><span>Fallback if the map is unavailable</span></div>
              <div className="form-grid">
                <div className="field-preview"><label htmlFor="schoolLatitude">Latitude</label><input id="schoolLatitude" type="number" step="any" value={form.latitude ?? ''} onChange={(event) => handleManualCoordinateChange('latitude', event.target.value)} placeholder="e.g. 5.6037" /></div>
                <div className="field-preview"><label htmlFor="schoolLongitude">Longitude</label><input id="schoolLongitude" type="number" step="any" value={form.longitude ?? ''} onChange={(event) => handleManualCoordinateChange('longitude', event.target.value)} placeholder="e.g. -0.1870" /></div>
              </div>
              <button type="button" className="button button--outline button--small" onClick={handleReverseCoordinates} disabled={locationBusy}>Find GhanaPostGPS address from coordinates</button>
            </div>
            {fieldError('latitude')}
            <div className="form-grid form-grid--location-details">
              <div className="field-preview"><label htmlFor="region">Region <i>*</i></label><select id="region" value={form.region} onChange={(event) => update('region', event.target.value)}><option value="">Select region</option>{REGIONS.map((region) => <option key={region} value={region}>{region}</option>)}</select>{fieldError('region')}</div>
              <div className="field-preview"><label htmlFor="district">District / Municipality <i>*</i></label><input id="district" value={form.district} onChange={(event) => update('district', event.target.value)} placeholder="Enter district or municipality" />{fieldError('district')}</div>
              <div className="field-preview"><label htmlFor="community">Town / Community <i>*</i></label><input id="community" value={form.community} onChange={(event) => update('community', event.target.value)} placeholder="Enter town or community" />{fieldError('community')}</div>
              <div className="field-preview field-preview--wide"><label htmlFor="physicalAddress">Physical address or nearby landmark <i>*</i></label><textarea id="physicalAddress" rows={2} value={form.physicalAddress} onChange={(event) => update('physicalAddress', event.target.value)} placeholder="Street, area, nearby landmark or directions to the school" />{fieldError('physicalAddress')}</div>
            </div>
            {form.latitude !== null && form.longitude !== null && <div className="location-method-note">Location capture: <strong>{form.locationCaptureMethod === 'GHANAPOSTGPS_RESOLVED' ? 'GhanaPostGPS address resolution' : 'Manual map pin'}</strong></div>}
          </div>
        )}

        {step === 2 && (
          <div className="form-step">
            <div className="form-section-heading"><span>03</span><div><h2>School contacts and leadership</h2><p>How can NiW contact the school, and who leads it?</p></div></div>
            <div className="form-grid">
              <div className="field-preview"><label htmlFor="schoolEmail">Official school email <i>*</i></label><input id="schoolEmail" type="email" autoComplete="email" value={form.schoolEmail} onChange={(event) => update('schoolEmail', event.target.value)} placeholder="school@example.com" />{fieldError('schoolEmail')}</div>
              <div className="field-preview"><label htmlFor="schoolPhone">Official school telephone <i>*</i></label><input id="schoolPhone" type="tel" autoComplete="tel" value={form.schoolPhone} onChange={(event) => update('schoolPhone', event.target.value)} placeholder="e.g. 024 000 0000" />{fieldError('schoolPhone')}</div>
              <div className="field-preview field-preview--wide"><label htmlFor="website">School website <span>Optional</span></label><input id="website" type="url" value={form.website} onChange={(event) => update('website', event.target.value)} placeholder="https://www.example.com" />{fieldError('website')}</div>
            </div>
            <div className="form-subsection-heading">School leadership</div>
            <div className="form-grid">
              <div className="field-preview"><label htmlFor="headOfSchoolFullName">Headteacher / Head of School <i>*</i></label><input id="headOfSchoolFullName" value={form.headOfSchoolFullName} onChange={(event) => update('headOfSchoolFullName', event.target.value)} placeholder="Full name" />{fieldError('headOfSchoolFullName')}</div>
              <div className="field-preview"><label htmlFor="headOfSchoolPosition">Position / designation <i>*</i></label><input id="headOfSchoolPosition" value={form.headOfSchoolPosition} onChange={(event) => update('headOfSchoolPosition', event.target.value)} placeholder="e.g. Headteacher" />{fieldError('headOfSchoolPosition')}</div>
              <div className="field-preview field-preview--wide"><label htmlFor="headOfSchoolPhone">Head of school telephone <span>Optional</span></label><input id="headOfSchoolPhone" type="tel" value={form.headOfSchoolPhone} onChange={(event) => update('headOfSchoolPhone', event.target.value)} placeholder="Contact number" /></div

            </div>
          </div>
        )}

        {step === 3 && (
          <div className="form-step">
            <div className="form-section-heading"><span>04</span><div><h2>Applicant details</h2><p>Provide your details and confirm your authority to submit this application.</p></div></div>
            <div className="form-grid">
              <div className="field-preview"><label htmlFor="applicantFullName">Your full name <i>*</i></label><input id="applicantFullName" autoComplete="name" value={form.applicantFullName} onChange={(event) => update('applicantFullName', event.target.value)} placeholder="Full name" />{fieldError('applicantFullName')}</div>
              <div className="field-preview"><label htmlFor="applicantPosition">Your position <i>*</i></label><input id="applicantPosition" value={form.applicantPosition} onChange={(event) => update('applicantPosition', event.target.value)} placeholder="e.g. Proprietor" />{fieldError('applicantPosition')}</div>
              <div className="field-preview"><label htmlFor="applicantEmail">Your email <i>*</i></label><input id="applicantEmail" type="email" autoComplete="email" value={form.applicantEmail} onChange={(event) => update('applicantEmail', event.target.value)} placeholder="you@example.com" />{fieldError('applicantEmail')}</div>
              <div className="field-preview"><label htmlFor="applicantPhone">Your telephone <i>*</i></label><input id="applicantPhone" type="tel" autoComplete="tel" value={form.applicantPhone} onChange={(event) => update('applicantPhone', event.target.value)} placeholder="Your contact number" />{fieldError('applicantPhone')}</div>
              <div className="field-preview field-preview--wide"><label htmlFor="relationshipToSchool">Relationship to the school <i>*</i></label><select id="relationshipToSchool" value={form.relationshipToSchool} onChange={(event) => update('relationshipToSchool', event.target.value as ApplicantRelationship | '')}><option value="">Select your relationship</option>{Object.entries(APPLICANT_RELATIONSHIPS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>{fieldError('relationshipToSchool')}</div>
            </div>
            <div className="form-subsection-heading">School capacity <span>Optional, but helpful</span></div>
            <div className="form-grid">
              <div className="field-preview"><label htmlFor="learnerPopulationEstimate">Estimated learner population</label><input id="learnerPopulationEstimate" type="number" min="0" value={form.learnerPopulationEstimate} onChange={(event) => update('learnerPopulationEstimate', event.target.value)} placeholder="e.g. 250" />{fieldError('learnerPopulationEstimate')}</div>
              <div className="field-preview"><label htmlFor="teacherPopulationEstimate">Estimated teacher population</label><input id="teacherPopulationEstimate" type="number" min="0" value={form.teacherPopulationEstimate} onChange={(event) => update('teacherPopulationEstimate', event.target.value)} placeholder="e.g. 18" />{fieldError('teacherPopulationEstimate')}</div>
              <div className="field-preview field-preview--wide"><label htmlFor="classLevels">Classes currently offered <span>Optional</span></label><input id="classLevels" value={form.classLevels} onChange={(event) => update('classLevels', event.target.value)} placeholder="e.g. Nursery 1, KG 1, Basic 1, Basic 2" /><small className="field-help">Separate class names with commas.</small></div>
              <div className="field-preview field-preview--wide"><label htmlFor="academicCalendarNotes">Academic calendar notes <span>Optional</span></label><textarea id="academicCalendarNotes" rows={2} value={form.academicCalendarNotes} onChange={(event) => update('academicCalendarNotes', event.target.value)} placeholder="Any relevant information about the school's academic calendar" /></div>
            </div>
            <div className="declaration-box">
              <label className="declaration-check"><input type="checkbox" checked={form.authorityDeclarationAccepted} onChange={(event) => update('authorityDeclarationAccepted', event.target.checked)} /><span>I confirm that I am authorised to submit this application on behalf of the school. <i>*</i></span></label>
              {fieldError('authorityDeclarationAccepted')}
              <label className="declaration-check"><input type="checkbox" checked={form.accuracyDeclarationAccepted} onChange={(event) => update('accuracyDeclarationAccepted', event.target.checked)} /><span>I confirm that the information supplied in this application is accurate to the best of my knowledge. <i>*</i></span></label>
              {fieldError('accuracyDeclarationAccepted')}
            </div>
            <div className="review-summary">
              <strong>Application summary</strong>
              <p><span>School</span>{form.schoolFullName || 'Not entered'}</p>
              <p><span>Ownership</span>{form.ownershipType ? OWNERSHIP_LABELS[form.ownershipType] : 'Not selected'}</p>
              <p><span>Education levels</span>{selectedEducationLabels || 'Not selected'}</p>
              <p><span>Location</span>{form.ghanaPostGpsAddress || 'Not entered'}</p>
              <p><span>Applicant</span>{form.applicantFullName || 'Not entered'}</p>
            </div>
            <div className="form-notice form-notice--neutral">No school identity documents are required or uploaded. NiW reviews the information provided and may ask for clarification about the application; the normal review process does not request documents.</div>
          </div>
        )}

        {notice && <div className="form-notice" role="status">{notice}</div>}
        <div className="registration-actions">
          <button type="button" className="button button--outline" onClick={() => step === 0 ? window.location.assign('/') : setStep((current) => current - 1)} disabled={submitting}>{step === 0 ? 'Cancel' : 'Previous'}</button>
          {step < STEPS.length - 1 ? (
            <button type="button" className="button button--primary" onClick={goNext}>Continue <span aria-hidden="true">→</span></button>
          ) : (
            <button type="button" className="button button--primary" onClick={handleSubmit} disabled={submitting}>{submitting ? 'Submitting application…' : 'Submit school application'}</button>
          )}
        </div>
      </section>
      <footer className="entry-footer">NiW School Manager PLUG · Innovating Intelligence</footer>
    </main>
  );
}
