import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { Router } from 'express';
import { z } from 'zod';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  users,
  doctors,
  doctorApplicationHistory,
  doctorSchedules,
  departments,
  services,
  patients,
  appointments,
  invoices,
  payments,
  concessions,
  hospitalSettings,
  auditLogs,
  staffProfiles,
  userSessions,
} from '../db/schema.ts';
import { and, isNull } from 'drizzle-orm';
import { requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import { recordAudit } from '../services/auditService.ts';

export const adminRouter = Router();

// Admin dashboard live DB stats
adminRouter.get(
  '/admin/overview',
  requireAuth,
  requireRole('admin', 'staff'),
  async (_req, res) => {
    try {
      const [
        patientCount,
        doctorStats,
        pendingStaffCount,
        pendingConcessions,
        aptRows,
        invTotals,
        recentAudit,
      ] = await Promise.all([
        db.select({ count: sql<number>`count(*)::int` }).from(patients),
        db
          .select({
            status: doctors.status,
            count: sql<number>`count(*)::int`,
          })
          .from(doctors)
          .groupBy(doctors.status),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(staffProfiles)
          .where(eq(staffProfiles.approvalStatus, 'pending')),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(concessions)
          .where(eq(concessions.status, 'pending')),
        db
          .select({
            status: appointments.status,
            count: sql<number>`count(*)::int`,
          })
          .from(appointments)
          .groupBy(appointments.status),
        db
          .select({
            billed: sql<string>`COALESCE(SUM(${invoices.totalAmount}), 0)`,
            collected: sql<string>`COALESCE(SUM(${invoices.paidAmount}), 0)`,
          })
          .from(invoices),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(12),
      ]);

      const approvedDoctors =
        doctorStats.find((d) => d.status === 'approved')?.count ?? 0;
      const pendingDoctors =
        doctorStats.find((d) => d.status === 'pending')?.count ?? 0;
      const totalAppointments = aptRows.reduce((s, r) => s + r.count, 0);
      const billed = Number(invTotals[0]?.billed ?? 0);
      const collected = Number(invTotals[0]?.collected ?? 0);

      res.json({
        overview: {
          totalPatients: patientCount[0]?.count ?? 0,
          approvedDoctors,
          pendingDoctors,
          pendingStaff: pendingStaffCount[0]?.count ?? 0,
          pendingConcessions: pendingConcessions[0]?.count ?? 0,
          totalAppointments,
          totalBilled: billed,
          totalCollected: collected,
          outstandingBalance: Math.max(0, Math.round((billed - collected) * 100) / 100),
          appointmentsByStatus: aptRows,
          recentAudit,
        },
      });
    } catch (err) {
      console.error('Overview error:', err);
      res.status(500).json({ error: 'Unable to load dashboard overview.' });
    }
  },
);

// Doctor approval queue
adminRouter.get(
  '/admin/doctors/applications',
  requireAuth,
  requireRole('admin'),
  async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: doctors.id,
          departmentId: doctors.departmentId,
          departmentName: departments.name,
          fullName: doctors.fullName,
          email: doctors.email,
          phone: doctors.phone,
          specialty: doctors.specialty,
          qualifications: doctors.qualifications,
          degrees: doctors.degrees,
          registrationNumber: doctors.registrationNumber,
          registrationCouncil: doctors.registrationCouncil,
          experienceYears: doctors.experienceYears,
          languages: doctors.languages,
          consultationFee: doctors.consultationFee,
          status: doctors.status,
          isActive: doctors.isActive,
          reviewNote: doctors.reviewNote,
          reviewedAt: doctors.reviewedAt,
          createdAt: doctors.createdAt,
        })
        .from(doctors)
        .innerJoin(departments, eq(doctors.departmentId, departments.id))
        .orderBy(desc(doctors.createdAt));

      const history = await db
        .select()
        .from(doctorApplicationHistory)
        .orderBy(desc(doctorApplicationHistory.createdAt));
      const histByDoc = new Map<number, typeof history>();
      for (const h of history) {
        const list = histByDoc.get(h.doctorId) ?? [];
        list.push(h);
        histByDoc.set(h.doctorId, list);
      }

      res.json({
        applications: rows.map((r) => ({ ...r, history: histByDoc.get(r.id) ?? [] })),
      });
    } catch (err) {
      console.error('Error loading doctor applications:', err);
      res.status(500).json({ error: 'Unable to load doctor applications.' });
    }
  },
);

