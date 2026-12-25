import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BedDouble,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Droplets,
  FileText,
  Heart,
  HeartPulse,
  History,
  Phone,
  Pill,
  Plus,
  Stethoscope,
  Thermometer,
  UserRound,
  Wind,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { authFetch } from '../../lib/firebase';
import {
  formatLabel,
  type AuthUserContext,
  type CentralizedEhrPayload,
  type MedicalConditionRecord,
  type MedicalReportRecord,
} from '../../types/hospital';
import { Avatar } from './Avatar';

interface CentralizedPatientProfileProps {
  patientId: number;
  authUser: AuthUserContext;
  onBack?: () => void;
  defaultSubTab?: 'overview' | 'charts' | 'history' | 'medications' | 'reports' | 'consultations' | 'audit';
}

type RangeKey = '7d' | '30d' | '3m' | '6m' | '1y';

const RANGE_DAYS: Record<RangeKey, number> = {
  '7d': 7,
  '30d': 30,
  '3m': 90,
  '6m': 180,
  '1y': 365,
};

const COND_STATUS_STYLE: Record<string, string> = {
  active: 'bg-red-50 text-red-700 border-red-200',
  managed: 'bg-blue-50 text-blue-700 border-blue-200',
  monitoring: 'bg-amber-50 text-amber-800 border-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

const REPORT_CATEGORY_LABEL: Record<MedicalReportRecord['category'], string> = {
  blood_test: 'Blood Test',
  xray: 'X-Ray',
  mri: 'MRI Scan',
  ct_scan: 'CT Scan',
  ecg: 'ECG',
  other: 'Diagnostic Report',
};

export const CentralizedPatientProfile: React.FC<CentralizedPatientProfileProps> = ({
  patientId,
  authUser,
  onBack,
  defaultSubTab = 'overview',
}) => {
  const [ehr, setEhr] = useState<CentralizedEhrPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [subTab, setSubTab] = useState(defaultSubTab);
  const [range, setRange] = useState<RangeKey>('1y');
  const [reportFilter, setReportFilter] = useState<string>('all');

  // Interactive modal/panel flags
  const [showVitalsForm, setShowVitalsForm] = useState(false);
  const [showProfileEdit, setShowProfileEdit] = useState(false);
  const [showConditionForm, setShowConditionForm] = useState(false);
  const [showMedForm, setShowMedForm] = useState(false);
  const [showReportForm, setShowReportForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const isDoctor = authUser.role === 'doctor' && authUser.doctorStatus === 'approved' && authUser.doctorIsActive;
  const isStaff = authUser.role === 'staff' && authUser.staffApprovalStatus === 'approved';
  const isAdmin = authUser.role === 'admin';
  const isPatient = authUser.role === 'patient';
  const canRecordVitals = isAdmin || isDoctor || isStaff;
  const canEditSharedHistory = isAdmin || isDoctor || (isStaff && authUser.staffCanManagePatients);
  const canPrescribeOrDiagnose = isAdmin || isDoctor;

  const [vForm, setVForm] = useState({
    heightM: '1.75',
    weightKg: '70',
    systolicBp: '',
    diastolicBp: '',
    heartRate: '',
    temperatureC: '36.6',
    spo2: '98',
    bloodGlucoseMgDl: '',
    notes: '',
  });
  const [pForm, setPForm] = useState({
    bloodGroup: '',
    emergencyContact: '',
    allergies: '',
    conditions: '',
    previousConditions: '',
    pastSurgeries: '',
    familyHistory: '',
    currentMedicalStatus: 'Stable',
  });
  const [cForm, setCForm] = useState({
    diseaseName: '',
    diagnosisDate: new Date().toISOString().slice(0, 10),
    status: 'active' as 'active' | 'managed' | 'monitoring',
    treatmentInfo: '',
    followUpNote: '',
  });
  const [mForm, setMForm] = useState({
    medicineName: '',
    dosage: '',
    frequency: 'Once daily',
    startDate: new Date().toISOString().slice(0, 10),
    endDate: '',
    nextDoseSchedule: '',
    instructions: '',
  });
  const [rForm, setRForm] = useState({
    category: 'blood_test' as MedicalReportRecord['category'],
    title: '',
    reportDate: new Date().toISOString().slice(0, 10),
    status: 'available' as MedicalReportRecord['status'],
    summary: '',
    findings: '',
    referenceCode: '',
  });

  const loadEhr = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/ehr/patients/${patientId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load centralized health record.');
      const payload = data.ehr as CentralizedEhrPayload;
      setEhr(payload);
      setVForm((prev) => ({
        ...prev,
        heightM: String(payload.patient.heightM || 1.7),
        weightKg: String(payload.patient.weightKg || 70),
      }));
      setPForm({
        bloodGroup: payload.patient.bloodGroup ?? '',
        emergencyContact: payload.patient.emergencyContact ?? '',
        allergies: payload.patient.allergies ?? '',
        conditions: payload.patient.conditions ?? '',
        previousConditions: payload.patient.previousConditions ?? '',
        pastSurgeries: payload.patient.pastSurgeries ?? '',
        familyHistory: payload.patient.familyHistory ?? '',
        currentMedicalStatus: payload.patient.currentMedicalStatus ?? 'Stable',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load patient EHR.');
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  useEffect(() => {
    void loadEhr();
  }, [loadEhr]);

  const filteredVitals = useMemo(() => {
    if (!ehr) return [];
    const cutoff = Date.now() - RANGE_DAYS[range] * 86400_000;
    const within = ehr.vitals.filter((v) => new Date(v.recordedAt).getTime() >= cutoff);
    return within.length > 0 ? within : ehr.vitals;
  }, [ehr, range]);

  const chartSeries = useMemo(
    () =>
      filteredVitals.map((v) => ({
        date: new Date(v.recordedAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
        bmi: Number(v.bmi.toFixed(2)),
        weight: Number(v.weightKg.toFixed(1)),
        systolic: v.systolicBp,
        diastolic: v.diastolicBp,
        heartRate: v.heartRate,
        glucose: v.bloodGlucoseMgDl,
        spo2: v.spo2,
      })),
    [filteredVitals],
  );

  const submitVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/ehr/patients/${patientId}/vitals`, {
        method: 'POST',
        body: JSON.stringify({
          heightM: Number(vForm.heightM),
          weightKg: Number(vForm.weightKg),
          systolicBp: vForm.systolicBp ? Number(vForm.systolicBp) : null,
          diastolicBp: vForm.diastolicBp ? Number(vForm.diastolicBp) : null,
          heartRate: vForm.heartRate ? Number(vForm.heartRate) : null,
          temperatureC: vForm.temperatureC ? Number(vForm.temperatureC) : null,
          spo2: vForm.spo2 ? Number(vForm.spo2) : null,
          bloodGlucoseMgDl: vForm.bloodGlucoseMgDl ? Number(vForm.bloodGlucoseMgDl) : null,
          notes: vForm.notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record vitals.');
      setShowVitalsForm(false);
      setVForm((prev) => ({ ...prev, notes: '', systolicBp: '', diastolicBp: '', heartRate: '', bloodGlucoseMgDl: '' }));
      setFeedback('Vital signs recorded and shared patient BMI updated.');
      await loadEhr();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save vitals.');
    } finally {
      setSaving(false);
    }
  };

  const submitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/ehr/patients/${patientId}/profile`, {
        method: 'PATCH',
        body: JSON.stringify(pForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update shared profile.');
      setShowProfileEdit(false);
      setFeedback('Centralized medical profile updated with audit entry.');
      await loadEhr();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  };

  const submitCondition = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/ehr/patients/${patientId}/conditions`, {
        method: 'POST',
        body: JSON.stringify(cForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add condition.');
      setShowConditionForm(false);
      setCForm({ ...cForm, diseaseName: '', treatmentInfo: '', followUpNote: '' });
      setFeedback('Diagnosed condition added to shared medical history.');
      await loadEhr();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const markConditionResolved = async (cond: MedicalConditionRecord) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/ehr/conditions/${cond.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'resolved' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to resolve condition.');
      setFeedback(`${cond.diseaseName} marked resolved by ${authUser.fullName}.`);
      await loadEhr();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action denied.');
    }
  };

  const submitMedication = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/ehr/patients/${patientId}/medications`, {
        method: 'POST',
        body: JSON.stringify({
          ...mForm,
          endDate: mForm.endDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not prescribe medication.');
      setShowMedForm(false);
      setMForm({ ...mForm, medicineName: '', dosage: '', nextDoseSchedule: '', instructions: '' });
      setFeedback('Medication added to shared patient profile.');
      await loadEhr();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const logDoseGiven = async (medId: number, medName: string, dosage: string) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/ehr/medications/${medId}/administer`, {
        method: 'POST',
        body: JSON.stringify({ doseGiven: dosage, notes: 'Administered during ward/clinic round.' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not log administration.');
      setFeedback(`Recorded administration of ${medName} (${dosage}).`);
      await loadEhr();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log dose.');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/ehr/patients/${patientId}/reports`, {
        method: 'POST',
        body: JSON.stringify(rForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not add report.');
      setShowReportForm(false);
      setRForm({ ...rForm, title: '', summary: '', findings: '', referenceCode: '' });
      setFeedback('Medical report attached to centralized patient record.');
      await loadEhr();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-72 rounded-2xl border border-slate-200 bg-white animate-pulse" />;
  }
  if (!ehr) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
        {error || 'Patient health record could not be loaded.'}
      </div>
    );
  }

  const p = ehr.patient;
  const latestVital = ehr.vitals[ehr.vitals.length - 1] ?? null;
  const activeMeds = ehr.medications.filter((m) => m.status === 'active');
  const hasGlucoseData = chartSeries.some((s) => s.glucose !== null && s.glucose !== undefined);
  const filteredReports = ehr.reports.filter((r) =>
    reportFilter === 'all' ? true : r.category === reportFilter,
  );

  const tabs = [
    { id: 'overview', label: 'Profile Overview', icon: UserRound },
    { id: 'charts', label: 'Health Analytics', icon: Activity },
    { id: 'history', label: 'History & Conditions', icon: ClipboardList },
    { id: 'medications', label: 'Medications', icon: Pill },
    { id: 'reports', label: 'Medical Reports', icon: FileText },
    { id: 'consultations', label: 'Consultations', icon: Stethoscope },
    { id: 'audit', label: 'Audit Trail', icon: History },
  ] as const;

  const comparisonData = [
    { metric: 'Systolic BP', value: latestVital?.systolicBp ?? 0, target: 120 },
    { metric: 'Diastolic BP', value: latestVital?.diastolicBp ?? 0, target: 80 },
    { metric: 'Heart Rate', value: latestVital?.heartRate ?? 0, target: 75 },
    { metric: 'SpO2 %', value: latestVital?.spo2 ?? 0, target: 98 },
    { metric: 'BMI', value: Math.round(p.bmi * 10) / 10, target: 22 },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-5">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D63B8] hover:text-[#0F1E36] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to list
        </button>
      )}

      {/* Centralized Patient Banner */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,30,54,0.04)]">
        <div className="flex items-center gap-4 min-w-0">
          <Avatar name={p.name} src={p.photoUrl} size="xl" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-display text-2xl font-bold text-[#0F1E36] truncate">{p.name}</h2>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                {p.patientCode}
              </span>
              {p.bloodGroup && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                  <Droplets className="h-3 w-3" />
                  {p.bloodGroup}
                </span>
              )}
              {ehr.containsDemoData && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                  Demonstration Data
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>{p.age} yrs · {formatLabel(p.gender)} · {p.city}</span>
              {p.phone && (
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3 w-3 text-slate-400" /> {p.phone}
                </span>
              )}
              <span>Status: <strong className="text-[#0F1E36]">{p.currentMedicalStatus || 'Stable'}</strong></span>
            </div>
            {ehr.activeRoom && (
              <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-[#0D9488]">
                <BedDouble className="h-3.5 w-3.5" />
                Admitted: Room {ehr.activeRoom.roomNumber} · {ehr.activeRoom.wardName} ({ehr.activeRoom.bedLabel})
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canRecordVitals && (
            <button
              type="button"
              onClick={() => setShowVitalsForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B7A70] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Record Vitals
            </button>
          )}
          {(canEditSharedHistory || isPatient) && (
            <button
              type="button"
              onClick={() => setShowProfileEdit((v) => !v)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F1E36] hover:bg-slate-50 cursor-pointer"
            >
              Edit Shared Profile
            </button>
          )}
        </div>
      </div>

      {/* Allergy Alert Strip */}
      {p.allergies && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
          <span><strong>Recorded Allergies:</strong> {p.allergies}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">{error}</div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">{feedback}</div>
      )}

      {/* Inline Record Vitals Panel */}
      {showVitalsForm && (
        <form onSubmit={submitVitals} className="rounded-2xl border border-[#0D9488]/30 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-sm font-bold text-[#0F1E36]">Record New Vital Signs (Appends to Shared History)</h3>
            <button type="button" onClick={() => setShowVitalsForm(false)} className="text-xs text-slate-500 cursor-pointer">Close</button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="block"><span className="font-medium text-slate-700">Height (m) *</span><input type="number" step="0.01" min="0.4" max="2.6" required value={vForm.heightM} onChange={(e) => setVForm({ ...vForm, heightM: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
            <label className="block"><span className="font-medium text-slate-700">Weight (kg) *</span><input type="number" step="0.1" min="1" max="400" required value={vForm.weightKg} onChange={(e) => setVForm({ ...vForm, weightKg: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
            <label className="block"><span className="font-medium text-slate-700">Systolic BP</span><input type="number" placeholder="120" value={vForm.systolicBp} onChange={(e) => setVForm({ ...vForm, systolicBp: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
            <label className="block"><span className="font-medium text-slate-700">Diastolic BP</span><input type="number" placeholder="80" value={vForm.diastolicBp} onChange={(e) => setVForm({ ...vForm, diastolicBp: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
            <label className="block"><span className="font-medium text-slate-700">Heart Rate (bpm)</span><input type="number" placeholder="72" value={vForm.heartRate} onChange={(e) => setVForm({ ...vForm, heartRate: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
            <label className="block"><span className="font-medium text-slate-700">Temp (°C)</span><input type="number" step="0.1" value={vForm.temperatureC} onChange={(e) => setVForm({ ...vForm, temperatureC: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
            <label className="block"><span className="font-medium text-slate-700">SpO2 (%)</span><input type="number" min="50" max="100" value={vForm.spo2} onChange={(e) => setVForm({ ...vForm, spo2: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
            <label className="block"><span className="font-medium text-slate-700">Glucose (mg/dL)</span><input type="number" step="0.1" placeholder="94" value={vForm.bloodGlucoseMgDl} onChange={(e) => setVForm({ ...vForm, bloodGlucoseMgDl: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 font-mono" /></label>
          </div>
          <input type="text" placeholder="Clinical note (e.g., resting sitting BP after 5 min)" value={vForm.notes} onChange={(e) => setVForm({ ...vForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
          <div className="flex justify-end gap-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-[#0F1E36] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60">
              {saving ? 'Saving...' : 'Save Vital Signs'}
            </button>
          </div>
        </form>
      )}

      {/* Inline Shared Profile Edit */}
      {showProfileEdit && (
        <form onSubmit={submitProfile} className="rounded-2xl border border-[#1D63B8]/30 bg-white p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h3 className="text-sm font-bold text-[#0F1E36]">Update Centralized Medical Profile</h3>
            <button type="button" onClick={() => setShowProfileEdit(false)} className="text-slate-500 cursor-pointer">Close</button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block"><span className="font-medium text-slate-700">Blood Group</span><input value={pForm.bloodGroup} onChange={(e) => setPForm({ ...pForm, bloodGroup: e.target.value })} placeholder="e.g. O+" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
            <label className="block"><span className="font-medium text-slate-700">Emergency Contact</span><input value={pForm.emergencyContact} onChange={(e) => setPForm({ ...pForm, emergencyContact: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
            <label className="block"><span className="font-medium text-slate-700">Allergies</span><input value={pForm.allergies} onChange={(e) => setPForm({ ...pForm, allergies: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
          </div>
          {canEditSharedHistory && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block"><span className="font-medium text-slate-700">Chronic Conditions Summary</span><input value={pForm.conditions} onChange={(e) => setPForm({ ...pForm, conditions: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
              <label className="block"><span className="font-medium text-slate-700">Previous Medical Conditions</span><input value={pForm.previousConditions} onChange={(e) => setPForm({ ...pForm, previousConditions: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
              <label className="block"><span className="font-medium text-slate-700">Past Surgeries</span><input value={pForm.pastSurgeries} onChange={(e) => setPForm({ ...pForm, pastSurgeries: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
              <label className="block"><span className="font-medium text-slate-700">Family Medical History</span><input value={pForm.familyHistory} onChange={(e) => setPForm({ ...pForm, familyHistory: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
              <label className="block"><span className="font-medium text-slate-700">Current Medical Status</span><input value={pForm.currentMedicalStatus} onChange={(e) => setPForm({ ...pForm, currentMedicalStatus: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5" /></label>
            </div>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="rounded-lg bg-[#1D63B8] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60">
              {saving ? 'Saving...' : 'Save Shared Profile'}
            </button>
          </div>
        </form>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-0">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[#1D63B8] text-[#0F1E36]'
                  : 'border-transparent text-slate-500 hover:text-[#0F1E36]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            {[
              { icon: Activity, label: 'BMI Index', value: p.bmi.toFixed(1), unit: 'kg/m²', sub: p.bmiVerdict, color: 'text-[#0D9488]' },
              { icon: Heart, label: 'Blood Pressure', value: latestVital?.systolicBp ? `${latestVital.systolicBp}/${latestVital.diastolicBp}` : '—', unit: 'mmHg', sub: latestVital ? 'Latest recorded' : 'No vitals yet', color: 'text-[#1D63B8]' },
              { icon: HeartPulse, label: 'Heart Rate', value: latestVital?.heartRate ?? '—', unit: 'bpm', sub: latestVital?.heartRate ? 'Resting pulse' : 'Not recorded', color: 'text-rose-600' },
              { icon: Wind, label: 'SpO2 Level', value: latestVital?.spo2 ?? '—', unit: '%', sub: latestVital?.spo2 ? 'Blood oxygen' : 'Not recorded', color: 'text-emerald-600' },
              { icon: Thermometer, label: 'Temperature', value: latestVital?.temperatureC ?? '—', unit: '°C', sub: latestVital?.temperatureC ? 'Body temp' : 'Not recorded', color: 'text-amber-600' },
              { icon: Pill, label: 'Active Medications', value: activeMeds.length, unit: 'meds', sub: 'Shared list', color: 'text-[#1D63B8]' },
              { icon: ClipboardList, label: 'Tracked Conditions', value: ehr.conditions.length, unit: 'total', sub: `${ehr.conditions.filter((c) => c.status !== 'resolved').length} ongoing`, color: 'text-slate-700' },
              { icon: FileText, label: 'Medical Reports', value: ehr.reports.length, unit: 'files', sub: `${ehr.reports.filter((r) => r.status === 'pending').length} pending`, color: 'text-[#0D9488]' },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{card.label}</span>
                    <Icon className={`h-4 w-4 ${card.color}`} />
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="font-mono text-2xl font-bold text-[#0F1E36] tabular-nums">{card.value}</span>
                    <span className="text-[11px] text-slate-400">{card.unit}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{card.sub}</div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5">
              <h3 className="text-sm font-bold text-[#0F1E36]">Shared Medical Background</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div><div className="text-slate-400">Chronic Conditions</div><div className="font-medium text-slate-800 mt-0.5">{p.conditions || 'None recorded'}</div></div>
                <div><div className="text-slate-400">Previous Conditions</div><div className="font-medium text-slate-800 mt-0.5">{p.previousConditions || 'None recorded'}</div></div>
                <div><div className="text-slate-400">Past Surgeries</div><div className="font-medium text-slate-800 mt-0.5">{p.pastSurgeries || 'None reported'}</div></div>
                <div><div className="text-slate-400">Family Medical History</div><div className="font-medium text-slate-800 mt-0.5">{p.familyHistory || 'None recorded'}</div></div>
                <div><div className="text-slate-400">Date of Birth</div><div className="font-medium text-slate-800 mt-0.5">{p.dateOfBirth || `${p.age} yrs`}</div></div>
                <div><div className="text-slate-400">Emergency Contact</div><div className="font-medium text-slate-800 mt-0.5">{p.emergencyContact || 'Not provided'}</div></div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0F1E36]">Active Care Team &amp; Shared Access</h3>
                <button type="button" onClick={() => setSubTab('consultations')} className="text-xs font-semibold text-[#1D63B8] hover:underline cursor-pointer">
                  All encounters
                </button>
              </div>
              {ehr.consultations.length === 0 ? (
                <p className="text-slate-500">All authorized doctors reference this single permanent health profile automatically during consultations.</p>
              ) : (
                <div className="space-y-2.5">
                  {ehr.consultations.slice(0, 3).map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-3 border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={c.doctorName} src={c.doctorPhotoUrl} size="sm" />
                        <div>
                          <div className="font-semibold text-[#0F1E36]">{c.doctorName}</div>
                          <div className="text-[11px] text-slate-500">{c.doctorSpecialty} · {c.consultationDate}</div>
                        </div>
                      </div>
                      <span className="text-[11px] font-medium text-[#0D9488]">{c.isOwnEncounter ? 'Your Encounter' : 'Shared View'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* HEALTH ANALYTICS & CHARTS */}
      {subTab === 'charts' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0F1E36]">Historical Health Analytics</h3>
              <p className="text-xs text-slate-500">
                Interactive trends plotted strictly from recorded vitals.
                {ehr.containsDemoData ? ' Showing clearly marked demonstration data.' : ''}
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
              {(['7d', '30d', '3m', '6m', '1y'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    range === r ? 'bg-[#0F1E36] text-white' : 'text-slate-600 hover:text-[#0F1E36]'
                  }`}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {chartSeries.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              No historical vital sign measurements recorded yet for this patient.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h4 className="text-xs font-bold text-[#0F1E36] mb-3">BMI History Over Time</h4>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="bmi" name="BMI (kg/m²)" stroke="#0D9488" strokeWidth={2.5} dot={{ r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h4 className="text-xs font-bold text-[#0F1E36] mb-3">Weight Trend (kg)</h4>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="weight" name="Weight (kg)" stroke="#1D63B8" strokeWidth={2.5} dot={{ r: 4 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h4 className="text-xs font-bold text-[#0F1E36] mb-3">Blood Pressure History (mmHg)</h4>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="systolic" name="Systolic" stroke="#DC2626" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                      <Line type="monotone" dataKey="diastolic" name="Diastolic" stroke="#1D63B8" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h4 className="text-xs font-bold text-[#0F1E36] mb-3">Heart Rate History (bpm)</h4>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="heartRate" name="Heart Rate (bpm)" stroke="#E11D48" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {hasGlucoseData && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h4 className="text-xs font-bold text-[#0F1E36] mb-3">Blood Glucose History (mg/dL)</h4>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip />
                        <Line type="monotone" dataKey="glucose" name="Glucose (mg/dL)" stroke="#D97706" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {comparisonData.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <h4 className="text-xs font-bold text-[#0F1E36] mb-3">Latest Metrics vs Clinical Reference</h4>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#64748B' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="value" name="Latest" fill="#1D63B8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="target" name="Reference" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* HISTORY & CONDITIONS */}
      {subTab === 'history' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0F1E36]">Diagnosed Diseases &amp; Conditions</h3>
              <p className="text-xs text-slate-500">Conditions remain active or monitored until formally resolved by an approved physician.</p>
            </div>
            {canPrescribeOrDiagnose && (
              <button
                type="button"
                onClick={() => setShowConditionForm((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Diagnosis
              </button>
            )}
          </div>

          {showConditionForm && (
            <form onSubmit={submitCondition} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <input required placeholder="Condition / Disease name" value={cForm.diseaseName} onChange={(e) => setCForm({ ...cForm, diseaseName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input type="date" required value={cForm.diagnosisDate} onChange={(e) => setCForm({ ...cForm, diagnosisDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <select value={cForm.status} onChange={(e) => setCForm({ ...cForm, status: e.target.value as 'active' | 'managed' | 'monitoring' })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
                <option value="active">Active</option>
                <option value="managed">Managed</option>
                <option value="monitoring">Monitoring</option>
              </select>
              <input placeholder="Follow-up recommendation" value={cForm.followUpNote} onChange={(e) => setCForm({ ...cForm, followUpNote: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input placeholder="Treatment plan summary" value={cForm.treatmentInfo} onChange={(e) => setCForm({ ...cForm, treatmentInfo: e.target.value })} className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2" />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button type="submit" disabled={saving} className="rounded-lg bg-[#1D63B8] px-4 py-2 font-semibold text-white cursor-pointer">Save Diagnosis</button>
              </div>
            </form>
          )}

          {ehr.conditions.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No diagnosed conditions recorded yet.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {ehr.conditions.map((c) => (
                <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#0F1E36]">{c.diseaseName}</h4>
                      <div className="text-slate-500 mt-0.5">Diagnosed by {c.diagnosedByName} · {c.diagnosisDate}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold capitalize ${COND_STATUS_STYLE[c.status] ?? 'bg-slate-50 text-slate-700'}`}>
                      {c.status}
                    </span>
                  </div>
                  {c.treatmentInfo && <p className="text-slate-700 leading-relaxed">{c.treatmentInfo}</p>}
                  {c.followUpNote && <p className="text-[#1D63B8] font-medium">Follow-up: {c.followUpNote}</p>}
                  {c.status !== 'resolved' && isDoctor && (
                    <div className="pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => void markConditionResolved(c)}
                        className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Resolved (Doctor Verified)
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MEDICATIONS */}
      {subTab === 'medications' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-[#0F1E36]">Current &amp; Historical Medications</h3>
              <p className="text-xs text-slate-500">Shared active medication list visible to every authorized doctor treating this patient.</p>
            </div>
            {canPrescribeOrDiagnose && (
              <button type="button" onClick={() => setShowMedForm((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1E36] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Prescribe Medication
              </button>
            )}
          </div>

          {showMedForm && (
            <form onSubmit={submitMedication} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <input required placeholder="Medicine name" value={mForm.medicineName} onChange={(e) => setMForm({ ...mForm, medicineName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input required placeholder="Dosage (e.g. 500 mg)" value={mForm.dosage} onChange={(e) => setMForm({ ...mForm, dosage: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input required placeholder="Frequency" value={mForm.frequency} onChange={(e) => setMForm({ ...mForm, frequency: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input type="date" required value={mForm.startDate} onChange={(e) => setMForm({ ...mForm, startDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input placeholder="Next dose (e.g. 08:00 AM)" value={mForm.nextDoseSchedule} onChange={(e) => setMForm({ ...mForm, nextDoseSchedule: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input placeholder="Instructions" value={mForm.instructions} onChange={(e) => setMForm({ ...mForm, instructions: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <div className="sm:col-span-3 flex justify-end"><button type="submit" disabled={saving} className="rounded-lg bg-[#0D9488] px-4 py-2 font-semibold text-white cursor-pointer">Save Medication</button></div>
            </form>
          )}

          {ehr.medications.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No medications recorded yet.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {ehr.medications.map((m) => (
                <div key={m.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-xs">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-[#0D9488]">
                      <Pill className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#0F1E36] truncate">{m.medicineName}</div>
                      <div className="font-mono text-slate-600">{m.dosage} · {m.frequency}</div>
                    </div>
                  </div>
                  <div className="space-y-1 text-slate-500 border-t border-slate-100 pt-2">
                    <div>Prescribed by: <span className="text-slate-800 font-medium">{m.prescribedByName}</span></div>
                    {m.nextDoseSchedule && <div>Next dose: <span className="text-[#1D63B8] font-medium">{m.nextDoseSchedule}</span></div>}
                    <div>Status: <span className="capitalize font-semibold text-emerald-700">{m.status}</span></div>
                  </div>
                  {canRecordVitals && m.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => void logDoseGiven(m.id, m.medicineName, m.dosage)}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 font-semibold text-[#0F1E36] hover:bg-teal-50 hover:border-[#0D9488] cursor-pointer"
                    >
                      Log Dose Administered
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {ehr.administrations.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="border-b border-slate-100 px-5 py-3 text-xs font-bold text-[#0F1E36]">Recent Medication Administration Log</div>
              <div className="divide-y divide-slate-100 text-xs">
                {ehr.administrations.slice(0, 6).map((a) => (
                  <div key={a.id} className="flex items-center justify-between px-5 py-2.5">
                    <span><strong>{a.doseGiven}</strong> administered by {a.administeredByName}</span>
                    <span className="font-mono text-slate-400">{new Date(a.administeredAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MEDICAL REPORTS */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'blood_test', 'xray', 'mri', 'ct_scan', 'ecg', 'other'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setReportFilter(cat)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    reportFilter === cat ? 'bg-[#0F1E36] text-white' : 'bg-white border border-slate-200 text-slate-600'
                  }`}
                >
                  {cat === 'all' ? 'All Reports' : REPORT_CATEGORY_LABEL[cat]}
                </button>
              ))}
            </div>
            {canRecordVitals && (
              <button type="button" onClick={() => setShowReportForm((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D63B8] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer">
                <Plus className="h-3.5 w-3.5" /> Add Report
              </button>
            )}
          </div>

          {showReportForm && (
            <form onSubmit={submitReport} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select value={rForm.category} onChange={(e) => setRForm({ ...rForm, category: e.target.value as MedicalReportRecord['category'] })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
                {Object.entries(REPORT_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input required placeholder="Report title" value={rForm.title} onChange={(e) => setRForm({ ...rForm, title: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <input type="date" required value={rForm.reportDate} onChange={(e) => setRForm({ ...rForm, reportDate: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
              <select value={rForm.status} onChange={(e) => setRForm({ ...rForm, status: e.target.value as MedicalReportRecord['status'] })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
                <option value="pending">Pending</option>
                <option value="available">Available</option>
                <option value="reviewed">Reviewed</option>
              </select>
              <input placeholder="Summary results" value={rForm.summary} onChange={(e) => setRForm({ ...rForm, summary: e.target.value })} className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2" />
              <textarea rows={2} placeholder="Findings / Interpretation" value={rForm.findings} onChange={(e) => setRForm({ ...rForm, findings: e.target.value })} className="sm:col-span-3 rounded-lg border border-slate-300 px-3 py-2" />
              <div className="sm:col-span-3 flex justify-end"><button type="submit" disabled={saving} className="rounded-lg bg-[#0F1E36] px-4 py-2 font-semibold text-white cursor-pointer">Save Report</button></div>
            </form>
          )}

          {filteredReports.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No diagnostic reports in this category.</div>
          ) : (
            <div className="space-y-3">
              {filteredReports.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-5 text-xs space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1D63B8]">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div>
                        <div className="font-bold text-sm text-[#0F1E36]">{r.title}</div>
                        <div className="text-slate-500">
                          {REPORT_CATEGORY_LABEL[r.category]} · {r.orderedByDoctorName}
                          {r.departmentName ? ` (${r.departmentName})` : ''} · {r.reportDate}
                        </div>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold capitalize ${
                      r.status === 'reviewed'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : r.status === 'pending'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-blue-50 text-blue-700 border-blue-200'
                    }`}>
                      {r.status}
                    </span>
                  </div>
                  {r.summary && <p className="text-slate-800 font-medium">{r.summary}</p>}
                  {r.findings && <p className="text-slate-600">{r.findings}</p>}
                  <div className="text-[11px] font-mono text-slate-400">Ref: {r.referenceCode}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SEPARATE DOCTOR CONSULTATION RECORDS */}
      {subTab === 'consultations' && (
        <div className="space-y-3">
          {ehr.consultations.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No consultation encounters recorded yet. Each doctor maintains their own separate encounter history while sharing the same patient profile.
            </div>
          ) : (
            ehr.consultations.map((c) => (
              <div key={c.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={c.doctorName} src={c.doctorPhotoUrl} size="sm" />
                    <div>
                      <div className="font-bold text-sm text-[#0F1E36]">{c.doctorName}</div>
                      <div className="text-slate-500">{c.doctorSpecialty} · {c.departmentName}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 text-slate-500"><Calendar className="h-3 w-3" /> {c.consultationDate}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">{c.isOwnEncounter ? 'Your Encounter' : 'Shared Record'}</span>
                  </div>
                </div>
                {c.diagnosis && <div><span className="font-semibold text-slate-600">Diagnosis:</span> {c.diagnosis}</div>}
                {c.treatmentPlan && <div><span className="font-semibold text-slate-600">Plan:</span> {c.treatmentPlan}</div>}
                {c.clinicalNotes && <p className="text-slate-600 leading-relaxed">{c.clinicalNotes}</p>}
              </div>
            ))
          )}
        </div>
      )}

      {/* IMMUTABLE MEDICAL RECORD AUDIT TRAIL */}
      {subTab === 'audit' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3 text-xs font-bold text-[#0F1E36]">
            Immutable Medical Record Change History
          </div>
          {ehr.auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No medical record edits logged yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {ehr.auditLogs.map((entry) => (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <div>
                    <span className="font-mono font-semibold text-[#0F1E36]">{entry.action}</span>
                    <span className="text-slate-600"> · {entry.summary}</span>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      By {entry.actorName} ({formatLabel(entry.actorRole)}) · Section: {formatLabel(entry.section)}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">
                    {new Date(entry.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
