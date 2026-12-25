import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, doctors, patients, staffProfiles, userSessions } from '../db/schema.ts';
import { hashOpaqueToken } from '../lib/authCrypto.ts';
import { recordAudit } from '../services/auditService.ts';
import type { UserRole } from '../lib/hospitalRules.ts';

export interface DbUserContext {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  photoUrl: string;
  isActive: boolean;
  doctorProfileId: number | null;
  doctorStatus: string | null;
  doctorIsActive: boolean;
  patientProfileId: number | null;
  patientCode: string | null;
  staffProfileId: number | null;
  staffApprovalStatus: string | null;
  staffEmployeeCode: string | null;
  staffDesignation: string | null;
  staffDepartmentId: number | null;
  staffCanManagePatients: boolean;
  staffCanManageAppointments: boolean;
  staffCanManageBilling: boolean;
  staffCanViewClinicalRecords: boolean;
  staffCanRecordVitals: boolean;
  staffCanAdministerMedication: boolean;
}

export interface AuthRequest extends Request {
  authUser?: DbUserContext;
  authProvider?: 'session' | 'firebase';
  sessionTokenHash?: string;
  firebaseEmail?: string;
  firebaseUid?: string;
}

export async function buildUserContext(
  userRow: typeof users.$inferSelect,
): Promise<DbUserContext> {
  const [docRows, patRows, staffRows] = await Promise.all([
    db.select().from(doctors).where(eq(doctors.userId, userRow.id)).limit(1),
    db.select().from(patients).where(eq(patients.userId, userRow.id)).limit(1),
    db.select().from(staffProfiles).where(eq(staffProfiles.userId, userRow.id)).limit(1),
  ]);

  const doc = docRows[0];
  const pat = patRows[0];
  const staff = staffRows[0];

  const isApprovedStaff =
    userRow.role === 'admin' || staff?.approvalStatus === 'approved';

  return {
    id: userRow.id,
    uid: userRow.uid,
    email: userRow.email,
    fullName: userRow.fullName,
    phone: userRow.phone,
    role: userRow.role,
    photoUrl: userRow.photoUrl || doc?.photoUrl || pat?.photoUrl || '',
    isActive: userRow.isActive,
    doctorProfileId: doc?.id ?? null,
    doctorStatus: doc?.status ?? null,
    doctorIsActive: doc?.isActive ?? false,
    patientProfileId: pat?.id ?? null,
    patientCode: pat?.patientCode ?? null,
    staffProfileId: staff?.id ?? null,
    staffApprovalStatus: staff?.approvalStatus ?? null,
    staffEmployeeCode: staff?.employeeCode ?? null,
    staffDesignation: staff?.designation ?? null,
    staffDepartmentId: staff?.departmentId ?? null,
    staffCanManagePatients: userRow.role === 'admin' || (isApprovedStaff && Boolean(staff?.canManagePatients)),
    staffCanManageAppointments: userRow.role === 'admin' || (isApprovedStaff && Boolean(staff?.canManageAppointments)),
    staffCanManageBilling: userRow.role === 'admin' || (isApprovedStaff && Boolean(staff?.canManageBilling)),
    staffCanViewClinicalRecords: userRow.role === 'admin' || (isApprovedStaff && Boolean(staff?.canViewClinicalRecords)),
    staffCanRecordVitals: userRow.role === 'admin' || (isApprovedStaff && Boolean(staff?.canRecordVitals)),
    staffCanAdministerMedication: userRow.role === 'admin' || (isApprovedStaff && Boolean(staff?.canAdministerMedication)),
  };
}

async function resolveOrSyncFirebaseUser(
  uid: string,
  email: string,
  displayName?: string,
): Promise<DbUserContext> {
  const normalizedEmail = email.toLowerCase();

  const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  let userRow = existing[0];

  if (!userRow) {
    const byEmail = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
    if (byEmail[0]) {
      if (!byEmail[0].uid.startsWith('local-') && byEmail[0].uid !== uid) {
        throw new Error('This email is already linked to another sign-in identity.');
      }
      const updated = await db
        .update(users)
        .set({ uid, updatedAt: new Date() })
        .where(eq(users.id, byEmail[0].id))
        .returning();
      userRow = updated[0];
    } else {
      const docMatch = await db
        .select()
        .from(doctors)
        .where(eq(doctors.email, normalizedEmail))
        .limit(1);
      const initialRole: UserRole = docMatch[0] ? 'doctor' : 'patient';

      const inserted = await db
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          fullName: displayName?.trim() || normalizedEmail.split('@')[0],
          role: initialRole,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email: normalizedEmail, updatedAt: new Date() },
        })
        .returning();
      userRow = inserted[0];

      if (docMatch[0] && !docMatch[0].userId) {
        await db
          .update(doctors)
          .set({ userId: userRow.id, updatedAt: new Date() })
          .where(eq(doctors.id, docMatch[0].id));
      }
    }
  }

  return buildUserContext(userRow);
}