adminRouter.post(
  '/admin/doctors/applications/:id/review',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const doctorId = Number(req.params.id);
    const schema = z.object({
      decision: z.enum(['approved', 'rejected', 'correction_requested', 'suspended']),
      note: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(doctorId) || doctorId <= 0) {
      res.status(400).json({ error: 'Invalid review payload.' });
      return;
    }

    try {
      const user = req.authUser!;
      const [existing] = await db.select().from(doctors).where(eq(doctors.id, doctorId)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Doctor application not found.' });
        return;
      }

      const isActive = parsed.data.decision === 'approved';
      const updated = await db.transaction(async (tx) => {
        const [doc] = await tx
          .update(doctors)
          .set({
            status: parsed.data.decision,
            isActive,
            reviewNote: parsed.data.note,
            reviewedByUserId: user.id,
            reviewedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(doctors.id, doctorId))
          .returning();

        await tx.insert(doctorApplicationHistory).values({
          doctorId: doc.id,
          previousStatus: existing.status,
          newStatus: parsed.data.decision,
          note: parsed.data.note,
          changedByUserId: user.id,
        });

        // Provision default Mon-Sat schedule when approved for the first time
        if (parsed.data.decision === 'approved') {
          for (const dayOfWeek of [1, 2, 3, 4, 5, 6]) {
            await tx
              .insert(doctorSchedules)
              .values({
                doctorId: doc.id,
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
        return doc;
      });

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: `DOCTOR_APPLICATION_${parsed.data.decision.toUpperCase()}`,
        resourceType: 'doctor',
        resourceId: updated.id,
        metadata: { previousStatus: existing.status, newStatus: updated.status },
      });

      res.json({ doctor: updated });
    } catch (err) {
      console.error('Doctor review error:', err);
      res.status(500).json({ error: 'Unable to update doctor application status.' });
    }
  },
);

// Nurse / Hospital Staff approval queue (Admin only)
adminRouter.get(
  '/admin/staff/applications',
  requireAuth,
  requireRole('admin'),
  async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: staffProfiles.id,
          userId: staffProfiles.userId,
          employeeCode: staffProfiles.employeeCode,
          designation: staffProfiles.designation,
          departmentId: staffProfiles.departmentId,
          departmentName: departments.name,
          approvalStatus: staffProfiles.approvalStatus,
          reviewNote: staffProfiles.reviewNote,
          reviewedAt: staffProfiles.reviewedAt,
          canManagePatients: staffProfiles.canManagePatients,
          canManageAppointments: staffProfiles.canManageAppointments,
          canManageBilling: staffProfiles.canManageBilling,
          createdAt: staffProfiles.createdAt,
          fullName: users.fullName,
          email: users.email,
          phone: users.phone,
          isActive: users.isActive,
        })
        .from(staffProfiles)
        .innerJoin(users, eq(staffProfiles.userId, users.id))
        .leftJoin(departments, eq(staffProfiles.departmentId, departments.id))
        .orderBy(desc(staffProfiles.createdAt));

      res.json({ applications: rows });
    } catch (err) {
      console.error('Error loading staff applications:', err);
      res.status(500).json({ error: 'Unable to load nurse and staff applications.' });
    }
  },
);

adminRouter.post(
  '/admin/staff/applications/:id/review',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const staffId = Number(req.params.id);
    const schema = z.object({
      decision: z.enum(['approved', 'rejected', 'suspended']),
      note: z.string().trim().max(500).optional().default(''),
      canManagePatients: z.boolean().optional(),
      canManageAppointments: z.boolean().optional(),
      canManageBilling: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(staffId) || staffId <= 0) {
      res.status(400).json({ error: 'Invalid staff review payload.' });
      return;
    }

    try {
      const actor = req.authUser!;
      const [existing] = await db
        .select()
        .from(staffProfiles)
        .where(eq(staffProfiles.id, staffId))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Staff application not found.' });
        return;
      }

      const [updated] = await db
        .update(staffProfiles)
        .set({
          approvalStatus: parsed.data.decision,
          reviewNote: parsed.data.note,
          reviewedByUserId: actor.id,
          reviewedAt: new Date(),
          canManagePatients: parsed.data.canManagePatients ?? existing.canManagePatients,
          canManageAppointments: parsed.data.canManageAppointments ?? existing.canManageAppointments,
          canManageBilling: parsed.data.canManageBilling ?? existing.canManageBilling,
          updatedAt: new Date(),
        })
        .where(eq(staffProfiles.id, staffId))
        .returning();

      if (parsed.data.decision !== 'approved') {
        await db
          .update(userSessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(userSessions.userId, existing.userId), isNull(userSessions.revokedAt)));
      }

      await recordAudit({
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: `STAFF_APPLICATION_${parsed.data.decision.toUpperCase()}`,
        resourceType: 'staff',
        resourceId: updated.employeeCode,
        metadata: { previousStatus: existing.approvalStatus, newStatus: updated.approvalStatus },
      });

      res.json({ staffProfile: updated });
    } catch (err) {
      console.error('Staff review error:', err);
      res.status(500).json({ error: 'Unable to update staff application status.' });
    }
  },
);

