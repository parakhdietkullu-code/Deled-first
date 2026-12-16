import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BellRing,
  Calendar,
  Download,
  MapPin,
  MessageSquare,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { HolidayCategory, PortalState, Trainee } from '../types.ts';
import { AnalyticsDashboard } from './AnalyticsDashboard.tsx';
import { ReportExportModule } from './ReportExportModule.tsx';
import {
  apiAbsenteeSweep,
  apiAddHoliday,
  apiBulkTrainees,
  apiDeleteHoliday,
  apiResetState,
  apiSaveGeofence,
  apiSendTestSms,
  apiToggleHoliday,
  apiToggleInternshipWindow,
  apiUpdateSmsConfig,
} from '../utils/portalApi.ts';

interface AdminPortalProps {
  state: PortalState;
  activeSection: string;
  onSectionChange: (section: string) => void;
  onRefreshState: (next: PortalState) => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  state,
  activeSection,
  onSectionChange,
  onRefreshState,
}) => {
  // Absentee Sweep state
  const [sweepDate, setSweepDate] = useState('2026-12-15');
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
      setSweepNotice('Portal dataset reset to official DIET Kullu defaults.');
    }
  };

  // CSV / Excel Bulk Upload State
  const [parsedRoster, setParsedRoster] = useState<Array<Partial<Trainee>>>([]);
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

      const mapped: Array<Partial<Trainee>> = rows
        .map((r) => {
          const yearRaw = String(r['Batch/Year'] || r['Year'] || '1');
          const year: 1 | 2 = yearRaw.includes('2') ? 2 : 1;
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
              r['Assigned Internship School'] ||
                r['School'] ||
                'GSSS Bhunter (Govt. Sr. Sec. School)'
            ),
            schoolLat: Number(r['School Lat'] || r['Lat'] || 31.8819),
            schoolLng: Number(r['School Lng'] || r['Lng'] || 77.1496),
          };
        })
        .filter((x) => x.rollNo && x.name);

      setParsedRoster(mapped);
      setUploadMsg(
        `Parsed ${mapped.length} trainee rows from ${file.name}. Click "Import & Upsert Roster" to save.`
      );
    } catch {
      setUploadMsg('Could not parse file. Please use the CSV/Excel template columns.');
    }
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      {
        'Roll No.': 'DE25-109',
        Name: 'Neha Thakur',
        'Batch/Year': '1',
        Gender: 'Female',
        'Mobile No.': '9816411009',
        Email: 'neha.thakur@dietkullu.edu.in',
        'Assigned Internship School': 'GSSS Bhunter (Govt. Sr. Sec. School)',
        'School Lat': 31.8819,
        'School Lng': 77.1496,
      },
      {
        'Roll No.': 'DE24-209',
        Name: 'Arjun Dogra',
        'Batch/Year': '2',
        Gender: 'Male',
        'Mobile No.': '9816522009',
        Email: 'arjun.dogra@dietkullu.edu.in',
        'Assigned Internship School': 'GSSS Sultanpur, Kullu',
        'School Lat': 31.9593,
        'School Lng': 77.1095,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Roster Template');
    XLSX.writeFile(wb, 'DIET_Kullu_Trainee_Roster_Template.csv');
  };

  const handleCommitRoster = async () => {
    if (parsedRoster.length === 0) return;
    const data = await apiBulkTrainees(parsedRoster);
    if (data.ok && data.state) {
      onRefreshState(data.state);
      setParsedRoster([]);
      setUploadMsg(
        `Roster synchronized: ${data.added} added, ${data.updated} updated.`
      );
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

  // Geofence Form State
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
      setGeoMsg(`Saved geofence configuration for ${geoForm.name}.`);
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

  const tabs = [
    { id: 'analytics', label: 'Analytics & Command' },
    { id: 'roster', label: 'Roster & CSV Upload' },
    { id: 'geofences', label: 'Geofences & Internship' },
    { id: 'calendar', label: '2026 HP Holidays' },
    { id: 'sms', label: 'SMS Gateway & Outbox' },
    { id: 'reports', label: 'Google Drive & Reports' },
  ];

  const localHolidaysCount = state.holidays.filter(
    (h) => h.category === 'LOCAL_KULLU' && h.enabled
  ).length;

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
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

      {/* TAB 1: ANALYTICS & ADMIN COMMAND */}
      {activeSection === 'analytics' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-[#1B365D]">
                Principal & Nodal Officer Command Controls
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Execute the automated 10:15 AM absentee SMS alert sweep or reset demo records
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
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
              >
                <BellRing className="w-3.5 h-3.5" />
                Run 10:15 AM Absentee SMS Sweep
              </button>
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Data
              </button>
            </div>
          </div>

          {sweepNotice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900">
              {sweepNotice}
            </div>
          )}

          <AnalyticsDashboard state={state} />
        </div>
      )}

      {/* TAB 2: ROSTER & CSV BULK UPLOAD */}
      {activeSection === 'roster' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                  <Users className="w-4 h-4" />
                  Bulk Upload Part I & Part II Trainee Roster (CSV / Excel)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Columns: Roll No., Name, Batch/Year, Gender, Mobile No., Email, Assigned Internship School, School Lat, School Lng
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

            <div className="flex flex-wrap items-center gap-3 p-4 bg-slate-50 border border-dashed border-slate-300 rounded-xl">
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

            <div className="flex items-center justify-between gap-3 pt-2">
              <input
                type="text"
                value={rosterFilter}
                onChange={(e) => setRosterFilter(e.target.value)}
                placeholder="Search by Roll No., Trainee Name, or Practicing School..."
                className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                {filteredTrainees.length} trainees
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 pr-3">Roll No.</th>
                    <th className="py-2.5 pr-3">Name</th>
                    <th className="py-2.5 pr-3">Batch / Yr</th>
                    <th className="py-2.5 pr-3">Mobile</th>
                    <th className="py-2.5 pr-3">Assigned Practicing School</th>
                    <th className="py-2.5">School GPS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredTrainees.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#1B365D]">
                        {t.rollNo}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {t.name}{' '}
                        <span className="text-[11px] text-slate-500">({t.gender[0]})</span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        Part {t.year} · {t.batch}
                      </td>
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-slate-700">
                        +91-{t.mobile}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700">
                        {t.assignedSchoolName}
                      </td>
                      <td className="py-2.5 font-mono tabular-nums text-[11px] text-slate-600">
                        {t.schoolLat.toFixed(4)}, {t.schoolLng.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: GEOFENCES & INTERNSHIP WINDOWS */}
      {activeSection === 'geofences' && (
        <div className="space-y-6">
          {/* Dynamic Internship Window Switches */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-[#1B365D]">
                Dynamic Campus / School Geofence Switching
              </h3>
              <p className="text-xs text-slate-500">
                When an internship window is active, trainees automatically check in at their Assigned Practicing School instead of DIET Kullu (Jarad)
              </p>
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
                          ? 'Assigned Practicing Schools'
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
                {geoForm.id ? 'Edit Geofence Location' : 'Add Partner Practicing School'}
              </h3>
              <label className="block text-xs font-medium text-slate-700">
                Campus / School Name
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
                  School Code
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
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0 cursor-pointer"
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: OFFICIAL 2026 HP HOLIDAY CALENDAR */}
      {activeSection === 'calendar' && (
        <div className="space-y-6">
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
                    { id: 'ALL', label: 'All (40)' },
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

            {/* Add Local / Restricted Holiday Form */}
            <form
              onSubmit={handleAddHoliday}
              className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl items-end"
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
        </div>
      )}

      {/* TAB 5: SMS GATEWAY & OUTBOX LOG */}
      {activeSection === 'sms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#1B365D] flex items-center gap-2">
                <MessageSquare className="w-4 h-4" />
                SMS Gateway Configuration
              </h3>
              <button
                type="button"
                onClick={handleSendTestSms}
                className="px-3 py-1.5 rounded-lg bg-[#1B365D] text-white text-xs font-semibold hover:bg-[#122542] cursor-pointer"
              >
                Send Test SMS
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
                { key: 'autoCheckIn', label: 'Morning Check-In Confirmation SMS' },
                { key: 'autoCheckOut', label: 'Evening Check-Out Confirmation SMS' },
                { key: 'autoAbsentee1015', label: '10:15 AM Missed Check-In Absentee Alert' },
                { key: 'autoLeaveUpdates', label: 'Leave Approval / Rejection SMS' },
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

            <div className="space-y-2.5 max-h-[520px] overflow-y-auto">
              {state.smsLogs.map((sms) => (
                <div
                  key={sms.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50 space-y-1.5"
                >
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
          </div>
        </div>
      )}

      {/* TAB 6: REPORT EXPORT & GOOGLE DRIVE SYNC MODULE */}
      {activeSection === 'reports' && (
        <ReportExportModule state={state} onRefreshState={onRefreshState} />
      )}
    </div>
  );
};
