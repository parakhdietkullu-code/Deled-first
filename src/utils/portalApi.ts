import { createInitialPortalState } from '../data/seedData.ts';
import type {
  AssignmentRecord,
  AssignmentStatus,
  AttendanceRecord,
  AuthStatus,
  FacultyMember,
  FacultySession,
  GeofenceLocation,
  HolidayItem,
  InternshipLog,
  LeaveRequest,
  PortalState,
  SmsLog,
  Trainee,
  TraineeSession,
} from '../types.ts';
import {
  evaluateTimeWindow,
  formatMinutesTo12h,
  getActiveTargetForTrainee,
  getHolidayForDate,
  haversineDistanceMeters,
} from './attendanceUtils.ts';

const STORAGE_KEY = 'diet_kullu_portal_state_v5';
const STATIC_AUTH_KEY = 'diet_kullu_static_auth_v1';

interface StaticAuthStore {
  adminPasswordHash?: string;
  traineeTabPasswordHash?: string;
  facultyCredentials: Record<string, string>;
  traineeCredentials: Record<string, string>;
}

// Active session tokens are kept strictly in JavaScript memory (never localStorage/sessionStorage).
let adminToken: string | null = null;
let facultyToken: string | null = null;
let traineeToken: string | null = null;
let traineeTabToken: string | null = null;

