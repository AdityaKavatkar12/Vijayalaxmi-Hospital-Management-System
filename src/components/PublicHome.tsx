import React, { useMemo, useState } from 'react';
import {
  Search,
  ArrowRight,
  ChevronDown,
  Phone,
  Clock,
  MapPin,
  FileText,
  CalendarCheck,
  Stethoscope,
  Printer,
} from 'lucide-react';
import {
  formatCurrency,
  type Department,
  type HospitalService,
  type HospitalSettings,
  type PublicDoctor,
} from '../types/hospital';
import { DoctorDetailModal } from './DoctorDetailModal';
import { AnimatedCounter, Reveal } from './Reveal';

interface PublicHomeProps {
  settings: HospitalSettings | null;
  departments: Department[];
  services: HospitalService[];
  doctors: PublicDoctor[];
  loading: boolean;
  error: string | null;
  onStartBooking: (doctor: PublicDoctor, date: string, startTime: string) => void;
  onSignInForPortal: (intent?: 'patient' | 'doctor') => void;
}

const SLOGANS = [
  'Compassion at every step',
  'Precision in every diagnosis',
  'Trusted by generations of families',
  'Transparent billing, zero surprises',
  'Round-the-clock emergency readiness',
  'Printable prescriptions & receipts anytime',
];

const CARE_PILLARS = [
  {
    num: '01',
    title: 'Listen before prescribing',
    body: 'Every consultation begins with unhurried conversation, complete vitals history, and honest explanation of your options before a single medicine is written.',
  },
  {
    num: '02',
    title: 'One unified patient journey',
    body: 'From your very first outpatient booking to follow-up consultations and lab guidance, your doctor works from one verified, up-to-date clinical record.',
  },
  {
    num: '03',
    title: 'Clear fees and take-home copies',
    body: 'Published service tariffs, itemized offline receipts, and instant printable PDFs for prescriptions, invoices, and medical summaries keep families fully informed.',
  },
];

const JOURNEY_STEPS = [
  {
    num: '01',
    title: 'Choose your specialist',
    body: 'Browse verified department physicians, review their qualifications and consultation fee, and select a conflict-free time slot.',
    icon: CalendarCheck,
  },
  {
    num: '02',
    title: 'Calm, focused consultation',
    body: 'Arrive at the outpatient reception atrium for your reserved slot. Your physician reviews allergies, BMI trends, and past visits together with you.',
    icon: Stethoscope,
  },
  {
    num: '03',
    title: 'Digital care plan & prescription',
    body: 'Structured dosage instructions, follow-up dates, and treatment notes are recorded cleanly the moment your visit concludes.',
    icon: FileText,
  },
  {
    num: '04',
    title: 'Print records & receipts anytime',
    body: 'Download or print your prescription, itemized invoice, payment receipt, or full medical record summary directly from the Patient Portal.',
    icon: Printer,
  },
];

const PATIENT_FAQS = [
  {
    q: 'How can I download or print my prescription, invoice, or medical summary?',
    a: 'Sign in to the Patient Portal using your account, then open Prescriptions, Invoices & Payments, or My Profile & BMI. Each section includes dedicated PDF download and one-click Print buttons formatted cleanly without menus or sidebars.',
  },
  {
    q: 'Do I need to pay online while booking an appointment slot?',
    a: 'No online payment gateway is required. Select and reserve your preferred time slot with zero advance checkout; all fees are settled transparently at the hospital billing desk with an itemized receipt issued immediately.',
  },
  {
    q: 'Who appears in the public Doctors Directory?',
    a: 'Only physicians whose credentials and medical registration have been formally reviewed and approved by the hospital administrator appear publicly and accept patient bookings.',
  },
  {
    q: 'What should I bring to my first outpatient visit?',
    a: 'Please carry a valid photo ID, your appointment reference code, any ongoing prescription strips, and recent diagnostic or pathology reports so your physician can advise you accurately.',
  },
  {
    q: 'When should I visit the Emergency Wing instead of booking an outpatient slot?',
    a: 'For chest pain, breathing difficulty, severe trauma, high fever in infants, or sudden neurological symptoms, please come directly to our 24-hour Emergency Entrance or call our emergency desk immediately.',
  },
];

