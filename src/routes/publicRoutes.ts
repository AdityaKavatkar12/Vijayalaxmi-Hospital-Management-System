import { Router } from 'express';
import { and, asc, eq, ilike, or } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  hospitalSettings,
  departments,
  services,
  doctors,
  doctorSchedules,
  doctorLeave,
  appointments,
} from '../db/schema.ts';
import {
  dayOfWeekUtc,
  generateAvailableSlots,
  isValidDateYyyyMmDd,
} from '../lib/hospitalRules.ts';

export const publicRouter = Router();

publicRouter.get('/about', async (_req, res) => {
  try {
    const [settings] = await db.select().from(hospitalSettings).limit(1);
    res.json({
      message: 'Vijayalaxmi Hospital Management System',
      hospitalName: settings?.hospitalName ?? 'Vijayalaxmi Hospital',
      version: '1.0',
    });
  } catch (err) {
    console.error('Error loading about info:', err);
    res.status(500).json({ error: 'Unable to load hospital summary.' });
  }
});

publicRouter.get('/settings/hospital', async (_req, res) => {
  try {
    const [settings] = await db.select().from(hospitalSettings).limit(1);
    res.json({ settings: settings ?? null });
  } catch (err) {
    console.error('Error loading hospital settings:', err);
    res.status(500).json({ error: 'Unable to load hospital settings.' });
  }
});

publicRouter.get('/settings/departments', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(departments)
      .where(eq(departments.isActive, true))
      .orderBy(asc(departments.name));
    res.json({ departments: rows });
  } catch (err) {
    console.error('Error loading departments:', err);
    res.status(500).json({ error: 'Unable to load departments.' });
  }
});

publicRouter.get('/settings/services', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: services.id,
        departmentId: services.departmentId,
        departmentName: departments.name,
        name: services.name,
        description: services.description,
        baseFee: services.baseFee,
        isActive: services.isActive,
      })
      .from(services)
      .leftJoin(departments, eq(services.departmentId, departments.id))
      .where(eq(services.isActive, true))
      .orderBy(asc(services.name));
    res.json({ services: rows });
  } catch (err) {
    console.error('Error loading services:', err);
    res.status(500).json({ error: 'Unable to load hospital services.' });
  }
});

// Public approved doctor directory (never exposes private email/phone)
publicRouter.get('/doctors', async (req, res) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const specialty = typeof req.query.specialty === 'string' ? req.query.specialty.trim() : '';
    const deptParam = typeof req.query.departmentId === 'string' ? Number(req.query.departmentId) : NaN;

    const conditions = [eq(doctors.status, 'approved'), eq(doctors.isActive, true)];
    if (specialty) {
      conditions.push(eq(doctors.specialty, specialty));
    }
    if (!Number.isNaN(deptParam) && deptParam > 0) {
      conditions.push(eq(doctors.departmentId, deptParam));
    }
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(doctors.fullName, pattern),
          ilike(doctors.specialty, pattern),
          ilike(doctors.qualifications, pattern),
        )!,
      );
    }

    const rows = await db
      .select({
        id: doctors.id,
        departmentId: doctors.departmentId,
        departmentName: departments.name,
        fullName: doctors.fullName,
        specialty: doctors.specialty,
        qualifications: doctors.qualifications,
        degrees: doctors.degrees,
        registrationNumber: doctors.registrationNumber,
        registrationCouncil: doctors.registrationCouncil,
        experienceYears: doctors.experienceYears,
        biography: doctors.biography,
        languages: doctors.languages,
        consultationFee: doctors.consultationFee,
      })
      .from(doctors)
      .innerJoin(departments, eq(doctors.departmentId, departments.id))
      .where(and(...conditions))
      .orderBy(asc(doctors.fullName));

    res.json({ doctors: rows });
  } catch (err) {
    console.error('Error loading doctors directory:', err);
    res.status(500).json({ error: 'Unable to load doctors directory.' });
  }
});