function generateTempPasswordLocal(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(8);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join('');
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPasswordLocal(password: string): Promise<string> {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const salt = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  const digest = await sha256Hex(`${salt}:${password}`);
  return `${salt}:${digest}`;
}

async function verifyPasswordLocal(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const digest = await sha256Hex(`${parts[0]}:${password}`);
  return digest === parts[1];
}

function loadStaticAuth(): StaticAuthStore {
  try {
    const raw = localStorage.getItem(STATIC_AUTH_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StaticAuthStore>;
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
  } catch {
    // ignore storage errors
  }
  return { facultyCredentials: {}, traineeCredentials: {} };
}

function saveStaticAuth(store: StaticAuthStore): void {
  try {
    localStorage.setItem(STATIC_AUTH_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

function loadLocalState(): PortalState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PortalState;
      if (parsed && Array.isArray(parsed.trainees) && Array.isArray(parsed.courses)) {
        if (!Array.isArray(parsed.faculty)) {
          parsed.faculty = [];
        }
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

function resolveAuthToken(
  authScope?: 'ADMIN' | 'FACULTY' | 'STAFF' | 'TRAINEE' | 'TRAINEE_TAB'
): string | null {
  if (authScope === 'ADMIN') return adminToken;
  if (authScope === 'FACULTY') return facultyToken;
  if (authScope === 'STAFF') return facultyToken || adminToken;
  if (authScope === 'TRAINEE') return traineeToken;
  if (authScope === 'TRAINEE_TAB') return traineeTabToken;
  return null;
}

async function tryServer<T>(
  url: string,
  options?: RequestInit,
  authScope?: 'ADMIN' | 'FACULTY' | 'STAFF' | 'TRAINEE' | 'TRAINEE_TAB'
): Promise<{ handled: boolean; ok: boolean; status: number; data: T | null }> {
  if (hasApiServer === false) {
    return { handled: false, ok: false, status: 0, data: null };
  }
  try {
    const token = resolveAuthToken(authScope);
    const headers = new Headers(options?.headers || {});
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    const res = await fetch(url, { ...options, headers });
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

// --- AUTHENTICATION & ACCESS CONTROL API ---

export async function apiGetAuthStatus(): Promise<AuthStatus> {
  const srv = await tryServer<AuthStatus>('/api/auth/status');
  if (srv.handled && srv.ok && srv.data) {
    return srv.data;
  }
  const auth = loadStaticAuth();
  const state = loadLocalState();
  return {
    adminConfigured: Boolean(auth.adminPasswordHash),
    adminEnvLocked: false,
    traineeTabConfigured: Boolean(auth.traineeTabPasswordHash),
    traineeTabEnvLocked: false,
    facultyCount: state.faculty.length,
  };
}

export async function apiAdminSetup(password: string): Promise<{
  ok: boolean;
  error?: string;
  adminConfigured?: boolean;
  adminEnvLocked?: boolean;
}> {
  const clean = password.trim();
  if (clean.length < 6) {
    return { ok: false, error: 'Admin password must be at least 6 characters.' };
  }

  const srv = await tryServer<{
    ok: boolean;
    token?: string;
    error?: string;
    adminConfigured?: boolean;
    adminEnvLocked?: boolean;
  }>('/api/auth/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: clean }),
  });

  if (srv.handled && srv.data) {
    if (srv.ok && srv.data.token) {
      adminToken = srv.data.token;
    }
    return srv.data;
  }

  const auth = loadStaticAuth();
  if (auth.adminPasswordHash) {
    return {
      ok: false,
      error: 'Admin password is already configured. Please unlock using your password.',
    };
  }
  auth.adminPasswordHash = await hashPasswordLocal(clean);
  saveStaticAuth(auth);
  adminToken = 'static-admin-session';
  return { ok: true, adminConfigured: true, adminEnvLocked: false };
}

export async function apiAdminLogin(password: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const clean = password.trim();
  if (!clean) {
    return { ok: false, error: 'Enter your Admin password.' };
  }

  const srv = await tryServer<{ ok: boolean; token?: string; error?: string }>(
    '/api/auth/admin/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: clean }),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.ok && srv.data.token) {
      adminToken = srv.data.token;
    }
    return { ok: srv.ok && srv.data.ok, error: srv.data.error };
  }

  const auth = loadStaticAuth();
  if (!auth.adminPasswordHash) {
    return {
      ok: false,
      error: 'Admin password is not configured yet. Complete first-run setup first.',
    };
  }
  const valid = await verifyPasswordLocal(clean, auth.adminPasswordHash);
  if (!valid) {
    return { ok: false, error: 'Incorrect Admin password.' };
  }
  adminToken = 'static-admin-session';
  return { ok: true };
}

export async function apiAdminChangePassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  if (newPassword.trim().length < 6) {
    return { ok: false, error: 'New Admin password must be at least 6 characters.' };
  }
  const srv = await tryServer<{ ok: boolean; error?: string }>(
    '/api/auth/admin/change-password',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: currentPassword.trim(),
        newPassword: newPassword.trim(),
      }),
    },
    'ADMIN'
  );
  if (srv.handled && srv.data) {
    return srv.data;
  }

  if (!adminToken) {
    return { ok: false, error: 'Admin password unlock required.' };
  }
  const auth = loadStaticAuth();
  if (
    !auth.adminPasswordHash ||
    !(await verifyPasswordLocal(currentPassword.trim(), auth.adminPasswordHash))
  ) {
    return { ok: false, error: 'Current Admin password is incorrect.' };
  }
  auth.adminPasswordHash = await hashPasswordLocal(newPassword.trim());
  saveStaticAuth(auth);
  return { ok: true };
}

export async function apiFacultyLogin(
  loginId: string,
  password: string
): Promise<{ ok: boolean; error?: string; faculty?: FacultySession }> {
  const cleanId = loginId.trim();
  if (!cleanId || !password) {
    return {
      ok: false,
      error: 'Enter both Faculty Login ID and Password issued by Admin.',
    };
  }

  const srv = await tryServer<{
    ok: boolean;
    token?: string;
    error?: string;
    faculty?: FacultySession;
  }>('/api/auth/faculty/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ loginId: cleanId, password }),
  });
  if (srv.handled && srv.data) {
    if (srv.ok && srv.data.token) {
      facultyToken = srv.data.token;
    }
    return {
      ok: Boolean(srv.ok && srv.data.ok),
      error: srv.data.error,
      faculty: srv.data.faculty,
    };
  }

  const state = loadLocalState();
  const auth = loadStaticAuth();
  const member = state.faculty.find(
    (f) => f.loginId.toLowerCase() === cleanId.toLowerCase()
  );
  const storedHash = member ? auth.facultyCredentials[member.id] : undefined;
  if (!member || !storedHash || !(await verifyPasswordLocal(password, storedHash))) {
    return { ok: false, error: 'Invalid Faculty Login ID or Password.' };
  }
  if (!member.active) {
    return {
      ok: false,
      error: 'This Faculty account is currently suspended. Contact Admin.',
    };
  }
  facultyToken = 'static-faculty-session';
  return {
    ok: true,
    faculty: {
      id: member.id,
      loginId: member.loginId,
      name: member.name,
      designation: member.designation,
    },
  };
}

export async function apiTraineeTabSetup(password: string): Promise<{
  ok: boolean;
  error?: string;
  traineeTabConfigured?: boolean;
  traineeTabEnvLocked?: boolean;
}> {
  const clean = password.trim();
  if (clean.length < 6) {
    return {
      ok: false,
      error: 'Trainees tab lock password must be at least 6 characters.',
    };
  }

  const srv = await tryServer<{
    ok: boolean;
    token?: string;
    error?: string;
    traineeTabConfigured?: boolean;
    traineeTabEnvLocked?: boolean;
  }>('/api/auth/trainee-tab/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: clean }),
  });

  if (srv.handled && srv.data) {
    if (srv.ok && srv.data.token) {
      traineeTabToken = srv.data.token;
    }
    return srv.data;
  }

  const auth = loadStaticAuth();
  if (auth.traineeTabPasswordHash) {
    return {
      ok: false,
      error: 'Trainees tab lock password is already configured. Please unlock using your password.',
    };
  }
  auth.traineeTabPasswordHash = await hashPasswordLocal(clean);
  saveStaticAuth(auth);
  traineeTabToken = 'static-trainee-tab-session';
  return { ok: true, traineeTabConfigured: true, traineeTabEnvLocked: false };
}

