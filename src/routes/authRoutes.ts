import { Router } from 'express';
import { z } from 'zod';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import crypto from 'node:crypto';
import { db } from '../db/index.ts';
import {
  users,
  userSessions,
  passwordResetTokens,
  patients,
  doctors,
  doctorApplicationHistory,
  doctorSchedules,
  staffProfiles,
  departments,
} from '../db/schema.ts';
import {
  hashPassword,
  verifyPassword,
  generateOpaqueToken,
  hashOpaqueToken,
  calculateAgeFromDob,
} from '../lib/authCrypto.ts';
import {
  computePatientVitals,
  parseNextPatientCode,
  isValidDateYyyyMmDd,
} from '../lib/hospitalRules.ts';
import {
  buildUserContext,
  rateLimit,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import { recordAudit } from '../services/auditService.ts';

export const authRouter = Router();

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes

const isDevDemoEnabled =
  process.env['NODE_ENV'] === 'development' &&
  process.env['ENABLE_DEMO_ACCOUNTS'] === 'true';

// Demo test accounts used strictly in development/testing mode.
const DEV_DEMO_DEFINITIONS = [
  {
    role: 'admin' as const,
    label: 'Admin',
    subtitle: 'Full hospital governance & approvals',
    fullName: 'Hospital Administrator (Demo)',
    email: 'admin.demo@vijayalaxmi.local',
    password: process.env['DEMO_ADMIN_PASSWORD'] || 'Admin@Demo2026',
    phone: '9800000901',
  },
  {
    role: 'doctor' as const,
    label: 'Doctor',
    subtitle: 'Consultations, prescriptions & schedule',
    fullName: 'Dr. Kavita Rao (Demo)',
    email: 'doctor.demo@vijayalaxmi.local',
    password: process.env['DEMO_DOCTOR_PASSWORD'] || 'Doctor@Demo2026',
    phone: '9800000902',
  },
  {
    role: 'staff' as const,
    label: 'Nurse',
    subtitle: 'Triage, check-in, vitals & billing desk',
    fullName: 'Nurse Priya Deshpande (Demo)',
    email: 'nurse.demo@vijayalaxmi.local',
    password: process.env['DEMO_NURSE_PASSWORD'] || 'Nurse@Demo2026',
    phone: '9800000903',
  },
  {
    role: 'patient' as const,
    label: 'Patient',
    subtitle: 'Book visits, BMI & printable PDFs',
    fullName: 'Aarav Sharma (Demo)',
    email: 'patient.demo@vijayalaxmi.local',
    password: process.env['DEMO_PATIENT_PASSWORD'] || 'Patient@Demo2026',
    phone: '9800000904',
  },
];

let demoSeededPromise: Promise<void> | null = null;

async function ensureDevDemoAccounts(): Promise<void> {
  if (!isDevDemoEnabled) return;
  if (demoSeededPromise) return demoSeededPromise;

  demoSeededPromise = (async () => {
    try {
      const [firstDept] = await db.select().from(departments).limit(1);
      const deptId = firstDept?.id ?? null;

      for (const demo of DEV_DEMO_DEFINITIONS) {
        const [existing] = await db
          .select()
          .from(users)
          .where(eq(users.email, demo.email))
          .limit(1);

        let userRow = existing;
        if (!userRow) {
          const [inserted] = await db
            .insert(users)
            .values({
              uid: `local-${crypto.randomUUID()}`,
              email: demo.email,
              fullName: demo.fullName,
              phone: demo.phone,
              passwordHash: hashPassword(demo.password),
              role: demo.role,
              isActive: true,
            })
            .onConflictDoNothing()
            .returning();
          if (inserted) {
            userRow = inserted;
          } else {
            const [refetched] = await db
              .select()
              .from(users)
              .where(eq(users.email, demo.email))
              .limit(1);
            userRow = refetched;
          }
        } else if (!userRow.passwordHash) {
          const [updated] = await db
            .update(users)
            .set({ passwordHash: hashPassword(demo.password), isActive: true, updatedAt: new Date() })
            .where(eq(users.id, userRow.id))
            .returning();
          userRow = updated;
        }

        if (!userRow) continue;

        if (demo.role === 'doctor' && deptId) {
          const [docExists] = await db
            .select()
            .from(doctors)
            .where(eq(doctors.email, demo.email))
            .limit(1);
          if (!docExists) {
            const [createdDoc] = await db
              .insert(doctors)
              .values({
                userId: userRow.id,
                departmentId: deptId,
                fullName: 'Dr. Kavita Rao',
                email: demo.email,
                phone: demo.phone,
                gender: 'female',
                specialty: 'General Medicine',
                qualifications: 'MBBS, MD (Internal Medicine)',
                degrees: 'MBBS, MD',
                registrationNumber: 'DEMO-MED-9001',
                registrationCouncil: 'State Medical Council (Demo)',
                experienceYears: 11,
                biography: 'Demo physician account for previewing consultations, prescriptions, and schedules.',
                languages: 'English, Hindi, Marathi',
                consultationFee: '550.00',
                status: 'approved',
                isActive: true,
                reviewNote: 'Pre-approved development demo physician.',
              })
              .onConflictDoNothing()
              .returning();
            if (createdDoc) {
              for (const dayOfWeek of [1, 2, 3, 4, 5, 6]) {
                await db
                  .insert(doctorSchedules)
                  .values({
                    doctorId: createdDoc.id,
                    dayOfWeek,
                    startTime: '09:00',
                    endTime: '17:00',
                    slotDurationMin: 30,
                    breakStart: '13:00',
                    breakEnd: '14:00',
                    isActive: true,
                  })
                  .onConflictDoNothing();
              }
            }
          }
        } else if (demo.role === 'staff') {
          const [staffExists] = await db
            .select()
            .from(staffProfiles)
            .where(eq(staffProfiles.userId, userRow.id))
            .limit(1);
          if (!staffExists) {
            await db
              .insert(staffProfiles)
              .values({
                userId: userRow.id,
                employeeCode: 'NURSE-DEMO-01',
                departmentId: deptId,
                designation: 'Senior Outpatient Nurse',
                approvalStatus: 'approved',
                canManagePatients: true,
                canManageAppointments: true,
                canManageBilling: true,
              })
              .onConflictDoNothing();
          }
        } else if (demo.role === 'patient') {
          const [patExists] = await db
            .select()
            .from(patients)
            .where(eq(patients.userId, userRow.id))
            .limit(1);
          if (!patExists) {
            const vitals = computePatientVitals(1.72, 68);
            await db.transaction(async (tx) => {
              await tx.execute(sql`SELECT pg_advisory_xact_lock(7001)`);
              const existingCodes = await tx.select({ patientCode: patients.patientCode }).from(patients);
              const nextCode = parseNextPatientCode(existingCodes.map((r) => r.patientCode));
              await tx
                .insert(patients)
                .values({
                  patientCode: nextCode,
                  userId: userRow!.id,
                  name: 'Aarav Sharma',
                  city: 'Pune',
                  age: 29,
                  dateOfBirth: '1997-04-12',
                  gender: 'male',
                  phone: demo.phone,
                  email: demo.email,
                  address: '14 Green Park Road, Pune',
                  emergencyContact: 'Sunita Sharma · 9800000999',
                  heightM: 1.72,
                  weightKg: 68,
                  bmi: vitals.bmi,
                  bmiVerdict: vitals.verdict,
                  allergies: 'None reported',
                  conditions: 'Annual preventive checkup',
                })
                .onConflictDoNothing();
            });
          }
        }
      }
    } catch (err) {
      demoSeededPromise = null;
      console.error('Demo account setup error:', err);
    }
  })();

  return demoSeededPromise;
}

async function createSessionToken(userId: number): Promise<string> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await db.insert(userSessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

async function loadProfilesForUser(userCtx: Awaited<ReturnType<typeof buildUserContext>>) {
  const [docRows, patRows, staffRows] = await Promise.all([
    userCtx.doctorProfileId
      ? db.select().from(doctors).where(eq(doctors.id, userCtx.doctorProfileId)).limit(1)
      : Promise.resolve([]),
    userCtx.patientProfileId
      ? db.select().from(patients).where(eq(patients.id, userCtx.patientProfileId)).limit(1)
      : Promise.resolve([]),
    userCtx.staffProfileId
      ? db.select().from(staffProfiles).where(eq(staffProfiles.id, userCtx.staffProfileId)).limit(1)
      : Promise.resolve([]),
  ]);
  return {
    doctorProfile: docRows[0] ?? null,
    patientProfile: patRows[0] ?? null,
    staffProfile: staffRows[0] ?? null,
  };
}

// Development-only demo account directory (disabled automatically in production)
authRouter.get('/auth/demo-accounts', async (_req, res) => {
  if (!isDevDemoEnabled) {
    res.json({ enabled: false, accounts: [] });
    return;
  }
  await ensureDevDemoAccounts();
  res.json({
    enabled: true,
    accounts: DEV_DEMO_DEFINITIONS.map((d) => ({
      role: d.role,
      label: d.label,
      subtitle: d.subtitle,
      email: d.email,
      password: d.password,
    })),
  });
});

// Email + Password Login
const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(200),
});

