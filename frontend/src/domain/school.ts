export const EDUCATION_LEVELS = [
  'CRECHE',
  'NURSERY',
  'KINDERGARTEN',
  'PRIMARY',
  'JUNIOR_HIGH',
] as const;

export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const OWNERSHIP_TYPES = [
  'PRIVATE',
  'PUBLIC_GOVERNMENT',
  'MISSION_FAITH_BASED',
  'COMMUNITY',
] as const;

export type OwnershipType = (typeof OWNERSHIP_TYPES)[number];
export type SchoolCategory = 'BASIC';
export type LocationCaptureMethod = 'GHANAPOSTGPS_RESOLVED' | 'MANUAL_MAP_PIN';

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
    ghanaPostGpsAddress: string;
    latitude: number;
    longitude: number;
    locationCaptureMethod: LocationCaptureMethod;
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
    relationshipToSchool:
      | 'PROPRIETOR_OWNER'
      | 'HEADTEACHER_HEAD_OF_SCHOOL'
      | 'SCHOOL_ADMINISTRATOR'
      | 'AUTHORIZED_REPRESENTATIVE';
    authorityDeclarationAccepted: true;
  };
  academicProfile?: {
    learnerPopulationEstimate?: number;
    teacherPopulationEstimate?: number;
    classLevels?: string[];
    academicCalendarNotes?: string;
  };
}

export function isSchoolCode(value: string): boolean {
  return /^NIW-\d{6}$/.test(value.trim());
}

export function isSchoolId(value: string): boolean {
  return /^SCH-\d{6}$/.test(value.trim());
}

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}