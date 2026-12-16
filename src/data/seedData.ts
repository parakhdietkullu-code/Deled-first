import type {
  AssignmentRecord,
  AttendanceRecord,
  GeofenceBreachLog,
  GeofenceLocation,
  HolidayItem,
  InternshipLog,
  InternshipWindow,
  LeaveRequest,
  PortalState,
  ScertCourse,
  SmsLog,
  Trainee,
} from '../types.ts';

export const GEOFENCES_SEED: GeofenceLocation[] = [
  {
    id: 'diet-kullu-jarad',
    name: 'DIET Kullu (Jarad, Tehsil Bhunter)',
    code: 'DIET-KULLU',
    type: 'CAMPUS',
    block: 'Bhunter',
    lat: 31.8842,
    lng: 77.1453,
    radiusMeters: 150,
  },
  {
    id: 'sch-gsss-bhunter',
    name: 'GSSS Bhunter (Govt. Sr. Sec. School)',
    code: 'KLU-BHN-01',
    type: 'PRACTICING_SCHOOL',
    block: 'Bhunter',
    lat: 31.8819,
    lng: 77.1496,
    radiusMeters: 150,
  },
  {
    id: 'sch-gps-jarad',
    name: 'GPS Jarad (Govt. Primary School)',
    code: 'KLU-JRD-02',
    type: 'PRACTICING_SCHOOL',
    block: 'Bhunter',
    lat: 31.8861,
    lng: 77.1438,
    radiusMeters: 120,
  },
  {
    id: 'sch-gsss-bajaura',
    name: 'GSSS Bajaura (Govt. Sr. Sec. School)',
    code: 'KLU-BAJ-03',
    type: 'PRACTICING_SCHOOL',
    block: 'Kullu-I',
    lat: 31.8447,
    lng: 77.1636,
    radiusMeters: 150,
  },
  {
    id: 'sch-gsss-sultanpur',
    name: 'GSSS Sultanpur, Kullu',
    code: 'KLU-SLT-04',
    type: 'PRACTICING_SCHOOL',
    block: 'Kullu-I',
    lat: 31.9593,
    lng: 77.1095,
    radiusMeters: 150,
  },
  {
    id: 'sch-gsss-dhalpur',
    name: 'GSSS Dhalpur, Kullu',
    code: 'KLU-DHL-05',
    type: 'PRACTICING_SCHOOL',
    block: 'Kullu-I',
    lat: 31.9557,
    lng: 77.1086,
    radiusMeters: 150,
  },
  {
    id: 'sch-gps-shamshi',
    name: 'GPS Shamshi (Govt. Primary School)',
    code: 'KLU-SHM-06',
    type: 'PRACTICING_SCHOOL',
    block: 'Bhunter',
    lat: 31.8944,
    lng: 77.1489,
    radiusMeters: 150,
  },
];

