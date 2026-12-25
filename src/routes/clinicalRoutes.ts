import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  patients,
  doctors,
  departments,
  doctorApplicationHistory,
  doctorSchedules,
  doctorLeave,
  appointments,
  consultations,
  consultationAmendments,
  prescriptions,
  prescriptionItems,
  hospitalSettings,
  users,
} from '../db/schema.ts';
import { isStaffApproved, requireAuth, requireRole, rateLimit, type AuthRequest } from '../middleware/auth.ts';
import {
  computePatientVitals,
  parseNextPatientCode,
  formatSequentialCode,
  isValidDateYyyyMmDd,
  dayOfWeekUtc,
  generateAvailableSlots,
  canTransitionAppointmentStatus,
  sortPatients,
  type AppointmentStatus,
} from '../lib/hospitalRules.ts';
import { recordAudit } from '../services/auditService.ts';
import { streamPrescriptionPdf, streamPatientSummaryPdf } from '../services/pdfService.ts';

export const clinicalRouter = Router();

const patientCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  age: z.number().int().min(1).max(119),
  dateOfBirth: z.string().trim().optional().nullable(),
  gender: z.enum(['male', 'female', 'others']),
  phone: z.string().trim().max(30).optional().default(''),
  email: z.string().trim().email().or(z.literal('')).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  emergencyContact: z.string().trim().max(120).optional().default(''),
  heightM: z.number().positive().max(2.6),
  weightKg: z.number().positive().max(400),
  allergies: z.string().trim().max(500).optional().default(''),
  conditions: z.string().trim().max(500).optional().default(''),
});

const patientUpdateSchema = patientCreateSchema.partial();

const doctorApplicationSchema = z.object({
  departmentId: z.number().int().positive(),
  fullName: z.string().trim().min(3).max(120),
  phone: z.string().trim().min(7).max(30),
  gender: z.enum(['male', 'female', 'others']).default('others'),
  specialty: z.string().trim().min(2).max(100),
  qualifications: z.string().trim().min(2).max(200),
  degrees: z.string().trim().max(200).optional().default(''),
  registrationNumber: z.string().trim().min(3).max(80),
  registrationCouncil: z.string().trim().min(3).max(160),
  experienceYears: z.number().int().min(0).max(70),
  biography: z.string().trim().max(1200).optional().default(''),
  languages: z.string().trim().max(200).optional().default('English'),
  consultationFee: z.number().nonnegative().max(50000).default(500),
});

const scheduleSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  slotDurationMin: z.number().int().min(10).max(180).default(30),
  breakStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  breakEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional(),
  isActive: z.boolean().default(true),
});

const appointmentCreateSchema = z.object({
  patientId: z.number().int().positive().optional(),
  doctorId: z.number().int().positive(),
  appointmentDate: z.string().refine(isValidDateYyyyMmDd, 'Valid YYYY-MM-DD date required'),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  reason: z.string().trim().max(300).optional().default(''),
});

// Current authenticated session context
clinicalRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    let doctorProfile = null;
    let patientProfile = null;

    if (user.doctorProfileId) {
      const [doc] = await db.select().from(doctors).where(eq(doctors.id, user.doctorProfileId)).limit(1);
      doctorProfile = doc ?? null;
    }
    if (user.patientProfileId) {
      const [pat] = await db.select().from(patients).where(eq(patients.id, user.patientProfileId)).limit(1);
      patientProfile = pat ?? null;
    }

    res.json({ user, doctorProfile, patientProfile });
  } catch (err) {
    console.error('Error loading current user profile:', err);
    res.status(500).json({ error: 'Unable to load account details.' });
  }
});

// Doctor registration / application workflow
clinicalRouter.post('/doctors/applications', requireAuth, async (req: AuthRequest, res) => {
  const parsed = doctorApplicationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid application details.', issues: parsed.error.issues });
    return;
  }

  try {
    const user = req.authUser!;
    const data = parsed.data;

    const [dept] = await db
      .select()
      .from(departments)
      .where(and(eq(departments.id, data.departmentId), eq(departments.isActive, true)))
      .limit(1);
    if (!dept) {
      res.status(400).json({ error: 'Selected department is not active.' });
      return;
    }

    const existingForUser = await db
      .select()
      .from(doctors)
      .where(or(eq(doctors.userId, user.id), eq(doctors.email, user.email)))
      .limit(1);

    if (existingForUser[0]) {
      // Allow re-submitting corrections only when status is correction_requested
      if (existingForUser[0].status !== 'correction_requested') {
        res.status(409).json({
          error: `An application already exists with status "${existingForUser[0].status}".`,
        });
        return;
      }

      const [updated] = await db
        .update(doctors)
        .set({
          userId: user.id,
          departmentId: data.departmentId,
          fullName: data.fullName,
          phone: data.phone,
          gender: data.gender,
          specialty: data.specialty,
          qualifications: data.qualifications,
          degrees: data.degrees,
          registrationCouncil: data.registrationCouncil,
          experienceYears: data.experienceYears,
          biography: data.biography,
          languages: data.languages,
          consultationFee: data.consultationFee.toFixed(2),
          status: 'pending',
          isActive: false,
          updatedAt: new Date(),
        })
        .where(eq(doctors.id, existingForUser[0].id))
        .returning();

      await db.insert(doctorApplicationHistory).values({
        doctorId: updated.id,
        previousStatus: 'correction_requested',
        newStatus: 'pending',
        note: 'Applicant submitted updated credentials for re-review.',
        changedByUserId: user.id,
      });

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'DOCTOR_APPLICATION_RESUBMITTED',
        resourceType: 'doctor',
        resourceId: updated.id,
      });

      res.json({ doctor: updated, message: 'Corrections submitted and awaiting administrator review.' });
      return;
    }

    const [created] = await db
      .insert(doctors)
      .values({
        userId: user.id,
        departmentId: data.departmentId,
        fullName: data.fullName,
        email: user.email,
        phone: data.phone,
        gender: data.gender,
        specialty: data.specialty,
        qualifications: data.qualifications,
        degrees: data.degrees,
        registrationNumber: data.registrationNumber,
        registrationCouncil: data.registrationCouncil,
        experienceYears: data.experienceYears,
        biography: data.biography,
        languages: data.languages,
        consultationFee: data.consultationFee.toFixed(2),
        status: 'pending',
        isActive: false,
      })
      .returning();

    await db.insert(doctorApplicationHistory).values({
      doctorId: created.id,
      previousStatus: null,
      newStatus: 'pending',
      note: 'Initial doctor application submitted.',
      changedByUserId: user.id,
    });

    // Mark user role as doctor if currently patient so they see pending doctor state
    if (user.role === 'patient') {
      await db.update(users).set({ role: 'doctor', updatedAt: new Date() }).where(eq(users.id, user.id));
    }

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'DOCTOR_APPLICATION_SUBMITTED',
      resourceType: 'doctor',
      resourceId: created.id,
      metadata: { registrationNumber: data.registrationNumber, specialty: data.specialty },
    });

    res.status(201).json({
      doctor: created,
      message: 'Application submitted. An administrator must verify your registration before clinical access is enabled.',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('unique') || msg.includes('duplicate')) {
      res.status(409).json({ error: 'A doctor with that registration number or email already exists.' });
      return;
    }
    console.error('Doctor application error:', err);
    res.status(500).json({ error: 'Unable to submit doctor application.' });
  }
});