export async function apiTraineeTabLogin(password: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const clean = password.trim();
  if (!clean) {
    return { ok: false, error: 'Enter the Trainees tab lock password.' };
  }

  const srv = await tryServer<{ ok: boolean; token?: string; error?: string }>(
    '/api/auth/trainee-tab/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: clean }),
    }
  );
  if (srv.handled && srv.data) {
    if (srv.ok && srv.data.token) {
      traineeTabToken = srv.data.token;
    }
    return { ok: Boolean(srv.ok && srv.data.ok), error: srv.data.error };
  }

  const auth = loadStaticAuth();
  if (!auth.traineeTabPasswordHash) {
    return {
      ok: false,
      error: 'Trainees tab lock password is not configured yet.',
    };
  }
  const valid = await verifyPasswordLocal(clean, auth.traineeTabPasswordHash);
  if (!valid) {
    return { ok: false, error: 'Incorrect Trainees tab lock password.' };
  }
  traineeTabToken = 'static-trainee-tab-session';
  return { ok: true };
}

export async function apiTraineeTabSetPassword(
  newPassword: string,
  actorRole: 'ADMIN' | 'FACULTY' = 'ADMIN'
): Promise<{ ok: boolean; error?: string }> {
  const clean = newPassword.trim();
  if (clean.length < 6) {
    return {
      ok: false,
      error: 'Trainees tab lock password must be at least 6 characters.',
    };
  }

  const srv = await tryServer<{ ok: boolean; error?: string }>(
    '/api/auth/trainee-tab/set-password',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword: clean }),
    },
    actorRole
  );
  if (srv.handled && srv.data) {
    if (srv.ok) {
      traineeTabToken = null;
    }
    return srv.data;
  }

  if (actorRole === 'ADMIN' ? !adminToken : !facultyToken) {
    return { ok: false, error: 'Admin or registered Teacher sign-in required.' };
  }
  const auth = loadStaticAuth();
  auth.traineeTabPasswordHash = await hashPasswordLocal(clean);
  saveStaticAuth(auth);
  traineeTabToken = null;
  return { ok: true };
}

