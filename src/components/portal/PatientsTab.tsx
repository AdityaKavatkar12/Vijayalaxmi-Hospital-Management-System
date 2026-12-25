import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, ArrowUpDown, X, Download } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { computePatientVitals } from '../../lib/hospitalRules';
import type { AuthUserContext, PatientRecord } from '../../types/hospital';

interface PatientsTabProps {
  authUser: AuthUserContext;
  onPatientSynced?: () => void;
  onOpenEhr?: (patientId: number) => void;
}

const VERDICT_CLASS: Record<string, string> = {
  Underweight: 'text-amber-700',
  Normal: 'text-emerald-700',
  Overweight: 'text-amber-700',
  Obese: 'text-red-700',
};

export const PatientsTab: React.FC<PatientsTabProps> = ({ authUser, onPatientSynced, onOpenEhr }) => {
  const isPatient = authUser.role === 'patient';
  const canManage =
    authUser.role === 'admin' || (authUser.role === 'staff' && authUser.staffCanManagePatients);

  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [selfPatient, setSelfPatient] = useState<PatientRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'' | 'height' | 'weight' | 'bmi'>('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<PatientRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    city: '',
    age: '25',
    gender: 'male' as 'male' | 'female' | 'others',
    phone: '',
    email: '',
    address: '',
    emergencyContact: '',
    heightM: '1.7',
    weightKg: '68',
    allergies: '',
    conditions: '',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isPatient) {
        const res = await authFetch('/api/patients/me');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load profile');
        setSelfPatient(data.patient ?? null);
      } else {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (sortBy) {
          params.set('sort_by', sortBy);
          params.set('order', sortOrder);
        }
        const res = await authFetch(`/api/patients?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load patients');
        setPatients(data.patients ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    } finally {
      setLoading(false);
    }
  }, [isPatient, search, sortBy, sortOrder]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      city: '',
      age: '25',
      gender: 'male',
      phone: '',
      email: isPatient ? authUser.email : '',
      address: '',
      emergencyContact: '',
      heightM: '1.7',
      weightKg: '68',
      allergies: '',
      conditions: '',
    });
    setShowModal(true);
  };

  const openEdit = (p: PatientRecord) => {
    setEditing(p);
    setForm({
      name: p.name,
      city: p.city,
      age: String(p.age),
      gender: p.gender,
      phone: p.phone,
      email: p.email,
      address: p.address,
      emergencyContact: p.emergencyContact,
      heightM: String(p.heightM),
      weightKg: String(p.weightKg),
      allergies: p.allergies,
      conditions: p.conditions,
    });
    setShowModal(true);
  };

  const previewVitals = (() => {
    const h = Number(form.heightM);
    const w = Number(form.weightKg);
    if (h > 0 && w > 0) {
      try {
        return computePatientVitals(h, w);
      } catch {
        return null;
      }
    }
    return null;
  })();

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: form.name,
        city: form.city,
        age: Number(form.age),
        gender: form.gender,
        phone: form.phone,
        email: form.email,
        address: form.address,
        emergencyContact: form.emergencyContact,
        heightM: Number(form.heightM),
        weightKg: Number(form.weightKg),
        allergies: form.allergies,
        conditions: form.conditions,
      };
      const url = isPatient
        ? '/api/patients/me'
        : editing
          ? `/api/patients/${editing.id}`
          : '/api/patients';
      const method = isPatient
        ? selfPatient
          ? 'PATCH'
          : 'POST'
        : editing
          ? 'PATCH'
          : 'POST';

      const res = await authFetch(url, { method, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save patient record');
      setShowModal(false);
      await loadData();
      onPatientSynced?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const downloadSummaryPdf = async (p: PatientRecord) => {
    setError(null);
    try {
      const res = await authFetch(`/api/patients/${p.id}/summary/pdf`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Unable to download medical summary PDF.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${p.patientCode}-medical-summary.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.');
    }
  };

  if (isPatient) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900">My Patient Profile</h2>
            <p className="text-sm text-slate-600 mt-1">
              Your patient ID is generated securely on the server and your BMI is automatically recomputed on update.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {selfPatient && (
              <button
                type="button"
                onClick={() => void downloadSummaryPdf(selfPatient)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Medical Summary PDF
              </button>
            )}
            {selfPatient && onOpenEhr && (
              <button
                type="button"
                onClick={() => onOpenEhr(selfPatient.id)}
                className="rounded-lg bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B7A70] cursor-pointer"
              >
                Full Health Profile &amp; Charts
              </button>
            )}
            <button
              type="button"
              onClick={() => (selfPatient ? openEdit(selfPatient) : openCreate())}
              className="rounded-lg bg-[#0F1E36] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D63B8] cursor-pointer"
            >
              {selfPatient ? 'Update Profile' : 'Create Patient Profile'}
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
        )}

        {loading ? (
          <div className="h-40 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
        ) : !selfPatient ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
            <p className="text-sm text-slate-600">
              Complete your patient profile to receive a unique Patient ID and request doctor appointments.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <div className="text-xs text-slate-500">Patient ID</div>
              <div className="font-mono text-lg font-semibold text-slate-900 mt-0.5">{selfPatient.patientCode}</div>
              <div className="mt-4 text-xs text-slate-500">Full Name</div>
              <div className="text-sm font-medium text-slate-900">{selfPatient.name}</div>
              <div className="mt-1 text-xs text-slate-600">
                {selfPatient.age} yrs · {selfPatient.gender} · {selfPatient.city}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Vitals & BMI</div>
              <div className="font-mono text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
                {selfPatient.bmi.toFixed(2)}
              </div>
              <div className={`text-xs font-semibold ${VERDICT_CLASS[selfPatient.bmiVerdict] ?? 'text-slate-700'}`}>
                {selfPatient.bmiVerdict}
              </div>
              <div className="mt-2 text-xs text-slate-600 font-mono">
                Height: {selfPatient.heightM} m · Weight: {selfPatient.weightKg} kg
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Allergies & History</div>
              <div className="text-sm text-slate-900 mt-0.5">{selfPatient.allergies || 'None reported'}</div>
              <div className="mt-3 text-xs text-slate-500">Conditions</div>
              <div className="text-sm text-slate-700">{selfPatient.conditions || 'None recorded'}</div>
            </div>
          </div>
        )}

        {showModal && (
          <PatientModal
            editing={Boolean(selfPatient)}
            form={form}
            setForm={setForm}
            previewVitals={previewVitals}
            saving={saving}
            onClose={() => setShowModal(false)}
            onSubmit={handleSave}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Patients Registry</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Patient directory with automated BMI calculation, WHO health classification, and sorting.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Register Patient
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, phone, city"
            aria-label="Search patients"
            className="w-64 rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2">
          <ArrowUpDown className="h-4 w-4 text-slate-400" />
          <select
            aria-label="Sort patients by"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as '' | 'height' | 'weight' | 'bmi')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-teal-700 focus:outline-none"
          >
            <option value="">Sort by Patient ID</option>
            <option value="bmi">Sort by BMI</option>
            <option value="weight">Sort by Weight</option>
            <option value="height">Sort by Height</option>
          </select>

          {sortBy && (
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {sortOrder === 'desc' ? 'High → Low' : 'Low → High'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              <th className="px-4 py-3">ID</th>
              <th className="px-4 py-3">Patient</th>
              <th className="px-4 py-3">Age / Gender</th>
              <th className="px-4 py-3 text-right">Height (m)</th>
              <th className="px-4 py-3 text-right">Weight (kg)</th>
              <th className="px-4 py-3 text-right">BMI</th>
              <th className="px-4 py-3">Verdict</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  Loading patient records...
                </td>
              </tr>
            ) : patients.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                  No matching patients found.
                </td>
              </tr>
            ) : (
              patients.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-xs font-medium text-slate-700">{p.patientCode}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{p.name}</div>
                    <div className="text-xs text-slate-500">
                      {p.city}
                      {p.phone ? ` · ${p.phone}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                    {p.age} · {p.gender}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{p.heightM.toFixed(2)}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">{p.weightKg.toFixed(1)}</td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums">
                    {p.bmi.toFixed(2)}
                  </td>
                  <td className={`px-4 py-3 text-xs font-semibold ${VERDICT_CLASS[p.bmiVerdict] ?? 'text-slate-700'}`}>
                    {p.bmiVerdict}
                  </td>
                  <td className="px-4 py-3 text-right space-x-3 whitespace-nowrap">
                    {onOpenEhr && (
                      <button
                        type="button"
                        onClick={() => onOpenEhr(p.id)}
                        className="text-xs font-semibold text-[#1D63B8] hover:text-[#0F1E36] cursor-pointer"
                      >
                        Health Profile
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void downloadSummaryPdf(p)}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      Summary PDF
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="text-xs font-semibold text-[#0D9488] hover:text-[#0B7A70] cursor-pointer"
                      >
                        Edit
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showModal && (
        <PatientModal
          editing={Boolean(editing)}
          form={form}
          setForm={setForm}
          previewVitals={previewVitals}
          saving={saving}
          onClose={() => setShowModal(false)}
          onSubmit={handleSave}
        />
      )}
    </div>
  );
};

interface PatientModalProps {
  editing: boolean;
  form: {
    name: string;
    city: string;
    age: string;
    gender: 'male' | 'female' | 'others';
    phone: string;
    email: string;
    address: string;
    emergencyContact: string;
    heightM: string;
    weightKg: string;
    allergies: string;
    conditions: string;
  };
  setForm: React.Dispatch<React.SetStateAction<PatientModalProps['form']>>;
  previewVitals: { bmi: number; verdict: string } | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

const PatientModal: React.FC<PatientModalProps> = ({
  editing,
  form,
  setForm,
  previewVitals,
  saving,
  onClose,
  onSubmit,
}) => (
  <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
    <form
      onSubmit={onSubmit}
      className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 space-y-4"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <h3 className="font-display text-lg font-bold text-slate-900">
          {editing ? 'Update Patient Record' : 'Register New Patient'}
        </h3>
        <button type="button" onClick={onClose} aria-label="Close modal" className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Full Name *</span>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">City *</span>
          <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Age (1–119) *</span>
          <input type="number" min={1} max={119} required value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Gender *</span>
          <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as 'male' | 'female' | 'others' })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="others">Others</option>
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Height (m) *</span>
          <input type="number" step="0.01" min="0.4" max="2.6" required value={form.heightM} onChange={(e) => setForm({ ...form, heightM: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Weight (kg) *</span>
          <input type="number" step="0.1" min="1" max="400" required value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Phone</span>
          <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-700">Emergency Contact</span>
          <input value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-xs font-medium text-slate-700">Known Allergies</span>
          <input value={form.allergies} onChange={(e) => setForm({ ...form, allergies: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
        <label className="block sm:col-span-2">
          <span className="text-xs font-medium text-slate-700">Existing Conditions</span>
          <input value={form.conditions} onChange={(e) => setForm({ ...form, conditions: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>
      </div>

      {previewVitals && (
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700 flex items-center justify-between">
          <span>Server-verified BMI preview</span>
          <span className="font-mono font-semibold">
            {previewVitals.bmi.toFixed(2)} · {previewVitals.verdict}
          </span>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer">
          {saving ? 'Saving...' : 'Save Record'}
        </button>
      </div>
    </form>
  </div>
);
