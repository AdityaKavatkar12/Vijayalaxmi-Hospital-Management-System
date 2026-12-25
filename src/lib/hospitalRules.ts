// Pure business logic for Vijayalaxmi Hospital Management System.
// Decoupled from Express and React so all clinical, scheduling, billing, and RBAC rules are unit-testable.

export type BmiVerdict = 'Underweight' | 'Normal' | 'Overweight' | 'Obese';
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
export type InvoiceStatus = 'unpaid' | 'partially_paid' | 'paid' | 'cancelled' | 'refunded';

/**
 * Computes rounded BMI from height in meters and weight in kilograms.
 */
export function calculateBmi(heightM: number, weightKg: number): number {
  if (!Number.isFinite(heightM) || heightM <= 0) {
    throw new Error('Height must be a positive number in meters.');
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    throw new Error('Weight must be a positive number in kilograms.');
  }
  return Math.round((weightKg / (heightM * heightM)) * 100) / 100;
}

/**
 * Classifies BMI according to standard WHO ranges.
 * Fixes the prototype bug in main.py where BMI 25–29.99 returned 'Normal' instead of 'Overweight'.
 */
export function classifyBmi(bmi: number): BmiVerdict {
  if (!Number.isFinite(bmi) || bmi <= 0) {
    throw new Error('BMI must be a positive number.');
  }
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Normal';
  if (bmi < 30) return 'Overweight';
  return 'Obese';
}

export function computePatientVitals(heightM: number, weightKg: number): { bmi: number; verdict: BmiVerdict } {
  if (!Number.isFinite(heightM) || heightM <= 0) throw new Error('Height must be a positive number in meters.');
  if (!Number.isFinite(weightKg) || weightKg <= 0) throw new Error('Weight must be a positive number in kilograms.');
  const rawBmi = weightKg / (heightM * heightM);
  return { bmi: Math.round(rawBmi * 100) / 100, verdict: classifyBmi(rawBmi) };
}

/**
 * Formats sequential codes like P001, APT-0001, RX-0001, INV-2026-0001, RCP-2026-0001.
 */
export function formatSequentialCode(prefix: string, nextNumber: number, padLength = 3): string {
  if (!Number.isInteger(nextNumber) || nextNumber < 1) {
    throw new Error('Sequence number must be a positive integer.');
  }
  return `${prefix}${String(nextNumber).padStart(padLength, '0')}`;
}

export function parseNextPatientCode(existingCodes: string[]): string {
  let maxNum = 0;
  for (const code of existingCodes) {
    const match = /^P(\d+)$/i.exec(code.trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return formatSequentialCode('P', maxNum + 1, 3);
}

/**
 * Converts HH:MM (24-hour) to minutes since midnight.
 */
export function timeToMinutes(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) {
    throw new Error(`Invalid time format "${hhmm}". Expected HH:MM.`);
  }
  return Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10);
}

export function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export interface ScheduleInput {
  startTime: string;
  endTime: string;
  slotDurationMin: number;
  breakStart?: string | null;
  breakEnd?: string | null;
}

export interface ExistingSlot {
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
}

const BLOCKING_APPOINTMENT_STATUSES = new Set<AppointmentStatus>([
  'requested',
  'pending_confirmation',
  'confirmed',
  'checked_in',
  'in_consultation',
  'completed',
]);

export function intervalsOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface GeneratedSlot {
  startTime: string;
  endTime: string;
  available: boolean;
  reason?: string;
}

/**
 * Generates candidate time slots from a doctor's weekly schedule, excluding breaks and marking conflicts.
 */
export function generateAvailableSlots(
  schedule: ScheduleInput | null,
  existingBookings: ExistingSlot[],
  options: { isOnLeave?: boolean; isDoctorActive?: boolean } = {},
): GeneratedSlot[] {
  if (options.isDoctorActive === false || options.isOnLeave || !schedule) {
    return [];
  }
  if (schedule.slotDurationMin < 10 || schedule.slotDurationMin > 180) {
    throw new Error('Slot duration must be between 10 and 180 minutes.');
  }

  const dayStart = timeToMinutes(schedule.startTime);
  const dayEnd = timeToMinutes(schedule.endTime);
  if (dayStart >= dayEnd) {
    return [];
  }

  const hasBreak = Boolean(schedule.breakStart && schedule.breakEnd);
  const breakStart = hasBreak ? timeToMinutes(schedule.breakStart!) : -1;
  const breakEnd = hasBreak ? timeToMinutes(schedule.breakEnd!) : -1;

  const activeBookings = existingBookings
    .filter((b) => BLOCKING_APPOINTMENT_STATUSES.has(b.status))
    .map((b) => ({
      start: timeToMinutes(b.startTime),
      end: timeToMinutes(b.endTime),
    }));

  const slots: GeneratedSlot[] = [];
  for (let t = dayStart; t + schedule.slotDurationMin <= dayEnd; t += schedule.slotDurationMin) {
    const slotEnd = t + schedule.slotDurationMin;
    if (hasBreak && breakStart < breakEnd && intervalsOverlap(t, slotEnd, breakStart, breakEnd)) {
      continue;
    }
    const conflict = activeBookings.some((b) => intervalsOverlap(t, slotEnd, b.start, b.end));
    slots.push({
      startTime: minutesToTime(t),
      endTime: minutesToTime(slotEnd),
      available: !conflict,
      reason: conflict ? 'Booked' : undefined,
    });
  }
  return slots;
}