publicRouter.get('/doctors/:id', async (req, res) => {
  try {
    const doctorId = Number(req.params.id);
    if (!Number.isInteger(doctorId) || doctorId <= 0) {
      res.status(400).json({ error: 'Invalid doctor identifier.' });
      return;
    }

    const rows = await db
      .select({
        id: doctors.id,
        departmentId: doctors.departmentId,
        departmentName: departments.name,
        fullName: doctors.fullName,
        specialty: doctors.specialty,
        qualifications: doctors.qualifications,
        degrees: doctors.degrees,
        registrationNumber: doctors.registrationNumber,
        registrationCouncil: doctors.registrationCouncil,
        experienceYears: doctors.experienceYears,
        biography: doctors.biography,
        languages: doctors.languages,
        consultationFee: doctors.consultationFee,
      })
      .from(doctors)
      .innerJoin(departments, eq(doctors.departmentId, departments.id))
      .where(and(eq(doctors.id, doctorId), eq(doctors.status, 'approved'), eq(doctors.isActive, true)))
      .limit(1);

    if (!rows[0]) {
      res.status(404).json({ error: 'Doctor profile not found.' });
      return;
    }

    const schedules = await db
      .select()
      .from(doctorSchedules)
      .where(and(eq(doctorSchedules.doctorId, doctorId), eq(doctorSchedules.isActive, true)))
      .orderBy(asc(doctorSchedules.dayOfWeek));

    res.json({ doctor: rows[0], schedules });
  } catch (err) {
    console.error('Error loading doctor profile:', err);
    res.status(500).json({ error: 'Unable to load doctor profile.' });
  }
});

publicRouter.get('/doctors/:id/availability', async (req, res) => {
  try {
    const doctorId = Number(req.params.id);
    const dateStr = typeof req.query.date === 'string' ? req.query.date.trim() : '';

    if (!Number.isInteger(doctorId) || doctorId <= 0) {
      res.status(400).json({ error: 'Invalid doctor identifier.' });
      return;
    }
    if (!isValidDateYyyyMmDd(dateStr)) {
      res.status(400).json({ error: 'Valid date (YYYY-MM-DD) is required.' });
      return;
    }

    const [doc] = await db
      .select({ id: doctors.id, status: doctors.status, isActive: doctors.isActive })
      .from(doctors)
      .where(eq(doctors.id, doctorId))
      .limit(1);

    if (!doc || doc.status !== 'approved' || !doc.isActive) {
      res.json({ date: dateStr, slots: [], reason: 'Doctor is not currently active.' });
      return;
    }

    const [leaveRow] = await db
      .select()
      .from(doctorLeave)
      .where(and(eq(doctorLeave.doctorId, doctorId), eq(doctorLeave.leaveDate, dateStr)))
      .limit(1);

    if (leaveRow) {
      res.json({
        date: dateStr,
        slots: [],
        reason: leaveRow.reason || (leaveRow.isHoliday ? 'Hospital holiday' : 'Doctor on leave'),
      });
      return;
    }

    const dow = dayOfWeekUtc(dateStr);
    const [schedule] = await db
      .select()
      .from(doctorSchedules)
      .where(
        and(
          eq(doctorSchedules.doctorId, doctorId),
          eq(doctorSchedules.dayOfWeek, dow),
          eq(doctorSchedules.isActive, true),
        ),
      )
      .limit(1);

    if (!schedule) {
      res.json({ date: dateStr, slots: [], reason: 'No outpatient schedule on this day.' });
      return;
    }

    const bookings = await db
      .select({
        startTime: appointments.startTime,
        endTime: appointments.endTime,
        status: appointments.status,
      })
      .from(appointments)
      .where(and(eq(appointments.doctorId, doctorId), eq(appointments.appointmentDate, dateStr)));

    const slots = generateAvailableSlots(schedule, bookings, {
      isDoctorActive: true,
      isOnLeave: false,
    });

    res.json({ date: dateStr, slots, slotDurationMin: schedule.slotDurationMin });
  } catch (err) {
    console.error('Error computing availability:', err);
    res.status(500).json({ error: 'Unable to check appointment availability.' });
  }
});
