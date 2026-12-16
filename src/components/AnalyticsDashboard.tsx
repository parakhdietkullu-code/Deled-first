import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  MapPinOff,
  TrendingUp,
} from 'lucide-react';
import type { PortalState } from '../types.ts';

interface AnalyticsDashboardProps {
  state: PortalState;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({ state }) => {
  const [yearFilter, setYearFilter] = useState<'ALL' | 1 | 2>('ALL');
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);
  const [hoveredCourse, setHoveredCourse] = useState<string | null>(null);
  const [breachReasonFilter, setBreachReasonFilter] = useState<string>('ALL');

  const filteredTrainees = useMemo(
    () =>
      yearFilter === 'ALL'
        ? state.trainees
        : state.trainees.filter((t) => t.year === yearFilter),
    [state.trainees, yearFilter]
  );

  const traineeIds = useMemo(
    () => new Set(filteredTrainees.map((t) => t.id)),
    [filteredTrainees]
  );

  // 1. Daily Attendance Trend Series
  const dailyTrend = useMemo(() => {
    const byDate: Record<
      string,
      { date: string; present: number; late: number; halfOrLeave: number; absent: number }
    > = {};

    state.attendance.forEach((rec) => {
      if (!traineeIds.has(rec.traineeId)) return;
      if (!byDate[rec.date]) {
        byDate[rec.date] = {
          date: rec.date,
          present: 0,
          late: 0,
          halfOrLeave: 0,
          absent: 0,
        };
      }
      if (rec.status === 'Present') byDate[rec.date].present += 1;
      else if (rec.status === 'Late') byDate[rec.date].late += 1;
      else if (
        rec.status === 'Leave (L)' ||
        rec.status === 'Half-Day (HD)' ||
        rec.status === 'Incomplete / Half-Day'
      ) {
        byDate[rec.date].halfOrLeave += 1;
      } else if (rec.status === 'Absent') {
        byDate[rec.date].absent += 1;
      }
    });

    return Object.values(byDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-12);
  }, [state.attendance, traineeIds]);

  const activeDay = useMemo(() => {
    if (!dailyTrend.length) return null;
    return (
      dailyTrend.find((d) => d.date === hoveredDay) ||
      dailyTrend[dailyTrend.length - 1]
    );
  }, [dailyTrend, hoveredDay]);

  // 2. Geofence Breach Breakdown
  const filteredBreaches = useMemo(() => {
    return state.breachLogs.filter((b) => {
      if (yearFilter !== 'ALL' && b.year !== yearFilter) return false;
      if (breachReasonFilter !== 'ALL' && b.reason !== breachReasonFilter) return false;
      return true;
    });
  }, [state.breachLogs, yearFilter, breachReasonFilter]);

  const breachReasonCounts = useMemo(() => {
    const counts: Record<string, number> = {
      OUTSIDE_RADIUS: 0,
      MOCK_GPS_DETECTED: 0,
      WINDOW_LOCKED: 0,
      HOLIDAY_LOCKED: 0,
    };
    state.breachLogs.forEach((b) => {
      if (yearFilter !== 'ALL' && b.year !== yearFilter) return;
      counts[b.reason] = (counts[b.reason] || 0) + 1;
    });
    return counts;
  }, [state.breachLogs, yearFilter]);

  const totalBreaches = Object.values(breachReasonCounts).reduce((a, b) => a + b, 0);

