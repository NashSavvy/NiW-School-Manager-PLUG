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
