import { Router } from 'express';
import { z } from 'zod';
import { and, asc, desc, eq, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointments,
  auditLogs,
  consultations,
  departments,
  doctors,
  hospitalRooms,
  invoices,
  medicalConditions,
  medicalRecordAuditLogs,
  medicalReports,
  medicationAdministrations,
  notifications,
  patientMedications,
  patients,
  payments,
  prescriptionItems,
  prescriptions,
  roomAssignments,
  staffProfiles,
  users,
} from '../db/schema.ts';
import { vitalSigns } from '../db/schema.ts';
import { isStaffApproved, requireAuth, requireRole, type AuthRequest, type DbUserContext } from '../middleware/auth.ts';
import { computePatientVitals } from '../lib/hospitalRules.ts';

export const ehrRouter = Router();

const DEMO_ENABLED =
  process.env['NODE_ENV'] === 'development' &&
  process.env['ENABLE_DEMO_ACCOUNTS'] === 'true';

let ehrSeedPromise: Promise<void> | null = null;

async function ensureDevEhrDemoData(): Promise<void> {
  if (!DEMO_ENABLED) return;
  if (ehrSeedPromise) return ehrSeedPromise;

  ehrSeedPromise = (async () => {
    try {
      // Seed hospital rooms if empty
      const roomCount = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(hospitalRooms);
      const deptRows = await db.select().from(departments).orderBy(asc(departments.id));
      const deptByName = (name: string) =>
        deptRows.find((d) => d.name.toLowerCase().includes(name.toLowerCase()))?.id ??
        deptRows[0]?.id ??
        null;

      if ((roomCount[0]?.count ?? 0) === 0) {
        await db
          .insert(hospitalRooms)
          .values([
            { roomNumber: 'G-101', wardName: 'Ground Floor General', departmentId: deptByName('General'), roomType: 'general_ward', bedCount: 4, occupiedBeds: 0, dailyRate: '1200.00', status: 'available', notes: 'Daylit general observation ward' },
            { roomNumber: 'G-102', wardName: 'Ground Floor General', departmentId: deptByName('General'), roomType: 'semi_private', bedCount: 2, occupiedBeds: 0, dailyRate: '2400.00', status: 'available', notes: 'Semi-private twin room' },
            { roomNumber: 'C-201', wardName: 'Cardiac Wing', departmentId: deptByName('Cardiology'), roomType: 'icu', bedCount: 2, occupiedBeds: 0, dailyRate: '6500.00', status: 'available', notes: 'Telemetry-equipped cardiac unit' },
            { roomNumber: 'P-204', wardName: 'Private Recovery Suites', departmentId: deptByName('Orthopedics'), roomType: 'private', bedCount: 1, occupiedBeds: 0, dailyRate: '4200.00', status: 'available', notes: 'Quiet recovery suite with garden view' },
            { roomNumber: 'PD-105', wardName: 'Pediatrics Wing', departmentId: deptByName('Pediatrics'), roomType: 'pediatric', bedCount: 3, occupiedBeds: 0, dailyRate: '2000.00', status: 'available', notes: 'Family-friendly pediatric bay' },
            { roomNumber: 'ER-01', wardName: 'Emergency Care', departmentId: deptByName('General'), roomType: 'emergency', bedCount: 2, occupiedBeds: 0, dailyRate: '3000.00', status: 'available', notes: '24x7 emergency stabilization bay' },
          ])
          .onConflictDoNothing();
      }

      // Seed role-wide notifications if empty
      const notifCount = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications);
      if ((notifCount[0]?.count ?? 0) === 0) {
        await db.insert(notifications).values([
          { role: 'admin', title: 'Pending doctor verification', message: 'One doctor registration is waiting in the approval queue for license verification.', category: 'approvals' },
          { role: 'admin', title: 'Concession review reminder', message: 'Review pending offline billing concession requests in Billing & Concessions.', category: 'billing' },
          { role: 'doctor', title: 'Shared EHR records live', message: 'Centralized patient health profiles, vitals history, and reports are ready for review.', category: 'clinical' },
          { role: 'staff', title: 'Morning vitals round', message: 'Record BP, heart rate, temperature, and SpO2 before physician consultations begin.', category: 'nursing' },
          { role: 'patient', title: 'Health analytics ready', message: 'Track your BMI, weight, blood pressure, heart rate, and blood glucose trends over time.', category: 'health' },
        ]);
      }

      // Seed clearly tagged DEMO centralized EHR data for the demo patient P008 (Aarav Sharma) ONLY
      const [demoPatient] = await db
        .select()
        .from(patients)
        .where(eq(patients.email, 'patient.demo@vijayalaxmi.local'))
        .limit(1);

      if (demoPatient) {
        // Assign demo portrait & baseline centralized medical profile fields if blank
        if (!demoPatient.bloodGroup || !demoPatient.photoUrl) {
          await db
            .update(patients)
            .set({
              bloodGroup: demoPatient.bloodGroup || 'B+',
              photoUrl:
                demoPatient.photoUrl ||
                '/src/assets/images/avatar_patient_male_1798213683043.jpg',
              allergies: demoPatient.allergies || 'Penicillin (mild skin rash)',
              conditions: demoPatient.conditions || 'Borderline hypertension (lifestyle & low-dose monitoring)',
              previousConditions: demoPatient.previousConditions || 'Seasonal allergic rhinitis (2023)',
              pastSurgeries: demoPatient.pastSurgeries || 'Appendectomy (2019, uncomplicated)',
              familyHistory: demoPatient.familyHistory || 'Paternal history of essential hypertension',
              currentMedicalStatus: demoPatient.currentMedicalStatus || 'Stable · Routine Follow-Up',
              updatedAt: new Date(),
            })
            .where(eq(patients.id, demoPatient.id));
        }

        const existingVitals = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(vitalSigns)
          .where(eq(vitalSigns.patientId, demoPatient.id));

        if ((existingVitals[0]?.count ?? 0) === 0) {
          const now = Date.now();
          const dayMs = 86400_000;
          const samples = [
            { daysAgo: 210, w: 74.2, sys: 132, dia: 86, hr: 79, temp: 36.7, spo2: 98, glu: 108, note: 'Initial baseline screening (Demo)' },
            { daysAgo: 150, w: 73.1, sys: 129, dia: 84, hr: 76, temp: 36.6, spo2: 98, glu: 104, note: 'Follow-up after dietary plan (Demo)' },
            { daysAgo: 90, w: 72.0, sys: 126, dia: 82, hr: 74, temp: 36.6, spo2: 99, glu: 99, note: 'Quarterly cardiology check (Demo)' },
            { daysAgo: 45, w: 71.2, sys: 124, dia: 80, hr: 72, temp: 36.5, spo2: 99, glu: 96, note: 'Outpatient nursing vitals (Demo)' },
            { daysAgo: 20, w: 70.6, sys: 122, dia: 79, hr: 71, temp: 36.6, spo2: 99, glu: 94, note: 'Pre-consultation check (Demo)' },
            { daysAgo: 5, w: 70.1, sys: 120, dia: 78, hr: 70, temp: 36.6, spo2: 99, glu: 92, note: 'Recent clinic vitals check (Demo)' },
          ];
          const h = demoPatient.heightM || 1.75;
          for (const s of samples) {
            const bmi = Math.round((s.w / (h * h)) * 100) / 100;
            await db.insert(vitalSigns).values({
              patientId: demoPatient.id,
              recordedByName: 'Nurse Priya Deshpande (Demo)',
              recordedByRole: 'staff',
              recordedAt: new Date(now - s.daysAgo * dayMs),
              heightM: h,
              weightKg: s.w,
              bmi,
              systolicBp: s.sys,
              diastolicBp: s.dia,
              heartRate: s.hr,
              temperatureC: s.temp,
              spo2: s.spo2,
              bloodGlucoseMgDl: s.glu,
              notes: s.note,
              isDemo: true,
            });
          }
        }

        const docRows = await db
          .select()
          .from(doctors)
          .where(eq(doctors.status, 'approved'))
          .orderBy(asc(doctors.id));
        const cardioDoc =
          docRows.find((d) => d.specialty.toLowerCase().includes('cardio')) ?? docRows[0];
        const genDoc =
          docRows.find((d) => d.email === 'doctor.demo@vijayalaxmi.local') ?? docRows[0];

        const existingConds = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(medicalConditions)
          .where(eq(medicalConditions.patientId, demoPatient.id));
        if ((existingConds[0]?.count ?? 0) === 0 && cardioDoc && genDoc) {
          await db.insert(medicalConditions).values([
            {
              patientId: demoPatient.id,
              diagnosedByDoctorId: cardioDoc.id,
              diagnosedByName: cardioDoc.fullName,
              diseaseName: 'Stage 1 Essential Hypertension',
              diagnosisDate: '2026-06-15',
              status: 'managed',
              treatmentInfo: 'Low-sodium DASH diet, brisk walking 30 min/day, low-dose morning therapy.',
              followUpNote: 'Re-check ambulatory blood pressure in 8 weeks.',
              isDemo: true,
            },
            {
              patientId: demoPatient.id,
              diagnosedByDoctorId: genDoc.id,
              diagnosedByName: genDoc.fullName,
              diseaseName: 'Mild Vitamin D Deficiency',
              diagnosisDate: '2026-09-10',
              status: 'monitoring',
              treatmentInfo: 'Weekly oral cholecalciferol supplementation for 8 weeks.',
              followUpNote: 'Repeat serum 25(OH)D lab test after completing course.',
              isDemo: true,
            },
            {
              patientId: demoPatient.id,
              diagnosedByDoctorId: genDoc.id,
              diagnosedByName: genDoc.fullName,
              diseaseName: 'Seasonal Allergic Rhinitis',
              diagnosisDate: '2025-10-04',
              status: 'resolved',
              resolvedByDoctorId: genDoc.id,
              resolvedAt: new Date('2026-01-12'),
              treatmentInfo: 'Completed short course of antihistamine & saline nasal rinse.',
              followUpNote: 'Symptom-free at winter review.',
              isDemo: true,
            },
          ]);
        }

        const existingMeds = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(patientMedications)
          .where(eq(patientMedications.patientId, demoPatient.id));
        if ((existingMeds[0]?.count ?? 0) === 0 && cardioDoc && genDoc) {
          await db.insert(patientMedications).values([
            {
              patientId: demoPatient.id,
              prescribedByDoctorId: cardioDoc.id,
              prescribedByName: cardioDoc.fullName,
              medicineName: 'Telmisartan',
              dosage: '20 mg',
              frequency: 'Once daily (Morning)',
              startDate: '2026-06-16',
              nextDoseSchedule: '08:00 AM daily',
              status: 'active',
              instructions: 'Take after breakfast; monitor morning blood pressure twice weekly.',
              isDemo: true,
            },
            {
              patientId: demoPatient.id,
              prescribedByDoctorId: genDoc.id,
              prescribedByName: genDoc.fullName,
              medicineName: 'Cholecalciferol (Vitamin D3)',
              dosage: '60,000 IU',
              frequency: 'Once weekly',
              startDate: '2026-09-12',
              nextDoseSchedule: 'Sunday 09:00 AM',
              status: 'active',
              instructions: 'Take with a meal for best absorption.',
              isDemo: true,
            },
            {
              patientId: demoPatient.id,
              prescribedByDoctorId: genDoc.id,
              prescribedByName: genDoc.fullName,
              medicineName: 'Omega-3 Fatty Acid',
              dosage: '1000 mg',
              frequency: 'Once daily (Dinner)',
              startDate: '2026-08-01',
              nextDoseSchedule: '08:30 PM daily',
              status: 'active',
              instructions: 'Cardiovascular wellness supplement.',
              isDemo: true,
            },
          ]);
        }

        const existingReports = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(medicalReports)
          .where(eq(medicalReports.patientId, demoPatient.id));
        if ((existingReports[0]?.count ?? 0) === 0 && cardioDoc && genDoc) {
          await db.insert(medicalReports).values([
            {
              patientId: demoPatient.id,
              orderedByDoctorId: genDoc.id,
              orderedByDoctorName: genDoc.fullName,
              departmentId: genDoc.departmentId,
              category: 'blood_test',
              title: 'Comprehensive Metabolic & Lipid Panel',
              reportDate: '2026-11-28',
              status: 'reviewed',
              summary: 'Fasting glucose 92 mg/dL, LDL 104 mg/dL, HDL 52 mg/dL, HbA1c 5.3%.',
              findings: 'All primary metabolic markers within healthy target ranges. Continue lifestyle management.',
              referenceCode: 'LAB-2026-4410',
              isDemo: true,
            },
            {
              patientId: demoPatient.id,
              orderedByDoctorId: cardioDoc.id,
              orderedByDoctorName: cardioDoc.fullName,
              departmentId: cardioDoc.departmentId,
              category: 'ecg',
              title: '12-Lead Resting ECG',
              reportDate: '2026-10-14',
              status: 'reviewed',
              summary: 'Normal sinus rhythm at 71 bpm; no ischemic ST-T changes.',
              findings: 'Healthy resting cardiac tracing; repeat annually or if symptomatic.',
              referenceCode: 'ECG-2026-1182',
              isDemo: true,
            },
            {
              patientId: demoPatient.id,
              orderedByDoctorId: genDoc.id,
              orderedByDoctorName: genDoc.fullName,
              departmentId: genDoc.departmentId,
              category: 'xray',
              title: 'Chest X-Ray (PA View)',
              reportDate: '2026-12-08',
              status: 'available',
              summary: 'Clear bilateral lung fields and normal cardiothoracic ratio.',
              findings: 'No pleural effusion or acute parenchymal opacity observed.',
              referenceCode: 'RAD-2026-2901',
              isDemo: true,
            },
            {
              patientId: demoPatient.id,
              orderedByDoctorId: cardioDoc.id,
              orderedByDoctorName: cardioDoc.fullName,
              departmentId: cardioDoc.departmentId,
              category: 'mri',
              title: 'Baseline Cardiac Follow-Up Screening',
              reportDate: '2026-12-22',
              status: 'pending',
              summary: 'Scheduled imaging review ordered during cardiology check.',
              findings: 'Awaiting radiology upload.',
              referenceCode: 'MRI-2026-0814',
              isDemo: true,
            },
          ]);
        }

        const existingAudit = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(medicalRecordAuditLogs)
          .where(eq(medicalRecordAuditLogs.patientId, demoPatient.id));
        if ((existingAudit[0]?.count ?? 0) === 0 && cardioDoc && genDoc) {
          await db.insert(medicalRecordAuditLogs).values([
            {
              patientId: demoPatient.id,
              actorName: cardioDoc.fullName,
              actorRole: 'doctor',
              section: 'condition',
              recordId: '1',
              action: 'CONDITION_DIAGNOSED',
              summary: 'Recorded Stage 1 Essential Hypertension on shared patient profile.',
              newValue: 'managed',
            },
            {
              patientId: demoPatient.id,
              actorName: 'Nurse Priya Deshpande (Demo)',
              actorRole: 'staff',
              section: 'vitals',
              recordId: 'latest',
              action: 'VITALS_RECORDED',
              summary: 'Recorded clinic vitals: BP 120/78, HR 70 bpm, SpO2 99%, Weight 70.1 kg.',
              newValue: '120/78 mmHg',
            },
          ]);
        }
      }
    } catch (err) {
      console.error('Demo EHR seed error:', err);
      ehrSeedPromise = null;
    }
  })();

  return ehrSeedPromise;
}

