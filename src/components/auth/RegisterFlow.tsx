import React, { useState } from 'react';
import {
  User,
  Stethoscope,
  HeartPulse,
  ArrowLeft,
  ArrowRight,
  Lock,
  Eye,
  EyeOff,
} from 'lucide-react';
import { AuthShell } from './AuthShell';
import type { AuthUserContext, Department } from '../../types/hospital';

export type RegisterMode = 'select' | 'patient' | 'doctor' | 'staff';

interface RegisterFlowProps {
  hospitalName: string;
  departments: Department[];
  initialMode?: RegisterMode;
  onModeChange: (mode: RegisterMode) => void;
  onBackHome: () => void;
  onGoLogin: () => void;
  onAuthSuccess: (token: string, user: AuthUserContext) => void;
}

export const RegisterFlow: React.FC<RegisterFlowProps> = ({
  hospitalName,
  departments,
  initialMode = 'select',
  onModeChange,
  onBackHome,
  onGoLogin,
  onAuthSuccess,
}) => {
  const mode = initialMode;
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPw, setShowPw] = useState(false);

  // Patient fields
  const [pForm, setPForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    dateOfBirth: '',
    gender: 'male' as 'male' | 'female' | 'others',
    address: '',
    heightM: '1.70',
    weightKg: '65',
    password: '',
    confirmPassword: '',
  });

  // Doctor fields
  const [dForm, setDForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    departmentId: String(departments[0]?.id ?? ''),
    specialty: '',
    registrationNumber: '',
    registrationCouncil: 'State Medical Council',
    experienceYears: '0',
    qualifications: '',
    password: '',
    confirmPassword: '',
  });

  // Nurse / Staff fields
  const [sForm, setSForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    employeeCode: '',
    departmentId: String(departments[0]?.id ?? ''),
    designation: 'Staff Nurse',
    password: '',
    confirmPassword: '',
  });

  const inputCls =
    'mt-1 w-full rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] px-3.5 py-2 text-sm text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none transition-colors';

  const submitPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (pForm.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (pForm.password !== pForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/patient', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: pForm.fullName.trim(),
          email: pForm.email.trim(),
          phone: pForm.phone.trim(),
          dateOfBirth: pForm.dateOfBirth,
          gender: pForm.gender,
          address: pForm.address.trim(),
          heightM: Number(pForm.heightM) || 1.7,
          weightKg: Number(pForm.weightKg) || 65,
          password: pForm.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Patient registration failed.');
        return;
      }
      onAuthSuccess(data.token, data.user as AuthUserContext);
    } catch {
      setError('Network error while creating your account.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitDoctor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (dForm.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (dForm.password !== dForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    const deptId = Number(dForm.departmentId) || departments[0]?.id;
    if (!deptId) {
      setError('Please select a department.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/doctor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: dForm.fullName.trim(),
          email: dForm.email.trim(),
          phone: dForm.phone.trim(),
          departmentId: deptId,
          specialty: dForm.specialty.trim(),
          registrationNumber: dForm.registrationNumber.trim(),
          registrationCouncil: dForm.registrationCouncil.trim() || 'State Medical Council',
          experienceYears: Number(dForm.experienceYears) || 0,
          qualifications: dForm.qualifications.trim(),
          password: dForm.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Doctor registration failed.');
        return;
      }
      onAuthSuccess(data.token, data.user as AuthUserContext);
    } catch {
      setError('Network error while submitting your application.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (sForm.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (sForm.password !== sForm.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    const deptId = Number(sForm.departmentId) || departments[0]?.id;
    if (!deptId) {
      setError('Please select a department.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/register/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: sForm.fullName.trim(),
          email: sForm.email.trim(),
          phone: sForm.phone.trim(),
          employeeCode: sForm.employeeCode.trim(),
          departmentId: deptId,
          designation: sForm.designation.trim(),
          password: sForm.password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Nurse/staff registration failed.');
        return;
      }
      onAuthSuccess(data.token, data.user as AuthUserContext);
    } catch {
      setError('Network error while submitting your registration.');
    } finally {
      setSubmitting(false);
    }
  };

  if (mode === 'select') {
    const roleOptions = [
      {
        id: 'patient' as const,
        icon: User,
        title: 'Patient Registration',
        desc: 'Book doctor slots, view BMI health records, and print prescriptions, invoices, and medical summaries immediately.',
        note: 'Instant dashboard access',
      },
      {
        id: 'doctor' as const,
        icon: Stethoscope,
        title: 'Doctor Onboarding',
        desc: 'Submit your medical license, specialization, and experience for clinical scheduling and consultation access.',
        note: 'Requires administrator verification',
      },
      {
        id: 'staff' as const,
        icon: HeartPulse,
        title: 'Nurse / Hospital Staff',
        desc: 'Register your employee ID and department to manage patient check-ins, vitals, appointments, and billing desk.',
        note: 'Requires administrator approval',
      },
    ];

    return (
      <AuthShell
        hospitalName={hospitalName}
        eyebrow="Create Account"
        heading="Choose your hospital workspace."
        description="Select the registration track matching your role. Every role receives tailored tools and verified backend permissions."
        onBackHome={onBackHome}
      >
        <div>
          <h2 className="font-display text-3xl font-semibold text-[#0D2422]">Register Account</h2>
          <p className="mt-1.5 text-sm text-[#4F6663]">
            Choose how you will use {hospitalName}:
          </p>

          <div className="mt-6 space-y-3.5">
            {roleOptions.map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setError(null);
                    onModeChange(opt.id);
                  }}
                  className="group flex w-full items-start gap-4 rounded-2xl border border-[#DCE6E3] bg-white p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0B6B61] hover:shadow-[0_14px_30px_-20px_rgba(11,107,97,0.35)] cursor-pointer"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0D2422] text-white group-hover:bg-[#0B6B61] transition-colors">
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-lg font-semibold text-[#0D2422]">
                        {opt.title}
                      </span>
                      <ArrowRight className="h-4 w-4 text-[#0B6B61] transition-transform group-hover:translate-x-1" />
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#4F6663]">{opt.desc}</p>
                    <p className="mt-2 text-[11px] font-semibold text-[#A66A2C]">{opt.note}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#E1EAE7] bg-[#F6FAF9] px-4 py-3 text-xs text-[#4F6663]">
            <Lock className="h-4 w-4 shrink-0 text-[#0D2422] mt-0.5" />
            <span>
              Administrator accounts are not available through public registration and are provisioned privately by an authorized hospital administrator.
            </span>
          </div>

          <p className="mt-6 text-center text-sm text-[#4F6663]">
            Already have an account?{' '}
            <button
              type="button"
              onClick={onGoLogin}
              className="font-semibold text-[#0B6B61] hover:underline cursor-pointer"
            >
              Sign In
            </button>
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      hospitalName={hospitalName}
      eyebrow={
        mode === 'patient'
          ? 'Patient Registration'
          : mode === 'doctor'
            ? 'Doctor Credential Onboarding'
            : 'Nurse / Staff Registration'
      }
      heading={
        mode === 'patient'
          ? 'Your health records, always within reach.'
          : mode === 'doctor'
            ? 'Join our verified medical faculty.'
            : 'Support calm, coordinated patient care.'
      }
      description={
        mode === 'patient'
          ? 'Register once to reserve verified appointments, track vitals, and download prescriptions and receipts.'
          : mode === 'doctor'
            ? 'Clinical functions and public directory listing unlock once an administrator approves your medical license.'
            : 'Operations tools unlock immediately after an administrator approves your employee ID.'
      }
      onBackHome={onBackHome}
    >
      <div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            onModeChange('select');
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F6663] hover:text-[#0D2422] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Choose a different role
        </button>

        <h2 className="mt-3 font-display text-3xl font-semibold text-[#0D2422]">
          {mode === 'patient'
            ? 'Patient Sign Up'
            : mode === 'doctor'
              ? 'Doctor Sign Up'
              : 'Nurse / Staff Sign Up'}
        </h2>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {mode === 'patient' && (
          <form onSubmit={submitPatient} className="mt-5 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Full name</span>
                <input required value={pForm.fullName} onChange={(e) => setPForm({ ...pForm, fullName: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Phone number</span>
                <input required value={pForm.phone} onChange={(e) => setPForm({ ...pForm, phone: e.target.value })} className={inputCls} />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Email address</span>
              <input type="email" required value={pForm.email} onChange={(e) => setPForm({ ...pForm, email: e.target.value })} className={inputCls} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Date of birth</span>
                <input type="date" required value={pForm.dateOfBirth} onChange={(e) => setPForm({ ...pForm, dateOfBirth: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Gender</span>
                <select value={pForm.gender} onChange={(e) => setPForm({ ...pForm, gender: e.target.value as 'male' | 'female' | 'others' })} className={inputCls}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="others">Others</option>
                </select>
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Address</span>
              <input required placeholder="Street, City" value={pForm.address} onChange={(e) => setPForm({ ...pForm, address: e.target.value })} className={inputCls} />
            </label>
            <div className="grid grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Height (m)</span>
                <input type="number" step="0.01" min="0.5" max="2.5" value={pForm.heightM} onChange={(e) => setPForm({ ...pForm, heightM: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Weight (kg)</span>
                <input type="number" step="0.1" min="2" max="350" value={pForm.weightKg} onChange={(e) => setPForm({ ...pForm, weightKg: e.target.value })} className={inputCls} />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Password</span>
                <div className="relative">
                  <input type={showPw ? 'text' : 'password'} required minLength={8} value={pForm.password} onChange={(e) => setPForm({ ...pForm, password: e.target.value })} className={inputCls} placeholder="Min 8 chars" />
                  <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 mt-0.5 text-[#6B827E] cursor-pointer">
                    {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Confirm password</span>
                <input type={showPw ? 'text' : 'password'} required minLength={8} value={pForm.confirmPassword} onChange={(e) => setPForm({ ...pForm, confirmPassword: e.target.value })} className={inputCls} />
              </label>
            </div>
            <button type="submit" disabled={submitting} className="mt-2 w-full rounded-lg bg-[#0B6B61] px-4 py-3 text-sm font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 cursor-pointer">
              {submitting ? 'Creating patient account...' : 'Create Patient Account'}
            </button>
          </form>
        )}

        {mode === 'doctor' && (
          <form onSubmit={submitDoctor} className="mt-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Full name</span>
                <input required placeholder="Dr. Full Name" value={dForm.fullName} onChange={(e) => setDForm({ ...dForm, fullName: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Phone number</span>
                <input required value={dForm.phone} onChange={(e) => setDForm({ ...dForm, phone: e.target.value })} className={inputCls} />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Email address</span>
              <input type="email" required value={dForm.email} onChange={(e) => setDForm({ ...dForm, email: e.target.value })} className={inputCls} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Department</span>
                <select value={dForm.departmentId} onChange={(e) => setDForm({ ...dForm, departmentId: e.target.value })} className={inputCls}>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Medical specialization</span>
                <input required placeholder="e.g. Cardiology" value={dForm.specialty} onChange={(e) => setDForm({ ...dForm, specialty: e.target.value })} className={inputCls} />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">License / Registration no.</span>
                <input required placeholder="e.g. MMC-2026-1234" value={dForm.registrationNumber} onChange={(e) => setDForm({ ...dForm, registrationNumber: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Years of experience</span>
                <input type="number" min="0" max="70" required value={dForm.experienceYears} onChange={(e) => setDForm({ ...dForm, experienceYears: e.target.value })} className={inputCls} />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Qualifications</span>
              <input required placeholder="e.g. MBBS, MD (Internal Medicine)" value={dForm.qualifications} onChange={(e) => setDForm({ ...dForm, qualifications: e.target.value })} className={inputCls} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Password</span>
                <input type={showPw ? 'text' : 'password'} required minLength={8} value={dForm.password} onChange={(e) => setDForm({ ...dForm, password: e.target.value })} className={inputCls} placeholder="Min 8 chars" />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Confirm password</span>
                <input type={showPw ? 'text' : 'password'} required minLength={8} value={dForm.confirmPassword} onChange={(e) => setDForm({ ...dForm, confirmPassword: e.target.value })} className={inputCls} />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#59716E] cursor-pointer">
              <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
              Show passwords
            </label>
            <p className="text-[11px] text-[#A66A2C]">
              Your account will be held in pending status until an administrator verifies your license number.
            </p>
            <button type="submit" disabled={submitting} className="w-full rounded-lg bg-[#0B6B61] px-4 py-3 text-sm font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 cursor-pointer">
              {submitting ? 'Submitting application...' : 'Submit Doctor Application'}
            </button>
          </form>
        )}

        {mode === 'staff' && (
          <form onSubmit={submitStaff} className="mt-5 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Full name</span>
                <input required value={sForm.fullName} onChange={(e) => setSForm({ ...sForm, fullName: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Phone number</span>
                <input required value={sForm.phone} onChange={(e) => setSForm({ ...sForm, phone: e.target.value })} className={inputCls} />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Email address</span>
              <input type="email" required value={sForm.email} onChange={(e) => setSForm({ ...sForm, email: e.target.value })} className={inputCls} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Employee ID</span>
                <input required placeholder="e.g. NUR-204" value={sForm.employeeCode} onChange={(e) => setSForm({ ...sForm, employeeCode: e.target.value })} className={inputCls} />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Department</span>
                <select value={sForm.departmentId} onChange={(e) => setSForm({ ...sForm, departmentId: e.target.value })} className={inputCls}>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Designation</span>
              <input required placeholder="e.g. Senior Staff Nurse" value={sForm.designation} onChange={(e) => setSForm({ ...sForm, designation: e.target.value })} className={inputCls} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Password</span>
                <input type={showPw ? 'text' : 'password'} required minLength={8} value={sForm.password} onChange={(e) => setSForm({ ...sForm, password: e.target.value })} className={inputCls} placeholder="Min 8 chars" />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[#1E3633]">Confirm password</span>
                <input type={showPw ? 'text' : 'password'} required minLength={8} value={sForm.confirmPassword} onChange={(e) => setSForm({ ...sForm, confirmPassword: e.target.value })} className={inputCls} />
              </label>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#59716E] cursor-pointer">
              <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
              Show passwords
            </label>
            <p className="text-[11px] text-[#A66A2C]">
              Hospital operations access requires administrator approval after registration.
            </p>
            <button type="submit" disabled={submitting} className="w-full rounded-lg bg-[#0B6B61] px-4 py-3 text-sm font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 cursor-pointer">
              {submitting ? 'Submitting registration...' : 'Submit Staff Registration'}
            </button>
          </form>
        )}

        <p className="mt-5 text-center text-xs text-[#4F6663]">
          Already registered?{' '}
          <button type="button" onClick={onGoLogin} className="font-semibold text-[#0B6B61] hover:underline cursor-pointer">
            Sign In
          </button>
        </p>
      </div>
    </AuthShell>
  );
};
