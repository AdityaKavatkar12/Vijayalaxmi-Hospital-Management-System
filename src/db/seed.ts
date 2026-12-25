import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  hospitalSettings,
  departments,
  services,
  patients,
  doctors,
  doctorApplicationHistory,
  doctorSchedules,
  doctorLeave,
  appointments,
  consultations,
  prescriptions,
  prescriptionItems,
  invoices,
  invoiceItems,
  payments,
  concessions,
  auditLogs,
} from './schema.ts';
import { computePatientVitals } from '../lib/hospitalRules.ts';

async function runSeed() {
  console.log('Seeding Vijayalaxmi Hospital database (idempotent)...');

  // 1. Hospital Settings (configurable placeholders clearly labeled for admin review)
  await db
    .insert(hospitalSettings)
    .values({
      id: 1,
      hospitalName: 'Vijayalaxmi Hospital',
      tagline: 'Coordinated multi-specialty clinical care and transparent patient records',
      address: 'Hospital Campus Address — Update in Admin Settings',
      phonePrimary: '+91 0000 000000',
      phoneEmergency: '+91 0000 000001',
      email: 'desk@vijayalaxmihospital.example',
      aboutText:
        'Vijayalaxmi Hospital operates as a unified clinical management environment covering outpatient appointments, doctor credential verification, digital consultations, verified prescriptions, and manual hospital billing with full audit accountability.',
      openingHours: 'Mon–Sat: 08:00–20:00 · Sun: Emergency desk only',
      appointmentPolicy:
        'Appointments are assigned strictly from verified doctor schedules. Overlapping bookings and leave-date slots are blocked automatically inside database transactions.',
      cancellationPolicy:
        'Confirmed appointments may be cancelled or rescheduled prior to consultation start. Completed records are preserved permanently for clinical continuity.',
      currency: 'INR',
    })
    .onConflictDoNothing();

  // 2. Departments
  const deptData = [
    {
      name: 'General Medicine',
      description: 'Primary adult consultations, preventive checkups, BMI and metabolic screening, and chronic disease follow-up.',
      timings: 'Mon–Sat · 09:00–17:00',
    },
    {
      name: 'Cardiology',
      description: 'Non-invasive cardiac evaluation, hypertension management, and preventive cardiovascular guidance.',
      timings: 'Mon–Fri · 10:00–16:00',
    },
    {
      name: 'Pediatrics',
      description: 'Outpatient infant, child, and adolescent care, growth tracking, and routine immunizations.',
      timings: 'Mon–Sat · 09:30–14:30',
    },
    {
      name: 'Orthopedics',
      description: 'Joint, spine, and musculoskeletal outpatient evaluation, fracture follow-up, and rehabilitation planning.',
      timings: 'Mon–Sat · 11:00–18:00',
    },
  ];

  for (const d of deptData) {
    await db.insert(departments).values(d).onConflictDoNothing();
  }

  const allDepts = await db.select().from(departments);
  const deptByName = new Map(allDepts.map((d) => [d.name, d.id]));

  // 3. Services
  const existingServices = await db.select().from(services);
  if (existingServices.length === 0) {
    await db.insert(services).values([
      {
        departmentId: deptByName.get('General Medicine') ?? null,
        name: 'General Outpatient Consultation',
        description: 'Comprehensive physical evaluation with vitals, BMI screening, and digital prescription.',
        baseFee: '500.00',
      },
      {
        departmentId: deptByName.get('General Medicine') ?? null,
        name: 'BMI & Metabolic Screening',
        description: 'Structured height, weight, BMI index calculation, and lifestyle follow-up review.',
        baseFee: '350.00',
      },
      {
        departmentId: deptByName.get('Cardiology') ?? null,
        name: 'Cardiology Consultation',
        description: 'Specialist cardiac history assessment and blood pressure management review.',
        baseFee: '900.00',
      },
      {
        departmentId: deptByName.get('Pediatrics') ?? null,
        name: 'Pediatric Wellness Visit',
        description: 'Developmental checkup, growth chart monitoring, and guardian counseling.',
        baseFee: '600.00',
      },
      {
        departmentId: deptByName.get('Orthopedics') ?? null,
        name: 'Orthopedic Assessment',
        description: 'Joint mobility evaluation, post-injury assessment, and physiotherapy referral.',
        baseFee: '750.00',
      },
    ]);
  }

  // 4. Exact 6 patients imported from user's patients.json (BMI recomputed cleanly, fixing P004 'Overweight')
  const prototypePatients = [
    {
      patientCode: 'P001',
      name: 'Prasad',
      city: 'Ichalkaranji',
      age: 19,
      gender: 'male' as const,
      heightM: 1.7,
      weightKg: 56.0,
      phone: '9800000101',
      email: 'prasad.p001@example.com',
      allergies: 'None reported',
      conditions: 'Routine checkup',
    },
    {
      patientCode: 'P002',
      name: 'Ravi Mehta',
      city: 'Mumbai',
      age: 35,
      gender: 'male' as const,
      heightM: 1.75,
      weightKg: 85.0,
      phone: '9800000102',
      email: 'ravi.p002@example.com',
      allergies: 'Penicillin (mild rash)',
      conditions: 'Borderline hypertension',
    },
    {
      patientCode: 'P003',
      name: 'Sneha Kulkarni',
      city: 'Pune',
      age: 22,
      gender: 'female' as const,
      heightM: 1.6,
      weightKg: 45.0,
      phone: '9800000103',
      email: 'sneha.p003@example.com',
      allergies: 'None reported',
      conditions: 'Nutritional follow-up',
    },
    {
      patientCode: 'P004',
      name: 'Arjun Verma',
      city: 'Mumbai',
      age: 40,
      gender: 'male' as const,
      heightM: 1.8,
      weightKg: 90.0,
      phone: '9800000104',
      email: 'arjun.p004@example.com',
      allergies: 'Sulfa drugs',
      conditions: 'Annual metabolic review',
    },
    {
      patientCode: 'P005',
      name: 'Neha Sinha',
      city: 'Kolkata',
      age: 30,
      gender: 'female' as const,
      heightM: 1.55,
      weightKg: 75.0,
      phone: '9800000105',
      email: 'neha.p005@example.com',
      allergies: 'None reported',
      conditions: 'Weight management & thyroid screening',
    },
    {
      patientCode: 'P006',
      name: 'Aditya',
      city: 'Pune',
      age: 19,
      gender: 'male' as const,
      heightM: 1.7,
      weightKg: 60.0,
      phone: '9800000106',
      email: 'aditya.p006@example.com',
      allergies: 'None reported',
      conditions: 'General wellness',
    },
  ];

  for (const p of prototypePatients) {
    const vitals = computePatientVitals(p.heightM, p.weightKg);
    await db
      .insert(patients)
      .values({
        patientCode: p.patientCode,
        name: p.name,
        city: p.city,
        age: p.age,
        gender: p.gender,
        phone: p.phone,
        email: p.email,
        address: `${p.city}, India (synthetic record)`,
        emergencyContact: 'Update at reception',
        heightM: p.heightM,
        weightKg: p.weightKg,
        bmi: vitals.bmi,
        bmiVerdict: vitals.verdict,
        allergies: p.allergies,
        conditions: p.conditions,
      })
      .onConflictDoNothing();
  }

  // 5. Synthetic Doctors (3 approved + 1 pending for approval queue)
  const docDefs = [
    {
      departmentName: 'General Medicine',
      fullName: 'Dr. Ananya Deshmukh',
      email: 'ananya.deshmukh@vijayalaxmi.example',
      phone: '9800000201',
      gender: 'female' as const,
      specialty: 'Internal Medicine',
      qualifications: 'MBBS, MD (General Medicine)',
      degrees: 'MBBS, MD',
      registrationNumber: 'SYN-MED-1001',
      registrationCouncil: 'State Medical Council (Synthetic)',
      experienceYears: 12,
      biography: 'Focuses on preventive adult care, metabolic health, BMI management, and longitudinal chronic care follow-ups.',
      languages: 'English, Marathi, Hindi',
      consultationFee: '500.00',
      status: 'approved' as const,
      isActive: true,
    },
    {
      departmentName: 'Cardiology',
      fullName: 'Dr. Vikram Joshi',
      email: 'vikram.joshi@vijayalaxmi.example',
      phone: '9800000202',
      gender: 'male' as const,
      specialty: 'Cardiology',
      qualifications: 'MBBS, MD, DM (Cardiology)',
      degrees: 'MBBS, MD, DM',
      registrationNumber: 'SYN-MED-1002',
      registrationCouncil: 'State Medical Council (Synthetic)',
      experienceYears: 15,
      biography: 'Specializes in non-invasive cardiac evaluation, resistant hypertension management, and risk-factor counseling.',
      languages: 'English, Hindi',
      consultationFee: '900.00',
      status: 'approved' as const,
      isActive: true,
    },
    {
      departmentName: 'Pediatrics',
      fullName: 'Dr. Meera Nair',
      email: 'meera.nair@vijayalaxmi.example',
      phone: '9800000203',
      gender: 'female' as const,
      specialty: 'Pediatrics',
      qualifications: 'MBBS, DCH, MD (Pediatrics)',
      degrees: 'MBBS, DCH, MD',
      registrationNumber: 'SYN-MED-1003',
      registrationCouncil: 'State Medical Council (Synthetic)',
      experienceYears: 9,
      biography: 'Provides outpatient pediatric consultations, developmental tracking, and family-centered preventive guidance.',
      languages: 'English, Malayalam, Hindi',
      consultationFee: '600.00',
      status: 'approved' as const,
      isActive: true,
    },
    {
      departmentName: 'Orthopedics',
      fullName: 'Dr. Rohan Patil',
      email: 'rohan.patil@vijayalaxmi.example',
      phone: '9800000204',
      gender: 'male' as const,
      specialty: 'Orthopedics',
      qualifications: 'MBBS, MS (Orthopedics)',
      degrees: 'MBBS, MS',
      registrationNumber: 'SYN-MED-1004',
      registrationCouncil: 'State Medical Council (Synthetic)',
      experienceYears: 7,
      biography: 'Applicant physician focusing on sports injuries, joint conservation, and outpatient fracture care.',
      languages: 'English, Marathi',
      consultationFee: '750.00',
      status: 'pending' as const,
      isActive: false,
    },
  ];

  for (const doc of docDefs) {
    const deptId = deptByName.get(doc.departmentName);
    if (!deptId) continue;
    await db
      .insert(doctors)
      .values({
        departmentId: deptId,
        fullName: doc.fullName,
        email: doc.email,
        phone: doc.phone,
        gender: doc.gender,
        specialty: doc.specialty,
        qualifications: doc.qualifications,
        degrees: doc.degrees,
        registrationNumber: doc.registrationNumber,
        registrationCouncil: doc.registrationCouncil,
        experienceYears: doc.experienceYears,
        biography: doc.biography,
        languages: doc.languages,
        consultationFee: doc.consultationFee,
        status: doc.status,
        isActive: doc.isActive,
        reviewNote:
          doc.status === 'approved'
            ? 'Verified synthetic seed profile for initial workflow.'
            : 'Awaiting administrator credential verification.',
      })
      .onConflictDoNothing();
  }

  const allDoctors = await db.select().from(doctors);
  const allPatients = await db.select().from(patients);
  const docByReg = new Map(allDoctors.map((d) => [d.registrationNumber, d]));
  const patByCode = new Map(allPatients.map((p) => [p.patientCode, p]));

  // Application history for pending doctor
  const existingHist = await db.select().from(doctorApplicationHistory);
  if (existingHist.length === 0) {
    for (const d of allDoctors) {
      await db.insert(doctorApplicationHistory).values({
        doctorId: d.id,
        previousStatus: null,
        newStatus: d.status,
        note: d.status === 'approved' ? 'Initial active specialist record.' : 'Application submitted and pending review.',
      });
    }
  }

  // 6. Weekly schedules for approved doctors (Mon–Sat: day 1..6)
  for (const doc of allDoctors.filter((d) => d.status === 'approved')) {
    for (const dayOfWeek of [1, 2, 3, 4, 5, 6]) {
      await db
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

  // Leave entry example for Dr. Vikram Joshi
  const drVikram = docByReg.get('SYN-MED-1002');
  if (drVikram) {
    await db
      .insert(doctorLeave)
      .values({
        doctorId: drVikram.id,
        leaveDate: '2026-12-31',
        reason: 'Scheduled hospital holiday',
        isHoliday: true,
      })
      .onConflictDoNothing();
  }

  // 7. Sample Appointments, Consultation, Prescription, Invoice, Payment, Concession
  const drAnanya = docByReg.get('SYN-MED-1001');
  const p002 = patByCode.get('P002');
  const p004 = patByCode.get('P004');
  const p005 = patByCode.get('P005');

  if (drAnanya && drVikram && p002 && p004 && p005) {
    const existingApts = await db.select().from(appointments);
    if (existingApts.length === 0) {
      const [apt1] = await db
        .insert(appointments)
        .values({
          appointmentCode: 'APT-0001',
          patientId: p002.id,
          doctorId: drAnanya.id,
          departmentId: drAnanya.departmentId,
          appointmentDate: '2026-12-25',
          startTime: '10:00',
          endTime: '10:30',
          reason: 'Hypertension & BMI review',
          status: 'completed',
          notes: 'Completed outpatient evaluation.',
        })
        .returning();

      await db.insert(appointments).values([
        {
          appointmentCode: 'APT-0002',
          patientId: p004.id,
          doctorId: drVikram.id,
          departmentId: drVikram.departmentId,
          appointmentDate: '2026-12-26',
          startTime: '11:00',
          endTime: '11:30',
          reason: 'Annual cardiovascular checkup',
          status: 'confirmed',
          notes: 'Patient confirmed via reception desk.',
        },
        {
          appointmentCode: 'APT-0003',
          patientId: p005.id,
          doctorId: drAnanya.id,
          departmentId: drAnanya.departmentId,
          appointmentDate: '2026-12-26',
          startTime: '09:30',
          endTime: '10:00',
          reason: 'Metabolic screening follow-up',
          status: 'requested',
          notes: 'Awaiting front-desk slot confirmation.',
        },
      ]);

      // Completed consultation for APT-0001
      const [cons1] = await db
        .insert(consultations)
        .values({
          appointmentId: apt1.id,
          patientId: p002.id,
          doctorId: drAnanya.id,
          consultationDate: '2026-12-25',
          clinicalNotes: 'BP 134/86 mmHg. BMI 27.76 (Overweight). Discussed dietary sodium reduction and brisk walking schedule.',
          diagnosis: 'Elevated blood pressure (Stage 1 monitoring)',
          treatmentPlan: 'Home BP log twice daily for 2 weeks; repeat fasting lipid profile.',
          followUpRecommendation: 'Review with BP log after 14 days.',
          followUpDate: '2027-01-08',
          status: 'completed',
          completedAt: new Date(),
        })
        .returning();

      const [rx1] = await db
        .insert(prescriptions)
        .values({
          prescriptionCode: 'RX-0001',
          consultationId: cons1.id,
          patientId: p002.id,
          doctorId: drAnanya.id,
          issuedDate: '2026-12-25',
          generalInstructions: 'Reduce salt intake below 5g/day. Walk 30 minutes daily. Return sooner if dizzy or experiencing headaches.',
          followUpDate: '2027-01-08',
        })
        .returning();

      await db.insert(prescriptionItems).values([
        {
          prescriptionId: rx1.id,
          medicineName: 'Vitamin D3 (Cholecalciferol)',
          dosage: '60,000 IU',
          frequency: 'Once weekly',
          duration: '8 weeks',
          quantity: 8,
          instructions: 'Take after breakfast with milk.',
        },
        {
          prescriptionId: rx1.id,
          medicineName: 'Omega-3 Fatty Acids',
          dosage: '1000 mg',
          frequency: 'Once daily',
          duration: '30 days',
          quantity: 30,
          instructions: 'Take after evening meal.',
        },
      ]);

      // Invoice, partial payment & pending concession for P002
      const [inv1] = await db
        .insert(invoices)
        .values({
          invoiceNumber: 'INV-2026-0001',
          patientId: p002.id,
          appointmentId: apt1.id,
          issuedDate: '2026-12-25',
          subtotal: '850.00',
          discountAmount: '0.00',
          concessionAmount: '0.00',
          taxPercent: '0.00',
          taxAmount: '0.00',
          totalAmount: '850.00',
          paidAmount: '500.00',
          status: 'partially_paid',
          notes: 'Outpatient consultation + metabolic screening.',
        })
        .returning();

      await db.insert(invoiceItems).values([
        {
          invoiceId: inv1.id,
          description: 'General Outpatient Consultation (Dr. Ananya Deshmukh)',
          quantity: 1,
          unitAmount: '500.00',
          lineTotal: '500.00',
        },
        {
          invoiceId: inv1.id,
          description: 'BMI & Metabolic Screening',
          quantity: 1,
          unitAmount: '350.00',
          lineTotal: '350.00',
        },
      ]);

      await db.insert(payments).values({
        receiptNumber: 'RCP-2026-0001',
        invoiceId: inv1.id,
        amount: '500.00',
        method: 'cash',
        paymentDate: '2026-12-25',
        referenceNumber: 'DESK-101',
        status: 'recorded',
        notes: 'Initial partial payment collected at reception.',
      });

      await db.insert(concessions).values({
        invoiceId: inv1.id,
        type: 'fixed',
        value: '150.00',
        computedAmount: '150.00',
        reason: 'Follow-up patient concession request awaiting admin approval.',
        status: 'pending',
      });

      await db.insert(auditLogs).values({
        actorEmail: 'system',
        actorRole: 'system',
        action: 'SYSTEM_SEED_INITIALIZED',
        resourceType: 'database',
        resourceId: 'seed-v1',
        status: 'success',
        metadata: JSON.stringify({ patientsImportedFromPrototype: 6, doctorsSeeded: 4 }),
      });
    }
  }

  // Ensure existing P004 record has corrected Overweight verdict if previously inserted
  const p004Check = await db.select().from(patients).where(eq(patients.patientCode, 'P004'));
  if (p004Check[0] && p004Check[0].bmiVerdict !== 'Overweight') {
    const fixed = computePatientVitals(p004Check[0].heightM, p004Check[0].weightKg);
    await db
      .update(patients)
      .set({ bmi: fixed.bmi, bmiVerdict: fixed.verdict })
      .where(eq(patients.id, p004Check[0].id));
  }

  console.log('Seed completed cleanly.');
}

runSeed()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
