import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Plus, X } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import {
  formatLabel,
  type AppointmentRecord,
  type AppointmentStatus,
  type AuthUserContext,
  type PatientRecord,
  type PublicDoctor,
  type SlotItem,
} from '../../types/hospital';

interface AppointmentsTabProps {
  authUser: AuthUserContext;
  doctors: PublicDoctor[];
  presetBooking?: { doctorId: number; date: string; startTime: string } | null;
  onClearPreset?: () => void;
}

export const AppointmentsTab: React.FC<AppointmentsTabProps> = ({
  authUser,
  doctors,
  presetBooking,
  onClearPreset,
}) => {
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');

  const [showBook, setShowBook] = useState(false);
  const [bookDoctorId, setBookDoctorId] = useState<string>(String(doctors[0]?.id ?? ''));
  const [bookPatientId, setBookPatientId] = useState<string>('');
  const [bookDate, setBookDate] = useState('2026-12-26');
  const [bookSlot, setBookSlot] = useState('');
  const [bookReason, setBookReason] = useState('');
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotNote, setSlotNote] = useState('');
  const [saving, setSaving] = useState(false);

  const canBookForOthers = authUser.role === 'admin' || authUser.role === 'staff';
  const canBook = canBookForOthers || authUser.role === 'patient';

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await authFetch(`/api/appointments${qs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load appointments');
      setAppointments(data.appointments ?? []);

      if (canBookForOthers) {
        const pRes = await authFetch('/api/patients');
        const pData = await pRes.json();
        if (pRes.ok) {
          setPatients(pData.patients ?? []);
          if (!bookPatientId && pData.patients?.[0]) {
            setBookPatientId(String(pData.patients[0].id));
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load appointments');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, canBookForOthers, bookPatientId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (presetBooking) {
      setBookDoctorId(String(presetBooking.doctorId));
      setBookDate(presetBooking.date);
      setBookSlot(presetBooking.startTime);
      setShowBook(true);
      onClearPreset?.();
    }
  }, [presetBooking, onClearPreset]);

  useEffect(() => {
    if (!showBook || !bookDoctorId || !bookDate) return;
    let active = true;
    setSlotNote('');
    fetch(`/api/doctors/${bookDoctorId}/availability?date=${encodeURIComponent(bookDate)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setSlots(data.slots ?? []);
        if (data.reason) setSlotNote(data.reason);
      })
      .catch(() => active && setSlotNote('Unable to check slot availability.'));
    return () => {
      active = false;
    };
  }, [showBook, bookDoctorId, bookDate]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookSlot) {
      setError('Please select an available time slot.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        doctorId: Number(bookDoctorId),
        appointmentDate: bookDate,
        startTime: bookSlot,
        reason: bookReason,
      };
      if (canBookForOthers) {
        payload['patientId'] = Number(bookPatientId);
      }
      const res = await authFetch('/api/appointments', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Booking failed');
      setShowBook(false);
      setBookReason('');
      setBookSlot('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to book appointment.');
    } finally {
      setSaving(false);
    }
  };

  const transitionStatus = async (aptId: number, status: AppointmentStatus) => {
    setError(null);
    try {
      const res = await authFetch(`/api/appointments/${aptId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status update failed');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Appointments</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Schedule-validated, conflict-proof appointment booking and visit tracking.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Filter appointments by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
          >
            <option value="">All statuses</option>
            <option value="requested">Requested</option>
            <option value="confirmed">Confirmed</option>
            <option value="checked_in">Checked In</option>
            <option value="in_consultation">In Consultation</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {canBook && (
            <button
              type="button"
              onClick={() => setShowBook(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Book Appointment
            </button>
          )}
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Date & Time</th>
              <th className="px-4 py-3">Patient</th>
              <th className="px-4 py-3">Doctor</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Loading appointments...</td></tr>
            ) : appointments.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No appointments recorded.</td></tr>
            ) : (
              appointments.map((apt) => (
                <tr key={apt.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700">{apt.appointmentCode}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-900 whitespace-nowrap">
                    {apt.appointmentDate} · {apt.startTime}–{apt.endTime}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{apt.patientName}</div>
                    <div className="text-xs text-slate-500">
                      {apt.patientCode} · BMI {apt.patientBmi.toFixed(1)} ({apt.patientBmiVerdict})
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-sm text-slate-900">{apt.doctorName}</div>
                    <div className="text-xs text-slate-500">{apt.departmentName}</div>
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold text-slate-800 whitespace-nowrap">
                    {formatLabel(apt.status)}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    {canBookForOthers && apt.status === 'requested' && (
                      <button type="button" onClick={() => transitionStatus(apt.id, 'confirmed')} className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer">
                        Confirm
                      </button>
                    )}
                    {canBookForOthers && apt.status === 'confirmed' && (
                      <button type="button" onClick={() => transitionStatus(apt.id, 'checked_in')} className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer">
                        Check In
                      </button>
                    )}
                    {authUser.role === 'doctor' && (apt.status === 'confirmed' || apt.status === 'checked_in') && (
                      <button type="button" onClick={() => transitionStatus(apt.id, 'in_consultation')} className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer">
                        Start
                      </button>
                    )}
                    {['requested', 'pending_confirmation', 'confirmed', 'checked_in'].includes(apt.status) && (
                      <button type="button" onClick={() => transitionStatus(apt.id, 'cancelled')} className="text-xs font-semibold text-red-700 hover:text-red-900 cursor-pointer">
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showBook && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={handleBook} className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-slate-900">
                <Calendar className="h-4 w-4 text-teal-700" />
                Book Appointment
              </h3>
              <button type="button" onClick={() => setShowBook(false)} aria-label="Close modal" className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            {canBookForOthers && (
              <label className="block text-sm">
                <span className="text-xs font-medium text-slate-700">Patient *</span>
                <select value={bookPatientId} onChange={(e) => setBookPatientId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>{p.patientCode} — {p.name}</option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Doctor *</span>
                <select value={bookDoctorId} onChange={(e) => setBookDoctorId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>{d.fullName} ({d.specialty})</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Date *</span>
                <input type="date" required value={bookDate} onChange={(e) => { setBookDate(e.target.value); setBookSlot(''); }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
              </label>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-700 mb-2">Select Available Slot *</div>
              {slotNote ? (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">{slotNote}</p>
              ) : (
                <div className="grid grid-cols-4 gap-2 max-h-40 overflow-y-auto">
                  {slots.map((s) => (
                    <button
                      key={s.startTime}
                      type="button"
                      disabled={!s.available}
                      onClick={() => setBookSlot(s.startTime)}
                      className={`rounded-lg border px-2 py-1.5 text-xs font-mono cursor-pointer ${
                        !s.available
                          ? 'bg-slate-100 border-slate-200 text-slate-400 line-through cursor-not-allowed'
                          : bookSlot === s.startTime
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-white border-slate-300 text-slate-900 hover:border-teal-700'
                      }`}
                    >
                      {s.startTime}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <label className="block text-sm">
              <span className="text-xs font-medium text-slate-700">Reason for Visit</span>
              <input value={bookReason} onChange={(e) => setBookReason(e.target.value)} placeholder="Consultation reason" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowBook(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving || !bookSlot} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer">
                {saving ? 'Booking...' : 'Confirm Booking'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
