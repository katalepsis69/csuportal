'use client';

import { useState, Suspense } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { AuthCard, type PortalType } from '@/components/login/AuthCard';
import { LoginShowcase } from '@/components/login/LoginShowcase';

function LoginContent() {
  const searchParams = useSearchParams();

  // Portal switcher state: 'student' or 'staff'
  const initialPortal: PortalType = searchParams.get('portal') === 'staff' ? 'staff' : 'student';
  const [portal, setPortal] = useState<PortalType>(initialPortal);
  const authError =
    searchParams.get('error') === 'auth_callback'
      ? 'Sign-in or recovery link could not be verified. Please try again.'
      : null;

  // Keep URL search parameter in sync without re-renders. The AuthCard is keyed
  // on portal, so switching remounts it and resets mode/error/password exactly
  // like the previous in-page handler did.
  function handlePortalChange(newPortal: PortalType) {
    setPortal(newPortal);
    const url = new URL(window.location.href);
    url.searchParams.set('portal', newPortal);
    window.history.replaceState(null, '', url.toString());
  }

  return (
    <main className="min-h-[100dvh] w-full flex flex-col md:grid md:grid-cols-12 bg-canvas text-cream selection:bg-brand/30">
      {/* Mobile Masthead (< 768px) */}
      <div className="md:hidden flex flex-col items-center pt-5 pb-3 px-4 text-center border-b border-subtle bg-panel/40">
        <div className="flex items-center gap-2.5">
          <Image
            src="/csu-cetc-logo.png"
            alt="Cotabato State University - CETC"
            width={36}
            height={36}
            className="h-9 w-9 object-contain shrink-0"
            priority
          />
          <div className="text-left">
            <div
              className="text-lg font-extrabold tracking-wide leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              CSU <span className="text-brand">CETC</span>
            </div>
            <p className="text-[10px] text-cream-muted">Cotabato State University</p>
          </div>
        </div>

        {/* Mobile Portal Switcher */}
        <div className="w-full max-w-[340px] mt-4 grid grid-cols-2 rounded-xl bg-bg2/90 p-1 border border-subtle shadow-inner">
          <button
            type="button"
            onClick={() => handlePortalChange('student')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
              portal === 'student'
                ? 'bg-panel text-cream shadow-sm border border-subtle'
                : 'text-cream-muted hover:text-cream'
            }`}
          >
            Student Portal
          </button>
          <button
            type="button"
            onClick={() => handlePortalChange('staff')}
            className={`rounded-lg py-1.5 text-xs font-semibold transition-all ${
              portal === 'staff'
                ? 'bg-panel text-cream shadow-sm border border-subtle'
                : 'text-cream-muted hover:text-cream'
            }`}
          >
            Faculty & Staff
          </button>
        </div>
      </div>

      {/* Left Column: Authentication Form Panel (LEFT SIDE) */}
      <section className="md:col-span-6 flex flex-col items-center justify-center p-4 sm:p-8 xl:p-12 border-b md:border-b-0 md:border-r border-subtle relative bg-canvas">
        {/* Desktop Portal Switcher Pill */}
        <div className="w-full max-w-[440px] mb-5 hidden md:block">
          <div className="rounded-2xl bg-bg2/90 p-1.5 border border-subtle shadow-xs">
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => handlePortalChange('student')}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-semibold transition-all duration-200 ${
                  portal === 'student'
                    ? 'bg-panel text-cream shadow-sm border border-subtle font-bold'
                    : 'text-cream-muted hover:text-cream hover:bg-panel/40'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${portal === 'student' ? 'bg-brand' : 'bg-cream-muted/40'}`} />
                Student Portal
              </button>
              <button
                type="button"
                onClick={() => handlePortalChange('staff')}
                className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs font-semibold transition-all duration-200 ${
                  portal === 'staff'
                    ? 'bg-panel text-cream shadow-sm border border-subtle font-bold'
                    : 'text-cream-muted hover:text-cream hover:bg-panel/40'
                }`}
              >
                <span className={`h-2 w-2 rounded-full ${portal === 'staff' ? 'bg-brand' : 'bg-cream-muted/40'}`} />
                Faculty & Staff
              </button>
            </div>
          </div>
        </div>

        {/* Authentication Card (login / signup / forgot-password flows) */}
        <AuthCard key={portal} portal={portal} initialError={authError} />
      </section>

      {/* Right Column: Refined Editorial Showcase (Quote + Live Preview) */}
      <LoginShowcase portal={portal} />
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] w-full bg-canvas" />}>
      <LoginContent />
    </Suspense>
  );
}