authRouter.post('/auth/login', rateLimit(60_000, 30), async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login details.' });
    return;
  }

  try {
    if (isDevDemoEnabled) {
      await ensureDevDemoAccounts();
    }

    const email = parsed.data.email.toLowerCase();
    const [userRow] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    if (!userRow || !verifyPassword(parsed.data.password, userRow.passwordHash)) {
      await recordAudit({
        actorEmail: email,
        actorRole: 'anonymous',
        action: 'LOGIN_FAILED',
        resourceType: 'auth',
        status: 'denied',
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (!userRow.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact the hospital administrator.' });
      return;
    }

    const token = await createSessionToken(userRow.id);
    const userCtx = await buildUserContext(userRow);
    const profiles = await loadProfilesForUser(userCtx);

    await recordAudit({
      actorUserId: userCtx.id,
      actorEmail: userCtx.email,
      actorRole: userCtx.role,
      action: 'LOGIN_SUCCESS',
      resourceType: 'auth',
      resourceId: userCtx.id,
    });

    res.json({ token, user: userCtx, ...profiles });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
  }
});

// Logout & revoke active session token
authRouter.post('/auth/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (req.sessionTokenHash) {
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(userSessions.tokenHash, req.sessionTokenHash));
    }
    await recordAudit({
      actorUserId: req.authUser!.id,
      actorEmail: req.authUser!.email,
      actorRole: req.authUser!.role,
      action: 'LOGOUT',
      resourceType: 'auth',
      resourceId: req.authUser!.id,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Unable to complete sign out.' });
  }
});

const strongPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .max(200);

// 1. Patient Public Registration (role strictly hardcoded to 'patient')
const patientRegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Valid email address is required.').max(160),
  phone: z.string().trim().min(7, 'Phone number is required.').max(30),
  dateOfBirth: z.string().refine(isValidDateYyyyMmDd, 'Valid date of birth is required.'),
  gender: z.enum(['male', 'female', 'others']),
  address: z.string().trim().min(4, 'Address is required.').max(300),
  city: z.string().trim().max(80).optional().default(''),
  heightM: z.number().positive().max(2.6).optional().default(1.7),
  weightKg: z.number().positive().max(400).optional().default(65),
  password: strongPassword,
});

authRouter.post('/auth/register/patient', rateLimit(60_000, 15), async (req, res) => {
  const parsed = patientRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details.' });
    return;
  }

  try {
    const data = parsed.data;
    const email = data.email.toLowerCase();
    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const age = calculateAgeFromDob(data.dateOfBirth);
    if (age < 1 || age > 119) {
      res.status(400).json({ error: 'Please enter a valid date of birth.' });
      return;
    }

    const vitals = computePatientVitals(data.heightM, data.weightKg);
    const derivedCity =
      data.city.trim() ||
      data.address.split(',').pop()?.trim().slice(0, 80) ||
      'Local';

    const created = await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7001)`);
      const [userRow] = await tx
        .insert(users)
        .values({
          uid: `local-${crypto.randomUUID()}`,
          email,
          fullName: data.fullName,
          phone: data.phone,
          passwordHash: hashPassword(data.password),
          role: 'patient', // Strictly hardcoded server-side
          isActive: true,
        })
        .returning();

      const existingCodes = await tx.select({ patientCode: patients.patientCode }).from(patients);
      const nextCode = parseNextPatientCode(existingCodes.map((r) => r.patientCode));

      const [patRow] = await tx
        .insert(patients)
        .values({
          patientCode: nextCode,
          userId: userRow.id,
          name: data.fullName,
          city: derivedCity,
          age,
          dateOfBirth: data.dateOfBirth,
          gender: data.gender,
          phone: data.phone,
          email,
          address: data.address,
          heightM: data.heightM,
          weightKg: data.weightKg,
          bmi: vitals.bmi,
          bmiVerdict: vitals.verdict,
        })
        .returning();

      return { userRow, patRow };
    });

    const token = await createSessionToken(created.userRow.id);
    const userCtx = await buildUserContext(created.userRow);

    await recordAudit({
      actorUserId: userCtx.id,
      actorEmail: userCtx.email,
      actorRole: userCtx.role,
      action: 'PATIENT_REGISTERED',
      resourceType: 'patient',
      resourceId: created.patRow.patientCode,
    });

    res.status(201).json({
      token,
      user: userCtx,
      patientProfile: created.patRow,
      doctorProfile: null,
      staffProfile: null,
    });
  } catch (err) {
    console.error('Patient registration error:', err);
    res.status(500).json({ error: 'Unable to complete patient registration.' });
  }
});

// 2. Doctor Public Registration (pending admin verification before clinical access)
const doctorRegisterSchema = z.object({
  fullName: z.string().trim().min(3, 'Full name is required.').max(120),
  email: z.string().trim().email('Valid email address is required.').max(160),
  phone: z.string().trim().min(7, 'Phone number is required.').max(30),
  departmentId: z.number().int().positive('Please select a department.'),
  specialty: z.string().trim().min(2, 'Medical specialization is required.').max(100),
  registrationNumber: z.string().trim().min(3, 'License/registration number is required.').max(80),
  registrationCouncil: z.string().trim().min(2).max(160).optional().default('State Medical Council'),
  experienceYears: z.number().int().min(0).max(70),
  qualifications: z.string().trim().min(2, 'Qualifications are required.').max(200),
  password: strongPassword,
});

authRouter.post('/auth/register/doctor', rateLimit(60_000, 10), async (req, res) => {
  const parsed = doctorRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid doctor registration details.' });
    return;
  }

  try {
    const data = parsed.data;
    const email = data.email.toLowerCase();

    const [dept] = await db
      .select()
      .from(departments)
      .where(and(eq(departments.id, data.departmentId), eq(departments.isActive, true)))
      .limit(1);
    if (!dept) {
      res.status(400).json({ error: 'Selected department is not active.' });
      return;
    }

    const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existingUser) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const [existingReg] = await db
      .select()
      .from(doctors)
      .where(eq(doctors.registrationNumber, data.registrationNumber))
      .limit(1);
    if (existingReg) {
      res.status(409).json({ error: 'A physician with this medical registration number already exists.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [userRow] = await tx
        .insert(users)
        .values({
          uid: `local-${crypto.randomUUID()}`,
          email,
          fullName: data.fullName,
          phone: data.phone,
          passwordHash: hashPassword(data.password),
          role: 'doctor', // Strictly hardcoded server-side
          isActive: true,
        })
        .returning();

      const [docRow] = await tx
        .insert(doctors)
        .values({
          userId: userRow.id,
          departmentId: data.departmentId,
          fullName: data.fullName,
          email,
          phone: data.phone,
          gender: 'others',
          specialty: data.specialty,
          qualifications: data.qualifications,
          registrationNumber: data.registrationNumber,
          registrationCouncil: data.registrationCouncil,
          experienceYears: data.experienceYears,
          consultationFee: '500.00',
          status: 'pending',
          isActive: false,
          reviewNote: 'Awaiting administrator credential verification.',
        })
        .returning();

      await tx.insert(doctorApplicationHistory).values({
        doctorId: docRow.id,
        previousStatus: null,
        newStatus: 'pending',
        note: 'Submitted via Doctor Registration portal.',
        changedByUserId: userRow.id,
      });

      return { userRow, docRow };
    });

    const token = await createSessionToken(created.userRow.id);
    const userCtx = await buildUserContext(created.userRow);

    await recordAudit({
      actorUserId: userCtx.id,
      actorEmail: userCtx.email,
      actorRole: userCtx.role,
      action: 'DOCTOR_REGISTERED_PENDING',
      resourceType: 'doctor',
      resourceId: created.docRow.id,
      metadata: { registrationNumber: data.registrationNumber, specialty: data.specialty },
    });

    res.status(201).json({
      token,
      user: userCtx,
      doctorProfile: created.docRow,
      patientProfile: null,
      staffProfile: null,
      message: 'Registration submitted. Your account is pending administrator approval before clinical access is granted.',
    });
  } catch (err) {
    console.error('Doctor registration error:', err);
    res.status(500).json({ error: 'Unable to submit doctor registration.' });
  }
});

// 3. Nurse / Hospital Staff Public Registration (pending admin approval)
const staffRegisterSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  email: z.string().trim().email('Valid email address is required.').max(160),
  phone: z.string().trim().min(7, 'Phone number is required.').max(30),
  employeeCode: z.string().trim().min(2, 'Employee ID is required.').max(60),
  departmentId: z.number().int().positive('Please select a department.'),
  designation: z.string().trim().min(2, 'Designation is required.').max(100),
  password: strongPassword,
});

authRouter.post('/auth/register/staff', rateLimit(60_000, 10), async (req, res) => {
  const parsed = staffRegisterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff registration details.' });
    return;
  }

  try {
    const data = parsed.data;
    const email = data.email.toLowerCase();

    const [dept] = await db
      .select()
      .from(departments)
      .where(and(eq(departments.id, data.departmentId), eq(departments.isActive, true)))
      .limit(1);
    if (!dept) {
      res.status(400).json({ error: 'Selected department is not active.' });
      return;
    }

    const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existingUser) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const [existingEmp] = await db
      .select()
      .from(staffProfiles)
      .where(eq(staffProfiles.employeeCode, data.employeeCode))
      .limit(1);
    if (existingEmp) {
      res.status(409).json({ error: 'An employee record with this Employee ID already exists.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [userRow] = await tx
        .insert(users)
        .values({
          uid: `local-${crypto.randomUUID()}`,
          email,
          fullName: data.fullName,
          phone: data.phone,
          passwordHash: hashPassword(data.password),
          role: 'staff', // Strictly hardcoded server-side
          isActive: true,
        })
        .returning();

      const [staffRow] = await tx
        .insert(staffProfiles)
        .values({
          userId: userRow.id,
          employeeCode: data.employeeCode,
          departmentId: data.departmentId,
          designation: data.designation,
          approvalStatus: 'pending',
          reviewNote: 'Awaiting administrator approval.',
          canManagePatients: false,
          canManageAppointments: false,
          canManageBilling: false,
        })
        .returning();

      return { userRow, staffRow };
    });

    const token = await createSessionToken(created.userRow.id);
    const userCtx = await buildUserContext(created.userRow);

    await recordAudit({
      actorUserId: userCtx.id,
      actorEmail: userCtx.email,
      actorRole: userCtx.role,
      action: 'STAFF_REGISTERED_PENDING',
      resourceType: 'staff',
      resourceId: created.staffRow.employeeCode,
      metadata: { designation: data.designation, departmentId: data.departmentId },
    });

    res.status(201).json({
      token,
      user: userCtx,
      staffProfile: created.staffRow,
      doctorProfile: null,
      patientProfile: null,
      message: 'Registration submitted. An administrator must approve your account before hospital operations access is enabled.',
    });
  } catch (err) {
    console.error('Staff registration error:', err);
    res.status(500).json({ error: 'Unable to submit staff registration.' });
  }
});

// Forgot password (enumeration-safe response; dev preview returns reset token for local testing)
authRouter.post('/auth/forgot-password', rateLimit(60_000, 10), async (req, res) => {
  const schema = z.object({ email: z.string().trim().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  try {
    const email = parsed.data.email.toLowerCase();
    const [userRow] = await db.select().from(users).where(eq(users.email, email)).limit(1);

    let devResetToken: string | undefined;
    if (userRow && userRow.isActive) {
      const rawToken = generateOpaqueToken(24);
      const tokenHash = hashOpaqueToken(rawToken);
      const expiresAt = new Date(Date.now() + RESET_TTL_MS);

      await db.insert(passwordResetTokens).values({
        userId: userRow.id,
        tokenHash,
        expiresAt,
      });

      await recordAudit({
        actorUserId: userRow.id,
        actorEmail: userRow.email,
        actorRole: userRow.role,
        action: 'PASSWORD_RESET_REQUESTED',
        resourceType: 'auth',
        resourceId: userRow.id,
      });

      if (isDevDemoEnabled) {
        devResetToken = rawToken;
      }
    }

    res.json({
      message: 'If an active account matches that email, a password reset link has been generated.',
      ...(devResetToken ? { devResetToken } : {}),
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

authRouter.post('/auth/reset-password', rateLimit(60_000, 15), async (req, res) => {
  const schema = z.object({
    token: z.string().trim().min(10),
    newPassword: strongPassword,
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset details.' });
    return;
  }

  try {
    const tokenHash = hashOpaqueToken(parsed.data.token);
    const [row] = await db
      .select()
      .from(passwordResetTokens)
      .where(
        and(
          eq(passwordResetTokens.tokenHash, tokenHash),
          isNull(passwordResetTokens.usedAt),
          gt(passwordResetTokens.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (!row) {
      res.status(400).json({ error: 'This reset token is invalid or has expired.' });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
        .where(eq(users.id, row.userId));

      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(eq(passwordResetTokens.id, row.id));

      // Invalidate all prior active sessions after password reset
      await tx
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.userId, row.userId), isNull(userSessions.revokedAt)));
    });

    await recordAudit({
      actorUserId: row.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      resourceType: 'auth',
      resourceId: row.userId,
    });

    res.json({ message: 'Password updated successfully. Please sign in with your new password.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'Unable to reset password.' });
  }
});