// Users & staff management
adminRouter.get('/admin/users', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    const staff = await db.select().from(staffProfiles);
    const staffByUser = new Map(staff.map((s) => [s.userId, s]));

    res.json({
      users: rows.map((u) => ({ ...u, staffProfile: staffByUser.get(u.id) ?? null })),
    });
  } catch (err) {
    console.error('Error loading users:', err);
    res.status(500).json({ error: 'Unable to load user directory.' });
  }
});

adminRouter.patch('/admin/users/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  const userId = Number(req.params.id);
  const schema = z.object({
    role: z.enum(['admin', 'doctor', 'staff', 'patient']).optional(),
    isActive: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !Number.isInteger(userId) || userId <= 0) {
    res.status(400).json({ error: 'Invalid user update.' });
    return;
  }

  try {
    const actor = req.authUser!;
    const [existing] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({
        role: parsed.data.role ?? existing.role,
        isActive: parsed.data.isActive ?? existing.isActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    // Revoke active server sessions when an account is deactivated or role changes
    if (updated.isActive === false || updated.role !== existing.role) {
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)));
    }

    await recordAudit({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'USER_ACCOUNT_UPDATED',
      resourceType: 'user',
      resourceId: updated.id,
      metadata: {
        roleFrom: existing.role,
        roleTo: updated.role,
        isActive: updated.isActive,
      },
    });

    res.json({ user: updated });
  } catch (err) {
    console.error('Error updating user:', err);
    res.status(500).json({ error: 'Unable to update user account.' });
  }
});

// Hospital settings, departments, services
adminRouter.patch(
  '/admin/settings/hospital',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      hospitalName: z.string().trim().min(2).max(160).optional(),
      tagline: z.string().trim().max(240).optional(),
      address: z.string().trim().max(300).optional(),
      phonePrimary: z.string().trim().max(40).optional(),
      phoneEmergency: z.string().trim().max(40).optional(),
      email: z.string().trim().max(120).optional(),
      aboutText: z.string().trim().max(2000).optional(),
      openingHours: z.string().trim().max(200).optional(),
      appointmentPolicy: z.string().trim().max(1000).optional(),
      cancellationPolicy: z.string().trim().max(1000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings update.' });
      return;
    }

    try {
      const actor = req.authUser!;
      const [updated] = await db
        .update(hospitalSettings)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(hospitalSettings.id, 1))
        .returning();

      await recordAudit({
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'HOSPITAL_SETTINGS_UPDATED',
        resourceType: 'hospital_settings',
        resourceId: 1,
      });

      res.json({ settings: updated });
    } catch (err) {
      console.error('Settings update error:', err);
      res.status(500).json({ error: 'Unable to update hospital settings.' });
    }
  },
);

adminRouter.post(
  '/admin/departments',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(100),
      description: z.string().trim().max(500).optional().default(''),
      timings: z.string().trim().max(120).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid department details.' });
      return;
    }

    try {
      const [created] = await db.insert(departments).values(parsed.data).returning();
      await recordAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'DEPARTMENT_CREATED',
        resourceType: 'department',
        resourceId: created.id,
        metadata: { name: created.name },
      });
      res.status(201).json({ department: created });
    } catch (err) {
      console.error('Department creation failed:', err);
      res.status(409).json({ error: 'Department already exists or could not be saved.' });
    }
  },
);

adminRouter.post(
  '/admin/services',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      departmentId: z.number().int().positive().nullable().optional(),
      name: z.string().trim().min(2).max(140),
      description: z.string().trim().max(500).optional().default(''),
      baseFee: z.number().nonnegative().max(200000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid service details.' });
      return;
    }

    try {
      const [created] = await db
        .insert(services)
        .values({
          departmentId: parsed.data.departmentId ?? null,
          name: parsed.data.name,
          description: parsed.data.description,
          baseFee: parsed.data.baseFee.toFixed(2),
        })
        .returning();
      res.status(201).json({ service: created });
    } catch (err) {
      console.error('Service creation failed:', err);
      res.status(500).json({ error: 'Unable to create service.' });
    }
  },
);