const ALLOWED_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  requested: ['pending_confirmation', 'confirmed', 'cancelled', 'rejected'],
  pending_confirmation: ['confirmed', 'cancelled', 'rejected'],
  confirmed: ['checked_in', 'in_consultation', 'cancelled', 'no_show'],
  checked_in: ['in_consultation', 'cancelled', 'no_show'],
  in_consultation: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
  rejected: [],
  no_show: [],
};

export function canTransitionAppointmentStatus(
  from: AppointmentStatus,
  to: AppointmentStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface InvoiceLineInput {
  quantity: number;
  unitAmount: number;
}

export interface InvoiceCalculation {
  subtotal: number;
  discountAmount: number;
  concessionAmount: number;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeConcessionAmount(
  subtotal: number,
  type: 'fixed' | 'percentage',
  value: number,
): number {
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    throw new Error('Subtotal cannot be negative.');
  }
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error('Concession value must be greater than zero.');
  }
  if (type === 'percentage') {
    if (value > 100) throw new Error('Percentage concession cannot exceed 100%.');
    return roundMoney(subtotal * (value / 100));
  }
  return roundMoney(Math.min(value, subtotal));
}

export function calculateInvoiceTotals(
  items: InvoiceLineInput[],
  options: {
    discountAmount?: number;
    concessionAmount?: number;
    taxPercent?: number;
    paidAmount?: number;
    cancelled?: boolean;
    refunded?: boolean;
  } = {},
): InvoiceCalculation {
  const subtotal = roundMoney(
    items.reduce((sum, item) => {
      if (item.quantity <= 0 || item.unitAmount < 0) {
        throw new Error('Invoice items must have positive quantity and non-negative unit amount.');
      }
      return sum + item.quantity * item.unitAmount;
    }, 0),
  );

  const discountAmount = roundMoney(Math.max(0, options.discountAmount ?? 0));
  const concessionAmount = roundMoney(Math.max(0, options.concessionAmount ?? 0));
  const taxPercent = Math.max(0, options.taxPercent ?? 0);
  const taxableAmount = roundMoney(Math.max(0, subtotal - discountAmount - concessionAmount));
  const taxAmount = roundMoney(taxableAmount * (taxPercent / 100));
  const totalAmount = roundMoney(taxableAmount + taxAmount);
  const paidAmount = roundMoney(Math.max(0, options.paidAmount ?? 0));
  const balanceDue = roundMoney(Math.max(0, totalAmount - paidAmount));

  let status: InvoiceStatus = 'unpaid';
  if (options.cancelled) {
    status = 'cancelled';
  } else if (options.refunded) {
    status = 'refunded';
  } else if (totalAmount === 0 || paidAmount >= totalAmount) {
    status = 'paid';
  } else if (paidAmount > 0) {
    status = 'partially_paid';
  }

  return {
    subtotal,
    discountAmount,
    concessionAmount,
    taxableAmount,
    taxAmount,
    totalAmount,
    balanceDue,
    status,
  };
}

export function canDoctorAccessClinicalFeatures(status: DoctorStatus, isActive: boolean): boolean {
  return status === 'approved' && isActive;
}

export function isValidDateYyyyMmDd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function dayOfWeekUtc(dateStr: string): number {
  const date = new Date(`${dateStr}T00:00:00Z`);
  return date.getUTCDay();
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = str.replaceAll('"', '""');
  if (/^[=+\-@\t\r]/.test(escaped)) {
    return `"'${escaped}"`;
  }
  return `"${escaped}"`;
}

export function sortPatients<T extends { heightM: number; weightKg: number; bmi: number }>(
  records: T[],
  sortBy: 'height' | 'weight' | 'bmi',
  order: 'asc' | 'desc',
): T[] {
  const copy = [...records];
  const dir = order === 'desc' ? -1 : 1;
  copy.sort((a, b) => {
    const valA = sortBy === 'height' ? a.heightM : sortBy === 'weight' ? a.weightKg : a.bmi;
    const valB = sortBy === 'height' ? b.heightM : sortBy === 'weight' ? b.weightKg : b.bmi;
    return (valA - valB) * dir;
  });
  return copy;
}