const VISITOR_INFO = [
  {
    label: 'Visiting Hours',
    value: '10:30 AM – 12:30 PM & 5:00 PM – 7:30 PM daily for inpatient suites.',
  },
  {
    label: 'Diagnostics & Sample Collection',
    value: 'Open Monday to Saturday from 7:30 AM for fasting blood work and imaging.',
  },
  {
    label: 'Pharmacy & Prescription Desk',
    value: 'Located beside the ground-floor atrium for quick prescription fulfillment.',
  },
  {
    label: 'Accessibility & Senior Support',
    value: 'Step-free ramp access, wheelchair assistance at arrival, and priority seating.',
  },
];

export const PublicHome: React.FC<PublicHomeProps> = ({
  settings,
  departments,
  services,
  doctors,
  loading,
  error,
  onStartBooking,
  onSignInForPortal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('All');
  const [selectedDoctorId, setSelectedDoctorId] = useState<number | null>(null);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const specialties = useMemo(() => {
    const unique = Array.from(new Set(doctors.map((d) => d.specialty))).sort();
    return ['All', ...unique];
  }, [doctors]);

  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      if (specialtyFilter !== 'All' && doc.specialty !== specialtyFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        doc.fullName.toLowerCase().includes(q) ||
        doc.specialty.toLowerCase().includes(q) ||
        doc.departmentName.toLowerCase().includes(q) ||
        doc.qualifications.toLowerCase().includes(q)
      );
    });
  }, [doctors, specialtyFilter, searchQuery]);

  const currency = settings?.currency ?? 'INR';
  const hospitalName = settings?.hospitalName ?? 'Vijayalaxmi Hospital';

  const heroDescription =
    settings?.aboutText && !/management environment|audit accountability/i.test(settings.aboutText)
      ? settings.aboutText
      : 'Every family deserves calm surroundings, experienced physicians, and complete clarity over every diagnosis, prescription, and bill. Book verified appointments and print your medical records anytime.';

  const appointmentPolicyCopy =
    settings?.appointmentPolicy && !/database transaction/i.test(settings.appointmentPolicy)
      ? settings.appointmentPolicy
      : 'Appointments are booked strictly from each physician’s verified outpatient schedule. Conflicting slots and leave dates are automatically held back so your visit stays on time.';

  const campusAddress =
    settings?.address && !/update in admin/i.test(settings.address)
      ? settings.address
      : 'Main Campus · Outpatient Atrium & 24-Hour Emergency Wing';

  const handleFilterByDepartment = (deptName: string) => {
    const matchingSpec = specialties.find(
      (s) => s.toLowerCase() === deptName.toLowerCase(),
    );
    if (matchingSpec) {
      setSpecialtyFilter(matchingSpec);
      setSearchQuery('');
    } else {
      setSpecialtyFilter('All');
      setSearchQuery(deptName);
    }
    const section = document.getElementById('doctors');
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <main id="top" className="bg-white overflow-x-clip">
      {error && (
        <div className="mx-auto max-w-6xl px-6 pt-6">
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        </div>
      )}

      {/* 1. Editorial Hero Split */}
      <section className="relative bg-gradient-to-b from-[#F5F9F8] via-white to-white">
        <div className="mx-auto max-w-6xl px-6 pt-8 pb-10 lg:pt-10 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="animate-hero-rise text-sm font-medium text-[#A66A2C]">
                Multi-Specialty Family Care · Trusted Neighborhood Hospital
              </p>
              <h1 className="animate-hero-delay-1 mt-3.5 font-display text-4xl sm:text-5xl lg:text-[56px] font-semibold leading-[1.06] tracking-tight text-[#0D2422] text-balance">
                Healing with warmth. <span className="italic font-normal text-[#0B6B61]">Guiding</span> with science.
              </h1>
              <p className="animate-hero-delay-2 mt-4 max-w-xl text-base leading-[1.7] text-[#3E5552]">
                {heroDescription}
              </p>

              <div className="animate-hero-delay-3 mt-7 flex flex-wrap items-center gap-4">
                <a
                  href="#doctors"
                  className="group inline-flex items-center gap-2 rounded-lg bg-[#0B6B61] px-6 py-3 text-sm font-semibold text-white hover:bg-[#09554D] transition-all duration-200 hover:-translate-y-0.5 whitespace-nowrap"
                >
                  Find a Specialist
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                </a>
                <button
                  type="button"
                  onClick={() => onSignInForPortal('patient')}
                  className="rounded-lg border border-[#C6D5D2] bg-white px-5 py-3 text-sm font-semibold text-[#0D2422] hover:border-[#0B6B61] hover:text-[#0B6B61] transition-colors duration-200 whitespace-nowrap cursor-pointer"
                >
                  Print Prescriptions & Records
                </button>
              </div>

              <div className="animate-hero-delay-3 mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#E0EAE7] pt-4 text-xs text-[#4C6461]">
                {settings?.phoneEmergency && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#0D2422]">
                    <Phone className="h-3.5 w-3.5 text-[#A66A2C]" />
                    Emergency: <span className="font-mono tabular-nums">{settings.phoneEmergency}</span>
                  </span>
                )}
                <span aria-hidden="true" className="hidden sm:inline text-[#B9C9C5]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#0B6B61]" />
                  {settings?.openingHours
                    ? settings.openingHours.split('·')[0].trim()
                    : 'Mon–Sat Outpatient · 24×7 Emergency'}
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="animate-hero-image relative h-72 sm:h-88 lg:h-full min-h-[340px] w-full overflow-hidden rounded-2xl bg-[#0D2422] shadow-[0_22px_50px_-24px_rgba(13,36,34,0.35)]">
                <img
                  src="/src/assets/images/hospital_emergency_wing_1798211492292.jpg"
                  alt="Vijayalaxmi Hospital exterior and emergency entrance illuminated at dusk"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-[20%_center] transition-transform duration-700 hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0D2422]/85 via-[#0D2422]/20 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-6 flex items-end justify-between gap-4 text-white">
                  <div>
                    <p className="text-xs font-medium tracking-wide text-[#CFE4DF]">
                      Because every minute matters
                    </p>
                    <p className="mt-1 font-display text-xl font-medium leading-snug">
                      24-Hour Emergency &amp; Outpatient Campus
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSignInForPortal('doctor')}
                    className="hidden sm:inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/15 backdrop-blur-sm border border-white/25 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Doctor Onboarding
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width Animated Hospital Metrics Row */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-8 border-t border-[#DCE6E3] pt-7 pb-1">
            <Reveal>
              <div className="font-mono text-3xl font-semibold text-[#0D2422] tabular-nums">
                <AnimatedCounter target={departments.length} loading={loading} />
              </div>
              <div className="mt-1.5 text-xs font-medium text-[#4C6461]">
                Specialized clinical departments
              </div>
            </Reveal>
            <Reveal delayMs={70}>
              <div className="font-mono text-3xl font-semibold text-[#0D2422] tabular-nums">
                <AnimatedCounter target={doctors.length} loading={loading} />
              </div>
              <div className="mt-1.5 text-xs font-medium text-[#4C6461]">
                Board-verified physicians on duty
              </div>
            </Reveal>
            <Reveal delayMs={140}>
              <div className="font-mono text-3xl font-semibold text-[#0D2422] tabular-nums">
                <AnimatedCounter target={services.length} loading={loading} />
              </div>
              <div className="mt-1.5 text-xs font-medium text-[#4C6461]">
                Published transparent outpatient services
              </div>
            </Reveal>
            <Reveal delayMs={210}>
              <div className="font-display text-2xl font-semibold text-[#0B6B61]">
                24 / 7
              </div>
              <div className="mt-1.5 text-xs font-medium text-[#4C6461]">
                Emergency reception &amp; digital records
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 2. Continuous Slogan Marquee Ribbon */}
      <section
        aria-label="Hospital Care Commitments"
        className="marquee-wrapper border-y border-[#1B3A37] bg-[#0D2422] py-4 overflow-hidden select-none"
      >
        <div className="marquee-track items-center gap-10">
          {[...SLOGANS, ...SLOGANS].map((slogan, i) => (
            <div key={`${slogan}-${i}`} className="flex items-center gap-10 whitespace-nowrap">
              <span className="font-display italic text-lg sm:text-xl font-normal tracking-wide text-[#EDF5F3]">
                {slogan}
              </span>
              <span aria-hidden="true" className="text-[#C89B65] text-sm">
                ✦
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Our Philosophy & Care Promise */}
      <section id="philosophy" className="scroll-mt-16 bg-white py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <Reveal className="lg:col-span-6">
              <div className="relative overflow-hidden rounded-2xl bg-[#EEF3F2]">
                <img
                  src="/src/assets/images/hospital_doctor_patient_1798211496261.jpg"
                  alt="Senior physician calmly discussing a treatment care plan with a patient"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                />
              </div>
              <p className="mt-3 text-xs text-[#59716E]">
                Unhurried consultations centered on listening, clear explanations, and practical home care plans.
              </p>
            </Reveal>

            <div className="lg:col-span-6">
              <Reveal>
                <p className="text-sm font-medium text-[#A66A2C]">
                  Our promise to every family
                </p>
                <h2 className="mt-3 font-display text-3xl sm:text-4xl font-semibold leading-[1.15] tracking-tight text-[#0D2422] text-balance">
                  “Where clinical excellence meets genuine human kindness.”
                </h2>
                <p className="mt-4 text-sm sm:text-base leading-[1.75] text-[#455C59]">
                  A hospital visit should never feel hurried, confusing, or impersonal. At {hospitalName}, we pair experienced specialists and spotless modern diagnostics with straightforward scheduling, written care summaries, and honest fee communication from day one.
                </p>
              </Reveal>

              <div className="mt-8 space-y-6 border-t border-[#DFE8E5] pt-6">
                {CARE_PILLARS.map((pillar, idx) => (
                  <Reveal key={pillar.num} delayMs={idx * 70} className="flex gap-4 items-start">
                    <span className="font-mono text-xs font-semibold text-[#0B6B61] pt-1 tabular-nums">
                      {pillar.num}
                    </span>
                    <div>
                      <h3 className="font-display text-lg font-semibold text-[#0D2422]">
                        {pillar.title}
                      </h3>
                      <p className="mt-1 text-sm leading-relaxed text-[#4E6562]">
                        {pillar.body}
                      </p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Clinical Departments */}
      <section id="departments" className="scroll-mt-16 border-t border-[#E0EAE7] bg-[#F3F6F5] py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#0B6B61]">
                Centers of care
              </p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0D2422]">
                Clinical Departments
              </h2>
              <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#4A615E]">
                Coordinated outpatient and diagnostic specialties staffed by verified physicians working side by side for your long-term health.
              </p>
            </div>
            <p className="text-xs text-[#59716E] md:text-right max-w-xs">
              Select any department below to view matching physicians and live appointment slots.
            </p>
          </Reveal>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-6">
            {departments.map((dept, index) => (
              <Reveal key={dept.id} delayMs={index * 75}>
                <button
                  type="button"
                  onClick={() => handleFilterByDepartment(dept.name)}
                  className="group flex h-full w-full flex-col justify-between rounded-2xl border border-[#D8E3DF] bg-white p-7 text-left transition-all duration-200 hover:-translate-y-1 hover:border-[#0B6B61]/60 hover:shadow-[0_18px_40px_-24px_rgba(11,107,97,0.35)] cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#A66A2C] tabular-nums">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B6B61] opacity-80 group-hover:opacity-100">
                        View Doctors
                        <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-1" />
                      </span>
                    </div>
                    <h3 className="mt-4 font-display text-2xl font-semibold text-[#0D2422] group-hover:text-[#0B6B61] transition-colors">
                      {dept.name}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#4B625F]">
                      {dept.description}
                    </p>
                  </div>
                  <div className="mt-6 flex items-center gap-2 border-t border-[#E6EEEC] pt-4 text-xs text-[#5B726F]">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[#0B6B61]" />
                    <span className="font-mono">{dept.timings}</span>
                  </div>
                </button>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Approved Doctors Directory */}
      <section id="doctors" className="scroll-mt-16 border-t border-[#E0EAE7] bg-white py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div>
              <p className="text-sm font-medium text-[#A66A2C]">
                Meet our physicians
              </p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0D2422]">
                Doctors Directory
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#4B625F]">
                Dedicated specialists verified by hospital administration and ready to see you on schedule.
              </p>
            </div>

            <div className="flex flex-wrap lg:flex-nowrap items-center gap-3 shrink-0">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B827E]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search doctor or specialty"
                  aria-label="Search doctors"
                  className="w-60 rounded-lg border border-[#CEDBD7] bg-[#FAFDFC] py-2 pl-9 pr-3 text-sm text-[#0D2422] focus:border-[#0B6B61] focus:bg-white focus:outline-none transition-colors"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-[#EFF4F2] p-1 overflow-x-auto">
                {specialties.map((spec) => (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => setSpecialtyFilter(spec)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      specialtyFilter === spec
                        ? 'bg-white text-[#0D2422] shadow-xs'
                        : 'text-[#4F6663] hover:text-[#0D2422]'
                    }`}
                  >
                    {spec}
                  </button>
                ))}
              </div>
            </div>
          </Reveal>

          {loading ? (
            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((k) => (
                <div key={k} className="h-60 rounded-2xl border border-[#DCE6E3] bg-[#F5F8F7]" />
              ))}
            </div>
          ) : filteredDoctors.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-[#DCE6E3] bg-[#F7FAF9] p-12 text-center">
              <p className="text-sm text-[#4B625F]">No approved physicians match your current search.</p>
              <button
                type="button"
                onClick={() => {
                  setSpecialtyFilter('All');
                  setSearchQuery('');
                }}
                className="mt-4 text-xs font-semibold text-[#0B6B61] hover:underline cursor-pointer"
              >
                Reset search &amp; show all specialists
              </button>
            </div>
          ) : (
            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
              {filteredDoctors.map((doc, idx) => {
                const initials = doc.fullName
                  .replace(/^Dr\.\s*/i, '')
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();
                return (
                  <Reveal key={doc.id} delayMs={idx * 75}>
                    <article className="group flex h-full flex-col justify-between rounded-2xl border border-[#DCE6E3] bg-white p-6 transition-all duration-200 hover:-translate-y-1 hover:border-[#0B6B61]/55 hover:shadow-[0_18px_38px_-22px_rgba(13,36,34,0.28)]">
                      <div>
                        <div className="flex items-center gap-3.5">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#0D2422] font-display text-base font-semibold text-[#E8F3F0] transition-colors duration-200 group-hover:bg-[#0B6B61]">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-display truncate text-lg font-semibold text-[#0D2422]">
                              {doc.fullName}
                            </h3>
                            <p className="text-xs font-medium text-[#0B6B61]">
                              {doc.specialty.toLowerCase() === doc.departmentName.toLowerCase()
                                ? doc.specialty
                                : `${doc.specialty} · ${doc.departmentName}`}
                            </p>
                          </div>
                        </div>

                        <p className="mt-4 text-xs font-medium text-[#5B726F]">
                          {doc.qualifications}
                        </p>
                        <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-[#455C59]">
                          {doc.biography}
                        </p>
                      </div>

                      <div className="mt-6 flex items-center justify-between border-t border-[#E6EEEC] pt-4">
                        <div>
                          <div className="text-[11px] text-[#6B827E]">Consultation Fee</div>
                          <span className="font-mono text-sm font-semibold text-[#0D2422] tabular-nums">
                            {formatCurrency(doc.consultationFee, currency)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedDoctorId(doc.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#EFF5F3] px-3.5 py-2 text-xs font-semibold text-[#0B6B61] hover:bg-[#0B6B61] hover:text-white transition-colors duration-200 cursor-pointer whitespace-nowrap"
                        >
                          View Schedule
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </article>
                  </Reveal>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 6. Outpatient Services, Fee Schedule & Diagnostics Showcase */}
      <section id="services" className="scroll-mt-16 border-t border-[#E0EAE7] bg-[#F3F6F5] py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-5">
              <Reveal>
                <p className="text-sm font-medium text-[#0B6B61]">
                  Clear pricing &amp; modern facilities
                </p>
                <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0D2422]">
                  Outpatient Services &amp; Tariffs
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#4B625F]">
                  No hidden charges. Every standard consultation and diagnostic service carries a published fee, itemized invoice, and printable payment receipt.
                </p>
              </Reveal>

              <Reveal delayMs={80} className="grid grid-cols-2 gap-3.5">
                <div className="overflow-hidden rounded-xl bg-[#DCE6E3]">
                  <img
                    src="/src/assets/images/hospital_diagnostics_lab_1798211495051.jpg"
                    alt="Sunlit modern hospital clinical diagnostics laboratory"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full object-cover transition-transform duration-700 hover:scale-105"
                  />
                </div>
                <div className="overflow-hidden rounded-xl bg-[#DCE6E3]">
                  <img
                    src="/src/assets/images/hospital_consultation_suite_1798209997190.jpg"
                    alt="Private outpatient consultation room"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full object-cover transition-transform duration-700 hover:scale-105"
                  />
                </div>
              </Reveal>
              <p className="text-xs text-[#59716E]">
                In-house diagnostics laboratory and quiet private consultation suites on the main floor.
              </p>
            </div>

            <Reveal delayMs={100} className="lg:col-span-7">
              <div className="overflow-x-auto rounded-2xl border border-[#D8E3DF] bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E0EAE7] bg-[#F7FAF9] text-xs font-semibold text-[#4F6663]">
                    <tr>
                      <th className="px-5 py-3.5 whitespace-nowrap">Service</th>
                      <th className="px-5 py-3.5 whitespace-nowrap">Department</th>
                      <th className="px-5 py-3.5 text-right whitespace-nowrap">Standard Fee</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EBF1EF]">
                    {services.map((svc) => (
                      <tr key={svc.id} className="hover:bg-[#F8FBFA] transition-colors">
                        <td className="px-5 py-4">
                          <div className="font-semibold text-[#0D2422]">{svc.name}</div>
                          <div className="mt-0.5 text-xs text-[#59716E]">{svc.description}</div>
                        </td>
                        <td className="px-5 py-4 text-xs font-medium text-[#4F6663] whitespace-nowrap">
                          {svc.departmentName ?? 'General'}
                        </td>
                        <td className="px-5 py-4 text-right font-mono text-sm font-medium text-[#0D2422] tabular-nums whitespace-nowrap">
                          {formatCurrency(svc.baseFee, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs leading-relaxed text-[#4B625F]">
                <div className="rounded-xl border border-[#DCE6E3] bg-white p-5">
                  <h3 className="font-display text-sm font-semibold text-[#0D2422]">
                    Appointment Policy
                  </h3>
                  <p className="mt-1.5">{appointmentPolicyCopy}</p>
                </div>
                <div className="rounded-xl border border-[#DCE6E3] bg-white p-5">
                  <h3 className="font-display text-sm font-semibold text-[#0D2422]">
                    Cancellation Policy
                  </h3>
                  <p className="mt-1.5">{settings?.cancellationPolicy}</p>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 7. Rich Dark Band — Your Visit in 4 Simple Steps */}
      <section className="bg-[#0D2422] text-white py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#D8AD77]">
                Seamless patient journey
              </p>
              <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white text-balance">
                Healthcare made calm, clear, and effortless for families.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onSignInForPortal('patient')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B6B61] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#118579] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Patient Portal
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </Reveal>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {JOURNEY_STEPS.map((step, idx) => {
              const Icon = step.icon;
              return (
                <Reveal key={step.num} delayMs={idx * 80}>
                  <div className="flex h-full flex-col rounded-2xl border border-[#224542] bg-[#13302D] p-6 transition-transform duration-200 hover:-translate-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#C89B65] tabular-nums">
                        {step.num}
                      </span>
                      <Icon className="h-4 w-4 text-[#8EC6BC]" />
                    </div>
                    <h3 className="mt-5 font-display text-xl font-medium text-white">
                      {step.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#C2D6D2]">
                      {step.body}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. Healing Environment & Practical Visitor Guide */}
      <section className="bg-white py-20 lg:py-24">
        <div className="mx-auto max-w-6xl px-6">
          <Reveal className="max-w-2xl">
            <p className="text-sm font-medium text-[#A66A2C]">
              A place designed to restore
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0D2422]">
              Spaces that bring peace while you heal.
            </h2>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#4B625F]">
              Daylit waiting atriums, quiet consultation corridors, and a lush courtyard sanctuary help ease anxiety for patients and loved ones alike.
            </p>
          </Reveal>

          <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Reveal className="lg:col-span-8">
              <div className="overflow-hidden rounded-2xl bg-[#EEF3F2] h-full">
                <img
                  src="/src/assets/images/hospital_healing_garden_1798211494409.jpg"
                  alt="Sunlit indoor courtyard healing garden with stone benches and lush greenery"
                  referrerPolicy="no-referrer"
                  className="h-72 sm:h-80 lg:h-full w-full object-cover transition-transform duration-700 hover:scale-[1.02]"
                />
              </div>
            </Reveal>
            <Reveal delayMs={90} className="lg:col-span-4">
              <div className="overflow-hidden rounded-2xl bg-[#EEF3F2] h-full">
                <img
                  src="/src/assets/images/hospital_atrium_hero_1798209997121.jpg"
                  alt="Vijayalaxmi Hospital main reception atrium"
                  referrerPolicy="no-referrer"
                  className="h-64 lg:h-full w-full object-cover transition-transform duration-700 hover:scale-[1.03]"
                />
              </div>
            </Reveal>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 border-t border-[#DCE6E3] pt-8">
            {VISITOR_INFO.map((item, idx) => (
              <Reveal key={item.label} delayMs={idx * 60}>
                <h3 className="font-display text-base font-semibold text-[#0D2422]">
                  {item.label}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4F6663]">
                  {item.value}
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 9. Patient Guidance & FAQ Accordion */}
      <section id="faq" className="scroll-mt-16 border-t border-[#E0EAE7] bg-[#F3F6F5] py-20 lg:py-24">
        <div className="mx-auto max-w-4xl px-6">
          <Reveal className="text-center">
            <p className="text-sm font-medium text-[#0B6B61]">
              Helpful answers
            </p>
            <h2 className="mt-2 font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#0D2422]">
              Patient &amp; Visitor Guide
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#4B625F]">
              Quick answers about bookings, hospital visits, prescriptions, and billing.
            </p>
          </Reveal>

          <div className="mt-10 divide-y divide-[#D7E2DE] rounded-2xl border border-[#D7E2DE] bg-white px-6 sm:px-8">
            {PATIENT_FAQS.map((item, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={item.q} className="py-5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left cursor-pointer group"
                  >
                    <span className="font-display text-lg font-medium text-[#0D2422] group-hover:text-[#0B6B61] transition-colors">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#0B6B61] transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  <div className="accordion-panel" data-open={isOpen}>
                    <div className="accordion-inner">
                      <p className="pt-3 pr-8 text-sm leading-relaxed text-[#4B625F]">
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 10. Coordinated Editorial Footer */}
      <footer id="contact" className="bg-[#0D2422] text-[#C5D8D4] pt-16 pb-10">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-[#21423F]">
            <div className="md:col-span-5">
              <div className="font-display text-2xl font-semibold text-white">
                {hospitalName}
              </div>
              <p className="mt-2 font-display italic text-base text-[#8EC6BC]">
                “Caring for every heartbeat, every generation.”
              </p>
              <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-[#AFC4C0] max-w-sm">
                <MapPin className="h-4 w-4 shrink-0 text-[#C89B65] mt-0.5" />
                <span>{campusAddress}</span>
              </p>
            </div>

            <div className="md:col-span-2 space-y-2.5 text-xs">
              <div className="font-semibold text-white mb-3">Explore</div>
              <a href="#philosophy" className="block hover:text-white transition-colors">Our Care</a>
              <a href="#departments" className="block hover:text-white transition-colors">Departments</a>
              <a href="#doctors" className="block hover:text-white transition-colors">Doctors</a>
              <a href="#services" className="block hover:text-white transition-colors">Services &amp; Fees</a>
              <a href="#faq" className="block hover:text-white transition-colors">Patient Guide</a>
            </div>

            <div className="md:col-span-3 space-y-2 text-xs">
              <div className="font-semibold text-white mb-3">Contact &amp; Hours</div>
              <p>Reception: <span className="font-mono text-white">{settings?.phonePrimary}</span></p>
              <p>Emergency: <span className="font-mono text-[#E7C08E]">{settings?.phoneEmergency}</span></p>
              <p>Email: {settings?.email}</p>
              <p className="pt-1 text-[#9FB6B2]">{settings?.openingHours}</p>
            </div>

            <div className="md:col-span-2 flex flex-col items-start md:items-end justify-start gap-3">
              <button
                type="button"
                onClick={() => onSignInForPortal('patient')}
                className="rounded-lg bg-[#0B6B61] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#118579] transition-colors cursor-pointer whitespace-nowrap"
              >
                Patient Portal
              </button>
              <button
                type="button"
                onClick={() => onSignInForPortal('doctor')}
                className="rounded-lg border border-[#2C5551] px-4 py-2 text-xs font-medium text-[#CFE4DF] hover:border-[#8EC6BC] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Doctor Onboarding
              </button>
            </div>
          </div>

          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#8AA4A0]">
            <p>© {new Date().getFullYear()} {hospitalName}. All rights reserved.</p>
            <p>Appointments, prescriptions, billing &amp; medical summaries managed with strict privacy.</p>
          </div>
        </div>
      </footer>

      {selectedDoctorId !== null && (
        <DoctorDetailModal
          doctorId={selectedDoctorId}
          currency={currency}
          onClose={() => setSelectedDoctorId(null)}
          onProceedToBook={(doc, date, startTime) => {
            setSelectedDoctorId(null);
            onStartBooking(doc, date, startTime);
          }}
        />
      )}
    </main>
  );
};
