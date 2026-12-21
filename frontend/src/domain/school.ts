export const EDUCATION_LEVELS = [
  'CRECHE', 'NURSERY', 'KINDERGARTEN', 'PRIMARY', 'JUNIOR_HIGH',
] as const;

export const EDUCATION_LEVEL_LABELS: Record<EducationLevel, string> = {
  CRECHE: 'Creche',
  NURSERY: 'Nursery',
  KINDERGARTEN: 'Kindergarten',
  PRIMARY: 'Primary',
  JUNIOR_HIGH: 'Junior High School',
};

export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const OWNERSHIP_TYPES = [
  'PRIVATE', 'PUBLIC_GOVERNMENT', 'MISSION_FAITH_BASED', 'COMMUNITY',
] as const;

export const OWNERSHIP_LABELS: Record<OwnershipType, string> = {
  PRIVATE: 'Private',
  PUBLIC_GOVERNMENT: 'Public / Government',
  MISSION_FAITH_BASED: 'Mission / Faith-based',
  COMMUNITY: 'Community',
};

export type OwnershipType = (typeof OWNERSHIP_TYPES)[number];
export type SchoolCategory = 'BASIC';
export type LocationCaptureMethod = 'GHANAPOSTGPS_RESOLVED' | 'MANUAL_MAP_PIN';

export type ApplicantRelationship =
  | 'PROPRIETOR_OWNER'
  | 'HEADTEACHER_HEAD_OF_SCHOOL'
  | 'SCHOOL_ADMINISTRATOR'
  | 'AUTHORIZED_REPRESENTATIVE';

export const APPLICANT_RELATIONSHIPS: Record<ApplicantRelationship, string> = {
  PROPRIETOR_OWNER: 'Proprietor / Owner',
  HEADTEACHER_HEAD_OF_SCHOOL: 'Headteacher / Head of School',
  SCHOOL_ADMINISTRATOR: 'School Administrator',
  AUTHORIZED_REPRESENTATIVE: 'Authorised Representative',
};

export type ApplicationStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CLARIFICATION_REQUESTED'
  | 'APPROVED'
  | 'REJECTED';

export type SchoolAccountStatus =
  | 'PROVISIONING'
  | 'AWAITING_ADMIN_ACTIVATION'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'DEACTIVATED'
  | 'PROVISIONING_FAILED';

export interface SchoolLocation {
  ghanaPostGpsAddress: string;
  latitude: number;
  longitude: number;
  locationCaptureMethod: LocationCaptureMethod;
  locationResolutionStatus: 'RESOLVED' | 'MANUAL_CONFIRMED';
}

export interface SchoolApplicationDraft {
  school: {
    schoolFullName: string;
    schoolShortName?: string;
    schoolCategory: SchoolCategory;
    educationLevels: EducationLevel[];
    ownershipType: OwnershipType;
    yearEstablished?: number;
    schoolEmail: string;
    schoolPhone: string;
    website?: string;
    region: string;
    district: string;
    community: string;
    physicalAddress: string;
    location: SchoolLocation;
  };
  schoolLeadership: {
    headOfSchoolFullName: string;
    headOfSchoolPosition: string;
    headOfSchoolPhone?: string;
  };
  applicant: {
    fullName: string;
    position: string;
    email: string;
    phone: string;
    relationshipToSchool: ApplicantRelationship;
    authorityDeclarationAccepted: true;
    accuracyDeclarationAccepted: true;
  };
  academicProfile: {
    learnerPopulationEstimate?: number;
    teacherPopulationEstimate?: number;
    classLevels?: string[];
    academicCalendarNotes?: string;
  };
  formStartedAt: number;
  websiteUrl: string;
}

export interface ResolvedSchoolLocation {
  found: true;
  ghanaPostGpsAddress: string;
  latitude: number;
  longitude: number;
  region?: string;
  district?: string;
  area?: string;
  street?: string;
  provider?: string;
}

export function isSchoolCode(value: string): boolean {
  return /^NIW-\d{6}$/.test(value.trim());
}

export function isSchoolId(value: string): boolean {
  return /^SCH-\d{6}$/.test(value.trim());
}

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= 4.0 && value <= 12.5;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -4.0 && value <= 2.5;
}

export function normalizeGhanaPostGpsAddress(value: string): string {
  const compact = value.toUpperCase().replace(/\s+/g, '').replace(/-/g, '');
  if (!/^[A-Z]{2}\d{7}$/.test(compact)) return '';
  return `${compact.slice(0, 2)}-${compact.slice(2, 5)}-${compact.slice(5)}`;
}
