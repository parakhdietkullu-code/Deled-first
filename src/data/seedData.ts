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

export const TRAINEES_SEED: Trainee[] = [
  // D.El.Ed. Part One (1st Year – Batch 2025–27)
  {
    id: 'tr-101',
    rollNo: 'DE25-101',
    name: 'Ananya Thakur',
    year: 1,
    batch: '2025-27',
    gender: 'Female',
    mobile: '9816411001',
    email: 'ananya.thakur@dietkullu.edu.in',
    assignedSchoolId: 'sch-gps-jarad',
    assignedSchoolName: 'GPS Jarad (Govt. Primary School)',
    schoolLat: 31.8861,
    schoolLng: 77.1438,
  },
  {
    id: 'tr-102',
    rollNo: 'DE25-102',
    name: 'Rohit Sharma',
    year: 1,
    batch: '2025-27',
    gender: 'Male',
    mobile: '9816411002',
    email: 'rohit.sharma@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-bhunter',
    assignedSchoolName: 'GSSS Bhunter (Govt. Sr. Sec. School)',
    schoolLat: 31.8819,
    schoolLng: 77.1496,
  },
  {
    id: 'tr-103',
    rollNo: 'DE25-103',
    name: 'Kritika Bodh',
    year: 1,
    batch: '2025-27',
    gender: 'Female',
    mobile: '9816411003',
    email: 'kritika.bodh@dietkullu.edu.in',
    assignedSchoolId: 'sch-gps-shamshi',
    assignedSchoolName: 'GPS Shamshi (Govt. Primary School)',
    schoolLat: 31.8944,
    schoolLng: 77.1489,
  },
  {
    id: 'tr-104',
    rollNo: 'DE25-104',
    name: 'Vikram Negi',
    year: 1,
    batch: '2025-27',
    gender: 'Male',
    mobile: '9816411004',
    email: 'vikram.negi@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-bajaura',
    assignedSchoolName: 'GSSS Bajaura (Govt. Sr. Sec. School)',
    schoolLat: 31.8447,
    schoolLng: 77.1636,
  },
  {
    id: 'tr-105',
    rollNo: 'DE25-105',
    name: 'Meenakshi Chauhan',
    year: 1,
    batch: '2025-27',
    gender: 'Female',
    mobile: '9816411005',
    email: 'meenakshi.chauhan@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-sultanpur',
    assignedSchoolName: 'GSSS Sultanpur, Kullu',
    schoolLat: 31.9593,
    schoolLng: 77.1095,
  },
  {
    id: 'tr-106',
    rollNo: 'DE25-106',
    name: 'Sahil Jamwal',
    year: 1,
    batch: '2025-27',
    gender: 'Male',
    mobile: '9816411006',
    email: 'sahil.jamwal@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-dhalpur',
    assignedSchoolName: 'GSSS Dhalpur, Kullu',
    schoolLat: 31.9557,
    schoolLng: 77.1086,
  },
  {
    id: 'tr-107',
    rollNo: 'DE25-107',
    name: 'Priyanka Kashyap',
    year: 1,
    batch: '2025-27',
    gender: 'Female',
    mobile: '9816411007',
    email: 'priyanka.kashyap@dietkullu.edu.in',
    assignedSchoolId: 'sch-gps-jarad',
    assignedSchoolName: 'GPS Jarad (Govt. Primary School)',
    schoolLat: 31.8861,
    schoolLng: 77.1438,
  },
  {
    id: 'tr-108',
    rollNo: 'DE25-108',
    name: 'Deepak Rana',
    year: 1,
    batch: '2025-27',
    gender: 'Male',
    mobile: '9816411008',
    email: 'deepak.rana@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-bhunter',
    assignedSchoolName: 'GSSS Bhunter (Govt. Sr. Sec. School)',
    schoolLat: 31.8819,
    schoolLng: 77.1496,
  },

  // D.El.Ed. Part Two (2nd Year – Batch 2024–26)
  {
    id: 'tr-201',
    rollNo: 'DE24-201',
    name: 'Diksha Verma',
    year: 2,
    batch: '2024-26',
    gender: 'Female',
    mobile: '9816522001',
    email: 'diksha.verma@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-bhunter',
    assignedSchoolName: 'GSSS Bhunter (Govt. Sr. Sec. School)',
    schoolLat: 31.8819,
    schoolLng: 77.1496,
  },
  {
    id: 'tr-202',
    rollNo: 'DE24-202',
    name: 'Abhishek Mahant',
    year: 2,
    batch: '2024-26',
    gender: 'Male',
    mobile: '9816522002',
    email: 'abhishek.mahant@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-bajaura',
    assignedSchoolName: 'GSSS Bajaura (Govt. Sr. Sec. School)',
    schoolLat: 31.8447,
    schoolLng: 77.1636,
  },
  {
    id: 'tr-203',
    rollNo: 'DE24-203',
    name: 'Shivali Thakur',
    year: 2,
    batch: '2024-26',
    gender: 'Female',
    mobile: '9816522003',
    email: 'shivali.thakur@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-sultanpur',
    assignedSchoolName: 'GSSS Sultanpur, Kullu',
    schoolLat: 31.9593,
    schoolLng: 77.1095,
  },
  {
    id: 'tr-204',
    rollNo: 'DE24-204',
    name: 'Nikhil Katoch',
    year: 2,
    batch: '2024-26',
    gender: 'Male',
    mobile: '9816522004',
    email: 'nikhil.katoch@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-dhalpur',
    assignedSchoolName: 'GSSS Dhalpur, Kullu',
    schoolLat: 31.9557,
    schoolLng: 77.1086,
  },
  {
    id: 'tr-205',
    rollNo: 'DE24-205',
    name: 'Pooja Sood',
    year: 2,
    batch: '2024-26',
    gender: 'Female',
    mobile: '9816522005',
    email: 'pooja.sood@dietkullu.edu.in',
    assignedSchoolId: 'sch-gps-shamshi',
    assignedSchoolName: 'GPS Shamshi (Govt. Primary School)',
    schoolLat: 31.8944,
    schoolLng: 77.1489,
  },
  {
    id: 'tr-206',
    rollNo: 'DE24-206',
    name: 'Gaurav Patial',
    year: 2,
    batch: '2024-26',
    gender: 'Male',
    mobile: '9816522006',
    email: 'gaurav.patial@dietkullu.edu.in',
    assignedSchoolId: 'sch-gps-jarad',
    assignedSchoolName: 'GPS Jarad (Govt. Primary School)',
    schoolLat: 31.8861,
    schoolLng: 77.1438,
  },
  {
    id: 'tr-207',
    rollNo: 'DE24-207',
    name: 'Ritu Chaudhary',
    year: 2,
    batch: '2024-26',
    gender: 'Female',
    mobile: '9816522007',
    email: 'ritu.chaudhary@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-bhunter',
    assignedSchoolName: 'GSSS Bhunter (Govt. Sr. Sec. School)',
    schoolLat: 31.8819,
    schoolLng: 77.1496,
  },
  {
    id: 'tr-208',
    rollNo: 'DE24-208',
    name: 'Harish Sen',
    year: 2,
    batch: '2024-26',
    gender: 'Male',
    mobile: '9816522008',
    email: 'harish.sen@dietkullu.edu.in',
    assignedSchoolId: 'sch-gsss-bajaura',
    assignedSchoolName: 'GSSS Bajaura (Govt. Sr. Sec. School)',
    schoolLat: 31.8447,
    schoolLng: 77.1636,
  },
];