export function isStaffApproved(user: DbUserContext): boolean {
  if (user.role !== 'staff') return true;
  return user.staffApprovalStatus === 'approved' && user.staffProfileId !== null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  // 1. Check server-backed email/password session token first
  try {
    const tokenHash = hashOpaqueToken(token);
    const [sessionRow] = await db
      .select({ session: userSessions, user: users })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(
        and(
          eq(userSessions.tokenHash, tokenHash),
          isNull(userSessions.revokedAt),
          gt(userSessions.expiresAt, new Date()),
        ),
      )
      .limit(1);

    if (sessionRow) {
      const dbUser = await buildUserContext(sessionRow.user);
      if (!dbUser.isActive) {
        await recordAudit({
          actorUserId: dbUser.id,
          actorEmail: dbUser.email,
          actorRole: dbUser.role,
          action: 'INACTIVE_ACCOUNT_ACCESS_BLOCKED',
          resourceType: 'auth',
          resourceId: dbUser.id,
          status: 'denied',
        });
        res.status(403).json({ error: 'Your account has been deactivated. Contact the hospital administrator.' });
        return;
      }
      req.authUser = dbUser;
      req.authProvider = 'session';
      req.sessionTokenHash = tokenHash;
      next();
      return;
    }
  } catch (err) {
    console.error('Session lookup error:', err);
  }

  // 2. Fallback to Firebase ID token (for Google Sign-In)
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email;
    if (decoded.email_verified !== true) {
      res.status(403).json({ error: 'Please verify your email address before using this account.' });
      return;
    }
    if (!email) {
      res.status(401).json({ error: 'Verified account email is required.' });
      return;
    }

    const dbUser = await resolveOrSyncFirebaseUser(decoded.uid, email, decoded.name);
    if (!dbUser.isActive) {
      await recordAudit({
        actorUserId: dbUser.id,
        actorEmail: dbUser.email,
        actorRole: dbUser.role,
        action: 'INACTIVE_ACCOUNT_ACCESS_BLOCKED',
        resourceType: 'auth',
        resourceId: dbUser.id,
        status: 'denied',
      });
      res.status(403).json({ error: 'Your account has been deactivated. Contact the hospital administrator.' });
      return;
    }

    req.authUser = dbUser;
    req.authProvider = 'firebase';
    req.firebaseEmail = email;
    req.firebaseUid = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired sign-in session. Please sign in again.' });
  }
};

export const requireRole = (...allowed: UserRole[]) => {
  return async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(user.role)) {
      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'UNAUTHORIZED_ROLE_ACCESS',
        resourceType: 'endpoint',
        resourceId: req.originalUrl,
        status: 'denied',
      });
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    // Enforce doctor approval gate for clinical routes
    if (
      user.role === 'doctor' &&
      allowed.includes('doctor') &&
      !allowed.includes('admin') &&
      !(user.doctorStatus === 'approved' && user.doctorIsActive)
    ) {
      res.status(403).json({
        error: 'Your doctor profile must be approved and active before accessing clinical functions.',
      });
      return;
    }
    // Enforce staff/nurse approval gate for hospital operations routes
    if (user.role === 'staff' && !isStaffApproved(user)) {
      res.status(403).json({
        error: 'Your nurse/staff account is awaiting administrator approval before accessing hospital operations.',
      });
      return;
    }
    next();
  };
};

// Lightweight in-memory rate limiter for auth, search, and sensitive endpoints
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(windowMs: number, maxRequests: number) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    const key = `${req.authUser?.id ?? req.ip ?? 'anon'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    existing.count += 1;
    next();
  };
}