async function canReadPatientEhr(user: DbUserContext, patientId: number): Promise<boolean> {
  if (user.role === 'admin') return true;
  if (user.role === 'patient') return user.patientProfileId === patientId;
  if (user.role === 'staff') return isStaffApproved(user) && user.staffCanViewClinicalRecords;
  if (user.role === 'doctor') {
    if (user.doctorStatus !== 'approved' || !user.doctorIsActive || !user.doctorProfileId) return false;
    const [appointmentAccess] = await db.select({ id: appointments.id }).from(appointments)
      .where(and(eq(appointments.patientId, patientId), eq(appointments.doctorId, user.doctorProfileId))).limit(1);
    if (appointmentAccess) return true;
    const [consultationAccess] = await db.select({ id: consultations.id }).from(consultations)
      .where(and(eq(consultations.patientId, patientId), eq(consultations.doctorId, user.doctorProfileId))).limit(1);
    return Boolean(consultationAccess);
  }
  return false;
}

function canEditMedicalProfile(user: DbUserContext): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'doctor') return user.doctorStatus === 'approved' && user.doctorIsActive;
  if (user.role === 'staff') return isStaffApproved(user) && user.staffCanManagePatients;
  return false;
}

function canResolveCondition(user: DbUserContext): boolean {
  return (
    user.role === 'doctor' && user.doctorStatus === 'approved' && user.doctorIsActive
  );
}