export const INTERNSHIP_WINDOWS_SEED: InternshipWindow[] = [
  {
    year: 1,
    active: false, // Part I regular campus session active by default; Admin/Simulator can activate 24-day observation window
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
  const records: AssignmentRecord[] = [];
  const statuses: Array<AssignmentRecord['status']> = [
    'Verified',
    'Verified',
    'Submitted',
    'Needs Revision',
    'Not Submitted',
  ];

  TRAINEES_SEED.forEach((tr, tIdx) => {
    const yearCourses = SCERT_COURSES_SEED.filter((c) => c.year === tr.year);
    yearCourses.forEach((c, cIdx) => {
      const st = statuses[(tIdx * 3 + cIdx) % statuses.length];
      const marks =
        st === 'Verified'
          ? Math.round(c.intMax * (0.76 + ((tIdx + cIdx) % 4) * 0.05))
          : st === 'Submitted'
          ? Math.round(c.intMax * 0.7)
          : null;
      records.push({
        id: `asg-${tr.id}-${c.code}`,
        traineeId: tr.id,
        courseCode: c.code,
        status: st,
        internalMarks: marks,
        remarks:
          st === 'Verified'
            ? 'Evaluated as per SCERT Solan rubric'
            : st === 'Needs Revision'
            ? 'Include classroom observation reflection'
            : st === 'Submitted'
            ? 'Awaiting faculty verification'
            : '',
        updatedAt: '2026-12-14T11:20:00Z',
        updatedBy: 'Sh. Ajeet Bodh',
      });
    });
  });

  return records;
}

const WORKING_DATES_DEC_2026 = [
  '2026-12-01',
  '2026-12-02',
  '2026-12-03',
  '2026-12-04',
  '2026-12-05',
  '2026-12-07',
  '2026-12-08',
  '2026-12-09',
  '2026-12-10',
  '2026-12-11',
  '2026-12-12',
  '2026-12-14',
  '2026-12-15',
];

function buildInitialAttendance(): AttendanceRecord[] {
  const list: AttendanceRecord[] = [];
  WORKING_DATES_DEC_2026.forEach((date, dIdx) => {
    TRAINEES_SEED.forEach((tr, tIdx) => {
      // Leave Dec 15 incomplete/open for the primary demo trainees so live check-in/out can be tested immediately
      if (date === '2026-12-15' && (tr.id === 'tr-101' || tr.id === 'tr-201')) {
        return;
      }

      const mode = tr.year === 2 ? 'INTERNSHIP' : 'CAMPUS';
      const locId = tr.year === 2 ? tr.assignedSchoolId : 'diet-kullu-jarad';
      const locName =
        tr.year === 2 ? tr.assignedSchoolName : 'DIET Kullu (Jarad, Tehsil Bhunter)';
      const baseLat = tr.year === 2 ? tr.schoolLat : 31.8842;
      const baseLng = tr.year === 2 ? tr.schoolLng : 77.1453;

      const rollPattern = (dIdx + tIdx) % 14;
      let status: AttendanceRecord['status'] = 'Present';
      let checkInTime: string | null = '09:57';
      let checkOutTime: string | null = '16:02';

      if (rollPattern === 4) {
        status = 'Late';
        checkInTime = '10:18';
      } else if (rollPattern === 9) {
        status = 'Incomplete / Half-Day';
        checkInTime = '10:03';
        checkOutTime = null;
      } else if (rollPattern === 11) {
        status = 'Leave (L)';
        checkInTime = null;
        checkOutTime = null;
      } else if (rollPattern === 13) {
        status = 'Absent';
        checkInTime = null;
        checkOutTime = null;
      }

      if (date === '2026-12-15' && checkOutTime) {
        // Keep Dec 15 check-out open for active day feel, or marked Present for earlier staff
        if (tIdx % 3 === 0) {
          checkOutTime = null;
          status = status === 'Late' ? 'Late' : 'Incomplete / Half-Day';
        }
      }

      list.push({
        id: `att-${tr.id}-${date}`,
        traineeId: tr.id,
        date,
        mode,
        locationId: locId,
        locationName: locName,
        checkInTime,
        checkInLat: checkInTime ? +(baseLat + 0.0002).toFixed(5) : null,
        checkInLng: checkInTime ? +(baseLng - 0.0001).toFixed(5) : null,
        checkInDistanceM: checkInTime ? 24 + ((tIdx * 7) % 65) : null,
        checkOutTime,
        checkOutLat: checkOutTime ? +(baseLat + 0.0001).toFixed(5) : null,
        checkOutLng: checkOutTime ? +(baseLng + 0.0002).toFixed(5) : null,
        checkOutDistanceM: checkOutTime ? 18 + ((tIdx * 5) % 52) : null,
        status,
      });
    });
  });
  return list;
}

export const BREACH_LOGS_SEED: GeofenceBreachLog[] = [
  {
    id: 'br-01',
    traineeId: 'tr-104',
    traineeName: 'Vikram Negi',
    rollNo: 'DE25-104',
    year: 1,
    date: '2026-12-15',
    time: '10:04',
    attemptType: 'CHECK_IN',
    reason: 'OUTSIDE_RADIUS',
    lat: 31.8891,
    lng: 77.1479,
    targetLocationName: 'DIET Kullu (Jarad, Tehsil Bhunter)',
    distanceMeters: 598,
    allowedRadiusMeters: 150,
  },
  {
    id: 'br-02',
    traineeId: 'tr-204',
    traineeName: 'Nikhil Katoch',
    rollNo: 'DE24-204',
    year: 2,
    date: '2026-12-14',
    time: '09:58',
    attemptType: 'CHECK_IN',
    reason: 'OUTSIDE_RADIUS',
    lat: 31.9519,
    lng: 77.1052,
    targetLocationName: 'GSSS Dhalpur, Kullu',
    distanceMeters: 530,
    allowedRadiusMeters: 150,
  },
  {
    id: 'br-03',
    traineeId: 'tr-106',
    traineeName: 'Sahil Jamwal',
    rollNo: 'DE25-106',
    year: 1,
    date: '2026-12-12',
    time: '10:09',
    attemptType: 'CHECK_IN',
    reason: 'MOCK_GPS_DETECTED',
    lat: 31.8842,
    lng: 77.1453,
    targetLocationName: 'DIET Kullu (Jarad, Tehsil Bhunter)',
    distanceMeters: 0,
    allowedRadiusMeters: 150,
  },
  {
    id: 'br-04',
    traineeId: 'tr-206',
    traineeName: 'Gaurav Patial',
    rollNo: 'DE24-206',
    year: 2,
    date: '2026-12-11',
    time: '15:54',
    attemptType: 'CHECK_OUT',
    reason: 'OUTSIDE_RADIUS',
    lat: 31.8832,
    lng: 77.1411,
    targetLocationName: 'GPS Jarad (Govt. Primary School)',
    distanceMeters: 412,
    allowedRadiusMeters: 120,
  },
];

export const LEAVES_SEED: LeaveRequest[] = [
  {
    id: 'lv-01',
    traineeId: 'tr-103',
    traineeName: 'Kritika Bodh',
    rollNo: 'DE25-103',
    year: 1,
    leaveCategory: 'Half-Day',
    leaveType: 'Medical Leave',
    halfDaySession: 'First Half (10:00 AM – 01:00 PM)',
    startDate: '2026-12-15',
    endDate: '2026-12-15',
    reason: 'Morning OPD consultation at Regional Hospital Kullu; will attend afternoon pedagogy lab.',
    attachmentName: 'opd_slip_kullu.pdf',
    status: 'Pending',
    appliedAt: '2026-12-15T08:15:00Z',
  },
  {
    id: 'lv-02',
    traineeId: 'tr-203',
    traineeName: 'Shivali Thakur',
    rollNo: 'DE24-203',
    year: 2,
    leaveCategory: 'Full-Day',
    leaveType: 'Casual Leave',
    startDate: '2026-12-16',
    endDate: '2026-12-16',
    reason: 'Urgent family function at Banjar block.',
    status: 'Pending',
    appliedAt: '2026-12-14T17:40:00Z',
  },
  {
    id: 'lv-03',
    traineeId: 'tr-201',
    traineeName: 'Diksha Verma',
    rollNo: 'DE24-201',
    year: 2,
    leaveCategory: 'Full-Day',
    leaveType: 'Duty Leave',
    startDate: '2026-12-10',
    endDate: '2026-12-10',
    reason: 'Represented GSSS Bhunter in District Kullu Science & TLM Exhibition.',
    attachmentName: 'tlm_deputation_order.pdf',
    status: 'Approved',
    appliedAt: '2026-12-08T10:15:00Z',
    reviewedBy: 'Sh. Ajeet Bodh',
    reviewedAt: '2026-12-09T09:30:00Z',
  },
];

export const INTERNSHIP_LOGS_SEED: InternshipLog[] = [
  {
    id: 'il-01',
    traineeId: 'tr-101',
    date: '2026-11-18',
    year: 1,
    schoolName: 'GPS Jarad (Govt. Primary School)',
    notes: 'Completed baseline profiles for 5 Class-III learners and observed multilingual EVS transaction.',
    lessonPlansCount: 0,
    componentsCompleted: ['Student Profiles', 'Textbook Critical Analysis'],
    verifiedByFaculty: true,
  },
  {
    id: 'il-02',
    traineeId: 'tr-101',
    date: '2026-11-24',
    year: 1,
    schoolName: 'GPS Jarad (Govt. Primary School)',
    notes: 'Designed low-cost TLM flashcards for foundational numeracy & recorded CCE formative rubric.',
    lessonPlansCount: 0,
    componentsCompleted: ['Support Material', 'CCE Appraisal'],
    verifiedByFaculty: true,
  },
  {
    id: 'il-03',
    traineeId: 'tr-201',
    date: '2026-12-14',
    year: 2,
    schoolName: 'GSSS Bhunter (Govt. Sr. Sec. School)',
    notes: 'Delivered 3 lesson plans in Class VI English & Mathematics; conducted remedial reading check.',
    lessonPlansCount: 3,
    componentsCompleted: [],
    verifiedByFaculty: true,
  },
  {
    id: 'il-04',
    traineeId: 'tr-201',
    date: '2026-12-12',
    year: 2,
    schoolName: 'GSSS Bhunter (Govt. Sr. Sec. School)',
    notes: 'Delivered 2 science inquiry lessons on Water Conservation & peer-evaluated morning assembly.',
    lessonPlansCount: 2,
    componentsCompleted: [],
    verifiedByFaculty: true,
  },
];

export const SMS_LOGS_SEED: SmsLog[] = [
  {
    id: 'sms-01',
    timestamp: '2026-12-15 10:02:14',
    recipientName: 'Rohit Sharma (DE25-102)',
    mobile: '9816411002',
    trigger: 'CHECK_IN',
    message: 'DIET Kullu: Morning Check-In recorded at 10:02 AM (DIET Kullu, Jarad | Dist: 31m). Status: Present.',
    provider: 'NIC_HP_SMS',
    deliveryStatus: 'Delivered',
  },
  {
    id: 'sms-02',
    timestamp: '2026-12-15 10:15:00',
    recipientName: 'Deepak Rana (DE25-108)',
    mobile: '9816411008',
    trigger: 'ABSENTEE_1015',
    message: 'DIET Kullu Alert: Morning Check-In missed by 10:15 AM on 15-12-2026. Contact Faculty/Nodal Officer if on leave.',
    provider: 'NIC_HP_SMS',
    deliveryStatus: 'Delivered',
  },
  {
    id: 'sms-03',
    timestamp: '2026-12-14 16:04:11',
    recipientName: 'Abhishek Mahant (DE24-202)',
    mobile: '9816522002',
    trigger: 'CHECK_OUT',
    message: 'DIET Kullu: Evening Check-Out recorded at 04:04 PM (GSSS Bajaura). Full-Day Attendance Marked: Present.',
    provider: 'NIC_HP_SMS',
    deliveryStatus: 'Delivered',
  },
  {
    id: 'sms-04',
    timestamp: '2026-12-09 09:30:02',
    recipientName: 'Diksha Verma (DE24-201)',
    mobile: '9816522001',
    trigger: 'LEAVE_UPDATE',
    message: 'DIET Kullu: Your Duty Leave for 10-12-2026 has been APPROVED by Sh. Ajeet Bodh.',
    provider: 'NIC_HP_SMS',
    deliveryStatus: 'Delivered',
  },
];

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
