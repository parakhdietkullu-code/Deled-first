import React, { useEffect, useState } from 'react';
import {
  Building2,
  GraduationCap,
  HelpCircle,
  MessageCircle,
  Phone,
  Shield,
  UserCheck,
} from 'lucide-react';
import type { PortalState, UserRole } from './types.ts';
import { TraineePortal } from './components/TraineePortal.tsx';
import { FacultyPortal } from './components/FacultyPortal.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';
import { HelpSupportSection } from './components/HelpSupportSection.tsx';
import { apiFetchState } from './utils/portalApi.ts';

export default function App() {
  const [state, setState] = useState<PortalState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>('ADMIN');

  // Per-role sub-section state so top-bar nav links route cleanly
  const [showHelpTab, setShowHelpTab] = useState(false);
  const [traineeSection, setTraineeSection] = useState('checkin');
  const [facultySection, setFacultySection] = useState('overview');
  const [adminSection, setAdminSection] = useState('analytics');

  const [campusImgError, setCampusImgError] = useState(false);
  const [emblemImgError, setEmblemImgError] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetchState()
      .then((data) => {
        if (active) {
          setState(data);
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
                      { id: 'ADMIN' as const, label: 'Admin (Principal / Nodal)', icon: Shield },
                      { id: 'FACULTY' as const, label: 'Faculty / Lecturer', icon: UserCheck },
                      { id: 'TRAINEE_PART_1' as const, label: 'Trainee – Part I', icon: GraduationCap },
                      { id: 'TRAINEE_PART_2' as const, label: 'Trainee – Part II', icon: Building2 },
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
        ) : role === 'ADMIN' ? (
          <AdminPortal
            state={state}
            activeSection={adminSection}
            onSectionChange={setAdminSection}
            onRefreshState={setState}
          />
        ) : role === 'FACULTY' ? (
          <FacultyPortal
            state={state}
            activeSection={facultySection}
            onSectionChange={setFacultySection}
            onRefreshState={setState}
            onOpenAdminRoster={() => {
              setRole('ADMIN');
              setAdminSection('roster');
            }}
          />
        ) : role === 'TRAINEE_PART_1' ? (
          <TraineePortal
            state={state}
            year={1}
            activeSection={traineeSection}
            onSectionChange={setTraineeSection}
            onRefreshState={setState}
            onOpenAdminRoster={() => {
              setRole('ADMIN');
              setAdminSection('roster');
            }}
          />
        ) : (
          <TraineePortal
            state={state}
            year={2}
            activeSection={traineeSection}
            onSectionChange={setTraineeSection}
            onRefreshState={setState}
            onOpenAdminRoster={() => {
              setRole('ADMIN');
              setAdminSection('roster');
            }}
          />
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
