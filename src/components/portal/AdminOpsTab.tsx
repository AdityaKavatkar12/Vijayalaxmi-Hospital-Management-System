import React, { useCallback, useEffect, useState } from 'react';
import { Download, FolderArchive } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatCurrency, formatLabel, type HospitalSettings, type UserRole } from '../../types/hospital';

interface OverviewData {
  totalPatients: number;
  approvedDoctors: number;
  pendingDoctors: number;
  pendingConcessions: number;
  totalAppointments: number;
  totalBilled: number;
  totalCollected: number;
  outstandingBalance: number;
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

export const OverviewTab: React.FC<{ currency: string; onNavigate: (tab: string) => void }> = ({
  currency,
  onNavigate,
}) => {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    authFetch('/api/admin/overview')
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || 'Failed to load overview');
        setData(json.overview);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load overview'));
  }, []);

  if (error) {
    return <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>;
  }
  if (!data) {
    return <div className="h-44 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Hospital Operations Overview</h2>
        <p className="text-sm text-slate-600 mt-0.5">Live metrics across hospital operations.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Registered Patients', val: data.totalPatients, tab: 'patients' },
          { label: 'Approved Doctors', val: data.approvedDoctors, tab: 'doctors' },
          { label: 'Pending Approvals', val: data.pendingDoctors, tab: 'doctors' },
          { label: 'Total Appointments', val: data.totalAppointments, tab: 'appointments' },
          { label: 'Total Billed', val: formatCurrency(data.totalBilled, currency), tab: 'billing' },
          { label: 'Collected Offline', val: formatCurrency(data.totalCollected, currency), tab: 'billing' },
          { label: 'Outstanding Due', val: formatCurrency(data.outstandingBalance, currency), tab: 'billing' },
          { label: 'Pending Concessions', val: data.pendingConcessions, tab: 'billing' },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate(card.tab)}
            className="text-left rounded-xl border border-slate-200 bg-white p-4 hover:border-teal-600 transition-colors cursor-pointer"
          >
            <div className="text-xs text-slate-500">{card.label}</div>
            <div className="font-mono text-xl font-semibold text-slate-900 tabular-nums mt-1">
              {card.val}
            </div>
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3 font-display text-sm font-semibold text-slate-900">
          Recent Audit Activity
        </div>
        <div className="divide-y divide-slate-100 text-xs">
          {data.recentAudit.map((row) => (
            <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <div>
                <span className="font-mono font-medium text-slate-900">{row.action}</span>
                <span className="text-slate-500">
                  {' '}· {row.resourceType} #{row.resourceId || '—'} · {row.actorEmail} ({row.actorRole})
                </span>
              </div>
              <span className="font-mono text-slate-400">
                {new Date(row.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ReportsTab: React.FC<{ currency: string }> = ({ currency }) => {
  const [reports, setReports] = useState<{
    bmiDistribution: Array<{ verdict: string; count: number }>;
    departmentWorkload: Array<{ departmentName: string; appointmentCount: number }>;
    paymentsByMethod: Array<{ method: string; total: number; count: number }>;
    doctorWorkload: Array<{ doctorName: string; specialty: string; appointmentCount: number }>;
  } | null>(null);

  useEffect(() => {
    authFetch('/api/reports/summary')
      .then((r) => r.json())
      .then((d) => setReports(d.reports ?? null));
  }, []);

  if (!reports) {
    return <div className="h-44 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Reports & Analytics</h2>
        <p className="text-sm text-slate-600 mt-0.5">Live reports across patients, appointments, and payments.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">Patient BMI Distribution</h3>
          {reports.bmiDistribution.map((b) => (
            <div key={b.verdict} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
              <span className="text-slate-700">{b.verdict}</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{b.count}</span>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">Department Workload</h3>
          {reports.departmentWorkload.map((d) => (
            <div key={d.departmentName} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
              <span className="text-slate-700">{d.departmentName}</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{d.appointmentCount} appts</span>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">Doctor Workload</h3>
          {reports.doctorWorkload.map((d) => (
            <div key={d.doctorName} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
              <span className="text-slate-700">{d.doctorName} · {d.specialty}</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{d.appointmentCount}</span>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="font-display text-sm font-bold text-slate-900">Offline Payments by Method</h3>
          {reports.paymentsByMethod.map((p) => (
            <div key={p.method} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
              <span className="text-slate-700">{formatLabel(p.method)} ({p.count})</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">{formatCurrency(p.total, currency)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const UsersAndAuditTab: React.FC<{ mode: 'users' | 'audit' }> = ({ mode }) => {
  const [users, setUsers] = useState<Array<{ id: number; email: string; fullName: string; role: UserRole; isActive: boolean }>>([]);
  const [logs, setLogs] = useState<Array<{ id: number; actorEmail: string; actorRole: string; action: string; resourceType: string; resourceId: string; status: string; metadata: string; createdAt: string }>>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const url = mode === 'users' ? '/api/admin/users' : '/api/admin/audit-logs';
      const res = await authFetch(url);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load data');
      if (mode === 'users') setUsers(data.users ?? []);
      else setLogs(data.auditLogs ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    }
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateUser = async (id: number, patch: { role?: UserRole; isActive?: boolean }) => {
    setError(null);
    const res = await authFetch(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Update failed');
      return;
    }
    await load();
  };

  if (mode === 'audit') {
    return (
      <div className="space-y-4">
        <h2 className="font-display text-2xl font-bold text-slate-900">Audit Logs</h2>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Resource</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-2.5 font-mono font-medium text-slate-900">{l.action}</td>
                  <td className="px-4 py-2.5 text-slate-700">{l.actorEmail} ({l.actorRole})</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{l.resourceType} #{l.resourceId || '—'}</td>
                  <td className="px-4 py-2.5 font-semibold capitalize text-slate-800">{l.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="font-display text-2xl font-bold text-slate-900">Staff & User Management</h2>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Account</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <div className="font-medium text-slate-900">{u.fullName}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-4 py-3">
                  <select
                    aria-label={`Role for ${u.email}`}
                    value={u.role}
                    onChange={(e) => void updateUser(u.id, { role: e.target.value as UserRole })}
                    className="rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                  >
                    <option value="patient">Patient</option>
                    <option value="staff">Staff</option>
                    <option value="doctor">Doctor</option>
                    <option value="admin">Admin</option>
                  </select>
                </td>
                <td className="px-4 py-3 text-xs font-semibold">
                  {u.isActive ? <span className="text-emerald-700">Active</span> : <span className="text-red-700">Inactive</span>}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => void updateUser(u.id, { isActive: !u.isActive })}
                    className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const HospitalSettingsTab: React.FC<{
  settings: HospitalSettings | null;
  onSaved: () => void;
}> = ({ settings, onSaved }) => {
  const [form, setForm] = useState<Partial<HospitalSettings>>(settings ?? {});
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  const handleExportZip = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      const res = await authFetch('/api/admin/export-zip');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to download ZIP archive.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vijayalaxmi-hospital-management-system.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setExportMsg('Project ZIP downloaded (vijayalaxmi-hospital-management-system.zip).');
    } catch (err) {
      setExportMsg(err instanceof Error ? err.message : 'ZIP download failed.');
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    if (settings) setForm(settings);
  }, [settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await authFetch('/api/admin/settings/hospital', {
        method: 'PATCH',
        body: JSON.stringify({
          hospitalName: form.hospitalName,
          tagline: form.tagline,
          address: form.address,
          phonePrimary: form.phonePrimary,
          phoneEmergency: form.phoneEmergency,
          email: form.email,
          aboutText: form.aboutText,
          openingHours: form.openingHours,
          appointmentPolicy: form.appointmentPolicy,
          cancellationPolicy: form.cancellationPolicy,
        }),
      });
      if (!res.ok) throw new Error('Unable to save hospital settings.');
      setMsg('Hospital settings saved.');
      onSaved();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-5 max-w-2xl">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Hospital Settings</h2>
        <p className="text-sm text-slate-600 mt-0.5">Changes update the public hospital website immediately.</p>
      </div>
      {msg && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900">{msg}</div>}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-sm">
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Hospital Name</span>
          <input value={form.hospitalName ?? ''} onChange={(e) => setForm({ ...form, hospitalName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Address</span>
          <input value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Reception Phone</span>
            <input value={form.phonePrimary ?? ''} onChange={(e) => setForm({ ...form, phonePrimary: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Email</span>
            <input value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
        </div>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Opening Hours</span>
          <input value={form.openingHours ?? ''} onChange={(e) => setForm({ ...form, openingHours: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">About Hospital</span>
          <textarea rows={3} value={form.aboutText ?? ''} onChange={(e) => setForm({ ...form, aboutText: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1D63B8]">
            <FolderArchive className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#0F1E36]">Export Organized Source Code (.zip)</h3>
            <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
              Download the complete frontend, backend, database schema, tests, assets, and README neatly bundled in one ZIP file. Secret environment files, build artifacts, and installed packages are automatically excluded.
            </p>
          </div>
        </div>
        {exportMsg && (
          <div className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900">
            {exportMsg}
          </div>
        )}
        <button
          type="button"
          disabled={exporting}
          onClick={() => void handleExportZip()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D63B8] disabled:opacity-60 transition-colors cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          {exporting ? 'Preparing ZIP...' : 'Download Project ZIP'}
        </button>
      </div>
    </form>
  );
};