export const SCERT_COURSES_SEED: ScertCourse[] = [
  // D.El.Ed. Part One (1st Year)
  { code: '101', year: 1, title: 'Understanding the Psychology of Children', extMax: 70, intMax: 30 },
  { code: '102', year: 1, title: 'Education in Contemporary Indian Society', extMax: 70, intMax: 30 },
  { code: '103', year: 1, title: 'Education, Society and Curriculum', extMax: 70, intMax: 30 },
  { code: '104', year: 1, title: 'Pedagogy Across the Curriculum', extMax: 70, intMax: 30 },
  { code: '105', year: 1, title: 'Teaching of English Language', extMax: 70, intMax: 30 },
  { code: '106', year: 1, title: 'Hindi Bhasha Shikshan', extMax: 70, intMax: 30 },
  { code: '107', year: 1, title: 'Teaching of Mathematics', extMax: 70, intMax: 30 },
  { code: '108', year: 1, title: 'Teaching of Environmental Studies', extMax: 70, intMax: 30 },
  { code: '109', year: 1, title: "Children's Physical and Emotional Health, School Health and Education-I", extMax: 50, intMax: 50 },
  { code: '110', year: 1, title: 'Creative Drama, Fine Arts and Education-I', extMax: 50, intMax: 50 },
  { code: '111', year: 1, title: 'Work Education', extMax: 50, intMax: 50 },
  { code: '112', year: 1, title: 'School Internship-I / 24-Day School Observation', extMax: 0, intMax: 100 },

  // D.El.Ed. Part Two (2nd Year)
  { code: '201', year: 2, title: 'Understanding the Learning and Cognition of Children', extMax: 70, intMax: 30 },
  { code: '202', year: 2, title: 'Teacher Identity, School Culture and Leadership', extMax: 70, intMax: 30 },
  { code: '203', year: 2, title: 'Diversity, Gender and Inclusive Education', extMax: 70, intMax: 30 },
  { code: '204', year: 2, title: 'English Education', extMax: 70, intMax: 30, note: 'Pedagogical Courses – Any Three, One Language Compulsory' },
  { code: '205', year: 2, title: 'Hindi Shiksha', extMax: 70, intMax: 30, note: 'Pedagogical Course' },
  { code: '206', year: 2, title: 'Mathematics Education', extMax: 70, intMax: 30, note: 'Pedagogical Course' },
  { code: '207', year: 2, title: 'Science Education', extMax: 70, intMax: 30, note: 'Pedagogical Course' },
  { code: '208', year: 2, title: 'Social Science Education', extMax: 70, intMax: 30, note: 'Pedagogical Course' },
  { code: '209', year: 2, title: "Children's Physical and Emotional Health, School Health and Education-II", extMax: 50, intMax: 50 },
  { code: '210', year: 2, title: 'Creative Drama, Fine Arts and Education-II', extMax: 50, intMax: 50 },
  { code: '211', year: 2, title: 'School Internship-II / 84-Day Internship', extMax: 0, intMax: 200 },
];

