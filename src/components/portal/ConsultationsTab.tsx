import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import type {
  AppointmentRecord,
  AuthUserContext,
  ConsultationRecord,
} from '../../types/hospital';

interface ConsultationsTabProps {
  authUser: AuthUserContext;
}

export const ConsultationsTab: React.FC<ConsultationsTabProps> = ({ authUser }) => {
  const isDoctor = authUser.role === 'doctor';
  const [consultations, setConsultations] = useState<ConsultationRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [form, setForm] = useState({
    appointmentId: '',
    clinicalNotes: '',
    diagnosis: '',
    treatmentPlan: '',
    followUpRecommendation: '',
    followUpDate: '',
    complete: true,
  });

  const [rxForId, setRxForId] = useState<number | null>(null);
  const [rxInstructions, setRxInstructions] = useState('');
  const [rxItems, setRxItems] = useState([
    { medicineName: '', dosage: '', frequency: 'Once daily', duration: '5 days', quantity: 5, instructions: 'After food' },
  ]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, aRes] = await Promise.all([
        authFetch('/api/consultations'),
        isDoctor ? authFetch('/api/appointments') : Promise.resolve(null),
      ]);
      const cData = await cRes.json();
      if (!cRes.ok) throw new Error(cData.error || 'Failed to load consultations');
      setConsultations(cData.consultations ?? []);
      if (aRes) {
        const aData = await aRes.json();
        const eligible = (aData.appointments ?? []).filter(
          (a: AppointmentRecord) => !['cancelled', 'rejected', 'no_show'].includes(a.status),
        );
        setAppointments(eligible);
        if (!form.appointmentId && eligible[0]) {
          setForm((prev) => ({ ...prev, appointmentId: String(eligible[0].id) }));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load consultations.');
    } finally {
      setLoading(false);
    }
  }, [isDoctor, form.appointmentId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const saveConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch('/api/consultations', {
        method: 'POST',
        body: JSON.stringify({
          appointmentId: Number(form.appointmentId),
          clinicalNotes: form.clinicalNotes,
          diagnosis: form.diagnosis,
          treatmentPlan: form.treatmentPlan,
          followUpRecommendation: form.followUpRecommendation,
          followUpDate: form.followUpDate || null,
          complete: form.complete,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save consultation');
      setMessage('Consultation saved securely.');
      setForm({ ...form, clinicalNotes: '', diagnosis: '', treatmentPlan: '', followUpRecommendation: '', followUpDate: '' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const createPrescription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rxForId) return;
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch('/api/prescriptions', {
        method: 'POST',
        body: JSON.stringify({
          consultationId: rxForId,
          generalInstructions: rxInstructions,
          items: rxItems.filter((i) => i.medicineName.trim()),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Prescription creation failed');
      setMessage(`Prescription ${data.prescription.prescriptionCode} created.`);
      setRxForId(null);
      setRxInstructions('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create prescription.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Consultations</h2>
        <p className="text-sm text-slate-600 mt-1">
          Completed consultations are preserved permanently and require traceable amendments for corrections.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {message && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">{message}</div>}

      {isDoctor && (
        <form onSubmit={saveConsultation} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-slate-900">Record Consultation</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Assigned Appointment *</span>
              <select required value={form.appointmentId} onChange={(e) => setForm({ ...form, appointmentId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
                {appointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.appointmentCode} — {a.patientName} ({a.appointmentDate} {a.startTime})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Follow-up Date</span>
              <input type="date" value={form.followUpDate} onChange={(e) => setForm({ ...form, followUpDate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Diagnosis *</span>
              <input required value={form.diagnosis} onChange={(e) => setForm({ ...form, diagnosis: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Clinical Notes *</span>
              <textarea required rows={3} value={form.clinicalNotes} onChange={(e) => setForm({ ...form, clinicalNotes: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Treatment Plan</span>
              <input value={form.treatmentPlan} onChange={(e) => setForm({ ...form, treatmentPlan: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
          </div>
          <div className="flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={form.complete} onChange={(e) => setForm({ ...form, complete: e.target.checked })} />
              Mark consultation and appointment as completed
            </label>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer">
              Save Consultation
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-32 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
      ) : (
        <div className="space-y-4">
          {consultations.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs text-slate-500">{c.appointmentCode} · {c.consultationDate}</span>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {c.patientName} ({c.patientCode}) — {c.diagnosis}
                  </h3>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-teal-700 capitalize">{c.status}</span>
                  {isDoctor && (
                    <button
                      type="button"
                      onClick={() => setRxForId(rxForId === c.id ? null : c.id)}
                      className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      Issue Prescription
                    </button>
                  )}
                </div>
              </div>
              <p className="text-sm text-slate-700">{c.clinicalNotes}</p>
              {c.treatmentPlan && <p className="text-xs text-slate-600">Plan: {c.treatmentPlan}</p>}

              {rxForId === c.id && (
                <form onSubmit={createPrescription} className="mt-4 border-t border-slate-200 pt-4 space-y-3">
                  <div className="text-xs font-semibold text-slate-900">New Multi-Medicine Prescription</div>
                  {rxItems.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                      <input required placeholder="Medicine" value={item.medicineName} onChange={(e) => { const next = [...rxItems]; next[idx].medicineName = e.target.value; setRxItems(next); }} className="rounded border border-slate-300 px-2 py-1.5" />
                      <input required placeholder="Dosage" value={item.dosage} onChange={(e) => { const next = [...rxItems]; next[idx].dosage = e.target.value; setRxItems(next); }} className="rounded border border-slate-300 px-2 py-1.5" />
                      <input required placeholder="Frequency" value={item.frequency} onChange={(e) => { const next = [...rxItems]; next[idx].frequency = e.target.value; setRxItems(next); }} className="rounded border border-slate-300 px-2 py-1.5" />
                      <input required placeholder="Duration" value={item.duration} onChange={(e) => { const next = [...rxItems]; next[idx].duration = e.target.value; setRxItems(next); }} className="rounded border border-slate-300 px-2 py-1.5" />
                      <input type="number" min={1} value={item.quantity} onChange={(e) => { const next = [...rxItems]; next[idx].quantity = Number(e.target.value); setRxItems(next); }} className="rounded border border-slate-300 px-2 py-1.5 font-mono" />
                      <button type="button" onClick={() => setRxItems(rxItems.filter((_, i) => i !== idx))} aria-label="Remove medicine" className="flex items-center justify-center rounded border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setRxItems([...rxItems, { medicineName: '', dosage: '', frequency: 'Once daily', duration: '5 days', quantity: 5, instructions: '' }])}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add medicine
                    </button>
                    <input placeholder="General instructions" value={rxInstructions} onChange={(e) => setRxInstructions(e.target.value)} className="flex-1 min-w-[180px] rounded border border-slate-300 px-2 py-1.5 text-xs" />
                    <button type="submit" className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer">
                      Save Prescription
                    </button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
