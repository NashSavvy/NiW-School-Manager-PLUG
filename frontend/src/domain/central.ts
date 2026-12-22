export type CentralRole = 'NIW_SUPER_ADMIN' | 'NIW_OPERATIONS_ADMIN';

export interface CentralUser {
  uid: string;
  email: string;
  displayName: string;
  role: CentralRole;
}

export type ApplicationStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'CLARIFICATION_REQUESTED'
  | 'APPROVED'
  | 'REJECTED';

export interface ApplicationStats {
  total: number;
  SUBMITTED: number;
  UNDER_REVIEW: number;
  CLARIFICATION_REQUESTED: number;
  APPROVED: number;
  REJECTED: number;
}

export interface SchoolApplicationSummary {
  applicationId: string;
  applicationReference: string;
  status: ApplicationStatus;
  submittedAt: string;
  updatedAt: string;
  reviewedAt?: string;
  school: {
    schoolFullName: string;
    schoolShortName?: string;
    schoolCategory: string;
    ownershipType: string;
    educationLevels: string[];
    region: string;
    district: string;
    community: string;
    ghanaPostGpsAddress: string;
    latitude: number;
    longitude: number;
    locationCaptureMethod: string;
    headOfSchoolFullName?: string;
  };
}

export interface ClarificationRecord {
  type: string;
  message: string;
  actorId?: string;
  actorEmail?: string;
  actorRole?: string;
  createdAt: string;
}

export interface SchoolApplicationDetail extends SchoolApplicationSummary {
  decisionReason?: string;
  reviewedBy?: string;
  provisioningStatus?: string;
  school: SchoolApplicationSummary['school'] & {
    yearEstablished?: number | null;
    schoolEmail: string;
    schoolPhone: string;
    website?: string;
    physicalAddress: string;
    location: {
      ghanaPostGpsAddress: string;
      latitude: number;
      longitude: number;
      locationCaptureMethod: string;
      locationResolutionStatus: string;
    };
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
    relationshipToSchool: string;
  };
  academicProfile: {
    learnerPopulationEstimate?: number;
    teacherPopulationEstimate?: number;
    classLevels?: string[];
    academicCalendarNotes?: string;
  };
  clarificationHistory: ClarificationRecord[];
}

export interface WorkspaceProvisioningJobStatus {
  applicationId: string;
  jobId: string;
  schoolId?: string;
  jobStatus: 'NOT_STARTED' | 'QUEUED' | 'IN_PROGRESS' | 'RETRY_PENDING' | 'FAILED' | 'SUCCEEDED' | string;
  currentStage?: string;
  completedStages: string[];
  attemptCount?: number;
  lastErrorCode?: string;
  nextAttemptAt?: string;
  createdAt?: string;
  updatedAt?: string;
  completedAt?: string;
}

export interface ApplicationListResponse {
  items: SchoolApplicationSummary[];
  total: number;
  page: number;
  pageSize: number;
  stats: ApplicationStats;
}
