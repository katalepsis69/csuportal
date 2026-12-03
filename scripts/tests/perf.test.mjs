/**
 * Performance-lint tests: the source-level guarantees that keep the portal from
 * regressing into a query waterfall. These are deliberately static — a live
 * route timing on this link swings 175ms..1000ms on network jitter alone, so it
 * cannot be a pass/fail gate. scripts/perf-report.mjs is for measuring; this is
 * for enforcing.
 *
 * Why round trips are the unit that matters: every table here holds tens of rows
 * (evaluations ~7), so Postgres execution is noise, while one Supabase round trip
 * from this region measured 256-720ms. Page cost == number of sequential trips.
 *
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(new URL(`../../${dir}`, import.meta.url), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(rel));
    else out.push(rel);
  }
  return out;
}

const pages = walk('src/app').filter((f) => f.endsWith('/page.tsx'));

test('no route page awaits a Supabase call inline (the waterfall signature)', () => {
  // An `await supabase.…` inside a page body is a round trip that waited for
  // something it did not have to wait for. Build the promise, then batch it.
  for (const file of pages) {
    const src = read(file);
    const offenders = src
      .split('\n')
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => /await\s+supabase\.(from|rpc)\(/.test(line.trim()));
    assert.deepEqual(
      offenders.map(({ n, line }) => `${n}: ${line.trim()}`),
      [],
      `${file} issues a sequential Supabase round trip; fold it into the page's Promise.all`,
    );
  }
});

test('route pages issue at most one await batch for their data', () => {
  for (const file of pages) {
    const src = read(file);
    if (!/supabase\.(from|rpc)\(/.test(src)) continue;
    const batches = (src.match(/await\s+Promise\.all\(/g) ?? []).length + (src.match(/=\s*await\s+\[\s*supabase/g) ?? []).length;
    assert.ok(batches <= 1, `${file} has ${batches} separate await batches — they serialize`);
  }
});

test('shared picker lists come from the memo, not a per-render round trip', () => {
  const cached = read('src/lib/cache.ts');
  assert.ok(/memo\.set\(/.test(cached) && /memo\.get\(/.test(cached), 'cache.ts must actually memoise');
  assert.ok(
    cached.includes('using (true)') || cached.includes('profiles_select'),
    'cache.ts must state why a cross-user memo is RLS-safe',
  );

  for (const file of pages) {
    const src = read(file);
    assert.ok(
      !/from\('semesters'\)/.test(src),
      `${file} queries semesters directly; use getSemesters() from src/lib/cache.ts`,
    );
  }
  // Admin CRUD is the only writer for these rows and must drop the memo.
  assert.ok(read('src/lib/actions/admin.ts').includes('dropListCache()'),
    'admin mutations must invalidate the memoised lists');
});

test('immutable receipts are memoised, not refetched on every view', () => {
  const page = read('src/app/verify/[id]/page.tsx');
  assert.ok(page.includes('loadReceiptRecord'), '/verify/[id] must read through the memoised loader');
  const src = read('src/lib/receipt-record.ts');
  assert.ok(/memo\.set\(id, row\)/.test(src),
    'the receipt row must be cached: evaluations have no UPDATE or DELETE policy');
  assert.ok(!/memo\.set\([^)]*null/.test(src), 'a failed or empty lookup must not be cached');
});

test('the evaluation form loads through the batched RPC', () => {
  const src = read('src/app/(portal)/student/eval/[id]/page.tsx');
  assert.ok(src.includes('rpc_eval_form'),
    'the eval page must issue one folded round trip, not three parallel ones');
  for (const banned of ["from('student_evals')", "from('drafts')", "from('questions')"]) {
    assert.ok(!src.includes(banned),
      `eval page must not read ${banned} on its own — each extra query opens a new TLS connection`);
  }
  // The fold must stay invoker-scoped or it becomes a draft-leak vector.
  const mig = read('supabase/migrations/0013_eval_form_batch.sql');
  assert.match(mig, /security invoker/, 'rpc_eval_form must run under the caller RLS');
});

test('recharts stays off the dashboard critical path', () => {
  for (const file of ['src/app/(portal)/dean/page.tsx', 'src/app/(portal)/faculty/page.tsx', 'src/app/(portal)/reports/page.tsx']) {
    assert.ok(read(file).includes('@/components/Charts.client'), `${file} must lazy-load charts`);
  }
  const lazy = read('src/components/Charts.client.tsx');
  assert.equal((lazy.match(/ssr:\s*false/g) ?? []).length, 3, 'all 3 charts defer past hydration');
  assert.ok(/h-\[\d+px\]/.test(lazy), 'a deferred chart must reserve its height or it shifts layout');
});

test('the portal chrome never ships the full-size logo', () => {
  const big = '/csu-cetc-logo.png';
  for (const file of walk('src/components').concat(walk('src/app'))) {
    if (!file.endsWith('.tsx')) continue;
    const src = read(file);
    for (const m of src.matchAll(/src=["'](\/csu-cetc-logo[^"']*)["']/g)) {
      assert.notEqual(m[1], big, `${file} loads the 324KB master logo into an <Image>`);
    }
  }
});

test('one Inter instance, not one per weight pair', () => {
  const src = read('src/app/layout.tsx');
  assert.equal((src.match(/\bInter\(\{/g) ?? []).length, 1,
    'two next/font instances of the same family emit two @font-face blocks');
  assert.ok(read('src/app/globals.css').includes('--font-manrope: var(--font-sans)'),
    'font-display must keep resolving now that only one variable is emitted');
});

test('security headers and compression stay on', () => {
  const src = read('next.config.ts');
  assert.doesNotMatch(src, /compress:\s*false/, 'response compression must stay enabled');
  assert.ok(src.includes('X-Content-Type-Options'), 'security headers are set in next.config.ts');
  assert.ok(src.includes('optimizePackageImports'), 'heavy client libs must stay tree-shaken');
});
