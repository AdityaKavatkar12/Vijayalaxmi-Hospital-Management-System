import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  BedDouble,
  Bell,
  Building2,
  Calendar,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Pill,
  Receipt,
  Search,
  Settings,
  ShieldCheck,
  Stethoscope,
  UserCheck,
  Users,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type {
  AuthUserContext,
  Department,
  HospitalSettings,
  NotificationItem,
  PatientRecord,
  PublicDoctor,
} from '../types/hospital';
import { Avatar } from './portal/Avatar';
import { PatientsTab } from './portal/PatientsTab';
import { DoctorsTab } from './portal/DoctorsTab';
import { AppointmentsTab } from './portal/AppointmentsTab';
import { ConsultationsTab } from './portal/ConsultationsTab';
import { PrescriptionsTab } from './portal/PrescriptionsTab';
import { BillingTab } from './portal/BillingTab';
import { StaffApprovalsTab } from './portal/StaffApprovalsTab';
import { CentralizedPatientProfile } from './portal/CentralizedPatientProfile';
import {
  DepartmentsTab,
  NotificationsTab,
  PharmacyTab,
  RoomsAndBedsTab,
} from './portal/OperationsTabs';
import {
  AdminHomeDashboard,
  DoctorHomeDashboard,
  NurseHomeDashboard,
  PatientHomeDashboard,
} from './portal/RoleDashboards';
import {
  HospitalSettingsTab,
  ReportsTab,
  UsersAndAuditTab,
} from './portal/AdminOpsTab';

interface PortalWorkspaceProps {
  authUser: AuthUserContext;
  settings: HospitalSettings | null;
  departments: Department[];
  doctors: PublicDoctor[];
  initialTab?: string;
  presetBooking?: { doctorId: number; date: string; startTime: string } | null;
  onClearPreset: () => void;
  onBackToSite: () => void;
  onSignOut: () => void;
  onRefreshPublic: () => void;
  onRefreshAuth: () => void;
}

const ROLE_WORKSPACE_LABEL: Record<AuthUserContext['role'], string> = {
  admin: 'Administrator Console',
  doctor: 'Doctor Clinical Cockpit',
  staff: 'Nurse & Staff Station',
  patient: 'Patient Health Hub',
};

const ROLE_BADGE_LABEL: Record<AuthUserContext['role'], string> = {
  admin: 'Admin',
  doctor: 'Doctor',
  staff: 'Nurse / Staff',
  patient: 'Patient',
};

