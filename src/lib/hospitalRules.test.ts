import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBmi,
  classifyBmi,
  computePatientVitals,
  parseNextPatientCode,
  generateAvailableSlots,
  canTransitionAppointmentStatus,
  calculateInvoiceTotals,
  computeConcessionAmount,
  canDoctorAccessClinicalFeatures,
  isValidDateYyyyMmDd,
  sortPatients,
} from './hospitalRules';

test('BMI calculation and WHO verdict fix prototype overweight bug', () => {
  const prasad = computePatientVitals(1.7, 56);
  assert.equal(prasad.bmi, 19.38);
  assert.equal(prasad.verdict, 'Normal');

  const arjun = computePatientVitals(1.8, 90);
  assert.equal(arjun.bmi, 27.78);
  assert.equal(arjun.verdict, 'Overweight');

  const sneha = computePatientVitals(1.6, 45);
  assert.equal(sneha.bmi, 17.58);
  assert.equal(sneha.verdict, 'Underweight');

  const neha = computePatientVitals(1.55, 75);
  assert.equal(neha.bmi, 31.22);
  assert.equal(neha.verdict, 'Obese');

  assert.throws(() => calculateBmi(0, 60));
  assert.throws(() => classifyBmi(-5));
});

test('Sequential patient ID generation increments from max numeric code', () => {
  assert.equal(parseNextPatientCode([]), 'P001');
  assert.equal(parseNextPatientCode(['P001', 'P002', 'P006']), 'P007');
  assert.equal(parseNextPatientCode(['P009', 'P010', 'CUSTOM']), 'P011');
});

test('Doctor schedule slot generation excludes breaks, leave, inactive doctors, and conflicts', () => {
  const schedule = {
    startTime: '09:00',
    endTime: '11:00',
    slotDurationMin: 30,
    breakStart: '10:00',
    breakEnd: '10:30',
  };
  const slots = generateAvailableSlots(
    schedule,
    [{ startTime: '09:30', endTime: '10:00', status: 'confirmed' }],
    { isDoctorActive: true, isOnLeave: false },
  );
  assert.equal(slots.length, 3);
  assert.equal(slots[0].startTime, '09:00');
  assert.equal(slots[0].available, true);
  assert.equal(slots[1].startTime, '09:30');
  assert.equal(slots[1].available, false);
  assert.equal(slots[2].startTime, '10:30');
  assert.equal(slots[2].available, true);

  // Cancelled appointment frees up the slot
  const afterCancel = generateAvailableSlots(
    schedule,
    [{ startTime: '09:30', endTime: '10:00', status: 'cancelled' }],
    { isDoctorActive: true, isOnLeave: false },
  );
  assert.equal(afterCancel[1].available, true);

  // Leave or inactive doctor yields zero slots
  assert.deepEqual(generateAvailableSlots(schedule, [], { isOnLeave: true }), []);
  assert.deepEqual(generateAvailableSlots(schedule, [], { isDoctorActive: false }), []);
});

test('Appointment status transitions enforce valid workflow', () => {
  assert.equal(canTransitionAppointmentStatus('requested', 'confirmed'), true);
  assert.equal(canTransitionAppointmentStatus('confirmed', 'checked_in'), true);
  assert.equal(canTransitionAppointmentStatus('checked_in', 'in_consultation'), true);
  assert.equal(canTransitionAppointmentStatus('in_consultation', 'completed'), true);
  assert.equal(canTransitionAppointmentStatus('completed', 'cancelled'), false);
  assert.equal(canTransitionAppointmentStatus('cancelled', 'confirmed'), false);
});

test('Invoice and concession math handles partial, full, percentage, and capped fixed concessions', () => {
  const fixedCap = computeConcessionAmount(500, 'fixed', 800);
  assert.equal(fixedCap, 500);

  const pct = computeConcessionAmount(1000, 'percentage', 15);
  assert.equal(pct, 150);

  const partial = calculateInvoiceTotals(
    [
      { quantity: 1, unitAmount: 600 },
      { quantity: 2, unitAmount: 200 },
    ],
    { concessionAmount: pct, taxPercent: 0, paidAmount: 300 },
  );
  assert.equal(partial.subtotal, 1000);
  assert.equal(partial.totalAmount, 850);
  assert.equal(partial.balanceDue, 550);
  assert.equal(partial.status, 'partially_paid');

  const paid = calculateInvoiceTotals([{ quantity: 1, unitAmount: 500 }], { paidAmount: 500 });
  assert.equal(paid.status, 'paid');
  assert.equal(paid.balanceDue, 0);
});

test('Doctor approval gate blocks pending, rejected, and suspended doctors', () => {
  assert.equal(canDoctorAccessClinicalFeatures('approved', true), true);
  assert.equal(canDoctorAccessClinicalFeatures('approved', false), false);
  assert.equal(canDoctorAccessClinicalFeatures('pending', true), false);
  assert.equal(canDoctorAccessClinicalFeatures('rejected', true), false);
  assert.equal(canDoctorAccessClinicalFeatures('suspended', false), false);
});

test('Date validation and patient sorting preserve prototype sort behavior', () => {
  assert.equal(isValidDateYyyyMmDd('2026-12-25'), true);
  assert.equal(isValidDateYyyyMmDd('2026-02-30'), false);

  const sorted = sortPatients(
    [
      { heightM: 1.7, weightKg: 56, bmi: 19.38 },
      { heightM: 1.55, weightKg: 75, bmi: 31.22 },
      { heightM: 1.6, weightKg: 45, bmi: 17.58 },
    ],
    'bmi',
    'desc',
  );
  assert.deepEqual(
    sorted.map((s) => s.bmi),
    [31.22, 19.38, 17.58],
  );
});
