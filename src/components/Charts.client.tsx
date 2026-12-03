'use client';

import dynamic from 'next/dynamic';
import { BarChartSkeleton, SentimentChartSkeleton } from '@/components/LoadingSkeletons';

/**
 * Recharts is ~110KB gzipped and the charts sit below the summary cards, so
 * shipping it in the initial chunk makes every dashboard pay for parse and
 * hydrate work before the numbers are even readable. Loading it after hydration
 * keeps the height reserved, so nothing shifts when it lands.
 */
const AvgBar = dynamic(() => import('@/components/Charts').then((m) => m.AvgBar), {
  ssr: false,
  loading: () => (
    <div aria-hidden className="h-[220px] w-full">
      <BarChartSkeleton />
    </div>
  ),
});

const SentimentPie = dynamic(() => import('@/components/Charts').then((m) => m.SentimentPie), {
  ssr: false,
  loading: () => (
    <div aria-hidden className="h-[180px] w-full">
      <SentimentChartSkeleton />
    </div>
  ),
});

const TrendChart = dynamic(() => import('@/components/Charts').then((m) => m.TrendChart), {
  ssr: false,
  loading: () => (
    <div aria-hidden className="h-[220px] w-full">
      <BarChartSkeleton />
    </div>
  ),
});

export { AvgBar, SentimentPie, TrendChart };
