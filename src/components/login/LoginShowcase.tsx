'use client';

import Image from 'next/image';
import {
  IconChartBar,
  IconChatText,
  IconEyeSlash,
  IconFilePdf,
  IconKey,
  IconLock,
  IconShieldCheck,
} from '@/components/icons';
import type { PortalType } from '@/components/login/AuthCard';

type ShowcaseItem = {
  title: string;
  detail: string;
  tone: string;
  icon: React.ReactNode;
};

const STUDENT_ITEMS: ShowcaseItem[] = [
  {
    title: 'Unlinked comments',
    detail:
      'Evaluation comments are stored in a table with no student column, so your account is never joined to what you write.',
    tone: 'bg-tint-slate border-tint-slate-border text-slate-text',
    icon: <IconEyeSlash className="h-4 w-4" />,
  },
  {
    title: 'Signed submission receipts',
    detail:
      'Each submission issues a QR-linked receipt signed with the portal Ed25519 key for independent verification.',
    tone: 'bg-tint-gold border-tint-gold-border text-gold-text',
    icon: <IconKey className="h-4 w-4" />,
  },
  {
    title: 'Database-enforced access',
    detail:
      'Enrollment checks, active semester windows, and row-level security run in Postgres rather than the browser.',
    tone: 'bg-tint-sage border-tint-sage-border text-positive',
    icon: <IconShieldCheck className="h-4 w-4" />,
  },
  {
    title: 'One immutable entry',
    detail:
      'Students submit one evaluation per enrolled subject each semester; submitted records cannot be edited or deleted.',
    tone: 'bg-tint-maroon border-tint-maroon-border text-primary',
    icon: <IconLock className="h-4 w-4" />,
  },
];

const STAFF_ITEMS: ShowcaseItem[] = [
  {
    title: 'Role-scoped analytics',
    detail:
      'Faculty see their own subject results and anonymous comments; the dean sees college-wide rankings and criteria.',
    tone: 'bg-tint-slate border-tint-slate-border text-slate-text',
    icon: <IconChartBar className="h-4 w-4" />,
  },
  {
    title: 'Deterministic sentiment',
    detail:
      'Comments are tagged server-side with a Tagalog and English lexicon, with zero third-party network calls.',
    tone: 'bg-tint-sage border-tint-sage-border text-positive',
    icon: <IconChatText className="h-4 w-4" />,
  },
  {
    title: 'Exportable PDF reports',
    detail:
      'Generate semester, faculty, and department summary reports directly from live database aggregates.',
    tone: 'bg-tint-gold border-tint-gold-border text-gold-text',
    icon: <IconFilePdf className="h-4 w-4" />,
  },
  {
    title: 'Audited administration',
    detail:
      'Program, semester, enrollment, and rubric changes are recorded in an administrative audit trail.',
    tone: 'bg-tint-maroon border-tint-maroon-border text-primary',
    icon: <IconShieldCheck className="h-4 w-4" />,
  },
];

/** Right-hand institutional briefing column for desktop viewports. */
export function LoginShowcase({ portal }: { portal: PortalType }) {
  const isStudent = portal === 'student';
  const items = isStudent ? STUDENT_ITEMS : STAFF_ITEMS;

  return (
    <section
      aria-label="Portal overview"
      className={`hidden border-l p-8 md:col-span-6 md:flex md:flex-col md:justify-between lg:col-span-7 lg:p-12 xl:p-16 ${
        isStudent
          ? 'border-tint-maroon-border bg-tint-maroon'
          : 'border-tint-slate-border bg-tint-slate'
      }`}
    >
      {/* Official University Lockup */}
      <div className="flex items-center gap-3.5">
        <Image
          src="/csu-cetc-logo-96.png"
          alt="Cotabato State University - CETC Logo"
          width={52}
          height={52}
          className="h-13 w-13 shrink-0 object-contain"
          priority
        />
        <div>
          <p className="font-display text-xl font-bold tracking-tight text-foreground leading-tight">
            CSU <span className="text-primary">CETC</span>
          </p>
          <p className="mt-0.5 text-xs text-zinc-600">
            Cotabato State University · College of Engineering, Technology and Computing
          </p>
        </div>
      </div>

      {/* Editorial Lead + Ruled Specification Ledger */}
      <div className="my-auto max-w-xl space-y-7 py-8">
        <div className="space-y-3 md:min-h-[132px]">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-foreground leading-[1.2] text-balance lg:text-[28px]">
            {isStudent
              ? 'Course feedback separated from your identity.'
              : 'Semester appraisal analytics for leadership and faculty.'}
          </h2>
          <p className="text-sm leading-relaxed text-zinc-700 text-pretty lg:text-[15px]">
            {isStudent
              ? 'Each semester, CETC students review their instructors. This portal collects those evaluations and turns them into the reports the college needs.'
              : 'Review subject averages, criterion breakdowns, and anonymous comment sentiment across academic terms under Postgres row-level security.'}
          </p>
        </div>

        <ul className="divide-y divide-border rounded-2xl border border-border bg-card px-5 shadow-xs">
          {items.map((item) => (
            <li key={item.title} className="flex items-start gap-3.5 py-4 md:min-h-[84px]">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${item.tone}`}
              >
                {item.icon}
              </div>
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                <p className="text-xs leading-relaxed text-zinc-600">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4 text-xs text-zinc-600">
        <span>
          {isStudent
            ? 'Faculty Evaluation System'
            : 'Academic Leadership & Quality Assurance'}
        </span>
        <div className="flex items-center gap-4">
          <a
            href="/.well-known/receipt-jwks.json"
            className="font-medium text-zinc-700 underline-offset-4 hover:text-primary hover:underline"
          >
            Public receipt key (JWKS)
          </a>
          <span>© Cotabato State University</span>
        </div>
      </div>
    </section>
  );
}
