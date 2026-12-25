import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Heart,
  HeartPulse,
  Pill,
  Receipt,
  Scale,
  Search,
  ShieldCheck,
  Stethoscope,
  TrendingDown,
  TrendingUp,
  UserRound,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { authFetch } from '../../lib/firebase';
import {
  formatCurrency,
  formatLabel,
  type AppointmentRecord,
  type AuthUserContext,
  type CentralizedEhrPayload,
  type HospitalRoomRecord,
  type InvoiceRecord,
  type PatientRecord,
  type PrescriptionRecord,
} from '../../types/hospital';
import { Avatar } from './Avatar';

interface AdminAnalyticsPayload {
  kpis: {
    totalDoctors: number;
    pendingDoctors: number;
    totalStaff: number;
    pendingStaff: number;
    totalPatients: number;
    totalDepartments: number;
    availableRooms: number;
    totalRooms: number;
    totalBeds: number;
    occupiedBeds: number;
    activeAdmissions: number;
    totalAppointments: number;
    totalBilled: number;
    totalCollected: number;
    outstandingBalance: number;
  };
  departmentPerformance: Array<{ name: string; appointments: number; doctors: number }>;
  appointmentByStatus: Array<{ status: string; count: number }>;
  occupancyBreakdown: Array<{ name: string; value: number }>;
  paymentsByMethod: Array<{ method: string; total: number }>;
  recentAudit: Array<{
    id: number;
    actorEmail: string;
    actorRole: string;
    action: string;
    resourceType: string;
    resourceId: string;
    status: string;
    createdAt: string;
  }>;
}

interface DoctorSummary {
  assignedPatients: number;
  totalHospitalPatients: number;
  todaysAppointments: number;
  upcomingConsultations: number;
  completedConsultations: number;
  pendingReports: number;
}

type RangeKey = '7d' | '30d' | '3m' | '6m' | '1y';
const RANGE_DAYS: Record<RangeKey, number> = {
  '7d': 7,
  '30d': 30,
  '3m': 90,
  '6m': 180,
  '1y': 365,
};

const COND_BADGE: Record<string, string> = {
  active: 'bg-red-50 text-red-700 border-red-200',
  managed: 'bg-blue-50 text-blue-700 border-blue-200',
  monitoring: 'bg-amber-50 text-amber-800 border-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const downloadAuthedPdf = async (url: string, filename: string): Promise<string | null> => {
  try {
    const res = await authFetch(url);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return data.error || 'PDF download unavailable.';
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'PDF download failed.';
  }
};

