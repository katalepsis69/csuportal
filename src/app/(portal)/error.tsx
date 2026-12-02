'use client';

import Link from 'next/link';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto my-12 card max-w-md text-center space-y-4">
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="text-sm text-cream-muted">
        {error.digest
          ? `Unexpected error (ref: ${error.digest}). Try again; if it keeps happening, contact the college dean.`
          : 'Unexpected error. Try again; if it keeps happening, contact the college dean.'}
      </p>
      <div className="flex items-center justify-center gap-2.5">
        <button type="button" onClick={reset} className="btn">
          Try again
        </button>
        <Link href="/" className="btn-outline">
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