// Doctor self profile & schedule management
clinicalRouter.get('/doctors/me/profile', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  if (!user.doctorProfileId) {
    res.status(404).json({ error: 'No doctor profile linked to this account.' });
    return;
  }
  try {
    const [doc] = await db.select().from(doctors).where(eq(doctors.id, user.doctorProfileId)).limit(1);
    const schedules = await db
      .select()
      .from(doctorSchedules)
      .where(eq(doctorSchedules.doctorId, user.doctorProfileId))
      .orderBy(asc(doctorSchedules.dayOfWeek));
    const leaves = await db
      .select()
      .from(doctorLeave)
      .where(eq(doctorLeave.doctorId, user.doctorProfileId))
      .orderBy(desc(doctorLeave.leaveDate));
    res.json({ doctor: doc, schedules, leaves });
  } catch (err) {
    console.error('Error loading doctor self profile:', err);
    res.status(500).json({ error: 'Unable to load doctor profile.' });
  }
});

clinicalRouter.patch('/doctors/me/profile', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  const schema = z.object({
    phone: z.string().trim().max(30).optional(),
    biography: z.string().trim().max(1200).optional(),
    languages: z.string().trim().max(200).optional(),
    consultationFee: z.number().nonnegative().max(50000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields.' });
    return;
  }
  try {
    const user = req.authUser!;
    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.phone !== undefined) updates['phone'] = parsed.data.phone;
    if (parsed.data.biography !== undefined) updates['biography'] = parsed.data.biography;
    if (parsed.data.languages !== undefined) updates['languages'] = parsed.data.languages;
    if (parsed.data.consultationFee !== undefined) {
      updates['consultationFee'] = parsed.data.consultationFee.toFixed(2);
    }

    const [updated] = await db
      .update(doctors)
      .set(updates)
      .where(eq(doctors.id, user.doctorProfileId!))
      .returning();

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'DOCTOR_PROFILE_UPDATED',
      resourceType: 'doctor',
      resourceId: updated.id,
    });
    res.json({ doctor: updated });
  } catch (err) {
    console.error('Error updating doctor profile:', err);
    res.status(500).json({ error: 'Unable to update doctor profile.' });
  }
});

clinicalRouter.post('/doctors/me/schedule', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid schedule data.', issues: parsed.error.issues });
    return;
  }
  try {
    const user = req.authUser!;
    const d = parsed.data;
    const [saved] = await db
      .insert(doctorSchedules)
      .values({
        doctorId: user.doctorProfileId!,
        dayOfWeek: d.dayOfWeek,
        startTime: d.startTime,
        endTime: d.endTime,
        slotDurationMin: d.slotDurationMin,
        breakStart: d.breakStart ?? null,
        breakEnd: d.breakEnd ?? null,
        isActive: d.isActive,
      })
      .onConflictDoUpdate({
        target: [doctorSchedules.doctorId, doctorSchedules.dayOfWeek],
        set: {
          startTime: d.startTime,
          endTime: d.endTime,
          slotDurationMin: d.slotDurationMin,
          breakStart: d.breakStart ?? null,
          breakEnd: d.breakEnd ?? null,
          isActive: d.isActive,
        },
      })
      .returning();

    res.json({ schedule: saved });
  } catch (err) {
    console.error('Error saving schedule:', err);
    res.status(500).json({ error: 'Unable to save schedule.' });
  }
});

clinicalRouter.post('/doctors/me/leave', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  const schema = z.object({
    leaveDate: z.string().refine(isValidDateYyyyMmDd, 'Valid YYYY-MM-DD required'),
    reason: z.string().trim().max(200).optional().default('Personal leave'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid leave request.' });
    return;
  }
  try {
    const user = req.authUser!;
    const [saved] = await db
      .insert(doctorLeave)
      .values({
        doctorId: user.doctorProfileId!,
        leaveDate: parsed.data.leaveDate,
        reason: parsed.data.reason,
        isHoliday: false,
      })
      .onConflictDoUpdate({
        target: [doctorLeave.doctorId, doctorLeave.leaveDate],
        set: { reason: parsed.data.reason },
      })
      .returning();
    res.status(201).json({ leave: saved });
  } catch (err) {
    console.error('Error saving leave:', err);
    res.status(500).json({ error: 'Unable to save leave date.' });
  }
});

// Patient self portal (/api/patients/me)
clinicalRouter.get('/patients/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (!user.patientProfileId) {
      res.json({ patient: null });
      return;
    }
    const [pat] = await db.select().from(patients).where(eq(patients.id, user.patientProfileId)).limit(1);
    res.json({ patient: pat ?? null });
  } catch (err) {
    console.error('Error loading own patient profile:', err);
    res.status(500).json({ error: 'Unable to load your patient record.' });
  }
});

