export type UserRole = 'admin' | 'doctor' | 'staff' | 'patient';
export type DoctorStatus =
  | 'pending'
  | 'correction_requested'
  | 'approved'
  | 'rejected'
  | 'suspended';
export type AppointmentStatus =
  | 'requested'
  | 'pending_confirmation'
  | 'confirmed'
  | 'checked_in'
  | 'in_consultation'
  | 'completed'
  | 'cancelled'
  | 'rejected'
  | 'no_show';

export interface HospitalSettings {
  id: number;
  hospitalName: string;
  tagline: string;
  address: string;
  phonePrimary: string;
  phoneEmergency: string;
  email: string;
  aboutText: string;
  openingHours: string;
  appointmentPolicy: string;
  cancellationPolicy: string;
  currency: string;
}

export interface Department {
  id: number;
  name: string;
  description: string;
  timings: string;
  isActive: boolean;
}

export interface HospitalService {
  id: number;
  departmentId: number | null;
  departmentName?: string | null;
  name: string;
  description: string;
  baseFee: string;
  isActive: boolean;
}

export interface PublicDoctor {
  id: number;
  departmentId: number;
  departmentName: string;
  fullName: string;
  specialty: string;
  qualifications: string;
  degrees: string;
  registrationNumber: string;
  registrationCouncil: string;
  experienceYears: number;
  biography: string;
  languages: string;
  consultationFee: string;
  photoUrl?: string;
}

export interface DoctorSchedule {
  id: number;
  doctorId: number;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  slotDurationMin: number;
  breakStart: string | null;
  breakEnd: string | null;
  isActive: boolean;
}

