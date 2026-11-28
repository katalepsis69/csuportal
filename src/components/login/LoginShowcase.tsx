'use client';

import Image from 'next/image';
import type { PortalType } from '@/components/login/AuthCard';

/** The login page's editorial right column: branding, what the portal does. */
export function LoginShowcase({ portal }: { portal: PortalType }) {
  return (
    <section className="md:col-span-6 hidden md:flex flex-col justify-between p-8 lg:p-12 xl:p-16 relative overflow-hidden bg-canvas">
      {/* Top Branding (Official Logo + CSU CETC) */}
      <div className="relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-3.5">
          <Image
            src="/csu-cetc-logo.png"
            alt="Cotabato State University - CETC Logo"
            width={56}
            height={56}
            className="h-14 w-14 object-contain shrink-0"
          />
          <div>
            <div
              className="text-2xl font-extrabold tracking-[0.03em] leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              CSU <span className="text-brand">CETC</span>
            </div>
            <p className="text-xs text-cream-muted tracking-wide mt-0.5">
              Cotabato State University · College of Engineering, Technology and Computing
            </p>
          </div>
        </div>

        <span className="badge hidden lg:inline-flex text-[11px]">
          {portal === 'student' ? 'Student Portal' : 'Academic Leadership'}
        </span>
      </div>

      {/* What the portal does */}
      <div className="relative z-10 my-auto py-6 space-y-5 max-w-xl">
        <p className="text-lg xl:text-xl font-medium text-cream leading-snug">
          Each semester CETC students review their instructors. This portal collects those
          evaluations and turns them into the reports the college needs.
        </p>
        <ul className="space-y-2.5 text-xs text-cream-muted">
          <li className="flex gap-2">
            <span className="text-brand">•</span>
            <span>Comments are stored in a table that carries no student identifier — the link to who
            wrote one is never created.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-brand">•</span>
            <span>Each submission is signed with the portal&apos;s Ed25519 key, so a receipt can be
            verified without trusting the database.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-brand">•</span>
            <span>Ratings, comments and access are enforced by Postgres row-level security, not by the
            browser.</span>
          </li>
          <li className="flex gap-2">
            <span className="text-brand">•</span>
            <span>One evaluation per enrolled subject per semester, immutable once submitted.</span>
          </li>
        </ul>
      </div>

      {/* Footer */}
      <div className="relative z-10 text-xs text-muted-foreground border-t border-subtle pt-4 flex items-center justify-between">
        <span>{portal === 'student' ? 'Faculty Evaluation System' : 'Academic Leadership & Quality Assurance'}</span>
        <span>© Cotabato State University</span>
      </div>
    </section>
  );
}