// Reports backed strictly by PostgreSQL queries
adminRouter.get(
  '/reports/summary',
  requireAuth,
  requireRole('admin', 'staff'),
  async (_req, res) => {
    try {
      const [bmiDist, deptWorkload, paymentsByMethod, aptByDoctor] = await Promise.all([
        db
          .select({
            verdict: patients.bmiVerdict,
            count: sql<number>`count(*)::int`,
          })
          .from(patients)
          .groupBy(patients.bmiVerdict),
        db
          .select({
            departmentName: departments.name,
            appointmentCount: sql<number>`count(${appointments.id})::int`,
          })
          .from(departments)
          .leftJoin(appointments, eq(appointments.departmentId, departments.id))
          .groupBy(departments.name)
          .orderBy(asc(departments.name)),
        db
          .select({
            method: payments.method,
            total: sql<string>`COALESCE(SUM(${payments.amount}), 0)`,
            count: sql<number>`count(*)::int`,
          })
          .from(payments)
          .where(eq(payments.status, 'recorded'))
          .groupBy(payments.method),
        db
          .select({
            doctorName: doctors.fullName,
            specialty: doctors.specialty,
            appointmentCount: sql<number>`count(${appointments.id})::int`,
          })
          .from(doctors)
          .leftJoin(appointments, eq(appointments.doctorId, doctors.id))
          .where(eq(doctors.status, 'approved'))
          .groupBy(doctors.fullName, doctors.specialty)
          .orderBy(asc(doctors.fullName)),
      ]);

      res.json({
        reports: {
          bmiDistribution: bmiDist,
          departmentWorkload: deptWorkload,
          paymentsByMethod: paymentsByMethod.map((p) => ({ ...p, total: Number(p.total) })),
          doctorWorkload: aptByDoctor,
        },
      });
    } catch (err) {
      console.error('Reports error:', err);
      res.status(500).json({ error: 'Unable to generate reports.' });
    }
  },
);

adminRouter.get(
  '/admin/audit-logs',
  requireAuth,
  requireRole('admin'),
  async (req, res) => {
    try {
      const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 80));
      const rows = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(limit);
      res.json({ auditLogs: rows });
    } catch (err) {
      console.error('Audit logs error:', err);
      res.status(500).json({ error: 'Unable to load audit logs.' });
    }
  },
);

// Admin-only clean source code ZIP export (excludes secrets, node_modules, dist, internal tooling)
const ROOT_EXPORT_FILES = [
  'README.md',
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'server.ts',
  'metadata.json',
  '.env.example',
  '.gitignore',
];

const EXCLUDED_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  '.aistudio',
  '.playwright-cli',
]);

function addDirectoryToZip(zip: JSZip, fsDir: string, zipPrefix: string): void {
  if (!fs.existsSync(fsDir)) return;
  const entries = fs.readdirSync(fsDir, { withFileTypes: true });
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    if (entry.name.startsWith('.env') && entry.name !== '.env.example') continue;
    const fullPath = path.join(fsDir, entry.name);
    const zipPath = `${zipPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      addDirectoryToZip(zip, fullPath, zipPath);
    } else if (entry.isFile()) {
      zip.file(zipPath, fs.readFileSync(fullPath));
    }
  }
}

adminRouter.get(
  '/admin/export-zip',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    try {
      const rootDir = process.cwd();
      const folderName = 'vijayalaxmi-hospital-management-system';
      const zip = new JSZip();

      for (const fileName of ROOT_EXPORT_FILES) {
        const filePath = path.join(rootDir, fileName);
        if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
          zip.file(`${folderName}/${fileName}`, fs.readFileSync(filePath));
        }
      }

      // Include a sanitized Firebase config placeholder (no project credentials)
      zip.file(
        `${folderName}/firebase-applet-config.example.json`,
        JSON.stringify(
          {
            projectId: 'YOUR_FIREBASE_PROJECT_ID',
            appId: 'YOUR_FIREBASE_APP_ID',
            apiKey: 'YOUR_FIREBASE_WEB_API_KEY',
            authDomain: 'YOUR_PROJECT.firebaseapp.com',
            storageBucket: 'YOUR_PROJECT.firebasestorage.app',
            messagingSenderId: 'YOUR_SENDER_ID',
            measurementId: '',
            oAuthClientId: 'YOUR_GOOGLE_OAUTH_CLIENT_ID',
            recaptchaSiteKey: '',
          },
          null,
          2,
        ),
      );

      // Include full organized src/ directory (frontend, backend, db, assets, tests)
      addDirectoryToZip(zip, path.join(rootDir, 'src'), `${folderName}/src`);

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      await recordAudit({
        actorUserId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        actorRole: req.authUser!.role,
        action: 'EXPORT_SOURCE_ZIP',
        resourceType: 'codebase',
        resourceId: `${folderName}.zip`,
        status: 'success',
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${folderName}.zip"`);
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    } catch (err) {
      console.error('Export zip error:', err);
      res.status(500).json({ error: 'Unable to generate source code ZIP archive.' });
    }
  },
);

