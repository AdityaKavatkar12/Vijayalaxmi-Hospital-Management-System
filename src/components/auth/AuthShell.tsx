import React from 'react';
import { ArrowLeft, ShieldCheck, CalendarCheck, FileText, CreditCard } from 'lucide-react';

interface AuthShellProps {
  hospitalName: string;
  eyebrow: string;
  heading: string;
  description: string;
  onBackHome: () => void;
  children: React.ReactNode;
}

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Role-protected access',
    text: 'Separate workspaces for administrators, doctors, nurses, and patients with verified permissions.',
  },
  {
    icon: CalendarCheck,
    title: 'Conflict-safe scheduling',
    text: 'Real-time physician availability prevents double bookings and respects leave dates.',
  },
  {
    icon: FileText,
    title: 'Printable medical documents',
    text: 'Download clean PDF prescriptions, invoices, receipts, and patient summaries anytime.',
  },
  {
    icon: CreditCard,
    title: 'Transparent hospital billing',
    text: 'Published service tariffs, offline receipts, and administrator-reviewed concessions.',
  },
];

export const AuthShell: React.FC<AuthShellProps> = ({
  hospitalName,
  eyebrow,
  heading,
  description,
  onBackHome,
  children,
}) => {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left Brand Panel (Dark Navy / Botanical Ink) */}
      <aside className="lg:col-span-5 flex flex-col justify-between bg-[#0D2422] text-white px-8 py-10 lg:px-12 lg:py-12">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-[#A9C5C0] hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {hospitalName}
          </button>

          <div className="mt-10">
            <div className="font-display text-2xl font-semibold tracking-tight text-white">
              {hospitalName}
            </div>
            <p className="mt-1 font-display italic text-sm text-[#8EC6BC]">
              “Healing with warmth. Guiding with science.”
            </p>
          </div>

          <div className="mt-10">
            <p className="text-xs font-medium text-[#D8AD77]">{eyebrow}</p>
            <h1 className="mt-2 font-display text-3xl lg:text-[38px] font-semibold leading-[1.12] tracking-tight text-white text-balance">
              {heading}
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#BED4D0] max-w-md">
              {description}
            </p>
          </div>

          <div className="mt-10 hidden sm:grid grid-cols-1 gap-5 border-t border-[#1F403D] pt-8">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#143532] border border-[#244B47] text-[#8EC6BC]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#A8C1BC]">{item.text}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-[#1F403D] text-xs text-[#84A29D]">
          © {new Date().getFullYear()} {hospitalName} · Private clinical &amp; billing records
        </div>
      </aside>

      {/* Right Clean Form Panel */}
      <main className="lg:col-span-7 flex flex-col justify-center px-6 py-10 sm:px-10 lg:px-16 bg-white">
        <div className="mx-auto w-full max-w-lg">{children}</div>
      </main>
    </div>
  );
};