export interface SlotItem {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

export interface AuthUserContext {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  photoUrl?: string;
  isActive: boolean;
  doctorProfileId: number | null;
  doctorStatus: DoctorStatus | null;
  doctorIsActive: boolean;
  patientProfileId: number | null;
  patientCode: string | null;
  staffProfileId: number | null;
  staffApprovalStatus: 'pending' | 'approved' | 'rejected' | 'suspended' | null;
  staffEmployeeCode: string | null;
  staffDesignation: string | null;
  staffDepartmentId: number | null;
  staffCanManagePatients: boolean;
  staffCanManageAppointments: boolean;
  staffCanManageBilling: boolean;
}

export interface PatientRecord {
  id: number;
  patientCode: string;
  name: string;
  city: string;
  age: number;
  dateOfBirth?: string | null;
  gender: 'male' | 'female' | 'others';
  phone: string;
  email: string;
  address: string;
  emergencyContact: string;
  heightM: number;
  weightKg: number;
  bmi: number;
  bmiVerdict: 'Underweight' | 'Normal' | 'Overweight' | 'Obese';
  allergies: string;
  conditions: string;
  bloodGroup?: string;
  photoUrl?: string;
  previousConditions?: string;
  pastSurgeries?: string;
  familyHistory?: string;
  currentMedicalStatus?: string;
}

export interface AppointmentRecord {
  id: number;
  appointmentCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  patientBmi: number;
  patientBmiVerdict: string;
  doctorId: number;
  doctorName: string;
  doctorSpecialty: string;
  departmentId: number;
  departmentName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  reason: string;
  status: AppointmentStatus;
  notes: string;
}

export interface ConsultationRecord {
  id: number;
  appointmentId: number;
  appointmentCode: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  doctorId: number;
  doctorName: string;
  consultationDate: string;
  clinicalNotes: string;
  diagnosis: string;
  treatmentPlan: string;
  followUpRecommendation: string;
  followUpDate: string | null;
  status: 'draft' | 'completed';
}

export interface PrescriptionItem {
  id: number;
  medicineName: string;
  dosage: string;
  frequency: string;
  duration: string;
  quantity: number;
  instructions: string;
}

export interface PrescriptionRecord {
  id: number;
  prescriptionCode: string;
  consultationId: number;
  patientId: number;
  patientCode: string;
  patientName: string;
  doctorId: number;
  doctorName: string;
  doctorQualifications: string;
  issuedDate: string;
  generalInstructions: string;
  followUpDate: string | null;
  items: PrescriptionItem[];
}

export interface InvoiceRecord {
  id: number;
  invoiceNumber: string;
  patientId: number;
  patientCode: string;
  patientName: string;
  appointmentId: number | null;
  issuedDate: string;
  subtotal: string;
  discountAmount: string;
  concessionAmount: string;
  taxPercent: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  status: 'unpaid' | 'partially_paid' | 'paid' | 'cancelled' | 'refunded';
  notes: string;
  items: Array<{ id: number; description: string; quantity: number; unitAmount: string; lineTotal: string }>;
  payments: Array<{
    id: number;
    receiptNumber: string;
    amount: string;
    method: string;
    paymentDate: string;
    referenceNumber: string;
    status: 'recorded' | 'reversed';
  }>;
  concessions: Array<{
    id: number;
    type: 'fixed' | 'percentage';
    value: string;
    computedAmount: string;
    reason: string;
    status: 'pending' | 'approved' | 'rejected';
  }>;
}

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatLabel(raw: string): string {
  return raw.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatCurrency(amount: string | number, currency = 'INR'): string {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(num);
}

export interface VitalSignRecord {
  id: number;
  patientId: number;
  recordedByName: string;
  recordedByRole: string;
  recordedAt: string;
  heightM: number;
  weightKg: number;
  bmi: number;
  systolicBp: number | null;
  diastolicBp: number | null;
  heartRate: number | null;
  temperatureC: number | null;
  spo2: number | null;
  bloodGlucoseMgDl: number | null;
  notes: string;
  isDemo: boolean;
}

export interface MedicalConditionRecord {
  id: number;
  patientId: number;
  diagnosedByDoctorId: number | null;
  diagnosedByName: string;
  resolvedByDoctorId: number | null;
  diseaseName: string;
  diagnosisDate: string;
  status: 'active' | 'managed' | 'monitoring' | 'resolved';
  treatmentInfo: string;
  followUpNote: string;
  resolvedAt: string | null;
  isDemo: boolean;
}

export interface PatientMedicationRecord {
  id: number;
  patientId: number;
  consultationId: number | null;
  prescribedByDoctorId: number | null;
  prescribedByName: string;
  medicineName: string;
  dosage: string;
  frequency: string;
  startDate: string;
  endDate: string | null;
  nextDoseSchedule: string;
  status: 'active' | 'completed' | 'paused' | 'discontinued';
  instructions: string;
  isDemo: boolean;
}

export interface MedicationAdminLog {
  id: number;
  medicationId: number;
  patientId: number;
  administeredByName: string;
  administeredAt: string;
  doseGiven: string;
  notes: string;
}

export interface MedicalReportRecord {
  id: number;
  patientId: number;
  orderedByDoctorId: number | null;
  orderedByDoctorName: string;
  departmentId: number | null;
  departmentName?: string | null;
  category: 'blood_test' | 'xray' | 'mri' | 'ct_scan' | 'ecg' | 'other';
  title: string;
  reportDate: string;
  status: 'pending' | 'available' | 'reviewed';
  summary: string;
  findings: string;
  referenceCode: string;
  isDemo: boolean;
}

export interface MedicalRecordAuditEntry {
  id: number;
  patientId: number;
  actorName: string;
  actorRole: string;
  section: string;
  recordId: string;
  action: string;
  summary: string;
  previousValue: string;
  newValue: string;
  createdAt: string;
}

export interface SharedConsultationSummary {
  id: number;
  appointmentId: number;
  doctorId: number;
  doctorName: string;
  doctorSpecialty: string;
  doctorPhotoUrl: string;
  departmentName: string;
  consultationDate: string;
  diagnosis: string;
  treatmentPlan: string;
  clinicalNotes: string;
  followUpRecommendation: string;
  followUpDate: string | null;
  status: 'draft' | 'completed';
  isOwnEncounter: boolean;
}

export interface CentralizedEhrPayload {
  patient: PatientRecord;
  vitals: VitalSignRecord[];
  conditions: MedicalConditionRecord[];
  medications: PatientMedicationRecord[];
  administrations: MedicationAdminLog[];
  reports: MedicalReportRecord[];
  consultations: SharedConsultationSummary[];
  prescriptions: PrescriptionRecord[];
  appointments: AppointmentRecord[];
  activeRoom: {
    assignmentId: number;
    roomNumber: string;
    wardName: string;
    bedLabel: string;
    admittedAt: string;
  } | null;
  auditLogs: MedicalRecordAuditEntry[];
  containsDemoData: boolean;
}

export interface HospitalRoomRecord {
  id: number;
  roomNumber: string;
  wardName: string;
  departmentId: number | null;
  departmentName: string | null;
  roomType: 'general_ward' | 'semi_private' | 'private' | 'icu' | 'emergency' | 'pediatric';
  bedCount: number;
  occupiedBeds: number;
  dailyRate: string;
  status: 'available' | 'occupied' | 'maintenance';
  notes: string;
  activeAssignments: Array<{
    assignmentId: number;
    patientId: number;
    patientCode: string;
    patientName: string;
    bedLabel: string;
    admittedAt: string;
    notes: string;
  }>;
}

export interface NotificationItem {
  id: number;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