async function logEhrAudit(params: {
  patientId: number;
  actor: DbUserContext;
  section: string;
  recordId?: string | number;
  action: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
}): Promise<void> {
  try {
    await db.insert(medicalRecordAuditLogs).values({
      patientId: params.patientId,
      actorUserId: params.actor.id,
      actorName: params.actor.fullName,
      actorRole: params.actor.role,
      section: params.section,
      recordId: params.recordId !== undefined ? String(params.recordId) : '',
      action: params.action,
      summary: params.summary,
      previousValue: params.previousValue ?? '',
      newValue: params.newValue ?? '',
    });
  } catch (err) {
    console.error('EHR audit write failed:', err);
  }
}

// ---------------- CENTRALIZED PATIENT HEALTH PROFILE ----------------

ehrRouter.get('/ehr/patients/:id', requireAuth, async (req: AuthRequest, res) => {
  await ensureDevEhrDemoData();
  const patientId = Number(req.params.id);
  const user = req.authUser!;
  if (!Number.isInteger(patientId) || patientId <= 0) {
    res.status(400).json({ error: 'Invalid patient ID.' });
    return;
  }
  if (!(await canReadPatientEhr(user, patientId))) {
    res.status(403).json({ error: 'You are not authorized to access this patient health profile.' });
    return;
  }

  try {
    const [patient] = await db
      .select()
      .from(patients)
      .where(eq(patients.id, patientId))
      .limit(1);
    if (!patient) {
      res.status(404).json({ error: 'Patient record not found.' });
      return;
    }

    const [
      vitalsRows,
      condRows,
      medRows,
      adminRows,
      reportRows,
      consultRows,
      rxRows,
      aptRows,
      roomAssignRows,
      auditRows,
    ] = await Promise.all([
      db
        .select()
        .from(vitalSigns)
        .where(eq(vitalSigns.patientId, patientId))
        .orderBy(asc(vitalSigns.recordedAt)),
      db
        .select()
        .from(medicalConditions)
        .where(eq(medicalConditions.patientId, patientId))
        .orderBy(desc(medicalConditions.diagnosisDate)),
      db
        .select()
        .from(patientMedications)
        .where(eq(patientMedications.patientId, patientId))
        .orderBy(desc(patientMedications.createdAt)),
      db
        .select()
        .from(medicationAdministrations)
        .where(eq(medicationAdministrations.patientId, patientId))
        .orderBy(desc(medicationAdministrations.administeredAt))
        .limit(30),
      db
        .select({
          id: medicalReports.id,
          patientId: medicalReports.patientId,
          orderedByDoctorId: medicalReports.orderedByDoctorId,
          orderedByDoctorName: medicalReports.orderedByDoctorName,
          departmentId: medicalReports.departmentId,
          departmentName: departments.name,
          category: medicalReports.category,
          title: medicalReports.title,
          reportDate: medicalReports.reportDate,
          status: medicalReports.status,
          summary: medicalReports.summary,
          findings: medicalReports.findings,
          referenceCode: medicalReports.referenceCode,
          isDemo: medicalReports.isDemo,
        })
        .from(medicalReports)
        .leftJoin(departments, eq(medicalReports.departmentId, departments.id))
        .where(eq(medicalReports.patientId, patientId))
        .orderBy(desc(medicalReports.reportDate)),
      db
        .select({
          id: consultations.id,
          appointmentId: consultations.appointmentId,
          doctorId: consultations.doctorId,
          doctorName: doctors.fullName,
          doctorSpecialty: doctors.specialty,
          doctorPhotoUrl: doctors.photoUrl,
          departmentName: departments.name,
          consultationDate: consultations.consultationDate,
          diagnosis: consultations.diagnosis,
          treatmentPlan: consultations.treatmentPlan,
          clinicalNotes: consultations.clinicalNotes,
          followUpRecommendation: consultations.followUpRecommendation,
          followUpDate: consultations.followUpDate,
          status: consultations.status,
        })
        .from(consultations)
        .innerJoin(doctors, eq(consultations.doctorId, doctors.id))
        .innerJoin(departments, eq(doctors.departmentId, departments.id))
        .where(eq(consultations.patientId, patientId))
        .orderBy(desc(consultations.consultationDate)),
      db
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
        .where(eq(prescriptions.patientId, patientId))
        .orderBy(desc(prescriptions.issuedDate)),
      db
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
        })
        .from(appointments)
        .innerJoin(patients, eq(appointments.patientId, patients.id))
        .innerJoin(doctors, eq(appointments.doctorId, doctors.id))
        .innerJoin(departments, eq(appointments.departmentId, departments.id))
        .where(eq(appointments.patientId, patientId))
        .orderBy(desc(appointments.appointmentDate)),
      db
        .select({
          assignmentId: roomAssignments.id,
          roomNumber: hospitalRooms.roomNumber,
          wardName: hospitalRooms.wardName,
          bedLabel: roomAssignments.bedLabel,
          admittedAt: roomAssignments.admittedAt,
        })
        .from(roomAssignments)
        .innerJoin(hospitalRooms, eq(roomAssignments.roomId, hospitalRooms.id))
        .where(
          and(
            eq(roomAssignments.patientId, patientId),
            eq(roomAssignments.status, 'active'),
          ),
        )
        .limit(1),
      db
        .select()
        .from(medicalRecordAuditLogs)
        .where(eq(medicalRecordAuditLogs.patientId, patientId))
        .orderBy(desc(medicalRecordAuditLogs.createdAt))
        .limit(40),
    ]);

    const rxIds = rxRows.map((r) => r.id);
    const items =
      rxIds.length > 0
        ? await db.select().from(prescriptionItems)
        : [];
    const itemsByRx = new Map<number, typeof items>();
    for (const item of items) {
      if (!rxIds.includes(item.prescriptionId)) continue;
      const list = itemsByRx.get(item.prescriptionId) ?? [];
      list.push(item);
      itemsByRx.set(item.prescriptionId, list);
    }

    const containsDemoData =
      vitalsRows.some((v) => v.isDemo) ||
      condRows.some((c) => c.isDemo) ||
      medRows.some((m) => m.isDemo) ||
      reportRows.some((r) => r.isDemo);

    res.json({
      ehr: {
        patient,
        vitals: vitalsRows,
        conditions: condRows,
        medications: medRows,
        administrations: adminRows,
        reports: reportRows,
        consultations: consultRows.map((c) => ({
          ...c,
          isOwnEncounter: user.role === 'doctor' && user.doctorProfileId === c.doctorId,
          // Preserve doctor-to-doctor privacy on draft notes while keeping shared diagnoses visible
          clinicalNotes:
            c.status === 'draft' &&
            user.role === 'doctor' &&
            user.doctorProfileId !== c.doctorId
              ? 'Draft encounter notes remain private to the attending physician until finalized.'
              : c.clinicalNotes,
        })),
        prescriptions: rxRows.map((r) => ({ ...r, items: itemsByRx.get(r.id) ?? [] })),
        appointments: aptRows,
        activeRoom: roomAssignRows[0] ?? null,
        auditLogs: auditRows,
        containsDemoData,
      },
    });
  } catch (err) {
    console.error('EHR load error:', err);
    res.status(500).json({ error: 'Unable to load centralized patient health profile.' });
  }
});

