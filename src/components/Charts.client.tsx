'use client';

import dynamic from 'next/dynamic';

/**
 * Recharts is ~110KB gzipped and the charts sit below the summary cards, so
 * shipping it in the initial chunk makes every dashboard pay for parse and
 * hydrate work before the numbers are even readable. Loading it after hydration
 * keeps the height reserved, so nothing shifts when it lands.
 */
const AvgBar = dynamic(() => import('@/components/Charts').then((m) => m.AvgBar), {
  ssr: false,
  loading: () => <div aria-hidden className="h-[220px] w-full" />,
});

const SentimentPie = dynamic(() => import('@/components/Charts').then((m) => m.SentimentPie), {
  ssr: false,
  loading: () => <div aria-hidden className="h-[180px] w-full" />,
});

export { AvgBar, SentimentPie };