export async function apiTraineeLogin(
  rollNo: string,
  password: string,
  year?: 1 | 2
): Promise<{ ok: boolean; error?: string; trainee?: TraineeSession }> {
  const cleanRoll = rollNo.trim();
  if (!cleanRoll || !password) {
    return {
      ok: false,
      error: 'Enter both Trainee Roll No. and Password issued by your Teacher.',
    };
  }

  const srv = await tryServer<{
    ok: boolean;
    token?: string;
    error?: string;
    trainee?: TraineeSession;
  }>(
    '/api/auth/trainee/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rollNo: cleanRoll, password, year }),
    },
    'TRAINEE_TAB'
  );
  if (srv.handled && srv.data) {
    if (srv.ok && srv.data.token) {
      traineeToken = srv.data.token;
    }
    return {
      ok: Boolean(srv.ok && srv.data.ok),
      error: srv.data.error,
      trainee: srv.data.trainee,
    };
  }

  const state = loadLocalState();
  const auth = loadStaticAuth();
  if (auth.traineeTabPasswordHash && !traineeTabToken) {
    return {
      ok: false,
      error: 'Unlock the Trainees tab lock password first before signing in.',
    };
  }
  const member = state.trainees.find(
    (t) => t.rollNo.toLowerCase() === cleanRoll.toLowerCase()
  );
  const storedHash = member ? auth.traineeCredentials[member.id] : undefined;
  if (!member || !storedHash || !(await verifyPasswordLocal(password, storedHash))) {
    return { ok: false, error: 'Invalid Trainee Roll No. or Password.' };
  }
  if ((year === 1 || year === 2) && member.year !== year) {
    return {
      ok: false,
      error: `Roll No. ${member.rollNo} belongs to D.El.Ed. Part ${member.year}. Please switch to Trainee – Part ${member.year}.`,
    };
  }
  traineeToken = 'static-trainee-session';
  return {
    ok: true,
    trainee: {
      id: member.id,
      rollNo: member.rollNo,
      name: member.name,
      year: member.year,
    },
  };
}

export async function apiLogout(
  role: 'ADMIN' | 'FACULTY' | 'TRAINEE' | 'TRAINEE_TAB'
): Promise<void> {
  await tryServer<{ ok: boolean }>(
    '/api/auth/logout',
    { method: 'POST' },
    role
  );
  if (role === 'ADMIN') {
    adminToken = null;
  } else if (role === 'FACULTY') {
    facultyToken = null;
  } else if (role === 'TRAINEE_TAB') {
    traineeTabToken = null;
  } else {
    traineeToken = null;
  }
}

// --- ADMIN FACULTY REGISTRATION & CREDENTIAL MANAGEMENT ---