function trendBadge(current: number | null, previous: number | null, lowerIsBetter = false) {
  if (current === null || previous === null || current === previous) return null;
  const diff = Math.round((current - previous) * 10) / 10;
  const improved = lowerIsBetter ? diff < 0 : diff > 0;
  const Icon = diff > 0 ? TrendingUp : TrendingDown;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
        improved ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
      }`}
    >
      <Icon className="h-3 w-3" />
      {diff > 0 ? `+${diff}` : diff}
    </span>
  );
}

/* ---------------- ADMIN HOME DASHBOARD ---------------- */

export const AdminHomeDashboard: React.FC<{
  authUser: AuthUserContext;
  currency: string;
  onNavigate: (tab: string) => void;
}> = ({ authUser, currency, onNavigate }) => {
  const [data, setData] = useState<AdminAnalyticsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch('/api/ehr/admin/analytics')
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Unable to load hospital analytics.');
        setData(json.analytics);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load analytics.'));
  }, []);

  if (error) {
    return <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>;
  }
  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      </div>
    );
  }

  const { kpis } = data;
  const occColors = ['#1D63B8', '#DCE7F3'];
  const statusChartData = data.appointmentByStatus.map((s) => ({
    label: formatLabel(s.status),
    count: s.count,
  }));
  const revenueChartData = data.paymentsByMethod.map((p) => ({
    method: formatLabel(p.method),
    total: p.total,
  }));

  const kpiCards = [
    { label: 'Active Doctors', val: kpis.totalDoctors, sub: `${kpis.pendingDoctors} pending review`, icon: Stethoscope, accent: 'bg-blue-50 text-[#1D63B8]', tab: 'doctors' },
    { label: 'Nurses & Staff', val: kpis.totalStaff, sub: `${kpis.pendingStaff} pending approval`, icon: Users, accent: 'bg-teal-50 text-[#0D9488]', tab: 'staff-approvals' },
    { label: 'Patients', val: kpis.totalPatients, sub: 'Centralized EHR profiles', icon: UserRound, accent: 'bg-slate-100 text-[#0F1E36]', tab: 'patients' },
    { label: 'Departments', val: kpis.totalDepartments, sub: 'Active specialties', icon: Building2, accent: 'bg-indigo-50 text-indigo-700', tab: 'departments' },
    { label: 'Available Rooms', val: kpis.availableRooms, sub: `${kpis.occupiedBeds}/${kpis.totalBeds} beds occupied`, icon: BedDouble, accent: 'bg-emerald-50 text-emerald-700', tab: 'rooms' },
    { label: 'Appointments', val: kpis.totalAppointments, sub: `${kpis.activeAdmissions} admitted`, icon: Calendar, accent: 'bg-amber-50 text-amber-700', tab: 'appointments' },
  ];

  return (
    <div className="space-y-6">
      {/* Executive Welcome Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0F1E36] p-6 text-white shadow-sm">
        <div className="flex items-center gap-4">
          <Avatar src={authUser.photoUrl} name={authUser.fullName} size="lg" className="ring-2 ring-white/25" />
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5EEAD4]">
              Executive Administration · Hospital Governance
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-bold tracking-tight">
              Welcome back, {authUser.fullName}
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              Monitor departments, room occupancy, clinical approvals, centralized EHR activity, and hospital revenue.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('doctors')}
            className="rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B7E74] transition-colors cursor-pointer"
          >
            Doctor Approvals ({kpis.pendingDoctors})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('staff-approvals')}
            className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            Staff Queue ({kpis.pendingStaff})
          </button>
        </div>
      </div>

      {/* Pending Verification Alerts */}
      {(kpis.pendingDoctors > 0 || kpis.pendingStaff > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {kpis.pendingDoctors > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('doctors')}
              className="flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left hover:border-amber-400 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-amber-900">
                    {kpis.pendingDoctors} Doctor Application{kpis.pendingDoctors > 1 ? 's' : ''} Pending Verification
                  </div>
                  <div className="text-[11px] text-amber-800/80">
                    Verify medical registration numbers before granting EHR access.
                  </div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-amber-800" />
            </button>
          )}
          {kpis.pendingStaff > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('staff-approvals')}
              className="flex items-center justify-between rounded-2xl border border-teal-200 bg-teal-50 p-4 text-left hover:border-teal-400 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-teal-900">
                    {kpis.pendingStaff} Nurse / Staff Registration{kpis.pendingStaff > 1 ? 's' : ''} Awaiting Approval
                  </div>
                  <div className="text-[11px] text-teal-800/80">
                    Approve employee IDs and assign ward/desk permissions.
                  </div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4 text-teal-800" />
            </button>
          )}
        </div>
      )}

      {/* 6 Primary Hospital KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.tab)}
              className="group rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#1D63B8] hover:shadow-sm transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">{card.label}</span>
                <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.accent}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">
                {card.val}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 truncate">{card.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Revenue Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="rounded-2xl border border-slate-200 bg-white p-5 text-left hover:border-[#1D63B8] transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Total Billed Revenue</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">
            {formatCurrency(kpis.totalBilled, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Across all issued hospital invoices</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="rounded-2xl border border-slate-200 bg-white p-5 text-left hover:border-[#0D9488] transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Collected Offline</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {formatCurrency(kpis.totalCollected, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Cash, UPI, card &amp; bank receipts</div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('billing')}
          className="rounded-2xl border border-slate-200 bg-white p-5 text-left hover:border-amber-400 transition-colors cursor-pointer"
        >
          <div className="text-xs font-medium text-slate-500">Outstanding Receivables</div>
          <div className="mt-1.5 font-mono text-2xl font-bold text-amber-700 tabular-nums">
            {formatCurrency(kpis.outstandingBalance, currency)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Pending settlement</div>
        </button>
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#0F1E36]">Department Performance</h3>
              <p className="text-[11px] text-slate-500">Appointments &amp; approved specialists per department</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('departments')}
              className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer"
            >
              Manage →
            </button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.departmentPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="appointments" name="Appointments" fill="#1D63B8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="doctors" name="Doctors" fill="#0D9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-sm font-bold text-[#0F1E36]">Bed Occupancy</h3>
              <p className="text-[11px] text-slate-500">
                {kpis.occupiedBeds} of {kpis.totalBeds} beds occupied
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rooms')}
              className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer"
            >
              Rooms →
            </button>
          </div>
          <div className="h-52 flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.occupancyBreakdown}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {data.occupancyBreakdown.map((_, idx) => (
                    <Cell key={idx} fill={occColors[idx % occColors.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 text-center">
            {kpis.availableRooms} of {kpis.totalRooms} rooms currently have open beds
          </div>
        </div>
      </div>

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-[#0F1E36]">Appointments by Status</h3>
          <p className="text-[11px] text-slate-500 mb-4">Live distribution across the booking workflow</p>
          {statusChartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-500">
              No appointments recorded yet.
            </div>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={statusChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Appointments" fill="#0F1E36" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-bold text-[#0F1E36]">Revenue by Payment Method</h3>
          <p className="text-[11px] text-slate-500 mb-4">Recorded receipts grouped by offline tender</p>
          {revenueChartData.length === 0 ? (
            <div className="flex h-48 items-center justify-center rounded-xl bg-slate-50 text-xs text-slate-500">
              No payment receipts recorded yet.
            </div>
          ) : (
            <div className="h-52">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="method" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip formatter={(val) => formatCurrency(Number(val ?? 0), currency)} />
                  <Bar dataKey="total" name="Collected" fill="#0D9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Audit Activity */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-sm font-bold text-[#0F1E36]">Recent Audit Activity</h3>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer"
          >
            View full log
          </button>
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {data.recentAudit.length === 0 ? (
            <div className="px-5 py-6 text-center text-slate-500">No recent audit events recorded yet.</div>
          ) : (
            data.recentAudit.slice(0, 8).map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-[#0F1E36]">{row.action}</span>
                  <span className="text-slate-500">
                    {' '}· {row.resourceType} #{row.resourceId || '—'} · {row.actorEmail} ({row.actorRole})
                  </span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
                  {new Date(row.createdAt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* ---------------- DOCTOR HOME DASHBOARD ---------------- */

export const DoctorHomeDashboard: React.FC<{
  authUser: AuthUserContext;
  onNavigate: (tab: string) => void;
  onOpenEhr: (patientId: number) => void;
}> = ({ authUser, onNavigate, onOpenEhr }) => {
  const approved = authUser.doctorStatus === 'approved' && authUser.doctorIsActive;
  const [summary, setSummary] = useState<DoctorSummary | null>(null);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(approved);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!approved) return;
    setLoading(true);
    Promise.all([
      authFetch('/api/ehr/doctor/summary').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/appointments').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/patients').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    ])
      .then(([sumRes, aptRes, patRes]) => {
        if (sumRes.ok) setSummary(sumRes.d.summary ?? null);
        if (aptRes.ok) setAppointments(aptRes.d.appointments ?? []);
        if (patRes.ok) setPatients(patRes.d.patients ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load doctor dashboard.'))
      .finally(() => setLoading(false));
  }, [approved]);

  const filteredPatients = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return patients.slice(0, 5);
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q),
    );
  }, [patients, query]);

  const patientMap = useMemo(() => {
    const map = new Map<number, PatientRecord>();
    for (const p of patients) map.set(p.id, p);
    return map;
  }, [patients]);

  if (!approved) {
    const status = authUser.doctorStatus ?? 'pending';
    return (
      <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 space-y-5 shadow-xs">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <Clock className="h-6 w-6" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-700">
            Credential Verification · {formatLabel(status)}
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold text-[#0F1E36]">
            {status === 'correction_requested'
              ? 'Corrections requested on your doctor profile'
              : status === 'rejected'
                ? 'Doctor application was not approved'
                : status === 'suspended'
                  ? 'Doctor clinical access is currently suspended'
                  : 'Your doctor account is awaiting administrator approval'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Centralized patient health records, consultation notes, prescription issuing, and public directory visibility unlock automatically once an administrator verifies your medical license number.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('doctors')}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0F1E36] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D63B8] transition-colors cursor-pointer"
        >
          Review Application Details
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const activeQueue = appointments.filter((a) =>
    ['requested', 'pending_confirmation', 'confirmed', 'checked_in', 'in_consultation'].includes(a.status),
  );

  return (
    <div className="space-y-6">
      {/* Clinical Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0F1E36] p-6 text-white shadow-sm">
        <div className="flex items-center gap-4">
          <Avatar src={authUser.photoUrl} name={authUser.fullName} size="lg" className="ring-2 ring-white/25" />
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5EEAD4]">
              Doctor Clinical Cockpit · Shared EHR Access
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-bold">{authUser.fullName}</h2>
            <p className="mt-1 text-xs text-slate-300">
              Access centralized patient profiles, log separate consultation encounters, and track reports across departments.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('consultations')}
            className="rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B7E74] cursor-pointer"
          >
            Open Consultations
          </button>
          <button
            type="button"
            onClick={() => onNavigate('doctors')}
            className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
          >
            Schedule &amp; Profile
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      ) : (
        <>
          {/* 5 Doctor KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Shared Patients', val: summary?.totalHospitalPatients ?? patients.length, icon: Users, accent: 'bg-blue-50 text-[#1D63B8]', tab: 'patients' },
              { label: "Today's Appointments", val: summary?.todaysAppointments ?? 0, icon: Calendar, accent: 'bg-teal-50 text-[#0D9488]', tab: 'appointments' },
              { label: 'Upcoming Queue', val: summary?.upcomingConsultations ?? activeQueue.length, icon: Clock, accent: 'bg-amber-50 text-amber-700', tab: 'appointments' },
              { label: 'Completed Visits', val: summary?.completedConsultations ?? 0, icon: CheckCircle2, accent: 'bg-emerald-50 text-emerald-700', tab: 'consultations' },
              { label: 'Pending Reports', val: summary?.pendingReports ?? 0, icon: FileText, accent: 'bg-red-50 text-red-700', tab: 'patients' },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <button
                  key={k.label}
                  type="button"
                  onClick={() => onNavigate(k.tab)}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#1D63B8] transition-all cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500">{k.label}</span>
                    <div className={`flex h-7 w-7 items-center justify-center rounded-lg ${k.accent}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                  </div>
                  <div className="mt-2.5 font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">{k.val}</div>
                </button>
              );
            })}
          </div>

          {/* Inline Centralized Patient Search */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F1E36]">Shared Patient Health Profiles</h3>
                <p className="text-[11px] text-slate-500">
                  Search any hospital patient to view their single centralized record, vitals trends, allergies, and prior encounters.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by name, ID (P008), or city..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 pl-9 pr-3 py-2 text-xs text-[#0F1E36] focus:border-[#1D63B8] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredPatients.length === 0 ? (
                <div className="md:col-span-3 py-6 text-center text-xs text-slate-500">
                  No matching patient profiles found.
                </div>
              ) : (
                filteredPatients.slice(0, 6).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 hover:border-[#0D9488] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={p.photoUrl} name={p.name} size="sm" />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-[#0F1E36]">{p.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono truncate">
                          {p.patientCode} · BMI {p.bmi.toFixed(1)} · {p.bloodGroup || 'Blood n/a'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenEhr(p.id)}
                      className="shrink-0 rounded-lg bg-[#0F1E36] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0D9488] transition-colors cursor-pointer"
                    >
                      Open EHR
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#0F1E36]">Upcoming Patient Queue</h3>
                <button type="button" onClick={() => onNavigate('appointments')} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                  All appointments
                </button>
              </div>
              {activeQueue.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500">
                  No active appointments waiting in your queue right now.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {activeQueue.slice(0, 6).map((a) => {
                    const p = patientMap.get(a.patientId);
                    return (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Avatar src={p?.photoUrl} name={a.patientName} size="sm" />
                          <div>
                            <div className="font-bold text-[#0F1E36]">
                              {a.patientName}{' '}
                              <span className="font-mono font-normal text-slate-400">({a.patientCode})</span>
                            </div>
                            <div className="mt-0.5 text-slate-500">
                              {a.appointmentDate} · {a.startTime}–{a.endTime} · BMI {a.patientBmi.toFixed(1)} ({a.patientBmiVerdict})
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#0D9488]">
                            {formatLabel(a.status)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenEhr(a.patientId)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0F1E36] hover:border-[#1D63B8] cursor-pointer"
                          >
                            EHR
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-3">
              {[
                { icon: FileText, title: 'Consultations & Notes', desc: 'Log private encounter notes linked to your consultation.', tab: 'consultations' },
                { icon: Pill, title: 'Prescriptions', desc: 'Review and print signed PDF prescriptions.', tab: 'prescriptions' },
                { icon: BedDouble, title: 'Rooms & Beds', desc: 'Check inpatient ward availability and admissions.', tab: 'rooms' },
                { icon: Stethoscope, title: 'Profile & Schedule', desc: 'Update clinic timings and consultation fee.', tab: 'doctors' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.tab}
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="flex w-full items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#1D63B8] transition-colors cursor-pointer"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[#1D63B8]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#0F1E36]">{item.title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{item.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

/* ---------------- NURSE / STAFF HOME DASHBOARD ---------------- */

export const NurseHomeDashboard: React.FC<{
  authUser: AuthUserContext;
  currency: string;
  onNavigate: (tab: string) => void;
  onOpenEhr: (patientId: number) => void;
}> = ({ authUser, onNavigate, onOpenEhr }) => {
  const approved = authUser.staffApprovalStatus === 'approved';
  const [rooms, setRooms] = useState<HospitalRoomRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [activeMedCount, setActiveMedCount] = useState(0);
  const [loading, setLoading] = useState(approved);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!approved) return;
    setLoading(true);
    Promise.all([
      authFetch('/api/ehr/rooms').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/appointments').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/patients').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/ehr/pharmacy').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    ])
      .then(([rmRes, aptRes, patRes, phRes]) => {
        if (rmRes.ok) setRooms(rmRes.d.rooms ?? []);
        if (aptRes.ok) setAppointments(aptRes.d.appointments ?? []);
        if (patRes.ok) setPatients(patRes.d.patients ?? []);
        if (phRes.ok) {
          const meds = (phRes.d.medications ?? []) as Array<{ status: string }>;
          setActiveMedCount(meds.filter((m) => m.status === 'active').length);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load nursing station.'))
      .finally(() => setLoading(false));
  }, [approved]);

  if (!approved) {
    const status = authUser.staffApprovalStatus ?? 'pending';
    return (
      <div className="max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 space-y-5 shadow-xs">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-[#0D9488]">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-700">
            Staff Verification · {formatLabel(status)}
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold text-[#0F1E36]">
            {status === 'rejected'
              ? 'Your staff registration was declined'
              : status === 'suspended'
                ? 'Your staff access is currently suspended'
                : 'Awaiting administrator approval'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Patient intake, vitals logging, room management, and billing tools remain locked until a hospital administrator approves your employee profile.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 space-y-1">
          <div>
            <span className="text-slate-500">Employee ID:</span>{' '}
            <span className="font-mono font-semibold text-[#0F1E36]">{authUser.staffEmployeeCode || 'Pending assignment'}</span>
          </div>
          <div>
            <span className="text-slate-500">Designation:</span> {authUser.staffDesignation || 'Hospital Staff'}
          </div>
        </div>
      </div>
    );
  }

  const checkInQueue = appointments.filter((a) =>
    ['requested', 'pending_confirmation', 'confirmed', 'checked_in'].includes(a.status),
  );
  const totalBeds = rooms.reduce((s, r) => s + r.bedCount, 0);
  const occupiedBeds = rooms.reduce((s, r) => s + r.occupiedBeds, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0F1E36] p-6 text-white shadow-sm">
        <div className="flex items-center gap-4">
          <Avatar src={authUser.photoUrl} name={authUser.fullName} size="lg" className="ring-2 ring-white/25" />
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5EEAD4]">
              Nursing &amp; Operations Station
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-bold">{authUser.fullName}</h2>
            <p className="mt-1 text-xs text-slate-300">
              {authUser.staffDesignation || 'Hospital Staff'}
              {authUser.staffEmployeeCode ? ` · ID ${authUser.staffEmployeeCode}` : ''} · Record vitals, administer doses, manage rooms.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B7E74] cursor-pointer"
          >
            Rooms &amp; Beds
          </button>
          <button
            type="button"
            onClick={() => onNavigate('appointments')}
            className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
          >
            Check-In Queue
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Registered Patients', val: patients.length, icon: Users, accent: 'bg-blue-50 text-[#1D63B8]', tab: 'patients' },
              { label: 'Active Check-In Queue', val: checkInQueue.length, icon: Calendar, accent: 'bg-amber-50 text-amber-700', tab: 'appointments' },
              { label: 'Beds Occupied', val: `${occupiedBeds}/${totalBeds}`, icon: BedDouble, accent: 'bg-teal-50 text-[#0D9488]', tab: 'rooms' },
              { label: 'Active Medications', val: activeMedCount, icon: Pill, accent: 'bg-emerald-50 text-emerald-700', tab: 'pharmacy' },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <button
                  key={k.label}
                  type="button"
                  onClick={() => onNavigate(k.tab)}
                  className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#1D63B8] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">{k.label}</span>
                    <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${k.accent}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="mt-2.5 font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">{k.val}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#0F1E36]">Assigned Patients · Vitals &amp; Medication</h3>
                <button type="button" onClick={() => onNavigate('patients')} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                  All patients
                </button>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {patients.slice(0, 6).map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <Avatar src={p.photoUrl} name={p.name} size="sm" />
                      <div>
                        <div className="font-bold text-[#0F1E36]">
                          {p.name} <span className="font-mono font-normal text-slate-400">({p.patientCode})</span>
                        </div>
                        <div className="text-slate-500">
                          {p.age} yrs · {p.bloodGroup || 'Blood n/a'} · BMI {p.bmi.toFixed(1)} ({p.bmiVerdict})
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenEhr(p.id)}
                      className="rounded-lg bg-[#0D9488] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0B7E74] cursor-pointer"
                    >
                      Record Vitals / Profile
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[#0F1E36]">Room Occupancy Snapshot</h3>
                  <button type="button" onClick={() => onNavigate('rooms')} className="font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                    Manage
                  </button>
                </div>
                <div className="space-y-2.5">
                  {rooms.slice(0, 5).map((r) => {
                    const pct = r.bedCount > 0 ? Math.round((r.occupiedBeds / r.bedCount) * 100) : 0;
                    return (
                      <div key={r.id}>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="font-semibold text-[#0F1E36]">{r.roomNumber} · {r.wardName}</span>
                          <span className="font-mono text-slate-500">{r.occupiedBeds}/{r.bedCount}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pct >= 100 ? 'bg-red-500' : pct > 0 ? 'bg-[#1D63B8]' : 'bg-emerald-500'}`}
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2.5 text-xs">
                <h3 className="text-sm font-bold text-[#0F1E36]">Authorized Desk Modules</h3>
                <ul className="space-y-2 text-slate-600">
                  <li className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                    <span>Patient Registry &amp; Vitals</span>
                    <span className={authUser.staffCanManagePatients ? 'font-semibold text-[#0D9488]' : 'text-slate-400'}>
                      {authUser.staffCanManagePatients ? 'Edit Access' : 'View Only'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                    <span>Appointments &amp; Check-In</span>
                    <span className={authUser.staffCanManageAppointments ? 'font-semibold text-[#0D9488]' : 'text-slate-400'}>
                      {authUser.staffCanManageAppointments ? 'Enabled' : 'Restricted'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between">
                    <span>Billing &amp; Receipts</span>
                    <span className={authUser.staffCanManageBilling ? 'font-semibold text-[#0D9488]' : 'text-slate-400'}>
                      {authUser.staffCanManageBilling ? 'Enabled' : 'View Only'}
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-bold text-[#0F1E36]">Active Check-In Queue</h3>
              <button type="button" onClick={() => onNavigate('appointments')} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                Manage queue
              </button>
            </div>
            {checkInQueue.length === 0 ? (
              <div className="px-5 py-8 text-center text-xs text-slate-500">No patients currently awaiting check-in.</div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {checkInQueue.slice(0, 5).map((a) => (
                  <div key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <span className="font-bold text-[#0F1E36]">{a.patientName}</span>{' '}
                      <span className="font-mono text-slate-400">({a.patientCode})</span>
                      <span className="text-slate-500"> · {a.doctorName} · {a.appointmentDate} at {a.startTime}</span>
                    </div>
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      {formatLabel(a.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

/* ---------------- PATIENT HOME DASHBOARD ---------------- */

export const PatientHomeDashboard: React.FC<{
  authUser: AuthUserContext;
  currency: string;
  onNavigate: (tab: string) => void;
  onOpenEhr: (patientId: number) => void;
}> = ({ authUser, currency, onNavigate, onOpenEhr }) => {
  const [patient, setPatient] = useState<PatientRecord | null>(null);
  const [ehr, setEhr] = useState<CentralizedEhrPayload | null>(null);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [range, setRange] = useState<RangeKey>('1y');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      authFetch('/api/patients/me').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/appointments').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/prescriptions').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
      authFetch('/api/invoices').then((r) => r.json().then((d) => ({ ok: r.ok, d }))),
    ])
      .then(async ([pRes, aRes, rxRes, invRes]) => {
        const selfPatient: PatientRecord | null = pRes.ok ? (pRes.d.patient ?? null) : null;
        setPatient(selfPatient);
        if (aRes.ok) setAppointments(aRes.d.appointments ?? []);
        if (rxRes.ok) setPrescriptions(rxRes.d.prescriptions ?? []);
        if (invRes.ok) setInvoices(invRes.d.invoices ?? []);

        const targetId = selfPatient?.id ?? authUser.patientProfileId;
        if (targetId) {
          const ehrRes = await authFetch(`/api/ehr/patients/${targetId}`);
          if (ehrRes.ok) {
            const ehrJson = await ehrRes.json();
            setEhr(ehrJson.ehr ?? null);
          }
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load your health hub.'))
      .finally(() => setLoading(false));
  }, [authUser.patientProfileId]);

  const balanceDue = invoices
    .filter((i) => i.status !== 'cancelled' && i.status !== 'refunded')
    .reduce((sum, i) => sum + Math.max(0, Number(i.totalAmount) - Number(i.paidAmount)), 0);

  const upcoming = appointments.filter((a) =>
    ['requested', 'pending_confirmation', 'confirmed', 'checked_in', 'in_consultation'].includes(a.status),
  );
  const previous = appointments.filter((a) => !upcoming.includes(a));

  const sortedVitals = useMemo(() => {
    if (!ehr) return [];
    return [...ehr.vitals].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime(),
    );
  }, [ehr]);

  const chartData = useMemo(() => {
    const cutoff = Date.now() - RANGE_DAYS[range] * 86400_000;
    return sortedVitals
      .filter((v) => new Date(v.recordedAt).getTime() >= cutoff)
      .map((v) => ({
        date: new Date(v.recordedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        bmi: v.bmi,
        weight: v.weightKg,
        systolic: v.systolicBp,
        diastolic: v.diastolicBp,
        heartRate: v.heartRate,
        glucose: v.bloodGlucoseMgDl,
      }));
  }, [sortedVitals, range]);

  const hasGlucoseData = chartData.some((d) => d.glucose !== null);
  const latestVital = sortedVitals.length > 0 ? sortedVitals[sortedVitals.length - 1] : null;
  const prevVital = sortedVitals.length > 1 ? sortedVitals[sortedVitals.length - 2] : null;
  const activeMeds = ehr?.medications.filter((m) => m.status === 'active') ?? [];

  const handleDownload = async (key: string, url: string, filename: string) => {
    setDownloadingKey(key);
    setError(null);
    const errMsg = await downloadAuthedPdf(url, filename);
    if (errMsg) setError(errMsg);
    setDownloadingKey(null);
  };

  return (
    <div className="space-y-6">
      {/* Patient Profile Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0F1E36] p-6 text-white shadow-sm">
        <div className="flex items-center gap-4">
          <Avatar
            src={ehr?.patient.photoUrl || patient?.photoUrl || authUser.photoUrl}
            name={patient?.name ?? authUser.fullName}
            size="xl"
            className="ring-2 ring-[#5EEAD4]/50"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5EEAD4]">
                Centralized Health Hub
              </span>
              {(ehr?.patient.bloodGroup || patient?.bloodGroup) && (
                <span className="rounded-full bg-red-500/20 border border-red-300/40 px-2 py-0.5 text-[10px] font-bold text-red-100">
                  Blood {ehr?.patient.bloodGroup || patient?.bloodGroup}
                </span>
              )}
              {ehr?.patient.currentMedicalStatus && (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                  {ehr.patient.currentMedicalStatus}
                </span>
              )}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold">
              Welcome, {patient?.name ?? authUser.fullName}
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              {patient ? (
                <>
                  ID <span className="font-mono font-semibold text-white">{patient.patientCode}</span> · {patient.age} yrs · {formatLabel(patient.gender)} · {patient.city}
                </>
              ) : (
                'Complete your health profile to track vitals and book specialist consultations.'
              )}
            </p>
            {(() => {
              const rawAllergy = (ehr?.patient.allergies || patient?.allergies || '').trim();
              const isNone = !rawAllergy || /^(none|no known|n\/a|nil)/i.test(rawAllergy);
              return isNone ? (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-300/35 px-2.5 py-1 text-[11px] font-medium text-emerald-100">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                  Allergies: None reported
                </div>
              ) : (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 border border-amber-300/35 px-2.5 py-1 text-[11px] font-medium text-amber-100">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                  Allergy: {rawAllergy}
                </div>
              );
            })()}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {patient && (
            <button
              type="button"
              onClick={() => onOpenEhr(patient.id)}
              className="rounded-xl bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B7E74] cursor-pointer"
            >
              Full Health Profile
            </button>
          )}
          {patient && (
            <button
              type="button"
              disabled={downloadingKey === 'summary'}
              onClick={() =>
                void handleDownload(
                  'summary',
                  `/api/patients/${patient.id}/summary/pdf`,
                  `${patient.patientCode}-medical-summary.pdf`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingKey === 'summary' ? 'Generating...' : 'Summary PDF'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('appointments')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D63B8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#19549E] cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5" />
            Book Visit
          </button>
        </div>
      </div>

      {ehr?.containsDemoData && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            <strong>Demonstration Data:</strong> Historical vitals trends, sample diagnoses, and diagnostic reports shown for this demo account are clearly tagged illustrative records — never used for real patient profiles.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <div className="h-56 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      ) : (
        <>
          {/* 6 Top Patient Health Metric Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">Current BMI</span>
                <Activity className="h-4 w-4 text-[#1D63B8]" />
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">
                  {patient ? patient.bmi.toFixed(1) : '—'}
                </span>
                <span className="text-[10px] text-slate-400">kg/m²</span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#0D9488]">{patient?.bmiVerdict ?? 'Not set'}</span>
                {trendBadge(latestVital?.bmi ?? null, prevVital?.bmi ?? null, true)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">Weight</span>
                <Scale className="h-4 w-4 text-[#0D9488]" />
              </div>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">
                  {latestVital?.weightKg ?? patient?.weightKg ?? '—'}
                </span>
                <span className="text-[10px] text-slate-400">kg</span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[11px] text-slate-500">Height {patient?.heightM ?? '—'} m</span>
                {trendBadge(latestVital?.weightKg ?? null, prevVital?.weightKg ?? null, true)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">Blood Pressure</span>
                <HeartPulse className="h-4 w-4 text-red-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="font-mono text-xl font-bold text-[#0F1E36] tabular-nums">
                  {latestVital?.systolicBp ? `${latestVital.systolicBp}/${latestVital.diastolicBp}` : '—'}
                </span>
                <span className="text-[10px] text-slate-400">mmHg</span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[11px] text-emerald-700 font-medium">
                  {latestVital?.systolicBp && latestVital.systolicBp <= 130 ? 'Controlled' : latestVital?.systolicBp ? 'Elevated' : 'No reading'}
                </span>
                {trendBadge(latestVital?.systolicBp ?? null, prevVital?.systolicBp ?? null, true)}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">Heart Rate</span>
                <Heart className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-2 flex items-baseline gap-1">
                <span className="font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">
                  {latestVital?.heartRate ?? '—'}
                </span>
                <span className="text-[10px] text-slate-400">bpm</span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-[11px] text-slate-500">SpO2 {latestVital?.spo2 ?? '—'}%</span>
                {trendBadge(latestVital?.heartRate ?? null, prevVital?.heartRate ?? null, true)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => patient && onOpenEhr(patient.id)}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#0D9488] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">Active Meds</span>
                <Pill className="h-4 w-4 text-[#1D63B8]" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">
                {activeMeds.length}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">Prescribed &amp; tracked</div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs hover:border-[#1D63B8] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">Upcoming Visits</span>
                <Calendar className="h-4 w-4 text-[#0D9488]" />
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">
                {upcoming.length}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">{appointments.length} total visits</div>
            </button>
          </div>

          {/* Interactive Health Analytics Charts */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#0F1E36]">Personal Health Analytics</h3>
                <p className="text-[11px] text-slate-500">
                  Track your BMI, weight, blood pressure, heart rate, and blood glucose history across authorized visits.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                {(['7d', '30d', '3m', '6m', '1y'] as RangeKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRange(key)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold uppercase transition-colors cursor-pointer ${
                      range === key ? 'bg-[#0F1E36] text-white' : 'text-slate-600 hover:text-[#0F1E36]'
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
            </div>

            {chartData.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 py-10 text-center text-xs text-slate-500">
                No vital sign measurements recorded in the selected {range.toUpperCase()} window yet. Visit your clinic or open your full Health Profile to log vitals.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
                  <div className="text-xs font-bold text-[#0F1E36] mb-3">BMI &amp; Weight Progress</div>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} domain={['auto', 'auto']} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Line type="monotone" dataKey="weight" name="Weight (kg)" stroke="#1D63B8" strokeWidth={2.5} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="bmi" name="BMI" stroke="#0D9488" strokeWidth={2.5} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
                  <div className="text-xs font-bold text-[#0F1E36] mb-3">Blood Pressure &amp; Heart Rate</div>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#475569' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Line type="monotone" dataKey="systolic" name="Systolic BP" stroke="#DC2626" strokeWidth={2} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="diastolic" name="Diastolic BP" stroke="#2563EB" strokeWidth={2} dot={{ r: 3 }} />
                        <Line type="monotone" dataKey="heartRate" name="Heart Rate" stroke="#0D9488" strokeWidth={2} dot={{ r: 3 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {hasGlucoseData && (
                  <div className="lg:col-span-2 rounded-xl border border-slate-100 bg-slate-50/50 p-4">
                    <div className="text-xs font-bold text-[#0F1E36] mb-3">Blood Glucose Trend (mg/dL)</div>
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#475569' }} />
                          <YAxis tick={{ fontSize: 10, fill: '#475569' }} />
                          <Tooltip />
                          <Bar dataKey="glucose" name="Glucose (mg/dL)" fill="#0D9488" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Medications & Diagnosed Conditions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#0F1E36]">Current Medications</h3>
                {patient && (
                  <button type="button" onClick={() => onOpenEhr(patient.id)} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                    Full list →
                  </button>
                )}
              </div>
              {activeMeds.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500">No active medications currently recorded.</div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {activeMeds.map((m) => (
                    <div key={m.id} className="px-5 py-3.5 flex items-start justify-between gap-3">
                      <div>
                        <div className="font-bold text-[#0F1E36]">
                          {m.medicineName} <span className="font-mono text-[#1D63B8] font-semibold">{m.dosage}</span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{m.frequency} · Next: {m.nextDoseSchedule || 'As prescribed'}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Prescribed by {m.prescribedByName}</div>
                      </div>
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Active
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <div>
                  <h3 className="text-sm font-bold text-[#0F1E36]">Diagnosed Conditions</h3>
                  <p className="text-[10px] text-slate-400">Status resolved strictly by verified doctors</p>
                </div>
                {patient && (
                  <button type="button" onClick={() => onOpenEhr(patient.id)} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                    Details →
                  </button>
                )}
              </div>
              {!ehr || ehr.conditions.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500">No diagnosed conditions recorded yet.</div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {ehr.conditions.map((c) => (
                    <div key={c.id} className="px-5 py-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#0F1E36]">{c.diseaseName}</span>
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${COND_BADGE[c.status] ?? 'bg-slate-50 text-slate-700 border-slate-200'}`}>
                          {formatLabel(c.status)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Diagnosed by {c.diagnosedByName} · {c.diagnosisDate}
                      </div>
                      {c.treatmentInfo && <div className="text-[11px] text-slate-600">{c.treatmentInfo}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Appointments & Medical Reports */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#0F1E36]">Upcoming Appointments</h3>
                <button type="button" onClick={() => onNavigate('appointments')} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                  All
                </button>
              </div>
              {upcoming.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500">
                  No upcoming visits. Book a verified specialist slot anytime.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {upcoming.slice(0, 4).map((a) => (
                    <div key={a.id} className="px-5 py-3">
                      <div className="font-bold text-[#0F1E36]">{a.doctorName}</div>
                      <div className="text-slate-500">{a.departmentName} · {a.appointmentDate} at {a.startTime}</div>
                      <span className="mt-1 inline-block rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-[#0D9488]">
                        {formatLabel(a.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {previous.length > 0 && (
                <div className="border-t border-slate-100 bg-slate-50 px-5 py-2 text-[11px] text-slate-500">
                  {previous.length} previous visit{previous.length > 1 ? 's' : ''} archived
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#0F1E36]">Medical Reports</h3>
                {patient && (
                  <button type="button" onClick={() => onOpenEhr(patient.id)} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                    View all
                  </button>
                )}
              </div>
              {!ehr || ehr.reports.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500">No diagnostic reports uploaded yet.</div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {ehr.reports.slice(0, 4).map((r) => (
                    <div key={r.id} className="px-5 py-3 flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold text-[#0F1E36]">{r.title}</div>
                        <div className="text-[11px] text-slate-500">{formatLabel(r.category)} · {r.reportDate}</div>
                      </div>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        r.status === 'reviewed' ? 'bg-emerald-50 text-emerald-700' : r.status === 'available' ? 'bg-blue-50 text-[#1D63B8]' : 'bg-amber-50 text-amber-800'
                      }`}>
                        {formatLabel(r.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#0F1E36]">Recent Prescriptions</h3>
                <button type="button" onClick={() => onNavigate('prescriptions')} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                  All
                </button>
              </div>
              {prescriptions.length === 0 ? (
                <div className="px-5 py-8 text-center text-xs text-slate-500">
                  Signed prescriptions appear here after completed consultations.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {prescriptions.slice(0, 4).map((rx) => (
                    <div key={rx.id} className="flex items-center justify-between gap-2 px-5 py-3">
                      <div>
                        <div className="font-mono font-bold text-[#0F1E36]">{rx.prescriptionCode}</div>
                        <div className="text-[11px] text-slate-500">{rx.doctorName} · {rx.issuedDate}</div>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingKey === `rx-${rx.id}`}
                        onClick={() =>
                          void handleDownload(
                            `rx-${rx.id}`,
                            `/api/prescriptions/${rx.id}/pdf`,
                            `${rx.prescriptionCode}.pdf`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-[#0F1E36] hover:border-[#0D9488] cursor-pointer"
                      >
                        <Download className="h-3 w-3" />
                        PDF
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-600 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Receipt className="h-4 w-4 text-[#1D63B8]" />
              <span>
                Current balance due: <strong className="font-mono text-[#0F1E36]">{formatCurrency(balanceDue, currency)}</strong> across {invoices.length} invoice(s).
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('billing')}
              className="font-semibold text-[#1D63B8] hover:underline cursor-pointer"
            >
              Open Invoices &amp; Receipts →
            </button>
          </div>
        </>
      )}
    </div>
  );
};