clinicalRouter.post('/patients/me', requireAuth, async (req: AuthRequest, res) => {
  const parsed = patientCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid patient profile data.', issues: parsed.error.issues });
    return;
  }
  try {
    const user = req.authUser!;
    if (user.patientProfileId) {
      res.status(409).json({ error: 'A patient profile is already linked to your account.' });
      return;
    }
    const data = parsed.data;
    const vitals = computePatientVitals(data.heightM, data.weightKg);

    const created = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7001)`);
      const existingCodes = await tx.select({ patientCode: patients.patientCode }).from(patients);
      const nextCode = parseNextPatientCode(existingCodes.map((r) => r.patientCode));

      const [row] = await tx
        .insert(patients)
        .values({
          patientCode: nextCode,
          userId: user.id,
          name: data.name,
          city: data.city,
          age: data.age,
          dateOfBirth: data.dateOfBirth ?? null,
          gender: data.gender,
          phone: data.phone,
          email: user.email,
          address: data.address,
          emergencyContact: data.emergencyContact,
          heightM: data.heightM,
          weightKg: data.weightKg,
          bmi: vitals.bmi,
          bmiVerdict: vitals.verdict,
          allergies: data.allergies,
          conditions: data.conditions,
        })
        .returning();
      return row;
    });

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'PATIENT_SELF_REGISTERED',
      resourceType: 'patient',
      resourceId: created.patientCode,
    });

    res.status(201).json({ patient: created });
  } catch (err) {
    console.error('Patient self registration failed:', err);
    res.status(500).json({ error: 'Unable to create patient profile.' });
  }
});

clinicalRouter.patch('/patients/me', requireAuth, async (req: AuthRequest, res) => {
  const parsed = patientUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update.', issues: parsed.error.issues });
    return;
  }
  try {
    const user = req.authUser!;
    if (!user.patientProfileId) {
      res.status(404).json({ error: 'Patient profile not found.' });
      return;
    }
    const [existing] = await db.select().from(patients).where(eq(patients.id, user.patientProfileId)).limit(1);
    const heightM = parsed.data.heightM ?? existing.heightM;
    const weightKg = parsed.data.weightKg ?? existing.weightKg;
    const vitals = computePatientVitals(heightM, weightKg);

    const [updated] = await db
      .update(patients)
      .set({
        name: parsed.data.name ?? existing.name,
        city: parsed.data.city ?? existing.city,
        age: parsed.data.age ?? existing.age,
        dateOfBirth: parsed.data.dateOfBirth !== undefined ? parsed.data.dateOfBirth : existing.dateOfBirth,
        gender: parsed.data.gender ?? existing.gender,
        phone: parsed.data.phone ?? existing.phone,
        address: parsed.data.address ?? existing.address,
        emergencyContact: parsed.data.emergencyContact ?? existing.emergencyContact,
        heightM,
        weightKg,
        bmi: vitals.bmi,
        bmiVerdict: vitals.verdict,
        allergies: parsed.data.allergies ?? existing.allergies,
        conditions: parsed.data.conditions ?? existing.conditions,
        updatedAt: new Date(),
      })
      .where(eq(patients.id, existing.id))
      .returning();

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'PATIENT_PROFILE_UPDATED',
      resourceType: 'patient',
      resourceId: updated.patientCode,
    });

    res.json({ patient: updated });
  } catch (err) {
    console.error('Patient self update failed:', err);
    res.status(500).json({ error: 'Unable to update patient profile.' });
  }
});

// Patient Directory (Staff, Admin, Approved Doctor) — includes search + legacy sort (height, weight, bmi)
clinicalRouter.get(
  '/patients',
  requireAuth,
  rateLimit(60_000, 120),
  requireRole('admin', 'staff', 'doctor'),
  async (req: AuthRequest, res) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const sortBy = req.query.sort_by;
      const order = req.query.order === 'desc' ? 'desc' : 'asc';

      const conditions = [eq(patients.isActive, true)];
      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          or(
            ilike(patients.name, pattern),
            ilike(patients.patientCode, pattern),
            ilike(patients.phone, pattern),
            ilike(patients.city, pattern),
          )!,
        );
      }

      let rows = await db
        .select()
        .from(patients)
        .where(and(...conditions))
        .orderBy(asc(patients.patientCode));

      // Only approved & active doctors may browse shared hospital patient EHR profiles
      if (req.authUser!.role === 'doctor') {
        if (req.authUser!.doctorStatus !== 'approved' || !req.authUser!.doctorIsActive) {
          res.status(403).json({
            error: 'Your doctor profile must be approved and active before accessing patient records.',
          });
          return;
        }
      }

      if (sortBy === 'height' || sortBy === 'weight' || sortBy === 'bmi') {
        rows = sortPatients(rows, sortBy, order);
      }

      res.json({ patients: rows });
    } catch (err) {
      console.error('Error listing patients:', err);
      res.status(500).json({ error: 'Unable to load patients.' });
    }
  },
);

clinicalRouter.post(
  '/patients',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'staff' && !user.staffCanManagePatients) {
      res.status(403).json({ error: 'Your staff account does not have patient registration permission.' });
      return;
    }

    const parsed = patientCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid patient details.', issues: parsed.error.issues });
      return;
    }

    try {
      const data = parsed.data;
      const vitals = computePatientVitals(data.heightM, data.weightKg);

      const created = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(7001)`);
        const existingCodes = await tx.select({ patientCode: patients.patientCode }).from(patients);
        const nextCode = parseNextPatientCode(existingCodes.map((r) => r.patientCode));

        const [row] = await tx
          .insert(patients)
          .values({
            patientCode: nextCode,
            name: data.name,
            city: data.city,
            age: data.age,
            dateOfBirth: data.dateOfBirth ?? null,
            gender: data.gender,
            phone: data.phone,
            email: data.email,
            address: data.address,
            emergencyContact: data.emergencyContact,
            heightM: data.heightM,
            weightKg: data.weightKg,
            bmi: vitals.bmi,
            bmiVerdict: vitals.verdict,
            allergies: data.allergies,
            conditions: data.conditions,
          })
          .returning();
        return row;
      });

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PATIENT_CREATED',
        resourceType: 'patient',
        resourceId: created.patientCode,
        metadata: { bmi: created.bmi, verdict: created.bmiVerdict },
      });

      res.status(201).json({ patient: created });
    } catch (err) {
      console.error('Patient creation failed:', err);
      res.status(500).json({ error: 'Unable to register patient.' });
    }
  },
);

