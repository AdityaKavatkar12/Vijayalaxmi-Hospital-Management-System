import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  auth,
  authFetch,
  getSessionToken,
  logOut,
  setSessionToken,
  signInWithGoogle,
} from './lib/firebase';
import { PublicHeader } from './components/PublicHeader';
import { PublicHome } from './components/PublicHome';
import { PortalWorkspace } from './components/PortalWorkspace';
import { LoginPage } from './components/auth/LoginPage';
import { RegisterFlow, type RegisterMode } from './components/auth/RegisterFlow';
import { ForgotPasswordPage } from './components/auth/ForgotPasswordPage';
import type {
  AuthUserContext,
  Department,
  HospitalService,
  HospitalSettings,
  PublicDoctor,
} from './types/hospital';

type ViewMode =
  | 'public'
  | 'login'
  | 'register'
  | 'forgot-password'
  | 'portal';

export default function App() {
  const [settings, setSettings] = useState<HospitalSettings | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [services, setServices] = useState<HospitalService[]>([]);
  const [doctors, setDoctors] = useState<PublicDoctor[]>([]);
  const [publicLoading, setPublicLoading] = useState(true);
  const [publicError, setPublicError] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<AuthUserContext | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('public');
  const [registerMode, setRegisterMode] = useState<RegisterMode>('select');
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [initialPortalTab, setInitialPortalTab] = useState<string | undefined>(undefined);
  const [presetBooking, setPresetBooking] = useState<{
    doctorId: number;
    date: string;
    startTime: string;
  } | null>(null);

  const loadPublic = useCallback(async () => {
    setPublicLoading(true);
    setPublicError(null);
    try {
      const [sRes, dRes, svRes, drRes] = await Promise.all([
        fetch('/api/settings/hospital'),
        fetch('/api/settings/departments'),
        fetch('/api/settings/services'),
        fetch('/api/doctors'),
      ]);
      if (!sRes.ok || !dRes.ok || !svRes.ok || !drRes.ok) {
        throw new Error('Unable to reach the hospital backend.');
      }
      const [sJson, dJson, svJson, drJson] = await Promise.all([
        sRes.json(),
        dRes.json(),
        svRes.json(),
        drRes.json(),
      ]);
      setSettings(sJson.settings ?? null);
      setDepartments(dJson.departments ?? []);
      setServices(svJson.services ?? []);
      setDoctors(drJson.doctors ?? []);
    } catch (err) {
      setPublicError(err instanceof Error ? err.message : 'Unable to load hospital data.');
    } finally {
      setPublicLoading(false);
    }
  }, []);

  const syncAuthUser = useCallback(async () => {
    if (!getSessionToken() && !auth.currentUser) {
      setAuthUser(null);
      return null;
    }
    try {
      const res = await authFetch('/api/auth/me');
      if (!res.ok) {
        setSessionToken(null);
        setAuthUser(null);
        return null;
      }
      const data = await res.json();
      setAuthUser(data.user ?? null);
      return data.user as AuthUserContext;
    } catch {
      setAuthUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    void loadPublic();
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        void syncAuthUser();
      } else if (!getSessionToken()) {
        setAuthUser(null);
        setViewMode((prev) => (prev === 'portal' ? 'public' : prev));
      }
    });
    return () => unsub();
  }, [loadPublic, syncAuthUser]);

  const handleAuthSuccess = (token: string, user: AuthUserContext) => {
    setSessionToken(token);
    setAuthUser(user);
    setLoginNotice(null);
    if (presetBooking && user.role === 'patient') {
      setInitialPortalTab('appointments');
    } else {
      setInitialPortalTab('overview');
    }
    setViewMode('portal');
  };

  const handleGoogleSignIn = async () => {
    await signInWithGoogle();
    const synced = await syncAuthUser();
    if (synced) {
      setLoginNotice(null);
      if (presetBooking && synced.role === 'patient') {
        setInitialPortalTab('appointments');
      } else {
        setInitialPortalTab('overview');
      }
      setViewMode('portal');
    }
  };

  const handleStartBooking = (doctor: PublicDoctor, date: string, startTime: string) => {
    setPresetBooking({ doctorId: doctor.id, date, startTime });
    if (authUser) {
      setInitialPortalTab('appointments');
      setViewMode('portal');
      return;
    }
    setLoginNotice(
      `Sign in or register as a Patient to confirm your slot with ${doctor.fullName} on ${date} at ${startTime}.`,
    );
    setViewMode('login');
  };

  const handleOpenLogin = (notice?: string) => {
    setLoginNotice(notice ?? null);
    setViewMode('login');
  };

  const handleOpenRegister = (mode: RegisterMode = 'select') => {
    setRegisterMode(mode);
    setLoginNotice(null);
    setViewMode('register');
  };

  const handleSignOut = async () => {
    await logOut();
    setAuthUser(null);
    setPresetBooking(null);
    setInitialPortalTab(undefined);
    setViewMode('public');
  };

  const hospitalName = settings?.hospitalName ?? 'Vijayalaxmi Hospital';

  if (viewMode === 'portal' && authUser) {
    return (
      <PortalWorkspace
        authUser={authUser}
        settings={settings}
        departments={departments}
        doctors={doctors}
        initialTab={initialPortalTab}
        presetBooking={presetBooking}
        onClearPreset={() => setPresetBooking(null)}
        onBackToSite={() => setViewMode('public')}
        onSignOut={() => void handleSignOut()}
        onRefreshPublic={() => void loadPublic()}
        onRefreshAuth={() => void syncAuthUser()}
      />
    );
  }

  if (viewMode === 'login') {
    return (
      <LoginPage
        hospitalName={hospitalName}
        notice={loginNotice}
        onBackHome={() => setViewMode('public')}
        onGoRegister={() => handleOpenRegister('select')}
        onGoForgotPassword={() => setViewMode('forgot-password')}
        onGoogleSignIn={handleGoogleSignIn}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  if (viewMode === 'register') {
    return (
      <RegisterFlow
        hospitalName={hospitalName}
        departments={departments}
        initialMode={registerMode}
        onModeChange={setRegisterMode}
        onBackHome={() => setViewMode('public')}
        onGoLogin={() => handleOpenLogin()}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  if (viewMode === 'forgot-password') {
    return (
      <ForgotPasswordPage
        hospitalName={hospitalName}
        onBackHome={() => setViewMode('public')}
        onBackLogin={(notice) => handleOpenLogin(notice)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900">
      <PublicHeader
        hospitalName={hospitalName}
        authUser={authUser}
        signingIn={false}
        onSignIn={() => handleOpenLogin()}
        onOpenPortal={() => setViewMode('portal')}
      />
      <PublicHome
        settings={settings}
        departments={departments}
        services={services}
        doctors={doctors}
        loading={publicLoading}
        error={publicError}
        onStartBooking={handleStartBooking}
        onSignInForPortal={(intent) => {
          if (authUser) {
            setInitialPortalTab(intent === 'doctor' ? 'doctors' : 'overview');
            setViewMode('portal');
          } else if (intent === 'doctor') {
            handleOpenRegister('doctor');
          } else {
            handleOpenLogin();
          }
        }}
      />
    </div>
  );
}

