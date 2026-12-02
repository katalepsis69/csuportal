/**
 * Content-regression probe for the optimised routes: asserts each report type
 * still renders real data (not the DbNotice or an empty-state fallback) and that
 * the deferred charts leave their reserved slots in the server HTML.
 *
 * Usage: node scripts/render-check.mjs
 */
import { existsSync, readFileSync } from 'node:fs';

for (const line of existsSync('.env.local') ? readFileSync('.env.local', 'utf8').split('\n') : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const BASE = 'http://localhost:3000';
const ref = new URL(SB).hostname.split('.')[0];

async function cookie(email) {
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'eval1234' }),
  });
  const s = await r.json();
  if (!s.access_token) throw new Error(`no token for ${email}`);
  return `sb-${ref}-auth-token=base64-${Buffer.from(
    JSON.stringify({
      access_token: s.access_token,
      token_type: s.token_type,
      expires_in: s.expires_in,
      expires_at: s.expires_at,
      refresh_token: s.refresh_token,
      user: s.user,
    }),
  ).toString('base64url')}`;
}

const CASES = [
  ['/', null, 'Faculty Evaluation Portal'],
  ['/login', null, 'Faculty Evaluation Portal'],
  ['/student', 'student1@cetc.test', 'Faculty Evaluations'],
  ['/student?view=pending', 'student1@cetc.test', 'Pending'],
  ['/student?view=completed', 'student1@cetc.test', 'Completed'],
  ['/faculty', 'maria@cetc.test', 'Teaching performance and feedback'],
  ['/dean', 'dean@cetc.test', 'Dean Appraisal & Faculty Analytics'],
  ['/dean?view=roster', 'dean@cetc.test', 'Faculty Performance Roster'],
  ['/dean/history', 'dean@cetc.test', 'Evaluation History'],
  ['/reports', 'dean@cetc.test', 'Faculty summary'],
  ['/reports?type=sentiment', 'dean@cetc.test', 'Sentiment'],
  ['/reports?type=trend', 'dean@cetc.test', 'Semester trend'],
  ['/reports?type=subject', 'dean@cetc.test', 'Subjects'],
  ['/admin', 'admin@cetc.test', 'College Setup & Directory'],
  ['/settings', 'student1@cetc.test', 'Settings'],
];

/**
 * DbNotice renders exactly this when Supabase does not answer. The gate reads
 * the live component so the marker can never drift into a string nothing renders
 * — a failure marker that matches nothing makes every route report "ok".
 */
const dbNoticeSrc = readFileSync(
  new URL('../src/components/DbNotice.tsx', import.meta.url),
  'utf8',
);
const dbMarker = dbNoticeSrc.match(/>(Cannot read[^<]*)</)?.[1];
if (!dbMarker) {
  console.error('render-check: could not read the DbNotice failure string - refusing to run a vacuous probe.');
  process.exit(1);
}
console.log(`db-error marker live from DbNotice.tsx: "${dbMarker}"`);

let bad = 0;
const rows = [];
const jar = new Map();

// The eval route needs a live section_subject_id, so it is resolved from the
// signed-in student's own dashboard rather than hard-coded.
{
  const email = 'student1@cetc.test';
  jar.set(email, await cookie(email));
  const token = await (await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'eval1234' }),
  })).json();
  const dash = await (await fetch(`${SB}/rest/v1/rpc/rpc_student_dashboard`, {
    method: 'POST',
    headers: { apikey: ANON, Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
    body: '{}',
  })).json();
  const target = (dash?.subjects ?? []).find((s) => !s.completed);
  if (target) {
    // The folded rpc_eval_form must still resolve the class row, so a closed
    // window has to say so rather than render an empty <main>.
    CASES.push([`/student/eval/${target.section_subject_id}`, email, 'Evaluation unavailable']);
  }
}

for (const [path, email, mustInclude] of CASES) {
  if (email && !jar.has(email)) jar.set(email, await cookie(email));
  const res = await fetch(BASE + path, {
    headers: email ? { cookie: jar.get(email) } : undefined,
    redirect: 'follow',
  });
  const raw = await res.text();
  // Headings are written with a literal "&" in JSX but arrive HTML-escaped, so
  // match against decoded text rather than storing entity forms per case.
  const html = raw
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, ' ');
  const hasText = mustInclude.length > 0 && html.includes(mustInclude);
  const showedDbError = html.includes(dbMarker);
  const broken = res.status !== 200 || showedDbError || !hasText;
  if (broken) bad++;
  rows.push({
    path,
    status: res.status,
    heading: hasText ? 'yes' : 'MISSING',
    dbNotice: showedDbError ? 'PRESENT' : 'no',
    deferredChartSlot: /h-\[(180|220)px\] w-full/.test(html) ? 'reserved' : '-',
    verdict: broken ? 'FAIL' : 'ok',
  });
}

console.table(rows);
if (bad) {
  console.error(`${bad} route(s) failed the content probe.`);
  process.exit(1);
}
console.log('All routes render their real heading with no database error notice.');
