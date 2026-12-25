import React, { useCallback, useEffect, useState } from 'react';
import { Check, X, ShieldAlert, UserCheck } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { formatLabel } from '../../types/hospital';

interface StaffApplication {
  id: number;
  userId: number;
  employeeCode: string;
  designation: string;
  departmentId: number | null;
  departmentName: string | null;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'suspended';
  reviewNote: string;
  reviewedAt: string | null;
  canManagePatients: boolean;
  canManageAppointments: boolean;
  canManageBilling: boolean;
  createdAt: string;
  fullName: string;
  email: string;
  phone: string;
  isActive: boolean;
}

const STATUS_COLOR: Record<string, string> = {
  pending: 'text-[#A66A2C]',
  approved: 'text-[#0B6B61]',
  rejected: 'text-red-700',
  suspended: 'text-slate-600',
};

export const StaffApprovalsTab: React.FC = () => {
  const [apps, setApps] = useState<StaffApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'suspended'>('all');
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [permsById, setPermsById] = useState<
    Record<number, { canManagePatients: boolean; canManageAppointments: boolean; canManageBilling: boolean }>
  >({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/admin/staff/applications');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load nurse and staff applications.');
      const list = (data.applications ?? []) as StaffApplication[];
      setApps(list);
      const nextPerms: typeof permsById = {};
      for (const a of list) {
        nextPerms[a.id] = {
          canManagePatients: a.canManagePatients,
          canManageAppointments: a.canManageAppointments,
          canManageBilling: a.canManageBilling,
        };
      }
      setPermsById(nextPerms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load staff applications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const review = async (app: StaffApplication, decision: 'approved' | 'rejected' | 'suspended') => {
    setBusyId(app.id);
    setError(null);
    setFeedback(null);
    const perms = permsById[app.id] ?? {
      canManagePatients: app.canManagePatients,
      canManageAppointments: app.canManageAppointments,
      canManageBilling: app.canManageBilling,
    };
    try {
      const res = await authFetch(`/api/admin/staff/applications/${app.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          note: (notesById[app.id] ?? '').trim(),
          canManagePatients: perms.canManagePatients,
          canManageAppointments: perms.canManageAppointments,
          canManageBilling: perms.canManageBilling,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to update staff status.');
      setFeedback(`${app.fullName} marked as ${formatLabel(decision)}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed.');
    } finally {
      setBusyId(null);
    }
  };

  const togglePerm = (
    id: number,
    key: 'canManagePatients' | 'canManageAppointments' | 'canManageBilling',
  ) => {
    setPermsById((prev) => {
      const current = prev[id] ?? {
        canManagePatients: true,
        canManageAppointments: true,
        canManageBilling: false,
      };
      return {
        ...prev,
        [id]: { ...current, [key]: !current[key] },
      };
    });
  };

  const filtered = apps.filter((a) => (filter === 'all' ? true : a.approvalStatus === filter));
  const pendingCount = apps.filter((a) => a.approvalStatus === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#0D2422]">
            Nurse &amp; Staff Approvals
          </h2>
          <p className="mt-1 text-sm text-[#4F6663]">
            Verify employee IDs, configure desk permissions, and approve or suspend staff access.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-b border-[#DCE6E3]">
          {(['all', 'pending', 'approved', 'rejected', 'suspended'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`px-3 py-2 text-xs font-semibold capitalize border-b-2 transition-colors cursor-pointer ${
                filter === status
                  ? 'border-[#0B6B61] text-[#0D2422]'
                  : 'border-transparent text-[#5B726F] hover:text-[#0D2422]'
              }`}
            >
              {status}
              {status === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-[#B8D9D4] bg-[#F2F9F7] px-4 py-3 text-xs font-medium text-[#0B5A52]">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="h-44 rounded-xl border border-[#DCE6E3] bg-white animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE6E3] bg-white p-10 text-center">
          <UserCheck className="mx-auto h-7 w-7 text-[#6B827E]" />
          <p className="mt-3 text-sm font-medium text-[#0D2422]">No staff applications in this view.</p>
          <p className="mt-1 text-xs text-[#5B726F]">
            New Nurse / Hospital Staff registrations will appear here awaiting verification.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((app) => {
            const perms = permsById[app.id] ?? {
              canManagePatients: app.canManagePatients,
              canManageAppointments: app.canManageAppointments,
              canManageBilling: app.canManageBilling,
            };
            const isBusy = busyId === app.id;
            return (
              <div
                key={app.id}
                className="rounded-2xl border border-[#DCE6E3] bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="font-display text-lg font-semibold text-[#0D2422]">
                        {app.fullName}
                      </h3>
                      <span className={`text-xs font-semibold uppercase tracking-wide ${STATUS_COLOR[app.approvalStatus] ?? 'text-slate-700'}`}>
                        {formatLabel(app.approvalStatus)}
                      </span>
                    </div>
                    <div className="text-xs text-[#4F6663]">
                      <span className="font-mono font-medium text-[#0D2422]">{app.employeeCode}</span>
                      {' · '}
                      {app.designation}
                      {app.departmentName ? ` · ${app.departmentName}` : ''}
                    </div>
                    <div className="text-xs text-[#6B827E]">
                      {app.email}
                      {app.phone ? ` · ${app.phone}` : ''}
                      {' · Registered '}
                      {new Date(app.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-5 border-t border-[#E6EEEC] pt-3.5 text-xs text-[#1E3633]">
                  <span className="font-semibold text-[#5B726F]">Assigned Permissions:</span>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={perms.canManagePatients}
                      onChange={() => togglePerm(app.id, 'canManagePatients')}
                      className="accent-[#0B6B61]"
                    />
                    Patients &amp; Vitals
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={perms.canManageAppointments}
                      onChange={() => togglePerm(app.id, 'canManageAppointments')}
                      className="accent-[#0B6B61]"
                    />
                    Appointments &amp; Check-In
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={perms.canManageBilling}
                      onChange={() => togglePerm(app.id, 'canManageBilling')}
                      className="accent-[#0B6B61]"
                    />
                    Billing &amp; Receipts
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-[#E6EEEC] pt-3.5">
                  <input
                    type="text"
                    placeholder={app.reviewNote ? `Previous note: ${app.reviewNote}` : 'Optional review note'}
                    value={notesById[app.id] ?? ''}
                    onChange={(e) => setNotesById((prev) => ({ ...prev, [app.id]: e.target.value }))}
                    className="flex-1 min-w-[200px] rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] px-3 py-2 text-xs text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void review(app, 'approved')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B6B61] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {app.approvalStatus === 'approved' ? 'Save Permissions' : 'Approve'}
                    </button>
                    {app.approvalStatus !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void review(app, 'rejected')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    )}
                    {app.approvalStatus === 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void review(app, 'suspended')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#CEDBD7] bg-white px-3 py-2 text-xs font-semibold text-[#39504D] hover:bg-[#F5F9F8] disabled:opacity-60 cursor-pointer"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
