import React, { useEffect, useState } from 'react';
import type { AuthUserContext } from '../types/hospital';

interface PublicHeaderProps {
  hospitalName: string;
  authUser: AuthUserContext | null;
  onSignIn: () => void;
  onOpenPortal: () => void;
  signingIn: boolean;
}

export const PublicHeader: React.FC<PublicHeaderProps> = ({
  hospitalName,
  authUser,
  onSignIn,
  onOpenPortal,
  signingIn,
}) => {
  const [scrollProgress, setScrollProgress] = useState(0);
  const [elevated, setElevated] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      setElevated(scrollTop > 12);
      setScrollProgress(docHeight > 0 ? Math.min(1, scrollTop / docHeight) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-200 bg-white/95 backdrop-blur-md ${
        elevated ? 'border-[#D3DFDC]' : 'border-[#E6EEEC]'
      }`}
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
        <a
          href="#top"
          className="font-display text-xl font-semibold tracking-tight text-[#0D2422] whitespace-nowrap shrink-0 hover:text-[#0B6B61] transition-colors"
        >
          {hospitalName}
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#39504D]">
          <a
            href="#philosophy"
            className="nav-link-underline hover:text-[#0D2422] transition-colors whitespace-nowrap shrink-0"
          >
            Our Care
          </a>
          <a
            href="#departments"
            className="nav-link-underline hover:text-[#0D2422] transition-colors whitespace-nowrap shrink-0"
          >
            Departments
          </a>
          <a
            href="#doctors"
            className="nav-link-underline hover:text-[#0D2422] transition-colors whitespace-nowrap shrink-0"
          >
            Doctors
          </a>
          <a
            href="#services"
            className="nav-link-underline hover:text-[#0D2422] transition-colors whitespace-nowrap shrink-0"
          >
            Services
          </a>
          <a
            href="#faq"
            className="nav-link-underline hover:text-[#0D2422] transition-colors whitespace-nowrap shrink-0"
          >
            Patient Guide
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {authUser ? (
            <button
              type="button"
              onClick={onOpenPortal}
              className="rounded-lg bg-[#0D2422] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0B6B61] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Portal
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="rounded-lg bg-[#0B6B61] px-4 py-2 text-xs font-semibold text-white hover:bg-[#09554D] disabled:opacity-60 transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn ? 'Signing in...' : 'Sign In'}
            </button>
          )}
        </div>
      </div>

      {/* Subtle compositor-only scroll progress indicator */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full origin-left bg-[#0B6B61] transition-transform duration-150"
        style={{ transform: `scaleX(${scrollProgress})` }}
      />
    </header>
  );
};
