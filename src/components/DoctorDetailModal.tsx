import React, { useEffect, useState } from 'react';
import { X, Calendar, Clock } from 'lucide-react';
import {
  DAY_NAMES,
  formatCurrency,
  type DoctorSchedule,
  type PublicDoctor,
  type SlotItem,
} from '../types/hospital';

interface DoctorDetailModalProps {
  doctorId: number;
  currency: string;
  onClose: () => void;
  onProceedToBook: (doctor: PublicDoctor, date: string, startTime: string) => void;
}

export const DoctorDetailModal: React.FC<DoctorDetailModalProps> = ({
  doctorId,
  currency,
  onClose,
  onProceedToBook,
}) => {
  const [doctor, setDoctor] = useState<PublicDoctor | null>(null);
  const [schedules, setSchedules] = useState<DoctorSchedule[]>([]);
  const [loading, setLoading] = useState(true);
  const [date, setDate] = useState('2026-12-26');
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotNote, setSlotNote] = useState('');
  const [loadingSlots, setLoadingSlots] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/doctors/${doctorId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setDoctor(data.doctor ?? null);
        setSchedules(data.schedules ?? []);
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [doctorId]);

  useEffect(() => {
    if (!date) return;
    let active = true;
    setLoadingSlots(true);
    setSlotNote('');
    fetch(`/api/doctors/${doctorId}/availability?date=${encodeURIComponent(date)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setSlots(data.slots ?? []);
        if (data.reason) setSlotNote(data.reason);
      })
      .catch(() => active && setSlotNote('Unable to check availability.'))
      .finally(() => active && setLoadingSlots(false));
    return () => {
      active = false;
    };
  }, [doctorId, date]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Doctor Profile"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-teal-700">
              {doctor?.departmentName ?? 'Specialist Profile'}
            </p>
            <h2 className="font-display mt-1 text-2xl font-bold text-slate-900">
              {loading ? 'Loading profile...' : doctor?.fullName ?? 'Doctor unavailable'}
            </h2>
            {doctor && (
              <p className="mt-1 text-sm text-slate-600">
                {doctor.qualifications} · {doctor.experienceYears} yrs experience ·{' '}
                {formatCurrency(doctor.consultationFee, currency)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close doctor profile"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {doctor && (
          <div className="mt-5 space-y-6">
            <p className="text-sm leading-relaxed text-slate-700">{doctor.biography}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-y border-slate-200 py-4 text-sm">
              <div>
                <div className="text-xs text-slate-500">Registration</div>
                <div className="font-mono text-slate-900 mt-0.5">{doctor.registrationNumber}</div>
                <div className="text-xs text-slate-500 mt-0.5">{doctor.registrationCouncil}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Languages</div>
                <div className="text-slate-900 mt-0.5">{doctor.languages}</div>
                <div className="text-xs text-slate-500 mt-2">
                  Weekly schedule:{' '}
                  {schedules.length > 0
                    ? `${DAY_NAMES[schedules[0].dayOfWeek]}–${DAY_NAMES[schedules[schedules.length - 1].dayOfWeek]} · ${schedules[0].startTime}–${schedules[0].endTime}`
                    : 'Not published'}
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <label
                  htmlFor="slot-date-picker"
                  className="flex items-center gap-2 text-sm font-semibold text-slate-900"
                >
                  <Calendar className="h-4 w-4 text-teal-700" />
                  Live Slot Availability
                </label>
                <input
                  id="slot-date-picker"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono text-slate-900 focus:border-teal-700 focus:outline-none"
                />
              </div>

              {loadingSlots ? (
                <p className="text-sm text-slate-500 py-4">Checking schedule and existing bookings...</p>
              ) : slotNote ? (
                <p className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-600">
                  {slotNote}
                </p>
              ) : slots.length === 0 ? (
                <p className="text-sm text-slate-500 py-3">No slots available on this date.</p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {slots.map((slot) => (
                    <button
                      key={slot.startTime}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => onProceedToBook(doctor, date, slot.startTime)}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-mono transition-colors ${
                        slot.available
                          ? 'border-slate-300 bg-white text-slate-900 hover:border-teal-700 hover:bg-teal-50 cursor-pointer'
                          : 'border-slate-200 bg-slate-100 text-slate-400 line-through cursor-not-allowed'
                      }`}
                    >
                      <Clock className="h-3 w-3 shrink-0" />
                      {slot.startTime}
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-3 text-xs text-slate-500">
                Select an open slot to continue to booking. Availability is confirmed in real time against the doctor&apos;s schedule.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