  // 3. Course-wise Assignment Completion Statistics
  const courseStats = useMemo(() => {
    const targetYear = yearFilter === 'ALL' ? 1 : yearFilter;
    const courses = state.courses.filter((c) => c.year === targetYear);
    const enrolled = state.trainees.filter((t) => t.year === targetYear);
    const enrolledIds = new Set(enrolled.map((t) => t.id));

    return courses.map((c) => {
      const recs = state.assignments.filter(
        (a) => a.courseCode === c.code && enrolledIds.has(a.traineeId)
      );
      const verified = recs.filter((r) => r.status === 'Verified').length;
      const submitted = recs.filter((r) => r.status === 'Submitted').length;
      const revision = recs.filter((r) => r.status === 'Needs Revision').length;
      const notSubmitted = Math.max(
        0,
        enrolled.length - verified - submitted - revision
      );
      const scored = recs.filter((r) => r.internalMarks !== null);
      const avgMarks =
        scored.length > 0
          ? Math.round(
              scored.reduce((s, r) => s + (r.internalMarks || 0), 0) / scored.length
            )
          : null;
      return {
        code: c.code,
        title: c.title,
        intMax: c.intMax,
        enrolledCount: enrolled.length,
        total: enrolled.length || 1,
        verified,
        submitted,
        revision,
        notSubmitted,
        avgMarks,
      };
    });
  }, [state.courses, state.trainees, state.assignments, yearFilter]);

  const maxTrendTotal = Math.max(
    1,
    ...dailyTrend.map((d) => d.present + d.late + d.halfOrLeave + d.absent)
  );

  // KPI metrics
  const totalLogs = state.attendance.filter((a) => traineeIds.has(a.traineeId)).length;
  const presentOrLate = state.attendance.filter(
    (a) =>
      traineeIds.has(a.traineeId) &&
      (a.status === 'Present' || a.status === 'Late')
  ).length;
  const overallAttPct = totalLogs > 0 ? Math.round((presentOrLate / totalLogs) * 100) : 0;

  const verifiedAssignmentsCount = state.assignments.filter(
    (a) => traineeIds.has(a.traineeId) && a.status === 'Verified'
  ).length;
  const matchingAssignmentsCount = state.assignments.filter((a) =>
    traineeIds.has(a.traineeId)
  ).length;
  const totalAssignmentsCount = Math.max(1, matchingAssignmentsCount);

