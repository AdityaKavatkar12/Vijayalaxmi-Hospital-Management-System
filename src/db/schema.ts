import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  doublePrecision,
  numeric,
  timestamp,
  uniqueIndex,
  index,
  pgEnum,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', ['admin', 'doctor', 'staff', 'patient']);
export const staffApprovalStatusEnum = pgEnum('staff_approval_status', [
  'pending',
  'approved',
  'rejected',
  'suspended',
]);
export const genderEnum = pgEnum('gender', ['male', 'female', 'others']);
export const bmiVerdictEnum = pgEnum('bmi_verdict', ['Underweight', 'Normal', 'Overweight', 'Obese']);
export const doctorStatusEnum = pgEnum('doctor_status', [
  'pending',
  'correction_requested',
  'approved',
  'rejected',
  'suspended',
]);
export const appointmentStatusEnum = pgEnum('appointment_status', [
  'requested',
  'pending_confirmation',
  'confirmed',
  'checked_in',
  'in_consultation',
  'completed',
  'cancelled',
  'rejected',
  'no_show',
]);
export const consultationStatusEnum = pgEnum('consultation_status', ['draft', 'completed']);
export const invoiceStatusEnum = pgEnum('invoice_status', [
  'unpaid',
  'partially_paid',
  'paid',
  'cancelled',
  'refunded',
]);
export const paymentMethodEnum = pgEnum('payment_method', [
  'cash',
  'bank_transfer',
  'cheque',
  'upi_offline',
]);
export const paymentStatusEnum = pgEnum('payment_status', ['recorded', 'reversed']);
export const concessionTypeEnum = pgEnum('concession_type', ['fixed', 'percentage']);
export const concessionStatusEnum = pgEnum('concession_status', ['pending', 'approved', 'rejected']);
export const auditStatusEnum = pgEnum('audit_status', ['success', 'denied', 'failure']);
export const conditionStatusEnum = pgEnum('condition_status', [
  'active',
  'managed',
  'monitoring',
  'resolved',
]);
export const medicationStatusEnum = pgEnum('medication_status', [
  'active',
  'completed',
  'paused',
  'discontinued',
]);
export const reportCategoryEnum = pgEnum('report_category', [
  'blood_test',
  'xray',
  'mri',
  'ct_scan',
  'ecg',
  'other',
]);
export const reportStatusEnum = pgEnum('report_status', ['pending', 'available', 'reviewed']);
export const roomTypeEnum = pgEnum('room_type', [
  'general_ward',
  'semi_private',
  'private',
  'icu',
  'emergency',
  'pediatric',
]);
export const roomStatusEnum = pgEnum('room_status', ['available', 'occupied', 'maintenance']);
export const roomAssignmentStatusEnum = pgEnum('room_assignment_status', ['active', 'discharged']);

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    phone: text('phone').notNull().default(''),
    passwordHash: text('password_hash'),
    role: userRoleEnum('role').notNull().default('patient'),
    photoUrl: text('photo_url').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_users_role').on(table.role)],
);

export const userSessions = pgTable(
  'user_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    revokedAt: timestamp('revoked_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_sessions_user').on(table.userId)],
);

export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    usedAt: timestamp('used_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_reset_tokens_user').on(table.userId)],
);

