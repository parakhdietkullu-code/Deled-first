import { createInitialPortalState } from '../data/seedData.ts';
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
} from '../types.ts';
import {
  evaluateTimeWindow,
  formatMinutesTo12h,
  getActiveTargetForTrainee,
  getHolidayForDate,
  haversineDistanceMeters,
} from './attendanceUtils.ts';

const STORAGE_KEY = 'diet_kullu_portal_state_v4';

function loadLocalState(): PortalState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PortalState;
      if (parsed && Array.isArray(parsed.trainees) && Array.isArray(parsed.courses)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  const seed = createInitialPortalState();
  saveLocalState(seed);
  return seed;
}

function saveLocalState(state: PortalState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function nowStamp(): string {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

function appendSmsLocal(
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

let hasApiServer: boolean | null = null;

async function tryServer<T>(
  url: string,
  options?: RequestInit
): Promise<{ handled: boolean; ok: boolean; status: number; data: T | null }> {
  if (hasApiServer === false) {
    return { handled: false, ok: false, status: 0, data: null };
  }
  try {
    const res = await fetch(url, options);
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      hasApiServer = false;
      return { handled: false, ok: false, status: res.status, data: null };
    }
    hasApiServer = true;
    const data = (await res.json()) as T;
    return { handled: true, ok: res.ok, status: res.status, data };
  } catch {
    hasApiServer = false;
    return { handled: false, ok: false, status: 0, data: null };
  }
}

export async function apiFetchState(): Promise<PortalState> {
  const srv = await tryServer<PortalState>('/api/state');
  if (srv.handled && srv.ok && srv.data) {
    saveLocalState(srv.data);
    return srv.data;
  }
  return loadLocalState();
}

export async function apiResetState(): Promise<{ ok: boolean; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>('/api/reset', {
    method: 'POST',
  });
  if (srv.handled && srv.data) return srv.data;
  const seed = createInitialPortalState();
  saveLocalState(seed);
  return { ok: true, state: seed };
}

export async function apiRestoreState(
  nextState: PortalState
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  if (
    !nextState ||
    !Array.isArray(nextState.trainees) ||
    !Array.isArray(nextState.courses) ||
    !Array.isArray(nextState.geofences)
  ) {
    return {
      ok: false,
      error: 'Invalid DIET Kullu backup file structure.',
      state: loadLocalState(),
    };
  }
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/restore',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: nextState }),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  saveLocalState(nextState);
  return { ok: true, state: nextState };
}

export async function apiMarkAttendance(payload: {
  traineeId: string;
  date: string;
  time: string;
  attemptType: 'CHECK_IN' | 'CHECK_OUT';
  lat: number;
  lng: number;
  mockGpsDetected: boolean;
}): Promise<{
  ok: boolean;
  error?: string;
  distanceMeters?: number;
  state: PortalState;
}> {
  const srv = await tryServer<{
    ok: boolean;
    error?: string;
    distanceMeters?: number;
    state: PortalState;
  }>('/api/attendance/mark', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  // Static-host localStorage fallback
  const state = loadLocalState();
  const trainee = state.trainees.find((t) => t.id === payload.traineeId);
  if (!trainee) return { ok: false, error: 'Trainee not found.', state };

  const { mode, target } = getActiveTargetForTrainee(
    trainee,
    payload.date,
    state.geofences,
    state.internshipWindows
  );
  const distanceMeters = haversineDistanceMeters(
    payload.lat,
    payload.lng,
    target.lat,
    target.lng
  );

  const holidayCheck = getHolidayForDate(payload.date, state.holidays, trainee.gender);
  if (holidayCheck.locked) {
    state.breachLogs.unshift({
      id: `br-${Date.now()}`,
      traineeId: trainee.id,
      traineeName: trainee.name,
      rollNo: trainee.rollNo,
      year: trainee.year,
      date: payload.date,
      time: payload.time,
      attemptType: payload.attemptType,
      reason: 'HOLIDAY_LOCKED',
      lat: payload.lat,
      lng: payload.lng,
      targetLocationName: target.name,
      distanceMeters,
      allowedRadiusMeters: target.radiusMeters,
    });
    saveLocalState(state);
    return { ok: false, error: `Attendance locked: ${holidayCheck.reason}.`, distanceMeters, state };
  }

  if (payload.mockGpsDetected) {
    state.breachLogs.unshift({
      id: `br-${Date.now()}`,
      traineeId: trainee.id,
      traineeName: trainee.name,
      rollNo: trainee.rollNo,
      year: trainee.year,
      date: payload.date,
      time: payload.time,
      attemptType: payload.attemptType,
      reason: 'MOCK_GPS_DETECTED',
      lat: payload.lat,
      lng: payload.lng,
      targetLocationName: target.name,
      distanceMeters,
      allowedRadiusMeters: target.radiusMeters,
    });
    saveLocalState(state);
    return {
      ok: false,
      error: 'Mock GPS / Location spoofing detected. Attendance submission blocked and logged.',
      distanceMeters,
      state,
    };
  }

  if (distanceMeters > target.radiusMeters) {
    state.breachLogs.unshift({
      id: `br-${Date.now()}`,
      traineeId: trainee.id,
      traineeName: trainee.name,
      rollNo: trainee.rollNo,
      year: trainee.year,
      date: payload.date,
      time: payload.time,
      attemptType: payload.attemptType,
      reason: 'OUTSIDE_RADIUS',
      lat: payload.lat,
      lng: payload.lng,
      targetLocationName: target.name,
      distanceMeters,
      allowedRadiusMeters: target.radiusMeters,
    });
    saveLocalState(state);
    return {
      ok: false,
      error: `Outside geofence (${distanceMeters}m from ${target.name}; allowed radius ${target.radiusMeters}m). Attempt logged.`,
      distanceMeters,
      state,
    };
  }

  const approvedLeave = state.leaves.find(
    (l) =>
      l.traineeId === trainee.id &&
      l.status === 'Approved' &&
      payload.date >= l.startDate &&
      payload.date <= l.endDate
  );

  const timeCheck = evaluateTimeWindow(payload.attemptType, payload.time, approvedLeave);
  if (!timeCheck.allowed) {
    state.breachLogs.unshift({
      id: `br-${Date.now()}`,
      traineeId: trainee.id,
      traineeName: trainee.name,
      rollNo: trainee.rollNo,
      year: trainee.year,
      date: payload.date,
      time: payload.time,
      attemptType: payload.attemptType,
      reason: 'WINDOW_LOCKED',
      lat: payload.lat,
      lng: payload.lng,
      targetLocationName: target.name,
      distanceMeters,
      allowedRadiusMeters: target.radiusMeters,
    });
    saveLocalState(state);
    return { ok: false, error: timeCheck.message, distanceMeters, state };
  }

  let record = state.attendance.find(
    (r) => r.traineeId === trainee.id && r.date === payload.date
  );
  if (!record) {
    record = {
      id: `att-${trainee.id}-${payload.date}`,
      traineeId: trainee.id,
      date: payload.date,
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

  if (payload.attemptType === 'CHECK_IN') {
    record.checkInTime = payload.time;
    record.checkInLat = +payload.lat.toFixed(6);
    record.checkInLng = +payload.lng.toFixed(6);
    record.checkInDistanceM = distanceMeters;
    if (approvedLeave?.leaveCategory === 'Half-Day') record.status = 'Half-Day (HD)';
    else if (timeCheck.classification === 'LATE') record.status = 'Late';
    else if (record.checkOutTime) record.status = 'Present';
    else record.status = 'Incomplete / Half-Day';

    if (state.smsConfig.autoCheckIn) {
      appendSmsLocal(state, {
        recipientName: `${trainee.name} (${trainee.rollNo})`,
        mobile: trainee.mobile,
        trigger: 'CHECK_IN',
        message: `DIET Kullu: Check-In recorded at ${formatMinutesTo12h(payload.time)} (${target.name} | Dist: ${distanceMeters}m).`,
      });
    }
  } else {
    if (!record.checkInTime) {
      return {
        ok: false,
        error: 'Morning Check-In is required before Evening Check-Out.',
        distanceMeters,
        state,
      };
    }
    record.checkOutTime = payload.time;
    record.checkOutLat = +payload.lat.toFixed(6);
    record.checkOutLng = +payload.lng.toFixed(6);
    record.checkOutDistanceM = distanceMeters;
    if (approvedLeave?.leaveCategory === 'Half-Day') record.status = 'Half-Day (HD)';
    else if (record.status !== 'Late') record.status = 'Present';

    if (state.smsConfig.autoCheckOut) {
      appendSmsLocal(state, {
        recipientName: `${trainee.name} (${trainee.rollNo})`,
        mobile: trainee.mobile,
        trigger: 'CHECK_OUT',
        message: `DIET Kullu: Check-Out recorded at ${formatMinutesTo12h(payload.time)} (${target.name} | Dist: ${distanceMeters}m). Final Status: ${record.status}.`,
      });
    }
  }

  saveLocalState(state);
  return { ok: true, distanceMeters, state };
}

export async function apiAbsenteeSweep(date: string): Promise<{
  ok: boolean;
  triggeredCount: number;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; triggeredCount: number; state: PortalState }>(
    '/api/attendance/absentee-sweep',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date }),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  let triggeredCount = 0;
  state.trainees.forEach((tr) => {
    const holiday = getHolidayForDate(date, state.holidays, tr.gender);
    if (holiday.locked) return;
    const approvedLeave = state.leaves.find(
      (l) => l.traineeId === tr.id && l.status === 'Approved' && date >= l.startDate && date <= l.endDate
    );
    if (approvedLeave) return;
    const existing = state.attendance.find((a) => a.traineeId === tr.id && a.date === date);
    if (existing?.checkInTime) return;
    const { mode, target } = getActiveTargetForTrainee(tr, date, state.geofences, state.internshipWindows);
    if (!existing) {
      const rec: AttendanceRecord = {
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
      state.attendance.unshift(rec);
    } else {
      existing.status = 'Absent';
    }
    if (state.smsConfig.autoAbsentee1015) {
      appendSmsLocal(state, {
        recipientName: `${tr.name} (${tr.rollNo})`,
        mobile: tr.mobile,
        trigger: 'ABSENTEE_1015',
        message: `DIET Kullu Alert: Morning Check-In missed by 10:15 AM on ${date} (${target.name}).`,
      });
    }
    triggeredCount += 1;
  });
  saveLocalState(state);
  return { ok: true, triggeredCount, state };
}

export async function apiBulkTrainees(trainees: Array<Partial<Trainee>>): Promise<{
  ok: boolean;
  added: number;
  updated: number;
  state: PortalState;
}> {
  const srv = await tryServer<{
    ok: boolean;
    added: number;
    updated: number;
    state: PortalState;
  }>('/api/trainees/bulk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trainees }),
  });
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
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

    const existing = state.trainees.find((t) => t.rollNo.toLowerCase() === rollNo.toLowerCase());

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
  saveLocalState(state);
  return { ok: true, added, updated, state };
}

export async function apiAllocateInternshipSchool(payload: {
  traineeIds: string[];
  schoolId: string;
}): Promise<{ ok: boolean; error?: string; updatedCount?: number; state: PortalState }> {
  const srv = await tryServer<{
    ok: boolean;
    error?: string;
    updatedCount?: number;
    state: PortalState;
  }>('/api/trainees/allocate-school', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  const school = payload.schoolId
    ? state.geofences.find(
        (g) => g.id === payload.schoolId && g.type === 'PRACTICING_SCHOOL'
      )
    : null;
  if (payload.schoolId && !school) {
    return { ok: false, error: 'Selected internship school not found.', state };
  }
  const idSet = new Set(payload.traineeIds);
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
  saveLocalState(state);
  return { ok: true, updatedCount, state };
}

export async function apiDeleteTrainee(id: string): Promise<{
  ok: boolean;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>(
    `/api/trainees/${id}`,
    { method: 'DELETE' }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  state.trainees = state.trainees.filter((t) => t.id !== id);
  state.assignments = state.assignments.filter((a) => a.traineeId !== id);
  state.attendance = state.attendance.filter((a) => a.traineeId !== id);
  state.leaves = state.leaves.filter((l) => l.traineeId !== id);
  state.internshipLogs = state.internshipLogs.filter((l) => l.traineeId !== id);
  state.breachLogs = state.breachLogs.filter((b) => b.traineeId !== id);
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiSaveGeofence(loc: Partial<GeofenceLocation>): Promise<{
  ok: boolean;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>('/api/geofences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(loc),
  });
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const existing = loc.id ? state.geofences.find((g) => g.id === loc.id) : null;
  if (existing && loc.name && typeof loc.lat === 'number' && typeof loc.lng === 'number' && typeof loc.radiusMeters === 'number') {
    existing.name = loc.name;
    existing.lat = loc.lat;
    existing.lng = loc.lng;
    existing.radiusMeters = loc.radiusMeters;
  } else if (loc.name && typeof loc.lat === 'number' && typeof loc.lng === 'number' && typeof loc.radiusMeters === 'number') {
    state.geofences.push({
      id: `loc-${Date.now()}`,
      name: loc.name,
      code: loc.code || `KLU-${state.geofences.length + 1}`,
      type: loc.type === 'CAMPUS' ? 'CAMPUS' : 'PRACTICING_SCHOOL',
      block: loc.block || 'Kullu',
      lat: loc.lat,
      lng: loc.lng,
      radiusMeters: loc.radiusMeters,
    });
  }
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiDeleteGeofence(id: string): Promise<{
  ok: boolean;
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/geofences/${id}`,
    { method: 'DELETE' }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const target = state.geofences.find((g) => g.id === id);
  if (!target) return { ok: false, error: 'School not found.', state };
  if (target.type === 'CAMPUS') {
    return { ok: false, error: 'Main DIET Kullu Campus cannot be removed.', state };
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
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiSubmitLeave(payload: Partial<LeaveRequest>): Promise<{
  ok: boolean;
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/leaves',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const trainee = state.trainees.find((t) => t.id === payload.traineeId);
  if (!trainee || !payload.startDate || !payload.endDate || !payload.reason) {
    return { ok: false, error: 'Missing leave fields.', state };
  }
  state.leaves.unshift({
    id: `lv-${Date.now()}`,
    traineeId: trainee.id,
    traineeName: trainee.name,
    rollNo: trainee.rollNo,
    year: trainee.year,
    leaveCategory: payload.leaveCategory || 'Full-Day',
    leaveType: payload.leaveType || 'Casual Leave',
    halfDaySession: payload.halfDaySession,
    startDate: payload.startDate,
    endDate: payload.endDate,
    reason: payload.reason,
    attachmentName: payload.attachmentName,
    status: 'Pending',
    appliedAt: new Date().toISOString(),
  });
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiDecideLeave(
  id: string,
  status: 'Approved' | 'Rejected',
  reviewedBy: string
): Promise<{ ok: boolean; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>(`/api/leaves/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, reviewedBy }),
  });
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const leave = state.leaves.find((l) => l.id === id);
  if (leave) {
    leave.status = status;
    leave.reviewedBy = reviewedBy;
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
      appendSmsLocal(state, {
        recipientName: `${trainee.name} (${trainee.rollNo})`,
        mobile: trainee.mobile,
        trigger: 'LEAVE_UPDATE',
        message: `DIET Kullu: Your ${leave.leaveCategory} ${leave.leaveType} (${leave.startDate}) has been ${status.toUpperCase()} by ${reviewedBy}.`,
      });
    }
  }
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiSaveAssignments(
  updates: Array<{
    traineeId: string;
    courseCode: string;
    status: AssignmentStatus;
    internalMarks: number | null;
    remarks?: string;
    updatedBy?: string;
  }>
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/assignments/bulk',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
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
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiSubmitInternshipLog(
  payload: Partial<InternshipLog>
): Promise<{ ok: boolean; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>(
    '/api/internship/log',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const trainee = state.trainees.find((t) => t.id === payload.traineeId);
  if (trainee && payload.date && payload.notes) {
    state.internshipLogs.unshift({
      id: `il-${Date.now()}`,
      traineeId: trainee.id,
      date: payload.date,
      year: trainee.year,
      schoolName: trainee.assignedSchoolName,
      notes: payload.notes,
      lessonPlansCount: Number(payload.lessonPlansCount) || 0,
      componentsCompleted: payload.componentsCompleted || [],
      verifiedByFaculty: false,
    });
  }
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiToggleVerifyInternshipLog(id: string): Promise<{
  ok: boolean;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>(
    `/api/internship/log/${id}/verify`,
    { method: 'PATCH' }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const log = state.internshipLogs.find((l) => l.id === id);
  if (log) log.verifiedByFaculty = !log.verifiedByFaculty;
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiToggleInternshipWindow(
  year: 1 | 2,
  active: boolean
): Promise<{ ok: boolean; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>(
    '/api/internship/window',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, active }),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const win = state.internshipWindows.find((w) => w.year === year);
  if (win) win.active = active;
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiAddHoliday(payload: Partial<HolidayItem>): Promise<{
  ok: boolean;
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/holidays',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  if (payload.category === 'LOCAL_KULLU') {
    const localCount = state.holidays.filter(
      (h) => h.category === 'LOCAL_KULLU' && h.enabled
    ).length;
    if (localCount >= 2) {
      return {
        ok: false,
        error: 'Maximum 2 District Kullu Local Holidays allowed per academic year.',
        state,
      };
    }
  }
  if (payload.date && payload.name && payload.category) {
    state.holidays.push({
      id: `hol-${Date.now()}`,
      date: payload.date,
      name: payload.name.trim(),
      category: payload.category,
      note: payload.note?.trim(),
      enabled: true,
    });
    state.holidays.sort((a, b) => a.date.localeCompare(b.date));
  }
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiToggleHoliday(id: string): Promise<{
  ok: boolean;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>(
    `/api/holidays/${id}/toggle`,
    { method: 'PATCH' }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const h = state.holidays.find((x) => x.id === id);
  if (h) h.enabled = !h.enabled;
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiDeleteHoliday(id: string): Promise<{
  ok: boolean;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>(
    `/api/holidays/${id}`,
    { method: 'DELETE' }
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  state.holidays = state.holidays.filter((x) => x.id !== id);
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiUpdateSmsConfig(
  patch: Partial<PortalState['smsConfig']>
): Promise<{ ok: boolean; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>('/api/sms/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  state.smsConfig = { ...state.smsConfig, ...patch };
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiSendTestSms(payload: {
  recipientName: string;
  mobile: string;
}): Promise<{ ok: boolean; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; state: PortalState }>('/api/sms/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  appendSmsLocal(state, {
    recipientName: payload.recipientName,
    mobile: payload.mobile,
    trigger: 'MANUAL_TEST',
    message: 'DIET Kullu Portal Alert Verification: Free test message logged.',
  });
  saveLocalState(state);
  return { ok: true, state };
}