  return (
    <div className="space-y-6">
      {/* Analytics Filter Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div>
          <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
            <BarChart3 className="w-4 h-4" />
            Institutional Analytics & Telemetry
          </h3>
          <p className="text-xs text-slate-600">
            Attendance trends, geofence compliance breaches, and SCERT Solan assignment progress
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 self-start sm:self-auto">
          {[
            { id: 'ALL' as const, label: 'All Trainees' },
            { id: 1 as const, label: 'Part I (1st Yr)' },
            { id: 2 as const, label: 'Part II (2nd Yr)' },
          ].map((opt) => (
            <button
              key={String(opt.id)}
              type="button"
              onClick={() => setYearFilter(opt.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                yearFilter === opt.id
                  ? 'bg-[#1B365D] text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Enrolled Trainees</p>
          <p className="text-2xl font-bold text-[#1B365D] font-mono tabular-nums mt-1">
            {filteredTrainees.length}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {yearFilter === 'ALL' ? 'Part I & Part II combined' : `D.El.Ed. Part ${yearFilter}`}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Attendance Compliance</p>
          <p className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {overallAttPct}%
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {presentOrLate} / {totalLogs} check-ins verified
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Geofence Breaches</p>
          <p className="text-2xl font-bold text-red-700 font-mono tabular-nums mt-1">
            {totalBreaches}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Blocked radius / mock GPS events
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Assignments Approved</p>
          <p className="text-2xl font-bold text-[#1B365D] font-mono tabular-nums mt-1">
            {matchingAssignmentsCount > 0
              ? `${Math.round((verifiedAssignmentsCount / totalAssignmentsCount) * 100)}%`
              : '0%'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
            {verifiedAssignmentsCount} / {matchingAssignmentsCount} approved
          </p>
        </div>
      </div>

      {/* Charts Row: Attendance Trend + Geofence Breaches */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Chart 1: Interactive Daily Attendance Trend */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[#1B365D]" />
                Daily Attendance Trend (Stacked Working Days)
              </h4>
              <p className="text-xs text-slate-500">
                Hover or tap any day bar to inspect exact status breakdown
              </p>
            </div>
            {activeDay && (
              <div className="text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-slate-700">
                <span className="font-semibold text-[#1B365D]">{activeDay.date}</span> · P:{' '}
                <span className="text-emerald-700 font-semibold">{activeDay.present}</span> · LT:{' '}
                <span className="text-amber-700 font-semibold">{activeDay.late}</span> · L/HD:{' '}
                <span className="text-sky-700 font-semibold">{activeDay.halfOrLeave}</span> · A:{' '}
                <span className="text-red-700 font-semibold">{activeDay.absent}</span>
              </div>
            )}
          </div>

          {dailyTrend.length === 0 ? (
            <div className="h-56 border border-dashed border-slate-200 rounded-lg bg-slate-50/70 flex flex-col items-center justify-center text-center px-6">
              <p className="text-xs font-semibold text-slate-700">
                No Daily Attendance Records Yet
              </p>
              <p className="text-[11px] text-slate-500 mt-1 max-w-sm">
                Once trainees are enrolled and check in or out, daily attendance trends will populate automatically here.
              </p>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg
                viewBox="0 0 640 230"
                className="w-full min-w-[480px] h-56 select-none"
                role="img"
                aria-label="Daily Attendance Trend Chart"
              >
                {/* Horizontal Grid Lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = 185 - ratio * 155;
                  const val = Math.round(maxTrendTotal * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={40}
                        y1={y}
                        x2={620}
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray="3 3"
                      />
                      <text
                        x={32}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[10px] font-mono"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {dailyTrend.map((d, idx) => {
                  const slotW = 580 / Math.max(1, dailyTrend.length);
                  const barW = Math.min(28, slotW * 0.62);
                  const x = 44 + idx * slotW + (slotW - barW) / 2;
                  const scale = 155 / maxTrendTotal;

                  const hPresent = d.present * scale;
                  const hLate = d.late * scale;
                  const hHalf = d.halfOrLeave * scale;
                  const hAbsent = d.absent * scale;

                  const yPresent = 185 - hPresent;
                  const yLate = yPresent - hLate;
                  const yHalf = yLate - hHalf;
                  const yAbsent = yHalf - hAbsent;

                  const isHovered = activeDay?.date === d.date;

                  return (
                    <g
                      key={d.date}
                      onMouseEnter={() => setHoveredDay(d.date)}
                      onClick={() => setHoveredDay(d.date)}
                      className="cursor-pointer"
                    >
                      {isHovered && (
                        <rect
                          x={x - 4}
                          y={22}
                          width={barW + 8}
                          height={168}
                          rx={6}
                          fill="#F1F5F9"
                        />
                      )}
                      <rect x={x} y={yPresent} width={barW} height={hPresent} fill="#059669" rx={2} />
                      <rect x={x} y={yLate} width={barW} height={hLate} fill="#D97706" />
                      <rect x={x} y={yHalf} width={barW} height={hHalf} fill="#0284C7" />
                      <rect x={x} y={yAbsent} width={barW} height={hAbsent} fill="#DC2626" rx={2} />
                      <text
                        x={x + barW / 2}
                        y={205}
                        textAnchor="middle"
                        className={`text-[10px] font-mono ${
                          isHovered ? 'fill-[#1B365D] font-bold' : 'fill-slate-500'
                        }`}
                      >
                        {d.date.slice(5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Present
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-600" /> Late (10:11–10:30)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-600" /> Leave / Half-Day
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-red-600" /> Absent
            </span>
          </div>
        </div>

        {/* Chart 2: Geofence Breach Attempts Breakdown */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <MapPinOff className="w-4 h-4 text-red-600" />
                Geofence Breach & Lock Analytics
              </h4>
              <p className="text-xs text-slate-500">
                Click a category bar to filter the security incident log
              </p>
            </div>
            {breachReasonFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setBreachReasonFilter('ALL')}
                className="text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
              >
                Show All
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {[
              { key: 'OUTSIDE_RADIUS', label: 'Outside Geofence Radius', color: 'bg-red-600' },
              { key: 'MOCK_GPS_DETECTED', label: 'Mock GPS / Spoof Flagged', color: 'bg-amber-600' },
              { key: 'WINDOW_LOCKED', label: 'Outside Time Window (>10:30)', color: 'bg-[#1B365D]' },
              { key: 'HOLIDAY_LOCKED', label: 'Sunday / Holiday Locked', color: 'bg-slate-500' },
            ].map((item) => {
              const count = breachReasonCounts[item.key] || 0;
              const pct = totalBreaches > 0 ? Math.round((count / totalBreaches) * 100) : 0;
              const selected = breachReasonFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() =>
                    setBreachReasonFilter(selected ? 'ALL' : item.key)
                  }
                  className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#1B365D] bg-slate-50'
                      : 'border-slate-100 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800">{item.label}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color} transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="border-t border-slate-100 pt-3 max-h-44 overflow-y-auto space-y-2">
            {filteredBreaches.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-3">
                No breach attempts for this filter.
              </p>
            ) : (
              filteredBreaches.slice(0, 6).map((b) => (
                <div
                  key={b.id}
                  className="text-xs p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-start justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {b.traineeName}{' '}
                      <span className="font-mono text-slate-500">({b.rollNo})</span>
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {b.reason.replace(/_/g, ' ')} · {b.targetLocationName}
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums text-[11px] shrink-0">
                    <p className="font-semibold text-red-700">{b.distanceMeters}m</p>
                    <p className="text-slate-500">{b.date} {b.time}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Chart 3: Course-Wise SCERT Solan Assignment Completion */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Course-Wise Assignment Completion (SCERT Solan — Part {yearFilter === 2 ? 'Two' : 'One'})
            </h4>
            <p className="text-xs text-slate-500">
              {yearFilter === 'ALL'
                ? 'Showing Part One (101–112). Select Part II above to inspect 2nd Year courses (201–211).'
                : `Showing all ${courseStats.length} prescribed courses for D.El.Ed. Part ${yearFilter}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Verified
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-600" /> Submitted
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Needs Revision
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-slate-300" /> Not Submitted
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {courseStats.map((c) => {
            const pVer = (c.verified / c.total) * 100;
            const pSub = (c.submitted / c.total) * 100;
            const pRev = (c.revision / c.total) * 100;
            const isActive = hoveredCourse === c.code;
            return (
              <div
                key={c.code}
                onMouseEnter={() => setHoveredCourse(c.code)}
                onMouseLeave={() => setHoveredCourse(null)}
                className={`p-3 rounded-lg border transition-colors ${
                  isActive ? 'border-[#1B365D] bg-slate-50/70' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2 text-xs mb-1.5">
                  <div className="min-w-0">
                    <span className="font-mono font-bold text-[#1B365D] mr-1.5">
                      {c.code}
                    </span>
                    <span className="font-medium text-slate-900 truncate">
                      {c.title}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-600 shrink-0">
                    {c.avgMarks !== null ? `Avg ${c.avgMarks}/${c.intMax}` : `Max ${c.intMax}`}
                  </span>
                </div>

                <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden flex">
                  <div
                    className="bg-emerald-600 h-full"
                    style={{ width: `${pVer}%` }}
                    title={`Verified: ${c.verified}`}
                  />
                  <div
                    className="bg-sky-600 h-full"
                    style={{ width: `${pSub}%` }}
                    title={`Submitted: ${c.submitted}`}
                  />
                  <div
                    className="bg-amber-500 h-full"
                    style={{ width: `${pRev}%` }}
                    title={`Needs Revision: ${c.revision}`}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono tabular-nums mt-1.5">
                  <span>
                    {c.enrolledCount === 0
                      ? '0 trainees enrolled'
                      : `V:${c.verified} · S:${c.submitted} · R:${c.revision} · NS:${c.notSubmitted}`}
                  </span>
                  <span className="font-semibold text-slate-700">
                    {c.enrolledCount === 0
                      ? '—'
                      : `${Math.round(((c.verified + c.submitted) / c.total) * 100)}% Submitted`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {totalBreaches > 0 && (
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            All geofence breach attempts and 10:15 AM absentee sweeps are retained in the institutional audit trail for Principal & Nodal Officer review.
          </span>
        </div>
      )}
    </div>
  );
};