export async function apiCreateFaculty(payload: {
  loginId: string;
  name: string;
  designation: string;
  subject?: string;
  mobile: string;
  password: string;
}): Promise<{ ok: boolean; error?: string; member?: FacultyMember; state: PortalState }> {
  const srv = await tryServer<{
    ok: boolean;
    error?: string;
    member?: FacultyMember;
    state: PortalState;
  }>(
    '/api/faculty',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  if (!adminToken) {
    return { ok: false, error: 'Admin password unlock required.', state };
  }
  const cleanLoginId = payload.loginId.trim();
  const cleanName = payload.name.trim();
  const cleanPass = payload.password.trim();
  if (cleanLoginId.length < 3 || !cleanName || cleanPass.length < 6) {
    return {
      ok: false,
      error:
        'Teacher Name, Login ID (min 3 characters), and Password (min 6 characters) are required.',
      state,
    };
  }
  if (state.faculty.some((f) => f.loginId.toLowerCase() === cleanLoginId.toLowerCase())) {
    return {
      ok: false,
      error: `Login ID "${cleanLoginId}" is already assigned to another faculty member.`,
      state,
    };
  }

  const member: FacultyMember = {
    id: `fac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    loginId: cleanLoginId,
    name: cleanName,
    designation: payload.designation.trim() || 'Lecturer',
    subject: payload.subject?.trim() || undefined,
    mobile: payload.mobile.trim() || '9816000000',
    active: true,
    createdAt: new Date().toISOString(),
  };

  state.faculty.unshift(member);
  saveLocalState(state);

  const auth = loadStaticAuth();
  auth.facultyCredentials[member.id] = await hashPasswordLocal(cleanPass);
  saveStaticAuth(auth);

  return { ok: true, member, state };
}

export async function apiToggleFacultyActive(id: string): Promise<{
  ok: boolean;
  error?: string;
  member?: FacultyMember;
  state: PortalState;
}> {
  const srv = await tryServer<{
    ok: boolean;
    error?: string;
    member?: FacultyMember;
    state: PortalState;
  }>(`/api/faculty/${id}/toggle`, { method: 'PATCH' }, 'ADMIN');
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  if (!adminToken) {
    return { ok: false, error: 'Admin password unlock required.', state };
  }
  const member = state.faculty.find((f) => f.id === id);
  if (!member) {
    return { ok: false, error: 'Faculty member not found.', state };
  }
  member.active = !member.active;
  saveLocalState(state);
  return { ok: true, member, state };
}

export async function apiResetFacultyPassword(
  id: string,
  password: string
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{
    ok: boolean;
    error?: string;
    state: PortalState;
  }>(
    `/api/faculty/${id}/reset-password`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    },
    'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  if (!adminToken) {
    return { ok: false, error: 'Admin password unlock required.', state };
  }
  const member = state.faculty.find((f) => f.id === id);
  if (!member) {
    return { ok: false, error: 'Faculty member not found.', state };
  }
  if (password.trim().length < 6) {
    return { ok: false, error: 'New faculty password must be at least 6 characters.', state };
  }
  const auth = loadStaticAuth();
  auth.facultyCredentials[member.id] = await hashPasswordLocal(password.trim());
  saveStaticAuth(auth);
  return { ok: true, state };
}

export async function apiDeleteFaculty(id: string): Promise<{
  ok: boolean;
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/faculty/${id}`,
    { method: 'DELETE' },
    'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  if (!adminToken) {
    return { ok: false, error: 'Admin password unlock required.', state };
  }
  state.faculty = state.faculty.filter((f) => f.id !== id);
  saveLocalState(state);
  const auth = loadStaticAuth();
  delete auth.facultyCredentials[id];
  saveStaticAuth(auth);
  return { ok: true, state };
}

// --- PORTAL STATE & OPERATIONS ---

export async function apiFetchState(): Promise<PortalState> {
  const srv = await tryServer<PortalState>('/api/state');
  if (srv.handled && srv.ok && srv.data) {
    if (!Array.isArray(srv.data.faculty)) {
      srv.data.faculty = [];
    }
    saveLocalState(srv.data);
    return srv.data;
  }
  return loadLocalState();
}

export async function apiResetState(): Promise<{
  ok: boolean;
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/reset',
    { method: 'POST' },
    'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const current = loadLocalState();
  const seed = { ...createInitialPortalState(), faculty: current.faculty };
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
    },
    'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const current = loadLocalState();
  const normalized: PortalState = {
    ...nextState,
    faculty: Array.isArray(nextState.faculty) ? nextState.faculty : current.faculty,
  };
  saveLocalState(normalized);
  return { ok: true, state: normalized };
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
  }>(
    '/api/attendance/mark',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'TRAINEE'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  // Static-host localStorage fallback
  const state = loadLocalState();
  if (!traineeToken) {
    return {
      ok: false,
      error: 'Trainee password sign-in required to mark attendance.',
      state,
    };
  }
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
    return {
      ok: false,
      error: `Attendance locked: ${holidayCheck.reason}.`,
      distanceMeters,
      state,
    };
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
  error?: string;
  triggeredCount: number;
  state: PortalState;
}> {
  const srv = await tryServer<{
    ok: boolean;
    error?: string;
    triggeredCount: number;
    state: PortalState;
  }>(
    '/api/attendance/absentee-sweep',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date }),
    },
    'ADMIN'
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
      (l) =>
        l.traineeId === tr.id &&
        l.status === 'Approved' &&
        date >= l.startDate &&
        date <= l.endDate
    );
    if (approvedLeave) return;
    const existing = state.attendance.find((a) => a.traineeId === tr.id && a.date === date);
    if (existing?.checkInTime) return;
    const { mode, target } = getActiveTargetForTrainee(
      tr,
      date,
      state.geofences,
      state.internshipWindows
    );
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

