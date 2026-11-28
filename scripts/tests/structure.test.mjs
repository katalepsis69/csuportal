/**
 * Structure-lint tests: source-level guarantees the type system cannot make.
 * These read the source as text — they fail loudly if a past defect pattern
 * is reintroduced. Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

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

test('admin actions surface errors and write the audit trail (nothing silent)', () => {
  const src = read('src/lib/actions/admin.ts');
  const actions = src.match(/export async function/g) ?? [];
  assert.equal(actions.length, 11, 'expected the 11 admin actions');
  const handled = src.match(/return run\(/g) ?? [];
  assert.equal(handled.length, actions.length,
    'every admin action must return run(...) so its DB error is captured and audited');
  assert.ok(src.includes("from('admin_audit')"), 'admin mutations must write the audit trail');
});

test('no fabricated copy or invented data in portal chrome', () => {
  const banned = [
    'Audited & Sealed',                                  // claims an audit that never ran
    'cryptographically blinded',                         // no blinding exists
    'Digital cryptographic signature compliant',         // strokes + hash, not crypto
    'Silent sentiment analysis',                         // invented classification when null
    'quorum',                                            // no quorum rule exists in the DB
    'Accreditation Reports',                             // no accreditation content exists
    '[12, 18, 14, 22, 19, 28, 25, 30]',                  // invented sparkline series
  ];
  const files = walk('src').filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));
  for (const file of files) {
    const text = read(file);
    for (const phrase of banned) {
      assert.ok(!text.includes(phrase), `${file} carries banned fabricated copy: ${phrase}`);
    }
  }
});

test('interactive controls carry accessible names and keyboard paths', () => {
  const mustHave = [
    ['src/components/PortalNav.tsx', 'aria-label="Close menu"'],
    ['src/components/EvalForm.tsx', 'aria-label="Optional comment"'],
    ['src/components/SignaturePad.tsx', 'aria-label="Signature drawing pad"'],
    ['src/app/(portal)/dean/page.tsx', 'aria-label="Select semester"'],
    ['src/app/(portal)/faculty/page.tsx', 'aria-label="Select semester"'],
    ['src/app/(portal)/reports/page.tsx', 'htmlFor="rep-type"'],
    ['src/app/(portal)/reports/page.tsx', 'htmlFor="rep-sem"'],
    ['src/app/(portal)/reports/page.tsx', 'htmlFor="rep-faculty"'],
    ['src/components/dashboard/DeanFacultyTable.tsx', 'tabIndex={0}'],
    ['src/components/dashboard/DeanFacultyTable.tsx', "e.key === 'Enter'"],
  ];
  for (const [file, needle] of mustHave) {
    assert.ok(read(file).includes(needle), `${file} is missing ${needle}`);
  }
  // bare label elements (no htmlFor, no aria) are a defect pattern
  for (const file of ['src/app/(portal)/reports/page.tsx']) {
    const bare = (read(file).match(/<label className="label">/g) ?? []).length;
    assert.equal(bare, 0, `${file} has ${bare} unassociated labels`);
  }
});

test('rating buttons meet the 44px minimum touch target (MASTER.md)', () => {
  const src = read('src/components/TactileRatingGroup.tsx');
  assert.ok(src.includes('min-h-11 min-w-11'),
    'rating buttons must enforce the 44x44px minimum touch target');
});

test('flat zinc theme: no CSS gradients, backdrop blurs, heavy shadows, or glow blobs', () => {
  const glow = /(^|[\s"'])(blur-(2|3)xl|backdrop-blur-|shadow-(xl|2xl)|shadow-\[0_0_)/;
  const files = walk('src').filter((f) => f.endsWith('.tsx') && !f.includes('components/ui/'));
  for (const file of files) {
    const text = read(file);
    assert.ok(!text.includes('bg-gradient-to-'), `${file} carries a gradient class`);
    assert.ok(!glow.test(text), `${file} carries blur/glow/heavy-shadow class`);
  }
});

test('query-result tables render an explicit empty state, never a bare header', () => {
  // every dashboard table must answer "what does an empty database look like"
  const mustHave = [
    ['src/app/(portal)/reports/page.tsx', 'No subject data recorded'],
    ['src/app/(portal)/reports/page.tsx', 'No semester data recorded'],
    ['src/app/(portal)/admin/page.tsx', 'No programs yet'],
    ['src/app/(portal)/admin/page.tsx', 'No sections yet'],
    ['src/app/(portal)/admin/page.tsx', 'No subjects yet'],
    ['src/app/(portal)/admin/page.tsx', 'No class assignments yet'],
    ['src/app/(portal)/admin/page.tsx', 'No questions yet'],
    ['src/app/(portal)/dean/history/page.tsx', 'No question data for this faculty'],
    // the dossier comments empty-check must read the detail payload, not the
    // history rows (which are always empty in detail mode)
    ['src/app/(portal)/dean/history/page.tsx', 'detail.comments.length === 0'],
  ];
  for (const [file, needle] of mustHave) {
    assert.ok(read(file).includes(needle), `${file} is missing empty state: ${needle}`);
  }
  assert.ok(!read('src/app/(portal)/dean/history/page.tsx').includes('rows.length === 0 && <p'),
    'the false "No comments" claim (rows always empty in detail mode) must stay gone');
});

test('no source file exceeds 1000 lines (refactoring rule)', () => {
  const files = walk('src');
  for (const file of files) {
    if (!file.endsWith('.tsx') && !file.endsWith('.ts')) continue;
    const lines = read(file).split('\n').length;
    assert.ok(lines <= 1000, `${file} is ${lines} lines — split it (refactoring pass)`);
  }
});

test('both seeders consume the single seed-data module (no drifted copies)', async () => {
  const data = await import('../seed-data.mjs');
  assert.equal(data.DEMO_USERS.length, 10);
  assert.equal(data.QUESTIONS.length, 10);
  assert.equal(data.COMMENTS.length, 8);
  assert.equal(data.DEMO_PASSWORD, 'eval1234');
  for (const script of ['scripts/seed.ts', 'scripts/seed-remote.mjs']) {
    assert.ok(read(script).includes("from './seed-data.mjs'"),
      `${script} must import the shared seed data instead of redefining it`);
    assert.ok(!read(script).includes("const QUESTIONS"),
      `${script} must not carry a private QUESTIONS copy`);
  }
});

test('charts never render a null rating as a zero bar', () => {
  const charts = read('src/components/Charts.tsx');
  assert.ok(!charts.includes('d.value ?? 0'),
    'AvgBar must filter null values, not coerce them to visible zeros');
});

test('contrast: no white-on-white, low-opacity, or undefined espresso classes remain', () => {
  const banned = [
    'bg-white text-white',
    'hover:text-white',
    'text-muted-foreground/60',
    'text-muted-foreground/50',
    'text-muted-foreground/70',
    'text-status-gold',
    'text-cream-faint',
    'text-zinc-400',
    'bg-brand text-foreground',
    'bg-inset-well',
    'border-brand-light',
    'bg-negative-fill',
    'bg-positive-fill',
  ];
  const files = walk('src').filter((f) => f.endsWith('.tsx') && !f.includes('components/ui/'));
  for (const file of files) {
    const text = read(file);
    for (const cls of banned) {
      assert.ok(!text.includes(cls), `${file} carries a low-contrast or undefined class: ${cls}`);
    }
  }
});

test('security and completion invariants: auth callback, password reset, enrollments UI, reports errors', () => {
  const cb = read('src/app/auth/callback/route.ts');
  assert.ok(cb.includes("startsWith('//')"), 'auth callback must block protocol-relative open redirects');
  assert.ok(cb.includes('exchangeCodeForSession') && cb.includes('error'),
    'auth callback must check exchangeCodeForSession error');

  assert.ok(existsSync(new URL('../../src/app/update-password/page.tsx', import.meta.url)),
    'update-password route must exist to complete forgot-password flow');

  const adminPage = read('src/app/(portal)/admin/page.tsx');
  assert.ok(adminPage.includes('table="enrollments"'), 'admin enrollments tab must allow deleting enrollments');
  assert.ok(adminPage.includes('No enrollments yet'), 'admin enrollments tab must render an explicit empty state');

  const reportsPage = read('src/app/(portal)/reports/page.tsx');
  assert.ok(reportsPage.includes('is_current'), 'reports must resolve Current semester selection');
  assert.ok((reportsPage.match(/DbNotice/g) ?? []).length >= 2, 'reports must surface RPC errors via DbNotice');

  const evalForm = read('src/components/EvalForm.tsx');
  assert.ok(!evalForm.includes('Submit Anonymously'), 'dead anonymous toggle must be removed');

  const deanTable = read('src/components/dashboard/DeanFacultyTable.tsx');
  assert.ok(!deanTable.includes('e.stopPropagation()'),
    'DeanFacultyTable must not nest <button> inside <tr role="button">');

  assert.ok(!existsSync(new URL('../../src/components/ui', import.meta.url)),
    'unused src/components/ui scaffolding must be removed');
});