// Update centralized common medical profile (blood group, allergies, past surgeries, family history)
ehrRouter.patch('/ehr/patients/:id/profile', requireAuth, async (req: AuthRequest, res) => {
  const patientId = Number(req.params.id);
  const user = req.authUser!;
  if (!Number.isInteger(patientId) || patientId <= 0) {
    res.status(400).json({ error: 'Invalid patient ID.' });
    return;
  }
  const isSelfPatient = user.role === 'patient' && user.patientProfileId === patientId;
  if (!canEditMedicalProfile(user) && !isSelfPatient) {
    res.status(403).json({ error: 'You do not have permission to update this medical profile.' });
    return;
  }

  const schema = z.object({
    bloodGroup: z.string().trim().max(10).optional(),
    phone: z.string().trim().max(40).optional(),
    emergencyContact: z.string().trim().max(120).optional(),
    allergies: z.string().trim().max(600).optional(),
    conditions: z.string().trim().max(800).optional(),
    previousConditions: z.string().trim().max(800).optional(),
    pastSurgeries: z.string().trim().max(800).optional(),
    familyHistory: z.string().trim().max(800).optional(),
    currentMedicalStatus: z.string().trim().max(120).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid medical profile details.' });
    return;
  }

  try {
    const [existing] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Patient not found.' });
      return;
    }

    const patch: Partial<typeof patients.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (parsed.data.bloodGroup !== undefined) patch.bloodGroup = parsed.data.bloodGroup;
    if (parsed.data.phone !== undefined) patch.phone = parsed.data.phone;
    if (parsed.data.emergencyContact !== undefined) patch.emergencyContact = parsed.data.emergencyContact;
    if (parsed.data.allergies !== undefined) patch.allergies = parsed.data.allergies;
    // Patients cannot override physician-maintained clinical status fields
    if (!isSelfPatient) {
      if (parsed.data.conditions !== undefined) patch.conditions = parsed.data.conditions;
      if (parsed.data.previousConditions !== undefined) patch.previousConditions = parsed.data.previousConditions;
      if (parsed.data.pastSurgeries !== undefined) patch.pastSurgeries = parsed.data.pastSurgeries;
      if (parsed.data.familyHistory !== undefined) patch.familyHistory = parsed.data.familyHistory;
      if (parsed.data.currentMedicalStatus !== undefined) patch.currentMedicalStatus = parsed.data.currentMedicalStatus;
    }

    const [updated] = await db
      .update(patients)
      .set(patch)
      .where(eq(patients.id, patientId))
      .returning();

    await logEhrAudit({
      patientId,
      actor: user,
      section: 'medical_profile',
      recordId: updated.patientCode,
      action: 'PROFILE_UPDATED',
      summary: `Updated shared profile fields: ${Object.keys(parsed.data).join(', ')}`,
      previousValue: existing.allergies,
      newValue: updated.allergies,
    });

    res.json({ patient: updated });
  } catch (err) {
    console.error('Medical profile update failed:', err);
    res.status(500).json({ error: 'Unable to update patient medical profile.' });
  }
});

