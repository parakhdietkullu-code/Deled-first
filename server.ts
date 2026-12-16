import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createInitialPortalState } from './src/data/seedData.ts';
import type {
  AssignmentRecord,
  AssignmentStatus,
  AttendanceRecord,
  FacultyMember,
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
const AUTH_PATH = path.join(DATA_DIR, 'diet_kullu_auth.json');

interface AuthStore {
  adminPasswordHash?: string;
  traineeTabPasswordHash?: string;
  facultyCredentials: Record<string, string>;
  traineeCredentials: Record<string, string>;
}

interface SessionInfo {
  role: 'ADMIN' | 'FACULTY' | 'TRAINEE' | 'TRAINEE_TAB';
  name: string;
  facultyId?: string;
  traineeId?: string;
  rollNo?: string;
  year?: 1 | 2;
  loginId?: string;
  designation?: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function generateTempPasswordServer(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

function verifyEnvPasscode(input: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function loadAuthStore(): AuthStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(AUTH_PATH)) {
      const raw = fs.readFileSync(AUTH_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AuthStore>;
      return {
        adminPasswordHash:
          typeof parsed.adminPasswordHash === 'string'
            ? parsed.adminPasswordHash
            : undefined,
        traineeTabPasswordHash:
          typeof parsed.traineeTabPasswordHash === 'string'
            ? parsed.traineeTabPasswordHash
            : undefined,
        facultyCredentials:
          parsed.facultyCredentials && typeof parsed.facultyCredentials === 'object'
            ? parsed.facultyCredentials
            : {},
        traineeCredentials:
          parsed.traineeCredentials && typeof parsed.traineeCredentials === 'object'
            ? parsed.traineeCredentials
            : {},
      };
    }
  } catch (err) {
    console.error('Failed to read auth store, initializing clean store:', err);
  }
  const initial: AuthStore = { facultyCredentials: {}, traineeCredentials: {} };
  saveAuthStore(initial);
  return initial;
}

function saveAuthStore(store: AuthStore): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(AUTH_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

function loadState(): PortalState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as PortalState;
      if (parsed && Array.isArray(parsed.trainees) && Array.isArray(parsed.courses)) {
        if (!Array.isArray(parsed.faculty)) {
          parsed.faculty = [];
        }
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
  const authStore = loadAuthStore();
  const sessions = new Map<string, SessionInfo>();

  const getEnvAdminPasscode = (): string => (process.env.ADMIN_PASSWORD || '').trim();
  const isAdminConfigured = (): boolean =>
    Boolean(getEnvAdminPasscode() || authStore.adminPasswordHash);

  const getEnvTraineeTabPasscode = (): string =>
    (process.env.TRAINEE_TAB_PASSWORD || '').trim();
  const isTraineeTabConfigured = (): boolean =>
    Boolean(getEnvTraineeTabPasscode() || authStore.traineeTabPasswordHash);

  function extractBearerToken(req: express.Request): string | null {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    return authHeader.slice(7).trim() || null;
  }

  function getSession(req: express.Request): SessionInfo | null {
    const token = extractBearerToken(req);
    if (!token) return null;
    const sess = sessions.get(token);
    if (!sess) return null;
    if (Date.now() > sess.expiresAt) {
      sessions.delete(token);
      return null;
    }
    return sess;
  }

  function createSession(info: Omit<SessionInfo, 'expiresAt'>): string {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { ...info, expiresAt: Date.now() + SESSION_TTL_MS });
    return token;
  }

  function revokeFacultySessions(facultyId: string): void {
    for (const [token, sess] of sessions.entries()) {
      if (sess.role === 'FACULTY' && sess.facultyId === facultyId) {
        sessions.delete(token);
      }
    }
  }

  function revokeTraineeSessions(traineeId: string): void {
    for (const [token, sess] of sessions.entries()) {
      if (sess.role === 'TRAINEE' && sess.traineeId === traineeId) {
        sessions.delete(token);
      }
    }
  }

  function revokeTraineeTabSessions(): void {
    for (const [token, sess] of sessions.entries()) {
      if (sess.role === 'TRAINEE_TAB') {
        sessions.delete(token);
      }
    }
  }

  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const sess = getSession(req);
    if (!sess || sess.role !== 'ADMIN') {
      res.status(401).json({
        ok: false,
        error: 'Admin password unlock required to perform this action.',
      });
      return;
    }
    next();
  };

  const requireStaff: express.RequestHandler = (req, res, next) => {
    const sess = getSession(req);
    if (!sess || (sess.role !== 'ADMIN' && sess.role !== 'FACULTY')) {
      res.status(401).json({
        ok: false,
        error: 'Admin or registered Faculty sign-in required.',
      });
      return;
    }
    next();
  };

  // --- AUTHENTICATION & ACCESS CONTROL ROUTES ---
  app.get('/api/auth/status', (_req, res) => {
    res.json({
      adminConfigured: isAdminConfigured(),
      adminEnvLocked: Boolean(getEnvAdminPasscode()),
      traineeTabConfigured: isTraineeTabConfigured(),
      traineeTabEnvLocked: Boolean(getEnvTraineeTabPasscode()),
      facultyCount: state.faculty.length,
    });
  });

  app.post('/api/auth/admin/setup', (req, res) => {
    if (isAdminConfigured()) {
      res.status(403).json({
        ok: false,
        error: 'Admin password is already configured. Please unlock using your password.',
      });
      return;
    }
    const { password } = req.body as { password?: string };
    if (typeof password !== 'string' || password.trim().length < 6) {
      res.status(400).json({
        ok: false,
        error: 'Admin password must be at least 6 characters.',
      });
      return;
    }
    authStore.adminPasswordHash = hashPassword(password.trim());
    saveAuthStore(authStore);
    const token = createSession({
      role: 'ADMIN',
      name: 'Principal / Nodal Officer (Admin)',
    });
    res.json({
      ok: true,
      token,
      adminConfigured: true,
      adminEnvLocked: false,
    });
  });

  app.post('/api/auth/admin/login', (req, res) => {
    const { password } = req.body as { password?: string };
    if (typeof password !== 'string' || !password.trim()) {
      res.status(400).json({ ok: false, error: 'Enter your Admin password.' });
      return;
    }
    const envPass = getEnvAdminPasscode();
    let valid = false;
    if (envPass) {
      valid = verifyEnvPasscode(password.trim(), envPass);
    } else if (authStore.adminPasswordHash) {
      valid = verifyPassword(password.trim(), authStore.adminPasswordHash);
    } else {
      res.status(400).json({
        ok: false,
        error: 'Admin password is not configured yet. Complete first-run setup first.',
      });
      return;
    }

    if (!valid) {
      res.status(401).json({ ok: false, error: 'Incorrect Admin password.' });
      return;
    }

    const token = createSession({
      role: 'ADMIN',
      name: 'Principal / Nodal Officer (Admin)',
    });
    res.json({ ok: true, token });
  });

  app.post('/api/auth/admin/change-password', requireAdmin, (req, res) => {
    if (getEnvAdminPasscode()) {
      res.status(400).json({
        ok: false,
        error: 'Admin password is managed by server environment configuration (ADMIN_PASSWORD).',
      });
      return;
    }
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      newPassword.trim().length < 6
    ) {
      res.status(400).json({
        ok: false,
        error: 'Provide current password and a new password of at least 6 characters.',
      });
      return;
    }
    if (
      !authStore.adminPasswordHash ||
      !verifyPassword(currentPassword.trim(), authStore.adminPasswordHash)
    ) {
      res.status(401).json({ ok: false, error: 'Current Admin password is incorrect.' });
      return;
    }
    authStore.adminPasswordHash = hashPassword(newPassword.trim());
    saveAuthStore(authStore);
    res.json({ ok: true });
  });

  app.post('/api/auth/faculty/login', (req, res) => {
    const { loginId, password } = req.body as {
      loginId?: string;
      password?: string;
    };
    if (
      typeof loginId !== 'string' ||
      !loginId.trim() ||
      typeof password !== 'string' ||
      !password
    ) {
      res.status(400).json({
        ok: false,
        error: 'Enter both Faculty Login ID and Password issued by Admin.',
      });
      return;
    }

    const normalizedId = loginId.trim().toLowerCase();
    const member = state.faculty.find(
      (f) => f.loginId.toLowerCase() === normalizedId
    );
    const storedHash = member ? authStore.facultyCredentials[member.id] : undefined;

    if (!member || !storedHash || !verifyPassword(password, storedHash)) {
      res.status(401).json({
        ok: false,
        error: 'Invalid Faculty Login ID or Password.',
      });
      return;
    }

    if (!member.active) {
      res.status(403).json({
        ok: false,
        error: 'This Faculty account is currently suspended. Contact Admin.',
      });
      return;
    }

    const token = createSession({
      role: 'FACULTY',
      name: member.name,
      facultyId: member.id,
      loginId: member.loginId,
      designation: member.designation,
    });
    res.json({
      ok: true,
      token,
      faculty: {
        id: member.id,
        loginId: member.loginId,
        name: member.name,
        designation: member.designation,
      },
    });
  });

  app.post('/api/auth/trainee-tab/setup', (req, res) => {
    if (isTraineeTabConfigured()) {
      res.status(403).json({
        ok: false,
        error: 'Trainees tab lock password is already configured. Unlock using the lock password.',
      });
      return;
    }
    const { password } = req.body as { password?: string };
    if (typeof password !== 'string' || password.trim().length < 6) {
      res.status(400).json({
        ok: false,
        error: 'Trainees tab lock password must be at least 6 characters.',
      });
      return;
    }
    authStore.traineeTabPasswordHash = hashPassword(password.trim());
    saveAuthStore(authStore);
    const token = createSession({
      role: 'TRAINEE_TAB',
      name: 'Trainees Tab Access',
    });
    res.json({
      ok: true,
      token,
      traineeTabConfigured: true,
      traineeTabEnvLocked: false,
    });
  });

  app.post('/api/auth/trainee-tab/login', (req, res) => {
    const { password } = req.body as { password?: string };
    if (typeof password !== 'string' || !password.trim()) {
      res.status(400).json({ ok: false, error: 'Enter the Trainees tab lock password.' });
      return;
    }
    const envPass = getEnvTraineeTabPasscode();
    let valid = false;
    if (envPass) {
      valid = verifyEnvPasscode(password.trim(), envPass);
    } else if (authStore.traineeTabPasswordHash) {
      valid = verifyPassword(password.trim(), authStore.traineeTabPasswordHash);
    } else {
      res.status(400).json({
        ok: false,
        error: 'Trainees tab lock password is not configured yet.',
      });
      return;
    }

    if (!valid) {
      res.status(401).json({ ok: false, error: 'Incorrect Trainees tab lock password.' });
      return;
    }

    const token = createSession({
      role: 'TRAINEE_TAB',
      name: 'Trainees Tab Access',
    });
    res.json({ ok: true, token });
  });

  app.post('/api/auth/trainee-tab/set-password', requireStaff, (req, res) => {
    if (getEnvTraineeTabPasscode()) {
      res.status(400).json({
        ok: false,
        error: 'Trainees tab lock password is managed by server environment configuration (TRAINEE_TAB_PASSWORD).',
      });
      return;
    }
    const { newPassword } = req.body as { newPassword?: string };
    if (typeof newPassword !== 'string' || newPassword.trim().length < 6) {
      res.status(400).json({
        ok: false,
        error: 'Trainees tab lock password must be at least 6 characters.',
      });
      return;
    }
    authStore.traineeTabPasswordHash = hashPassword(newPassword.trim());
    saveAuthStore(authStore);
    revokeTraineeTabSessions();
    res.json({ ok: true, traineeTabConfigured: true, traineeTabEnvLocked: false });
  });

  app.post('/api/auth/trainee/login', (req, res) => {
    if (isTraineeTabConfigured()) {
      const tabSess = getSession(req);
      if (!tabSess || tabSess.role !== 'TRAINEE_TAB') {
        res.status(401).json({
          ok: false,
          error: 'Unlock the Trainees tab lock password first before signing in.',
        });
        return;
      }
    }

    const { rollNo, password, year } = req.body as {
      rollNo?: string;
      password?: string;
      year?: 1 | 2;
    };
    if (
      typeof rollNo !== 'string' ||
      !rollNo.trim() ||
      typeof password !== 'string' ||
      !password
    ) {
      res.status(400).json({
        ok: false,
        error: 'Enter both Trainee Roll No. and Password issued by your Teacher.',
      });
      return;
    }

    const normalizedRoll = rollNo.trim().toLowerCase();
    const member = state.trainees.find(
      (t) => t.rollNo.toLowerCase() === normalizedRoll
    );
    const storedHash = member ? authStore.traineeCredentials[member.id] : undefined;

    if (!member || !storedHash || !verifyPassword(password, storedHash)) {
      res.status(401).json({
        ok: false,
        error: 'Invalid Trainee Roll No. or Password.',
      });
      return;
    }

    if ((year === 1 || year === 2) && member.year !== year) {
      res.status(403).json({
        ok: false,
        error: `Roll No. ${member.rollNo} belongs to D.El.Ed. Part ${member.year}. Please switch to Trainee – Part ${member.year}.`,
      });
      return;
    }

    const token = createSession({
      role: 'TRAINEE',
      name: member.name,
      traineeId: member.id,
      rollNo: member.rollNo,
      year: member.year,
    });
    res.json({
      ok: true,
      token,
      trainee: {
        id: member.id,
        rollNo: member.rollNo,
        name: member.name,
        year: member.year,
      },
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
    res.json({ ok: true });
  });

  // --- ADMIN FACULTY REGISTRATION & CREDENTIAL MANAGEMENT ---
  app.post('/api/faculty', requireAdmin, (req, res) => {
    const { loginId, name, designation, subject, mobile, password } = req.body as {
      loginId?: string;
      name?: string;
      designation?: string;
      subject?: string;
      mobile?: string;
      password?: string;
    };

    const cleanLoginId = String(loginId || '').trim();
    const cleanName = String(name || '').trim();
    const cleanDesig = String(designation || '').trim() || 'Lecturer';
    const cleanPass = String(password || '').trim();

    if (cleanLoginId.length < 3 || !cleanName || cleanPass.length < 6) {
      res.status(400).json({
        ok: false,
        error:
          'Teacher Name, Login ID (min 3 characters), and Password (min 6 characters) are required.',
      });
      return;
    }

    if (state.faculty.some((f) => f.loginId.toLowerCase() === cleanLoginId.toLowerCase())) {
      res.status(409).json({
        ok: false,
        error: `Login ID "${cleanLoginId}" is already assigned to another faculty member.`,
      });
      return;
    }

    const member: FacultyMember = {
      id: `fac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      loginId: cleanLoginId,
      name: cleanName,
      designation: cleanDesig,
      subject: String(subject || '').trim() || undefined,
      mobile: String(mobile || '').trim() || '9816000000',
      active: true,
      createdAt: new Date().toISOString(),
    };

    state.faculty.unshift(member);
    authStore.facultyCredentials[member.id] = hashPassword(cleanPass);
    saveState(state);
    saveAuthStore(authStore);
    res.json({ ok: true, member, state });
  });

  app.patch('/api/faculty/:id/toggle', requireAdmin, (req, res) => {
    const member = state.faculty.find((f) => f.id === req.params.id);
    if (!member) {
      res.status(404).json({ ok: false, error: 'Faculty member not found.' });
      return;
    }
    member.active = !member.active;
    if (!member.active) {
      revokeFacultySessions(member.id);
    }
    saveState(state);
    res.json({ ok: true, member, state });
  });

  app.post('/api/faculty/:id/reset-password', requireAdmin, (req, res) => {
    const member = state.faculty.find((f) => f.id === req.params.id);
    if (!member) {
      res.status(404).json({ ok: false, error: 'Faculty member not found.' });
      return;
    }
    const { password } = req.body as { password?: string };
    const cleanPass = String(password || '').trim();
    if (cleanPass.length < 6) {
      res.status(400).json({
        ok: false,
        error: 'New faculty password must be at least 6 characters.',
      });
      return;
    }
    authStore.facultyCredentials[member.id] = hashPassword(cleanPass);
    saveAuthStore(authStore);
    revokeFacultySessions(member.id);
    res.json({ ok: true, state });
  });

  app.delete('/api/faculty/:id', requireAdmin, (req, res) => {
    const exists = state.faculty.some((f) => f.id === req.params.id);
    if (!exists) {
      res.status(404).json({ ok: false, error: 'Faculty member not found.' });
      return;
    }
    state.faculty = state.faculty.filter((f) => f.id !== req.params.id);
    delete authStore.facultyCredentials[req.params.id];
    revokeFacultySessions(req.params.id);
    saveState(state);
    saveAuthStore(authStore);
    res.json({ ok: true, state });
  });

  // --- PORTAL DATA & ACADEMIC / ATTENDANCE ROUTES ---
  app.get('/api/state', (_req, res) => {
    res.json(state);
  });

  app.post('/api/reset', requireAdmin, (_req, res) => {
    const preservedFaculty = state.faculty;
    state = { ...createInitialPortalState(), faculty: preservedFaculty };
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/restore', requireAdmin, (req, res) => {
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
    state = {
      ...incoming,
      faculty: Array.isArray(incoming.faculty) ? incoming.faculty : state.faculty,
    };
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

    const sess = getSession(req);
    if (!sess || sess.role !== 'TRAINEE' || sess.traineeId !== traineeId) {
      res.status(401).json({
        ok: false,
        error: 'Trainee password sign-in required to mark attendance.',
      });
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

  app.post('/api/attendance/absentee-sweep', requireAdmin, (req, res) => {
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

  app.post('/api/trainees/bulk', requireStaff, (req, res) => {
    const { trainees } = req.body as {
      trainees?: Array<Partial<Trainee> & { password?: string }>;
    };
    if (!Array.isArray(trainees) || trainees.length === 0) {
      res.status(400).json({ ok: false, error: 'Provide at least one trainee record.' });
      return;
    }

    let added = 0;
    let updated = 0;
    const issuedCredentials: Array<{
      id: string;
      rollNo: string;
      name: string;
      year: 1 | 2;
      password: string;
    }> = [];

    for (const raw of trainees) {
      if (typeof raw.password === 'string' && raw.password.trim().length > 0 && raw.password.trim().length < 6) {
        res.status(400).json({
          ok: false,
          error: `Password for ${raw.name || raw.rollNo || 'trainee'} must be at least 6 characters.`,
        });
        return;
      }
    }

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

      const providedPass =
        typeof raw.password === 'string' && raw.password.trim().length >= 6
          ? raw.password.trim()
          : '';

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
        if (providedPass) {
          authStore.traineeCredentials[existing.id] = hashPassword(providedPass);
          revokeTraineeSessions(existing.id);
          issuedCredentials.push({
            id: existing.id,
            rollNo: existing.rollNo,
            name: existing.name,
            year: existing.year,
            password: providedPass,
          });
        } else if (!authStore.traineeCredentials[existing.id]) {
          const genPass = generateTempPasswordServer();
          authStore.traineeCredentials[existing.id] = hashPassword(genPass);
          issuedCredentials.push({
            id: existing.id,
            rollNo: existing.rollNo,
            name: existing.name,
            year: existing.year,
            password: genPass,
          });
        }
        updated += 1;
      } else {
        const newId = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const traineeName = String(raw.name).trim();
        state.trainees.push({
          id: newId,
          rollNo,
          name: traineeName,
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
        const assignedPass = providedPass || generateTempPasswordServer();
        authStore.traineeCredentials[newId] = hashPassword(assignedPass);
        issuedCredentials.push({
          id: newId,
          rollNo,
          name: traineeName,
          year,
          password: assignedPass,
        });
        added += 1;
      }
    });

    saveState(state);
    saveAuthStore(authStore);
    res.json({ ok: true, added, updated, issuedCredentials, state });
  });

  app.post('/api/trainees/:id/reset-password', requireStaff, (req, res) => {
    const trainee = state.trainees.find((t) => t.id === req.params.id);
    if (!trainee) {
      res.status(404).json({ ok: false, error: 'Trainee record not found.' });
      return;
    }
    const { password } = req.body as { password?: string };
    const cleanPass = String(password || '').trim();
    if (cleanPass.length < 6) {
      res.status(400).json({
        ok: false,
        error: 'Trainee password must be at least 6 characters.',
      });
      return;
    }
    authStore.traineeCredentials[trainee.id] = hashPassword(cleanPass);
    saveAuthStore(authStore);
    revokeTraineeSessions(trainee.id);
    res.json({ ok: true, state });
  });

  app.post('/api/trainees/allocate-school', requireAdmin, (req, res) => {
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

  app.delete('/api/trainees/:id', requireAdmin, (req, res) => {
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
    delete authStore.traineeCredentials[id];
    revokeTraineeSessions(id);
    saveState(state);
    saveAuthStore(authStore);
    res.json({ ok: true, state });
  });

  app.post('/api/geofences', requireAdmin, (req, res) => {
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

  app.delete('/api/geofences/:id', requireAdmin, (req, res) => {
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

    const sess = getSession(req);
    if (!sess || sess.role !== 'TRAINEE' || sess.traineeId !== payload.traineeId) {
      res.status(401).json({
        ok: false,
        error: 'Trainee password sign-in required to submit leave applications.',
      });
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

  app.patch('/api/leaves/:id', requireAdmin, (req, res) => {
    const { id } = req.params;
    const { status } = req.body as {
      status?: 'Approved' | 'Rejected';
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

    const reviewerLabel = 'Principal / Nodal Officer (Admin)';

    leave.status = status;
    leave.reviewedBy = reviewerLabel;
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

    const sess = getSession(req);
    const isStaff = sess && (sess.role === 'ADMIN' || sess.role === 'FACULTY');
    const isAuthenticatedTraineeOwner =
      sess &&
      sess.role === 'TRAINEE' &&
      updates.every(
        (u) =>
          u.traineeId === sess.traineeId &&
          u.status === 'Submitted' &&
          (u.internalMarks === null || u.internalMarks === undefined)
      );

    if (!isStaff && !isAuthenticatedTraineeOwner) {
      res.status(401).json({
        ok: false,
        error: 'Valid sign-in required to submit or approve assignments.',
      });
      return;
    }

    const evaluatorName = isStaff
      ? sess.role === 'ADMIN'
        ? 'Principal / Nodal Officer (Admin)'
        : `${sess.name} (${sess.designation || 'Faculty'})`
      : null;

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
      const trainee = state.trainees.find((t) => t.id === u.traineeId);
      const actor = evaluatorName || trainee?.name || u.updatedBy || 'Trainee Submission';

      if (existing) {
        existing.status = u.status;
        existing.internalMarks = clampedMarks;
        if (u.remarks !== undefined) existing.remarks = u.remarks;
        existing.updatedAt = new Date().toISOString();
        existing.updatedBy = actor;
      } else {
        const rec: AssignmentRecord = {
          id: `asg-${u.traineeId}-${u.courseCode}`,
          traineeId: u.traineeId,
          courseCode: u.courseCode,
          status: u.status,
          internalMarks: clampedMarks,
          remarks: u.remarks || '',
          updatedAt: new Date().toISOString(),
          updatedBy: actor,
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
    const sess = getSession(req);
    if (!sess || sess.role !== 'TRAINEE' || sess.traineeId !== body.traineeId) {
      res.status(401).json({
        ok: false,
        error: 'Trainee password sign-in required to record internship diary logs.',
      });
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
      verifiedByFaculty: false,
    };
    state.internshipLogs.unshift(log);
    saveState(state);
    res.json({ ok: true, log, state });
  });

  app.patch('/api/internship/log/:id/verify', requireAdmin, (req, res) => {
    const log = state.internshipLogs.find((l) => l.id === req.params.id);
    if (!log) {
      res.status(404).json({ ok: false, error: 'Log not found.' });
      return;
    }
    log.verifiedByFaculty = !log.verifiedByFaculty;
    saveState(state);
    res.json({ ok: true, log, state });
  });

  app.patch('/api/internship/window', requireAdmin, (req, res) => {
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

  app.post('/api/holidays', requireAdmin, (req, res) => {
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

  app.patch('/api/holidays/:id/toggle', requireAdmin, (req, res) => {
    const hol = state.holidays.find((h) => h.id === req.params.id);
    if (!hol) {
      res.status(404).json({ ok: false, error: 'Holiday not found.' });
      return;
    }
    hol.enabled = !hol.enabled;
    saveState(state);
    res.json({ ok: true, state });
  });

  app.delete('/api/holidays/:id', requireAdmin, (req, res) => {
    state.holidays = state.holidays.filter((h) => h.id !== req.params.id);
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/sms/config', requireAdmin, (req, res) => {
    state.smsConfig = { ...state.smsConfig, ...req.body };
    saveState(state);
    res.json({ ok: true, state });
  });

  app.post('/api/sms/test', requireAdmin, (req, res) => {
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
