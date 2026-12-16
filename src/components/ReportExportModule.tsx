import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Download, FileSpreadsheet, FileText, HardDriveDownload, Upload } from 'lucide-react';
import type { PortalState } from '../types.ts';
import { GoogleDriveSyncPanel } from './GoogleDriveSyncPanel.tsx';
import { apiRestoreState } from '../utils/portalApi.ts';

interface ReportExportModuleProps {
  state: PortalState;
  onRefreshState?: (next: PortalState) => void;
}

export const ReportExportModule: React.FC<ReportExportModuleProps> = ({
  state,
  onRefreshState,
}) => {
  const [reportType, setReportType] = useState<'MUSTER_ROLL' | 'INTERNAL_ASSESSMENT'>(
    'MUSTER_ROLL'
  );
  const [batchFilter, setBatchFilter] = useState<'ALL' | '1' | '2'>('1');
  const [courseFilter, setCourseFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>('2026-12-01');
  const [endDate, setEndDate] = useState<string>('2026-12-16');
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const filteredTrainees = useMemo(
    () =>
      state.trainees.filter((t) =>
        batchFilter === 'ALL' ? true : String(t.year) === batchFilter
      ),
    [state.trainees, batchFilter]
  );

  const availableCourses = useMemo(
    () =>
      state.courses.filter((c) =>
        batchFilter === 'ALL' ? true : String(c.year) === batchFilter
      ),
    [state.courses, batchFilter]
  );

  // Compile Attendance Muster Roll rows
  const musterRows = useMemo(() => {
    return filteredTrainees.map((t) => {
      const recs = state.attendance.filter(
        (a) => a.traineeId === t.id && a.date >= startDate && a.date <= endDate
      );
      const present = recs.filter((r) => r.status === 'Present').length;
      const late = recs.filter((r) => r.status === 'Late').length;
      const halfOrLeave = recs.filter(
        (r) =>
          r.status === 'Leave (L)' ||
          r.status === 'Half-Day (HD)' ||
          r.status === 'Incomplete / Half-Day'
      ).length;
      const absent = recs.filter((r) => r.status === 'Absent').length;
      const total = recs.length;
      const score = recs.reduce((acc, r) => {
        if (r.status === 'Present' || r.status === 'Late') return acc + 1;
        if (r.status === 'Half-Day (HD)' || r.status === 'Incomplete / Half-Day')
          return acc + 0.5;
        return acc;
      }, 0);
      const pct = total > 0 ? Math.round((score / total) * 100) : 0;

      return {
        rollNo: t.rollNo,
        name: t.name,
        batch: `Part ${t.year} (${t.batch})`,
        school: t.assignedSchoolName,
        workingDays: total,
        present,
        late,
        leaveOrHalfDay: halfOrLeave,
        absent,
        attendancePct: `${pct}%`,
      };
    });
  }, [filteredTrainees, state.attendance, startDate, endDate]);

  // Compile Internal Assessment rows
  const assessmentRows = useMemo(() => {
    const rows: Array<{
      rollNo: string;
      name: string;
      batch: string;
      courseCode: string;
      courseTitle: string;
      status: string;
      internalMarks: string;
      maxMarks: number;
      remarks: string;
    }> = [];

    filteredTrainees.forEach((t) => {
      const courses = state.courses.filter(
        (c) =>
          c.year === t.year && (courseFilter === 'ALL' || c.code === courseFilter)
      );
      courses.forEach((c) => {
        const rec = state.assignments.find(
          (a) => a.traineeId === t.id && a.courseCode === c.code
        );
        rows.push({
          rollNo: t.rollNo,
          name: t.name,
          batch: `Part ${t.year} (${t.batch})`,
          courseCode: c.code,
          courseTitle: c.title,
          status: rec?.status || 'Not Submitted',
          internalMarks:
            rec?.internalMarks !== null && rec?.internalMarks !== undefined
              ? String(rec.internalMarks)
              : '—',
          maxMarks: c.intMax,
          remarks: rec?.remarks || '—',
        });
      });
    });

    return rows;
  }, [filteredTrainees, state.courses, state.assignments, courseFilter]);

  const buildExcelReport = () => {
    const wb = XLSX.utils.book_new();
    let fileName: string;
    if (reportType === 'MUSTER_ROLL') {
      const ws = XLSX.utils.json_to_sheet(
        musterRows.map((r) => ({
          'Roll No.': r.rollNo,
          'Trainee Name': r.name,
          Batch: r.batch,
          'Practicing School': r.school,
          'Working Days': r.workingDays,
          Present: r.present,
          Late: r.late,
          'Leave / Half-Day': r.leaveOrHalfDay,
          Absent: r.absent,
          'Attendance %': r.attendancePct,
        }))
      );
      XLSX.utils.book_append_sheet(wb, ws, 'Attendance Muster Roll');
      fileName = `DIET_Kullu_Muster_Roll_${startDate}_to_${endDate}.xlsx`;
    } else {
      const ws = XLSX.utils.json_to_sheet(
        assessmentRows.map((r) => ({
          'Roll No.': r.rollNo,
          'Trainee Name': r.name,
          Batch: r.batch,
          'Course Code': r.courseCode,
          'Course Title': r.courseTitle,
          'Submission Status': r.status,
          'Internal Marks': r.internalMarks,
          'Max Marks': r.maxMarks,
          Remarks: r.remarks,
        }))
      );
      XLSX.utils.book_append_sheet(wb, ws, 'SCERT Internal Assessment');
      fileName = `DIET_Kullu_Internal_Assessment_Part${batchFilter}_${courseFilter}.xlsx`;
    }
    const arrayBuffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const mimeType =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    return {
      fileName,
      mimeType,
      blob: new Blob([arrayBuffer], { type: mimeType }),
    };
  };

  const handleDownloadExcel = () => {
    const { fileName, blob } = buildExcelReport();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setExportMsg(
      reportType === 'MUSTER_ROLL'
        ? `Excel Muster Roll (${musterRows.length} trainees) downloaded successfully.`
        : `Excel Internal Assessment sheet (${assessmentRows.length} entries) downloaded successfully.`
    );
  };

  const buildPdfReport = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    doc.setFontSize(14);
    doc.setTextColor(27, 54, 93);
    doc.text(
      'District Institute of Education and Training (DIET) Kullu, Jarad (H.P.)',
      40,
      40
    );

    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    const subtitle =
      reportType === 'MUSTER_ROLL'
        ? `Monthly Attendance Muster Roll | Batch: ${
            batchFilter === 'ALL' ? 'Part I & Part II' : `Part ${batchFilter}`
          } | Period: ${startDate} to ${endDate}`
        : `SCERT Solan Internal Assessment & Assignment Report | Batch: ${
            batchFilter === 'ALL' ? 'Part I & Part II' : `Part ${batchFilter}`
          } | Course: ${courseFilter}`;
    doc.text(subtitle, 40, 58);

    if (reportType === 'MUSTER_ROLL') {
      autoTable(doc, {
        startY: 74,
        head: [
          [
            'Roll No.',
            'Trainee Name',
            'Batch',
            'Practicing School',
            'Days',
            'Present',
            'Late',
            'Leave/HD',
            'Absent',
            'Att. %',
          ],
        ],
        body: musterRows.map((r) => [
          r.rollNo,
          r.name,
          r.batch,
          r.school,
          r.workingDays,
          r.present,
          r.late,
          r.leaveOrHalfDay,
          r.absent,
          r.attendancePct,
        ]),
        headStyles: { fillColor: [27, 54, 93], fontSize: 8.5 },
        styles: { fontSize: 8, cellPadding: 4 },
      });
    } else {
      autoTable(doc, {
        startY: 74,
        head: [
          [
            'Roll No.',
            'Trainee Name',
            'Batch',
            'Code',
            'Course Title',
            'Status',
            'Marks',
            'Max',
            'Remarks',
          ],
        ],
        body: assessmentRows.map((r) => [
          r.rollNo,
          r.name,
          r.batch,
          r.courseCode,
          r.courseTitle,
          r.status,
          r.internalMarks,
          r.maxMarks,
          r.remarks,
        ]),
        headStyles: { fillColor: [27, 54, 93], fontSize: 8.5 },
        styles: { fontSize: 7.5, cellPadding: 3.5 },
      });
    }

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
        ?.finalY || 480;
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      'Generated via DIET Kullu D.El.Ed. Portal | Nodal Officer / Coordinator Support: Sh. Ajeet Bodh (+91-9805170709)',
      40,
      Math.min(560, finalY + 26)
    );
    doc.text('Principal / Nodal Officer Signature', 640, Math.min(560, finalY + 26));

    const fileName =
      reportType === 'MUSTER_ROLL'
        ? `DIET_Kullu_Muster_Roll_${startDate}_to_${endDate}.pdf`
        : `DIET_Kullu_Internal_Assessment_Part${batchFilter}_${courseFilter}.pdf`;
    const blob = doc.output('blob');
    return { fileName, mimeType: 'application/pdf', blob };
  };

  const handleDownloadPdf = () => {
    const { fileName, blob } = buildPdfReport();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setExportMsg(`PDF report (${fileName}) generated and downloaded.`);
  };

  const handleDownloadLocalBackup = () => {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
    const fileName = `DIET_Kullu_Portal_Backup_${stamp}.json`;
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    setExportMsg(`Full local portal backup (${fileName}) downloaded.`);
  };

  const handleRestoreLocalBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as PortalState;
      const result = await apiRestoreState(parsed);
      if (!result.ok) {
        setExportMsg(result.error || 'Invalid DIET Kullu backup JSON file.');
        return;
      }
      onRefreshState?.(result.state);
      setExportMsg(`Portal data restored cleanly from "${file.name}".`);
    } catch {
      setExportMsg('Could not read backup file. Please select a valid .json portal backup.');
    }
  };

  return (
    <div className="space-y-6">
      <GoogleDriveSyncPanel
        state={state}
        onRefreshState={onRefreshState}
        buildExcelReport={buildExcelReport}
        buildPdfReport={buildPdfReport}
      />

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#1B365D] flex items-center gap-2">
            <HardDriveDownload className="w-4 h-4" />
            Free Offline JSON Backup & Restore
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Download or restore a complete portal snapshot locally without any cloud sign-in or paid storage
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadLocalBackup}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#1B365D]" />
            Download Backup (.json)
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Restore Backup (.json)
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleRestoreLocalBackup}
              className="sr-only"
            />
          </label>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
              <FileText className="w-4 h-4" />
              Official Report Generator (PDF & Excel)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Compile monthly attendance muster rolls or SCERT Solan internal assessment sheets with custom filters
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-emerald-700 bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              Export Official PDF
            </button>
          </div>
        </div>

        {/* Filters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
          <label className="text-xs font-medium text-slate-700">
            Report Type
            <select
              value={reportType}
              onChange={(e) =>
                setReportType(
                  e.target.value as 'MUSTER_ROLL' | 'INTERNAL_ASSESSMENT'
                )
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="MUSTER_ROLL">Monthly Attendance Muster Roll</option>
              <option value="INTERNAL_ASSESSMENT">
                Internal Assessment & Assignment Marks
              </option>
            </select>
          </label>

          <label className="text-xs font-medium text-slate-700">
            Batch / Year
            <select
              value={batchFilter}
              onChange={(e) => {
                setBatchFilter(e.target.value as 'ALL' | '1' | '2');
                setCourseFilter('ALL');
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
            >
              <option value="1">Part One (1st Year – 2025-27)</option>
              <option value="2">Part Two (2nd Year – 2024-26)</option>
              <option value="ALL">All Batches (Part I & II)</option>
            </select>
          </label>

          <label className="text-xs font-medium text-slate-700">
            Course Filter
            <select
              disabled={reportType === 'MUSTER_ROLL'}
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium disabled:bg-slate-100"
            >
              <option value="ALL">All Courses</option>
              {availableCourses.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.title}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs font-medium text-slate-700">
            From Date
            <input
              type="date"
              disabled={reportType === 'INTERNAL_ASSESSMENT'}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums disabled:bg-slate-100"
            />
          </label>

          <label className="text-xs font-medium text-slate-700">
            To Date
            <input
              type="date"
              disabled={reportType === 'INTERNAL_ASSESSMENT'}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums disabled:bg-slate-100"
            />
          </label>
        </div>

        {exportMsg && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
            {exportMsg}
          </div>
        )}

        {/* Compiled Data Preview */}
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          {reportType === 'MUSTER_ROLL' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Roll No.</th>
                  <th className="py-2.5 px-3">Trainee Name</th>
                  <th className="py-2.5 px-3">Batch</th>
                  <th className="py-2.5 px-3">Practicing School</th>
                  <th className="py-2.5 px-3 text-right">Days</th>
                  <th className="py-2.5 px-3 text-right">Present</th>
                  <th className="py-2.5 px-3 text-right">Late</th>
                  <th className="py-2.5 px-3 text-right">Leave/HD</th>
                  <th className="py-2.5 px-3 text-right">Absent</th>
                  <th className="py-2.5 px-3 text-right">Att. %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {musterRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 px-4 text-center text-xs text-slate-500">
                      No trainees enrolled for the selected batch. Enroll trainees in the Admin Roster to generate and export Muster Rolls.
                    </td>
                  </tr>
                ) : (
                  musterRows.map((r) => (
                    <tr key={r.rollNo} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-mono font-semibold text-[#1B365D]">
                        {r.rollNo}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900">{r.name}</td>
                      <td className="py-2 px-3 text-slate-600">{r.batch}</td>
                      <td className="py-2 px-3 text-slate-600">{r.school}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{r.workingDays}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        {r.present}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-amber-700">
                        {r.late}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-sky-700">
                        {r.leaveOrHalfDay}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-red-700">
                        {r.absent}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {r.attendancePct}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-3">Roll No.</th>
                  <th className="py-2.5 px-3">Trainee Name</th>
                  <th className="py-2.5 px-3">Course</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Internal Marks</th>
                  <th className="py-2.5 px-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {assessmentRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-xs text-slate-500">
                      No trainee assessment entries available for this filter. Enroll trainees first to compile SCERT internal marks.
                    </td>
                  </tr>
                ) : (
                  assessmentRows.slice(0, 40).map((r, i) => (
                    <tr key={`${r.rollNo}-${r.courseCode}-${i}`} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-mono font-semibold text-[#1B365D]">
                        {r.rollNo}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900">{r.name}</td>
                      <td className="py-2 px-3 text-slate-700">
                        <span className="font-mono font-semibold mr-1">{r.courseCode}</span>
                        {r.courseTitle}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-800">{r.status}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {r.internalMarks} / {r.maxMarks}
                      </td>
                      <td className="py-2 px-3 text-slate-600">{r.remarks}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