// Append immutable vital signs record (auto-updates patient current BMI/height/weight)
ehrRouter.post(
  '/ehr/patients/:id/vitals',
  requireAuth,
  requireRole('admin', 'doctor', 'staff'),
  async (req: AuthRequest, res) => {
    const patientId = Number(req.params.id);
    const user = req.authUser!;
    if (!(user.role === 'admin' || (user.role === 'doctor' && user.doctorStatus === 'approved' && user.doctorIsActive) || (user.role === 'staff' && isStaffApproved(user) && user.staffCanRecordVitals))) {
      res.status(403).json({ error: 'You do not have permission to record clinical vitals.' });
      return;
    }
    if (!Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid patient ID.' });
      return;
    }

    const schema = z.object({
      heightM: z.number().min(0.4).max(2.6),
      weightKg: z.number().min(1).max(400),
      systolicBp: z.number().int().min(50).max(280).nullable().optional(),
      diastolicBp: z.number().int().min(30).max(180).nullable().optional(),
      heartRate: z.number().int().min(30).max(240).nullable().optional(),
      temperatureC: z.number().min(32).max(43).nullable().optional(),
      spo2: z.number().int().min(50).max(100).nullable().optional(),
      bloodGlucoseMgDl: z.number().min(20).max(800).nullable().optional(),
      notes: z.string().trim().max(400).optional().default(''),
    }).superRefine((data, ctx) => {
      const hasSys = data.systolicBp !== undefined && data.systolicBp !== null;
      const hasDia = data.diastolicBp !== undefined && data.diastolicBp !== null;
      if (hasSys !== hasDia) ctx.addIssue({ code: 'custom', path: [hasSys ? 'diastolicBp' : 'systolicBp'], message: 'Enter both systolic and diastolic blood pressure values.' });
      if (hasSys && hasDia && data.systolicBp! <= data.diastolicBp!) ctx.addIssue({ code: 'custom', path: ['systolicBp'], message: 'Systolic pressure must be greater than diastolic pressure.' });
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter valid clinical vital sign measurements.' });
      return;
    }

    try {
      const [pat] = await db.select().from(patients).where(eq(patients.id, patientId)).limit(1);
      if (!pat) {
        res.status(404).json({ error: 'Patient not found.' });
        return;
      }
      if (!(await canReadPatientEhr(user, patientId))) {
        res.status(403).json({ error: 'You are not assigned to this patient.' });
        return;
      }
      const calc = computePatientVitals(parsed.data.heightM, parsed.data.weightKg);

      const created = await db.transaction(async (tx) => {
        const [vital] = await tx
          .insert(vitalSigns)
          .values({
            patientId,
            recordedByUserId: user.id,
            recordedByName: user.fullName,
            recordedByRole: user.role,
            heightM: parsed.data.heightM,
            weightKg: parsed.data.weightKg,
            bmi: calc.bmi,
            systolicBp: parsed.data.systolicBp ?? null,
            diastolicBp: parsed.data.diastolicBp ?? null,
            heartRate: parsed.data.heartRate ?? null,
            temperatureC: parsed.data.temperatureC ?? null,
            spo2: parsed.data.spo2 ?? null,
            bloodGlucoseMgDl: parsed.data.bloodGlucoseMgDl ?? null,
            notes: parsed.data.notes,
            isDemo: false,
          })
          .returning();

        await tx
          .update(patients)
          .set({
            heightM: parsed.data.heightM,
            weightKg: parsed.data.weightKg,
            bmi: calc.bmi,
            bmiVerdict: calc.verdict,
            updatedAt: new Date(),
          })
          .where(eq(patients.id, patientId));

        return vital;
      });

      await logEhrAudit({
        patientId,
        actor: user,
        section: 'vitals',
        recordId: created.id,
        action: 'VITALS_RECORDED',
        summary: `BMI ${calc.bmi} (${calc.verdict}), Weight ${parsed.data.weightKg}kg${parsed.data.systolicBp ? `, BP ${parsed.data.systolicBp}/${parsed.data.diastolicBp}` : ''}`,
        previousValue: `BMI ${pat.bmi}`,
        newValue: `BMI ${calc.bmi}`,
      });

      res.status(201).json({ vital: created, bmi: calc.bmi, verdict: calc.verdict });
    } catch (err) {
      console.error('Record vitals failed:', err);
      res.status(500).json({ error: 'Unable to save vital signs.' });
    }
  },
);

// Medical Conditions (only approved doctors can mark resolved!)
ehrRouter.post(
  '/ehr/patients/:id/conditions',
  requireAuth,
  requireRole('admin', 'doctor'),
  async (req: AuthRequest, res) => {
    const patientId = Number(req.params.id);
    const user = req.authUser!;
    const schema = z.object({
      diseaseName: z.string().trim().min(2).max(160),
      diagnosisDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(['active', 'managed', 'monitoring']).default('active'),
      treatmentInfo: z.string().trim().max(600).optional().default(''),
      followUpNote: z.string().trim().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid condition details.' });
      return;
    }

    try {
      const [created] = await db
        .insert(medicalConditions)
        .values({
          patientId,
          diagnosedByDoctorId: user.doctorProfileId ?? null,
          diagnosedByName: user.fullName,
          diseaseName: parsed.data.diseaseName,
          diagnosisDate: parsed.data.diagnosisDate,
          status: parsed.data.status,
          treatmentInfo: parsed.data.treatmentInfo,
          followUpNote: parsed.data.followUpNote,
          isDemo: false,
        })
        .returning();

      await logEhrAudit({
        patientId,
        actor: user,
        section: 'condition',
        recordId: created.id,
        action: 'CONDITION_ADDED',
        summary: `Diagnosed ${created.diseaseName} (${created.status})`,
        newValue: created.status,
      });

      res.status(201).json({ condition: created });
    } catch (err) {
      console.error('Add condition failed:', err);
      res.status(500).json({ error: 'Unable to record medical condition.' });
    }
  },
);

ehrRouter.patch(
  '/ehr/conditions/:cid',
  requireAuth,
  requireRole('admin', 'doctor'),
  async (req: AuthRequest, res) => {
    const cid = Number(req.params.cid);
    const user = req.authUser!;
    const schema = z.object({
      status: z.enum(['active', 'managed', 'monitoring', 'resolved']),
      treatmentInfo: z.string().trim().max(600).optional(),
      followUpNote: z.string().trim().max(400).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(cid) || cid <= 0) {
      res.status(400).json({ error: 'Invalid condition update.' });
      return;
    }

    if (parsed.data.status === 'resolved' && !canResolveCondition(user)) {
      res.status(403).json({
        error: 'Only an approved physician can mark a diagnosed condition as resolved.',
      });
      return;
    }

    try {
      const [existing] = await db
        .select()
        .from(medicalConditions)
        .where(eq(medicalConditions.id, cid))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Medical condition not found.' });
        return;
      }

      const [updated] = await db
        .update(medicalConditions)
        .set({
          status: parsed.data.status,
          treatmentInfo: parsed.data.treatmentInfo ?? existing.treatmentInfo,
          followUpNote: parsed.data.followUpNote ?? existing.followUpNote,
          resolvedByDoctorId:
            parsed.data.status === 'resolved' ? user.doctorProfileId : existing.resolvedByDoctorId,
          resolvedAt: parsed.data.status === 'resolved' ? new Date() : existing.resolvedAt,
          updatedAt: new Date(),
        })
        .where(eq(medicalConditions.id, cid))
        .returning();

      await logEhrAudit({
        patientId: existing.patientId,
        actor: user,
        section: 'condition',
        recordId: cid,
        action: 'CONDITION_STATUS_UPDATED',
        summary: `${existing.diseaseName}: ${existing.status} → ${updated.status}`,
        previousValue: existing.status,
        newValue: updated.status,
      });

      res.json({ condition: updated });
    } catch (err) {
      console.error('Update condition failed:', err);
      res.status(500).json({ error: 'Unable to update condition.' });
    }
  },
);

// Medications & Nurse Administration Records
ehrRouter.post(
  '/ehr/patients/:id/medications',
  requireAuth,
  requireRole('admin', 'doctor'),
  async (req: AuthRequest, res) => {
    const patientId = Number(req.params.id);
    const user = req.authUser!;
    const schema = z.object({
      medicineName: z.string().trim().min(2).max(160),
      dosage: z.string().trim().min(1).max(80),
      frequency: z.string().trim().min(1).max(100),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      nextDoseSchedule: z.string().trim().max(80).optional().default(''),
      instructions: z.string().trim().max(400).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid medication details.' });
      return;
    }

    try {
      const [created] = await db
        .insert(patientMedications)
        .values({
          patientId,
          prescribedByDoctorId: user.doctorProfileId ?? null,
          prescribedByName: user.fullName,
          medicineName: parsed.data.medicineName,
          dosage: parsed.data.dosage,
          frequency: parsed.data.frequency,
          startDate: parsed.data.startDate,
          endDate: parsed.data.endDate ?? null,
          nextDoseSchedule: parsed.data.nextDoseSchedule,
          instructions: parsed.data.instructions,
          status: 'active',
          isDemo: false,
        })
        .returning();

      await logEhrAudit({
        patientId,
        actor: user,
        section: 'medication',
        recordId: created.id,
        action: 'MEDICATION_PRESCRIBED',
        summary: `Prescribed ${created.medicineName} ${created.dosage} (${created.frequency})`,
        newValue: 'active',
      });

      res.status(201).json({ medication: created });
    } catch (err) {
      console.error('Prescribe medication failed:', err);
      res.status(500).json({ error: 'Unable to save medication.' });
    }
  },
);

ehrRouter.post(
  '/ehr/medications/:mid/administer',
  requireAuth,
  requireRole('admin', 'doctor', 'staff'),
  async (req: AuthRequest, res) => {
    const mid = Number(req.params.mid);
    const user = req.authUser!;
    if (!(user.role === 'admin' || (user.role === 'doctor' && user.doctorStatus === 'approved' && user.doctorIsActive) || (user.role === 'staff' && isStaffApproved(user) && user.staffCanAdministerMedication))) {
      res.status(403).json({ error: 'You do not have permission to administer medication.' });
      return;
    }
    const schema = z.object({
      doseGiven: z.string().trim().min(1).max(120),
      notes: z.string().trim().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(mid) || mid <= 0) {
      res.status(400).json({ error: 'Invalid administration log.' });
      return;
    }

    try {
      const [med] = await db
        .select()
        .from(patientMedications)
        .where(eq(patientMedications.id, mid))
        .limit(1);
      if (!med) {
        res.status(404).json({ error: 'Medication not found.' });
        return;
      }
      if (!(await canReadPatientEhr(user, med.patientId))) {
        res.status(403).json({ error: 'You are not assigned to this patient.' });
        return;
      }
      const today = new Date().toISOString().slice(0, 10);
      if (med.status !== 'active' || med.startDate > today || (med.endDate && med.endDate < today)) {
        res.status(409).json({ error: 'This medication is not active within its prescribed date range.' });
        return;
      }

      const [log] = await db
        .insert(medicationAdministrations)
        .values({
          medicationId: mid,
          patientId: med.patientId,
          administeredByUserId: user.id,
          administeredByName: user.fullName,
          doseGiven: parsed.data.doseGiven,
          notes: parsed.data.notes,
        })
        .returning();

      await logEhrAudit({
        patientId: med.patientId,
        actor: user,
        section: 'medication',
        recordId: mid,
        action: 'DOSE_ADMINISTERED',
        summary: `Administered ${parsed.data.doseGiven} of ${med.medicineName}`,
        newValue: parsed.data.doseGiven,
      });

      res.status(201).json({ administration: log });
    } catch (err) {
      console.error('Administration log failed:', err);
      res.status(500).json({ error: 'Unable to record dose administration.' });
    }
  },
);

// Medical Reports
ehrRouter.post(
  '/ehr/patients/:id/reports',
  requireAuth,
  requireRole('admin', 'doctor', 'staff'),
  async (req: AuthRequest, res) => {
    const patientId = Number(req.params.id);
    const user = req.authUser!;
    const schema = z.object({
      category: z.enum(['blood_test', 'xray', 'mri', 'ct_scan', 'ecg', 'other']),
      title: z.string().trim().min(2).max(160),
      reportDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(['pending', 'available', 'reviewed']).default('pending'),
      summary: z.string().trim().max(800).optional().default(''),
      findings: z.string().trim().max(1200).optional().default(''),
      referenceCode: z.string().trim().max(60).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(patientId) || patientId <= 0) {
      res.status(400).json({ error: 'Invalid medical report details.' });
      return;
    }

    try {
      const [created] = await db
        .insert(medicalReports)
        .values({
          patientId,
          orderedByDoctorId: user.doctorProfileId ?? null,
          orderedByDoctorName: user.fullName,
          departmentId: user.staffDepartmentId ?? null,
          category: parsed.data.category,
          title: parsed.data.title,
          reportDate: parsed.data.reportDate,
          status: parsed.data.status,
          summary: parsed.data.summary,
          findings: parsed.data.findings,
          referenceCode: parsed.data.referenceCode || `RPT-${Date.now().toString().slice(-6)}`,
          isDemo: false,
        })
        .returning();

      await logEhrAudit({
        patientId,
        actor: user,
        section: 'report',
        recordId: created.id,
        action: 'REPORT_CREATED',
        summary: `Added ${created.category} report: ${created.title} (${created.status})`,
        newValue: created.status,
      });

      res.status(201).json({ report: created });
    } catch (err) {
      console.error('Create report failed:', err);
      res.status(500).json({ error: 'Unable to save medical report.' });
    }
  },
);

// ---------------- HOSPITAL ROOMS & BED ASSIGNMENTS ----------------

ehrRouter.get(
  '/ehr/rooms',
  requireAuth,
  requireRole('admin', 'staff', 'doctor'),
  async (_req, res) => {
    await ensureDevEhrDemoData();
    try {
      const [rooms, activeAssigns] = await Promise.all([
        db
          .select({
            id: hospitalRooms.id,
            roomNumber: hospitalRooms.roomNumber,
            wardName: hospitalRooms.wardName,
            departmentId: hospitalRooms.departmentId,
            departmentName: departments.name,
            roomType: hospitalRooms.roomType,
            bedCount: hospitalRooms.bedCount,
            occupiedBeds: hospitalRooms.occupiedBeds,
            dailyRate: hospitalRooms.dailyRate,
            status: hospitalRooms.status,
            notes: hospitalRooms.notes,
          })
          .from(hospitalRooms)
          .leftJoin(departments, eq(hospitalRooms.departmentId, departments.id))
          .orderBy(asc(hospitalRooms.roomNumber)),
        db
          .select({
            assignmentId: roomAssignments.id,
            roomId: roomAssignments.roomId,
            patientId: roomAssignments.patientId,
            patientCode: patients.patientCode,
            patientName: patients.name,
            bedLabel: roomAssignments.bedLabel,
            admittedAt: roomAssignments.admittedAt,
            notes: roomAssignments.notes,
          })
          .from(roomAssignments)
          .innerJoin(patients, eq(roomAssignments.patientId, patients.id))
          .where(eq(roomAssignments.status, 'active')),
      ]);

      const byRoom = new Map<number, typeof activeAssigns>();
      for (const a of activeAssigns) {
        const list = byRoom.get(a.roomId) ?? [];
        list.push(a);
        byRoom.set(a.roomId, list);
      }

      res.json({
        rooms: rooms.map((r) => ({
          ...r,
          activeAssignments: byRoom.get(r.id) ?? [],
        })),
      });
    } catch (err) {
      console.error('Load rooms failed:', err);
      res.status(500).json({ error: 'Unable to load hospital rooms.' });
    }
  },
);

ehrRouter.post(
  '/ehr/rooms',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const schema = z.object({
      roomNumber: z.string().trim().min(2).max(20),
      wardName: z.string().trim().min(2).max(100),
      departmentId: z.number().int().positive().nullable().optional(),
      roomType: z.enum(['general_ward', 'semi_private', 'private', 'icu', 'emergency', 'pediatric']),
      bedCount: z.number().int().min(1).max(20),
      dailyRate: z.number().nonnegative().max(100000),
      notes: z.string().trim().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid room details.' });
      return;
    }
    try {
      const [room] = await db
        .insert(hospitalRooms)
        .values({
          roomNumber: parsed.data.roomNumber.toUpperCase(),
          wardName: parsed.data.wardName,
          departmentId: parsed.data.departmentId ?? null,
          roomType: parsed.data.roomType,
          bedCount: parsed.data.bedCount,
          occupiedBeds: 0,
          dailyRate: parsed.data.dailyRate.toFixed(2),
          status: 'available',
          notes: parsed.data.notes,
        })
        .returning();
      res.status(201).json({ room });
    } catch {
      res.status(409).json({ error: 'Room number already exists.' });
    }
  },
);

ehrRouter.post(
  '/ehr/rooms/:roomId/assign',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const roomId = Number(req.params.roomId);
    const user = req.authUser!;
    const schema = z.object({
      patientId: z.number().int().positive(),
      bedLabel: z.string().trim().min(1).max(30).default('Bed 1'),
      notes: z.string().trim().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(roomId) || roomId <= 0) {
      res.status(400).json({ error: 'Invalid room assignment details.' });
      return;
    }

    try {
      const assignment = await db.transaction(async (tx) => {
        const [room] = await tx
          .select()
          .from(hospitalRooms)
          .where(eq(hospitalRooms.id, roomId))
          .limit(1);
        if (!room) throw new Error('NOT_FOUND');
        if (room.occupiedBeds >= room.bedCount) throw new Error('ROOM_FULL');

        const [created] = await tx
          .insert(roomAssignments)
          .values({
            patientId: parsed.data.patientId,
            roomId,
            bedLabel: parsed.data.bedLabel,
            assignedByUserId: user.id,
            status: 'active',
            notes: parsed.data.notes,
          })
          .returning();

        const nextOcc = room.occupiedBeds + 1;
        await tx
          .update(hospitalRooms)
          .set({
            occupiedBeds: nextOcc,
            status: nextOcc >= room.bedCount ? 'occupied' : 'available',
            updatedAt: new Date(),
          })
          .where(eq(hospitalRooms.id, roomId));

        return { created, roomNumber: room.roomNumber };
      });

      await logEhrAudit({
        patientId: parsed.data.patientId,
        actor: user,
        section: 'room',
        recordId: assignment.created.id,
        action: 'PATIENT_ADMITTED',
        summary: `Assigned to Room ${assignment.roomNumber} (${parsed.data.bedLabel})`,
        newValue: assignment.roomNumber,
      });

      res.status(201).json({ assignment: assignment.created });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NOT_FOUND') {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }
      if (msg === 'ROOM_FULL') {
        res.status(409).json({ error: 'No beds currently available in this room.' });
        return;
      }
      console.error('Assign bed failed:', err);
      res.status(500).json({ error: 'Unable to assign bed.' });
    }
  },
);

ehrRouter.post(
  '/ehr/room-assignments/:id/discharge',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    const user = req.authUser!;
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid assignment ID.' });
      return;
    }

    try {
      const result = await db.transaction(async (tx) => {
        const [assign] = await tx
          .select()
          .from(roomAssignments)
          .where(and(eq(roomAssignments.id, id), eq(roomAssignments.status, 'active')))
          .limit(1);
        if (!assign) return null;

        const [updated] = await tx
          .update(roomAssignments)
          .set({ status: 'discharged', dischargedAt: new Date() })
          .where(eq(roomAssignments.id, id))
          .returning();

        const [room] = await tx
          .select()
          .from(hospitalRooms)
          .where(eq(hospitalRooms.id, assign.roomId))
          .limit(1);
        if (room) {
          const nextOcc = Math.max(0, room.occupiedBeds - 1);
          await tx
            .update(hospitalRooms)
            .set({
              occupiedBeds: nextOcc,
              status: 'available',
              updatedAt: new Date(),
            })
            .where(eq(hospitalRooms.id, room.id));
        }

        return { updated, roomNumber: room?.roomNumber ?? '' };
      });

      if (!result) {
        res.status(404).json({ error: 'Active bed assignment not found.' });
        return;
      }

      await logEhrAudit({
        patientId: result.updated.patientId,
        actor: user,
        section: 'room',
        recordId: result.updated.id,
        action: 'PATIENT_DISCHARGED',
        summary: `Discharged from Room ${result.roomNumber} (${result.updated.bedLabel})`,
        previousValue: result.roomNumber,
        newValue: 'discharged',
      });

      res.json({ assignment: result.updated });
    } catch (err) {
      console.error('Discharge failed:', err);
      res.status(500).json({ error: 'Unable to discharge patient.' });
    }
  },
);

// ---------------- PHARMACY OVERVIEW ----------------

ehrRouter.get(
  '/ehr/pharmacy',
  requireAuth,
  requireRole('admin', 'staff', 'doctor'),
  async (_req, res) => {
    await ensureDevEhrDemoData();
    try {
      const meds = await db
        .select({
          id: patientMedications.id,
          patientId: patientMedications.patientId,
          patientCode: patients.patientCode,
          patientName: patients.name,
          medicineName: patientMedications.medicineName,
          dosage: patientMedications.dosage,
          frequency: patientMedications.frequency,
          prescribedByName: patientMedications.prescribedByName,
          startDate: patientMedications.startDate,
          nextDoseSchedule: patientMedications.nextDoseSchedule,
          status: patientMedications.status,
          isDemo: patientMedications.isDemo,
        })
        .from(patientMedications)
        .innerJoin(patients, eq(patientMedications.patientId, patients.id))
        .orderBy(desc(patientMedications.createdAt))
        .limit(80);

      res.json({ medications: meds });
    } catch (err) {
      console.error('Pharmacy error:', err);
      res.status(500).json({ error: 'Unable to load pharmacy records.' });
    }
  },
);

// ---------------- NOTIFICATIONS ----------------

ehrRouter.get('/ehr/notifications', requireAuth, async (req: AuthRequest, res) => {
  await ensureDevEhrDemoData();
  const user = req.authUser!;
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(
        or(
          eq(notifications.userId, user.id),
          and(isNull(notifications.userId), eq(notifications.role, user.role)),
        ),
      )
      .orderBy(desc(notifications.createdAt))
      .limit(20);
    res.json({ notifications: rows });
  } catch (err) {
    console.error('Notifications error:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

ehrRouter.post('/ehr/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid notification ID.' });
    return;
  }
  try {
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id))
      .returning();
    res.json({ notification: updated });
  } catch {
    res.status(500).json({ error: 'Unable to mark notification read.' });
  }
});