clinicalRouter.patch(
  '/patients/:id',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'staff' && !user.staffCanManagePatients) {
      res.status(403).json({ error: 'Your staff account does not have patient update permission.' });
      return;
    }

    const patientId = Number(req.params.id);
    if (!Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid patient ID.' });
      return;
    }

    const parsed = patientUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid patient update.', issues: parsed.error.issues });
      return;
    }

    try {
      const [existing] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Patient not found.' });
        return;
      }

      const heightM = parsed.data.heightM ?? existing.heightM;
      const weightKg = parsed.data.weightKg ?? existing.weightKg;
      const vitals = computePatientVitals(heightM, weightKg);

      const [updated] = await db
        .update(patients)
        .set({
          name: parsed.data.name ?? existing.name,
          city: parsed.data.city ?? existing.city,
          age: parsed.data.age ?? existing.age,
          gender: parsed.data.gender ?? existing.gender,
          phone: parsed.data.phone ?? existing.phone,
          email: parsed.data.email ?? existing.email,
          address: parsed.data.address ?? existing.address,
          emergencyContact: parsed.data.emergencyContact ?? existing.emergencyContact,
          heightM,
          weightKg,
          bmi: vitals.bmi,
          bmiVerdict: vitals.verdict,
          allergies: parsed.data.allergies ?? existing.allergies,
          conditions: parsed.data.conditions ?? existing.conditions,
          updatedAt: new Date(),
        })
        .where(eq(patients.id, patientId))
        .returning();

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PATIENT_UPDATED',
        resourceType: 'patient',
        resourceId: updated.patientCode,
        metadata: { bmi: updated.bmi, verdict: updated.bmiVerdict },
      });

      res.json({ patient: updated });
    } catch (err) {
      console.error('Patient update failed:', err);
      res.status(500).json({ error: 'Unable to update patient record.' });
    }
  },
);

// Appointments (role-scoped + transaction-safe conflict prevention)
clinicalRouter.get('/appointments', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const dateFilter = typeof req.query.date === 'string' ? req.query.date : '';

    const conditions = [];
    if (user.role === 'patient') {
      if (!user.patientProfileId) {
        res.json({ appointments: [] });
        return;
      }
      conditions.push(eq(appointments.patientId, user.patientProfileId));
    } else if (user.role === 'doctor') {
      if (!user.doctorProfileId || !(user.doctorStatus === 'approved' && user.doctorIsActive)) {
        res.status(403).json({ error: 'Doctor profile is not approved for clinical appointments.' });
        return;
      }
      conditions.push(eq(appointments.doctorId, user.doctorProfileId));
    } else if (user.role === 'staff' && !isStaffApproved(user)) {
      res.status(403).json({ error: 'Your nurse/staff account is awaiting administrator approval.' });
      return;
    }

    if (statusFilter) {
      conditions.push(eq(appointments.status, statusFilter as AppointmentStatus));
    }
    if (dateFilter && isValidDateYyyyMmDd(dateFilter)) {
      conditions.push(eq(appointments.appointmentDate, dateFilter));
    }

    const rows = await db
      .select({
        id: appointments.id,
        appointmentCode: appointments.appointmentCode,
        patientId: appointments.patientId,
        patientCode: patients.patientCode,
        patientName: patients.name,
        patientAge: patients.age,
        patientGender: patients.gender,
        patientBmi: patients.bmi,
        patientBmiVerdict: patients.bmiVerdict,
        doctorId: appointments.doctorId,
        doctorName: doctors.fullName,
        doctorSpecialty: doctors.specialty,
        departmentId: appointments.departmentId,
        departmentName: departments.name,
        appointmentDate: appointments.appointmentDate,
        startTime: appointments.startTime,
        endTime: appointments.endTime,
        reason: appointments.reason,
        status: appointments.status,
        notes: appointments.notes,
        createdAt: appointments.createdAt,
      })
      .from(appointments)
      .innerJoin(patients, eq(appointments.patientId, patients.id))
      .innerJoin(doctors, eq(appointments.doctorId, doctors.id))
      .innerJoin(departments, eq(appointments.departmentId, departments.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(appointments.appointmentDate), asc(appointments.startTime));

    res.json({ appointments: rows });
  } catch (err) {
    console.error('Error listing appointments:', err);
    res.status(500).json({ error: 'Unable to load appointments.' });
  }
});