export const HP_HOLIDAYS_2026_SEED: HolidayItem[] = [
  // Gazetted Holidays (2026) - Govt. of H.P. Notification No. GAD-A(F)10-8/2025
  { id: 'hol-g-01', date: '2026-01-25', name: 'Statehood Day', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-02', date: '2026-01-26', name: 'Republic Day', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-03', date: '2026-02-01', name: "Guru Ravidas's Birthday", category: 'GAZETTED', enabled: true },
  { id: 'hol-g-04', date: '2026-02-15', name: 'Maha Shivratri', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-05', date: '2026-03-04', name: 'Holi', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-06', date: '2026-03-21', name: 'Id-ul-Fitr', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-07', date: '2026-03-26', name: 'Ram Navmi', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-08', date: '2026-04-03', name: 'Good Friday', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-09', date: '2026-04-14', name: "Dr. B.R. Ambedkar's Birthday", category: 'GAZETTED', enabled: true },
  { id: 'hol-g-10', date: '2026-04-15', name: 'Himachal Day', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-11', date: '2026-04-19', name: 'Bhagvan Shree Parshuram Jayanti', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-12', date: '2026-05-01', name: 'Budha Purnima', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-13', date: '2026-05-27', name: 'Id-ul-Zuha (Bakrid)', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-14', date: '2026-06-17', name: 'Maharana Pratap Jayanti', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-15', date: '2026-06-26', name: 'Muharram', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-16', date: '2026-06-29', name: 'Sant Guru Kabir Jayanti (Prakat Diwas)', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-17', date: '2026-08-15', name: 'Independence Day', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-18', date: '2026-09-04', name: 'Janmashtami', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-19', date: '2026-10-02', name: "Mahatma Gandhi's Birthday", category: 'GAZETTED', enabled: true },
  { id: 'hol-g-20', date: '2026-10-20', name: 'Dussehra', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-21', date: '2026-10-26', name: "Maharishi Valmiki's Birthday", category: 'GAZETTED', enabled: true },
  { id: 'hol-g-22', date: '2026-11-08', name: 'Diwali (Deepavali)', category: 'GAZETTED', enabled: true },
  { id: 'hol-g-23', date: '2026-11-24', name: "Guru Nanak's Birthday", category: 'GAZETTED', enabled: true },
  { id: 'hol-g-24', date: '2026-12-25', name: 'Christmas Day', category: 'GAZETTED', enabled: true },

  // Additional Gazetted Holidays (Female Trainees / Staff – Annexure-II)
  { id: 'hol-f-01', date: '2026-08-28', name: 'Raksha Bandhan', category: 'FEMALE_GAZETTED', note: 'Applicable to Female Trainees / Staff (Annexure-II)', enabled: true },
  { id: 'hol-f-02', date: '2026-10-29', name: 'Karwa Chouth', category: 'FEMALE_GAZETTED', note: 'Applicable to Female Trainees / Staff (Annexure-II)', enabled: true },
  { id: 'hol-f-03', date: '2026-11-11', name: 'Bhai Duj', category: 'FEMALE_GAZETTED', note: 'Applicable to Female Trainees / Staff (Annexure-II)', enabled: true },

  // Restricted Holidays (Optional – Max 2 per year – Annexure-III)
  { id: 'hol-r-01', date: '2026-01-01', name: "New Year's Day", category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-02', date: '2026-01-14', name: 'Makar Sankranti', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-03', date: '2026-01-23', name: 'Sri Panchami / Basant Panchami', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-04', date: '2026-02-12', name: 'Birthday of Swami Dayanand Saraswati', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-05', date: '2026-03-31', name: 'Mahavir Jayanti', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-06', date: '2026-04-05', name: 'Easter Sunday', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-07', date: '2026-05-09', name: 'Birthday of Guru Rabindranath Tagore', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-08', date: '2026-09-14', name: 'Ganesh Chaturthi / Vinayaka Chaturthi', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-09', date: '2026-10-19', name: 'Dussehra (Mahashtami)', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-10', date: '2026-11-09', name: 'Govardhan Puja', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-11', date: '2026-11-24', name: "Guru Teg Bahadur's Martyrdom Day", category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },
  { id: 'hol-r-12', date: '2026-12-24', name: 'Christmas Eve', category: 'RESTRICTED', note: 'Annexure-III (Optional, max 2/yr)', enabled: true },

  // District Kullu Local Holiday (1 of 2 allowed)
  { id: 'hol-l-01', date: '2026-10-21', name: 'Kullu Dussehra Local Holiday (Rath Yatra)', category: 'LOCAL_KULLU', note: 'District Kullu Local Holiday (1/2)', enabled: true },
];

export const TRAINEES_SEED: Trainee[] = [];

export const INTERNSHIP_WINDOWS_SEED: InternshipWindow[] = [
  {
    year: 1,
    active: false, // Part I regular campus session active by default; Admin can activate 24-day observation window
    startDate: '2026-11-02',
    endDate: '2026-11-28',
    targetDays: 24,
    courseCode: '112',
    title: 'Course 112 – 24-Day School Observation',
  },
  {
    year: 2,
    active: true, // Part II intensive 84-day school internship active on practicing schools
    startDate: '2026-09-01',
    endDate: '2026-12-23',
    targetDays: 84,
    courseCode: '211',
    title: 'Course 211 – 84-Day Intensive School Internship',
  },
];

function buildInitialAssignments(): AssignmentRecord[] {
  return [];
}

function buildInitialAttendance(): AttendanceRecord[] {
  return [];
}

export const BREACH_LOGS_SEED: GeofenceBreachLog[] = [];

export const LEAVES_SEED: LeaveRequest[] = [];

export const INTERNSHIP_LOGS_SEED: InternshipLog[] = [];

export const SMS_LOGS_SEED: SmsLog[] = [];

export function createInitialPortalState(): PortalState {
  return {
    geofences: GEOFENCES_SEED,
    trainees: TRAINEES_SEED,
    courses: SCERT_COURSES_SEED,
    assignments: buildInitialAssignments(),
    attendance: buildInitialAttendance(),
    breachLogs: BREACH_LOGS_SEED,
    leaves: LEAVES_SEED,
    holidays: HP_HOLIDAYS_2026_SEED,
    internshipWindows: INTERNSHIP_WINDOWS_SEED,
    internshipLogs: INTERNSHIP_LOGS_SEED,
    smsConfig: {
      provider: 'FREE_WHATSAPP_PORTAL',
      senderId: 'DIETKL',
      apiEndpoint: 'Built-in Portal Outbox + Free WhatsApp Direct Dispatch',
      enabled: true,
      autoCheckIn: true,
      autoCheckOut: true,
      autoAbsentee1015: true,
      autoLeaveUpdates: true,
    },
    smsLogs: SMS_LOGS_SEED,
  };
}