// ---------------- DOCTOR SUMMARY KPIs ----------------

ehrRouter.get(
  '/ehr/doctor/summary',
  requireAuth,
  requireRole('doctor'),
  async (req: AuthRequest, res) => {
    await ensureDevEhrDemoData();
    const user = req.authUser!;
    const doctorId = user.doctorProfileId!;
    const today = new Date().toISOString().slice(0, 10);

    try {
      const [aptRows, pendingReports, totalPatients] = await Promise.all([
        db.select().from(appointments).where(eq(appointments.doctorId, doctorId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(medicalReports)
          .where(eq(medicalReports.status, 'pending')),
        db.select({ count: sql<number>`count(*)::int` }).from(patients),
      ]);

      const assignedSet = new Set(aptRows.map((a) => a.patientId));
      res.json({
        summary: {
          assignedPatients: assignedSet.size || totalPatients[0]?.count || 0,
          totalHospitalPatients: totalPatients[0]?.count ?? 0,
          todaysAppointments: aptRows.filter((a) => a.appointmentDate === today).length,
          upcomingConsultations: aptRows.filter((a) =>
            ['requested', 'pending_confirmation', 'confirmed', 'checked_in', 'in_consultation'].includes(a.status),
          ).length,
          completedConsultations: aptRows.filter((a) => a.status === 'completed').length,
          pendingReports: pendingReports[0]?.count ?? 0,
        },
      });
    } catch (err) {
      console.error('Doctor summary error:', err);
      res.status(500).json({ error: 'Unable to load doctor summary.' });
    }
  },
);

// ---------------- ADMIN ENTERPRISE ANALYTICS ----------------

ehrRouter.get(
  '/ehr/admin/analytics',
  requireAuth,
  requireRole('admin'),
  async (_req, res) => {
    await ensureDevEhrDemoData();
    try {
      const [
        patientCount,
        doctorRows,
        staffCount,
        pendingStaffCount,
        deptRows,
        roomRows,
        aptRows,
        invTotals,
        payMethods,
        activeAdmissions,
        recentAudit,
      ] = await Promise.all([
        db.select({ count: sql<number>`count(*)::int` }).from(patients),
        db.select().from(doctors),
        db.select({ count: sql<number>`count(*)::int` }).from(users).where(eq(users.role, 'staff')),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(staffProfiles)
          .where(eq(staffProfiles.approvalStatus, 'pending')),
        db.select().from(departments).orderBy(asc(departments.name)),
        db.select().from(hospitalRooms),
        db.select().from(appointments),
        db
          .select({
            billed: sql<string>`COALESCE(SUM(${invoices.totalAmount}), 0)`,
            collected: sql<string>`COALESCE(SUM(${invoices.paidAmount}), 0)`,
          })
          .from(invoices),
        db
          .select({
            method: payments.method,
            total: sql<string>`COALESCE(SUM(${payments.amount}), 0)`,
          })
          .from(payments)
          .where(eq(payments.status, 'recorded'))
          .groupBy(payments.method),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(roomAssignments)
          .where(eq(roomAssignments.status, 'active')),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(10),
      ]);

      const totalBeds = roomRows.reduce((s, r) => s + r.bedCount, 0);
      const occupiedBeds = roomRows.reduce((s, r) => s + r.occupiedBeds, 0);
      const availableRooms = roomRows.filter((r) => r.occupiedBeds < r.bedCount && r.status !== 'maintenance').length;
      const billed = Number(invTotals[0]?.billed ?? 0);
      const collected = Number(invTotals[0]?.collected ?? 0);

      const deptPerformance = deptRows.map((d) => ({
        name: d.name,
        appointments: aptRows.filter((a) => a.departmentId === d.id).length,
        doctors: doctorRows.filter((dr) => dr.departmentId === d.id && dr.status === 'approved').length,
      }));

      const statusCounts = new Map<string, number>();
      for (const a of aptRows) {
        statusCounts.set(a.status, (statusCounts.get(a.status) ?? 0) + 1);
      }

      res.json({
        analytics: {
          kpis: {
            totalDoctors: doctorRows.filter((d) => d.status === 'approved').length,
            pendingDoctors: doctorRows.filter((d) => d.status === 'pending').length,
            totalStaff: staffCount[0]?.count ?? 0,
            pendingStaff: pendingStaffCount[0]?.count ?? 0,
            totalPatients: patientCount[0]?.count ?? 0,
            totalDepartments: deptRows.length,
            availableRooms,
            totalRooms: roomRows.length,
            totalBeds,
            occupiedBeds,
            activeAdmissions: activeAdmissions[0]?.count ?? 0,
            totalAppointments: aptRows.length,
            totalBilled: billed,
            totalCollected: collected,
            outstandingBalance: Math.max(0, Math.round((billed - collected) * 100) / 100),
          },
          departmentPerformance: deptPerformance,
          appointmentByStatus: Array.from(statusCounts.entries()).map(([status, count]) => ({
            status,
            count,
          })),
          occupancyBreakdown: [
            { name: 'Occupied Beds', value: occupiedBeds },
            { name: 'Available Beds', value: Math.max(0, totalBeds - occupiedBeds) },
          ],
          paymentsByMethod: payMethods.map((p) => ({
            method: p.method,
            total: Number(p.total),
          })),
          recentAudit,
        },
      });
    } catch (err) {
      console.error('Admin analytics error:', err);
      res.status(500).json({ error: 'Unable to load hospital analytics.' });
    }
  },
);
