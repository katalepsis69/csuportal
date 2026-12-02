'use client';

import { useState, Suspense } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { IconBuildings, IconGraduationCap } from '@/components/icons';
import { AuthCard, type PortalType } from '@/components/login/AuthCard';
import { LoginShowcase } from '@/components/login/LoginShowcase';

function PortalSwitcher({
  portal,
  onChange,
  compact = false,
}: {
  portal: PortalType;
  onChange: (next: PortalType) => void;
  compact?: boolean;
}) {
  const btnBase =
    'flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-[background-color,color,box-shadow] duration-150 ease-out';

  return (
    <div
      role="group"
      aria-label="Select portal"
      className={`grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted p-1 ${
        compact ? 'w-full max-w-[440px]' : 'w-full'
      }`}
    >
      <button
        type="button"
        aria-pressed={portal === 'student'}
        onClick={() => onChange('student')}
        className={`${btnBase} ${
          portal === 'student'
            ? 'border border-border bg-card font-semibold text-foreground shadow-xs'
            : 'border border-transparent text-zinc-600 hover:text-foreground'
        }`}
      >
        <IconGraduationCap
          className={`h-4 w-4 shrink-0 ${portal === 'student' ? 'text-primary' : 'text-zinc-500'}`}
        />
        <span>Student</span>
      </button>
      <button
        type="button"
        aria-pressed={portal === 'staff'}
        onClick={() => onChange('staff')}
        className={`${btnBase} ${
          portal === 'staff'
            ? 'border border-border bg-card font-semibold text-foreground shadow-xs'
            : 'border border-transparent text-zinc-600 hover:text-foreground'
        }`}
      >
        <IconBuildings
          className={`h-4 w-4 shrink-0 ${portal === 'staff' ? 'text-primary' : 'text-zinc-500'}`}
        />
        <span>Faculty &amp; Staff</span>
      </button>
    </div>
  );
}

function LoginContent() {
  const searchParams = useSearchParams();

  const initialPortal: PortalType = searchParams.get('portal') === 'staff' ? 'staff' : 'student';
  const [portal, setPortal] = useState<PortalType>(initialPortal);
  const authError =
    searchParams.get('error') === 'auth_callback'
      ? 'Sign-in or recovery link could not be verified. Please try again.'
      : null;

  // Keep URL search parameter in sync without re-renders. Keying AuthCard on
  // portal remounts it cleanly so switching portals resets form state.
  function handlePortalChange(newPortal: PortalType) {
    setPortal(newPortal);
    const url = new URL(window.location.href);
    url.searchParams.set('portal', newPortal);
    window.history.replaceState(null, '', url.toString());
  }

  return (
    <main className="flex min-h-[100dvh] w-full flex-col bg-background text-foreground md:grid md:grid-cols-12">
      {/* Mobile Masthead (< 768px) */}
      <header
        className={`flex flex-col items-center gap-4 border-b px-4 py-5 md:hidden ${
          portal === 'student'
            ? 'border-tint-maroon-border bg-tint-maroon'
            : 'border-tint-slate-border bg-tint-slate'
        }`}
      >
        <div className="flex w-full max-w-[440px] items-center gap-3">
          <Image
            src="/csu-cetc-logo-96.png"
            alt="Cotabato State University - CETC"
            width={40}
            height={40}
            className="h-10 w-10 shrink-0 object-contain"
            priority
          />
          <div className="min-w-0">
            <p className="font-display text-base font-bold tracking-tight text-foreground leading-tight">
              CSU <span className="text-primary">CETC</span>
            </p>
            <p className="truncate text-xs text-zinc-600">
              Cotabato State University · Faculty Evaluation
            </p>
          </div>
        </div>

        <PortalSwitcher portal={portal} onChange={handlePortalChange} compact />
      </header>

      {/* Left Column: Authentication Form */}
      <section className="flex min-w-0 flex-1 flex-col items-center justify-start px-4 py-6 sm:px-8 md:col-span-6 md:pt-16 lg:col-span-5 lg:px-10 lg:pt-20">
        <div className="w-full min-w-0 max-w-[440px] space-y-4">
          <div className="hidden md:block">
            <PortalSwitcher portal={portal} onChange={handlePortalChange} />
          </div>

          <AuthCard key={portal} portal={portal} initialError={authError} />

          {/* Mobile trust & verification footer */}
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-zinc-600 md:hidden">
            <span>Anonymous &amp; Ed25519 receipt-signed</span>
            <a
              href="/.well-known/receipt-jwks.json"
              className="font-medium text-zinc-700 underline-offset-4 hover:text-primary hover:underline"
            >
              Public receipt key
            </a>
          </footer>
        </div>
      </section>

      {/* Right Column: Institutional Context & Integrity Guarantees */}
      <LoginShowcase portal={portal} />
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] w-full bg-background" />}>
      <LoginContent />
    </Suspense>
  );
}
