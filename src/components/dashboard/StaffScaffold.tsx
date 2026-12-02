'use client';

import React, { useId } from 'react';
import {
  IconBookLine,
  IconChartLine,
  IconClipboardLine,
  IconGaugeLine,
  IconGearLine,
  IconSearchLine,
  IconSignOutLine,
  IconUsersLine,
} from '@/components/icons';

export {
  IconBookLine,
  IconChartLine,
  IconClipboardLine,
  IconGaugeLine,
  IconGearLine,
  IconSearchLine,
  IconSignOutLine,
  IconUsersLine,
};

// --- Dynamic SVG Sparkline Curve with Area Gradient ---
export function Sparkline({
  color = 'var(--primary)',
  points = [],
}: {
  color?: string;
  points?: number[];
}) {
  const rawId = useId();
  // no data, no curve: never draw an invented series next to real metrics
  if (points.length < 2) return null;
  const gradId = `spark-${rawId.replace(/:/g, '')}`;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const height = 32;
  const width = 96;

  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * width;
    const y = height - ((p - min) / range) * (height - 10) - 5;
    return { x, y };
  });

  const pathD = coords.reduce((acc, curr, idx, arr) => {
    if (idx === 0) return `M ${curr.x} ${curr.y}`;
    const prev = arr[idx - 1];
    const cpx = (prev.x + curr.x) / 2;
    return `${acc} C ${cpx} ${prev.y}, ${cpx} ${curr.y}, ${curr.x} ${curr.y}`;
  }, '');

  const areaD = `${pathD} L ${width} ${height} L 0 ${height} Z`;
  const lastPoint = coords[coords.length - 1];

  return (
    <svg className="h-8 w-24 overflow-visible shrink-0" viewBox={`0 0 ${width} ${height}`} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.3} />
          <stop offset="100%" stopColor={color} stopOpacity={0.0} />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${gradId})`} />
      <path d={pathD} stroke={color} strokeWidth="2" strokeLinecap="round" />
      <circle cx={lastPoint.x} cy={lastPoint.y} r="3" fill={color} />
    </svg>
  );
}

// --- Stat Card Component with Specular Rim & Ambient Glow ---
export type StatMetric = {
  label: string;
  value: string | number;
  sublabel?: string;
  trend?: string;
  trendPositive?: boolean;
  color?: string;
  sparkline?: number[];
  icon?: React.ReactNode;
};

function iconToneFor(color: string): string {
  if (color === 'var(--positive)') return 'bg-tint-sage border-tint-sage-border text-positive';
  if (color === 'var(--gold)') return 'bg-tint-gold border-tint-gold-border text-gold-text';
  if (color === 'var(--slate-text)') return 'bg-tint-slate border-tint-slate-border text-slate-text';
  return 'bg-tint-maroon border-tint-maroon-border text-primary';
}

export function StaffStatCard({
  metric,
}: {
  metric: StatMetric;
}) {
  const color = metric.color ?? 'var(--primary)';
  const iconTone = iconToneFor(color);

  return (
    <div className="@container rounded-2xl border border-subtle/80 bg-panel p-5 shadow-xs hover:border-brand/40 transition-colors relative overflow-hidden group">
      <div className="flex items-center justify-between relative z-10">
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${iconTone}`}>
          {metric.icon ?? <IconUsersLine className="h-4 w-4" />}
        </div>
        <Sparkline color={color} points={metric.sparkline} />
      </div>

      <div className="mt-4 relative z-10">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-cream-muted">
          {metric.label}
        </p>
        <div className="mt-1 flex items-baseline gap-2.5">
          <span className="text-2xl lg:text-3xl font-extrabold tracking-tight text-cream font-display tabular-nums">
            {metric.value}
          </span>
          {metric.trend && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase border ${
                metric.trendPositive !== false
                  ? 'bg-positive/15 text-positive border-positive/30'
                  : 'bg-negative/15 text-negative border-negative/30'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${metric.trendPositive !== false ? 'bg-positive' : 'bg-negative'}`} />
              {metric.trend}
            </span>
          )}
        </div>
        {metric.sublabel && (
          <p className="mt-1 text-xs text-muted-foreground font-medium">{metric.sublabel}</p>
        )}
      </div>
    </div>
  );
}

// --- Main Scaffold Layout ---
export function StaffScaffold({
  breadcrumb = ['CSU CETC Portal', 'Dashboard'],
  title,
  subtitle,
  actionButton,
  metrics,
  children,
}: {
  breadcrumb?: string[];
  title: string;
  subtitle: string;
  actionButton?: React.ReactNode;
  metrics?: StatMetric[];
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-6">
      {/* Top Utility Bar (breadcrumb) */}
      <div className="card rounded-2xl px-4 py-2.5 shadow-beautiful-sm border border-subtle/80 flex items-center justify-between">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-cream-muted">
          {breadcrumb.map((crumb, idx) => (
            <React.Fragment key={crumb}>
              {idx > 0 && <span className="text-muted-foreground">/</span>}
              <span
                className={
                  idx === breadcrumb.length - 1
                    ? 'rounded-md bg-tint-maroon px-2 py-0.5 font-semibold text-primary'
                    : 'text-cream-muted'
                }
              >
                {crumb}
              </span>
            </React.Fragment>
          ))}
        </nav>
      </div>

      {/* Action Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-subtle/60">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-cream font-display">
            {title}
          </h1>
          <p className="text-xs sm:text-sm text-cream-muted mt-0.5">{subtitle}</p>
        </div>
        {actionButton && <div className="shrink-0">{actionButton}</div>}
      </div>

      {/* Metric Bento Summary Grid */}
      {metrics && metrics.length > 0 && (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((m, idx) => (
            <StaffStatCard key={idx} metric={m} />
          ))}
        </div>
      )}

      {/* Main Body Content */}
      <div className="space-y-4">
        {children}
      </div>
    </div>
  );
}