export async function apiBulkTrainees(
  trainees: Array<Partial<Trainee> & { password?: string }>,
  actorRole: 'ADMIN' | 'FACULTY' | 'STAFF' = 'STAFF'
): Promise<{
  ok: boolean;
  error?: string;
  added: number;
  updated: number;
  issuedCredentials?: Array<{
    id: string;
    rollNo: string;
    name: string;
    year: 1 | 2;
    password: string;
  }>;
  state: PortalState;
}> {
  const srv = await tryServer<{
    ok: boolean;
    error?: string;
    added: number;
    updated: number;
    issuedCredentials?: Array<{
      id: string;
      rollNo: string;
      name: string;
      year: 1 | 2;
      password: string;
    }>;
    state: PortalState;
  }>(
    '/api/trainees/bulk',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trainees }),
    },
    actorRole
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  if (!adminToken && !facultyToken) {
    return {
      ok: false,
      error: 'Faculty or Admin sign-in required to enroll trainees.',
      added: 0,
      updated: 0,
      state,
    };
  }

  for (const raw of trainees) {
    if (
      typeof raw.password === 'string' &&
      raw.password.trim().length > 0 &&
      raw.password.trim().length < 6
    ) {
      return {
        ok: false,
        error: `Password for ${raw.name || raw.rollNo || 'trainee'} must be at least 6 characters.`,
        added: 0,
        updated: 0,
        state,
      };
    }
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
  const auth = loadStaticAuth();

  for (const raw of trainees) {
    if (!raw.rollNo || !raw.name) continue;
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
        auth.traineeCredentials[existing.id] = await hashPasswordLocal(providedPass);
        issuedCredentials.push({
          id: existing.id,
          rollNo: existing.rollNo,
          name: existing.name,
          year: existing.year,
          password: providedPass,
        });
      } else if (!auth.traineeCredentials[existing.id]) {
        const genPass = generateTempPasswordLocal();
        auth.traineeCredentials[existing.id] = await hashPasswordLocal(genPass);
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
      const assignedPass = providedPass || generateTempPasswordLocal();
      auth.traineeCredentials[newId] = await hashPasswordLocal(assignedPass);
      issuedCredentials.push({
        id: newId,
        rollNo,
        name: traineeName,
        year,
        password: assignedPass,
      });
      added += 1;
    }
  }
  saveLocalState(state);
  saveStaticAuth(auth);
  return { ok: true, added, updated, issuedCredentials, state };
}