export const hospitalSettings = pgTable('hospital_settings', {
  id: integer('id').primaryKey(),
  hospitalName: text('hospital_name').notNull(),
  tagline: text('tagline').notNull().default(''),
  address: text('address').notNull().default(''),
  phonePrimary: text('phone_primary').notNull().default(''),
  phoneEmergency: text('phone_emergency').notNull().default(''),
  email: text('email').notNull().default(''),
  aboutText: text('about_text').notNull().default(''),
  openingHours: text('opening_hours').notNull().default(''),
  appointmentPolicy: text('appointment_policy').notNull().default(''),
  cancellationPolicy: text('cancellation_policy').notNull().default(''),
  currency: text('currency').notNull().default('INR'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  timings: text('timings').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  departmentId: integer('department_id').references(() => departments.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  baseFee: numeric('base_fee', { precision: 10, scale: 2 }).notNull().default('0'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const staffProfiles = pgTable('staff_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'restrict' }),
  employeeCode: text('employee_code').notNull().unique(),
  departmentId: integer('department_id').references(() => departments.id, { onDelete: 'restrict' }),
  designation: text('designation').notNull().default('Reception & Operations'),
  approvalStatus: staffApprovalStatusEnum('approval_status').notNull().default('pending'),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, {
    onDelete: 'restrict',
  }),
  reviewedAt: timestamp('reviewed_at'),
  reviewNote: text('review_note').notNull().default(''),
  canManagePatients: boolean('can_manage_patients').notNull().default(false),
  canManageAppointments: boolean('can_manage_appointments').notNull().default(false),
  canManageBilling: boolean('can_manage_billing').notNull().default(false),
  canViewClinicalRecords: boolean('can_view_clinical_records').notNull().default(false),
  canRecordVitals: boolean('can_record_vitals').notNull().default(false),
  canAdministerMedication: boolean('can_administer_medication').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const patients = pgTable(
  'patients',
  {
    id: serial('id').primaryKey(),
    patientCode: text('patient_code').notNull().unique(),
    userId: integer('user_id')
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    city: text('city').notNull(),
    age: integer('age').notNull(),
    dateOfBirth: text('date_of_birth'),
    gender: genderEnum('gender').notNull(),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    emergencyContact: text('emergency_contact').notNull().default(''),
    heightM: doublePrecision('height_m').notNull(),
    weightKg: doublePrecision('weight_kg').notNull(),
    bmi: doublePrecision('bmi').notNull(),
    bmiVerdict: bmiVerdictEnum('bmi_verdict').notNull(),
    bloodGroup: text('blood_group').notNull().default(''),
    photoUrl: text('photo_url').notNull().default(''),
    allergies: text('allergies').notNull().default(''),
    conditions: text('conditions').notNull().default(''),
    previousConditions: text('previous_conditions').notNull().default(''),
    pastSurgeries: text('past_surgeries').notNull().default(''),
    familyHistory: text('family_history').notNull().default(''),
    currentMedicalStatus: text('current_medical_status').notNull().default('Stable'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_patients_name').on(table.name),
    index('idx_patients_phone').on(table.phone),
    index('idx_patients_bmi').on(table.bmi),
  ],
);

export const doctors = pgTable(
  'doctors',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .unique()
      .references(() => users.id, { onDelete: 'restrict' }),
    departmentId: integer('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull().default(''),
    gender: genderEnum('gender').notNull().default('others'),
    specialty: text('specialty').notNull(),
    qualifications: text('qualifications').notNull(),
    degrees: text('degrees').notNull().default(''),
    registrationNumber: text('registration_number').notNull().unique(),
    registrationCouncil: text('registration_council').notNull(),
    experienceYears: integer('experience_years').notNull().default(0),
    biography: text('biography').notNull().default(''),
    languages: text('languages').notNull().default('English'),
    photoUrl: text('photo_url').notNull().default(''),
    consultationFee: numeric('consultation_fee', { precision: 10, scale: 2 }).notNull().default('500'),
    status: doctorStatusEnum('status').notNull().default('pending'),
    isActive: boolean('is_active').notNull().default(false),
    reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    reviewedAt: timestamp('reviewed_at'),
    reviewNote: text('review_note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_doctors_status').on(table.status),
    index('idx_doctors_department').on(table.departmentId),
    index('idx_doctors_specialty').on(table.specialty),
  ],
);

export const doctorApplicationHistory = pgTable('doctor_application_history', {
  id: serial('id').primaryKey(),
  doctorId: integer('doctor_id')
    .notNull()
    .references(() => doctors.id, { onDelete: 'restrict' }),
  previousStatus: text('previous_status'),
  newStatus: text('new_status').notNull(),
  note: text('note').notNull().default(''),
  changedByUserId: integer('changed_by_user_id').references(() => users.id, {
    onDelete: 'restrict',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const doctorSchedules = pgTable(
  'doctor_schedules',
  {
    id: serial('id').primaryKey(),
    doctorId: integer('doctor_id')
      .notNull()
      .references(() => doctors.id, { onDelete: 'restrict' }),
    dayOfWeek: integer('day_of_week').notNull(), // 0 = Sunday .. 6 = Saturday
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    slotDurationMin: integer('slot_duration_min').notNull().default(30),
    breakStart: text('break_start'),
    breakEnd: text('break_end'),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [uniqueIndex('uq_doctor_schedule_day').on(table.doctorId, table.dayOfWeek)],
);

export const doctorLeave = pgTable(
  'doctor_leave',
  {
    id: serial('id').primaryKey(),
    doctorId: integer('doctor_id')
      .notNull()
      .references(() => doctors.id, { onDelete: 'restrict' }),
    leaveDate: text('leave_date').notNull(), // YYYY-MM-DD
    reason: text('reason').notNull().default(''),
    isHoliday: boolean('is_holiday').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_doctor_leave_date').on(table.doctorId, table.leaveDate)],
);

export const appointments = pgTable(
  'appointments',
  {
    id: serial('id').primaryKey(),
    appointmentCode: text('appointment_code').notNull().unique(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    doctorId: integer('doctor_id')
      .notNull()
      .references(() => doctors.id, { onDelete: 'restrict' }),
    departmentId: integer('department_id')
      .notNull()
      .references(() => departments.id, { onDelete: 'restrict' }),
    appointmentDate: text('appointment_date').notNull(), // YYYY-MM-DD
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    reason: text('reason').notNull().default(''),
    status: appointmentStatusEnum('status').notNull().default('requested'),
    notes: text('notes').notNull().default(''),
    createdByUserId: integer('created_by_user_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_appointments_doctor_date').on(table.doctorId, table.appointmentDate),
    index('idx_appointments_patient').on(table.patientId),
    index('idx_appointments_status').on(table.status),
  ],
);

export const consultations = pgTable('consultations', {
  id: serial('id').primaryKey(),
  appointmentId: integer('appointment_id')
    .notNull()
    .unique()
    .references(() => appointments.id, { onDelete: 'restrict' }),
  patientId: integer('patient_id')
    .notNull()
    .references(() => patients.id, { onDelete: 'restrict' }),
  doctorId: integer('doctor_id')
    .notNull()
    .references(() => doctors.id, { onDelete: 'restrict' }),
  consultationDate: text('consultation_date').notNull(),
  clinicalNotes: text('clinical_notes').notNull().default(''),
  diagnosis: text('diagnosis').notNull().default(''),
  treatmentPlan: text('treatment_plan').notNull().default(''),
  followUpRecommendation: text('follow_up_recommendation').notNull().default(''),
  followUpDate: text('follow_up_date'),
  status: consultationStatusEnum('status').notNull().default('draft'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const consultationAmendments = pgTable('consultation_amendments', {
  id: serial('id').primaryKey(),
  consultationId: integer('consultation_id')
    .notNull()
    .references(() => consultations.id, { onDelete: 'restrict' }),
  amendedByUserId: integer('amended_by_user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  reason: text('reason').notNull(),
  amendmentNote: text('amendment_note').notNull(),
  previousDiagnosis: text('previous_diagnosis').notNull().default(''),
  newDiagnosis: text('new_diagnosis').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const prescriptions = pgTable('prescriptions', {
  id: serial('id').primaryKey(),
  prescriptionCode: text('prescription_code').notNull().unique(),
  consultationId: integer('consultation_id')
    .notNull()
    .references(() => consultations.id, { onDelete: 'restrict' }),
  patientId: integer('patient_id')
    .notNull()
    .references(() => patients.id, { onDelete: 'restrict' }),
  doctorId: integer('doctor_id')
    .notNull()
    .references(() => doctors.id, { onDelete: 'restrict' }),
  issuedDate: text('issued_date').notNull(),
  generalInstructions: text('general_instructions').notNull().default(''),
  followUpDate: text('follow_up_date'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const prescriptionItems = pgTable('prescription_items', {
  id: serial('id').primaryKey(),
  prescriptionId: integer('prescription_id')
    .notNull()
    .references(() => prescriptions.id, { onDelete: 'restrict' }),
  medicineName: text('medicine_name').notNull(),
  dosage: text('dosage').notNull(),
  frequency: text('frequency').notNull(),
  duration: text('duration').notNull(),
  quantity: integer('quantity').notNull().default(1),
  instructions: text('instructions').notNull().default(''),
});

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  patientId: integer('patient_id')
    .notNull()
    .references(() => patients.id, { onDelete: 'restrict' }),
  appointmentId: integer('appointment_id').references(() => appointments.id, {
    onDelete: 'restrict',
  }),
  issuedDate: text('issued_date').notNull(),
  subtotal: numeric('subtotal', { precision: 10, scale: 2 }).notNull().default('0'),
  discountAmount: numeric('discount_amount', { precision: 10, scale: 2 }).notNull().default('0'),
  concessionAmount: numeric('concession_amount', { precision: 10, scale: 2 }).notNull().default('0'),
  taxPercent: numeric('tax_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  taxAmount: numeric('tax_amount', { precision: 10, scale: 2 }).notNull().default('0'),
  totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull().default('0'),
  paidAmount: numeric('paid_amount', { precision: 10, scale: 2 }).notNull().default('0'),
  status: invoiceStatusEnum('status').notNull().default('unpaid'),
  notes: text('notes').notNull().default(''),
  createdByUserId: integer('created_by_user_id').references(() => users.id, {
    onDelete: 'restrict',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const invoiceItems = pgTable('invoice_items', {
  id: serial('id').primaryKey(),
  invoiceId: integer('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'restrict' }),
  description: text('description').notNull(),
  quantity: integer('quantity').notNull().default(1),
  unitAmount: numeric('unit_amount', { precision: 10, scale: 2 }).notNull(),
  lineTotal: numeric('line_total', { precision: 10, scale: 2 }).notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  receiptNumber: text('receipt_number').notNull().unique(),
  invoiceId: integer('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'restrict' }),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  method: paymentMethodEnum('method').notNull(),
  paymentDate: text('payment_date').notNull(),
  referenceNumber: text('reference_number').notNull().default(''),
  status: paymentStatusEnum('status').notNull().default('recorded'),
  notes: text('notes').notNull().default(''),
  recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
    onDelete: 'restrict',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const concessions = pgTable('concessions', {
  id: serial('id').primaryKey(),
  invoiceId: integer('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'restrict' }),
  type: concessionTypeEnum('type').notNull(),
  value: numeric('value', { precision: 10, scale: 2 }).notNull(),
  computedAmount: numeric('computed_amount', { precision: 10, scale: 2 }).notNull(),
  reason: text('reason').notNull(),
  status: concessionStatusEnum('status').notNull().default('pending'),
  requestedByUserId: integer('requested_by_user_id').references(() => users.id, {
    onDelete: 'restrict',
  }),
  approvedByUserId: integer('approved_by_user_id').references(() => users.id, {
    onDelete: 'restrict',
  }),
  approvedAt: timestamp('approved_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'restrict' }),
    actorEmail: text('actor_email').notNull().default('system'),
    actorRole: text('actor_role').notNull().default('system'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull().default(''),
    status: auditStatusEnum('status').notNull().default('success'),
    metadata: text('metadata').notNull().default('{}'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_action').on(table.action),
    index('idx_audit_created').on(table.createdAt),
  ],
);

// ---------------- CENTRALIZED PATIENT HEALTH RECORDS (EHR) ----------------

export const vitalSigns = pgTable(
  'vital_signs',
  {
    id: serial('id').primaryKey(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    recordedByUserId: integer('recorded_by_user_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    recordedByName: text('recorded_by_name').notNull().default('Hospital Staff'),
    recordedByRole: text('recorded_by_role').notNull().default('staff'),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
    heightM: doublePrecision('height_m').notNull(),
    weightKg: doublePrecision('weight_kg').notNull(),
    bmi: doublePrecision('bmi').notNull(),
    systolicBp: integer('systolic_bp'),
    diastolicBp: integer('diastolic_bp'),
    heartRate: integer('heart_rate'),
    temperatureC: doublePrecision('temperature_c'),
    spo2: integer('spo2'),
    bloodGlucoseMgDl: doublePrecision('blood_glucose_mg_dl'),
    notes: text('notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
  },
  (table) => [
    index('idx_vitals_patient_time').on(table.patientId, table.recordedAt),
  ],
);

export const medicalConditions = pgTable(
  'medical_conditions',
  {
    id: serial('id').primaryKey(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    diagnosedByDoctorId: integer('diagnosed_by_doctor_id').references(() => doctors.id, {
      onDelete: 'restrict',
    }),
    diagnosedByName: text('diagnosed_by_name').notNull().default('Attending Physician'),
    resolvedByDoctorId: integer('resolved_by_doctor_id').references(() => doctors.id, {
      onDelete: 'restrict',
    }),
    diseaseName: text('disease_name').notNull(),
    diagnosisDate: text('diagnosis_date').notNull(),
    status: conditionStatusEnum('status').notNull().default('active'),
    treatmentInfo: text('treatment_info').notNull().default(''),
    followUpNote: text('follow_up_note').notNull().default(''),
    resolvedAt: timestamp('resolved_at'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_conditions_patient').on(table.patientId)],
);

export const patientMedications = pgTable(
  'patient_medications',
  {
    id: serial('id').primaryKey(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    consultationId: integer('consultation_id').references(() => consultations.id, {
      onDelete: 'restrict',
    }),
    prescribedByDoctorId: integer('prescribed_by_doctor_id').references(() => doctors.id, {
      onDelete: 'restrict',
    }),
    prescribedByName: text('prescribed_by_name').notNull().default('Attending Physician'),
    medicineName: text('medicine_name').notNull(),
    dosage: text('dosage').notNull(),
    frequency: text('frequency').notNull(),
    startDate: text('start_date').notNull(),
    endDate: text('end_date'),
    nextDoseSchedule: text('next_dose_schedule').notNull().default(''),
    status: medicationStatusEnum('status').notNull().default('active'),
    instructions: text('instructions').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_medications_patient').on(table.patientId)],
);

export const medicationAdministrations = pgTable(
  'medication_administrations',
  {
    id: serial('id').primaryKey(),
    medicationId: integer('medication_id')
      .notNull()
      .references(() => patientMedications.id, { onDelete: 'restrict' }),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    administeredByUserId: integer('administered_by_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    administeredByName: text('administered_by_name').notNull(),
    administeredAt: timestamp('administered_at').defaultNow().notNull(),
    doseGiven: text('dose_given').notNull(),
    notes: text('notes').notNull().default(''),
  },
  (table) => [index('idx_med_admin_patient').on(table.patientId)],
);

export const medicalReports = pgTable(
  'medical_reports',
  {
    id: serial('id').primaryKey(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    orderedByDoctorId: integer('ordered_by_doctor_id').references(() => doctors.id, {
      onDelete: 'restrict',
    }),
    orderedByDoctorName: text('ordered_by_doctor_name').notNull().default('Diagnostics Desk'),
    departmentId: integer('department_id').references(() => departments.id, {
      onDelete: 'restrict',
    }),
    category: reportCategoryEnum('category').notNull().default('blood_test'),
    title: text('title').notNull(),
    reportDate: text('report_date').notNull(),
    status: reportStatusEnum('status').notNull().default('available'),
    summary: text('summary').notNull().default(''),
    findings: text('findings').notNull().default(''),
    referenceCode: text('reference_code').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_reports_patient').on(table.patientId)],
);

export const hospitalRooms = pgTable('hospital_rooms', {
  id: serial('id').primaryKey(),
  roomNumber: text('room_number').notNull().unique(),
  wardName: text('ward_name').notNull(),
  departmentId: integer('department_id').references(() => departments.id, {
    onDelete: 'restrict',
  }),
  roomType: roomTypeEnum('room_type').notNull().default('general_ward'),
  bedCount: integer('bed_count').notNull().default(1),
  occupiedBeds: integer('occupied_beds').notNull().default(0),
  dailyRate: numeric('daily_rate', { precision: 10, scale: 2 }).notNull().default('1500'),
  status: roomStatusEnum('status').notNull().default('available'),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const roomAssignments = pgTable(
  'room_assignments',
  {
    id: serial('id').primaryKey(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    roomId: integer('room_id')
      .notNull()
      .references(() => hospitalRooms.id, { onDelete: 'restrict' }),
    bedLabel: text('bed_label').notNull().default('Bed 1'),
    assignedByUserId: integer('assigned_by_user_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    admittedAt: timestamp('admitted_at').defaultNow().notNull(),
    dischargedAt: timestamp('discharged_at'),
    status: roomAssignmentStatusEnum('status').notNull().default('active'),
    notes: text('notes').notNull().default(''),
  },
  (table) => [
    index('idx_room_assign_patient').on(table.patientId),
    index('idx_room_assign_room').on(table.roomId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
    role: userRoleEnum('role'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    category: text('category').notNull().default('general'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_role').on(table.role)],
);

export const medicalRecordAuditLogs = pgTable(
  'medical_record_audit_logs',
  {
    id: serial('id').primaryKey(),
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    actorUserId: integer('actor_user_id').references(() => users.id, { onDelete: 'restrict' }),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    section: text('section').notNull(),
    recordId: text('record_id').notNull().default(''),
    action: text('action').notNull(),
    summary: text('summary').notNull(),
    previousValue: text('previous_value').notNull().default(''),
    newValue: text('new_value').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_ehr_audit_patient').on(table.patientId, table.createdAt)],
);

