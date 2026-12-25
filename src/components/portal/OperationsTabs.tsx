import React, { useCallback, useEffect, useState } from 'react';
import {
  BedDouble,
  Bell,
  Building2,
  Check,
  LogOut,
  Pill,
  Plus,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import {
  formatCurrency,
  formatLabel,
  type AuthUserContext,
  type Department,
  type HospitalRoomRecord,
  type NotificationItem,
  type PatientRecord,
} from '../../types/hospital';

/* ---------------- ROOMS & BED ASSIGNMENTS ---------------- */

export const RoomsAndBedsTab: React.FC<{
  authUser: AuthUserContext;
  departments: Department[];
  currency: string;
}> = ({ authUser, departments, currency }) => {
  const [rooms, setRooms] = useState<HospitalRoomRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [assignRoomId, setAssignRoomId] = useState<number | null>(null);
  const [assignPatientId, setAssignPatientId] = useState('');
  const [bedLabel, setBedLabel] = useState('Bed 1');
  const [roomForm, setRoomForm] = useState({
    roomNumber: '',
    wardName: '',
    departmentId: String(departments[0]?.id ?? ''),
    roomType: 'general_ward' as HospitalRoomRecord['roomType'],
    bedCount: '2',
    dailyRate: '1800',
    notes: '',
  });

  const canManageRooms = authUser.role === 'admin' || (authUser.role === 'staff' && authUser.staffApprovalStatus === 'approved');
  const isAdmin = authUser.role === 'admin';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rRes, pRes] = await Promise.all([
        authFetch('/api/ehr/rooms'),
        authFetch('/api/patients'),
      ]);
      const rData = await rRes.json();
      if (!rRes.ok) throw new Error(rData.error || 'Unable to load hospital rooms.');
      setRooms(rData.rooms ?? []);
      if (pRes.ok) {
        const pData = await pRes.json();
        setPatients(pData.patients ?? []);
        if (!assignPatientId && pData.patients?.[0]) {
          setAssignPatientId(String(pData.patients[0].id));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load rooms.');
    } finally {
      setLoading(false);
    }
  }, [assignPatientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await authFetch('/api/ehr/rooms', {
      method: 'POST',
      body: JSON.stringify({
        roomNumber: roomForm.roomNumber,
        wardName: roomForm.wardName,
        departmentId: roomForm.departmentId ? Number(roomForm.departmentId) : null,
        roomType: roomForm.roomType,
        bedCount: Number(roomForm.bedCount),
        dailyRate: Number(roomForm.dailyRate),
        notes: roomForm.notes,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Unable to create room.');
      return;
    }
    setShowAddRoom(false);
    setRoomForm({ ...roomForm, roomNumber: '', wardName: '', notes: '' });
    setFeedback(`Room ${data.room.roomNumber} created.`);
    await load();
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignRoomId || !assignPatientId) return;
    setError(null);
    setFeedback(null);
    const res = await authFetch(`/api/ehr/rooms/${assignRoomId}/assign`, {
      method: 'POST',
      body: JSON.stringify({ patientId: Number(assignPatientId), bedLabel }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Unable to admit patient.');
      return;
    }
    setAssignRoomId(null);
    setFeedback('Patient assigned to room and recorded in EHR audit history.');
    await load();
  };

  const handleDischarge = async (assignmentId: number, patientName: string) => {
    setError(null);
    setFeedback(null);
    const res = await authFetch(`/api/ehr/room-assignments/${assignmentId}/discharge`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Unable to discharge patient.');
      return;
    }
    setFeedback(`${patientName} discharged and bed released.`);
    await load();
  };

  const totalBeds = rooms.reduce((s, r) => s + r.bedCount, 0);
  const occupiedBeds = rooms.reduce((s, r) => s + r.occupiedBeds, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#0F1E36]">Hospital Rooms &amp; Beds</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {occupiedBeds} of {totalBeds} beds currently occupied across {rooms.length} wards and rooms.
          </p>
        </div>
        {isAdmin && (
          <button type="button" onClick={() => setShowAddRoom((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> Add Room
          </button>
        )}
      </div>

      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">{error}</div>}
      {feedback && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{feedback}</div>}

      {showAddRoom && (
        <form onSubmit={handleCreateRoom} className="rounded-2xl border border-slate-200 bg-white p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input required placeholder="Room number (e.g. C-205)" value={roomForm.roomNumber} onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          <input required placeholder="Ward name" value={roomForm.wardName} onChange={(e) => setRoomForm({ ...roomForm, wardName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          <select value={roomForm.roomType} onChange={(e) => setRoomForm({ ...roomForm, roomType: e.target.value as HospitalRoomRecord['roomType'] })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="general_ward">General Ward</option>
            <option value="semi_private">Semi-Private</option>
            <option value="private">Private Suite</option>
            <option value="icu">ICU</option>
            <option value="emergency">Emergency</option>
            <option value="pediatric">Pediatric</option>
          </select>
          <input type="number" min="1" max="20" required placeholder="Beds" value={roomForm.bedCount} onChange={(e) => setRoomForm({ ...roomForm, bedCount: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 font-mono" />
          <input type="number" min="0" required placeholder="Daily rate" value={roomForm.dailyRate} onChange={(e) => setRoomForm({ ...roomForm, dailyRate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 font-mono" />
          <button type="submit" className="rounded-lg bg-[#0D9488] px-4 py-2 font-semibold text-white cursor-pointer">Save Room</button>
        </form>
      )}

      {assignRoomId && (
        <form onSubmit={handleAssign} className="rounded-2xl border border-[#1D63B8]/30 bg-white p-5 flex flex-wrap items-end gap-3 text-xs">
          <label className="block flex-1 min-w-[200px]">
            <span className="font-semibold text-slate-700">Select Patient</span>
            <select value={assignPatientId} onChange={(e) => setAssignPatientId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
              {patients.map((pt) => (
                <option key={pt.id} value={pt.id}>{pt.patientCode} — {pt.name}</option>
              ))}
            </select>
          </label>
          <label className="block w-36">
            <span className="font-semibold text-slate-700">Bed Label</span>
            <input required value={bedLabel} onChange={(e) => setBedLabel(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <button type="submit" className="rounded-lg bg-[#1D63B8] px-4 py-2 font-semibold text-white cursor-pointer">Admit Patient</button>
          <button type="button" onClick={() => setAssignRoomId(null)} className="rounded-lg border border-slate-300 px-3 py-2 text-slate-600 cursor-pointer">Cancel</button>
        </form>
      )}

      {loading ? (
        <div className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {rooms.map((r) => {
            const avail = Math.max(0, r.bedCount - r.occupiedBeds);
            const full = avail === 0;
            return (
              <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3 text-xs flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#1D63B8]">
                        <BedDouble className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-mono text-sm font-bold text-[#0F1E36]">{r.roomNumber}</div>
                        <div className="text-slate-500">{r.wardName}</div>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${full ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}>
                      {full ? 'Full' : `${avail} Free`}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-slate-600">
                    <span>{formatLabel(r.roomType)}</span>
                    <span className="font-mono font-semibold text-[#0F1E36]">{formatCurrency(r.dailyRate, currency)}/day</span>
                  </div>

                  {r.activeAssignments.length > 0 && (
                    <div className="space-y-1.5 border-t border-slate-100 pt-2">
                      {r.activeAssignments.map((a) => (
                        <div key={a.assignmentId} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                          <span className="truncate font-medium text-[#0F1E36]">{a.patientName} ({a.bedLabel})</span>
                          {canManageRooms && (
                            <button
                              type="button"
                              onClick={() => void handleDischarge(a.assignmentId, a.patientName)}
                              className="inline-flex items-center gap-1 text-red-700 font-semibold shrink-0 cursor-pointer"
                            >
                              <LogOut className="h-3 w-3" /> Discharge
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canManageRooms && !full && (
                  <button
                    type="button"
                    onClick={() => {
                      setAssignRoomId(r.id);
                      setBedLabel(`Bed ${r.occupiedBeds + 1}`);
                    }}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 font-semibold text-[#0F1E36] hover:bg-blue-50 hover:border-[#1D63B8] cursor-pointer"
                  >
                    Assign Patient Bed
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ---------------- PHARMACY DESK ---------------- */

export const PharmacyTab: React.FC = () => {
  const [meds, setMeds] = useState<
    Array<{
      id: number;
      patientCode: string;
      patientName: string;
      medicineName: string;
      dosage: string;
      frequency: string;
      prescribedByName: string;
      startDate: string;
      nextDoseSchedule: string;
      status: string;
      isDemo: boolean;
    }>
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authFetch('/api/ehr/pharmacy')
      .then((r) => r.json())
      .then((d) => setMeds(d.medications ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0F1E36]">Pharmacy &amp; Active Medications</h2>
        <p className="text-sm text-slate-500 mt-0.5">Live medication orders synchronized directly from shared patient EHR profiles.</p>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Medicine</th>
              <th className="px-4 py-3">Patient</th>
              <th className="px-4 py-3">Dosage &amp; Frequency</th>
              <th className="px-4 py-3">Prescribing Doctor</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Loading pharmacy queue...</td></tr>
            ) : meds.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No active medications prescribed yet.</td></tr>
            ) : (
              meds.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5 font-semibold text-[#0F1E36]">
                      <Pill className="h-4 w-4 text-[#0D9488]" />
                      {m.medicineName}
                    </div>
                  </td>
                  <td className="px-4 py-3">{m.patientName} <span className="font-mono text-slate-400">({m.patientCode})</span></td>
                  <td className="px-4 py-3 font-mono">{m.dosage} · {m.frequency}</td>
                  <td className="px-4 py-3 text-slate-600">{m.prescribedByName}</td>
                  <td className="px-4 py-3 capitalize font-semibold text-emerald-700">{m.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ---------------- DEPARTMENTS MANAGEMENT ---------------- */

export const DepartmentsTab: React.FC<{
  departments: Department[];
  isAdmin: boolean;
  onUpdated: () => void;
}> = ({ departments, isAdmin, onUpdated }) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [timings, setTimings] = useState('Mon–Sat · 09:00–17:00');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    const res = await authFetch('/api/admin/departments', {
      method: 'POST',
      body: JSON.stringify({ name, description, timings }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Could not add department.');
      return;
    }
    setName('');
    setDescription('');
    setFeedback(`Department "${data.department.name}" added.`);
    onUpdated();
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0F1E36]">Clinical Departments</h2>
        <p className="text-sm text-slate-500 mt-0.5">Active specialties serving outpatients and inpatient rooms.</p>
      </div>
      {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">{error}</div>}
      {feedback && <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{feedback}</div>}

      {isAdmin && (
        <form onSubmit={handleCreate} className="rounded-2xl border border-slate-200 bg-white p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <input required placeholder="Department name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
          <input placeholder="Timings" value={timings} onChange={(e) => setTimings(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="rounded-lg bg-[#0F1E36] px-4 py-2 font-semibold text-white cursor-pointer">Add Department</button>
          <input placeholder="Short clinical description" value={description} onChange={(e) => setDescription(e.target.value)} className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2" />
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {departments.map((d) => (
          <div key={d.id} className="rounded-2xl border border-slate-200 bg-white p-5 flex items-start gap-3.5 text-xs">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#0F1E36]">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#0F1E36]">{d.name}</div>
              <p className="mt-1 text-slate-600 leading-relaxed">{d.description || 'Clinical outpatient specialty.'}</p>
              <div className="mt-2 font-mono text-[11px] text-[#0D9488]">{d.timings || 'Standard outpatient hours'}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------- NOTIFICATIONS ---------------- */

export const NotificationsTab: React.FC = () => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/ehr/notifications');
      const data = await res.json();
      setItems(data.notifications ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const markRead = async (id: number) => {
    await authFetch(`/api/ehr/notifications/${id}/read`, { method: 'POST' });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#0F1E36]">Notifications</h2>
        <p className="text-sm text-slate-500 mt-0.5">Role-specific alerts, approvals, and clinical updates.</p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white divide-y divide-slate-100">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading alerts...</div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">All caught up — no active notifications.</div>
        ) : (
          items.map((n) => (
            <div key={n.id} className={`flex items-start justify-between gap-4 p-4 text-xs ${n.isRead ? 'bg-white' : 'bg-blue-50/40'}`}>
              <div className="flex items-start gap-3">
                <Bell className={`h-4 w-4 shrink-0 mt-0.5 ${n.isRead ? 'text-slate-400' : 'text-[#1D63B8]'}`} />
                <div>
                  <div className="font-semibold text-[#0F1E36]">{n.title}</div>
                  <p className="mt-0.5 text-slate-600">{n.message}</p>
                  <div className="mt-1 font-mono text-[10px] text-slate-400">{new Date(n.createdAt).toLocaleString()}</div>
                </div>
              </div>
              {!n.isRead && (
                <button type="button" onClick={() => void markRead(n.id)} className="inline-flex items-center gap-1 text-[#1D63B8] font-semibold shrink-0 cursor-pointer">
                  <Check className="h-3.5 w-3.5" /> Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
