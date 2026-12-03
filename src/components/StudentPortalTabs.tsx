'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

type StudentView = 'all' | 'pending' | 'completed';

export function isPlainPrimaryClick(e: React.MouseEvent): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

export function isStudentTabHref(href: string): boolean {
  return href === '/student' || href.startsWith('/student?');
}

export function StudentViewLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (pathname === '/student' && isStudentTabHref(href) && isPlainPrimaryClick(e)) {
          e.preventDefault();
          window.history.pushState(null, '', href);
        }
      }}
      className={className}
    >
      {children}
    </Link>
  );
}

type StudentPortalTabsProps = {
  initialView: StudentView;
  semesterLabel?: string | null;
  semesterText: string;
  open: boolean;
  hasSemester: boolean;
  pendingCount: number;
  overviewNode: React.ReactNode;
  pendingNode: React.ReactNode;
  completedNode: React.ReactNode;
};

function TabsFrame({
  activeView,
  semesterLabel,
  semesterText,
  open,
  hasSemester,
  pendingCount,
  overviewNode,
  pendingNode,
  completedNode,
}: Omit<StudentPortalTabsProps, 'initialView'> & { activeView: StudentView }) {
  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-border">
        <div>
          <span className="inline-flex items-center rounded-md border border-tint-maroon-border bg-tint-maroon px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary mb-1.5">
            Student workspace
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold font-display tracking-tight text-foreground">
            {activeView === 'pending'
              ? 'Evaluate Faculty'
              : activeView === 'completed'
                ? 'My Evaluations'
                : 'Faculty Evaluations'}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">{semesterText}</p>
        </div>

        {open && pendingCount > 0 && activeView !== 'pending' && (
          <StudentViewLink
            href="/student?view=pending"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-tint-maroon border border-tint-maroon-border px-3.5 py-2 text-xs text-primary font-semibold hover:border-primary/50 transition-colors"
          >
            {pendingCount} to complete
          </StudentViewLink>
        )}
      </div>

      {!open && activeView !== 'completed' && (
        <div
          role="status"
          className="rounded-2xl border border-tint-gold-border bg-tint-gold px-5 py-3.5 text-xs text-gold-text flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <span className="font-semibold">
            {hasSemester
              ? `${semesterLabel ? `${semesterLabel} is currently in progress. ` : ''}The evaluation window is currently closed.`
              : 'No active semester is open for evaluations yet.'}
          </span>
          <span>
            {hasSemester
              ? activeView === 'all'
                ? 'You can still check your schedule, look up a receipt, or review completed evaluations anytime.'
                : 'These subjects will open for feedback once the evaluation period starts.'
              : 'Check back once the college office opens the semester evaluation period.'}
          </span>
        </div>
      )}

      {activeView === 'all' && overviewNode}
      {activeView === 'pending' && pendingNode}
      {activeView === 'completed' && completedNode}
    </>
  );
}

function StudentPortalTabsLive(props: StudentPortalTabsProps) {
  const searchParams = useSearchParams();
  const param = searchParams.get('view');
  const activeView: StudentView =
    param === 'pending' ? 'pending' : param === 'completed' ? 'completed' : 'all';

  return <TabsFrame {...props} activeView={activeView} />;
}

export function StudentPortalTabs(props: StudentPortalTabsProps) {
  return (
    <Suspense fallback={<TabsFrame {...props} activeView={props.initialView} />}>
      <StudentPortalTabsLive {...props} />
    </Suspense>
  );
}