clinicalRouter.post('/appointments', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  const parsed = appointmentCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid appointment request.', issues: parsed.error.issues });
    return;
  }

  let targetPatientId = parsed.data.patientId;
  if (user.role === 'patient') {
    if (!user.patientProfileId) {
      res.status(400).json({ error: 'Please complete your patient profile before booking an appointment.' });
      return;
    }
    targetPatientId = user.patientProfileId;
  } else if (user.role === 'staff' && !user.staffCanManageAppointments) {
    res.status(403).json({ error: 'Your staff account cannot create appointments.' });
    return;
  } else if (user.role === 'doctor') {
    res.status(403).json({ error: 'Use reception or patient portal to book appointments.' });
    return;
  }

  if (!targetPatientId) {
    res.status(400).json({ error: 'Patient selection is required.' });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      // Serialize concurrent bookings for the same doctor + date inside Postgres
      const lockKey = `${parsed.data.doctorId}:${parsed.data.appointmentDate}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

      const [doc] = await tx
        .select()
        .from(doctors)
        .where(eq(doctors.id, parsed.data.doctorId))
        .limit(1);
      if (!doc || doc.status !== 'approved' || !doc.isActive) {
        return { error: 'Selected doctor is not currently active.', status: 400 as const };
      }

      const [pat] = await tx
        .select()
        .from(patients)
        .where(eq(patients.id, targetPatientId!))
        .limit(1);
      if (!pat || !pat.isActive) {
        return { error: 'Patient record not found.', status: 404 as const };
      }

      const [leaveRow] = await tx
        .select()
        .from(doctorLeave)
        .where(
          and(
            eq(doctorLeave.doctorId, doc.id),
            eq(doctorLeave.leaveDate, parsed.data.appointmentDate),
          ),
        )
        .limit(1);
      if (leaveRow) {
        return { error: 'Doctor is unavailable on the selected date.', status: 409 as const };
      }

      const dow = dayOfWeekUtc(parsed.data.appointmentDate);
      const [schedule] = await tx
        .select()
        .from(doctorSchedules)
        .where(
          and(
            eq(doctorSchedules.doctorId, doc.id),
            eq(doctorSchedules.dayOfWeek, dow),
            eq(doctorSchedules.isActive, true),
          ),
        )
        .limit(1);

      if (!schedule) {
        return { error: 'Doctor has no working schedule on the selected day.', status: 409 as const };
      }

      const existingBookings = await tx
        .select({
          startTime: appointments.startTime,
          endTime: appointments.endTime,
          status: appointments.status,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.doctorId, doc.id),
            eq(appointments.appointmentDate, parsed.data.appointmentDate),
          ),
        );

      const slots = generateAvailableSlots(schedule, existingBookings, {
        isDoctorActive: true,
        isOnLeave: false,
      });
      const matchingSlot = slots.find((s) => s.startTime === parsed.data.startTime);
      if (!matchingSlot) {
        return { error: 'Selected time slot is outside the doctor schedule or during a break.', status: 400 as const };
      }
      if (!matchingSlot.available) {
        return { error: 'This time slot was just booked. Please select another slot.', status: 409 as const };
      }

      const countRes = await tx.select({ count: sql<number>`count(*)::int` }).from(appointments);
      const nextCode = formatSequentialCode('APT-', (countRes[0]?.count ?? 0) + 1, 4);

      const initialStatus: AppointmentStatus =
        user.role === 'staff' || user.role === 'admin' ? 'confirmed' : 'requested';

      const [created] = await tx
        .insert(appointments)
        .values({
          appointmentCode: nextCode,
          patientId: pat.id,
          doctorId: doc.id,
          departmentId: doc.departmentId,
          appointmentDate: parsed.data.appointmentDate,
          startTime: matchingSlot.startTime,
          endTime: matchingSlot.endTime,
          reason: parsed.data.reason,
          status: initialStatus,
          createdByUserId: user.id,
        })
        .returning();

      return { appointment: created, status: 201 as const };
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'APPOINTMENT_CREATED',
      resourceType: 'appointment',
      resourceId: result.appointment.appointmentCode,
      metadata: {
        doctorId: result.appointment.doctorId,
        date: result.appointment.appointmentDate,
        startTime: result.appointment.startTime,
      },
    });

    res.status(201).json({ appointment: result.appointment });
  } catch (err) {
    console.error('Appointment creation failed:', err);
    res.status(500).json({ error: 'Unable to book appointment.' });
  }
});

clinicalRouter.patch('/appointments/:id', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  const appointmentId = Number(req.params.id);
  const schema = z.object({
    status: z.enum([
      'requested',
      'pending_confirmation',
      'confirmed',
      'checked_in',
      'in_consultation',
      'completed',
      'cancelled',
      'rejected',
      'no_show',
    ]),
    notes: z.string().trim().max(500).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isInteger(appointmentId) || appointmentId <= 0) {
    res.status(400).json({ error: 'Invalid appointment status update.' });
    return;
  }

  try {
    const [existing] = await db.select().from(appointments).where(eq(appointments.id, appointmentId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }

    // Enforce record-level permissions
    if (user.role === 'patient') {
      if (existing.patientId !== user.patientProfileId || parsed.data.status !== 'cancelled') {
        res.status(403).json({ error: 'Patients may only cancel their own appointments.' });
        return;
      }
    } else if (user.role === 'doctor') {
      if (existing.doctorId !== user.doctorProfileId || !(user.doctorStatus === 'approved' && user.doctorIsActive)) {
        res.status(403).json({ error: 'You may only manage your assigned appointments.' });
        return;
      }
    } else if (user.role === 'staff' && !user.staffCanManageAppointments) {
      res.status(403).json({ error: 'You do not have appointment management permission.' });
      return;
    }

    if (!canTransitionAppointmentStatus(existing.status, parsed.data.status)) {
      res.status(409).json({
        error: `Cannot transition appointment from "${existing.status}" to "${parsed.data.status}".`,
      });
      return;
    }

    const [updated] = await db
      .update(appointments)
      .set({
        status: parsed.data.status,
        notes: parsed.data.notes ?? existing.notes,
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, appointmentId))
      .returning();

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'APPOINTMENT_STATUS_UPDATED',
      resourceType: 'appointment',
      resourceId: updated.appointmentCode,
      metadata: { from: existing.status, to: updated.status },
    });

    res.json({ appointment: updated });
  } catch (err) {
    console.error('Appointment update error:', err);
    res.status(500).json({ error: 'Unable to update appointment status.' });
  }
});

// Consultations & Amendments
clinicalRouter.get('/consultations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const conditions = [];
    if (user.role === 'patient') {
      if (!user.patientProfileId) {
        res.json({ consultations: [] });
        return;
      }
      conditions.push(eq(consultations.patientId, user.patientProfileId));
    } else if (user.role === 'doctor') {
      if (!user.doctorProfileId || !(user.doctorStatus === 'approved' && user.doctorIsActive)) {
        res.status(403).json({ error: 'Doctor profile is not approved.' });
        return;
      }
      conditions.push(eq(consultations.doctorId, user.doctorProfileId));
    } else if (user.role === 'staff') {
      res.status(403).json({ error: 'Detailed clinical notes are restricted to physicians, administrators, and the patient.' });
      return;
    }

    const rows = await db
      .select({
        id: consultations.id,
        appointmentId: consultations.appointmentId,
        appointmentCode: appointments.appointmentCode,
        patientId: consultations.patientId,
        patientCode: patients.patientCode,
        patientName: patients.name,
        doctorId: consultations.doctorId,
        doctorName: doctors.fullName,
        consultationDate: consultations.consultationDate,
        clinicalNotes: consultations.clinicalNotes,
        diagnosis: consultations.diagnosis,
        treatmentPlan: consultations.treatmentPlan,
        followUpRecommendation: consultations.followUpRecommendation,
        followUpDate: consultations.followUpDate,
        status: consultations.status,
        completedAt: consultations.completedAt,
      })
      .from(consultations)
      .innerJoin(appointments, eq(consultations.appointmentId, appointments.id))
      .innerJoin(patients, eq(consultations.patientId, patients.id))
      .innerJoin(doctors, eq(consultations.doctorId, doctors.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(consultations.consultationDate));

    res.json({ consultations: rows });
  } catch (err) {
    console.error('Error loading consultations:', err);
    res.status(500).json({ error: 'Unable to load consultations.' });
  }
});

clinicalRouter.post('/consultations', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  const schema = z.object({
    appointmentId: z.number().int().positive(),
    clinicalNotes: z.string().trim().min(1).max(3000),
    diagnosis: z.string().trim().min(1).max(500),
    treatmentPlan: z.string().trim().max(2000).optional().default(''),
    followUpRecommendation: z.string().trim().max(500).optional().default(''),
    followUpDate: z.string().optional().nullable(),
    complete: z.boolean().optional().default(false),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid consultation details.', issues: parsed.error.issues });
    return;
  }

  try {
    const user = req.authUser!;
    const [apt] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.id, parsed.data.appointmentId))
      .limit(1);

    if (!apt || apt.doctorId !== user.doctorProfileId) {
      res.status(403).json({ error: 'Appointment is not assigned to your doctor profile.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(consultations)
      .where(eq(consultations.appointmentId, apt.id))
      .limit(1);

    if (existing && existing.status === 'completed') {
      res.status(409).json({
        error: 'Completed consultations cannot be overwritten. Add a traceable amendment instead.',
      });
      return;
    }

    const saved = await db.transaction(async (tx) => {
      let row;
      if (existing) {
        [row] = await tx
          .update(consultations)
          .set({
            clinicalNotes: parsed.data.clinicalNotes,
            diagnosis: parsed.data.diagnosis,
            treatmentPlan: parsed.data.treatmentPlan,
            followUpRecommendation: parsed.data.followUpRecommendation,
            followUpDate: parsed.data.followUpDate ?? null,
            status: parsed.data.complete ? 'completed' : 'draft',
            completedAt: parsed.data.complete ? new Date() : null,
            updatedAt: new Date(),
          })
          .where(eq(consultations.id, existing.id))
          .returning();
      } else {
        [row] = await tx
          .insert(consultations)
          .values({
            appointmentId: apt.id,
            patientId: apt.patientId,
            doctorId: apt.doctorId,
            consultationDate: new Date().toISOString().slice(0, 10),
            clinicalNotes: parsed.data.clinicalNotes,
            diagnosis: parsed.data.diagnosis,
            treatmentPlan: parsed.data.treatmentPlan,
            followUpRecommendation: parsed.data.followUpRecommendation,
            followUpDate: parsed.data.followUpDate ?? null,
            status: parsed.data.complete ? 'completed' : 'draft',
            completedAt: parsed.data.complete ? new Date() : null,
          })
          .returning();
      }

      if (parsed.data.complete) {
        await tx
          .update(appointments)
          .set({ status: 'completed', updatedAt: new Date() })
          .where(eq(appointments.id, apt.id));
      } else if (apt.status === 'confirmed' || apt.status === 'checked_in') {
        await tx
          .update(appointments)
          .set({ status: 'in_consultation', updatedAt: new Date() })
          .where(eq(appointments.id, apt.id));
      }
      return row;
    });

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: parsed.data.complete ? 'CONSULTATION_COMPLETED' : 'CONSULTATION_SAVED',
      resourceType: 'consultation',
      resourceId: saved.id,
    });

    res.status(201).json({ consultation: saved });
  } catch (err) {
    console.error('Consultation save failed:', err);
    res.status(500).json({ error: 'Unable to save consultation record.' });
  }
});

clinicalRouter.post(
  '/consultations/:id/amendments',
  requireAuth,
  requireRole('doctor'),
  async (req: AuthRequest, res) => {
    const consultationId = Number(req.params.id);
    const schema = z.object({
      reason: z.string().trim().min(3).max(300),
      amendmentNote: z.string().trim().min(3).max(1500),
      newDiagnosis: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(consultationId) || consultationId <= 0) {
      res.status(400).json({ error: 'Valid amendment reason and note are required.' });
      return;
    }

    try {
      const user = req.authUser!;
      const [cons] = await db
        .select()
        .from(consultations)
        .where(eq(consultations.id, consultationId))
        .limit(1);
      if (!cons || cons.doctorId !== user.doctorProfileId) {
        res.status(403).json({ error: 'You may only amend your own consultation records.' });
        return;
      }

      const [amendment] = await db
        .insert(consultationAmendments)
        .values({
          consultationId: cons.id,
          amendedByUserId: user.id,
          reason: parsed.data.reason,
          amendmentNote: parsed.data.amendmentNote,
          previousDiagnosis: cons.diagnosis,
          newDiagnosis: parsed.data.newDiagnosis ?? cons.diagnosis,
        })
        .returning();

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'CONSULTATION_AMENDED',
        resourceType: 'consultation',
        resourceId: cons.id,
      });

      res.status(201).json({ amendment });
    } catch (err) {
      console.error('Amendment error:', err);
      res.status(500).json({ error: 'Unable to record consultation amendment.' });
    }
  },
);

// Prescriptions & Authorized PDF Streaming
clinicalRouter.get('/prescriptions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    const conditions = [];
    if (user.role === 'patient') {
      if (!user.patientProfileId) {
        res.json({ prescriptions: [] });
        return;
      }
      conditions.push(eq(prescriptions.patientId, user.patientProfileId));
    } else if (user.role === 'doctor') {
      if (!user.doctorProfileId || !(user.doctorStatus === 'approved' && user.doctorIsActive)) {
        res.status(403).json({ error: 'Doctor profile is not approved.' });
        return;
      }
      conditions.push(eq(prescriptions.doctorId, user.doctorProfileId));
    } else if (user.role === 'staff' && !isStaffApproved(user)) {
      res.status(403).json({ error: 'Your nurse/staff account is awaiting administrator approval.' });
      return;
    }

    const rows = await db
      .select({
        id: prescriptions.id,
        prescriptionCode: prescriptions.prescriptionCode,
        consultationId: prescriptions.consultationId,
        patientId: prescriptions.patientId,
        patientCode: patients.patientCode,
        patientName: patients.name,
        doctorId: prescriptions.doctorId,
        doctorName: doctors.fullName,
        doctorQualifications: doctors.qualifications,
        issuedDate: prescriptions.issuedDate,
        generalInstructions: prescriptions.generalInstructions,
        followUpDate: prescriptions.followUpDate,
      })
      .from(prescriptions)
      .innerJoin(patients, eq(prescriptions.patientId, patients.id))
      .innerJoin(doctors, eq(prescriptions.doctorId, doctors.id))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(prescriptions.issuedDate), desc(prescriptions.id));

    const allItems = await db.select().from(prescriptionItems);
    const itemsByRx = new Map<number, typeof allItems>();
    for (const item of allItems) {
      const list = itemsByRx.get(item.prescriptionId) ?? [];
      list.push(item);
      itemsByRx.set(item.prescriptionId, list);
    }

    res.json({
      prescriptions: rows.map((r) => ({ ...r, items: itemsByRx.get(r.id) ?? [] })),
    });
  } catch (err) {
    console.error('Error loading prescriptions:', err);
    res.status(500).json({ error: 'Unable to load prescriptions.' });
  }
});

clinicalRouter.post('/prescriptions', requireAuth, requireRole('doctor'), async (req: AuthRequest, res) => {
  const schema = z.object({
    consultationId: z.number().int().positive(),
    generalInstructions: z.string().trim().max(1000).optional().default(''),
    followUpDate: z.string().optional().nullable(),
    items: z
      .array(
        z.object({
          medicineName: z.string().trim().min(1).max(160),
          dosage: z.string().trim().min(1).max(80),
          frequency: z.string().trim().min(1).max(80),
          duration: z.string().trim().min(1).max(80),
          quantity: z.number().int().min(1).max(500).default(1),
          instructions: z.string().trim().max(300).optional().default(''),
        }),
      )
      .min(1),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Prescription requires at least one medicine.', issues: parsed.error.issues });
    return;
  }

  try {
    const user = req.authUser!;
    const [cons] = await db
      .select()
      .from(consultations)
      .where(eq(consultations.id, parsed.data.consultationId))
      .limit(1);

    if (!cons || cons.doctorId !== user.doctorProfileId) {
      res.status(403).json({ error: 'You may only prescribe for your own consultations.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const countRes = await tx.select({ count: sql<number>`count(*)::int` }).from(prescriptions);
      const rxCode = formatSequentialCode('RX-', (countRes[0]?.count ?? 0) + 1, 4);

      const [rx] = await tx
        .insert(prescriptions)
        .values({
          prescriptionCode: rxCode,
          consultationId: cons.id,
          patientId: cons.patientId,
          doctorId: cons.doctorId,
          issuedDate: new Date().toISOString().slice(0, 10),
          generalInstructions: parsed.data.generalInstructions,
          followUpDate: parsed.data.followUpDate ?? cons.followUpDate ?? null,
        })
        .returning();

      const items = await tx
        .insert(prescriptionItems)
        .values(
          parsed.data.items.map((item) => ({
            prescriptionId: rx.id,
            medicineName: item.medicineName,
            dosage: item.dosage,
            frequency: item.frequency,
            duration: item.duration,
            quantity: item.quantity,
            instructions: item.instructions,
          })),
        )
        .returning();

      return { ...rx, items };
    });

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'PRESCRIPTION_CREATED',
      resourceType: 'prescription',
      resourceId: created.prescriptionCode,
      metadata: { itemCount: created.items.length },
    });

    res.status(201).json({ prescription: created });
  } catch (err) {
    console.error('Prescription creation error:', err);
    res.status(500).json({ error: 'Unable to create prescription.' });
  }
});

clinicalRouter.get('/prescriptions/:id/pdf', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rxId = Number(req.params.id);
    if (!Number.isInteger(rxId) || rxId <= 0) {
      res.status(400).json({ error: 'Invalid prescription identifier.' });
      return;
    }

    const [rxRow] = await db
      .select({
        id: prescriptions.id,
        prescriptionCode: prescriptions.prescriptionCode,
        patientId: prescriptions.patientId,
        doctorId: prescriptions.doctorId,
        issuedDate: prescriptions.issuedDate,
        generalInstructions: prescriptions.generalInstructions,
        followUpDate: prescriptions.followUpDate,
        patientCode: patients.patientCode,
        patientName: patients.name,
        patientAge: patients.age,
        patientGender: patients.gender,
        doctorName: doctors.fullName,
        doctorQualifications: doctors.qualifications,
        doctorRegNumber: doctors.registrationNumber,
        doctorCouncil: doctors.registrationCouncil,
        diagnosis: consultations.diagnosis,
      })
      .from(prescriptions)
      .innerJoin(patients, eq(prescriptions.patientId, patients.id))
      .innerJoin(doctors, eq(prescriptions.doctorId, doctors.id))
      .innerJoin(consultations, eq(prescriptions.consultationId, consultations.id))
      .where(eq(prescriptions.id, rxId))
      .limit(1);

    if (!rxRow) {
      res.status(404).json({ error: 'Prescription not found.' });
      return;
    }

    const user = req.authUser!;
    const allowed =
      user.role === 'admin' ||
      (user.role === 'staff' && isStaffApproved(user)) ||
      (user.role === 'doctor' && user.doctorProfileId === rxRow.doctorId) ||
      (user.role === 'patient' && user.patientProfileId === rxRow.patientId);

    if (!allowed) {
      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PRESCRIPTION_PDF_ACCESS_DENIED',
        resourceType: 'prescription',
        resourceId: rxRow.prescriptionCode,
        status: 'denied',
      });
      res.status(403).json({ error: 'You are not authorized to download this prescription.' });
      return;
    }

    const items = await db
      .select()
      .from(prescriptionItems)
      .where(eq(prescriptionItems.prescriptionId, rxId));
    const [settings] = await db.select().from(hospitalSettings).limit(1);

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'PRESCRIPTION_PDF_DOWNLOADED',
      resourceType: 'prescription',
      resourceId: rxRow.prescriptionCode,
    });

    streamPrescriptionPdf(res, {
      hospitalName: settings?.hospitalName ?? 'Vijayalaxmi Hospital',
      hospitalAddress: settings?.address ?? '',
      hospitalPhone: settings?.phonePrimary ?? '',
      hospitalEmail: settings?.email ?? '',
      prescriptionCode: rxRow.prescriptionCode,
      issuedDate: rxRow.issuedDate,
      doctorName: rxRow.doctorName,
      doctorQualifications: rxRow.doctorQualifications,
      doctorRegNumber: rxRow.doctorRegNumber,
      doctorCouncil: rxRow.doctorCouncil,
      patientCode: rxRow.patientCode,
      patientName: rxRow.patientName,
      patientAge: rxRow.patientAge,
      patientGender: rxRow.patientGender,
      diagnosis: rxRow.diagnosis,
      generalInstructions: rxRow.generalInstructions,
      followUpDate: rxRow.followUpDate,
      items,
    });
  } catch (err) {
    console.error('Prescription PDF error:', err);
    res.status(500).json({ error: 'Unable to generate prescription PDF.' });
  }
});

// Patient Medical Summary PDF (authorized for patient self, admin, staff, or assigned doctor)
clinicalRouter.get('/patients/:id/summary/pdf', requireAuth, async (req: AuthRequest, res) => {
  const patientId = Number(req.params.id);
  if (!Number.isInteger(patientId) || patientId <= 0) {
    res.status(400).json({ error: 'Invalid patient identifier.' });
    return;
  }

  try {
    const user = req.authUser!;
    let allowed =
      user.role === 'admin' ||
      (user.role === 'staff' && user.staffCanManagePatients) ||
      (user.role === 'patient' && user.patientProfileId === patientId);

    if (!allowed && user.role === 'doctor' && user.doctorProfileId && user.doctorStatus === 'approved' && user.doctorIsActive) {
      const assigned = await db
        .select({ id: appointments.id })
        .from(appointments)
        .where(and(eq(appointments.doctorId, user.doctorProfileId), eq(appointments.patientId, patientId)))
        .limit(1);
      allowed = Boolean(assigned[0]);
    }

    if (!allowed) {
      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PATIENT_SUMMARY_PDF_DENIED',
        resourceType: 'patient',
        resourceId: patientId,
        status: 'denied',
      });
      res.status(403).json({ error: 'You are not authorized to download this patient summary.' });
      return;
    }

    const [pat] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!pat) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }

    const [consRows, rxRows, allRxItems, settingsRows] = await Promise.all([
      db
        .select({
          consultationDate: consultations.consultationDate,
          doctorName: doctors.fullName,
          diagnosis: consultations.diagnosis,
          treatmentPlan: consultations.treatmentPlan,
          followUpDate: consultations.followUpDate,
        })
        .from(consultations)
        .innerJoin(doctors, eq(consultations.doctorId, doctors.id))
        .where(eq(consultations.patientId, patientId))
        .orderBy(desc(consultations.consultationDate)),
      db
        .select({
          id: prescriptions.id,
          prescriptionCode: prescriptions.prescriptionCode,
          issuedDate: prescriptions.issuedDate,
          doctorName: doctors.fullName,
        })
        .from(prescriptions)
        .innerJoin(doctors, eq(prescriptions.doctorId, doctors.id))
        .where(eq(prescriptions.patientId, patientId))
        .orderBy(desc(prescriptions.issuedDate)),
      db.select().from(prescriptionItems),
      db.select().from(hospitalSettings).limit(1),
    ]);

    const itemsByRx = new Map<number, string[]>();
    for (const item of allRxItems) {
      const list = itemsByRx.get(item.prescriptionId) ?? [];
      list.push(`${item.medicineName} ${item.dosage} (${item.frequency}, ${item.duration})`);
      itemsByRx.set(item.prescriptionId, list);
    }

    const settings = settingsRows[0];
    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'PATIENT_SUMMARY_PDF_DOWNLOADED',
      resourceType: 'patient',
      resourceId: pat.patientCode,
    });

    streamPatientSummaryPdf(res, {
      hospitalName: settings?.hospitalName ?? 'Vijayalaxmi Hospital',
      hospitalAddress: settings?.address ?? '',
      hospitalPhone: settings?.phonePrimary ?? '',
      hospitalEmail: settings?.email ?? '',
      generatedDate: new Date().toISOString().slice(0, 10),
      patientCode: pat.patientCode,
      name: pat.name,
      age: pat.age,
      gender: pat.gender,
      city: pat.city,
      phone: pat.phone,
      heightM: pat.heightM,
      weightKg: pat.weightKg,
      bmi: pat.bmi,
      bmiVerdict: pat.bmiVerdict,
      allergies: pat.allergies,
      conditions: pat.conditions,
      consultations:
        user.role === 'staff'
          ? []
          : consRows,
      prescriptions: rxRows.map((rx) => ({
        prescriptionCode: rx.prescriptionCode,
        issuedDate: rx.issuedDate,
        doctorName: rx.doctorName,
        medicines:
          user.role === 'staff'
            ? 'Authorized clinical copy only'
            : (itemsByRx.get(rx.id) ?? []).join('; ') || 'See full prescription',
      })),
    });
  } catch (err) {
    console.error('Patient summary PDF error:', err);
    res.status(500).json({ error: 'Unable to generate patient summary PDF.' });
  }
});
