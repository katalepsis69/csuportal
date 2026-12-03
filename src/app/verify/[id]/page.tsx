import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { loadReceiptRecord } from '@/lib/receipt-record';
import { signReceipt } from '@/lib/receipt';
import { IconSealCheck } from '@/components/icons';

export const dynamic = 'force-dynamic';

const RECEIPT_KEY = /^(?:[0-9a-f-]{36}|[0-9a-f]{12,64})$/i;

/**
 * Public receipt verification. All data access lives in loadReceiptRecord so
 * this component stays free of inline round trips; the receipt row itself is
 * memoised because submitted evaluations are immutable.
 */
export default async function VerifyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!RECEIPT_KEY.test(id)) notFound();

  // A paused/unreachable project must not turn a receipt link into a 500:
  // say the check could not run instead of implying the receipt is bad.
  const { row, error } = await loadReceiptRecord(id);
  if (error) {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-6 sm:p-10">
        <p className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
          CSU CETC Portal
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Receipt check unavailable</h1>
        <p className="text-sm text-muted-foreground">
          The verification service did not answer. The receipt itself is unaffected — this page
          only reads the stored record to sign it. Try again once the database is reachable.
        </p>
      </main>
    );
  }

  if (!row?.evaluation_id) notFound();

  const receipt = await signReceipt({
    evaluation_id: row.evaluation_id,
    payload_hash: row.payload_hash,
    section_subject_id: row.section_subject_id,
    semester_id: row.semester_id,
  });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const vercelUrl = process.env.VERCEL_URL?.trim();
  const origin =
    siteUrl ||
    (vercelUrl
      ? vercelUrl.startsWith('http')
        ? vercelUrl
        : vercelUrl.startsWith('localhost')
          ? `http://${vercelUrl}`
          : `https://${vercelUrl}`
      : 'http://localhost:3000');
  const verifyUrl = `${origin}/verify/${row.evaluation_id}`;
  const qrSvg = await QRCode.toString(verifyUrl, { type: 'svg', margin: 1, width: 160 });

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6 sm:p-10">
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full border border-tint-sage-border bg-tint-sage px-3 py-1 text-xs font-semibold text-positive">
          <IconSealCheck className="h-4 w-4" />
          <span>CSU CETC · Verified evaluation record</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Evaluation receipt</h1>
        <p className="text-sm text-zinc-600">
          This receipt is issued from the stored evaluation record and signed with the
          portal&apos;s Ed25519 key. It contains no student identity and no comment text.
        </p>
      </div>

      <div className="card space-y-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
            Submission hash
          </p>
          <p className="mt-1 rounded-lg border border-tint-slate-border bg-tint-slate px-3 py-2 font-mono text-sm text-slate-text break-all">
            {row.payload_hash ?? 'not recorded'}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
            Evaluation
          </p>
          <p className="mt-1 text-sm break-all">{row.evaluation_id}</p>
        </div>
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
            Submitted
          </p>
          <p className="mt-1 text-sm tabular-nums">
            {row.submitted_at
              ? new Date(row.submitted_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })
              : '-'}
          </p>
        </div>
      </div>

      <div className="card space-y-4">
        <div>
          <p className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
            Signature (JWS, Ed25519)
          </p>
          <p className="mt-1 font-mono text-xs break-all text-muted-foreground">
            {receipt ?? 'signing key not configured'}
          </p>
        </div>
        <div className="flex items-start gap-6">
          <div className="h-[160px] w-[160px]" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <div className="space-y-2 text-xs text-muted-foreground">
            <p>Scan to open this receipt.</p>
            <p>
              Verify offline with the public key at{' '}
              <span className="font-mono">/.well-known/receipt-jwks.json</span>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}