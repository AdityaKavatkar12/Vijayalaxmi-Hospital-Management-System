import React, { useEffect, useState } from 'react';
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Shield,
  Stethoscope,
  HeartPulse,
  User,
} from 'lucide-react';
import { AuthShell } from './AuthShell';
import type { AuthUserContext } from '../../types/hospital';

interface DemoAccount {
  role: 'admin' | 'doctor' | 'staff' | 'patient';
  label: string;
  subtitle: string;
  email: string;
  password: string;
}

interface LoginPageProps {
  hospitalName: string;
  notice?: string | null;
  onBackHome: () => void;
  onGoRegister: () => void;
  onGoForgotPassword: () => void;
  onGoogleSignIn: () => Promise<void>;
  onAuthSuccess: (token: string, user: AuthUserContext) => void;
}

const ROLE_ICON_MAP = {
  admin: Shield,
  doctor: Stethoscope,
  staff: HeartPulse,
  patient: User,
};

export const LoginPage: React.FC<LoginPageProps> = ({
  hospitalName,
  notice,
  onBackHome,
  onGoRegister,
  onGoForgotPassword,
  onGoogleSignIn,
  onAuthSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [selectedDemoRole, setSelectedDemoRole] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/demo-accounts')
      .then((r) => (r.ok ? r.json() : { enabled: false, accounts: [] }))
      .then((data) => {
        if (!active) return;
        if (data?.enabled && Array.isArray(data.accounts)) {
          setDemoEnabled(true);
          setDemoAccounts(data.accounts);
        }
      })
      .catch(() => {
        // Silently hide demo cards if unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to sign in. Please check your credentials.');
        return;
      }
      onAuthSuccess(data.token, data.user as AuthUserContext);
    } catch {
      setError('Network error while signing in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectDemo = (acct: DemoAccount) => {
    setEmail(acct.email);
    setPassword(acct.password);
    setSelectedDemoRole(acct.role);
    setError(null);
  };

  const handleGoogle = async () => {
    if (googleLoading) return;
    setError(null);
    setGoogleLoading(true);
    try {
      await onGoogleSignIn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In was cancelled.');
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <AuthShell
      hospitalName={hospitalName}
      eyebrow="Secure Portal Sign In"
      heading="Welcome back to your care workspace."
      description="Sign in with your hospital account to be routed automatically to your Admin, Doctor, Nurse / Staff, or Patient dashboard."
      onBackHome={onBackHome}
    >
      <div>
        <h2 className="font-display text-3xl font-semibold text-[#0D2422]">Sign In</h2>
        <p className="mt-1.5 text-sm text-[#4F6663]">
          Enter your credentials below to access your role-specific workspace.
        </p>

        {notice && (
          <div className="mt-5 rounded-xl border border-[#B8D9D4] bg-[#F2F9F7] px-4 py-3 text-xs font-medium text-[#0B5A52]">
            {notice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-[#1E3633]">
              Email address
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B827E]" />
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setSelectedDemoRole(null);
                }}
                placeholder="you@hospital.example"
                className="w-full rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] py-2.5 pl-10 pr-3.5 text-sm text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="text-xs font-semibold text-[#1E3633]">
                Password
              </label>
              <button
                type="button"
                onClick={onGoForgotPassword}
                className="text-xs font-medium text-[#0B6B61] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B827E]" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setSelectedDemoRole(null);
                }}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] py-2.5 pl-10 pr-10 text-sm text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none transition-colors"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B827E] hover:text-[#0D2422] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0B6B61] px-4 py-3 text-sm font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
            {!submitting && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-[#738A86]">
          <div className="h-px flex-1 bg-[#E1EAE7]" />
          <span>or</span>
          <div className="h-px flex-1 bg-[#E1EAE7]" />
        </div>

        <button
          type="button"
          onClick={() => void handleGoogle()}
          disabled={googleLoading}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#CEDBD7] bg-white px-4 py-2.5 text-sm font-semibold text-[#0D2422] hover:bg-[#F5F9F8] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {googleLoading ? 'Connecting Google...' : 'Continue with Google'}
        </button>

        <p className="mt-6 text-center text-sm text-[#4F6663]">
          New to {hospitalName}?{' '}
          <button
            type="button"
            onClick={onGoRegister}
            className="font-semibold text-[#0B6B61] hover:underline cursor-pointer"
          >
            Create an account
          </button>
        </p>

        {/* Dev/Testing Demo Accounts — strictly hidden in production */}
        {demoEnabled && demoAccounts.length > 0 && (
          <div className="mt-8 border-t border-[#E0EAE7] pt-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#0D2422]">Demo Accounts</h3>
              <span className="text-[11px] text-[#738A86]">Development &amp; testing only</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {demoAccounts.map((acct) => {
                const Icon = ROLE_ICON_MAP[acct.role];
                const selected = selectedDemoRole === acct.role;
                return (
                  <button
                    key={acct.role}
                    type="button"
                    onClick={() => handleSelectDemo(acct)}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#0B6B61] bg-[#F1F8F6]'
                        : 'border-[#DCE6E3] bg-[#FAFDFC] hover:border-[#0B6B61]/60 hover:bg-white'
                    }`}
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D2422] text-white">
                      <Icon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#0D2422]">{acct.label}</div>
                      <div className="mt-0.5 text-[11px] leading-snug text-[#5B726F]">
                        {acct.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-[11px] text-[#6B827E]">
              Clicking any card fills its test email and password above. Demo login is automatically disabled in production.
            </p>
          </div>
        )}
      </div>
    </AuthShell>
  );
};
