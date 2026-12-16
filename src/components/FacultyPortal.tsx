import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileCheck2,
  LogOut,
  Save,
  UserPlus,
} from 'lucide-react';
import type { AssignmentStatus, FacultySession, PortalState } from '../types.ts';
import { formatMinutesTo12h } from '../utils/attendanceUtils.ts';
import { AnalyticsDashboard } from './AnalyticsDashboard.tsx';
import { apiSaveAssignments } from '../utils/portalApi.ts';

interface FacultyPortalProps {
  state: PortalState;
  facultySession: FacultySession;
  activeSection: string;
  onSectionChange: (section: string) => void;
  onRefreshState: (next: PortalState) => void;
  onOpenAdminRoster?: () => void;
  onLogoutFaculty: () => void;
}

export const FacultyPortal: React.FC<FacultyPortalProps> = ({
  state,
  facultySession,
  activeSection,
  onSectionChange,
  onRefreshState,
  onOpenAdminRoster,
  onLogoutFaculty,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>('2026-12-16');
  const [liveYearFilter, setLiveYearFilter] = useState<'ALL' | 1 | 2>('ALL');

  // Assignment Submission Approval Queue State
  const [submissionFilter, setSubmissionFilter] = useState<
    'Submitted' | 'ALL' | 'Needs Revision' | 'Verified'
  >('Submitted');
  const [queueMarks, setQueueMarks] = useState<Record<string, string>>({});
  const [queueRemarks, setQueueRemarks] = useState<Record<string, string>>({});
  const [queueMsg, setQueueMsg] = useState<string | null>(null);

  const submissionQueue = useMemo(() => {
    return state.assignments
      .filter((a) => {
        if (submissionFilter === 'ALL') return a.status !== 'Not Submitted';
        return a.status === submissionFilter;
      })
      .map((a) => {
        const trainee = state.trainees.find((t) => t.id === a.traineeId);
        const course = state.courses.find((c) => c.code === a.courseCode);
        return { assignment: a, trainee, course };
      })
      .filter((row) => row.trainee && row.course);
  }, [state.assignments, state.trainees, state.courses, submissionFilter]);

  const handleFacultySubmissionDecision = async (
    traineeId: string,
    courseCode: string,
    nextStatus: AssignmentStatus,
    existingMarks: number | null,
    existingRemarks: string,
    maxMarks: number
  ) => {
    const key = `${traineeId}-${courseCode}`;
    const rawMark = queueMarks[key];
    const parsedMark =
      rawMark !== undefined && rawMark.trim() !== ''
        ? Math.max(0, Math.min(maxMarks, Number(rawMark)))
        : existingMarks;
    const remark =
      queueRemarks[key] !== undefined ? queueRemarks[key] : existingRemarks;
    const facultyActorLabel = `${facultySession.name} (${facultySession.designation})`;

    setQueueMsg(null);
    const data = await apiSaveAssignments(
      [
        {
          traineeId,
          courseCode,
          status: nextStatus,
          internalMarks: Number.isNaN(parsedMark as number) ? null : parsedMark,
          remarks:
            remark ||
            (nextStatus === 'Verified'
              ? `Approved by ${facultyActorLabel}`
              : `Returned for revision by ${facultyActorLabel}`),
          updatedBy: facultyActorLabel,
        },
      ],
      'FACULTY'
    );
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setQueueMsg(
        `Course ${courseCode} submission marked "${nextStatus}" by ${facultySession.name}.`
      );
    } else {
      setQueueMsg(data.error || 'Could not update assignment submission.');
    }
  };

  // Bulk Assignment Matrix State
  const [matrixYear, setMatrixYear] = useState<1 | 2>(1);
  const yearCourses = useMemo(
    () => state.courses.filter((c) => c.year === matrixYear),
    [state.courses, matrixYear]
  );
  const [selectedCourseCode, setSelectedCourseCode] = useState<string>('101');

  useEffect(() => {
    if (!yearCourses.some((c) => c.code === selectedCourseCode) && yearCourses[0]) {
      setSelectedCourseCode(yearCourses[0].code);
    }
  }, [yearCourses, selectedCourseCode]);

  const activeCourse = useMemo(
    () => yearCourses.find((c) => c.code === selectedCourseCode) || yearCourses[0],
    [yearCourses, selectedCourseCode]
  );

  const matrixTrainees = useMemo(
    () => state.trainees.filter((t) => t.year === matrixYear),
    [state.trainees, matrixYear]
  );

  const [draftAssignments, setDraftAssignments] = useState<
    Record<string, { status: AssignmentStatus; internalMarks: string; remarks: string }>
  >({});
  const [matrixMsg, setMatrixMsg] = useState<string | null>(null);
  const [savingMatrix, setSavingMatrix] = useState(false);

  useEffect(() => {
    const nextDraft: Record<
      string,
      { status: AssignmentStatus; internalMarks: string; remarks: string }
    > = {};
    matrixTrainees.forEach((tr) => {
      const rec = state.assignments.find(
        (a) => a.traineeId === tr.id && a.courseCode === selectedCourseCode
      );
      nextDraft[tr.id] = {
        status: rec?.status || 'Not Submitted',
        internalMarks:
          rec?.internalMarks !== null && rec?.internalMarks !== undefined
            ? String(rec.internalMarks)
            : '',
        remarks: rec?.remarks || '',
      };
    });
    setDraftAssignments(nextDraft);
  }, [matrixTrainees, state.assignments, selectedCourseCode]);

  const handleBulkStatusApply = (status: AssignmentStatus) => {
    setDraftAssignments((prev) => {
      const copy = { ...prev };
      matrixTrainees.forEach((tr) => {
        copy[tr.id] = {
          ...(copy[tr.id] || { internalMarks: '', remarks: '' }),
          status,
        };
      });
      return copy;
    });
  };

  const handleSaveMatrix = async () => {
    if (!activeCourse || matrixTrainees.length === 0) return;
    setSavingMatrix(true);
    setMatrixMsg(null);
    const facultyActorLabel = `${facultySession.name} (${facultySession.designation})`;
    const updates = matrixTrainees.map((tr) => {
      const d = draftAssignments[tr.id] || {
        status: 'Not Submitted' as AssignmentStatus,
        internalMarks: '',
        remarks: '',
      };
      const parsedMarks =
        d.internalMarks.trim() === '' ? null : Number(d.internalMarks);
      return {
        traineeId: tr.id,
        courseCode: activeCourse.code,
        status: d.status,
        internalMarks: Number.isNaN(parsedMarks as number) ? null : parsedMarks,
        remarks: d.remarks,
        updatedBy: facultyActorLabel,
      };
    });

    const data = await apiSaveAssignments(updates, 'FACULTY');
    setSavingMatrix(false);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setMatrixMsg(
        `Saved Course ${activeCourse.code} approvals & internal marks for ${updates.length} trainees.`
      );
    } else {
      setMatrixMsg(data.error || 'Failed to save matrix.');
    }
  };

  const dailyRoster = useMemo(() => {
    return state.trainees
      .filter((t) => (liveYearFilter === 'ALL' ? true : t.year === liveYearFilter))
      .map((t) => {
        const rec = state.attendance.find(
          (a) => a.traineeId === t.id && a.date === selectedDate
        );
        return { trainee: t, record: rec };
      });
  }, [state.trainees, state.attendance, selectedDate, liveYearFilter]);

  const approvedLeaves = useMemo(
    () => state.leaves.filter((l) => l.status === 'Approved'),
    [state.leaves]
  );

  const pendingAssignmentsCount = state.assignments.filter(
    (a) => a.status === 'Submitted'
  ).length;

  const tabs = [
    { id: 'overview', label: 'Attendance & Live View', icon: BarChart3 },
    {
      id: 'assignments',
      label: 'Approve Assignments',
      count: pendingAssignmentsCount,
      icon: ClipboardCheck,
    },
    {
      id: 'leaves',
      label: 'Approved Leaves Only',
      count: approvedLeaves.length,
      icon: Calendar,
    },
    {
      id: 'internship',
      label: 'Internship Diaries (View)',
      count: state.internshipLogs.length,
      icon: FileCheck2,
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Workspace Sidebar Rail */}
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 lg:sticky lg:top-6 space-y-3">
        <div className="px-2 pt-1 pb-2 border-b border-slate-100">
          <p className="text-xs font-semibold text-[#1B365D] truncate">
            {facultySession.name}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 truncate">
            {facultySession.designation} · ID:{' '}
            <span className="font-mono">{facultySession.loginId}</span>
          </p>
          <p className="text-[10px] text-slate-500 mt-1">
            Role: Approve Assignments · View Attendance · Approved Leaves Only
          </p>
        </div>

        <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSectionChange(tab.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1B365D] text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      active ? 'text-white/90' : 'text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-slate-100 px-2 space-y-2 text-[11px] text-slate-600">
          <div className="hidden lg:flex items-center justify-between">
            <span>Enrolled Trainees</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {state.trainees.length}
            </span>
          </div>
          <div className="hidden lg:flex items-center justify-between">
            <span>Assignments Awaiting</span>
            <span className="font-mono font-semibold text-[#1B365D] tabular-nums">
              {pendingAssignmentsCount}
            </span>
          </div>
          <div className="hidden lg:flex items-center justify-between">
            <span>Approved Leaves</span>
            <span className="font-mono font-semibold text-emerald-700 tabular-nums">
              {approvedLeaves.length}
            </span>
          </div>
          {state.trainees.length === 0 && onOpenAdminRoster && (
            <button
              type="button"
              onClick={onOpenAdminRoster}
              className="mt-1 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Admin Trainee Roster
            </button>
          )}
          <button
            type="button"
            onClick={onLogoutFaculty}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out / Lock
          </button>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <div className="lg:col-span-9 space-y-6">
        {/* TAB 1: ANALYTICS & VIEW ATTENDANCE */}
        {activeSection === 'overview' && (
          <div className="space-y-6">
            <AnalyticsDashboard state={state} />

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <Clock className="w-4 h-4" />
                    Attendance Register (Read-Only View)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Live campus and practicing school GPS check-ins with late arrival flags
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono tabular-nums"
                  />
                  <select
                    value={String(liveYearFilter)}
                    onChange={(e) =>
                      setLiveYearFilter(
                        e.target.value === 'ALL'
                          ? 'ALL'
                          : (Number(e.target.value) as 1 | 2)
                      )
                    }
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
                  >
                    <option value="ALL">All Batches</option>
                    <option value="1">Part I (1st Year)</option>
                    <option value="2">Part II (2nd Year)</option>
                  </select>
                </div>
              </div>

              {dailyRoster.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    No trainees enrolled yet. Admin can enroll trainees in the Admin Roster.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 pr-3">Roll No.</th>
                        <th className="py-2.5 pr-3">Trainee</th>
                        <th className="py-2.5 pr-3">Batch</th>
                        <th className="py-2.5 pr-3">Active Location</th>
                        <th className="py-2.5 pr-3">Check-In</th>
                        <th className="py-2.5 pr-3">Check-Out</th>
                        <th className="py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {dailyRoster.map(({ trainee, record }) => (
                        <tr key={trainee.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 pr-3 font-mono font-semibold text-[#1B365D]">
                            {trainee.rollNo}
                          </td>
                          <td className="py-2.5 pr-3 font-medium text-slate-900">
                            {trainee.name}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600">
                            Part {trainee.year}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-700">
                            {record?.locationName ||
                              (trainee.year === 2 && trainee.assignedSchoolId
                                ? trainee.assignedSchoolName
                                : 'DIET Kullu (Jarad, Bhunter)')}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700">
                            {record?.checkInTime
                              ? `${formatMinutesTo12h(record.checkInTime)} (${record.checkInDistanceM ?? 0}m)`
                              : '—'}
                          </td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700">
                            {record?.checkOutTime
                              ? `${formatMinutesTo12h(record.checkOutTime)} (${record.checkOutDistanceM ?? 0}m)`
                              : '—'}
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`font-semibold ${
                                !record
                                  ? 'text-slate-400'
                                  : record.status === 'Present'
                                  ? 'text-emerald-700'
                                  : record.status === 'Late' ||
                                    record.status === 'Incomplete / Half-Day'
                                  ? 'text-amber-700'
                                  : record.status === 'Leave (L)' ||
                                    record.status === 'Half-Day (HD)'
                                  ? 'text-sky-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {record ? record.status : 'Awaiting Check-In'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: APPROVED LEAVES ONLY (READ-ONLY) */}
        {activeSection === 'leaves' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#1B365D]">
                  Admin-Approved Trainee Leaves (View Only)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Teachers can view leaves approved by Admin. Leave approval and rejection rights rest exclusively with Admin.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                {approvedLeaves.length} approved
              </span>
            </div>

            {approvedLeaves.length === 0 ? (
              <p className="text-xs text-slate-500 py-10 text-center border-t border-slate-100">
                No Admin-approved leaves recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {approvedLeaves.map((lv) => (
                  <div
                    key={lv.id}
                    className="py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#1B365D]">
                          {lv.rollNo}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {lv.traineeName}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600">Part {lv.year}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-semibold text-slate-800">
                          {lv.leaveCategory} {lv.leaveType}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-slate-600 tabular-nums">
                        Date: {lv.startDate}
                        {lv.endDate !== lv.startDate ? ` to ${lv.endDate}` : ''}
                        {lv.halfDaySession ? ` · ${lv.halfDaySession}` : ''}
                      </p>
                      <p className="text-xs text-slate-700">{lv.reason}</p>
                      {lv.attachmentName && (
                        <p className="text-[11px] text-slate-500">
                          Document: {lv.attachmentName}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="text-xs font-semibold text-emerald-700">
                        Approved ({lv.reviewedBy || 'Admin'})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ASSIGNMENT APPROVALS & INTERNAL MARKS MATRIX */}
        {activeSection === 'assignments' && (
          <div className="space-y-6">
            {/* Quick Assignment Submission Approval Queue */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4" />
                    Assignment Submission Approval Queue
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Approve trainee assignment submissions, award internal marks, or return for revision
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start sm:self-auto">
                  {(
                    [
                      { id: 'Submitted', label: 'Awaiting Approval' },
                      { id: 'Needs Revision', label: 'Needs Revision' },
                      { id: 'Verified', label: 'Approved' },
                      { id: 'ALL', label: 'All' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSubmissionFilter(opt.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                        submissionFilter === opt.id
                          ? 'bg-[#1B365D] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {queueMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{queueMsg}</span>
                </div>
              )}

              {submissionQueue.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center border-t border-slate-100">
                  No assignment submissions matching this status. Use the Course-Wise Matrix below to update trainee assignments directly.
                </p>
              ) : (
                <div className="overflow-x-auto border-t border-slate-100 pt-2">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 pr-3">Trainee</th>
                        <th className="py-2.5 pr-3">Course</th>
                        <th className="py-2.5 pr-3">Current Status</th>
                        <th className="py-2.5 pr-3">Marks</th>
                        <th className="py-2.5 pr-3">Remarks / Submission Note</th>
                        <th className="py-2.5 text-right">Faculty Decision</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {submissionQueue.map(({ assignment, trainee, course }) => {
                        if (!trainee || !course) return null;
                        const key = `${trainee.id}-${course.code}`;
                        const markVal =
                          queueMarks[key] !== undefined
                            ? queueMarks[key]
                            : assignment.internalMarks !== null
                            ? String(assignment.internalMarks)
                            : '';
                        const remVal =
                          queueRemarks[key] !== undefined
                            ? queueRemarks[key]
                            : assignment.remarks;

                        return (
                          <tr key={assignment.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3">
                              <span className="font-mono font-semibold text-[#1B365D] block">
                                {trainee.rollNo}
                              </span>
                              <span className="font-medium text-slate-900">
                                {trainee.name}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-slate-700">
                              <span className="font-mono font-semibold mr-1">
                                {course.code}
                              </span>
                              {course.title}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`font-semibold ${
                                  assignment.status === 'Verified'
                                    ? 'text-emerald-700'
                                    : assignment.status === 'Submitted'
                                    ? 'text-sky-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {assignment.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="flex items-center gap-1 font-mono tabular-nums">
                                <input
                                  type="number"
                                  min={0}
                                  max={course.intMax}
                                  value={markVal}
                                  onChange={(e) =>
                                    setQueueMarks((prev) => ({
                                      ...prev,
                                      [key]: e.target.value,
                                    }))
                                  }
                                  placeholder="—"
                                  className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                                />
                                <span className="text-slate-500">/{course.intMax}</span>
                              </div>
                            </td>
                            <td className="py-2.5 pr-3">
                              <input
                                type="text"
                                value={remVal}
                                onChange={(e) =>
                                  setQueueRemarks((prev) => ({
                                    ...prev,
                                    [key]: e.target.value,
                                  }))
                                }
                                placeholder="Evaluation remarks..."
                                className="w-full min-w-[180px] rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
                              />
                            </td>
                            <td className="py-2.5 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleFacultySubmissionDecision(
                                      trainee.id,
                                      course.code,
                                      'Verified',
                                      assignment.internalMarks,
                                      assignment.remarks,
                                      course.intMax
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleFacultySubmissionDecision(
                                      trainee.id,
                                      course.code,
                                      'Needs Revision',
                                      assignment.internalMarks,
                                      assignment.remarks,
                                      course.intMax
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-800 text-xs font-semibold hover:bg-amber-50 whitespace-nowrap cursor-pointer"
                                >
                                  Revision
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Full Course-Wise Assignment Matrix */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4" />
                    SCERT Solan Course-Wise Assignment & Internal Marks Matrix
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Filter by Part I / Part II and Course Code, approve submissions, and record internal assessment marks
                  </p>
                </div>

                <button
                  type="button"
                  disabled={savingMatrix || matrixTrainees.length === 0}
                  onClick={handleSaveMatrix}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 self-start lg:self-auto cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  {savingMatrix ? 'Saving...' : 'Save Course Matrix'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <label className="md:col-span-3 text-xs font-medium text-slate-700">
                  D.El.Ed. Year
                  <select
                    value={matrixYear}
                    onChange={(e) => setMatrixYear(Number(e.target.value) as 1 | 2)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    <option value={1}>Part One (1st Year: 101–112)</option>
                    <option value={2}>Part Two (2nd Year: 201–211)</option>
                  </select>
                </label>

                <label className="md:col-span-5 text-xs font-medium text-slate-700">
                  SCERT Course Code & Title
                  <select
                    value={selectedCourseCode}
                    onChange={(e) => setSelectedCourseCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                  >
                    {yearCourses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}: {c.title} (Int Max: {c.intMax})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="md:col-span-4 space-y-1">
                  <span className="text-xs font-medium text-slate-700 block">
                    One-Click Bulk Status Toggle
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        'Verified',
                        'Submitted',
                        'Needs Revision',
                        'Not Submitted',
                      ] as AssignmentStatus[]
                    ).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={matrixTrainees.length === 0}
                        onClick={() => handleBulkStatusApply(st)}
                        className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                      >
                        All {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {matrixMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  {matrixMsg}
                </div>
              )}

              {matrixTrainees.length === 0 ? (
                <p className="text-xs text-slate-500 py-10 text-center">
                  No Part {matrixYear} trainees enrolled yet. Admin can enroll trainees in the Admin Roster to manage their course assignments.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 pr-3">Roll No.</th>
                        <th className="py-2.5 pr-3">Trainee Name</th>
                        <th className="py-2.5 pr-3">Submission Status</th>
                        <th className="py-2.5 pr-3">
                          Internal Marks (Max {activeCourse?.intMax ?? 30})
                        </th>
                        <th className="py-2.5">Evaluator Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {matrixTrainees.map((tr) => {
                        const row = draftAssignments[tr.id] || {
                          status: 'Not Submitted' as AssignmentStatus,
                          internalMarks: '',
                          remarks: '',
                        };
                        return (
                          <tr key={tr.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3 font-mono font-semibold text-[#1B365D]">
                              {tr.rollNo}
                            </td>
                            <td className="py-2.5 pr-3 font-medium text-slate-900">
                              {tr.name}
                            </td>
                            <td className="py-2.5 pr-3">
                              <select
                                value={row.status}
                                onChange={(e) =>
                                  setDraftAssignments((prev) => ({
                                    ...prev,
                                    [tr.id]: {
                                      ...row,
                                      status: e.target.value as AssignmentStatus,
                                    },
                                  }))
                                }
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                              >
                                <option value="Not Submitted">Not Submitted</option>
                                <option value="Submitted">Submitted</option>
                                <option value="Needs Revision">Needs Revision</option>
                                <option value="Verified">Verified (Approved)</option>
                              </select>
                            </td>
                            <td className="py-2.5 pr-3">
                              <input
                                type="number"
                                min={0}
                                max={activeCourse?.intMax ?? 100}
                                value={row.internalMarks}
                                placeholder="—"
                                onChange={(e) =>
                                  setDraftAssignments((prev) => ({
                                    ...prev,
                                    [tr.id]: { ...row, internalMarks: e.target.value },
                                  }))
                                }
                                className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
                              />
                            </td>
                            <td className="py-2.5">
                              <input
                                type="text"
                                value={row.remarks}
                                placeholder="Optional evaluation note..."
                                onChange={(e) =>
                                  setDraftAssignments((prev) => ({
                                    ...prev,
                                    [tr.id]: { ...row, remarks: e.target.value },
                                  }))
                                }
                                className="w-full min-w-[200px] rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: INTERNSHIP DIARIES (READ-ONLY VIEW FOR FACULTY) */}
        {activeSection === 'internship' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                <FileCheck2 className="w-4 h-4" />
                Trainee Internship & Observation Diaries (Read-Only View)
              </h3>
              <p className="text-xs text-slate-500">
                Course 112 (24-Day Observation) and Course 211 (84-Day Internship) entries. Diary verification and approval rights remain exclusively with Admin.
              </p>
            </div>

            {state.internshipLogs.length === 0 ? (
              <p className="text-xs text-slate-500 py-10 text-center">
                No internship or observation diary entries submitted yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {state.internshipLogs.map((log) => {
                  const tr = state.trainees.find((t) => t.id === log.traineeId);
                  return (
                    <div
                      key={log.id}
                      className="py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="text-xs flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#1B365D]">
                            {tr?.rollNo || '—'}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {tr?.name || 'Enrolled Trainee'}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono text-slate-600 tabular-nums">
                            {log.date}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{log.schoolName}</span>
                        </div>
                        <p className="text-xs text-slate-700">{log.notes}</p>
                        {log.componentsCompleted.length > 0 && (
                          <p className="text-[11px] text-[#1B365D] font-medium">
                            Part I Components: {log.componentsCompleted.join(' · ')}
                          </p>
                        )}
                        {log.lessonPlansCount > 0 && (
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                            Lesson Plans Taught: {log.lessonPlansCount}
                          </p>
                        )}
                      </div>

                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          log.verifiedByFaculty ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {log.verifiedByFaculty
                          ? 'Verified by Admin'
                          : 'Awaiting Admin Approval'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
