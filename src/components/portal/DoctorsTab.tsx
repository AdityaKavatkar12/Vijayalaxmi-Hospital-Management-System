import React, { useCallback, useEffect, useState } from 'react';
import { authFetch } from '../../lib/firebase';
import {
  DAY_NAMES,
  formatCurrency,
  formatLabel,
  type AuthUserContext,
  type Department,
  type DoctorSchedule,
} from '../../types/hospital';

interface DoctorAppRow {
  id: number;
  departmentName: string;
  fullName: string;
  email: string;
  phone: string;
  specialty: string;
  qualifications: string;
  registrationNumber: string;
  registrationCouncil: string;
  experienceYears: number;
  consultationFee: string;
  status: string;
  isActive: boolean;
  reviewNote: string;
  history: Array<{ id: number; previousStatus: string | null; newStatus: string; note: string; createdAt: string }>;
}

interface DoctorsTabProps {
  authUser: AuthUserContext;
  departments: Department[];
  onUpdated?: () => void;
}

export const DoctorsTab: React.FC<DoctorsTabProps> = ({ authUser, departments, onUpdated }) => {
  const isAdmin = authUser.role === 'admin';
  const [applications, setApplications] = useState<DoctorAppRow[]>([]);
  const [myDoctor, setMyDoctor] = useState<DoctorAppRow | null>(null);
  const [mySchedules, setMySchedules] = useState<DoctorSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});

  // Doctor application form
  const [appForm, setAppForm] = useState({
    departmentId: String(departments[0]?.id ?? ''),
    fullName: authUser.fullName || '',
    phone: '',
    gender: 'others' as 'male' | 'female' | 'others',
    specialty: '',
    qualifications: '',
    degrees: '',
    registrationNumber: '',
    registrationCouncil: '',
    experienceYears: '3',
    biography: '',
    languages: 'English',
    consultationFee: '600',
  });

  // Schedule form
  const [schedForm, setSchedForm] = useState({
    dayOfWeek: '1',
    startTime: '09:00',
    endTime: '17:00',
    slotDurationMin: '30',
    breakStart: '13:00',
    breakEnd: '14:00',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isAdmin) {
        const res = await authFetch('/api/admin/doctors/applications');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load doctor applications');
        setApplications(data.applications ?? []);
      } else if (authUser.doctorProfileId) {
        const res = await authFetch('/api/doctors/me/profile');
        const data = await res.json();
        if (res.ok) {
          setMyDoctor(data.doctor ?? null);
          setMySchedules(data.schedules ?? []);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load doctor data.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, authUser.doctorProfileId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleReview = async (
    doctorId: number,
    decision: 'approved' | 'rejected' | 'correction_requested' | 'suspended',
  ) => {
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch(`/api/admin/doctors/applications/${doctorId}/review`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: reviewNotes[doctorId] || '' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Review failed');
      setMessage(`Doctor application marked as ${formatLabel(decision)}.`);
      await loadData();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed');
    }
  };

  const submitDoctorApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch('/api/doctors/applications', {
        method: 'POST',
        body: JSON.stringify({
          ...appForm,
          departmentId: Number(appForm.departmentId || departments[0]?.id),
          experienceYears: Number(appForm.experienceYears),
          consultationFee: Number(appForm.consultationFee),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Application failed');
      setMessage(data.message || 'Application submitted.');
      await loadData();
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit application');
    }
  };

  const saveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch('/api/doctors/me/schedule', {
        method: 'POST',
        body: JSON.stringify({
          dayOfWeek: Number(schedForm.dayOfWeek),
          startTime: schedForm.startTime,
          endTime: schedForm.endTime,
          slotDurationMin: Number(schedForm.slotDurationMin),
          breakStart: schedForm.breakStart || null,
          breakEnd: schedForm.breakEnd || null,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Schedule save failed');
      setMessage('Weekly schedule updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Schedule update failed');
    }
  };

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">
            {myDoctor ? 'Doctor Profile & Schedule' : 'Doctor Registration Application'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Submitted registrations remain pending until verified by a hospital administrator.
          </p>
        </div>

        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {message && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">{message}</div>}

        {myDoctor && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-lg font-semibold text-slate-900">{myDoctor.fullName}</h3>
              <span className="text-xs font-semibold text-teal-700">
                Status: {formatLabel(myDoctor.status)} · {myDoctor.isActive ? 'Active' : 'Inactive'}
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {myDoctor.qualifications} · Reg {myDoctor.registrationNumber} ({myDoctor.registrationCouncil})
            </p>
            {myDoctor.reviewNote && (
              <p className="text-xs text-slate-500 border-t border-slate-200 pt-2">
                Admin review note: {myDoctor.reviewNote}
              </p>
            )}
          </div>
        )}

        {myDoctor?.status === 'approved' && myDoctor.isActive && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900">Weekly Outpatient Schedule</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              {mySchedules.map((s) => (
                <div key={s.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="font-semibold text-slate-900">{DAY_NAMES[s.dayOfWeek]}</div>
                  <div className="font-mono text-slate-600 mt-1">
                    {s.startTime}–{s.endTime} ({s.slotDurationMin}m)
                  </div>
                  {s.breakStart && s.breakEnd && (
                    <div className="text-slate-400 font-mono">Break {s.breakStart}–{s.breakEnd}</div>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={saveSchedule} className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-3 border-t border-slate-200 text-xs">
              <select value={schedForm.dayOfWeek} onChange={(e) => setSchedForm({ ...schedForm, dayOfWeek: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 bg-white">
                {DAY_NAMES.map((d, i) => (
                  <option key={d} value={i}>{d}</option>
                ))}
              </select>
              <input type="time" value={schedForm.startTime} onChange={(e) => setSchedForm({ ...schedForm, startTime: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 font-mono" />
              <input type="time" value={schedForm.endTime} onChange={(e) => setSchedForm({ ...schedForm, endTime: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 font-mono" />
              <input type="number" min={10} max={180} value={schedForm.slotDurationMin} onChange={(e) => setSchedForm({ ...schedForm, slotDurationMin: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 font-mono" />
              <input type="time" value={schedForm.breakStart} onChange={(e) => setSchedForm({ ...schedForm, breakStart: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-2 font-mono" />
              <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800 cursor-pointer">
                Save Day
              </button>
            </form>
          </div>
        )}

        {(!myDoctor || myDoctor.status === 'correction_requested') && (
          <form onSubmit={submitDoctorApplication} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Full Name *</span>
                <input required value={appForm.fullName} onChange={(e) => setAppForm({ ...appForm, fullName: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Department *</span>
                <select value={appForm.departmentId} onChange={(e) => setAppForm({ ...appForm, departmentId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Specialty *</span>
                <input required value={appForm.specialty} onChange={(e) => setAppForm({ ...appForm, specialty: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Qualifications *</span>
                <input required placeholder="MBBS, MD" value={appForm.qualifications} onChange={(e) => setAppForm({ ...appForm, qualifications: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Medical Registration No *</span>
                <input required value={appForm.registrationNumber} onChange={(e) => setAppForm({ ...appForm, registrationNumber: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Registration Council *</span>
                <input required value={appForm.registrationCouncil} onChange={(e) => setAppForm({ ...appForm, registrationCouncil: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Phone *</span>
                <input required value={appForm.phone} onChange={(e) => setAppForm({ ...appForm, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Experience (years) *</span>
                <input type="number" min={0} max={70} required value={appForm.experienceYears} onChange={(e) => setAppForm({ ...appForm, experienceYears: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">Professional Biography</span>
                <textarea rows={3} value={appForm.biography} onChange={(e) => setAppForm({ ...appForm, biography: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
            </div>
            <button type="submit" className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer">
              Submit Application for Verification
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Doctor Applications & Approvals</h2>
        <p className="text-sm text-slate-600 mt-1">
          Verify medical registration credentials before granting clinical access or public directory visibility.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {message && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">{message}</div>}

      {loading ? (
        <div className="h-40 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
      ) : (
        <div className="space-y-4">
          {applications.map((doc) => (
            <div key={doc.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">{doc.fullName}</h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    {doc.specialty} · {doc.departmentName} · {doc.qualifications} · {doc.experienceYears} yrs
                  </p>
                  <p className="text-xs font-mono text-slate-500 mt-1">
                    Reg: {doc.registrationNumber} · {doc.registrationCouncil} · Fee {formatCurrency(doc.consultationFee)}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-900">{formatLabel(doc.status)}</div>
                  <div className="text-xs text-slate-500">{doc.isActive ? 'Directory Active' : 'Access Restricted'}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                <input
                  type="text"
                  placeholder="Optional review note"
                  value={reviewNotes[doc.id] ?? ''}
                  onChange={(e) => setReviewNotes({ ...reviewNotes, [doc.id]: e.target.value })}
                  className="flex-1 min-w-[200px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                {doc.status !== 'approved' && (
                  <button type="button" onClick={() => handleReview(doc.id, 'approved')} className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer">
                    Approve
                  </button>
                )}
                {doc.status === 'pending' && (
                  <button type="button" onClick={() => handleReview(doc.id, 'correction_requested')} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                    Request Corrections
                  </button>
                )}
                {doc.status !== 'rejected' && doc.status !== 'suspended' && (
                  <button type="button" onClick={() => handleReview(doc.id, doc.status === 'approved' ? 'suspended' : 'rejected')} className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer">
                    {doc.status === 'approved' ? 'Suspend' : 'Reject'}
                  </button>
                )}
              </div>

              {doc.history.length > 0 && (
                <div className="text-xs text-slate-500 space-y-1">
                  {doc.history.slice(0, 3).map((h) => (
                    <div key={h.id}>
                      {formatLabel(h.previousStatus || 'submitted')} → {formatLabel(h.newStatus)}
                      {h.note ? ` · ${h.note}` : ''}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