export async function apiResetTraineePassword(
  id: string,
  password: string,
  actorRole: 'ADMIN' | 'FACULTY' | 'STAFF' = 'STAFF'
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/trainees/${id}/reset-password`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    },
    actorRole
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }

  const state = loadLocalState();
  if (!adminToken && !facultyToken) {
    return {
      ok: false,
      error: 'Faculty or Admin sign-in required to reset trainee password.',
      state,
    };
  }
  const trainee = state.trainees.find((t) => t.id === id);
  if (!trainee) {
    return { ok: false, error: 'Trainee record not found.', state };
  }
  const cleanPass = password.trim();
  if (cleanPass.length < 6) {
    return { ok: false, error: 'Trainee password must be at least 6 characters.', state };
  }
  const auth = loadStaticAuth();
  auth.traineeCredentials[trainee.id] = await hashPasswordLocal(cleanPass);
  saveStaticAuth(auth);
  return { ok: true, state };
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
  }>(
    '/api/trainees/allocate-school',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'ADMIN'
  );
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
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/trainees/${id}`,
    { method: 'DELETE' },
    'ADMIN'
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
  const auth = loadStaticAuth();
  delete auth.traineeCredentials[id];
  saveStaticAuth(auth);
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiSaveGeofence(loc: Partial<GeofenceLocation>): Promise<{
  ok: boolean;
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/geofences',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(loc),
    },
    'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const existing = loc.id ? state.geofences.find((g) => g.id === loc.id) : null;
  if (
    existing &&
    loc.name &&
    typeof loc.lat === 'number' &&
    typeof loc.lng === 'number' &&
    typeof loc.radiusMeters === 'number'
  ) {
    existing.name = loc.name;
    existing.lat = loc.lat;
    existing.lng = loc.lng;
    existing.radiusMeters = loc.radiusMeters;
  } else if (
    loc.name &&
    typeof loc.lat === 'number' &&
    typeof loc.lng === 'number' &&
    typeof loc.radiusMeters === 'number'
  ) {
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
    { method: 'DELETE' },
    'ADMIN'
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
    },
    'TRAINEE'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  if (!traineeToken) {
    return {
      ok: false,
      error: 'Trainee password sign-in required to submit leave applications.',
      state,
    };
  }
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
  reviewedBy: string,
  actorRole: 'ADMIN' | 'FACULTY' | 'STAFF' = 'ADMIN'
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/leaves/${id}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, reviewedBy }),
    },
    actorRole === 'ADMIN' ? 'ADMIN' : 'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  if (!adminToken) {
    return {
      ok: false,
      error: 'Admin password unlock required to approve or reject leaves.',
      state,
    };
  }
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
  }>,
  actorRole?: 'ADMIN' | 'FACULTY' | 'TRAINEE'
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/assignments/bulk',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    },
    actorRole
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  const requiresStaffApproval = updates.some(
    (u) => u.status !== 'Submitted' || (u.internalMarks !== null && u.internalMarks !== undefined)
  );
  if (requiresStaffApproval && !adminToken && !facultyToken) {
    return {
      ok: false,
      error: 'Admin or registered Faculty sign-in required to approve or grade assignments.',
      state,
    };
  }
  if (!requiresStaffApproval && !adminToken && !facultyToken && !traineeToken) {
    return {
      ok: false,
      error: 'Trainee password sign-in required to submit assignments.',
      state,
    };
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
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiSubmitInternshipLog(
  payload: Partial<InternshipLog>
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/internship/log',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'TRAINEE'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  if (!traineeToken) {
    return {
      ok: false,
      error: 'Trainee password sign-in required to record internship diary logs.',
      state,
    };
  }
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

export async function apiToggleVerifyInternshipLog(
  id: string,
  actorRole: 'ADMIN' | 'FACULTY' | 'STAFF' = 'ADMIN'
): Promise<{
  ok: boolean;
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/internship/log/${id}/verify`,
    { method: 'PATCH' },
    actorRole === 'ADMIN' ? 'ADMIN' : 'ADMIN'
  );
  if (srv.handled && srv.data) {
    if (srv.data.state) saveLocalState(srv.data.state);
    return srv.data;
  }
  const state = loadLocalState();
  if (!adminToken) {
    return {
      ok: false,
      error: 'Admin password unlock required to verify internship diaries.',
      state,
    };
  }
  const log = state.internshipLogs.find((l) => l.id === id);
  if (log) log.verifiedByFaculty = !log.verifiedByFaculty;
  saveLocalState(state);
  return { ok: true, state };
}

export async function apiToggleInternshipWindow(
  year: 1 | 2,
  active: boolean
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/internship/window',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, active }),
    },
    'ADMIN'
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
    },
    'ADMIN'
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
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/holidays/${id}/toggle`,
    { method: 'PATCH' },
    'ADMIN'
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
  error?: string;
  state: PortalState;
}> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    `/api/holidays/${id}`,
    { method: 'DELETE' },
    'ADMIN'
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
): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/sms/config',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    },
    'ADMIN'
  );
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
}): Promise<{ ok: boolean; error?: string; state: PortalState }> {
  const srv = await tryServer<{ ok: boolean; error?: string; state: PortalState }>(
    '/api/sms/test',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    'ADMIN'
  );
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
