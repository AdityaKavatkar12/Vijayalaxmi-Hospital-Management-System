import React, { useState } from 'react';
import { Mail, Lock, KeyRound, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { AuthShell } from './AuthShell';

interface ForgotPasswordPageProps {
  hospitalName: string;
  onBackHome: () => void;
  onBackLogin: (notice?: string) => void;
}

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({
  hospitalName,
  onBackHome,
  onBackLogin,
}) => {
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to send reset request.');
        return;
      }
      setMessage(data.message);
      if (data.devResetToken) {
        setDevToken(data.devResetToken);
        setToken(data.devResetToken);
      }
      setStep('reset');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim(), newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to reset password.');
        return;
      }
      onBackLogin(data.message || 'Password updated. Please sign in.');
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      hospitalName={hospitalName}
      eyebrow="Account Recovery"
      heading="Reset your password safely."
      description="Reset links expire automatically after 30 minutes and sign out all older sessions for your protection."
      onBackHome={onBackHome}
    >
      <div>
        <button
          type="button"
          onClick={() => onBackLogin()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F6663] hover:text-[#0D2422] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Sign In
        </button>

        <h2 className="mt-4 font-display text-3xl font-semibold text-[#0D2422]">
          {step === 'request' ? 'Forgot Password' : 'Set a New Password'}
        </h2>
        <p className="mt-1.5 text-sm text-[#4F6663]">
          {step === 'request'
            ? 'Enter the email address linked to your account.'
            : 'Paste your reset token and choose a strong new password.'}
        </p>

        {message && (
          <div className="mt-5 rounded-xl border border-[#B8D9D4] bg-[#F2F9F7] px-4 py-3 text-xs text-[#0B5A52]">
            {message}
            {devToken && (
              <div className="mt-2 font-mono text-[11px] break-all text-[#0D2422]">
                Development reset token pre-filled: {devToken}
              </div>
            )}
          </div>
        )}

        {error && (
          <div role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {step === 'request' ? (
          <form onSubmit={handleRequest} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Email address</span>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B827E]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@hospital.example"
                  className="w-full rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] py-2.5 pl-10 pr-3.5 text-sm text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none"
                />
              </div>
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#0B6B61] px-4 py-3 text-sm font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Sending reset link...' : 'Send Reset Token'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleReset} className="mt-6 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Reset token</span>
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B827E]" />
                <input
                  type="text"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste token"
                  className="w-full rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] py-2.5 pl-10 pr-3.5 font-mono text-xs text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none"
                />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">New password</span>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B827E]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] py-2.5 pl-10 pr-10 text-sm text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B827E] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[#1E3633]">Confirm new password</span>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="mt-1.5 w-full rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] px-3.5 py-2.5 text-sm text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#0B6B61] px-4 py-3 text-sm font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Updating password...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
};
