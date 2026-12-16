import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createInitialPortalState } from './src/data/seedData.ts';
import type {
  AssignmentRecord,
  AssignmentStatus,
  AttendanceRecord,
  GeofenceLocation,
  HolidayItem,
  InternshipLog,
  LeaveRequest,
  PortalState,
  SmsLog,
  Trainee,
} from './src/types.ts';
import {
  evaluateTimeWindow,
  formatMinutesTo12h,
  getActiveTargetForTrainee,
  getHolidayForDate,
  haversineDistanceMeters,
} from './src/utils/attendanceUtils.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'diet_kullu_db.json');

function loadState(): PortalState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PortalState;
      if (parsed && Array.isArray(parsed.trainees) && Array.isArray(parsed.courses)) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to read persisted portal state, initializing defaults:', err);
  }
  const initial = createInitialPortalState();
  saveState(initial);
  return initial;
}

function saveState(state: PortalState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(state, null, 2), 'utf-8');
}

function nowStamp(): string {
  const d = new Date();
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

function appendSms(
  state: PortalState,
  entry: Omit<SmsLog, 'id' | 'timestamp' | 'provider' | 'deliveryStatus'>
): SmsLog | null {
  if (!state.smsConfig.enabled) return null;
  const sms: SmsLog = {
    id: `sms-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowStamp(),
    provider: state.smsConfig.provider,
    deliveryStatus: 'Delivered',
    ...entry,
  };
  state.smsLogs.unshift(sms);
  if (state.smsLogs.length > 200) {
    state.smsLogs = state.smsLogs.slice(0, 200);
  }
  return sms;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  let state = loadState();

  app.get('/api/state', (_req, res) => {
    res.json(state);
  });

  app.post('/api/reset', (_req, res) => {
    state = createInitialPortalState();
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/restore', (req, res) => {
    const incoming = req.body?.state as PortalState | undefined;
    if (
      !incoming ||
      !Array.isArray(incoming.trainees) ||
      !Array.isArray(incoming.courses) ||
      !Array.isArray(incoming.geofences)
    ) {
      res.status(400).json({ ok: false, error: 'Invalid DIET Kullu portal backup format.' });
      return;
    }
    state = incoming;
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/attendance/mark', (req, res) => {
    const {
      traineeId,
      date,
      time,
      attemptType,
      lat,
      lng,
      mockGpsDetected,
    } = req.body as {
      traineeId?: string;
      date?: string;
      time?: string;
      attemptType?: 'CHECK_IN' | 'CHECK_OUT';
      lat?: number;
      lng?: number;
      mockGpsDetected?: boolean;
    };

    if (
      !traineeId ||
      !date ||
      !time ||
      (attemptType !== 'CHECK_IN' && attemptType !== 'CHECK_OUT') ||
      typeof lat !== 'number' ||
      typeof lng !== 'number'
    ) {
      res.status(400).json({ ok: false, error: 'Missing or invalid attendance payload.' });
      return;
    }

    const trainee = state.trainees.find((t) => t.id === traineeId);
    if (!trainee) {
      res.status(404).json({ ok: false, error: 'Trainee record not found.' });
      return;
    }

    const { mode, target } = getActiveTargetForTrainee(
      trainee,
      date,
      state.geofences,
      state.internshipWindows
    );
    const distanceMeters = haversineDistanceMeters(lat, lng, target.lat, target.lng);

    const holidayCheck = getHolidayForDate(date, state.holidays, trainee.gender);
    if (holidayCheck.locked) {
      state.breachLogs.unshift({
        id: `br-${Date.now()}`,
        traineeId: trainee.id,
        traineeName: trainee.name,
        rollNo: trainee.rollNo,
        year: trainee.year,
        date,
        time,
        attemptType,
        reason: 'HOLIDAY_LOCKED',
        lat,
        lng,
        targetLocationName: target.name,
        distanceMeters,
        allowedRadiusMeters: target.radiusMeters,
      });
      saveState(state);
      res.status(400).json({
        ok: false,
        error: `Attendance locked: ${holidayCheck.reason}.`,
        distanceMeters,
        state,
      });
      return;
    }

    if (mockGpsDetected) {
      state.breachLogs.unshift({
        id: `br-${Date.now()}`,
        traineeId: trainee.id,
        traineeName: trainee.name,
        rollNo: trainee.rollNo,
        year: trainee.year,
        date,
        time,
        attemptType,
        reason: 'MOCK_GPS_DETECTED',
        lat,
        lng,
        targetLocationName: target.name,
        distanceMeters,
        allowedRadiusMeters: target.radiusMeters,
      });
      saveState(state);
      res.status(400).json({
        ok: false,
        error: 'Mock GPS / Location spoofing detected. Attendance submission blocked and logged.',
        distanceMeters,
        state,
      });
      return;
    }

    if (distanceMeters > target.radiusMeters) {
      state.breachLogs.unshift({
        id: `br-${Date.now()}`,
        traineeId: trainee.id,
        traineeName: trainee.name,
        rollNo: trainee.rollNo,
        year: trainee.year,
        date,
        time,
        attemptType,
        reason: 'OUTSIDE_RADIUS',
        lat,
        lng,
        targetLocationName: target.name,
        distanceMeters,
        allowedRadiusMeters: target.radiusMeters,
      });
      saveState(state);
      res.status(400).json({
        ok: false,
        error: `Outside geofence (${distanceMeters}m from ${target.name}; allowed radius ${target.radiusMeters}m). Attempt logged.`,
        distanceMeters,
        state,
      });
      return;
    }

    const approvedLeave = state.leaves.find(
      (l) =>
        l.traineeId === trainee.id &&
        l.status === 'Approved' &&
        date >= l.startDate &&
        date <= l.endDate
    );

    const timeCheck = evaluateTimeWindow(attemptType, time, approvedLeave);
    if (!timeCheck.allowed) {
      state.breachLogs.unshift({
        id: `br-${Date.now()}`,
        traineeId: trainee.id,
        traineeName: trainee.name,
        rollNo: trainee.rollNo,
        year: trainee.year,
        date,
        time,
        attemptType,
        reason: 'WINDOW_LOCKED',
        lat,
        lng,
        targetLocationName: target.name,
        distanceMeters,
        allowedRadiusMeters: target.radiusMeters,
      });
      saveState(state);
      res.status(400).json({
        ok: false,
        error: timeCheck.message,
        distanceMeters,
        state,
      });
      return;
    }

    let record = state.attendance.find(
      (r) => r.traineeId === trainee.id && r.date === date
    );

    if (!record) {
      record = {
        id: `att-${trainee.id}-${date}`,
        traineeId: trainee.id,
        date,
        mode,
        locationId: target.id,
        locationName: target.name,
        checkInTime: null,
        checkInLat: null,
        checkInLng: null,
        checkInDistanceM: null,
        checkOutTime: null,
        checkOutLat: null,
        checkOutLng: null,
        checkOutDistanceM: null,
        status: 'Incomplete / Half-Day',
      };
      state.attendance.unshift(record);
    }

    record.mode = mode;
    record.locationId = target.id;
    record.locationName = target.name;

    if (attemptType === 'CHECK_IN') {
      record.checkInTime = time;
      record.checkInLat = +lat.toFixed(6);
      record.checkInLng = +lng.toFixed(6);
      record.checkInDistanceM = distanceMeters;

      if (approvedLeave?.leaveCategory === 'Half-Day') {
        record.status = 'Half-Day (HD)';
      } else if (timeCheck.classification === 'LATE') {
        record.status = 'Late';
      } else if (record.checkOutTime) {
        record.status = 'Present';
      } else {
        record.status = 'Incomplete / Half-Day';
      }

      if (state.smsConfig.autoCheckIn) {
        appendSms(state, {
          recipientName: `${trainee.name} (${trainee.rollNo})`,
          mobile: trainee.mobile,
          trigger: 'CHECK_IN',
          message: `DIET Kullu: Check-In recorded at ${formatMinutesTo12h(time)} (${target.name} | Dist: ${distanceMeters}m). ${
            timeCheck.classification === 'LATE' ? 'Flagged: Late.' : 'On-time.'
          }`,
        });
      }
    } else {
      if (!record.checkInTime) {
        res.status(400).json({
          ok: false,
          error: 'Morning Check-In is required before Evening Check-Out. Missing Check-In marks record Incomplete / Half-Day.',
          distanceMeters,
          state,
        });
        return;
      }

      record.checkOutTime = time;
      record.checkOutLat = +lat.toFixed(6);
      record.checkOutLng = +lng.toFixed(6);
      record.checkOutDistanceM = distanceMeters;

      if (approvedLeave?.leaveCategory === 'Half-Day') {
        record.status = 'Half-Day (HD)';
      } else if (record.status === 'Late') {
        record.status = 'Late';
      } else {
        record.status = 'Present';
      }

      if (state.smsConfig.autoCheckOut) {
        appendSms(state, {
          recipientName: `${trainee.name} (${trainee.rollNo})`,
          mobile: trainee.mobile,
          trigger: 'CHECK_OUT',
          message: `DIET Kullu: Check-Out recorded at ${formatMinutesTo12h(time)} (${target.name} | Dist: ${distanceMeters}m). Final Status: ${record.status}.`,
        });
      }
    }

    saveState(state);
    res.json({
      ok: true,
      message: timeCheck.message,
      classification: timeCheck.classification,
      distanceMeters,
      record,
      state,
    });
  });

  app.post('/api/attendance/absentee-sweep', (req, res) => {
    const { date } = req.body as { date?: string };
    if (!date) {
      res.status(400).json({ ok: false, error: 'Date is required for absentee sweep.' });
      return;
    }

    let triggeredCount = 0;
    state.trainees.forEach((tr) => {
      const holiday = getHolidayForDate(date, state.holidays, tr.gender);
      if (holiday.locked) return;

      const approvedLeave = state.leaves.find(
        (l) =>
          l.traineeId === tr.id &&
          l.status === 'Approved' &&
          date >= l.startDate &&
          date <= l.endDate
      );
      if (approvedLeave) return;

      const existing = state.attendance.find(
        (a) => a.traineeId === tr.id && a.date === date
      );
      if (existing && existing.checkInTime) return;

      const { mode, target } = getActiveTargetForTrainee(
        tr,
        date,
        state.geofences,
        state.internshipWindows
      );

      if (!existing) {
        const absentRec: AttendanceRecord = {
          id: `att-${tr.id}-${date}`,
          traineeId: tr.id,
          date,
          mode,
          locationId: target.id,
          locationName: target.name,
          checkInTime: null,
          checkInLat: null,
          checkInLng: null,
          checkInDistanceM: null,
          checkOutTime: null,
          checkOutLat: null,
          checkOutLng: null,
          checkOutDistanceM: null,
          status: 'Absent',
          remarks: '10:15 AM Automated Absentee Sweep',
        };
        state.attendance.unshift(absentRec);
      } else {
        existing.status = 'Absent';
      }

      if (state.smsConfig.autoAbsentee1015) {
        appendSms(state, {
          recipientName: `${tr.name} (${tr.rollNo})`,
          mobile: tr.mobile,
          trigger: 'ABSENTEE_1015',
          message: `DIET Kullu Alert: Morning Check-In missed by 10:15 AM on ${date} (${target.name}). Submit Leave or contact Nodal Officer.`,
        });
      }
      triggeredCount += 1;
    });

    saveState(state);
    res.json({ ok: true, triggeredCount, state });
  });

  app.post('/api/trainees/bulk', (req, res) => {
    const { trainees } = req.body as { trainees?: Array<Partial<Trainee>> };
    if (!Array.isArray(trainees) || trainees.length === 0) {
      res.status(400).json({ ok: false, error: 'Provide at least one trainee record.' });
      return;
    }

    let added = 0;
    let updated = 0;

    trainees.forEach((raw) => {
      if (!raw.rollNo || !raw.name) return;
      const rollNo = String(raw.rollNo).trim();
      const year: 1 | 2 = Number(raw.year) === 2 ? 2 : 1;
      const rawSchoolName = String(raw.assignedSchoolName || '').trim();
      const hasExplicitSchool =
        Boolean(raw.assignedSchoolId) ||
        (rawSchoolName.length > 0 && rawSchoolName.toLowerCase() !== 'not allocated');

      const schoolMatch = hasExplicitSchool
        ? state.geofences.find(
            (g) =>
              g.type === 'PRACTICING_SCHOOL' &&
              (g.name.toLowerCase() === rawSchoolName.toLowerCase() ||
                g.id === raw.assignedSchoolId)
          )
        : undefined;

      const existing = state.trainees.find(
        (t) => t.rollNo.toLowerCase() === rollNo.toLowerCase()
      );

      let schoolId = existing?.assignedSchoolId || '';
      let schoolName = existing?.assignedSchoolName || 'Not Allocated';
      let schoolLat = existing?.schoolLat ?? 0;
      let schoolLng = existing?.schoolLng ?? 0;

      if (hasExplicitSchool) {
        schoolName = schoolMatch?.name || rawSchoolName;
        schoolId = schoolMatch?.id || raw.assignedSchoolId || `sch-${rollNo.toLowerCase()}`;
        schoolLat =
          typeof raw.schoolLat === 'number' && !Number.isNaN(raw.schoolLat) && raw.schoolLat !== 0
            ? raw.schoolLat
            : schoolMatch?.lat || 31.8842;
        schoolLng =
          typeof raw.schoolLng === 'number' && !Number.isNaN(raw.schoolLng) && raw.schoolLng !== 0
            ? raw.schoolLng
            : schoolMatch?.lng || 77.1453;

        if (!state.geofences.some((g) => g.id === schoolId)) {
          state.geofences.push({
            id: schoolId,
            name: schoolName,
            code: schoolId.toUpperCase().slice(0, 10),
            type: 'PRACTICING_SCHOOL',
            block: 'Kullu',
            lat: schoolLat,
            lng: schoolLng,
            radiusMeters: 150,
          });
        }
      }

      if (existing) {
        existing.name = String(raw.name).trim();
        existing.year = year;
        existing.batch = String(raw.batch || (year === 1 ? '2025-27' : '2024-26'));
        existing.gender = raw.gender === 'Male' ? 'Male' : 'Female';
        existing.mobile = String(raw.mobile || existing.mobile);
        existing.email = String(raw.email || existing.email);
        existing.assignedSchoolId = schoolId;
        existing.assignedSchoolName = schoolName;
        existing.schoolLat = schoolLat;
        existing.schoolLng = schoolLng;
        updated += 1;
      } else {
        const newId = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        state.trainees.push({
          id: newId,
          rollNo,
          name: String(raw.name).trim(),
          year,
          batch: String(raw.batch || (year === 1 ? '2025-27' : '2024-26')),
          gender: raw.gender === 'Male' ? 'Male' : 'Female',
          mobile: String(raw.mobile || '9816000000'),
          email: String(raw.email || `${rollNo.toLowerCase()}@dietkullu.edu.in`),
          assignedSchoolId: schoolId,
          assignedSchoolName: schoolName,
          schoolLat,
          schoolLng,
        });
        state.courses
          .filter((c) => c.year === year)
          .forEach((c) => {
            state.assignments.push({
              id: `asg-${newId}-${c.code}`,
              traineeId: newId,
              courseCode: c.code,
              status: 'Not Submitted',
              internalMarks: null,
              remarks: '',
              updatedAt: new Date().toISOString(),
              updatedBy: 'System Roster Import',
            });
          });
        added += 1;
      }
    });

    saveState(state);
    res.json({ ok: true, added, updated, state });
  });

  app.post('/api/trainees/allocate-school', (req, res) => {
    const { traineeIds, schoolId } = req.body as {
      traineeIds?: string[];
      schoolId?: string;
    };
    if (!Array.isArray(traineeIds) || traineeIds.length === 0) {
      res.status(400).json({ ok: false, error: 'Select at least one trainee to allocate.' });
      return;
    }

    const school = schoolId
      ? state.geofences.find(
          (g) => g.id === schoolId && g.type === 'PRACTICING_SCHOOL'
        )
      : null;

    if (schoolId && !school) {
      res.status(404).json({ ok: false, error: 'Selected internship school not found.' });
      return;
    }

    const idSet = new Set(traineeIds);
    let updatedCount = 0;
    state.trainees.forEach((t) => {
      if (!idSet.has(t.id)) return;
      if (school) {
        t.assignedSchoolId = school.id;
        t.assignedSchoolName = school.name;
        t.schoolLat = school.lat;
        t.schoolLng = school.lng;
      } else {
        t.assignedSchoolId = '';
        t.assignedSchoolName = 'Not Allocated';
        t.schoolLat = 0;
        t.schoolLng = 0;
      }
      updatedCount += 1;
    });

    saveState(state);
    res.json({ ok: true, updatedCount, state });
  });

  app.delete('/api/trainees/:id', (req, res) => {
    const { id } = req.params;
    const exists = state.trainees.some((t) => t.id === id);
    if (!exists) {
      res.status(404).json({ ok: false, error: 'Trainee not found.' });
      return;
    }
    state.trainees = state.trainees.filter((t) => t.id !== id);
    state.assignments = state.assignments.filter((a) => a.traineeId !== id);
    state.attendance = state.attendance.filter((a) => a.traineeId !== id);
    state.leaves = state.leaves.filter((l) => l.traineeId !== id);
    state.internshipLogs = state.internshipLogs.filter((l) => l.traineeId !== id);
    state.breachLogs = state.breachLogs.filter((b) => b.traineeId !== id);
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/geofences', (req, res) => {
    const loc = req.body as Partial<GeofenceLocation>;
    if (
      !loc.name ||
      typeof loc.lat !== 'number' ||
      typeof loc.lng !== 'number' ||
      typeof loc.radiusMeters !== 'number'
    ) {
      res.status(400).json({ ok: false, error: 'Invalid geofence coordinates or radius.' });
      return;
    }

    const existing = loc.id ? state.geofences.find((g) => g.id === loc.id) : null;
    if (existing) {
      existing.name = loc.name;
      existing.code = loc.code || existing.code;
      existing.block = loc.block || existing.block;
      existing.lat = loc.lat;
      existing.lng = loc.lng;
      existing.radiusMeters = Math.max(50, Math.min(1000, loc.radiusMeters));
    } else {
      state.geofences.push({
        id: `loc-${Date.now()}`,
        name: loc.name,
        code: loc.code || `KLU-${state.geofences.length + 1}`,
        type: loc.type === 'CAMPUS' ? 'CAMPUS' : 'PRACTICING_SCHOOL',
        block: loc.block || 'Kullu',
        lat: loc.lat,
        lng: loc.lng,
        radiusMeters: Math.max(50, Math.min(1000, loc.radiusMeters)),
      });
    }

    saveState(state);
    res.json({ ok: true, state });
  });

  app.delete('/api/geofences/:id', (req, res) => {
    const { id } = req.params;
    const target = state.geofences.find((g) => g.id === id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Geofence / school not found.' });
      return;
    }
    if (target.type === 'CAMPUS') {
      res.status(400).json({ ok: false, error: 'Main DIET Kullu Campus geofence cannot be deleted.' });
      return;
    }
    state.geofences = state.geofences.filter((g) => g.id !== id);
    state.trainees.forEach((t) => {
      if (t.assignedSchoolId === id) {
        t.assignedSchoolId = '';
        t.assignedSchoolName = 'Not Allocated';
        t.schoolLat = 0;
        t.schoolLng = 0;
      }
    });
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/leaves', (req, res) => {
    const payload = req.body as Partial<LeaveRequest>;
    if (
      !payload.traineeId ||
      !payload.startDate ||
      !payload.endDate ||
      !payload.reason ||
      !payload.leaveCategory ||
      !payload.leaveType
    ) {
      res.status(400).json({ ok: false, error: 'All leave application fields are required.' });
      return;
    }

    const trainee = state.trainees.find((t) => t.id === payload.traineeId);
    if (!trainee) {
      res.status(404).json({ ok: false, error: 'Trainee not found.' });
      return;
    }

    const leave: LeaveRequest = {
      id: `lv-${Date.now()}`,
      traineeId: trainee.id,
      traineeName: trainee.name,
      rollNo: trainee.rollNo,
      year: trainee.year,
      leaveCategory: payload.leaveCategory,
      leaveType: payload.leaveType,
      halfDaySession:
        payload.leaveCategory === 'Half-Day'
          ? payload.halfDaySession || 'First Half (10:00 AM – 01:00 PM)'
          : undefined,
      startDate: payload.startDate,
      endDate: payload.endDate,
      reason: payload.reason.trim(),
      attachmentName: payload.attachmentName,
      status: 'Pending',
      appliedAt: new Date().toISOString(),
    };

    state.leaves.unshift(leave);
    saveState(state);
    res.json({ ok: true, leave, state });
  });

  app.patch('/api/leaves/:id', (req, res) => {
    const { id } = req.params;
    const { status, reviewedBy } = req.body as {
      status?: 'Approved' | 'Rejected';
      reviewedBy?: string;
    };

    if (status !== 'Approved' && status !== 'Rejected') {
      res.status(400).json({ ok: false, error: 'Invalid review status.' });
      return;
    }

    const leave = state.leaves.find((l) => l.id === id);
    if (!leave) {
      res.status(404).json({ ok: false, error: 'Leave request not found.' });
      return;
    }

    leave.status = status;
    leave.reviewedBy = reviewedBy || 'Faculty / Nodal Officer';
    leave.reviewedAt = new Date().toISOString();

    const trainee = state.trainees.find((t) => t.id === leave.traineeId);

    if (status === 'Approved' && trainee) {
      const { mode, target } = getActiveTargetForTrainee(
        trainee,
        leave.startDate,
        state.geofences,
        state.internshipWindows
      );
      const existingAtt = state.attendance.find(
        (a) => a.traineeId === trainee.id && a.date === leave.startDate
      );
      const syncedStatus =
        leave.leaveCategory === 'Full-Day' ? 'Leave (L)' : 'Half-Day (HD)';
      if (existingAtt) {
        existingAtt.status = syncedStatus;
        existingAtt.remarks = `${leave.leaveType} (${leave.leaveCategory}) Approved`;
      } else {
        state.attendance.unshift({
          id: `att-${trainee.id}-${leave.startDate}`,
          traineeId: trainee.id,
          date: leave.startDate,
          mode,
          locationId: target.id,
          locationName: target.name,
          checkInTime: null,
          checkInLat: null,
          checkInLng: null,
          checkInDistanceM: null,
          checkOutTime: null,
          checkOutLat: null,
          checkOutLng: null,
          checkOutDistanceM: null,
          status: syncedStatus,
          remarks: `${leave.leaveType} (${leave.leaveCategory}) Approved`,
        });
      }
    }

    if (trainee && state.smsConfig.autoLeaveUpdates) {
      appendSms(state, {
        recipientName: `${trainee.name} (${trainee.rollNo})`,
        mobile: trainee.mobile,
        trigger: 'LEAVE_UPDATE',
        message: `DIET Kullu: Your ${leave.leaveCategory} ${leave.leaveType} (${leave.startDate}) has been ${status.toUpperCase()} by ${leave.reviewedBy}.`,
      });
    }

    saveState(state);
    res.json({ ok: true, leave, state });
  });

  app.post('/api/assignments/bulk', (req, res) => {
    const { updates } = req.body as {
      updates?: Array<{
        traineeId: string;
        courseCode: string;
        status: AssignmentStatus;
        internalMarks: number | null;
        remarks?: string;
        updatedBy?: string;
      }>;
    };

    if (!Array.isArray(updates) || updates.length === 0) {
      res.status(400).json({ ok: false, error: 'No assignment updates supplied.' });
      return;
    }

    updates.forEach((u) => {
      const course = state.courses.find((c) => c.code === u.courseCode);
      const maxMarks = course?.intMax ?? 100;
      const clampedMarks =
        u.internalMarks === null || u.internalMarks === undefined
          ? null
          : Math.max(0, Math.min(maxMarks, Number(u.internalMarks)));

      const existing = state.assignments.find(
        (a) => a.traineeId === u.traineeId && a.courseCode === u.courseCode
      );

      if (existing) {
        existing.status = u.status;
        existing.internalMarks = clampedMarks;
        if (u.remarks !== undefined) existing.remarks = u.remarks;
        existing.updatedAt = new Date().toISOString();
        existing.updatedBy = u.updatedBy || 'Faculty Evaluator';
      } else {
        const rec: AssignmentRecord = {
          id: `asg-${u.traineeId}-${u.courseCode}`,
          traineeId: u.traineeId,
          courseCode: u.courseCode,
          status: u.status,
          internalMarks: clampedMarks,
          remarks: u.remarks || '',
          updatedAt: new Date().toISOString(),
          updatedBy: u.updatedBy || 'Faculty Evaluator',
        };
        state.assignments.push(rec);
      }
    });

    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/internship/log', (req, res) => {
    const body = req.body as Partial<InternshipLog>;
    if (!body.traineeId || !body.date || !body.notes) {
      res.status(400).json({ ok: false, error: 'Trainee, date, and log notes are required.' });
      return;
    }
    const trainee = state.trainees.find((t) => t.id === body.traineeId);
    if (!trainee) {
      res.status(404).json({ ok: false, error: 'Trainee not found.' });
      return;
    }

    const log: InternshipLog = {
      id: `il-${Date.now()}`,
      traineeId: trainee.id,
      date: body.date,
      year: trainee.year,
      schoolName: trainee.assignedSchoolName,
      notes: body.notes.trim(),
      lessonPlansCount: Number(body.lessonPlansCount) || 0,
      componentsCompleted: Array.isArray(body.componentsCompleted)
        ? body.componentsCompleted
        : [],
      verifiedByFaculty: Boolean(body.verifiedByFaculty),
    };
    state.internshipLogs.unshift(log);
    saveState(state);
    res.json({ ok: true, log, state });
  });

  app.patch('/api/internship/log/:id/verify', (req, res) => {
    const log = state.internshipLogs.find((l) => l.id === req.params.id);
    if (!log) {
      res.status(404).json({ ok: false, error: 'Log not found.' });
      return;
    }
    log.verifiedByFaculty = !log.verifiedByFaculty;
    saveState(state);
    res.json({ ok: true, log, state });
  });

  app.patch('/api/internship/window', (req, res) => {
    const { year, active, startDate, endDate } = req.body as {
      year: 1 | 2;
      active?: boolean;
      startDate?: string;
      endDate?: string;
    };
    const win = state.internshipWindows.find((w) => w.year === year);
    if (!win) {
      res.status(404).json({ ok: false, error: 'Internship window not found.' });
      return;
    }
    if (typeof active === 'boolean') win.active = active;
    if (startDate) win.startDate = startDate;
    if (endDate) win.endDate = endDate;
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/holidays', (req, res) => {
    const { date, name, category, note } = req.body as Partial<HolidayItem>;
    if (!date || !name || !category) {
      res.status(400).json({ ok: false, error: 'Holiday date, name, and category required.' });
      return;
    }
    if (category === 'LOCAL_KULLU') {
      const localCount = state.holidays.filter(
        (h) => h.category === 'LOCAL_KULLU' && h.enabled
      ).length;
      if (localCount >= 2) {
        res.status(400).json({
          ok: false,
          error: 'Maximum 2 District Kullu Local Holidays allowed per academic year.',
        });
        return;
      }
    }

    const item: HolidayItem = {
      id: `hol-${Date.now()}`,
      date,
      name: name.trim(),
      category,
      note: note?.trim(),
      enabled: true,
    };
    state.holidays.push(item);
    state.holidays.sort((a, b) => a.date.localeCompare(b.date));
    saveState(state);
    res.json({ ok: true, item, state });
  });

  app.patch('/api/holidays/:id/toggle', (req, res) => {
    const hol = state.holidays.find((h) => h.id === req.params.id);
    if (!hol) {
      res.status(404).json({ ok: false, error: 'Holiday not found.' });
      return;
    }
    hol.enabled = !hol.enabled;
    saveState(state);
    res.json({ ok: true, state });
  });

  app.delete('/api/holidays/:id', (req, res) => {
    state.holidays = state.holidays.filter((h) => h.id !== req.params.id);
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/sms/config', (req, res) => {
    state.smsConfig = { ...state.smsConfig, ...req.body };
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/sms/test', (req, res) => {
    const { mobile, recipientName, message } = req.body as {
      mobile?: string;
      recipientName?: string;
      message?: string;
    };
    const sms = appendSms(state, {
      recipientName: recipientName || 'Sh. Ajeet Bodh (Test)',
      mobile: mobile || '9805170709',
      trigger: 'MANUAL_TEST',
      message:
        message ||
        'DIET Kullu SMS Gateway Verification: Test alert delivered via configured gateway.',
    });
    saveState(state);
    res.json({ ok: true, sms, state });
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DIET Kullu Portal running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