export const PortalWorkspace: React.FC<PortalWorkspaceProps> = ({
  authUser,
  settings,
  departments,
  doctors,
  initialTab,
  presetBooking,
  onClearPreset,
  onBackToSite,
  onSignOut,
  onRefreshPublic,
  onRefreshAuth,
}) => {
  const navItems = useMemo(() => {
    const role = authUser.role;
    if (role === 'admin') {
      return [
        { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'doctors', label: 'Doctors & Approvals', icon: Stethoscope },
        { id: 'staff-approvals', label: 'Staff Approvals', icon: UserCheck },
        { id: 'patients', label: 'Patients & EHR', icon: Users },
        { id: 'departments', label: 'Departments', icon: Building2 },
        { id: 'rooms', label: 'Rooms & Beds', icon: BedDouble },
        { id: 'appointments', label: 'Appointments', icon: Calendar },
        { id: 'prescriptions', label: 'Prescriptions', icon: Pill },
        { id: 'pharmacy', label: 'Pharmacy', icon: Pill },
        { id: 'billing', label: 'Billing & Concessions', icon: Receipt },
        { id: 'reports', label: 'Reports', icon: BarChart3 },
        { id: 'notifications', label: 'Notifications', icon: Bell },
        { id: 'users', label: 'Users & Roles', icon: ShieldCheck },
        { id: 'audit', label: 'Audit Logs', icon: FileText },
        { id: 'settings', label: 'Settings', icon: Settings },
      ];
    }
    if (role === 'staff') {
      const approved = authUser.staffApprovalStatus === 'approved';
      if (!approved) {
        return [{ id: 'overview', label: 'Approval Status', icon: LayoutDashboard }];
      }
      return [
        { id: 'overview', label: 'Station Dashboard', icon: LayoutDashboard },
        { id: 'patients', label: 'Patients & Vitals', icon: Users },
        { id: 'rooms', label: 'Rooms & Beds', icon: BedDouble },
        { id: 'appointments', label: 'Appointments', icon: Calendar },
        { id: 'prescriptions', label: 'Prescriptions', icon: Pill },
        { id: 'pharmacy', label: 'Pharmacy', icon: Pill },
        { id: 'billing', label: 'Billing & Receipts', icon: Receipt },
        { id: 'reports', label: 'Reports', icon: BarChart3 },
        { id: 'notifications', label: 'Notifications', icon: Bell },
      ];
    }
    if (role === 'doctor') {
      const approved = authUser.doctorStatus === 'approved' && authUser.doctorIsActive;
      return approved
        ? [
            { id: 'overview', label: 'Clinical Cockpit', icon: LayoutDashboard },
            { id: 'patients', label: 'Patients & EHR', icon: Users },
            { id: 'appointments', label: 'My Appointments', icon: Calendar },
            { id: 'consultations', label: 'Consultations', icon: FileText },
            { id: 'prescriptions', label: 'Prescriptions', icon: Pill },
            { id: 'rooms', label: 'Rooms & Beds', icon: BedDouble },
            { id: 'pharmacy', label: 'Pharmacy', icon: Pill },
            { id: 'notifications', label: 'Notifications', icon: Bell },
            { id: 'doctors', label: 'Profile & Schedule', icon: Stethoscope },
          ]
        : [
            { id: 'overview', label: 'Verification Status', icon: LayoutDashboard },
            { id: 'doctors', label: 'Application Details', icon: Stethoscope },
          ];
    }
    return [
      { id: 'overview', label: 'Health Hub', icon: LayoutDashboard },
      { id: 'my-ehr', label: 'Health Profile & Charts', icon: HeartPulse },
      { id: 'appointments', label: 'Appointments', icon: Calendar },
      { id: 'prescriptions', label: 'Prescriptions', icon: Pill },
      { id: 'billing', label: 'Invoices & Receipts', icon: Receipt },
      { id: 'notifications', label: 'Notifications', icon: Bell },
      { id: 'doctors', label: 'Apply as Doctor', icon: Stethoscope },
    ];
  }, [
    authUser.role,
    authUser.doctorStatus,
    authUser.doctorIsActive,
    authUser.staffApprovalStatus,
  ]);

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (initialTab && navItems.some((n) => n.id === initialTab)) return initialTab;
    return navItems[0]?.id ?? 'overview';
  });
  const [selectedEhrPatientId, setSelectedEhrPatientId] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<PatientRecord[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [selfPatientId, setSelfPatientId] = useState<number | null>(authUser.patientProfileId);
  const notifRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  const canSearchPatients =
    authUser.role === 'admin' ||
    (authUser.role === 'doctor' && authUser.doctorStatus === 'approved' && authUser.doctorIsActive) ||
    (authUser.role === 'staff' && authUser.staffApprovalStatus === 'approved');

  const currentTab = navItems.some((n) => n.id === activeTab) ? activeTab : navItems[0].id;
  const currency = settings?.currency ?? 'INR';

  const loadNotifications = useCallback(async () => {
    try {
      const res = await authFetch('/api/ehr/notifications');
      if (!res.ok) return;
      const data = await res.json();
      setNotifications(data.notifications ?? []);
    } catch {
      // ignore transient network errors
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (authUser.role === 'patient' && !selfPatientId) {
      authFetch('/api/patients/me')
        .then((r) => r.json())
        .then((d) => {
          if (d?.patient?.id) setSelfPatientId(d.patient.id);
        })
        .catch(() => {});
    }
  }, [authUser.role, selfPatientId]);

  useEffect(() => {
    if (!canSearchPatients || !searchText.trim()) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await authFetch(`/api/patients?search=${encodeURIComponent(searchText.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults((data.patients ?? []).slice(0, 6));
        }
      } catch {
        // ignore
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [canSearchPatients, searchText]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const markRead = async (id: number) => {
    await authFetch(`/api/ehr/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };

  const navigateTab = (tab: string) => {
    setSelectedEhrPatientId(null);
    setActiveTab(tab);
  };

  const openEhr = (patientId: number) => {
    setSelectedEhrPatientId(patientId);
    setSearchOpen(false);
    setSearchText('');
  };

  const renderHomeDashboard = () => {
    if (authUser.role === 'admin') {
      return (
        <AdminHomeDashboard
          authUser={authUser}
          currency={currency}
          onNavigate={navigateTab}
        />
      );
    }
    if (authUser.role === 'doctor') {
      return (
        <DoctorHomeDashboard
          authUser={authUser}
          onNavigate={navigateTab}
          onOpenEhr={openEhr}
        />
      );
    }
    if (authUser.role === 'staff') {
      return (
        <NurseHomeDashboard
          authUser={authUser}
          currency={currency}
          onNavigate={navigateTab}
          onOpenEhr={openEhr}
        />
      );
    }
    return (
      <PatientHomeDashboard
        authUser={authUser}
        currency={currency}
        onNavigate={navigateTab}
        onOpenEhr={openEhr}
      />
    );
  };

  return (
    <div className="min-h-screen flex bg-[#F4F7FA] text-[#0F1E36] print:bg-white">
      {/* Dark Navy Sidebar */}
      <aside className="no-print hidden md:flex w-64 shrink-0 flex-col bg-[#0F1E36] text-slate-300 shadow-lg">
        <div className="border-b border-white/10 px-5 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D9488] text-white">
              <HeartPulse className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-white truncate">
                {settings?.hospitalName ?? 'Vijayalaxmi Hospital'}
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#5EEAD4]">
                {ROLE_WORKSPACE_LABEL[authUser.role]}
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = !selectedEhrPatientId && currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1D63B8] text-white shadow-xs'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.id === 'notifications' && unreadCount > 0 && (
                  <span className="ml-auto rounded-full bg-[#0D9488] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3 text-xs">
          <div className="flex items-center gap-3">
            <Avatar src={authUser.photoUrl} name={authUser.fullName} size="sm" className="ring-1 ring-white/25" />
            <div className="min-w-0">
              <div className="truncate text-white font-semibold">{authUser.fullName}</div>
              <div className="truncate text-[11px] text-slate-400">{authUser.email}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1 text-[11px]">
            <button
              type="button"
              onClick={onBackToSite}
              className="flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Public Site
            </button>
            <span className="text-white/25">·</span>
            <button
              type="button"
              onClick={onSignOut}
              className="flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Enterprise Header */}
        <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3 shadow-2xs">
          <div className="flex items-center gap-3 min-w-0">
            <div className="text-xs text-slate-500 truncate">
              <span className="hidden sm:inline">{ROLE_WORKSPACE_LABEL[authUser.role]} / </span>
              <span className="font-bold text-[#0F1E36]">
                {selectedEhrPatientId
                  ? 'Centralized Patient Health Record'
                  : navItems.find((n) => n.id === currentTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Global Patient Search (Clinicians / Staff / Admin) */}
            {canSearchPatients && (
              <div ref={searchRef} className="relative hidden lg:block w-64">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={searchText}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchText(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Find patient EHR..."
                  aria-label="Search patients"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-[#0F1E36] focus:border-[#1D63B8] focus:bg-white focus:outline-none"
                />
                {searchOpen && searchText.trim() && (
                  <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden z-40">
                    {searchResults.length === 0 ? (
                      <div className="px-3 py-3 text-xs text-slate-500">No matching patients found.</div>
                    ) : (
                      searchResults.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => openEhr(p.id)}
                          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs hover:bg-slate-50 cursor-pointer"
                        >
                          <Avatar src={p.photoUrl} name={p.name} size="xs" />
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#0F1E36]">{p.name}</div>
                            <div className="font-mono text-[10px] text-slate-500">{p.patientCode} · {p.city}</div>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Notifications Bell */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-[#1D63B8] hover:text-[#0F1E36] cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden z-40">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                    <span className="text-xs font-bold text-[#0F1E36]">Notifications</span>
                    <button
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        navigateTab('notifications');
                      }}
                      className="text-[11px] font-semibold text-[#1D63B8] hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-6 text-center text-xs text-slate-500">All caught up.</div>
                    ) : (
                      notifications.slice(0, 5).map((n) => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 text-xs ${n.isRead ? 'bg-white' : 'bg-blue-50/40'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-semibold text-[#0F1E36]">{n.title}</span>
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => void markRead(n.id)}
                                className="text-[10px] font-semibold text-[#0D9488] hover:underline cursor-pointer shrink-0"
                              >
                                Mark read
                              </button>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-600">{n.message}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Nav Select */}
            <div className="flex items-center gap-2 md:hidden">
              <select
                aria-label="Switch portal section"
                value={currentTab}
                onChange={(e) => navigateTab(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white text-[#0F1E36]"
              >
                {navItems.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Profile Badge */}
            <div className="hidden sm:flex items-center gap-2.5 border-l border-slate-200 pl-3">
              <Avatar src={authUser.photoUrl} name={authUser.fullName} size="sm" />
              <div className="leading-tight">
                <div className="text-xs font-bold text-[#0F1E36] max-w-[140px] truncate">{authUser.fullName}</div>
                <div className="text-[10px] font-semibold text-[#0D9488]">{ROLE_BADGE_LABEL[authUser.role]}</div>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-[#0F1E36] hover:border-[#1D63B8] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 md:p-6 max-w-7xl w-full mx-auto print:p-0 print:max-w-none">
          {selectedEhrPatientId ? (
            <CentralizedPatientProfile
              patientId={selectedEhrPatientId}
              authUser={authUser}
              onBack={() => setSelectedEhrPatientId(null)}
            />
          ) : (
            <>
              {currentTab === 'overview' && renderHomeDashboard()}
              {currentTab === 'my-ehr' &&
                (selfPatientId ? (
                  <CentralizedPatientProfile
                    patientId={selfPatientId}
                    authUser={authUser}
                    defaultSubTab="charts"
                  />
                ) : (
                  <PatientsTab
                    authUser={authUser}
                    onPatientSynced={onRefreshAuth}
                    onOpenEhr={openEhr}
                  />
                ))}
              {currentTab === 'staff-approvals' && <StaffApprovalsTab />}
              {currentTab === 'patients' && (
                <PatientsTab
                  authUser={authUser}
                  onPatientSynced={onRefreshAuth}
                  onOpenEhr={openEhr}
                />
              )}
              {currentTab === 'departments' && (
                <DepartmentsTab
                  departments={departments}
                  isAdmin={authUser.role === 'admin'}
                  onUpdated={onRefreshPublic}
                />
              )}
              {currentTab === 'rooms' && (
                <RoomsAndBedsTab
                  authUser={authUser}
                  departments={departments}
                  currency={currency}
                />
              )}
              {currentTab === 'pharmacy' && <PharmacyTab />}
              {currentTab === 'notifications' && <NotificationsTab />}
              {currentTab === 'doctors' && (
                <DoctorsTab
                  authUser={authUser}
                  departments={departments}
                  onUpdated={() => {
                    onRefreshPublic();
                    onRefreshAuth();
                  }}
                />
              )}
              {currentTab === 'appointments' && (
                <AppointmentsTab
                  authUser={authUser}
                  doctors={doctors}
                  presetBooking={presetBooking}
                  onClearPreset={onClearPreset}
                />
              )}
              {currentTab === 'consultations' && <ConsultationsTab authUser={authUser} />}
              {currentTab === 'prescriptions' && <PrescriptionsTab />}
              {currentTab === 'billing' && (
                <BillingTab authUser={authUser} currency={currency} />
              )}
              {currentTab === 'reports' && <ReportsTab currency={currency} />}
              {currentTab === 'users' && <UsersAndAuditTab mode="users" />}
              {currentTab === 'audit' && <UsersAndAuditTab mode="audit" />}
              {currentTab === 'settings' && (
                <HospitalSettingsTab settings={settings} onSaved={onRefreshPublic} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
};
