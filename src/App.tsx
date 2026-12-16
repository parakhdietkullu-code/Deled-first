import React, { useEffect, useState } from 'react';
import {
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  HelpCircle,
  KeyRound,
  Lock,
  MessageCircle,
  Phone,
  Shield,
  UserCheck,
} from 'lucide-react';
import type {
  AuthStatus,
  FacultySession,
  PortalState,
  TraineeSession,
  UserRole,
} from './types.ts';
import { TraineePortal } from './components/TraineePortal.tsx';
import { FacultyPortal } from './components/FacultyPortal.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';
import { HelpSupportSection } from './components/HelpSupportSection.tsx';
import {
  apiAdminLogin,
  apiAdminSetup,
  apiFacultyLogin,
  apiFetchState,
  apiGetAuthStatus,
  apiLogout,
  apiTraineeLogin,
  apiTraineeTabLogin,
  apiTraineeTabSetup,
} from './utils/portalApi.ts';

export default function App() {
  const [state, setState] = useState<PortalState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>('ADMIN');

  // Authentication & portal lock state (kept in memory only)
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    adminConfigured: false,
    adminEnvLocked: false,
    traineeTabConfigured: false,
    traineeTabEnvLocked: false,
    facultyCount: 0,
  });
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [facultySession, setFacultySession] = useState<FacultySession | null>(null);
  const [traineeTabUnlocked, setTraineeTabUnlocked] = useState(false);
  const [traineeSession, setTraineeSession] = useState<TraineeSession | null>(null);

  // Admin lock / first-run setup form
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminConfirmInput, setAdminConfirmInput] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState<string | null>(null);
  const [adminAuthBusy, setAdminAuthBusy] = useState(false);

  // Trainees tab lock / first-run setup form
  const [trTabPasswordInput, setTrTabPasswordInput] = useState('');
  const [trTabConfirmInput, setTrTabConfirmInput] = useState('');
  const [showTrTabPass, setShowTrTabPass] = useState(false);
  const [trTabAuthError, setTrTabAuthError] = useState<string | null>(null);
  const [trTabAuthBusy, setTrTabAuthBusy] = useState(false);

  // Faculty login form
  const [facLoginIdInput, setFacLoginIdInput] = useState('');
  const [facPasswordInput, setFacPasswordInput] = useState('');
  const [showFacLoginPass, setShowFacLoginPass] = useState(false);
  const [facAuthError, setFacAuthError] = useState<string | null>(null);
  const [facAuthBusy, setFacAuthBusy] = useState(false);

  // Trainee login form (Roll No. + Teacher-issued Password)
  const [trRollInput, setTrRollInput] = useState('');
  const [trPassInput, setTrPassInput] = useState('');
  const [showTrPass, setShowTrPass] = useState(false);
  const [trAuthError, setTrAuthError] = useState<string | null>(null);
  const [trAuthBusy, setTrAuthBusy] = useState(false);

  // Per-role sub-section state so top-bar nav links route cleanly
  const [showHelpTab, setShowHelpTab] = useState(false);
  const [traineeSection, setTraineeSection] = useState('checkin');
  const [facultySection, setFacultySection] = useState('overview');
  const [adminSection, setAdminSection] = useState('analytics');

  const [campusImgError, setCampusImgError] = useState(false);
  const [emblemImgError, setEmblemImgError] = useState(false);

  const refreshAuthStatus = async () => {
    try {
      const auth = await apiGetAuthStatus();
      setAuthStatus(auth);
    } catch {
      // ignore transient status errors
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([apiFetchState(), apiGetAuthStatus()])
      .then(([data, auth]) => {
        if (active) {
          setState(data);
          setAuthStatus(auth);
          if (data.trainees.length === 0) {
            setRole('ADMIN');
            setAdminSection('roster');
          }
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to initialize portal data');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRoleSwitch = (nextRole: UserRole) => {
    setRole(nextRole);
    setShowHelpTab(false);
    setAdminAuthError(null);
    setFacAuthError(null);
    setTrAuthError(null);
    setTrTabAuthError(null);
  };

  const handleAdminSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAuthError(null);
    if (adminPasswordInput.trim().length < 6) {
      setAdminAuthError('Admin password must be at least 6 characters.');
      return;
    }
    if (adminPasswordInput.trim() !== adminConfirmInput.trim()) {
      setAdminAuthError('Passwords do not match.');
      return;
    }
    setAdminAuthBusy(true);
    const res = await apiAdminSetup(adminPasswordInput);
    setAdminAuthBusy(false);
    if (res.ok) {
      setAdminPasswordInput('');
      setAdminConfirmInput('');
      setAdminUnlocked(true);
      await refreshAuthStatus();
    } else {
      setAdminAuthError(res.error || 'Could not configure Admin password.');
    }
  };

  const handleAdminUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAuthError(null);
    setAdminAuthBusy(true);
    const res = await apiAdminLogin(adminPasswordInput);
    setAdminAuthBusy(false);
    if (res.ok) {
      setAdminPasswordInput('');
      setAdminUnlocked(true);
    } else {
      setAdminAuthError(res.error || 'Incorrect Admin password.');
    }
  };

  const handleLockAdmin = async () => {
    await apiLogout('ADMIN');
    setAdminUnlocked(false);
    setAdminPasswordInput('');
    setAdminAuthError(null);
  };

  const handleFacultyLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFacAuthError(null);
    setFacAuthBusy(true);
    const res = await apiFacultyLogin(facLoginIdInput, facPasswordInput);
    setFacAuthBusy(false);
    if (res.ok && res.faculty) {
      setFacultySession(res.faculty);
      setFacPasswordInput('');
    } else {
      setFacAuthError(res.error || 'Invalid Faculty Login ID or Password.');
    }
  };

  const handleLogoutFaculty = async () => {
    await apiLogout('FACULTY');
    setFacultySession(null);
    setFacPasswordInput('');
    setFacAuthError(null);
  };

  const handleTraineeTabSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrTabAuthError(null);
    if (trTabPasswordInput.trim().length < 6) {
      setTrTabAuthError('Trainees tab lock password must be at least 6 characters.');
      return;
    }
    if (trTabPasswordInput.trim() !== trTabConfirmInput.trim()) {
      setTrTabAuthError('Passwords do not match.');
      return;
    }
    setTrTabAuthBusy(true);
    const res = await apiTraineeTabSetup(trTabPasswordInput);
    setTrTabAuthBusy(false);
    if (res.ok) {
      setTrTabPasswordInput('');
      setTrTabConfirmInput('');
      setTraineeTabUnlocked(true);
      await refreshAuthStatus();
    } else {
      setTrTabAuthError(res.error || 'Could not configure Trainees tab lock password.');
    }
  };

  const handleTraineeTabUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrTabAuthError(null);
    setTrTabAuthBusy(true);
    const res = await apiTraineeTabLogin(trTabPasswordInput);
    setTrTabAuthBusy(false);
    if (res.ok) {
      setTrTabPasswordInput('');
      setTraineeTabUnlocked(true);
    } else {
      setTrTabAuthError(res.error || 'Incorrect Trainees tab lock password.');
    }
  };

  const handleLockTraineeTab = async () => {
    await apiLogout('TRAINEE_TAB');
    await apiLogout('TRAINEE');
    setTraineeTabUnlocked(false);
    setTraineeSession(null);
    setTrTabPasswordInput('');
    setTrPassInput('');
    setTrTabAuthError(null);
    setTrAuthError(null);
  };

  const handleTraineeLoginSubmit = async (e: React.FormEvent, targetYear: 1 | 2) => {
    e.preventDefault();
    setTrAuthError(null);
    setTrAuthBusy(true);
    const res = await apiTraineeLogin(trRollInput, trPassInput, targetYear);
    setTrAuthBusy(false);
    if (res.ok && res.trainee) {
      setTraineeSession(res.trainee);
      setTrPassInput('');
      setTrRollInput('');
    } else {
      setTrAuthError(res.error || 'Invalid Trainee Roll No. or Password.');
    }
  };

  const handleLogoutTrainee = async () => {
    await apiLogout('TRAINEE');
    setTraineeSession(null);
    setTrPassInput('');
    setTrAuthError(null);
  };

  const navigateQuick = (target: 'attendance' | 'academics' | 'calendar' | 'help') => {
    if (target === 'help') {
      setShowHelpTab(true);
      return;
    }
    setShowHelpTab(false);
    if (target === 'attendance') {
      if (role === 'ADMIN') setAdminSection('analytics');
      else if (role === 'FACULTY') setFacultySection('overview');
      else setTraineeSection('checkin');
    } else if (target === 'academics') {
      if (role === 'ADMIN') setAdminSection('approvals');
      else if (role === 'FACULTY') setFacultySection('assignments');
      else setTraineeSection('assignments');
    } else if (target === 'calendar') {
      if (role === 'ADMIN') setAdminSection('calendar');
      else if (role === 'FACULTY') setFacultySection('leaves');
      else setTraineeSection('history');
    }
  };

  const pendingLeavesCount = state
    ? state.leaves.filter((l) => l.status === 'Pending').length
    : 0;
  const pendingAssignmentsCount = state
    ? state.assignments.filter((a) => a.status === 'Submitted').length
    : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9] text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setShowHelpTab(false)}
            className="text-lg font-extrabold tracking-tight text-[#1B365D] whitespace-nowrap shrink-0 font-display cursor-pointer"
          >
            DIET Kullu
          </button>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigateQuick('attendance')}
              className="hover:text-[#1B365D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Attendance
            </button>
            <button
              type="button"
              onClick={() => navigateQuick('academics')}
              className="hover:text-[#1B365D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Academics
            </button>
            <button
              type="button"
              onClick={() => navigateQuick('calendar')}
              className="hover:text-[#1B365D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              2026 Calendar
            </button>
            <button
              type="button"
              onClick={() => navigateQuick('help')}
              className="hover:text-[#1B365D] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Help & Support
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setRole('ADMIN');
                setShowHelpTab(false);
                setAdminSection('reports');
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1B365D] rounded-lg hover:bg-[#122542] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Export Reports
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Institutional Masthead & Role Switcher */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-8 p-5 sm:p-6 flex flex-col justify-between gap-5">
              <div className="flex items-start gap-4">
                {!emblemImgError ? (
                  <img
                    src="/src/assets/images/diet_kullu_emblem_1797401060900.jpg"
                    alt="DIET Kullu Institutional Crest"
                    referrerPolicy="no-referrer"
                    onError={() => setEmblemImgError(true)}
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-[#1B365D] text-white flex items-center justify-center shrink-0">
                    <GraduationCap className="w-7 h-7" />
                  </div>
                )}

                <div className="space-y-1.5 min-w-0">
                  <p className="text-xs font-medium text-slate-500">
                    District Institute of Education and Training (DIET) Kullu · Jarad, Tehsil Bhunter, H.P.
                  </p>
                  <h1 className="text-xl sm:text-2xl font-bold text-[#1B365D] tracking-tight font-display [text-wrap:balance]">
                    D.El.Ed. Trainee Attendance, Internship & Academic Portal
                  </h1>
                  <p className="text-xs text-slate-600">
                    Date: <span className="font-mono font-semibold text-[#1B365D] tabular-nums">16-12-2026</span> · SCERT Solan Curriculum · Geo-Fenced Check-In (09:50–10:10 AM / 03:50–04:10 PM) · Internship Stations: May 2027
                  </p>
                </div>
              </div>

              {/* Role Switcher + Pending Queue Summary */}
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                  {(
                    [
                      {
                        id: 'ADMIN' as const,
                        label: 'Admin (Principal / Nodal)',
                        icon: Shield,
                        locked: !adminUnlocked,
                      },
                      {
                        id: 'FACULTY' as const,
                        label: 'Faculty / Lecturer',
                        icon: UserCheck,
                        locked: !facultySession,
                      },
                      {
                        id: 'TRAINEE_PART_1' as const,
                        label: 'Trainee – Part I',
                        icon: GraduationCap,
                        locked: !traineeTabUnlocked || !traineeSession || traineeSession.year !== 1,
                      },
                      {
                        id: 'TRAINEE_PART_2' as const,
                        label: 'Trainee – Part II',
                        icon: Building2,
                        locked: !traineeTabUnlocked || !traineeSession || traineeSession.year !== 2,
                      },
                    ]
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = !showHelpTab && role === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleRoleSwitch(item.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#1B365D] text-white'
                            : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {item.label}
                        {item.locked && <Lock className="w-3 h-3 opacity-75" />}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {state && (
                    <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {state.trainees.length} enrolled · {pendingLeavesCount + pendingAssignmentsCount} pending approvals
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowHelpTab((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showHelpTab
                        ? 'bg-[#1B365D] text-white border-[#1B365D]'
                        : 'bg-white text-[#1B365D] border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    {showHelpTab ? 'Back to Portal' : 'Support & Guidelines'}
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 relative min-h-[168px] lg:min-h-full bg-[#1B365D]">
              {!campusImgError ? (
                <img
                  src="/src/assets/images/diet_kullu_campus_1797401061121.jpg"
                  alt="DIET Kullu Campus in Jarad, Himachal Pradesh"
                  referrerPolicy="no-referrer"
                  onError={() => setCampusImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-6 text-white text-center">
                  <p className="text-sm font-semibold">DIET Kullu · Jarad, Bhunter, H.P.</p>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#0F2342]/90 via-[#0F2342]/30 to-transparent flex items-end p-4">
                <p className="text-xs text-white font-medium">
                  Jarad Campus · Tehsil Bhunter · District Kullu (H.P.)
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Persistent Institutional Helpdesk Contact Strip */}
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
          <p className="text-slate-700">
            For any technical or academic query, contact:{' '}
            <span className="font-semibold text-[#1B365D]">
              Sh. Ajeet Bodh, Lecturer in English, DIET Kullu
            </span>{' '}
            · Mobile / WhatsApp:{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              +91-9805170709
            </span>
          </p>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href="tel:+919805170709"
              className="inline-flex items-center gap-1 font-semibold text-[#1B365D] hover:underline whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              Call
            </a>
            <span aria-hidden="true" className="text-slate-300">|</span>
            <a
              href="https://wa.me/919805170709"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          </div>
        </div>

        {/* Active Portal View */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-[#1B365D]">
              Loading DIET Kullu Academic & Attendance Records...
            </p>
            <p className="text-xs text-slate-500">
              Synchronizing geofences, 2026 HP holiday calendar, and SCERT Solan curriculum
            </p>
          </div>
        ) : error || !state ? (
          <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-red-700">
              {error || 'Unable to load portal data.'}
            </p>
          </div>
        ) : showHelpTab ? (
          <HelpSupportSection />
        ) : role === 'ADMIN' && !adminUnlocked ? (
          <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#1B365D] text-white flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#1B365D]">
                  {authStatus.adminConfigured
                    ? 'Admin Portal Locked — Password Required'
                    : 'First-Time Admin Security Setup'}
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  {authStatus.adminConfigured
                    ? 'Enter the Principal / Nodal Officer Admin password to unlock trainee roster, approvals, school allocation, and teacher credential issuance.'
                    : 'Set the Principal / Nodal Officer Admin password now to lock and protect the Admin Command Portal.'}
                </p>
              </div>
            </div>

            {!authStatus.adminConfigured ? (
              <form onSubmit={handleAdminSetupSubmit} className="space-y-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Create Admin Password (min 6 characters)
                  </label>
                  <div className="relative">
                    <input
                      required
                      minLength={6}
                      type={showAdminPass ? 'text' : 'password'}
                      value={adminPasswordInput}
                      onChange={(e) => setAdminPasswordInput(e.target.value)}
                      placeholder="Enter new Admin password..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-9 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((p) => !p)}
                      aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <label className="block text-xs font-medium text-slate-700">
                  Confirm Admin Password
                  <input
                    required
                    minLength={6}
                    type={showAdminPass ? 'text' : 'password'}
                    value={adminConfirmInput}
                    onChange={(e) => setAdminConfirmInput(e.target.value)}
                    placeholder="Re-enter Admin password..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs"
                  />
                </label>

                {adminAuthError && (
                  <p className="text-xs font-medium text-red-700">{adminAuthError}</p>
                )}

                <button
                  type="submit"
                  disabled={adminAuthBusy}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
                >
                  {adminAuthBusy ? 'Configuring Lock...' : 'Set Admin Password & Unlock Portal'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAdminUnlockSubmit} className="space-y-4">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    Admin Password
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showAdminPass ? 'text' : 'password'}
                      value={adminPasswordInput}
                      onChange={(e) => setAdminPasswordInput(e.target.value)}
                      placeholder="Enter Admin unlock password..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-9 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPass((p) => !p)}
                      aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {authStatus.adminEnvLocked && (
                  <p className="text-[11px] text-slate-500">
                    Managed via server <span className="font-mono">ADMIN_PASSWORD</span> configuration.
                  </p>
                )}

                {adminAuthError && (
                  <p className="text-xs font-medium text-red-700">{adminAuthError}</p>
                )}

                <button
                  type="submit"
                  disabled={adminAuthBusy}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
                >
                  {adminAuthBusy ? 'Verifying...' : 'Unlock Admin Portal'}
                </button>
              </form>
            )}
          </div>
        ) : role === 'ADMIN' ? (
          <AdminPortal
            state={state}
            activeSection={adminSection}
            onSectionChange={setAdminSection}
            onRefreshState={setState}
            adminEnvLocked={authStatus.adminEnvLocked}
            traineeTabConfigured={authStatus.traineeTabConfigured}
            traineeTabEnvLocked={authStatus.traineeTabEnvLocked}
            onLockAdmin={handleLockAdmin}
            onLockTraineeTab={handleLockTraineeTab}
            onAuthChanged={refreshAuthStatus}
          />
        ) : role === 'FACULTY' && !facultySession ? (
          <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#1B365D] text-white flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#1B365D]">
                  Faculty / Teacher Sign-In Required
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  Enter the Login ID and Password issued by Admin to enroll trainees & issue passwords, approve assignments, view attendance, and view Admin-approved leaves.
                </p>
              </div>
            </div>

            <form onSubmit={handleFacultyLoginSubmit} className="space-y-4">
              <label className="block text-xs font-medium text-slate-700">
                Faculty Login ID
                <input
                  required
                  type="text"
                  value={facLoginIdInput}
                  onChange={(e) => setFacLoginIdInput(e.target.value)}
                  placeholder="e.g. ajeet.bodh"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-mono"
                />
              </label>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Password
                </label>
                <div className="relative">
                  <input
                    required
                    type={showFacLoginPass ? 'text' : 'password'}
                    value={facPasswordInput}
                    onChange={(e) => setFacPasswordInput(e.target.value)}
                    placeholder="Enter password issued by Admin..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowFacLoginPass((p) => !p)}
                    aria-label={showFacLoginPass ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showFacLoginPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {facAuthError && (
                <p className="text-xs font-medium text-red-700">{facAuthError}</p>
              )}

              <button
                type="submit"
                disabled={facAuthBusy}
                className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
              >
                {facAuthBusy ? 'Signing In...' : 'Sign In to Faculty Portal'}
              </button>
            </form>

            <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-slate-500">
              <span>
                Registered faculty accounts: <strong className="font-mono text-slate-700">{state.faculty.length}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  setRole('ADMIN');
                  setAdminSection('faculty');
                }}
                className="font-semibold text-[#1B365D] hover:underline text-left sm:text-right cursor-pointer"
              >
                Open Admin Portal to Register Teachers
              </button>
            </div>
          </div>
        ) : role === 'FACULTY' && facultySession ? (
          <FacultyPortal
            state={state}
            facultySession={facultySession}
            activeSection={facultySection}
            onSectionChange={setFacultySection}
            onRefreshState={setState}
            onOpenAdminRoster={() => {
              setRole('ADMIN');
              setAdminSection('roster');
            }}
            onLogoutFaculty={handleLogoutFaculty}
            traineeTabConfigured={authStatus.traineeTabConfigured}
            traineeTabEnvLocked={authStatus.traineeTabEnvLocked}
            onAuthChanged={refreshAuthStatus}
            onLockTraineeTab={handleLockTraineeTab}
          />
        ) : (
          (() => {
            const targetYear: 1 | 2 = role === 'TRAINEE_PART_1' ? 1 : 2;
            const partTraineesCount = state.trainees.filter(
              (t) => t.year === targetYear
            ).length;

            if (!traineeTabUnlocked) {
              return (
                <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-[#1B365D] text-white flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-[#1B365D]">
                        {authStatus.traineeTabConfigured
                          ? `Trainees Tab Locked (Part ${targetYear === 1 ? 'I' : 'II'}) — Password Required`
                          : 'First-Time Trainees Tab Lock Setup'}
                      </h2>
                      <p className="text-xs text-slate-600 mt-1">
                        {authStatus.traineeTabConfigured
                          ? 'Enter the Trainees Tab Lock Password to unlock the Part I & Part II trainee sign-in screen.'
                          : 'Create the lock password for the Trainee – Part I and Part II tabs now to protect trainee access.'}
                      </p>
                    </div>
                  </div>

                  {!authStatus.traineeTabConfigured ? (
                    <form onSubmit={handleTraineeTabSetupSubmit} className="space-y-4">
                      <div className="space-y-1">
                        <label className="block text-xs font-medium text-slate-700">
                          Create Trainees Tab Lock Password (min 6 characters)
                        </label>
                        <div className="relative">
                          <input
                            required
                            minLength={6}
                            type={showTrTabPass ? 'text' : 'password'}
                            value={trTabPasswordInput}
                            onChange={(e) => setTrTabPasswordInput(e.target.value)}
                            placeholder="Enter new Trainees tab lock password..."
                            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-9 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowTrTabPass((p) => !p)}
                            aria-label={showTrTabPass ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            {showTrTabPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <label className="block text-xs font-medium text-slate-700">
                        Confirm Trainees Tab Lock Password
                        <input
                          required
                          minLength={6}
                          type={showTrTabPass ? 'text' : 'password'}
                          value={trTabConfirmInput}
                          onChange={(e) => setTrTabConfirmInput(e.target.value)}
                          placeholder="Re-enter Trainees tab lock password..."
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs"
                        />
                      </label>

                      {trTabAuthError && (
                        <p className="text-xs font-medium text-red-700">{trTabAuthError}</p>
                      )}

                      <button
                        type="submit"
                        disabled={trTabAuthBusy}
                        className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
                      >
                        {trTabAuthBusy
                          ? 'Configuring Lock...'
                          : 'Set Trainees Tab Lock Password & Unlock'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleTraineeTabUnlockSubmit} className="space-y-4">
                      <div className="space-y-1">
                        <label className="block text-xs font-medium text-slate-700">
                          Trainees Tab Lock Password
                        </label>
                        <div className="relative">
                          <input
                            required
                            type={showTrTabPass ? 'text' : 'password'}
                            value={trTabPasswordInput}
                            onChange={(e) => setTrTabPasswordInput(e.target.value)}
                            placeholder="Enter Trainees tab lock password..."
                            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-9 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowTrTabPass((p) => !p)}
                            aria-label={showTrTabPass ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                          >
                            {showTrTabPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {authStatus.traineeTabEnvLocked && (
                        <p className="text-[11px] text-slate-500">
                          Managed via server <span className="font-mono">TRAINEE_TAB_PASSWORD</span> configuration.
                        </p>
                      )}

                      {trTabAuthError && (
                        <p className="text-xs font-medium text-red-700">{trTabAuthError}</p>
                      )}

                      <button
                        type="submit"
                        disabled={trTabAuthBusy}
                        className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
                      >
                        {trTabAuthBusy ? 'Verifying...' : 'Unlock Trainees Tab'}
                      </button>
                    </form>
                  )}
                </div>
              );
            }

            if (!traineeSession || traineeSession.year !== targetYear) {
              return (
                <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-lg bg-[#1B365D] text-white flex items-center justify-center shrink-0">
                        <KeyRound className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-[#1B365D]">
                          Trainee Sign-In (Part {targetYear === 1 ? 'I' : 'II'})
                        </h2>
                        <p className="text-xs text-slate-600 mt-1">
                          Enter your Roll No. and the personal Password issued by your Teacher / Faculty to access attendance, leaves, internship diaries, and assignments.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleLockTraineeTab}
                      title="Lock Trainees Tab"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      Lock Tab
                    </button>
                  </div>

                  {traineeSession && traineeSession.year !== targetYear && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-700">
                      <span>
                        Signed in as <strong>{traineeSession.name}</strong> (Part {traineeSession.year}).
                      </span>
                      <button
                        type="button"
                        onClick={handleLogoutTrainee}
                        className="font-semibold text-[#1B365D] hover:underline shrink-0 cursor-pointer"
                      >
                        Sign Out
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => handleTraineeLoginSubmit(e, targetYear)}
                    className="space-y-4"
                  >
                    <label className="block text-xs font-medium text-slate-700">
                      Trainee Roll No.
                      <input
                        required
                        type="text"
                        value={trRollInput}
                        onChange={(e) => setTrRollInput(e.target.value)}
                        placeholder={targetYear === 1 ? 'e.g. DE25-101' : 'e.g. DE24-201'}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-xs font-mono"
                      />
                    </label>

                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        Password
                      </label>
                      <div className="relative">
                        <input
                          required
                          type={showTrPass ? 'text' : 'password'}
                          value={trPassInput}
                          onChange={(e) => setTrPassInput(e.target.value)}
                          placeholder="Enter password issued by your Teacher..."
                          className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-9 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => setShowTrPass((p) => !p)}
                          aria-label={showTrPass ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          {showTrPass ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {trAuthError && (
                      <p className="text-xs font-medium text-red-700">{trAuthError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={trAuthBusy}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
                    >
                      {trAuthBusy
                        ? 'Signing In...'
                        : `Sign In to Trainee Part ${targetYear === 1 ? 'I' : 'II'}`}
                    </button>
                  </form>

                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Part {targetYear} enrolled trainees:{' '}
                      <strong className="font-mono text-slate-700">
                        {partTraineesCount}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRole('FACULTY');
                        setFacultySection('roster');
                      }}
                      className="font-semibold text-[#1B365D] hover:underline text-left sm:text-right cursor-pointer"
                    >
                      Teachers: Enroll Trainees & Issue Passwords
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <TraineePortal
                state={state}
                year={targetYear}
                traineeSession={traineeSession}
                activeSection={traineeSection}
                onSectionChange={setTraineeSection}
                onRefreshState={setState}
                onLogoutTrainee={handleLogoutTrainee}
                onLockTraineeTab={handleLockTraineeTab}
                onOpenFacultyRoster={() => {
                  setRole('FACULTY');
                  setFacultySection('roster');
                }}
                onOpenAdminRoster={() => {
                  setRole('ADMIN');
                  setAdminSection('roster');
                }}
              />
            );
          })()
        )}
      </main>

      {/* Institutional Footer */}
      <footer className="bg-white border-t border-slate-200 mt-10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs text-slate-600">
          <div>
            <p className="font-semibold text-[#1B365D]">
              District Institute of Education and Training (DIET) Kullu, Jarad, District Kullu, Himachal Pradesh
            </p>
            <p className="mt-0.5">
              For any technical or academic query, contact: Sh. Ajeet Bodh, Lecturer in English, DIET Kullu · Mobile / WhatsApp:{' '}
              <a href="tel:+919805170709" className="font-mono font-semibold text-[#1B365D] hover:underline">
                +91-9805170709
              </a>
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0">
            <a
              href="tel:+919805170709"
              className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-[#1B365D] whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              Direct Call
            </a>
            <a
              href="https://wa.me/919805170709"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp Helpdesk
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
