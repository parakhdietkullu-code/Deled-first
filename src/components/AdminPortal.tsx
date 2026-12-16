import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BarChart3,
  BellRing,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  KeyRound,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  AssignmentStatus,
  HolidayCategory,
  PortalState,
  Trainee,
} from '../types.ts';
import { AnalyticsDashboard } from './AnalyticsDashboard.tsx';
import { ReportExportModule } from './ReportExportModule.tsx';
import {
  apiAbsenteeSweep,
  apiAddHoliday,
  apiAdminChangePassword,
  apiAllocateInternshipSchool,
  apiBulkTrainees,
  apiCreateFaculty,
  apiDecideLeave,
  apiDeleteFaculty,
  apiDeleteGeofence,
  apiDeleteHoliday,
  apiDeleteTrainee,
  apiResetFacultyPassword,
  apiResetState,
  apiResetTraineePassword,
  apiSaveAssignments,
  apiSaveGeofence,
  apiSendTestSms,
  apiToggleFacultyActive,
  apiToggleHoliday,
  apiToggleInternshipWindow,
  apiToggleVerifyInternshipLog,
  apiTraineeTabSetPassword,
  apiUpdateSmsConfig,
} from '../utils/portalApi.ts';

interface AdminPortalProps {
  state: PortalState;
  activeSection: string;
  onSectionChange: (section: string) => void;
  onRefreshState: (next: PortalState) => void;
  adminEnvLocked: boolean;
  traineeTabConfigured?: boolean;
  traineeTabEnvLocked?: boolean;
  onLockAdmin: () => void;
  onLockTraineeTab?: () => void;
  onAuthChanged?: () => void;
}

function generateSecureCredentialPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  const buf = new Uint32Array(10);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join('');
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  state,
  activeSection,
  onSectionChange,
  onRefreshState,
  adminEnvLocked,
  traineeTabConfigured = false,
  traineeTabEnvLocked = false,
  onLockAdmin,
  onLockTraineeTab,
  onAuthChanged,
}) => {
  // Absentee Sweep state
  const [sweepDate, setSweepDate] = useState('2026-12-16');
  const [sweepNotice, setSweepNotice] = useState<string | null>(null);

  const handleRunAbsenteeSweep = async () => {
    setSweepNotice(null);
    const data = await apiAbsenteeSweep(sweepDate);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setSweepNotice(
        `10:15 AM Absentee Sweep executed for ${sweepDate}: ${data.triggeredCount} alerts logged.`
      );
    }
  };

  const handleResetDemo = async () => {
    const data = await apiResetState();
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setSweepNotice('Portal dataset reset to clean institutional defaults.');
    }
  };

  // Single Trainee Enrollment Form State
  const practicingSchools = useMemo(
    () => state.geofences.filter((g) => g.type === 'PRACTICING_SCHOOL'),
    [state.geofences]
  );

  const [singleForm, setSingleForm] = useState({
    rollNo: '',
    name: '',
    year: '1' as '1' | '2',
    gender: 'Female' as 'Female' | 'Male',
    mobile: '',
    email: '',
    password: '',
  });
  const [showTraineePass, setShowTraineePass] = useState(false);
  const [singleMsg, setSingleMsg] = useState<string | null>(null);
  const [singleErr, setSingleErr] = useState<string | null>(null);
  const [issuedTraineeCreds, setIssuedTraineeCreds] = useState<Array<{
    rollNo: string;
    name: string;
    year: number;
    password: string;
  }> | null>(null);
  const [copiedTraineeCreds, setCopiedTraineeCreds] = useState(false);
  const [resetTraineeId, setResetTraineeId] = useState<string | null>(null);
  const [resetTraineePass, setResetTraineePass] = useState('');

  const handleAddSingleTrainee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSingleMsg(null);
    setSingleErr(null);
    setCopiedTraineeCreds(false);
    const cleanPass = singleForm.password.trim();
    if (cleanPass.length < 6) {
      setSingleErr('Trainee password must be at least 6 characters.');
      return;
    }
    const yearNum: 1 | 2 = singleForm.year === '2' ? 2 : 1;
    const data = await apiBulkTrainees(
      [
        {
          rollNo: singleForm.rollNo.trim(),
          name: singleForm.name.trim(),
          year: yearNum,
          batch: yearNum === 1 ? '2025-27' : '2024-26',
          gender: singleForm.gender,
          mobile: singleForm.mobile.trim() || '9816000000',
          email:
            singleForm.email.trim() ||
            `${singleForm.rollNo.trim().toLowerCase()}@dietkullu.edu.in`,
          assignedSchoolId: '',
          assignedSchoolName: 'Not Allocated',
          schoolLat: 0,
          schoolLng: 0,
          password: cleanPass,
        },
      ],
      'ADMIN'
    );
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setIssuedTraineeCreds(
        data.issuedCredentials && data.issuedCredentials.length > 0
          ? data.issuedCredentials
          : [
              {
                rollNo: singleForm.rollNo.trim(),
                name: singleForm.name.trim(),
                year: yearNum,
                password: cleanPass,
              },
            ]
      );
      setSingleMsg(
        `Enrolled ${singleForm.name.trim()} (${singleForm.rollNo.trim()}) into D.El.Ed. Part ${yearNum} with sign-in password.`
      );
      setSingleForm((prev) => ({
        ...prev,
        rollNo: '',
        name: '',
        mobile: '',
        email: '',
        password: '',
      }));
    } else {
      setSingleErr(data.error || 'Could not enroll trainee.');
    }
  };

  const handleDeleteTrainee = async (id: string, name: string) => {
    const data = await apiDeleteTrainee(id);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setUploadMsg(`Removed trainee "${name}" from portal roster.`);
    }
  };

  const handleResetTraineePass = async (tr: Trainee) => {
    setSingleErr(null);
    setUploadMsg(null);
    setCopiedTraineeCreds(false);
    const cleanPass = resetTraineePass.trim();
    if (cleanPass.length < 6) {
      setSingleErr('New trainee password must be at least 6 characters.');
      return;
    }
    const data = await apiResetTraineePassword(tr.id, cleanPass, 'ADMIN');
    if (data.ok) {
      if (data.state) onRefreshState(data.state);
      setIssuedTraineeCreds([
        {
          rollNo: tr.rollNo,
          name: tr.name,
          year: tr.year,
          password: cleanPass,
        },
      ]);
      setResetTraineeId(null);
      setResetTraineePass('');
      setUploadMsg(`Updated password for ${tr.name} (${tr.rollNo}).`);
    } else {
      setSingleErr(data.error || 'Could not reset trainee password.');
    }
  };

  const handleCopyTraineeCreds = async () => {
    if (!issuedTraineeCreds || issuedTraineeCreds.length === 0) return;
    const text = issuedTraineeCreds
      .map(
        (c) =>
          `DIET Kullu Trainee Login — Part ${c.year}\nName: ${c.name}\nRoll No.: ${c.rollNo}\nPassword: ${c.password}`
      )
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTraineeCreds(true);
    } catch {
      setCopiedTraineeCreds(false);
    }
  };

  // CSV / Excel Bulk Upload State
  const [parsedRoster, setParsedRoster] = useState<
    Array<Partial<Trainee> & { password?: string }>
  >([]);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [rosterFilter, setRosterFilter] = useState('');

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadMsg(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

      const mapped: Array<Partial<Trainee> & { password?: string }> = rows
        .map((r) => {
          const yearRaw = String(r['Batch/Year'] || r['Year'] || '1');
          const year: 1 | 2 = yearRaw.includes('2') ? 2 : 1;
          const rawPass = String(r['Password'] || r['password'] || '').trim();
          return {
            rollNo: String(r['Roll No.'] || r['Roll No'] || r['rollNo'] || '').trim(),
            name: String(r['Name'] || r['name'] || '').trim(),
            year,
            batch: String(r['Batch'] || (year === 1 ? '2025-27' : '2024-26')),
            gender: (
              String(r['Gender'] || 'Female').toLowerCase() === 'male'
                ? 'Male'
                : 'Female'
            ) as 'Male' | 'Female',
            mobile: String(r['Mobile No.'] || r['Mobile'] || r['mobile'] || ''),
            email: String(r['Email'] || r['email'] || ''),
            assignedSchoolName: String(
              r['Assigned Internship School'] || r['School'] || ''
            ).trim(),
            schoolLat: Number(r['School Lat'] || r['Lat'] || 0),
            schoolLng: Number(r['School Lng'] || r['Lng'] || 0),
            ...(rawPass ? { password: rawPass } : {}),
          };
        })
        .filter((x) => x.rollNo && x.name);

      setParsedRoster(mapped);
      setUploadMsg(
        `Parsed ${mapped.length} trainee rows from ${file.name}. Click "Import & Upsert Roster" to save (blank Password cells get auto-generated passwords).`
      );
    } catch {
      setUploadMsg('Could not parse file. Please use the CSV/Excel template columns.');
    }
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      {
        'Roll No.': 'DE25-101',
        Name: 'Ananya Thakur',
        'Batch/Year': '1',
        Gender: 'Female',
        'Mobile No.': '9816411001',
        Email: 'ananya.thakur@dietkullu.edu.in',
        Password: 'ChangeMe101',
      },
      {
        'Roll No.': 'DE24-201',
        Name: 'Diksha Verma',
        'Batch/Year': '2',
        Gender: 'Female',
        'Mobile No.': '9816522001',
        Email: 'diksha.verma@dietkullu.edu.in',
        Password: 'ChangeMe201',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Roster Template');
    XLSX.writeFile(wb, 'DIET_Kullu_Trainee_Roster_Template.csv');
  };

  const handleCommitRoster = async () => {
    if (parsedRoster.length === 0) return;
    setCopiedTraineeCreds(false);
    const data = await apiBulkTrainees(parsedRoster, 'ADMIN');
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setParsedRoster([]);
      setUploadMsg(
        `Roster synchronized: ${data.added} added, ${data.updated} updated.`
      );
      if (data.issuedCredentials && data.issuedCredentials.length > 0) {
        setIssuedTraineeCreds(data.issuedCredentials);
      }
    }
  };

  const filteredTrainees = useMemo(() => {
    const q = rosterFilter.toLowerCase().trim();
    if (!q) return state.trainees;
    return state.trainees.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.rollNo.toLowerCase().includes(q) ||
        t.assignedSchoolName.toLowerCase().includes(q)
    );
  }, [state.trainees, rosterFilter]);

  // Admin Approvals Authority: Leave Approvals & Assignment Submission Approvals
  const [leaveFilter, setLeaveFilter] = useState<'Pending' | 'ALL' | 'Approved' | 'Rejected'>('Pending');
  const [approvalNotice, setApprovalNotice] = useState<string | null>(null);

  const filteredLeaves = useMemo(
    () =>
      state.leaves.filter((l) =>
        leaveFilter === 'ALL' ? true : l.status === leaveFilter
      ),
    [state.leaves, leaveFilter]
  );

  const handleAdminLeaveDecision = async (
    id: string,
    status: 'Approved' | 'Rejected'
  ) => {
    setApprovalNotice(null);
    const data = await apiDecideLeave(
      id,
      status,
      'Principal / Nodal Officer (Admin)',
      'ADMIN'
    );
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setApprovalNotice(
        `Leave request ${status.toLowerCase()} by Admin. Attendance register and alert log synchronized.`
      );
    }
  };

  // Pending Assignment Submissions Queue + Admin Course-Wise Approval Matrix
  const [submissionFilter, setSubmissionFilter] = useState<
    'Submitted' | 'ALL' | 'Needs Revision' | 'Verified'
  >('Submitted');
  const [queueMarks, setQueueMarks] = useState<Record<string, string>>({});
  const [queueRemarks, setQueueRemarks] = useState<Record<string, string>>({});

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

  const handleAdminSubmissionDecision = async (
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

    setApprovalNotice(null);
    const data = await apiSaveAssignments([
      {
        traineeId,
        courseCode,
        status: nextStatus,
        internalMarks: Number.isNaN(parsedMark as number) ? null : parsedMark,
        remarks:
          remark ||
          (nextStatus === 'Verified'
            ? 'Approved by Principal / Nodal Officer (Admin)'
            : 'Returned for revision by Admin'),
        updatedBy: 'Principal / Nodal Officer (Admin)',
      },
    ], 'ADMIN');
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setApprovalNotice(
        `Course ${courseCode} submission marked "${nextStatus}" by Admin.`
      );
    }
  };

  // Admin Full Assignment Matrix Controls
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
        updatedBy: 'Principal / Nodal Officer (Admin)',
      };
    });

    const data = await apiSaveAssignments(updates, 'ADMIN');
    setSavingMatrix(false);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setMatrixMsg(
        `Approved & saved Course ${activeCourse.code} records for ${updates.length} trainees.`
      );
    } else {
      setMatrixMsg(data.error || 'Failed to save assignment approvals.');
    }
  };

  // Geofence Form State (Campus + Practicing School Management)
  const [geoForm, setGeoForm] = useState({
    id: '',
    name: '',
    code: '',
    block: 'Bhunter',
    lat: '31.8842',
    lng: '77.1453',
    radiusMeters: '150',
  });
  const [geoMsg, setGeoMsg] = useState<string | null>(null);

  const handleSaveGeofence = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeoMsg(null);
    const data = await apiSaveGeofence({
      id: geoForm.id || undefined,
      name: geoForm.name,
      code: geoForm.code,
      type: geoForm.id === 'diet-kullu-jarad' ? 'CAMPUS' : 'PRACTICING_SCHOOL',
      block: geoForm.block,
      lat: Number(geoForm.lat),
      lng: Number(geoForm.lng),
      radiusMeters: Number(geoForm.radiusMeters),
    });
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setGeoMsg(`Saved location configuration for ${geoForm.name}.`);
      setGeoForm({
        id: '',
        name: '',
        code: '',
        block: 'Bhunter',
        lat: '31.8842',
        lng: '77.1453',
        radiusMeters: '150',
      });
    }
  };

  // Dedicated Internship School Allocation Tab State
  const [schoolForm, setSchoolForm] = useState({
    id: '',
    name: '',
    code: '',
    block: 'Bhunter',
    lat: '31.8842',
    lng: '77.1453',
    radiusMeters: '150',
  });
  const [schoolNotice, setSchoolNotice] = useState<string | null>(null);
  const [allocFilterYear, setAllocFilterYear] = useState<'ALL' | 1 | 2>('ALL');
  const [allocFilterStatus, setAllocFilterStatus] = useState<'ALL' | 'UNALLOCATED' | 'ALLOCATED'>('ALL');
  const [allocSearch, setAllocSearch] = useState('');
  const [selectedTraineeIds, setSelectedTraineeIds] = useState<string[]>([]);
  const [bulkSchoolId, setBulkSchoolId] = useState<string>('');
  const [rowSchoolSelections, setRowSchoolSelections] = useState<Record<string, string>>({});
  const [allocNotice, setAllocNotice] = useState<string | null>(null);

  useEffect(() => {
    if (bulkSchoolId && !practicingSchools.some((s) => s.id === bulkSchoolId)) {
      setBulkSchoolId(practicingSchools[0]?.id || '');
    } else if (!bulkSchoolId && practicingSchools[0]) {
      setBulkSchoolId(practicingSchools[0].id);
    }
  }, [practicingSchools, bulkSchoolId]);

  useEffect(() => {
    const nextRows: Record<string, string> = {};
    state.trainees.forEach((t) => {
      nextRows[t.id] = t.assignedSchoolId || '';
    });
    setRowSchoolSelections(nextRows);
  }, [state.trainees]);

  const handleSaveInternshipSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setSchoolNotice(null);
    const data = await apiSaveGeofence({
      id: schoolForm.id || undefined,
      name: schoolForm.name.trim(),
      code: schoolForm.code.trim(),
      type: 'PRACTICING_SCHOOL',
      block: schoolForm.block.trim() || 'Kullu',
      lat: Number(schoolForm.lat),
      lng: Number(schoolForm.lng),
      radiusMeters: Number(schoolForm.radiusMeters),
    });
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setSchoolNotice(`Saved internship school "${schoolForm.name.trim()}".`);
      setSchoolForm({
        id: '',
        name: '',
        code: '',
        block: 'Bhunter',
        lat: '31.8842',
        lng: '77.1453',
        radiusMeters: '150',
      });
    }
  };

  const handleDeleteInternshipSchool = async (id: string, name: string) => {
    setSchoolNotice(null);
    const data = await apiDeleteGeofence(id);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setSchoolNotice(`Removed "${name}". Trainees previously assigned to it are now unallocated.`);
    } else {
      setSchoolNotice(data.error || 'Could not remove school.');
    }
  };

  const filteredAllocTrainees = useMemo(() => {
    const q = allocSearch.toLowerCase().trim();
    return state.trainees.filter((t) => {
      if (allocFilterYear !== 'ALL' && t.year !== allocFilterYear) return false;
      const isAllocated = Boolean(t.assignedSchoolId);
      if (allocFilterStatus === 'UNALLOCATED' && isAllocated) return false;
      if (allocFilterStatus === 'ALLOCATED' && !isAllocated) return false;
      if (q) {
        return (
          t.name.toLowerCase().includes(q) ||
          t.rollNo.toLowerCase().includes(q) ||
          t.assignedSchoolName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [state.trainees, allocFilterYear, allocFilterStatus, allocSearch]);

  const handleAllocateTrainees = async (traineeIds: string[], schoolId: string) => {
    if (traineeIds.length === 0) return;
    setAllocNotice(null);
    const data = await apiAllocateInternshipSchool({ traineeIds, schoolId });
    if (data.ok && data.state) {
      onRefreshState(data.state);
      const schoolName = schoolId
        ? practicingSchools.find((s) => s.id === schoolId)?.name || 'selected school'
        : 'Not Allocated';
      setAllocNotice(
        schoolId
          ? `Allocated "${schoolName}" to ${data.updatedCount ?? traineeIds.length} trainee(s).`
          : `Cleared school allocation for ${data.updatedCount ?? traineeIds.length} trainee(s).`
      );
      setSelectedTraineeIds([]);
    } else {
      setAllocNotice(data.error || 'Failed to update school allocation.');
    }
  };

  const handleToggleInternshipWindow = async (year: 1 | 2, active: boolean) => {
    const data = await apiToggleInternshipWindow(year, active);
    if (data.ok && data.state) onRefreshState(data.state);
  };

  // Holiday Management
  const [holidayCatFilter, setHolidayCatFilter] = useState<'ALL' | HolidayCategory>('ALL');
  const [newHolDate, setNewHolDate] = useState('2026-10-22');
  const [newHolName, setNewHolName] = useState('');
  const [newHolCat, setNewHolCat] = useState<HolidayCategory>('LOCAL_KULLU');
  const [holMsg, setHolMsg] = useState<string | null>(null);

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setHolMsg(null);
    const data = await apiAddHoliday({
      date: newHolDate,
      name: newHolName,
      category: newHolCat,
      note: newHolCat === 'LOCAL_KULLU' ? 'District Kullu Local Holiday' : undefined,
    });
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setNewHolName('');
      setHolMsg('Holiday added to 2026 calendar.');
    } else {
      setHolMsg(data.error || 'Could not add holiday.');
    }
  };

  const handleToggleHoliday = async (id: string) => {
    const data = await apiToggleHoliday(id);
    if (data.ok && data.state) onRefreshState(data.state);
  };

  const handleDeleteHoliday = async (id: string) => {
    const data = await apiDeleteHoliday(id);
    if (data.ok && data.state) onRefreshState(data.state);
  };

  // SMS Gateway state
  const [smsMsg, setSmsMsg] = useState<string | null>(null);

  const handleSaveSmsConfig = async (
    patch: Partial<PortalState['smsConfig']>
  ) => {
    const data = await apiUpdateSmsConfig(patch);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setSmsMsg('Alert & Gateway configuration updated.');
    }
  };

  const handleSendTestSms = async () => {
    const data = await apiSendTestSms({
      recipientName: 'Sh. Ajeet Bodh (Nodal Test)',
      mobile: '9805170709',
    });
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setSmsMsg('Test alert dispatched and recorded in Outbox Log.');
    }
  };

  // Teachers / Faculty Registration & Admin Security Controls
  const [facForm, setFacForm] = useState({
    name: '',
    designation: 'Lecturer',
    subject: '',
    mobile: '',
    loginId: '',
    password: '',
  });
  const [showFacPassword, setShowFacPassword] = useState(false);
  const [facError, setFacError] = useState<string | null>(null);
  const [facNotice, setFacNotice] = useState<string | null>(null);
  const [issuedCreds, setIssuedCreds] = useState<{
    name: string;
    designation: string;
    loginId: string;
    password: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [resetFacId, setResetFacId] = useState<string | null>(null);
  const [resetFacPass, setResetFacPass] = useState('');

  const [adminPassForm, setAdminPassForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [adminPassNotice, setAdminPassNotice] = useState<string | null>(null);
  const [adminPassError, setAdminPassError] = useState<string | null>(null);

  const suggestLoginIdFromName = (fullName: string): string => {
    const cleaned = fullName
      .toLowerCase()
      .replace(/^(sh\.?|smt\.?|dr\.?|prof\.?|mr\.?|ms\.?)\s+/i, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (cleaned.length === 0) return '';
    return cleaned.slice(0, 2).join('.');
  };

  const handleRegisterFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    setFacError(null);
    setFacNotice(null);
    setCopiedCreds(false);

    const data = await apiCreateFaculty({
      name: facForm.name.trim(),
      designation: facForm.designation.trim() || 'Lecturer',
      subject: facForm.subject.trim(),
      mobile: facForm.mobile.trim() || '9816000000',
      loginId: facForm.loginId.trim(),
      password: facForm.password.trim(),
    });

    if (data.ok && data.state && data.member) {
      onRefreshState(data.state);
      onAuthChanged?.();
      setIssuedCreds({
        name: data.member.name,
        designation: data.member.designation,
        loginId: data.member.loginId,
        password: facForm.password.trim(),
      });
      setFacNotice(`Registered ${data.member.name} and issued login credentials.`);
      setFacForm({
        name: '',
        designation: 'Lecturer',
        subject: '',
        mobile: '',
        loginId: '',
        password: '',
      });
    } else {
      setFacError(data.error || 'Could not register faculty member.');
    }
  };

  const handleToggleFaculty = async (id: string) => {
    setFacError(null);
    setFacNotice(null);
    const data = await apiToggleFacultyActive(id);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setFacNotice(
        `${data.member?.name || 'Faculty'} account is now ${
          data.member?.active ? 'Active' : 'Suspended'
        }.`
      );
    } else {
      setFacError(data.error || 'Could not update faculty status.');
    }
  };

  const handleResetFacultyPass = async (member: {
    id: string;
    name: string;
    designation: string;
    loginId: string;
  }) => {
    setFacError(null);
    setFacNotice(null);
    setCopiedCreds(false);
    const cleanPass = resetFacPass.trim();
    const data = await apiResetFacultyPassword(member.id, cleanPass);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setIssuedCreds({
        name: member.name,
        designation: member.designation,
        loginId: member.loginId,
        password: cleanPass,
      });
      setResetFacId(null);
      setResetFacPass('');
      setFacNotice(`Password reset for ${member.name}. Share the updated credentials below.`);
    } else {
      setFacError(data.error || 'Could not reset password.');
    }
  };

  const handleRemoveFaculty = async (id: string, name: string) => {
    setFacError(null);
    setFacNotice(null);
    const data = await apiDeleteFaculty(id);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      onAuthChanged?.();
      setFacNotice(`Removed "${name}" from Faculty directory.`);
    } else {
      setFacError(data.error || 'Could not remove faculty account.');
    }
  };

  const handleCopyIssuedCredentials = async () => {
    if (!issuedCreds) return;
    const text = `DIET Kullu Portal — Faculty Login Credentials\nName: ${issuedCreds.name} (${issuedCreds.designation})\nLogin ID: ${issuedCreds.loginId}\nPassword: ${issuedCreds.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
    } catch {
      setCopiedCreds(false);
    }
  };

  const handleChangeAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminPassError(null);
    setAdminPassNotice(null);
    if (adminPassForm.newPassword.trim().length < 6) {
      setAdminPassError('New Admin password must be at least 6 characters.');
      return;
    }
    if (adminPassForm.newPassword.trim() !== adminPassForm.confirmPassword.trim()) {
      setAdminPassError('New password and confirmation do not match.');
      return;
    }
    const res = await apiAdminChangePassword(
      adminPassForm.currentPassword,
      adminPassForm.newPassword
    );
    if (res.ok) {
      setAdminPassForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setAdminPassNotice('Admin password updated successfully.');
    } else {
      setAdminPassError(res.error || 'Failed to update Admin password.');
    }
  };

  const [trTabPassForm, setTrTabPassForm] = useState({
    newPassword: '',
    confirmPassword: '',
  });
  const [showAdminTrTabPass, setShowAdminTrTabPass] = useState(false);
  const [trTabPassNotice, setTrTabPassNotice] = useState<string | null>(null);
  const [trTabPassError, setTrTabPassError] = useState<string | null>(null);

  const handleSetTraineeTabPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrTabPassError(null);
    setTrTabPassNotice(null);
    const clean = trTabPassForm.newPassword.trim();
    if (clean.length < 6) {
      setTrTabPassError('Trainees tab lock password must be at least 6 characters.');
      return;
    }
    if (clean !== trTabPassForm.confirmPassword.trim()) {
      setTrTabPassError('New lock password and confirmation do not match.');
      return;
    }
    const res = await apiTraineeTabSetPassword(clean, 'ADMIN');
    if (res.ok) {
      setTrTabPassForm({ newPassword: '', confirmPassword: '' });
      onLockTraineeTab?.();
      onAuthChanged?.();
      setTrTabPassNotice(
        'Trainees tab lock password saved. Both Trainee – Part I and Part II tabs are now locked with this password.'
      );
    } else {
      setTrTabPassError(res.error || 'Failed to save Trainees tab lock password.');
    }
  };

  const pendingLeavesCount = state.leaves.filter((l) => l.status === 'Pending').length;
  const pendingSubmissionsCount = state.assignments.filter(
    (a) => a.status === 'Submitted'
  ).length;
  const unverifiedLogsCount = state.internshipLogs.filter(
    (l) => !l.verifiedByFaculty
  ).length;
  const totalPendingApprovals =
    pendingLeavesCount + pendingSubmissionsCount + unverifiedLogsCount;
  const unallocatedTraineesCount = state.trainees.filter(
    (t) => !t.assignedSchoolId
  ).length;

  const handleAdminVerifyDiaryLog = async (id: string) => {
    setApprovalNotice(null);
    const data = await apiToggleVerifyInternshipLog(id, 'ADMIN');
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setApprovalNotice('Internship diary verification status updated by Admin.');
    }
  };

  const tabs = [
    { id: 'analytics', label: 'Analytics & Command', icon: BarChart3 },
    {
      id: 'approvals',
      label: 'Leave, Diary & Assignment Approvals',
      count: totalPendingApprovals,
      icon: ShieldCheck,
    },
    {
      id: 'roster',
      label: 'Trainee Roster & Upload',
      count: state.trainees.length,
      icon: Users,
    },
    {
      id: 'allocation',
      label: 'Internship School Allocation',
      count: practicingSchools.length,
      icon: Building2,
    },
    {
      id: 'faculty',
      label: 'Teachers & Security',
      count: state.faculty.length,
      icon: KeyRound,
    },
    { id: 'geofences', label: 'Geofences & Windows', icon: MapPin },
    { id: 'calendar', label: '2026 HP Holidays', icon: Calendar },
    { id: 'sms', label: 'SMS Gateway & Outbox', icon: MessageSquare },
    { id: 'reports', label: 'Drive & Export Reports', icon: FileSpreadsheet },
  ];

  const localHolidaysCount = state.holidays.filter(
    (h) => h.category === 'LOCAL_KULLU' && h.enabled
  ).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Workspace Sidebar Rail (Desktop) & Scrollable Strip (Mobile) */}
      <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-3 lg:sticky lg:top-6 space-y-3">
        <div className="px-2 pt-1 pb-2 border-b border-slate-100 hidden lg:block">
          <p className="text-xs font-semibold text-[#1B365D]">
            Admin Command Workspace
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Principal & Nodal Officer Controls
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
            <span>Pending Leaves</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {pendingLeavesCount}
            </span>
          </div>
          <div className="hidden lg:flex items-center justify-between">
            <span>Assignment Submissions</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {pendingSubmissionsCount}
            </span>
          </div>
          <div className="hidden lg:flex items-center justify-between">
            <span>Registered Teachers</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900">
              {state.faculty.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onLockAdmin}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Admin Portal
          </button>
        </div>
      </aside>

      {/* Main Content Canvas */}
      <div className="lg:col-span-9 space-y-6 min-w-0">
        {/* TAB 1: ANALYTICS & ADMIN COMMAND */}
        {activeSection === 'analytics' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#1B365D]">
                  Principal & Nodal Officer Command Controls
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Execute the automated 10:15 AM absentee alert sweep, review approvals, or reset records
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="date"
                  value={sweepDate}
                  onChange={(e) => setSweepDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleRunAbsenteeSweep}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Run 10:15 AM Absentee Sweep
                </button>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Portal Data
                </button>
              </div>
            </div>

            {state.trainees.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#1B365D]">
                    No Trainees Enrolled Yet
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Start by adding individual D.El.Ed. trainees or uploading your Part I & Part II batch CSV/Excel roster.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSectionChange('roster')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Enroll Trainees
                </button>
              </div>
            )}

            {totalPendingApprovals > 0 && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className="text-xs text-slate-700">
                  <span className="font-semibold text-[#1B365D]">
                    Action Required:
                  </span>{' '}
                  {pendingLeavesCount} pending leave requests, {pendingSubmissionsCount} submitted assignments, and {unverifiedLogsCount} unverified internship diaries awaiting Admin review.
                </p>
                <button
                  type="button"
                  onClick={() => onSectionChange('approvals')}
                  className="px-3.5 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Review Approvals
                </button>
              </div>
            )}

            {sweepNotice && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
                {sweepNotice}
              </div>
            )}

            <AnalyticsDashboard state={state} />
          </div>
        )}

        {/* TAB 2: ADMIN APPROVALS AUTHORITY (LEAVES + ASSIGNMENT SUBMISSIONS) */}
        {activeSection === 'approvals' && (
          <div className="space-y-6">
            {approvalNotice && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{approvalNotice}</span>
              </div>
            )}

            {/* Leave Approval Queue */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#1B365D]">
                    Admin Leave Approval Authority
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Approve or reject Full-Day and Half-Day trainee leave requests with automatic attendance & alert updates
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start sm:self-auto">
                  {(['Pending', 'ALL', 'Approved', 'Rejected'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setLeaveFilter(f)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                        leaveFilter === f
                          ? 'bg-[#1B365D] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f === 'ALL' ? 'All' : f}
                    </button>
                  ))}
                </div>
              </div>

              {filteredLeaves.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center border-t border-slate-100">
                  No leave applications in this filter. Trainee leave requests submitted from the Trainee Portal appear here for Admin approval.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border-t border-slate-100">
                  {filteredLeaves.map((lv) => (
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
                          {lv.startDate}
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

                      <div className="flex items-center gap-2 shrink-0">
                        {lv.status === 'Pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAdminLeaveDecision(lv.id, 'Approved')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approve Leave
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAdminLeaveDecision(lv.id, 'Rejected')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 whitespace-nowrap cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </>
                        ) : (
                          <div className="flex items-center gap-3">
                            <span
                              className={`text-xs font-semibold ${
                                lv.status === 'Approved'
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {lv.status} ({lv.reviewedBy})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleAdminLeaveDecision(
                                  lv.id,
                                  lv.status === 'Approved' ? 'Rejected' : 'Approved'
                                )
                              }
                              className="text-xs font-medium text-[#1B365D] hover:underline whitespace-nowrap cursor-pointer"
                            >
                              Override
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Assignment Submission Approval Queue */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4" />
                    Assignment Submission Approval Queue
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Verify trainee assignment submissions, award internal marks, or return for revision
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

              {submissionQueue.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center border-t border-slate-100">
                  No assignment submissions matching this status. Trainees can submit course assignments from the Trainee Portal or Admin can update records in the matrix below.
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
                        <th className="py-2.5 text-right">Admin Decision</th>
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
                                    handleAdminSubmissionDecision(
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
                                    handleAdminSubmissionDecision(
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

            {/* Full Course-Wise Assignment Approval Matrix */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D]">
                    Course-Wise Assignment Approval & Internal Marks Matrix
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Bulk-approve submissions and record official SCERT Solan internal assessment marks
                  </p>
                </div>

                <button
                  type="button"
                  disabled={savingMatrix || matrixTrainees.length === 0}
                  onClick={handleSaveMatrix}
                  className="px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 self-start lg:self-auto whitespace-nowrap cursor-pointer"
                >
                  {savingMatrix ? 'Saving...' : 'Save Approved Matrix'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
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
                    Bulk Action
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
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
                  {matrixMsg}
                </div>
              )}

              {matrixTrainees.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center border-t border-slate-100">
                  No D.El.Ed. Part {matrixYear} trainees enrolled yet. Enroll trainees in the Roster tab to approve course assignments.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 pr-3">Roll No.</th>
                        <th className="py-2.5 pr-3">Trainee Name</th>
                        <th className="py-2.5 pr-3">Approval Status</th>
                        <th className="py-2.5 pr-3">
                          Internal Marks (Max {activeCourse?.intMax ?? 30})
                        </th>
                        <th className="py-2.5">Admin Remarks</th>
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
                                placeholder="Evaluation note..."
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

            {/* Admin-Only Internship & Observation Diary Verification */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <FileCheck2 className="w-4 h-4" />
                    Internship & Observation Diary Approval Authority (Admin Only)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Verify Course 112 (24-Day Observation) and Course 211 (84-Day Internship) daily entries submitted by trainees
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600 tabular-nums">
                  {unverifiedLogsCount} pending · {state.internshipLogs.length - unverifiedLogsCount} verified
                </span>
              </div>

              {state.internshipLogs.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center border-t border-slate-100">
                  No internship or observation diary entries submitted yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 border-t border-slate-100">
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

                        <button
                          type="button"
                          onClick={() => handleAdminVerifyDiaryLog(log.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 cursor-pointer border ${
                            log.verifiedByFaculty
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-[#1B365D] border-[#1B365D] text-white'
                          }`}
                        >
                          {log.verifiedByFaculty
                            ? 'Verified (Click to Undo)'
                            : 'Approve & Verify'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ROSTER, SINGLE ENROLLMENT & CSV BULK UPLOAD */}
        {activeSection === 'roster' && (
          <div className="space-y-6">
            {issuedTraineeCreds && issuedTraineeCreds.length > 0 && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-emerald-900 flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-emerald-700" />
                      Issued Trainee Sign-In Credentials ({issuedTraineeCreds.length})
                    </h3>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      Provide these Roll No. and Password credentials so trainees can sign in to Part I or Part II.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyTraineeCreds}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedTraineeCreds ? 'Copied' : 'Copy Credentials'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIssuedTraineeCreds(null)}
                      className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-900 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto bg-white border border-emerald-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-emerald-100 text-[11px] font-semibold text-slate-500">
                        <th className="py-2 px-3">Roll No.</th>
                        <th className="py-2 px-3">Trainee Name</th>
                        <th className="py-2 px-3">Batch</th>
                        <th className="py-2 px-3">Issued Password</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-emerald-100">
                      {issuedTraineeCreds.map((cred) => (
                        <tr key={cred.rollNo}>
                          <td className="py-2 px-3 font-mono font-bold text-[#1B365D] select-all">
                            {cred.rollNo}
                          </td>
                          <td className="py-2 px-3 font-medium text-slate-900">
                            {cred.name}
                          </td>
                          <td className="py-2 px-3 text-slate-600">
                            Part {cred.year}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-emerald-800 select-all">
                            {cred.password}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Single Trainee Enrollment Form */}
            <form
              onSubmit={handleAddSingleTrainee}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                  <UserPlus className="w-4 h-4" />
                  Enroll Trainee (Individual Registration)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Register a D.El.Ed. Part I or Part II trainee and assign their sign-in password (registered Teachers can also enroll trainees in Faculty Portal)
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  Roll No.
                  <input
                    required
                    type="text"
                    value={singleForm.rollNo}
                    onChange={(e) =>
                      setSingleForm({ ...singleForm, rollNo: e.target.value })
                    }
                    placeholder="e.g. DE25-101"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Full Name
                  <input
                    required
                    type="text"
                    value={singleForm.name}
                    onChange={(e) =>
                      setSingleForm({ ...singleForm, name: e.target.value })
                    }
                    placeholder="Trainee full name"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  D.El.Ed. Year
                  <select
                    value={singleForm.year}
                    onChange={(e) =>
                      setSingleForm({
                        ...singleForm,
                        year: e.target.value as '1' | '2',
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="1">Part I (1st Year · 2025-27)</option>
                    <option value="2">Part II (2nd Year · 2024-26)</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Gender
                  <select
                    value={singleForm.gender}
                    onChange={(e) =>
                      setSingleForm({
                        ...singleForm,
                        gender: e.target.value as 'Female' | 'Male',
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Mobile No.
                  <input
                    type="tel"
                    value={singleForm.mobile}
                    onChange={(e) =>
                      setSingleForm({ ...singleForm, mobile: e.target.value })
                    }
                    placeholder="10-digit mobile"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  Email (Optional)
                  <input
                    type="email"
                    value={singleForm.email}
                    onChange={(e) =>
                      setSingleForm({ ...singleForm, email: e.target.value })
                    }
                    placeholder="name@dietkullu.edu.in"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>
                <div className="sm:col-span-2 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700">
                      Assign Trainee Password (min 6 chars)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSingleForm({
                          ...singleForm,
                          password: generateSecureCredentialPassword(),
                        });
                        setShowTraineePass(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B365D] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Generate Password
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      required
                      minLength={6}
                      type={showTraineePass ? 'text' : 'password'}
                      value={singleForm.password}
                      onChange={(e) =>
                        setSingleForm({ ...singleForm, password: e.target.value })
                      }
                      placeholder="Enter or generate trainee password..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTraineePass((prev) => !prev)}
                      aria-label={showTraineePass ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showTraineePass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Trainee to Roster
                  </button>
                  {singleErr && (
                    <span className="text-xs font-medium text-red-700">{singleErr}</span>
                  )}
                  {singleMsg && (
                    <span className="text-xs font-medium text-emerald-700">
                      {singleMsg}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSectionChange('allocation')}
                  className="text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
                >
                  Allocate Internship Schools Separately →
                </button>
              </div>
            </form>

            {/* Bulk CSV/Excel Upload & Trainee Directory */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <Users className="w-4 h-4" />
                    Bulk Upload & Enrolled Trainee Directory
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Upload CSV/Excel columns: Roll No., Name, Batch/Year, Gender, Mobile No., Email (internship schools can be allocated separately)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download CSV Template
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 py-3 border-y border-slate-100">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Select CSV or Excel File
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    onChange={handleFileUpload}
                    className="sr-only"
                  />
                </label>

                {parsedRoster.length > 0 && (
                  <button
                    type="button"
                    onClick={handleCommitRoster}
                    className="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                  >
                    Import & Upsert {parsedRoster.length} Trainees
                  </button>
                )}

                {uploadMsg && (
                  <span className="text-xs font-medium text-slate-700">{uploadMsg}</span>
                )}
              </div>

              <div className="flex items-center justify-between gap-3">
                <input
                  type="text"
                  value={rosterFilter}
                  onChange={(e) => setRosterFilter(e.target.value)}
                  placeholder="Search by Roll No., Trainee Name, or Allocated School..."
                  className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                  {filteredTrainees.length} trainees
                </span>
              </div>

              {filteredTrainees.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  {state.trainees.length === 0
                    ? 'No trainees enrolled yet. Use the form above or upload a CSV/Excel roster to add your batch.'
                    : 'No trainees match your search filter.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 pr-3">Roll No.</th>
                        <th className="py-2.5 pr-3">Name</th>
                        <th className="py-2.5 pr-3">Batch / Yr</th>
                        <th className="py-2.5 pr-3">Mobile</th>
                        <th className="py-2.5 pr-3">Internship School</th>
                        <th className="py-2.5 pr-3">School GPS</th>
                        <th className="py-2.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredTrainees.map((t) => (
                        <React.Fragment key={t.id}>
                          <tr className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3 font-mono font-semibold text-[#1B365D]">
                              {t.rollNo}
                            </td>
                            <td className="py-2.5 pr-3 font-medium text-slate-900">
                              {t.name}{' '}
                              <span className="text-[11px] text-slate-500">
                                ({t.gender[0]})
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600">
                              Part {t.year} · {t.batch}
                            </td>
                            <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700">
                              +91-{t.mobile}
                            </td>
                            <td className="py-2.5 pr-3">
                              {t.assignedSchoolId ? (
                                <span className="text-slate-700 font-medium">
                                  {t.assignedSchoolName}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onSectionChange('allocation')}
                                  className="text-amber-700 font-semibold hover:underline cursor-pointer"
                                >
                                  Not Allocated (Assign)
                                </button>
                              )}
                            </td>
                            <td className="py-2.5 pr-3 font-mono tabular-nums text-[11px] text-slate-600">
                              {t.assignedSchoolId && t.schoolLat !== 0
                                ? `${t.schoolLat.toFixed(4)}, ${t.schoolLng.toFixed(4)}`
                                : '—'}
                            </td>
                            <td className="py-2.5 text-right">
                              <div className="inline-flex items-center gap-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setResetTraineeId(
                                      resetTraineeId === t.id ? null : t.id
                                    );
                                    setResetTraineePass(
                                      generateSecureCredentialPassword()
                                    );
                                  }}
                                  className="text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer whitespace-nowrap"
                                >
                                  Reset Password
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTrainee(t.id, t.name)}
                                  title="Remove trainee"
                                  className="text-red-600 hover:text-red-800 inline-flex items-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          {resetTraineeId === t.id && (
                            <tr>
                              <td colSpan={7} className="pb-3 pt-1">
                                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                  <input
                                    type="text"
                                    value={resetTraineePass}
                                    onChange={(e) =>
                                      setResetTraineePass(e.target.value)
                                    }
                                    placeholder="New password for trainee (min 6 chars)"
                                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setResetTraineePass(
                                        generateSecureCredentialPassword()
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                  >
                                    Generate
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleResetTraineePass(t)}
                                    className="px-3 py-1.5 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                                  >
                                    Save & Issue
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setResetTraineeId(null);
                                      setResetTraineePass('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg text-xs text-slate-600 hover:underline cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: DEDICATED INTERNSHIP SCHOOL REGISTRATION & ALLOCATION */}
        {activeSection === 'allocation' && (
          <div className="space-y-6">
            {/* Panel 1: Register & Manage Internship Schools */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSaveInternshipSchool}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div>
                  <h2 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <Building2 className="w-4 h-4" />
                    {schoolForm.id ? 'Edit Internship School' : 'Add Internship School'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Add practicing schools with GPS coordinates before allocating them to trainees
                  </p>
                </div>

                <label className="block text-xs font-medium text-slate-700">
                  School Name
                  <input
                    required
                    type="text"
                    value={schoolForm.name}
                    onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
                    placeholder="e.g. GSSS Bhunter / GPS Jarad"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-slate-700">
                    School Code / UDISE
                    <input
                      type="text"
                      value={schoolForm.code}
                      onChange={(e) => setSchoolForm({ ...schoolForm, code: e.target.value })}
                      placeholder="e.g. KLU-SCH-01"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Education Block
                    <input
                      type="text"
                      value={schoolForm.block}
                      onChange={(e) => setSchoolForm({ ...schoolForm, block: e.target.value })}
                      placeholder="Bhunter / Kullu-I"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <label className="text-xs font-medium text-slate-700">
                    Latitude
                    <input
                      required
                      type="number"
                      step="0.00001"
                      value={schoolForm.lat}
                      onChange={(e) => setSchoolForm({ ...schoolForm, lat: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Longitude
                    <input
                      required
                      type="number"
                      step="0.00001"
                      value={schoolForm.lng}
                      onChange={(e) => setSchoolForm({ ...schoolForm, lng: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Radius (m)
                    <input
                      required
                      type="number"
                      min={50}
                      max={1000}
                      value={schoolForm.radiusMeters}
                      onChange={(e) =>
                        setSchoolForm({ ...schoolForm, radiusMeters: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 py-2 px-3 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                  >
                    {schoolForm.id ? 'Update School' : 'Add Internship School'}
                  </button>
                  {schoolForm.id && (
                    <button
                      type="button"
                      onClick={() =>
                        setSchoolForm({
                          id: '',
                          name: '',
                          code: '',
                          block: 'Bhunter',
                          lat: '31.8842',
                          lng: '77.1453',
                          radiusMeters: '150',
                        })
                      }
                      className="py-2 px-3 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                {schoolNotice && (
                  <p className="text-xs text-emerald-700 font-medium">{schoolNotice}</p>
                )}
              </form>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Registered Internship Schools ({practicingSchools.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Only schools added by Admin appear here for trainee allocation
                    </p>
                  </div>
                </div>

                {practicingSchools.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/70 px-4">
                    <p className="text-xs font-semibold text-slate-700">
                      No Internship Schools Added Yet
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Use the form on the left to add practicing schools with their GPS coordinates, then allocate trainees below.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {practicingSchools.map((s) => {
                      const assignedCount = state.trainees.filter(
                        (t) => t.assignedSchoolId === s.id
                      ).length;
                      return (
                        <div
                          key={s.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">
                              {s.name}{' '}
                              <span className="font-mono text-[11px] text-slate-500">
                                ({s.code})
                              </span>
                            </p>
                            <p className="font-mono text-[11px] text-slate-600 tabular-nums mt-0.5">
                              {s.lat.toFixed(5)}, {s.lng.toFixed(5)} · Radius: {s.radiusMeters}m · Block: {s.block} · {assignedCount} allocated
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setSchoolForm({
                                  id: s.id,
                                  name: s.name,
                                  code: s.code,
                                  block: s.block,
                                  lat: String(s.lat),
                                  lng: String(s.lng),
                                  radiusMeters: String(s.radiusMeters),
                                })
                              }
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteInternshipSchool(s.id, s.name)}
                              title="Remove internship school"
                              className="px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Panel 2: Allocate Internship School to Trainees */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D]">
                    Allocate Internship School to Enrolled Trainees
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Internship stations are scheduled for allotment in May 2027. Pre-register schools and assign trainees individually or in bulk for Course 112 (24-Day) & Course 211 (84-Day).
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-600 tabular-nums">
                  {unallocatedTraineesCount} unallocated · {state.trainees.length - unallocatedTraineesCount} allocated
                </span>
              </div>

              {/* Filter & Bulk Allocation Controls */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl items-end">
                <label className="lg:col-span-2 text-xs font-medium text-slate-700">
                  Batch Filter
                  <select
                    value={String(allocFilterYear)}
                    onChange={(e) =>
                      setAllocFilterYear(
                        e.target.value === 'ALL'
                          ? 'ALL'
                          : (Number(e.target.value) as 1 | 2)
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="ALL">All Batches</option>
                    <option value="1">Part I (1st Yr)</option>
                    <option value="2">Part II (2nd Yr)</option>
                  </select>
                </label>

                <label className="lg:col-span-2 text-xs font-medium text-slate-700">
                  Status Filter
                  <select
                    value={allocFilterStatus}
                    onChange={(e) =>
                      setAllocFilterStatus(
                        e.target.value as 'ALL' | 'UNALLOCATED' | 'ALLOCATED'
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="ALL">All Trainees</option>
                    <option value="UNALLOCATED">Unallocated Only</option>
                    <option value="ALLOCATED">Allocated Only</option>
                  </select>
                </label>

                <label className="lg:col-span-3 text-xs font-medium text-slate-700">
                  Search Trainee
                  <input
                    type="text"
                    value={allocSearch}
                    onChange={(e) => setAllocSearch(e.target.value)}
                    placeholder="Roll No. or Name..."
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </label>

                <label className="lg:col-span-3 text-xs font-medium text-slate-700">
                  Target Internship School
                  <select
                    value={bulkSchoolId}
                    onChange={(e) => setBulkSchoolId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="">— Clear Allocation (Unassign) —</option>
                    {practicingSchools.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="lg:col-span-2">
                  <button
                    type="button"
                    disabled={selectedTraineeIds.length === 0}
                    onClick={() => handleAllocateTrainees(selectedTraineeIds, bulkSchoolId)}
                    className="w-full py-2 px-3 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] disabled:opacity-50 cursor-pointer"
                  >
                    Allocate Selected ({selectedTraineeIds.length})
                  </button>
                </div>
              </div>

              {allocNotice && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{allocNotice}</span>
                </div>
              )}

              {state.trainees.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    No trainees enrolled yet. Enroll trainees first in the Trainee Roster tab, then allocate their internship schools here.
                  </p>
                  <button
                    type="button"
                    onClick={() => onSectionChange('roster')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Go to Trainee Roster
                  </button>
                </div>
              ) : filteredAllocTrainees.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No trainees match the current filter.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 pr-3 w-8">
                          <input
                            type="checkbox"
                            checked={
                              filteredAllocTrainees.length > 0 &&
                              filteredAllocTrainees.every((t) =>
                                selectedTraineeIds.includes(t.id)
                              )
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedTraineeIds(
                                  filteredAllocTrainees.map((t) => t.id)
                                );
                              } else {
                                setSelectedTraineeIds([]);
                              }
                            }}
                          />
                        </th>
                        <th className="py-2.5 pr-3">Roll No.</th>
                        <th className="py-2.5 pr-3">Trainee Name</th>
                        <th className="py-2.5 pr-3">Batch</th>
                        <th className="py-2.5 pr-3">Current Allocation</th>
                        <th className="py-2.5 pr-3">Allocate Internship School</th>
                        <th className="py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredAllocTrainees.map((t) => {
                        const checked = selectedTraineeIds.includes(t.id);
                        const draftSchoolId = rowSchoolSelections[t.id] ?? t.assignedSchoolId ?? '';
                        return (
                          <tr key={t.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedTraineeIds((prev) => [...prev, t.id]);
                                  } else {
                                    setSelectedTraineeIds((prev) =>
                                      prev.filter((id) => id !== t.id)
                                    );
                                  }
                                }}
                              />
                            </td>
                            <td className="py-2.5 pr-3 font-mono font-semibold text-[#1B365D]">
                              {t.rollNo}
                            </td>
                            <td className="py-2.5 pr-3 font-medium text-slate-900">
                              {t.name}
                            </td>
                            <td className="py-2.5 pr-3 text-slate-600">
                              Part {t.year} · {t.batch}
                            </td>
                            <td className="py-2.5 pr-3">
                              {t.assignedSchoolId ? (
                                <span className="font-medium text-emerald-700">
                                  {t.assignedSchoolName}
                                </span>
                              ) : (
                                <span className="font-medium text-amber-700">
                                  Not Allocated
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 pr-3">
                              <select
                                value={draftSchoolId}
                                onChange={(e) =>
                                  setRowSchoolSelections((prev) => ({
                                    ...prev,
                                    [t.id]: e.target.value,
                                  }))
                                }
                                className="w-full min-w-[220px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              >
                                <option value="">— Not Allocated —</option>
                                {practicingSchools.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name} ({s.block})
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2.5 text-right">
                              <button
                                type="button"
                                onClick={() => handleAllocateTrainees([t.id], draftSchoolId)}
                                className="px-3 py-1.5 rounded-lg bg-[#1B365D] text-white text-[11px] font-semibold hover:bg-[#122542] cursor-pointer whitespace-nowrap"
                              >
                                Save
                              </button>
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

        {/* TAB 5: GEOFENCES & INTERNSHIP WINDOWS */}
        {activeSection === 'geofences' && (
          <div className="space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D]">
                    Dynamic Campus / School Geofence Switching
                  </h3>
                  <p className="text-xs text-slate-500">
                    When an internship window is active, trainees with an allocated school automatically check in at their Internship School instead of DIET Kullu (Jarad)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSectionChange('allocation')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#1B365D] hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  Allocate Internship Schools
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {state.internshipWindows.map((win) => (
                  <div
                    key={win.year}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">{win.title}</p>
                      <p className="text-xs font-mono text-slate-600 tabular-nums mt-0.5">
                        {win.startDate} to {win.endDate} · Target {win.targetDays} Days
                      </p>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Current Geofence Target:{' '}
                        <span className="font-semibold text-[#1B365D]">
                          {win.active
                            ? 'Allocated Internship Schools'
                            : 'DIET Kullu (Jarad, Bhunter)'}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleInternshipWindow(win.year, !win.active)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold shrink-0 cursor-pointer ${
                        win.active
                          ? 'bg-emerald-700 text-white'
                          : 'bg-white border border-slate-300 text-slate-700'
                      }`}
                    >
                      {win.active ? 'Internship Active' : 'Activate School GPS'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveGeofence}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                  <MapPin className="w-4 h-4" />
                  {geoForm.id ? 'Edit Geofence Zone' : 'Add Campus / School Geofence'}
                </h3>
                <label className="block text-xs font-medium text-slate-700">
                  Location Name
                  <input
                    required
                    type="text"
                    value={geoForm.name}
                    onChange={(e) => setGeoForm({ ...geoForm, name: e.target.value })}
                    placeholder="e.g. GSSS Naggar, Kullu"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-slate-700">
                    Location Code
                    <input
                      type="text"
                      value={geoForm.code}
                      onChange={(e) => setGeoForm({ ...geoForm, code: e.target.value })}
                      placeholder="KLU-NGR-07"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Education Block
                    <input
                      type="text"
                      value={geoForm.block}
                      onChange={(e) => setGeoForm({ ...geoForm, block: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <label className="text-xs font-medium text-slate-700">
                    Latitude
                    <input
                      required
                      type="number"
                      step="0.00001"
                      value={geoForm.lat}
                      onChange={(e) => setGeoForm({ ...geoForm, lat: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Longitude
                    <input
                      required
                      type="number"
                      step="0.00001"
                      value={geoForm.lng}
                      onChange={(e) => setGeoForm({ ...geoForm, lng: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Radius (m)
                    <input
                      required
                      type="number"
                      min={50}
                      max={1000}
                      value={geoForm.radiusMeters}
                      onChange={(e) =>
                        setGeoForm({ ...geoForm, radiusMeters: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                >
                  Save Geofence Zone
                </button>
                {geoMsg && <p className="text-xs text-emerald-700 font-medium">{geoMsg}</p>}
              </form>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  Configured Geofence Zones ({state.geofences.length})
                </h3>
                <div className="divide-y divide-slate-100">
                  {state.geofences.map((g) => (
                    <div
                      key={g.id}
                      className="py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {g.name}{' '}
                          <span className="font-mono text-[11px] text-slate-500">
                            ({g.code})
                          </span>
                        </p>
                        <p className="font-mono text-[11px] text-slate-600 tabular-nums mt-0.5">
                          {g.lat.toFixed(5)}, {g.lng.toFixed(5)} · Radius: {g.radiusMeters}m · Block: {g.block}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setGeoForm({
                              id: g.id,
                              name: g.name,
                              code: g.code,
                              block: g.block,
                              lat: String(g.lat),
                              lng: String(g.lng),
                              radiusMeters: String(g.radiusMeters),
                            })
                          }
                          className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Edit
                        </button>
                        {g.type !== 'CAMPUS' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteInternshipSchool(g.id, g.name)}
                            className="px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: OFFICIAL 2026 HP HOLIDAY CALENDAR */}
        {activeSection === 'calendar' && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                  <Calendar className="w-4 h-4" />
                  Official 2026 Holiday Calendar (Govt. of H.P. Notification No. GAD-A(F)10-8/2025)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Attendance is automatically locked on Sundays, Gazetted Holidays, and active District Kullu Local Holidays ({localHolidaysCount}/2 used)
                </p>
              </div>

              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
                {(
                  [
                    { id: 'ALL', label: `All (${state.holidays.length})` },
                    { id: 'GAZETTED', label: 'Gazetted (24)' },
                    { id: 'FEMALE_GAZETTED', label: 'Female Annexure-II (3)' },
                    { id: 'RESTRICTED', label: 'Restricted (12)' },
                    { id: 'LOCAL_KULLU', label: `Kullu Local (${localHolidaysCount}/2)` },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setHolidayCatFilter(cat.id)}
                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-md cursor-pointer ${
                      holidayCatFilter === cat.id
                        ? 'bg-[#1B365D] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleAddHoliday}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 items-end"
            >
              <label className="text-xs font-medium text-slate-700">
                Date (2026)
                <input
                  required
                  type="date"
                  value={newHolDate}
                  onChange={(e) => setNewHolDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono tabular-nums"
                />
              </label>
              <label className="text-xs font-medium text-slate-700 sm:col-span-1">
                Holiday Name
                <input
                  required
                  type="text"
                  value={newHolName}
                  onChange={(e) => setNewHolName(e.target.value)}
                  placeholder="e.g. Kullu Local Fair"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Category
                <select
                  value={newHolCat}
                  onChange={(e) => setNewHolCat(e.target.value as HolidayCategory)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="LOCAL_KULLU">District Kullu Local (Max 2)</option>
                  <option value="RESTRICTED">Restricted Holiday</option>
                </select>
              </label>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Holiday
              </button>
            </form>
            {holMsg && <p className="text-xs font-medium text-[#1B365D]">{holMsg}</p>}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Holiday Name</th>
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 pr-3">Enforcement</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {state.holidays
                    .filter((h) =>
                      holidayCatFilter === 'ALL'
                        ? true
                        : h.category === holidayCatFilter
                    )
                    .map((h) => (
                      <tr key={h.id} className="hover:bg-slate-50/70">
                        <td className="py-2 pr-3 font-mono tabular-nums font-semibold text-slate-900">
                          {h.date}
                        </td>
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          {h.name}
                          {h.note && (
                            <span className="block text-[11px] text-slate-500">
                              {h.note}
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-slate-600">
                          {h.category.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`font-semibold ${
                              h.enabled ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {h.enabled ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="py-2 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => handleToggleHoliday(h.id)}
                            className="text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
                          >
                            {h.enabled ? 'Disable' : 'Enable'}
                          </button>
                          {h.category === 'LOCAL_KULLU' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteHoliday(h.id)}
                              className="text-red-600 hover:text-red-800 inline-flex items-center cursor-pointer"
                              title="Remove Local Holiday"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: SMS GATEWAY & OUTBOX LOG */}
        {activeSection === 'sms' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4" />
                  Alert Gateway Configuration
                </h3>
                <button
                  type="button"
                  onClick={handleSendTestSms}
                  className="px-3 py-1.5 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                >
                  Send Test Alert
                </button>
              </div>

              <label className="block text-xs font-medium text-slate-700">
                Configured Gateway Provider
                <select
                  value={state.smsConfig.provider}
                  onChange={(e) =>
                    handleSaveSmsConfig({
                      provider: e.target.value as PortalState['smsConfig']['provider'],
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                >
                  <option value="FREE_WHATSAPP_PORTAL">
                    Free Built-In Portal Log + WhatsApp Direct (₹0 Cost)
                  </option>
                  <option value="NIC_HP_SMS">NIC Himachal Pradesh SMS Gateway</option>
                  <option value="MSG91">MSG91 Transactional DLT API</option>
                  <option value="TWILIO">Twilio Programmable SMS</option>
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs font-medium text-slate-700">
                  DLT Sender ID
                  <input
                    type="text"
                    value={state.smsConfig.senderId}
                    onChange={(e) =>
                      handleSaveSmsConfig({ senderId: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </label>
                <label className="text-xs font-medium text-slate-700">
                  API Endpoint
                  <input
                    type="text"
                    value={state.smsConfig.apiEndpoint}
                    onChange={(e) =>
                      handleSaveSmsConfig({ apiEndpoint: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </label>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
                <p className="font-semibold text-slate-800">Automated Trigger Rules</p>
                {[
                  { key: 'autoCheckIn', label: 'Morning Check-In Confirmation Alert' },
                  { key: 'autoCheckOut', label: 'Evening Check-Out Confirmation Alert' },
                  { key: 'autoAbsentee1015', label: '10:15 AM Missed Check-In Absentee Alert' },
                  { key: 'autoLeaveUpdates', label: 'Leave Approval / Rejection Alert' },
                ].map((item) => {
                  const k = item.key as keyof PortalState['smsConfig'];
                  return (
                    <label
                      key={item.key}
                      className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                    >
                      <span className="text-slate-800">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(state.smsConfig[k])}
                        onChange={(e) =>
                          handleSaveSmsConfig({ [k]: e.target.checked })
                        }
                      />
                    </label>
                  );
                })}
              </div>

              {smsMsg && (
                <p className="text-xs font-medium text-emerald-700">{smsMsg}</p>
              )}
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">
                  Alert Outbox & Free WhatsApp Dispatch Log
                </h3>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {state.smsLogs.length} messages
                </span>
              </div>

              {state.smsLogs.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No alerts dispatched yet. Attendance check-ins, leave decisions, or manual test alerts will appear here.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
                  {state.smsLogs.map((sms) => (
                    <div key={sms.id} className="py-3 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#1B365D]">
                          {sms.recipientName} (+91-{sms.mobile})
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          {sms.timestamp}
                        </span>
                      </div>
                      <p className="text-xs text-slate-800">{sms.message}</p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <p className="text-[11px] text-slate-500 font-mono">
                          Trigger: {sms.trigger} · Provider: {sms.provider} ·{' '}
                          <span className="text-emerald-700 font-semibold">
                            {sms.deliveryStatus}
                          </span>
                        </p>
                        <a
                          href={`https://wa.me/91${sms.mobile.replace(/\D/g, '')}?text=${encodeURIComponent(sms.message)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-semibold text-emerald-700 hover:underline"
                        >
                          Send Free via WhatsApp
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: TEACHERS / FACULTY REGISTRATION & ADMIN SECURITY */}
        {activeSection === 'faculty' && (
          <div className="space-y-6">
            {issuedCreds && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-emerald-900 flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-emerald-700" />
                      Issued Faculty Login Credentials — Share with Teacher
                    </h3>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      Copy and hand over these credentials to{' '}
                      <span className="font-semibold">{issuedCreds.name}</span> ({issuedCreds.designation}) for signing in to the Faculty / Lecturer Portal.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyIssuedCredentials}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedCreds ? 'Copied' : 'Copy Credentials'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIssuedCreds(null)}
                      className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-900 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-emerald-200 rounded-lg p-3 text-xs">
                  <div>
                    <span className="text-slate-500 block">Teacher Name</span>
                    <span className="font-semibold text-slate-900">{issuedCreds.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Faculty Login ID</span>
                    <span className="font-mono font-bold text-[#1B365D] select-all">
                      {issuedCreds.loginId}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Issued Password</span>
                    <span className="font-mono font-bold text-[#1B365D] select-all">
                      {issuedCreds.password}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Register Teacher / Faculty Form */}
              <form
                onSubmit={handleRegisterFaculty}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div>
                  <h2 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <UserPlus className="w-4 h-4" />
                    Register Teacher / Faculty
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Create a teacher account and issue a Login ID & Password. Registered teachers can enroll trainees & issue trainee passwords, approve assignments, view attendance, and view Admin-approved leaves only (all other approvals remain with Admin).
                  </p>
                </div>

                <label className="block text-xs font-medium text-slate-700">
                  Teacher Full Name
                  <input
                    required
                    type="text"
                    value={facForm.name}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setFacForm((prev) => ({
                        ...prev,
                        name: nextName,
                        loginId:
                          prev.loginId === '' ||
                          prev.loginId === suggestLoginIdFromName(prev.name)
                            ? suggestLoginIdFromName(nextName)
                            : prev.loginId,
                      }));
                    }}
                    placeholder="e.g. Sh. Ajeet Bodh"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-slate-700">
                    Designation
                    <select
                      value={facForm.designation}
                      onChange={(e) =>
                        setFacForm({ ...facForm, designation: e.target.value })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="Lecturer">Lecturer</option>
                      <option value="Senior Lecturer">Senior Lecturer</option>
                      <option value="HOD / Academic Coordinator">HOD / Coordinator</option>
                      <option value="Internship Mentor">Internship Mentor</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Subject / Dept.
                    <input
                      type="text"
                      value={facForm.subject}
                      onChange={(e) =>
                        setFacForm({ ...facForm, subject: e.target.value })
                      }
                      placeholder="e.g. English / Pedagogy"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="text-xs font-medium text-slate-700">
                    Mobile No.
                    <input
                      type="tel"
                      value={facForm.mobile}
                      onChange={(e) =>
                        setFacForm({ ...facForm, mobile: e.target.value })
                      }
                      placeholder="9805170709"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono tabular-nums"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Assign Login ID
                    <input
                      required
                      type="text"
                      value={facForm.loginId}
                      onChange={(e) =>
                        setFacForm({ ...facForm, loginId: e.target.value })
                      }
                      placeholder="e.g. ajeet.bodh"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-700">
                      Assign Password (min 6 chars)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFacForm({ ...facForm, password: generateSecureCredentialPassword() });
                        setShowFacPassword(true);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B365D] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Generate Secure Password
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      required
                      minLength={6}
                      type={showFacPassword ? 'text' : 'password'}
                      value={facForm.password}
                      onChange={(e) =>
                        setFacForm({ ...facForm, password: e.target.value })
                      }
                      placeholder="Enter or generate password..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowFacPassword((prev) => !prev)}
                      aria-label={showFacPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showFacPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                >
                  Register Teacher & Issue Login ID / Password
                </button>

                {facError && <p className="text-xs font-medium text-red-700">{facError}</p>}
                {facNotice && <p className="text-xs font-medium text-emerald-700">{facNotice}</p>}
              </form>

              {/* Registered Teachers / Faculty Directory */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Registered Teachers & Faculty Directory ({state.faculty.length})
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Registered teachers sign in with Admin-issued credentials · Scope: Enroll Trainees & Passwords · Approve Assignments · View Attendance · Approved Leaves Only
                  </p>
                </div>

                {state.faculty.length === 0 ? (
                  <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/70 px-4">
                    <p className="text-xs font-semibold text-slate-700">
                      No Teachers Registered Yet
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Register lecturers using the form on the left and provide them with their Login ID and Password.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {state.faculty.map((member) => (
                      <div key={member.id} className="py-3.5 space-y-2.5 text-xs">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">
                              {member.name}{' '}
                              <span className="text-slate-500 font-normal">
                                · {member.designation}
                                {member.subject ? ` (${member.subject})` : ''}
                              </span>
                            </p>
                            <p className="text-[11px] text-slate-600 font-mono tabular-nums mt-0.5">
                              Login ID:{' '}
                              <span className="font-bold text-[#1B365D]">{member.loginId}</span> ·
                              Mobile: +91-{member.mobile} · Status:{' '}
                              <span
                                className={`font-semibold ${
                                  member.active ? 'text-emerald-700' : 'text-red-700'
                                }`}
                              >
                                {member.active ? 'Active' : 'Suspended'}
                              </span>
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setResetFacId(resetFacId === member.id ? null : member.id);
                                setResetFacPass(generateSecureCredentialPassword());
                              }}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleFaculty(member.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              {member.active ? 'Suspend' : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFaculty(member.id, member.name)}
                              title="Remove teacher"
                              className="px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-700 hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>

                        {resetFacId === member.id && (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={resetFacPass}
                              onChange={(e) => setResetFacPass(e.target.value)}
                              placeholder="New password (min 6 chars)"
                              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setResetFacPass(generateSecureCredentialPassword())
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                            >
                              Generate
                            </button>
                            <button
                              type="button"
                              onClick={() => handleResetFacultyPass(member)}
                              className="px-3 py-1.5 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                            >
                              Save & Issue
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setResetFacId(null);
                                setResetFacPass('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs text-slate-600 hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Admin Password & Portal Lock Control */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <Lock className="w-4 h-4" />
                    Admin Portal Password & Lock Security
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Update the Principal / Nodal Officer unlock password or lock the Admin workspace immediately
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onLockAdmin}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#1B365D] hover:bg-slate-50 shrink-0 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Lock Admin Portal Now
                </button>
              </div>

              {adminEnvLocked ? (
                <p className="text-xs text-slate-700 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  Admin unlock password is currently enforced by the server environment secret (<span className="font-mono font-semibold">ADMIN_PASSWORD</span>). To change it, update the secret in environment settings and restart the server.
                </p>
              ) : (
                <form
                  onSubmit={handleChangeAdminPassword}
                  className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end pt-2 border-t border-slate-100"
                >
                  <label className="text-xs font-medium text-slate-700">
                    Current Admin Password
                    <input
                      required
                      type="password"
                      value={adminPassForm.currentPassword}
                      onChange={(e) =>
                        setAdminPassForm({
                          ...adminPassForm,
                          currentPassword: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    New Admin Password
                    <input
                      required
                      minLength={6}
                      type="password"
                      value={adminPassForm.newPassword}
                      onChange={(e) =>
                        setAdminPassForm({
                          ...adminPassForm,
                          newPassword: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Confirm New Password
                    <input
                      required
                      minLength={6}
                      type="password"
                      value={adminPassForm.confirmPassword}
                      onChange={(e) =>
                        setAdminPassForm({
                          ...adminPassForm,
                          confirmPassword: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </label>
                  <button
                    type="submit"
                    className="py-2 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                  >
                    Update Admin Password
                  </button>
                </form>
              )}

              {adminPassError && (
                <p className="text-xs font-medium text-red-700">{adminPassError}</p>
              )}
              {adminPassNotice && (
                <p className="text-xs font-medium text-emerald-700">{adminPassNotice}</p>
              )}
            </div>

            {/* Trainees Tab Lock Password & Security Control */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                    <Lock className="w-4 h-4" />
                    Trainees Tab Lock Password & Security (Part I & Part II)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {traineeTabConfigured
                      ? 'Update the Trainees tab lock password required before trainees can sign in to Part I or Part II, or lock the Trainees tab immediately'
                      : 'Create a lock password for the Trainee – Part I and Trainee – Part II tabs'}
                  </p>
                </div>
                {onLockTraineeTab && traineeTabConfigured && (
                  <button
                    type="button"
                    onClick={onLockTraineeTab}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#1B365D] hover:bg-slate-50 shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Lock Trainees Tab Now
                  </button>
                )}
              </div>

              {traineeTabEnvLocked ? (
                <p className="text-xs text-slate-700 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  Trainees tab lock password is currently enforced by the server environment secret (<span className="font-mono font-semibold">TRAINEE_TAB_PASSWORD</span>). To change it, update the secret in environment settings and restart the server.
                </p>
              ) : (
                <form
                  onSubmit={handleSetTraineeTabPassword}
                  className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end pt-2 border-t border-slate-100"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-slate-700">
                        {traineeTabConfigured
                          ? 'New Trainees Tab Lock Password'
                          : 'Create Trainees Tab Lock Password'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const pw = generateSecureCredentialPassword();
                          setTrTabPassForm({ newPassword: pw, confirmPassword: pw });
                          setShowAdminTrTabPass(true);
                        }}
                        className="text-[11px] font-semibold text-[#1B365D] hover:underline cursor-pointer"
                      >
                        Generate
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        required
                        minLength={6}
                        type={showAdminTrTabPass ? 'text' : 'password'}
                        value={trTabPassForm.newPassword}
                        onChange={(e) =>
                          setTrTabPassForm({
                            ...trTabPassForm,
                            newPassword: e.target.value,
                          })
                        }
                        placeholder="Min 6 characters..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminTrTabPass((p) => !p)}
                        aria-label={showAdminTrTabPass ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showAdminTrTabPass ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <label className="text-xs font-medium text-slate-700">
                    Confirm Lock Password
                    <input
                      required
                      minLength={6}
                      type={showAdminTrTabPass ? 'text' : 'password'}
                      value={trTabPassForm.confirmPassword}
                      onChange={(e) =>
                        setTrTabPassForm({
                          ...trTabPassForm,
                          confirmPassword: e.target.value,
                        })
                      }
                      placeholder="Re-enter lock password..."
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                    />
                  </label>
                  <button
                    type="submit"
                    className="py-2 px-4 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
                  >
                    {traineeTabConfigured
                      ? 'Update Trainees Tab Lock'
                      : 'Create Trainees Tab Lock Password'}
                  </button>
                </form>
              )}

              {trTabPassError && (
                <p className="text-xs font-medium text-red-700">{trTabPassError}</p>
              )}
              {trTabPassNotice && (
                <p className="text-xs font-medium text-emerald-700">{trTabPassNotice}</p>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: REPORT EXPORT & GOOGLE DRIVE SYNC MODULE */}
        {activeSection === 'reports' && (
          <ReportExportModule state={state} onRefreshState={onRefreshState} />
        )}
      </div>
    </div>
  );
};
