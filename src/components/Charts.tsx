'use client';

import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/* CSU CETC chart palette (MASTER.md v2): muted, no gradients */
const SENTIMENT_ROWS = [
  { key: 'positive', label: 'Positive', color: '#15803D' },
  { key: 'neutral', label: 'Neutral', color: '#A1A1AA' },
  { key: 'negative', label: 'Critical', color: '#DC2626' },
] as const;

export function SentimentPie({
  counts,
}: {
  counts: { positive: number; neutral: number; negative: number };
}) {
  const safe = {
    positive: counts.positive ?? 0,
    neutral: counts.neutral ?? 0,
    negative: counts.negative ?? 0,
  };
  const total = safe.positive + safe.neutral + safe.negative;

  if (total === 0)
    return (
      <div className="h-[180px] flex items-center justify-center text-center text-xs text-muted-foreground">
        No evaluation sentiment recorded yet
      </div>
    );

  const posPct = Math.round((safe.positive / total) * 100);
  const rows = SENTIMENT_ROWS.map((row) => {
    const value = safe[row.key];
    const pct = Math.round((value / total) * 100);
    return { ...row, value, pct };
  });

  return (
    <div className="w-full h-[180px] flex flex-col justify-between py-1">
      <div className="flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold text-foreground tabular-nums leading-none">
            {posPct}%
          </span>
          <span className="text-xs font-medium text-muted-foreground">Positive</span>
        </div>
        <span className="text-xs text-muted-foreground tabular-nums">
          {total} {total === 1 ? 'response' : 'responses'}
        </span>
      </div>

      <div
        className="h-3 w-full overflow-hidden rounded-full bg-muted flex gap-0.5"
        role="img"
        aria-label={`Sentiment share: ${rows.map((r) => `${r.label} ${r.pct}%`).join(', ')}`}
      >
        {rows
          .filter((r) => r.value > 0)
          .map((r) => (
            <div
              key={r.key}
              className="h-full transition-[width] duration-300"
              style={{ width: `${(r.value / total) * 100}%`, backgroundColor: r.color }}
              title={`${r.label}: ${r.value} ${r.value === 1 ? 'response' : 'responses'} (${r.pct}%)`}
            />
          ))}
      </div>

      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: r.color }}
              />
              <span className="font-medium text-foreground">{r.label}</span>
            </div>
            <div className="flex items-center gap-3 tabular-nums shrink-0">
              <span className="text-muted-foreground">
                {r.value} {r.value === 1 ? 'response' : 'responses'}
              </span>
              <span className="w-9 text-right font-semibold text-foreground">{r.pct}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AvgBar({
  data,
  domainMax = 5,
  height = 220,
}: {
  data: { name: string; value: number | null }[];
  domainMax?: number;
  height?: number;
}) {
  // a null rating means "no data", not zero — filter it out instead of
  // drawing an empty bar that reads as a recorded 0
  const rows = data
    .filter((d) => d.value != null)
    .map((d) => ({ name: d.name, value: d.value as number }));

  if (rows.length === 0)
    return (
      <div className="py-8 text-center text-xs text-muted-foreground">
        No criteria metrics available
      </div>
    );

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ left: -24, right: 12, top: 12, bottom: 8 }}>
        {/* Hairline horizontal gridlines only (no vertical clutter) */}
        <CartesianGrid strokeDasharray="3 3" stroke="var(--subtle)" vertical={false} />

        <XAxis
          dataKey="name"
          tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
          axisLine={false}
          tickLine={false}
          interval={0}
          height={32}
        />
        <YAxis
          domain={[0, domainMax]}
          tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
          axisLine={false}
          tickLine={false}
          ticks={[1, 2, 3, 4, 5]}
        />
        <Tooltip
          cursor={{ fill: 'rgba(127, 29, 29, 0.06)' }}
          content={({ active, payload, label }) => {
            if (active && payload && payload.length) {
              const val = payload[0].value;
              return (
                <div className="rounded-xl border border-border bg-card p-3 shadow-xs text-xs">
                  <div className="font-semibold text-foreground">{label}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-primary font-bold text-sm">
                    <span className="tabular-nums">{typeof val === 'number' ? val.toFixed(2) : val}</span>
                    <span className="text-[10px] text-muted-foreground font-normal">/ {domainMax}.00</span>
                  </div>
                </div>
              );
            }
            return null;
          }}
        />
        <Bar dataKey="value" fill="var(--primary)" radius={[8, 8, 2, 2]} maxBarSize={48} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendChart({
  data,
  height = 220,
}: {
  data: { label: string; avg: number | null; evals: number; positive?: number; negative?: number }[];
  height?: number;
}) {
  const rows = data
    .filter((d) => d.avg != null)
    .map((d) => ({ ...d, avg: d.avg as number }));

  if (rows.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-muted-foreground">
        No semester ratings recorded yet
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={rows} margin={{ left: -24, right: 16, top: 12, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--subtle)" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
          axisLine={false}
          tickLine={false}
          interval={0}
          height={32}
        />
        <YAxis
          domain={[0, 5]}
          tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
          axisLine={false}
          tickLine={false}
          ticks={[1, 2, 3, 4, 5]}
        />
        <Tooltip
          content={({ active, payload }) => {
            if (!active || !payload?.length) return null;
            const row = payload[0].payload as {
              label: string;
              avg: number;
              evals: number;
              positive?: number;
              negative?: number;
            };
            return (
              <div className="rounded-xl border border-border bg-card p-3 shadow-xs text-xs space-y-1">
                <div className="font-semibold text-foreground">{row.label}</div>
                <div className="text-primary font-bold text-sm tabular-nums">
                  {row.avg.toFixed(2)} <span className="text-[10px] font-normal text-muted-foreground">/ 5.00</span>
                </div>
                <div className="text-muted-foreground tabular-nums">
                  {row.evals} {row.evals === 1 ? 'eval' : 'evals'}
                  {row.positive !== undefined && row.negative !== undefined
                    ? ` · ${row.positive}+ / ${row.negative}−`
                    : ''}
                </div>
              </div>
            );
          }}
        />
        <Line
          type="monotone"
          dataKey="avg"
          stroke="var(--primary)"
          strokeWidth={2.5}
          dot={{ r: 4, fill: 'var(--primary)', strokeWidth: 0 }}
          activeDot={{ r: 6, fill: 'var(--primary)' }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
