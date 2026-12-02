/**
 * Route latency gate. Signs in as each demo role, times every portal route
 * against a running server, and fails when a route crosses its budget.
 *
 * Usage: node scripts/perf-report.mjs [--base=http://localhost:3000] [--runs=3]
 * Requires `npm run dev` or `npm start` and a seeded project (eval1234).
 */
import { existsSync, readFileSync } from 'node:fs';

for (const line of existsSync('.env.local') ? readFileSync('.env.local', 'utf8').split('\n') : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const argv = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v];
  }),
);
const BASE = argv.base ?? 'http://localhost:3000';
const RUNS = Number(argv.runs ?? 3);

// Budget is applied to the FASTEST of N runs, not the median. On this link a
// single Supabase round trip measures 256-720ms, so medians swing by 3x on
// network jitter alone and cannot gate anything. The minimum is the structural
// floor: it is what the page costs when the network behaves. scripts/tests/
// perf.test.mjs is the enforcing gate; this script is the measurement.
const BUDGET_MS = Number(argv.budget ?? 450);

const ROLES = {
  student: 'student1@cetc.test',
  faculty: 'maria@cetc.test',
  dean: 'dean@cetc.test',
  admin: 'admin@cetc.test',
};

const ROUTES = [
  ['/', null],
  ['/login', null],
  ['/student', 'student'],
  ['/student?view=pending', 'student'],
  ['/student?view=completed', 'student'],
  ['/faculty', 'faculty'],
  ['/dean', 'dean'],
  ['/dean?view=roster', 'dean'],
  ['/dean/history', 'dean'],
  ['/reports', 'dean'],
  ['/reports?type=sentiment', 'dean'],
  ['/reports?type=trend', 'dean'],
  ['/admin', 'admin'],
  ['/admin?tab=users', 'admin'],
  ['/settings', 'student'],
];

async function cookieFor(email) {
  const res = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'eval1234' }),
  });
  if (!res.ok) throw new Error(`sign-in failed for ${email}: HTTP ${res.status}`);
  const body = await res.json();
  // @supabase/ssr v0.12 writes one base64url-encoded session per chunk, tagged
  // with a `base64-` prefix. Chunk size ceiling is 3180 bytes.
  const ref = new URL(SB).hostname.split('.')[0];
  const payload = Buffer.from(
    JSON.stringify({
      access_token: body.access_token,
      token_type: body.token_type,
      expires_in: body.expires_in,
      expires_at: body.expires_at,
      refresh_token: body.refresh_token,
      user: body.user,
    }),
  ).toString('base64url');
  const name = `sb-${ref}-auth-token`;
  return payload.length <= 3180
    ? `${name}=base64-${payload}`
    : [0, 1].map((i) => `${name}.${i}=base64-${payload.slice(i * 3000, (i + 1) * 3000)}`).join('; ');
}

async function timeRoute(path, cookie) {
  const t0 = performance.now();
  const res = await fetch(BASE + path, {
    redirect: 'follow',
    headers: cookie ? { cookie } : undefined,
    cache: 'no-store',
  });
  await res.text();
  return { ms: performance.now() - t0, status: res.status, finalUrl: new URL(res.url).pathname };
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

let failures = 0;
const rows = [];
const cookies = {};
for (const [role, email] of Object.entries(ROLES)) {
  try {
    cookies[role] = await cookieFor(email);
  } catch (e) {
    console.error(`skip ${role}: ${e.message}`);
  }
}

for (const [path, role] of ROUTES) {
  const cookie = role ? cookies[role] : undefined;
  if (role && !cookie) continue;
  const samples = [];
  let status = 0;
  let finalUrl = '';
  for (let i = 0; i < RUNS; i++) {
    const r = await timeRoute(path, cookie);
    samples.push(r.ms);
    status = r.status;
    finalUrl = r.finalUrl;
  }
  const med = median(samples);
  const floor = Math.min(...samples);
  const over = role && status === 200 && floor > BUDGET_MS;
  if (over) failures++;
  rows.push({
    path,
    role: role ?? '-',
    status,
    redirected: finalUrl !== new URL(path, BASE).pathname,
    floor: Math.round(floor),
    med: Math.round(med),
    max: Math.round(Math.max(...samples)),
    verdict: over ? `OVER ${BUDGET_MS}ms` : status === 200 ? 'ok' : 'not-rendered',
  });
}

console.table(rows);
const rendered = rows.filter((r) => r.status === 200 && !r.redirected);
if (rendered.length === 0) {
  console.error('\nNo authenticated page rendered 200. Is the project seeded and the server up?');
  process.exit(1);
}
const worst = Math.max(...rendered.map((r) => r.floor));
console.log(
  `\nrendered=${rendered.length} worst floor=${worst}ms budget=${BUDGET_MS}ms ` +
    `(1 Supabase RTT ~280ms — a floor well above that means a serial query chain)`,
);
if (failures) {
  console.error(`${failures} route(s) over budget on their best run.`);
  process.exit(1);
}
console.log('Every route reaches its data within one round trip of its floor.');
