import React from 'react';

export function SkeletonBar({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-muted ${className}`} />;
}

export function SpinnerIcon({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      className={`animate-spin spinner-spin ${className}`}
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path
        d="M14 8a6 6 0 0 0-6-6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Keeps loading spinner and label inside the triggering button instead of a separate status row. */
export function ButtonContent({
  busy,
  busyLabel,
  children,
  icon,
}: {
  busy: boolean;
  busyLabel: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <>
      {busy ? <SpinnerIcon className="h-3.5 w-3.5 shrink-0" /> : icon}
      <span>{busy ? busyLabel : children}</span>
    </>
  );
}

export function PortalRouteSkeleton() {
  return (
    <div
      className="space-y-6 animate-[fade-in_150ms_ease-out]"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-border">
        <div className="space-y-2">
          <SkeletonBar className="h-5 w-28 rounded-md" />
          <SkeletonBar className="h-8 w-64 max-w-full" />
          <SkeletonBar className="h-4 w-80 max-w-full" />
        </div>
        <SkeletonBar className="h-11 w-40 rounded-xl shrink-0" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-border bg-card p-5 flex items-center gap-4"
          >
            <SkeletonBar className="h-11 w-11 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBar className="h-3 w-20" />
              <SkeletonBar className="h-7 w-14" />
              <SkeletonBar className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-border bg-muted/50">
          <SkeletonBar className="h-4 w-36" />
          <SkeletonBar className="h-9 w-48 rounded-xl" />
        </div>
        <div className="divide-y divide-border">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="px-6 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <SkeletonBar className="h-9 w-9 shrink-0 rounded-lg" />
                <div className="space-y-1.5 min-w-0 flex-1 max-w-xs">
                  <SkeletonBar className="h-4 w-40 max-w-full" />
                  <SkeletonBar className="h-3 w-24" />
                </div>
              </div>
              <SkeletonBar className="h-7 w-20 rounded-md hidden sm:block" />
              <SkeletonBar className="h-9 w-24 rounded-xl shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StudentDashboardSkeleton() {
  return (
    <div
      className="space-y-6 animate-[fade-in_150ms_ease-out]"
      aria-busy="true"
      aria-label="Loading student workspace"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-border">
        <div className="space-y-2">
          <SkeletonBar className="h-5 w-32 rounded-md" />
          <SkeletonBar className="h-8 w-56" />
          <SkeletonBar className="h-4 w-64 max-w-full" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-border bg-card p-5 flex items-center gap-4"
          >
            <SkeletonBar className="h-12 w-12 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-2">
              <SkeletonBar className="h-3 w-20" />
              <SkeletonBar className="h-7 w-10" />
              <SkeletonBar className="h-3 w-28" />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        <div className="px-5 py-4 border-b border-border bg-muted/50 flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <SkeletonBar className="h-4 w-32" />
            <SkeletonBar className="h-3 w-48" />
          </div>
          <SkeletonBar className="h-10 w-28 rounded-xl" />
        </div>
        <div className="divide-y divide-border">
          {[0, 1].map((row) => (
            <div
              key={row}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-2">
                <SkeletonBar className="h-4 w-28" />
                <SkeletonBar className="h-4 w-52 max-w-full" />
                <SkeletonBar className="h-3 w-36" />
              </div>
              <SkeletonBar className="h-11 w-32 rounded-xl shrink-0" />
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[0, 1].map((col) => (
          <div key={col} className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex items-center gap-3">
              <SkeletonBar className="h-10 w-10 rounded-xl shrink-0" />
              <div className="space-y-1.5 flex-1">
                <SkeletonBar className="h-4 w-36" />
                <SkeletonBar className="h-3 w-52 max-w-full" />
              </div>
            </div>
            <SkeletonBar className="h-20 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EvalFormSkeleton() {
  return (
    <div
      className="space-y-6 animate-[fade-in_150ms_ease-out]"
      aria-busy="true"
      aria-label="Loading evaluation form"
    >
      <div className="rounded-2xl border border-border bg-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBar className="h-5 w-24 rounded-md" />
          <SkeletonBar className="h-7 w-64 max-w-full" />
          <SkeletonBar className="h-4 w-44" />
        </div>
        <SkeletonBar className="h-16 w-44 rounded-xl" />
      </div>

      {[0, 1, 2, 3].map((q) => (
        <div key={q} className="rounded-2xl border border-border bg-card p-5 space-y-4">
          <div className="space-y-1.5">
            <SkeletonBar className="h-3 w-20" />
            <SkeletonBar className="h-4 w-80 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <SkeletonBar key={n} className="h-11 w-11 rounded-xl" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function DrawerDossierSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading faculty details">
      <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-3">
        <SkeletonBar className="h-3.5 w-32" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-1.5">
            <div className="flex justify-between gap-4">
              <SkeletonBar className="h-3 w-24" />
              <SkeletonBar className="h-3 w-10" />
            </div>
            <SkeletonBar className="h-2 w-full rounded-full" />
          </div>
        ))}
      </div>

      <div className="space-y-2.5">
        <SkeletonBar className="h-3.5 w-28" />
        {[0, 1].map((c) => (
          <div key={c} className="rounded-xl border border-border bg-card p-3.5 space-y-2">
            <SkeletonBar className="h-3 w-20 rounded-md" />
            <SkeletonBar className="h-3.5 w-full" />
            <SkeletonBar className="h-3.5 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function BarChartSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-[220px] w-full flex items-end justify-around gap-4 px-6 pb-8 pt-6"
    >
      <SkeletonBar className="w-10 h-24 rounded-t-lg rounded-b-none" />
      <SkeletonBar className="w-10 h-36 rounded-t-lg rounded-b-none" />
      <SkeletonBar className="w-10 h-28 rounded-t-lg rounded-b-none" />
      <SkeletonBar className="w-10 h-40 rounded-t-lg rounded-b-none" />
    </div>
  );
}

export function SentimentChartSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="h-[180px] w-full flex flex-col justify-between py-1"
    >
      <div className="flex items-baseline justify-between gap-3">
        <SkeletonBar className="h-7 w-24" />
        <SkeletonBar className="h-4 w-20" />
      </div>
      <SkeletonBar className="h-3 w-full rounded-full" />
      <div className="space-y-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center justify-between gap-3">
            <SkeletonBar className="h-3.5 w-20" />
            <SkeletonBar className="h-3.5 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}
