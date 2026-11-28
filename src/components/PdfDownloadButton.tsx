'use client';

import { useState } from 'react';

/**
 * Renders the PDF entirely in the browser via @react-pdf/renderer —
 * no serverless function time, no cost. Both modules load lazily.
 */
export default function PdfDownloadButton({
  type,
  data,
  filename,
  label = 'Download PDF',
  disabled = false,
}: {
  type: string;
  data: unknown;
  filename: string;
  label?: string;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const [{ buildDocument }, { pdf }] = await Promise.all([
        import('@/components/pdf/documents'),
        import('@react-pdf/renderer'),
      ]);
      const blob = await pdf(buildDocument(type, data)).toBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not generate PDF.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className="btn-outline px-3 py-1.5 text-xs"
        onClick={download}
        disabled={busy || disabled}
      >
        {busy ? 'Generating…' : label}
      </button>
      {error && <span className="text-[11px] text-negative">{error}</span>}
    </div>
  );
}
