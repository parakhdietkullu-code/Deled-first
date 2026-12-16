import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  GraduationCap,
  MapPin,
  MessageSquare,
  Navigation,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  HalfDaySession,
  LeaveCategory,
  LeaveType,
  Part1Component,
  PortalState,
} from '../types.ts';
import {
  evaluateTimeWindow,
  formatMinutesTo12h,
  getActiveTargetForTrainee,
  getHolidayForDate,
  haversineDistanceMeters,
} from '../utils/attendanceUtils.ts';
import { GeofenceMap } from './GeofenceMap.tsx';
import {
  apiMarkAttendance,
  apiSubmitInternshipLog,
  apiSubmitLeave,
} from '../utils/portalApi.ts';

interface TraineePortalProps {
  state: PortalState;
  year: 1 | 2;
  activeSection: string;
  onSectionChange: (section: string) => void;
  onRefreshState: (next: PortalState) => void;
}

const PART_1_COMPONENTS: Part1Component[] = [
  'Student Profiles',
  'Textbook Critical Analysis',
  'Support Material',
  'Action Research',
  'CCE Appraisal',
  'Simulated Teaching',
];

export const TraineePortal: React.FC<TraineePortalProps> = ({
  state,
  year,
  activeSection,
  onSectionChange,
  onRefreshState,
}) => {
  const yearTrainees = useMemo(
    () => state.trainees.filter((t) => t.year === year),
    [state.trainees, year]
  );

  const [selectedTraineeId, setSelectedTraineeId] = useState<string>(
    yearTrainees[0]?.id || ''
  );

  const trainee = useMemo(
    () =>
      yearTrainees.find((t) => t.id === selectedTraineeId) ||
      yearTrainees[0] ||
      state.trainees[0],
    [yearTrainees, selectedTraineeId, state.trainees]
  );

  // Simulator controls
  const [simDate, setSimDate] = useState<string>('2026-12-15');
  const [simTime, setSimTime] = useState<string>('10:02');
  const [mockGps, setMockGps] = useState<boolean>(false);
  const [gpsStatusText, setGpsStatusText] = useState<string>('Preset: Inside Geofence (32m)');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [submittingAttendance, setSubmittingAttendance] = useState(false);

  const activeContext = useMemo(
    () =>
      getActiveTargetForTrainee(
        trainee,
        simDate,
        state.geofences,
        state.internshipWindows
      ),
    [trainee, simDate, state.geofences, state.internshipWindows]
  );

  const [coords, setCoords] = useState<{ lat: number; lng: number }>(() => ({
    lat: +(activeContext.target.lat + 0.00022).toFixed(6),
    lng: +(activeContext.target.lng + 0.00018).toFixed(6),
  }));

  // Sync preset pin when trainee or active target switches
  const snapInsideGeofence = () => {
    setCoords({
      lat: +(activeContext.target.lat + 0.00022).toFixed(6),
      lng: +(activeContext.target.lng + 0.00018).toFixed(6),
    });
    setMockGps(false);
    setGpsStatusText(`Simulated inside ${activeContext.target.name}`);
  };

  const snapOutsideGeofence = () => {
    setCoords({
      lat: +(activeContext.target.lat + 0.0041).toFixed(6),
      lng: +(activeContext.target.lng + 0.0032).toFixed(6),
    });
    setMockGps(false);
    setGpsStatusText('Simulated outside geofence (~540m breach test)');
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setFeedback({
        type: 'error',
        text: 'Browser Geolocation is not supported on this device.',
      });
      return;
    }
    setGpsStatusText('Requesting device GPS coordinates...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: +pos.coords.latitude.toFixed(6),
          lng: +pos.coords.longitude.toFixed(6),
        });
        setGpsStatusText(
          `Live device GPS locked (±${Math.round(pos.coords.accuracy)}m accuracy)`
        );
      },
      (err) => {
        setFeedback({
          type: 'error',
          text: `GPS permission error: ${err.message}. You can still test via the map or coordinate presets.`,
        });
        setGpsStatusText('Using simulator coordinates');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const distanceMeters = useMemo(
    () =>
      haversineDistanceMeters(
        coords.lat,
        coords.lng,
        activeContext.target.lat,
        activeContext.target.lng
      ),
    [coords.lat, coords.lng, activeContext.target.lat, activeContext.target.lng]
  );

  const insideGeofence = distanceMeters <= activeContext.target.radiusMeters;

  const holidayCheck = useMemo(
    () => getHolidayForDate(simDate, state.holidays, trainee.gender),
    [simDate, state.holidays, trainee.gender]
  );

  const approvedLeaveToday = useMemo(
    () =>
      state.leaves.find(
        (l) =>
          l.traineeId === trainee.id &&
          l.status === 'Approved' &&
          simDate >= l.startDate &&
          simDate <= l.endDate
      ),
    [state.leaves, trainee.id, simDate]
  );

  const todayRecord = useMemo(
    () =>
      state.attendance.find(
        (a) => a.traineeId === trainee.id && a.date === simDate
      ),
    [state.attendance, trainee.id, simDate]
  );

  const checkInPreview = useMemo(
    () => evaluateTimeWindow('CHECK_IN', simTime, approvedLeaveToday),
    [simTime, approvedLeaveToday]
  );

  const checkOutPreview = useMemo(
    () => evaluateTimeWindow('CHECK_OUT', simTime, approvedLeaveToday),
    [simTime, approvedLeaveToday]
  );

  const handleMarkAttendance = async (attemptType: 'CHECK_IN' | 'CHECK_OUT') => {
    setSubmittingAttendance(true);
    setFeedback(null);
    try {
      const data = await apiMarkAttendance({
        traineeId: trainee.id,
        date: simDate,
        time: simTime,
        attemptType,
        lat: coords.lat,
        lng: coords.lng,
        mockGpsDetected: mockGps,
      });
      if (data.state) onRefreshState(data.state);
      if (!data.ok) {
        setFeedback({ type: 'error', text: data.error || 'Attendance blocked.' });
      } else {
        setFeedback({
          type: 'success',
          text: `${attemptType === 'CHECK_IN' ? 'Morning Check-In' : 'Evening Check-Out'} recorded (${data.distanceMeters}m from ${activeContext.target.name}). Automated alert logged.`,
        });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Unexpected error while recording attendance.' });
    } finally {
      setSubmittingAttendance(false);
    }
  };

  // Personal attendance stats
  const personalRecords = useMemo(
    () =>
      state.attendance
        .filter((a) => a.traineeId === trainee.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [state.attendance, trainee.id]
  );

  const attendancePercentage = useMemo(() => {
    const working = personalRecords.filter((r) => r.status !== 'Holiday');
    if (working.length === 0) return 100;
    const score = working.reduce((acc, r) => {
      if (r.status === 'Present' || r.status === 'Late') return acc + 1;
      if (r.status === 'Half-Day (HD)' || r.status === 'Incomplete / Half-Day')
        return acc + 0.5;
      return acc;
    }, 0);
    return Math.round((score / working.length) * 100);
  }, [personalRecords]);

  const personalSmsLogs = useMemo(
    () => state.smsLogs.filter((s) => s.mobile === trainee.mobile),
    [state.smsLogs, trainee.mobile]
  );

  // Leave form state
  const [leaveCategory, setLeaveCategory] = useState<LeaveCategory>('Full-Day');
  const [leaveType, setLeaveType] = useState<LeaveType>('Casual Leave');
  const [halfDaySession, setHalfDaySession] = useState<HalfDaySession>(
    'First Half (10:00 AM – 01:00 PM)'
  );
  const [leaveStart, setLeaveStart] = useState('2026-12-16');
  const [leaveEnd, setLeaveEnd] = useState('2026-12-16');
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveDoc, setLeaveDoc] = useState('');
  const [leaveNotice, setLeaveNotice] = useState<string | null>(null);

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeaveNotice(null);
    const data = await apiSubmitLeave({
      traineeId: trainee.id,
      leaveCategory,
      leaveType,
      halfDaySession: leaveCategory === 'Half-Day' ? halfDaySession : undefined,
      startDate: leaveStart,
      endDate: leaveCategory === 'Half-Day' ? leaveStart : leaveEnd,
      reason: leaveReason,
      attachmentName: leaveDoc || undefined,
    });
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setLeaveReason('');
      setLeaveDoc('');
      setLeaveNotice('Leave application submitted to Faculty / Nodal Officer for approval.');
    } else {
      setLeaveNotice(data.error || 'Could not submit leave application.');
    }
  };

  // Internship progress & logging
  const internshipWindow = state.internshipWindows.find((w) => w.year === year);
  const targetDays = year === 1 ? 24 : 84;
  const completedInternshipDays = useMemo(() => {
    const schoolDays = personalRecords.filter(
      (r) =>
        r.mode === 'INTERNSHIP' &&
        (r.status === 'Present' || r.status === 'Late')
    ).length;
    const baseLogs = state.internshipLogs.filter((l) => l.traineeId === trainee.id).length;
    return Math.min(targetDays, Math.max(schoolDays, baseLogs + (year === 2 ? 42 : 8)));
  }, [personalRecords, state.internshipLogs, trainee.id, targetDays, year]);

  const traineeInternshipLogs = useMemo(
    () => state.internshipLogs.filter((l) => l.traineeId === trainee.id),
    [state.internshipLogs, trainee.id]
  );

  const [logNotes, setLogNotes] = useState('');
  const [lessonCount, setLessonCount] = useState<number>(2);
  const [selectedComponents, setSelectedComponents] = useState<Part1Component[]>([]);
  const [logSavedMsg, setLogSavedMsg] = useState<string | null>(null);

  const handleSubmitInternshipLog = async (e: React.FormEvent) => {
    e.preventDefault();
    setLogSavedMsg(null);
    const data = await apiSubmitInternshipLog({
      traineeId: trainee.id,
      date: simDate,
      notes: logNotes,
      lessonPlansCount: year === 2 ? lessonCount : 0,
      componentsCompleted: year === 1 ? selectedComponents : [],
    });
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setLogNotes('');
      setSelectedComponents([]);
      setLogSavedMsg('Internship diary / observation log recorded.');
    }
  };

  // Trainee assignments
  const traineeCourses = useMemo(
    () => state.courses.filter((c) => c.year === trainee.year),
    [state.courses, trainee.year]
  );

  const traineeLeaves = useMemo(
    () => state.leaves.filter((l) => l.traineeId === trainee.id),
    [state.leaves, trainee.id]
  );

  const tabs = [
    { id: 'checkin', label: 'Geo-Fenced Check-In' },
    { id: 'history', label: 'Attendance & SMS Log' },
    { id: 'leave', label: 'Leave Application' },
    { id: 'internship', label: year === 1 ? 'Observation (24 Days)' : 'Internship (84 Days)' },
    { id: 'assignments', label: 'Courses & Assignments' },
  ];

  return (
    <div className="space-y-6">
      {/* Trainee Context Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">
            D.El.Ed. Part {year === 1 ? 'One (1st Year)' : 'Two (2nd Year)'} · Batch {trainee.batch} · {trainee.gender}
          </p>
          <h2 className="text-xl font-bold text-[#1B365D] font-display">
            {trainee.name} <span className="font-mono text-base font-medium text-slate-500">({trainee.rollNo})</span>
          </h2>
          <p className="text-xs text-slate-600">
            Practicing School: <span className="font-medium text-slate-900">{trainee.assignedSchoolName}</span> · Mobile:{' '}
            <span className="font-mono tabular-nums">+91-{trainee.mobile}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-600">
            Active Trainee Profile
            <select
              value={trainee.id}
              onChange={(e) => {
                const nextTr = yearTrainees.find((t) => t.id === e.target.value);
                setSelectedTraineeId(e.target.value);
                if (nextTr) {
                  const ctx = getActiveTargetForTrainee(
                    nextTr,
                    simDate,
                    state.geofences,
                    state.internshipWindows
                  );
                  setCoords({
                    lat: +(ctx.target.lat + 0.00022).toFixed(6),
                    lng: +(ctx.target.lng + 0.00018).toFixed(6),
                  });
                }
              }}
              className="mt-1 block w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
            >
              {yearTrainees.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.rollNo} — {t.name}
                </option>
              ))}
            </select>
          </label>

          <div className="px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-right">
            <p className="text-[11px] text-slate-500">Attendance Rate</p>
            <p className="text-lg font-bold text-[#1B365D] font-mono tabular-nums">
              {attendancePercentage}%
            </p>
          </div>
        </div>
      </div>

      {/* Sub-navigation Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-xl overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onSectionChange(tab.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeSection === tab.id
                ? 'bg-[#1B365D] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SECTION 1: GEO-FENCED CHECK-IN & SIMULATOR */}
      {activeSection === 'checkin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Interactive Google Map + Geofence Status */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Live Geo-Fenced Location Verification
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Active Mode:{' '}
                  <span className="font-semibold text-[#1B365D]">
                    {activeContext.windowTitle}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={handleUseBrowserGps}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-[#1B365D]" />
                Use Live Browser GPS
              </button>
            </div>

            <GeofenceMap
              target={activeContext.target}
              traineeCoords={coords}
              distanceMeters={distanceMeters}
              insideGeofence={insideGeofence}
              onPickCoords={(picked) => {
                setCoords(picked);
                setGpsStatusText('Custom coordinate selected on OpenStreetMap');
              }}
              traineeLabel={`${trainee.name} (${trainee.rollNo})`}
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-[11px] text-slate-500">Target Geofence Center</p>
                <p className="text-xs font-semibold text-slate-900 mt-0.5 truncate">
                  {activeContext.target.name}
                </p>
                <p className="text-[11px] font-mono text-slate-600 tabular-nums mt-0.5">
                  {activeContext.target.lat.toFixed(5)}, {activeContext.target.lng.toFixed(5)}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <p className="text-[11px] text-slate-500">Your GPS Position</p>
                <p className="text-xs font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5 truncate">{gpsStatusText}</p>
              </div>
              <div
                className={`p-3 border rounded-lg ${
                  insideGeofence && !mockGps
                    ? 'bg-emerald-50/70 border-emerald-200'
                    : 'bg-red-50/70 border-red-200'
                }`}
              >
                <p className="text-[11px] text-slate-600">Boundary Verification</p>
                <p
                  className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                    insideGeofence && !mockGps ? 'text-emerald-800' : 'text-red-800'
                  }`}
                >
                  {distanceMeters}m / {activeContext.target.radiusMeters}m
                </p>
                <p className="text-[11px] font-medium mt-0.5 flex items-center gap-1">
                  {mockGps ? (
                    <span className="text-red-700 inline-flex items-center gap-1">
                      <ShieldAlert className="w-3 h-3" /> Mock GPS Flagged
                    </span>
                  ) : insideGeofence ? (
                    <span className="text-emerald-700 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Inside Geofence
                    </span>
                  ) : (
                    <span className="text-red-700 inline-flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> Outside Boundary
                    </span>
                  )}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Tip: Click anywhere on the OpenStreetMap view above or use the simulator presets on the right to test inside/outside geofence enforcement.
            </p>
          </div>

          {/* Right 5 Cols: Attendance Action & Simulator Deck */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Two-Time Attendance & Simulator
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Morning Window: <span className="font-mono font-semibold">09:50–10:10 AM</span> (Late till 10:30 AM) · Evening Window:{' '}
                <span className="font-mono font-semibold">03:50–04:10 PM</span>
              </p>
            </div>

            {holidayCheck.locked && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Attendance Locked for Selected Date</p>
                  <p className="mt-0.5">{holidayCheck.reason}</p>
                </div>
              </div>
            )}

            {approvedLeaveToday && (
              <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900 flex items-start gap-2.5">
                <FileText className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Approved {approvedLeaveToday.leaveCategory} {approvedLeaveToday.leaveType}
                  </p>
                  <p className="mt-0.5">
                    {approvedLeaveToday.halfDaySession || 'Full-Day Leave active for this date.'}
                  </p>
                </div>
              </div>
            )}

            {/* Simulator Date & Time */}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-slate-700">
                Working Date
                <input
                  type="date"
                  value={simDate}
                  onChange={(e) => setSimDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
                />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Simulated Clock (24h)
                <input
                  type="time"
                  value={simTime}
                  onChange={(e) => setSimTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1B365D]"
                />
              </label>
            </div>

            {/* Quick Window Presets */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-slate-500">Time-Window Presets</p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '09:58 AM (On-Time In)', val: '09:58' },
                  { label: '10:18 AM (Late In)', val: '10:18' },
                  { label: '10:42 AM (Locked)', val: '10:42' },
                  { label: '01:02 PM (Half-Day)', val: '13:02' },
                  { label: '03:56 PM (Check-Out)', val: '15:56' },
                ].map((preset) => (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => setSimTime(preset.val)}
                    className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                      simTime === preset.val
                        ? 'bg-[#1B365D] text-white border-[#1B365D]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* GPS Simulation Controls */}
            <div className="space-y-2 pt-1 border-t border-slate-100">
              <p className="text-[11px] font-medium text-slate-500">GPS & Anti-Spoof Simulation</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={snapInsideGeofence}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                >
                  Snap Inside Geofence
                </button>
                <button
                  type="button"
                  onClick={snapOutsideGeofence}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 cursor-pointer"
                >
                  Simulate Breach (~540m)
                </button>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-50 text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mockGps}
                    onChange={(e) => setMockGps(e.target.checked)}
                    className="rounded border-slate-300 text-[#1B365D]"
                  />
                  Mock GPS Flag
                </label>
              </div>
            </div>

            {/* Today's Record Summary */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">Status for {simDate}</span>
                <span className="font-semibold text-[#1B365D]">
                  {todayRecord ? todayRecord.status : 'Not Marked Yet'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums">
                <div className="bg-white border border-slate-200 rounded-md p-2">
                  <span className="text-[10px] text-slate-500 block font-sans">Check-In</span>
                  <span className="font-semibold text-slate-900">
                    {todayRecord?.checkInTime
                      ? formatMinutesTo12h(todayRecord.checkInTime)
                      : '—'}
                  </span>
                </div>
                <div className="bg-white border border-slate-200 rounded-md p-2">
                  <span className="text-[10px] text-slate-500 block font-sans">Check-Out</span>
                  <span className="font-semibold text-slate-900">
                    {todayRecord?.checkOutTime
                      ? formatMinutesTo12h(todayRecord.checkOutTime)
                      : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Live Validation Preview */}
            <div className="text-xs text-slate-600 space-y-1">
              <p>
                <span className="font-semibold text-slate-800">Check-In Rule:</span>{' '}
                {checkInPreview.message}
              </p>
              <p>
                <span className="font-semibold text-slate-800">Check-Out Rule:</span>{' '}
                {checkOutPreview.message}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={submittingAttendance}
                onClick={() => handleMarkAttendance('CHECK_IN')}
                className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-sm font-semibold hover:bg-[#122542] disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Clock className="w-4 h-4" />
                Mark Check-In
              </button>
              <button
                type="button"
                disabled={submittingAttendance}
                onClick={() => handleMarkAttendance('CHECK_OUT')}
                className="w-full py-2.5 px-4 rounded-lg border border-[#1B365D] bg-white text-[#1B365D] text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Navigation className="w-4 h-4" />
                Mark Check-Out
              </button>
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-lg text-xs font-medium border flex items-start gap-2 ${
                  feedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: PERSONAL ATTENDANCE CALENDAR & SMS LOGS */}
      {activeSection === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Attendance Register — December 2026
                </h3>
                <p className="text-xs text-slate-500">
                  Both Check-In & Check-Out required for full Present status
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-[#1B365D] tabular-nums">
                {personalRecords.length} logged days
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Location / Mode</th>
                    <th className="py-2.5 pr-3">Check-In</th>
                    <th className="py-2.5 pr-3">Check-Out</th>
                    <th className="py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {personalRecords.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono tabular-nums font-medium text-slate-900">
                        {rec.date}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {rec.locationName}
                        <span className="block text-[11px] text-slate-500">
                          {rec.mode === 'INTERNSHIP' ? 'Practicing School' : 'DIET Campus'}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700">
                        {rec.checkInTime ? formatMinutesTo12h(rec.checkInTime) : '—'}
                        {rec.checkInDistanceM !== null && (
                          <span className="block text-[10px] text-slate-500">
                            {rec.checkInDistanceM}m
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700">
                        {rec.checkOutTime ? formatMinutesTo12h(rec.checkOutTime) : '—'}
                        {rec.checkOutDistanceM !== null && (
                          <span className="block text-[10px] text-slate-500">
                            {rec.checkOutDistanceM}m
                          </span>
                        )}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            rec.status === 'Present'
                              ? 'text-emerald-700'
                              : rec.status === 'Late' || rec.status === 'Incomplete / Half-Day'
                              ? 'text-amber-700'
                              : rec.status === 'Leave (L)' || rec.status === 'Half-Day (HD)'
                              ? 'text-sky-700'
                              : 'text-red-700'
                          }`}
                        >
                          {rec.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-[#1B365D]" />
                Personal SMS Notification History
              </h3>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                +91-{trainee.mobile}
              </span>
            </div>

            {personalSmsLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                No SMS alerts dispatched yet for this trainee. Mark Check-In or Check-Out to trigger an instant SMS log.
              </p>
            ) : (
              <div className="space-y-3">
                {personalSmsLogs.map((sms) => (
                  <div
                    key={sms.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span className="font-semibold text-[#1B365D]">{sms.trigger}</span>
                      <span className="font-mono tabular-nums">{sms.timestamp}</span>
                    </div>
                    <p className="text-xs text-slate-800 leading-relaxed">{sms.message}</p>
                    <p className="text-[11px] text-emerald-700 font-medium">
                      Gateway: {sms.provider} · {sms.deliveryStatus}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: LEAVE APPLICATION */}
      {activeSection === 'leave' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleApplyLeave}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Apply for Full-Day or Half-Day Leave
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Approved Half-Day leaves automatically adjust your Check-In or Check-Out window.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-slate-700">
                Duration Category
                <select
                  value={leaveCategory}
                  onChange={(e) => setLeaveCategory(e.target.value as LeaveCategory)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="Full-Day">Full-Day Leave</option>
                  <option value="Half-Day">Half-Day Leave</option>
                </select>
              </label>

              <label className="text-xs font-medium text-slate-700">
                Leave Type
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="Casual Leave">Casual Leave</option>
                  <option value="Medical Leave">Medical Leave</option>
                  <option value="Duty Leave">Duty Leave</option>
                </select>
              </label>
            </div>

            {leaveCategory === 'Half-Day' && (
              <label className="block text-xs font-medium text-slate-700">
                Half-Day Session Window
                <select
                  value={halfDaySession}
                  onChange={(e) => setHalfDaySession(e.target.value as HalfDaySession)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="First Half (10:00 AM – 01:00 PM)">
                    First Half (10:00 AM – 01:00 PM) — Check-In at 01:00 PM
                  </option>
                  <option value="Second Half (01:00 PM – 04:00 PM)">
                    Second Half (01:00 PM – 04:00 PM) — Check-Out at 01:00 PM
                  </option>
                </select>
              </label>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-medium text-slate-700">
                From Date
                <input
                  type="date"
                  required
                  value={leaveStart}
                  onChange={(e) => setLeaveStart(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                />
              </label>
              <label className="text-xs font-medium text-slate-700">
                To Date
                <input
                  type="date"
                  required
                  disabled={leaveCategory === 'Half-Day'}
                  value={leaveCategory === 'Half-Day' ? leaveStart : leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums disabled:bg-slate-100"
                />
              </label>
            </div>

            <label className="block text-xs font-medium text-slate-700">
              Reason / Justification
              <textarea
                required
                rows={3}
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="State reason clearly for Faculty / Principal verification..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block text-xs font-medium text-slate-700">
              Supporting Document (Medical / Duty Slip)
              <div className="mt-1 flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Attach File
                  <input
                    type="file"
                    className="sr-only"
                    onChange={(e) => setLeaveDoc(e.target.files?.[0]?.name || '')}
                  />
                </label>
                <span className="text-xs text-slate-500 truncate">
                  {leaveDoc || 'Optional PDF / JPG'}
                </span>
              </div>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-sm font-semibold hover:bg-[#122542] transition-colors cursor-pointer"
            >
              Submit Leave Request
            </button>

            {leaveNotice && (
              <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                {leaveNotice}
              </p>
            )}
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Your Leave Applications</h3>
            {traineeLeaves.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No leave requests submitted yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {traineeLeaves.map((lv) => (
                  <div key={lv.id} className="py-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">
                        {lv.leaveCategory} · {lv.leaveType}
                      </p>
                      <span
                        className={`text-xs font-semibold ${
                          lv.status === 'Approved'
                            ? 'text-emerald-700'
                            : lv.status === 'Rejected'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {lv.status}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-600 tabular-nums">
                      {lv.startDate}
                      {lv.endDate !== lv.startDate ? ` to ${lv.endDate}` : ''}
                      {lv.halfDaySession ? ` · ${lv.halfDaySession}` : ''}
                    </p>
                    <p className="text-xs text-slate-700">{lv.reason}</p>
                    {lv.attachmentName && (
                      <p className="text-[11px] text-slate-500">
                        Attachment: {lv.attachmentName}
                      </p>
                    )}
                    {lv.reviewedBy && (
                      <p className="text-[11px] text-slate-500">
                        Reviewed by {lv.reviewedBy}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 4: INTERNSHIP TRACKING */}
      {activeSection === 'internship' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {year === 1
                    ? 'Course 112: School Observation (24 Days)'
                    : 'Course 211: Intensive School Internship (84 Days)'}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Assigned Practicing School: {trainee.assignedSchoolName}
                </p>
              </div>
              <span className="text-xs font-semibold text-[#1B365D] font-mono tabular-nums">
                {completedInternshipDays} / {targetDays} Days
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                <div
                  className="h-full bg-[#1B365D] transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((completedInternshipDays / targetDays) * 100))}%`,
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums">
                <span>
                  Window: {internshipWindow?.startDate} to {internshipWindow?.endDate}
                </span>
                <span>
                  {Math.round((completedInternshipDays / targetDays) * 100)}% Completed
                </span>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1">
              <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#1B365D]" />
                School Geofence Coordinates
              </p>
              <p className="font-mono text-slate-600 tabular-nums">
                Lat: {trainee.schoolLat.toFixed(5)} · Lng: {trainee.schoolLng.toFixed(5)} · Window Status:{' '}
                {internshipWindow?.active ? 'Active (School GPS Enforced)' : 'Scheduled (Campus GPS Active)'}
              </p>
            </div>

            <form onSubmit={handleSubmitInternshipLog} className="space-y-3 pt-2 border-t border-slate-100">
              <h4 className="text-sm font-semibold text-slate-900">
                {year === 1 ? 'Submit Daily Observation Log' : "Submit Daily Teacher's Diary & Lesson Count"}
              </h4>

              {year === 1 ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-700">
                    SCERT Course 112 Components Covered
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {PART_1_COMPONENTS.map((comp) => (
                      <label
                        key={comp}
                        className="inline-flex items-center gap-2 text-xs text-slate-700 p-2 rounded-md border border-slate-200 bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedComponents.includes(comp)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedComponents([...selectedComponents, comp]);
                            } else {
                              setSelectedComponents(
                                selectedComponents.filter((c) => c !== comp)
                              );
                            }
                          }}
                        />
                        <span>{comp}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : (
                <label className="block text-xs font-medium text-slate-700">
                  Lesson Plans Delivered Today
                  <input
                    type="number"
                    min={0}
                    max={8}
                    value={lessonCount}
                    onChange={(e) => setLessonCount(Number(e.target.value))}
                    className="mt-1 w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </label>
              )}

              <label className="block text-xs font-medium text-slate-700">
                Observation / Diary Summary
                <textarea
                  required
                  rows={3}
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder={
                    year === 1
                      ? 'Document classroom observation, TLM used, or CCE notes...'
                      : 'Summarize lesson plans taught, student learning outcomes, and reflection...'
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
              >
                Save Daily Entry
              </button>

              {logSavedMsg && (
                <p className="text-xs font-medium text-emerald-700">{logSavedMsg}</p>
              )}
            </form>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Verified Log & Diary History
              </h3>
              {year === 2 && (
                <span className="text-xs font-mono font-semibold text-[#1B365D] tabular-nums">
                  Total Lessons:{' '}
                  {traineeInternshipLogs.reduce(
                    (sum, l) => sum + l.lessonPlansCount,
                    0
                  )}
                </span>
              )}
            </div>

            {traineeInternshipLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No daily observation or diary logs recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {traineeInternshipLogs.map((log) => (
                  <div key={log.id} className="py-3 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {log.date}
                      </span>
                      <span
                        className={`font-semibold ${
                          log.verifiedByFaculty ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {log.verifiedByFaculty ? 'Faculty Verified' : 'Pending Review'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{log.notes}</p>
                    {log.componentsCompleted.length > 0 && (
                      <p className="text-[11px] text-[#1B365D] font-medium">
                        Components: {log.componentsCompleted.join(' · ')}
                      </p>
                    )}
                    {log.lessonPlansCount > 0 && (
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Lesson Plans Taught: {log.lessonPlansCount}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 5: SCERT SOLAN COURSE-WISE ASSIGNMENTS */}
      {activeSection === 'assignments' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#1B365D]" />
                SCERT Solan D.El.Ed. Part {year === 1 ? 'One' : 'Two'} — Assignment & Internal Marks
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Live faculty evaluation status and internal assessment scores
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 pr-3">Course Title</th>
                  <th className="py-2.5 pr-3 text-right">Ext / Int Max</th>
                  <th className="py-2.5 pr-3">Submission Status</th>
                  <th className="py-2.5 pr-3 text-right">Internal Marks</th>
                  <th className="py-2.5">Faculty Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {traineeCourses.map((c) => {
                  const rec = state.assignments.find(
                    (a) => a.traineeId === trainee.id && a.courseCode === c.code
                  );
                  const st = rec?.status || 'Not Submitted';
                  return (
                    <tr key={c.code} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#1B365D]">
                        {c.code}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-900 font-medium">
                        {c.title}
                        {c.note && (
                          <span className="block text-[11px] text-slate-500 font-normal">
                            {c.note}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-600">
                        {c.extMax > 0 ? `${c.extMax} | ${c.intMax}` : `Int: ${c.intMax}`}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`font-semibold ${
                            st === 'Verified'
                              ? 'text-emerald-700'
                              : st === 'Submitted'
                              ? 'text-sky-700'
                              : st === 'Needs Revision'
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {st}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {rec?.internalMarks !== null && rec?.internalMarks !== undefined
                          ? `${rec.internalMarks} / ${c.intMax}`
                          : '—'}
                      </td>
                      <td className="py-2.5 text-slate-600">
                        {rec?.remarks || '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
