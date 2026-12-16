export type UserRole = 'ADMIN' | 'FACULTY' | 'TRAINEE_PART_1' | 'TRAINEE_PART_2';

export type AssignmentStatus =
  | 'Not Submitted'
  | 'Submitted'
  | 'Verified'
  | 'Needs Revision';

export type AttendanceStatus =
  | 'Present'
  | 'Late'
  | 'Incomplete / Half-Day'
  | 'Leave (L)'
  | 'Half-Day (HD)'
  | 'Absent'
  | 'Holiday';

export type LeaveCategory = 'Full-Day' | 'Half-Day';
export type LeaveType = 'Casual Leave' | 'Medical Leave' | 'Duty Leave';
export type HalfDaySession =
  | 'First Half (10:00 AM – 01:00 PM)'
  | 'Second Half (01:00 PM – 04:00 PM)';

export type HolidayCategory =
  | 'GAZETTED'
  | 'FEMALE_GAZETTED'
  | 'RESTRICTED'
  | 'LOCAL_KULLU';

export interface GeofenceLocation {
  id: string;
  name: string;
  code: string;
  type: 'CAMPUS' | 'PRACTICING_SCHOOL';
  block: string;
  lat: number;
  lng: number;
  radiusMeters: number;
}

export interface Trainee {
  id: string;
  rollNo: string;
  name: string;
  year: 1 | 2;
  batch: string;
  gender: 'Female' | 'Male';
  mobile: string;
  email: string;
  assignedSchoolId: string;
  assignedSchoolName: string;
  schoolLat: number;
  schoolLng: number;
}

export interface ScertCourse {
  code: string;
  year: 1 | 2;
  title: string;
  extMax: number;
  intMax: number;
  note?: string;
}

export interface AssignmentRecord {
  id: string;
  traineeId: string;
  courseCode: string;
  status: AssignmentStatus;
  internalMarks: number | null;
  remarks: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AttendanceRecord {
  id: string;
  traineeId: string;
  date: string;
  mode: 'CAMPUS' | 'INTERNSHIP';
  locationId: string;
  locationName: string;
  checkInTime: string | null;
  checkInLat: number | null;
  checkInLng: number | null;
  checkInDistanceM: number | null;
  checkOutTime: string | null;
  checkOutLat: number | null;
  checkOutLng: number | null;
  checkOutDistanceM: number | null;
  status: AttendanceStatus;
  remarks?: string;
}

export interface GeofenceBreachLog {
  id: string;
  traineeId: string;
  traineeName: string;
  rollNo: string;
  year: 1 | 2;
  date: string;
  time: string;
  attemptType: 'CHECK_IN' | 'CHECK_OUT';
  reason:
    | 'OUTSIDE_RADIUS'
    | 'MOCK_GPS_DETECTED'
    | 'WINDOW_LOCKED'
    | 'HOLIDAY_LOCKED';
  lat: number;
  lng: number;
  targetLocationName: string;
  distanceMeters: number;
  allowedRadiusMeters: number;
}

export interface LeaveRequest {
  id: string;
  traineeId: string;
  traineeName: string;
  rollNo: string;
  year: 1 | 2;
  leaveCategory: LeaveCategory;
  leaveType: LeaveType;
  halfDaySession?: HalfDaySession;
  startDate: string;
  endDate: string;
  reason: string;
  attachmentName?: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  appliedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface HolidayItem {
  id: string;
  date: string;
  name: string;
  category: HolidayCategory;
  note?: string;
  enabled: boolean;
}

export interface InternshipWindow {
  year: 1 | 2;
  active: boolean;
  startDate: string;
  endDate: string;
  targetDays: number;
  courseCode: string;
  title: string;
}

export type Part1Component =
  | 'Student Profiles'
  | 'Textbook Critical Analysis'
  | 'Support Material'
  | 'Action Research'
  | 'CCE Appraisal'
  | 'Simulated Teaching';

export interface InternshipLog {
  id: string;
  traineeId: string;
  date: string;
  year: 1 | 2;
  schoolName: string;
  notes: string;
  lessonPlansCount: number;
  componentsCompleted: Part1Component[];
  verifiedByFaculty: boolean;
}

export interface SmsGatewayConfig {
  provider: 'FREE_WHATSAPP_PORTAL' | 'NIC_HP_SMS' | 'MSG91' | 'TWILIO';
  senderId: string;
  apiEndpoint: string;
  enabled: boolean;
  autoCheckIn: boolean;
  autoCheckOut: boolean;
  autoAbsentee1015: boolean;
  autoLeaveUpdates: boolean;
}

export interface SmsLog {
  id: string;
  timestamp: string;
  recipientName: string;
  mobile: string;
  trigger: 'CHECK_IN' | 'CHECK_OUT' | 'ABSENTEE_1015' | 'LEAVE_UPDATE' | 'MANUAL_TEST';
  message: string;
  provider: string;
  deliveryStatus: 'Delivered' | 'Queued' | 'Failed';
}

export interface FacultyMember {
  id: string;
  loginId: string;
  name: string;
  designation: string;
  subject?: string;
  mobile: string;
  active: boolean;
  createdAt: string;
}

export interface FacultySession {
  id: string;
  loginId: string;
  name: string;
  designation: string;
}

export interface TraineeSession {
  id: string;
  rollNo: string;
  name: string;
  year: 1 | 2;
}

export interface AuthStatus {
  adminConfigured: boolean;
  adminEnvLocked: boolean;
  traineeTabConfigured: boolean;
  traineeTabEnvLocked: boolean;
  facultyCount: number;
}

export interface PortalState {
  geofences: GeofenceLocation[];
  trainees: Trainee[];
  faculty: FacultyMember[];
  courses: ScertCourse[];
  assignments: AssignmentRecord[];
  attendance: AttendanceRecord[];
  breachLogs: GeofenceBreachLog[];
  leaves: LeaveRequest[];
  holidays: HolidayItem[];
  internshipWindows: InternshipWindow[];
  internshipLogs: InternshipLog[];
  smsConfig: SmsGatewayConfig;
  smsLogs: SmsLog[];
}
