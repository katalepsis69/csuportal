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
  assert.equal(actions.length, 22, 'expected the 22 admin actions');
  const handled = src.match(/return run\(/g) ?? [];
  assert.equal(handled.length, actions.length,
    'every admin action must return run(...) so its DB error is captured and audited');
  assert.ok(src.includes("from('admin_audit')"), 'admin mutations must write the audit trail');
  assert.ok(src.includes('id === currentAdmin.id'),
    'updateUserRole must prevent users from removing their own dean role');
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
    ['src/app/(portal)/admin/page.tsx', 'No sets yet'],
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
  const enrollPanel = read('src/components/dashboard/AdminEnrollPanel.tsx');
  assert.ok(adminPage.includes('AdminEnrollPanel'), 'admin enrollments tab must render AdminEnrollPanel');
  assert.ok(enrollPanel.includes('table="enrollments"'), 'admin enrollments tab must allow deleting enrollments');
  assert.ok(enrollPanel.includes('No enrollments yet'), 'admin enrollments tab must render an explicit empty state');
  assert.ok(
    enrollPanel.includes('SemesterBadge') &&
      enrollPanel.includes('All semesters') &&
      enrollPanel.includes('Current only') &&
      enrollPanel.includes('Not current') &&
      enrollPanel.includes('No set assigned') &&
      enrollPanel.includes('name="student_ids"') &&
      enrollPanel.includes('name="section_subject_ids"') &&
      !enrollPanel.includes('Saving enrollments…'),
    'AdminEnrollPanel must support batch student/class selection, student program/set tags, Current/Not current highlights, and inline button loading',
  );
  const adminFormSrc = read('src/components/AdminForm.tsx');
  assert.ok(
    adminFormSrc.includes('AdminSubmitButton') &&
      adminFormSrc.includes('AdminFormPendingContext') &&
      adminFormSrc.includes('useFormStatus') &&
      !adminFormSrc.includes('<span>Saving…</span>'),
    'AdminForm must render loading spinners inline inside submit buttons rather than a separate status row',
  );
  assert.ok(
    read('src/lib/actions/admin.ts').includes('deleteAdminRecordCascade') &&
      read('src/app/globals.css').includes('.spinner-spin'),
    'adminDelete must cascade dependent FK rows and globals.css must keep loading spinners animating',
  );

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

test('dead-end and UI regression guards: views, Escape, empty semesters, wrapping, mobile hints', () => {
  const studentPage = read('src/app/(portal)/student/page.tsx');
  assert.ok(studentPage.includes('<section id="pending"'),
    'student #pending section must always render on dashboard/pending views');
  assert.ok(studentPage.includes('<section id="completed"'),
    'student #completed section must always render on dashboard/completed views');

  const nav = read('src/components/PortalNav.tsx');
  assert.ok(nav.includes("e.key === 'Escape'"),
    'PortalNav mobile drawer must close on Escape');
  assert.ok(!nav.includes('#pending') && !nav.includes('#completed') && !nav.includes('#roster'),
    'PortalNav sidebar must use query-param views, not #hash anchors that concatenate in Next Link');

  const adminPage = read('src/app/(portal)/admin/page.tsx');
  assert.ok(adminPage.includes('No semesters yet'),
    'admin semesters table must render an explicit empty state');

  const historyPage = read('src/app/(portal)/dean/history/page.tsx');
  assert.ok(historyPage.includes('td whitespace-normal'),
    'dean history per-question text must wrap instead of overflowing');

  const evalForm = read('src/components/EvalForm.tsx');
  assert.ok(!evalForm.includes('text-muted-foreground hidden sm:inline'),
    'EvalForm remaining-count / signature hint must remain visible on mobile');

  assert.ok(nav.includes('href="/settings"'),
    'PortalNav profile card must link to /settings');
  assert.ok(existsSync(new URL('../../src/app/(portal)/settings/page.tsx', import.meta.url)),
    'settings route must exist for profile, notifications, and password');
  assert.ok(existsSync(new URL('../../public/sw.js', import.meta.url)),
    'service worker must exist for mobile/browser Web Notifications');

  const dashboardWidgets = read('src/components/StudentDashboardWidgets.tsx');
  assert.ok(studentPage.includes('Evaluation schedule') && studentPage.includes('How your privacy works'),
    'student dashboard must show schedule and plain-language privacy cards');
  assert.ok(dashboardWidgets.includes('htmlFor="receipt-lookup"'),
    'receipt lookup input must carry an explicit accessible label');
  for (const jargon of ['Ed25519', 'JWKS', 'JWS', 'Postgres', 'evaluation_comments', 'cryptographic']) {
    assert.ok(!studentPage.includes(jargon) && !dashboardWidgets.includes(jargon),
      `student dashboard must stay free of technical jargon: ${jargon}`);
  }

  const mw = read('src/lib/supabase/middleware.ts');
  const authLib = read('src/lib/auth.ts');
  assert.ok(mw.includes('getClaims') && !mw.includes('getUser'),
    'proxy session refresh must verify JWT locally via getClaims()');
  assert.ok(authLib.includes('getClaims') && !authLib.includes('getUser'),
    'getProfile() must verify JWT via getClaims() instead of duplicate getUser() calls');
  assert.ok(nav.includes('isStudentTabHref') && studentPage.includes('StudentPortalTabs'),
    'student tab switching must run client-side via StudentPortalTabs');

  const usersTable = read('src/components/dashboard/AdminUsersTable.tsx');
  const staffProvision = read('src/components/dashboard/StaffProvisionCard.tsx');
  assert.ok(adminPage.includes('StaffProvisionCard') && staffProvision.includes('createStaffAccount') && usersTable.includes('updateUserRole'),
    'admin directory must expose staff account creation and role adjustment UI');
  assert.ok(
    usersTable.includes('updateUserAccount') &&
      usersTable.includes('EditAccountDrawer') &&
      usersTable.includes('deleteUserAccount') &&
      usersTable.includes('DeleteUserButton'),
    'admin directory must allow editing and deleting existing faculty/member accounts',
  );

  const authCard = read('src/components/login/AuthCard.tsx');
  const authActions = read('src/lib/actions/auth.ts');
  assert.ok(
    authCard.includes("type: 'signup'") && authCard.includes("type: 'recovery'") && authCard.includes('htmlFor="otpCodeInput"'),
    'AuthCard must verify 6-digit OTPs for both account creation and password reset',
  );
  assert.ok(
    authCard.includes('/^\\d{7}$/') && authActions.includes('/^\\d{7}$/'),
    'Student ID signup and login must support the 7-digit (year + 5 random digits) format',
  );
  const reportsPage = read('src/app/(portal)/reports/page.tsx');
  assert.ok(!usersTable.includes('u.id.slice(0, 8)'),
    'AdminUsersTable must not display raw internal UUID prefixes when student_no is null');
  assert.ok(reportsPage.includes('ReportsFilterShell') && reportsPage.includes('No faculty data recorded for this selection.'),
    'Reports page must auto-submit filter changes and render explicit empty states');
  assert.ok(nav.includes('CURRICULUM_TABS') && adminPage.includes('inCurriculum &&'),
    'admin sub-tab bar must scope to Curriculum & Setup tabs without duplicating sidebar links');
  assert.ok(staffProvision.includes('name="program_id"') && staffProvision.includes('name="assignment_targets"'),
    'staff provisioning form must allow designating a program and teaching load checklist');
  assert.ok(
    read('src/components/dashboard/AdminAssignmentsTable.tsx').includes('id="asg-semester"') &&
      read('src/components/dashboard/AdminAssignmentsTable.tsx').includes('filterByFacultyProgram') &&
      read('src/components/dashboard/AdminAssignmentsTable.tsx').includes('s.year_level === activeSection.year_level'),
    'Assignments form must default to current semester and scope sets/subjects to faculty program and set year level',
  );
  assert.ok(
    read('src/lib/actions/admin.ts').includes('enrollSectionStudentsForSemester'),
    'setCurrentSemester must enroll section-matched students into the newly activated semester classes',
  );
  assert.ok(
    read('src/app/(portal)/layout.tsx').includes('PortalAutoRefresh') &&
      read('src/lib/actions/admin.ts').includes("revalidatePath('/student')"),
    'portal layout must auto-refresh open dashboards and admin mutations must revalidate /student',
  );
  assert.ok(
    adminPage.includes('Force end sem (Open eval)') &&
      read('src/lib/actions/admin.ts').includes("open === 'auto' ? null"),
    'semesters tab must clarify eval open/closed state, force end sem, and schedule reset',
  );
  assert.ok(
    read('src/components/StudentPortalTabs.tsx').includes('is currently in progress.'),
    'student closed-window banner must state when the current semester is in progress',
  );
  assert.ok(
    read('src/components/dashboard/AddSemesterForm.tsx').includes('sem-window-preset') &&
      !read('src/components/dashboard/AddSemesterForm.tsx').includes('datetime-local'),
    'AddSemesterForm must use Academic Year dropdown and simple schedule presets / date inputs instead of datetime-local',
  );
  for (const file of walk('src').filter((f) => f.endsWith('.tsx') && f !== 'src/components/SoftSelect.tsx')) {
    assert.ok(!/<select[\s>]/.test(read(file)), `${file} must use SoftSelect instead of native <select>`);
  }
  assert.ok(
    read('src/app/(portal)/admin/page.tsx').includes("label: 'Sets'") &&
      read('src/components/login/AuthCard.tsx').includes('Set ${sec}') &&
      nav.includes("return pathname === '/dean' && !currentView"),
    'UI must use Set/Sets terminology with A-C sets and exact /dean nav active match',
  );
  assert.ok(
    existsSync(new URL('../../src/components/LoadingSkeletons.tsx', import.meta.url)) &&
      !read('src/app/(portal)/loading.tsx').includes('bg-panel2') &&
      !read('src/components/dashboard/FacultyInspectorDrawer.tsx').includes('Loading dossier…'),
    'loading states must use unified soft LoadingSkeletons instead of raw bg-panel2/text placeholders',
  );
  assert.ok(
    adminPage.includes("requireRole('dean', 'admin')") &&
      !adminPage.includes('<option value="admin">Administrator</option>') &&
      nav.includes("admin: DEAN_NAV"),
    'Dean must serve as the single executive/admin role with no separate Administrator creation option',
  );
  const deanPage = read('src/app/(portal)/dean/page.tsx');
  assert.ok(!deanPage.includes('2xl:pr-[440px]'),
    'Dean page must use full container width rather than permanently reserving 440px for a closed drawer');
  const charts = read('src/components/Charts.tsx');
  assert.ok(
    charts.includes("total === 1 ? 'response' : 'responses'") && !charts.includes('<PieChart>'),
    'SentimentPie must render a clean non-overlapping proportion bar with singular/plural response counts',
  );

  // Mobile overflow guards: responsive CSS grids must declare grid-cols-1 so tracks do not size to max-content on 360px phones,
  // and AuthCard alert text must wrap long emails without spilling out of the banner.
  assert.ok(
    authCard.includes('[overflow-wrap:anywhere]') && authCard.includes('min-w-0 flex-1'),
    'AuthCard alerts must wrap long email addresses cleanly on mobile',
  );
  const settingsClient = read('src/components/SettingsClient.tsx');
  assert.ok(
    settingsClient.includes('grid-cols-1 gap-6 lg:grid-cols-2') && settingsClient.includes('card min-w-0'),
    'SettingsClient cards must stay bounded inside a grid-cols-1 mobile track',
  );

  // Live name formatting on space across all Full Name inputs
  for (const file of [
    'src/components/login/AuthCard.tsx',
    'src/components/dashboard/StaffProvisionCard.tsx',
    'src/components/dashboard/AdminUsersTable.tsx',
    'src/components/SettingsClient.tsx',
  ]) {
    assert.ok(read(file).includes('formatNameLive('), `${file} must apply formatNameLive on Full Name input`);
  }

  // Self-learning multilingual sentiment dictionary & Dean/Faculty review boundaries
  const sentimentCard = read('src/components/dashboard/SentimentDictionaryCard.tsx');
  const reviewCard = read('src/components/dashboard/CommentReviewCard.tsx');
  const sentimentActions = read('src/lib/actions/sentiment.ts');
  assert.ok(
    adminPage.includes("key: 'sentiment'") &&
      sentimentCard.includes('+ Add language') &&
      sentimentCard.includes('Positive words') &&
      sentimentCard.includes('Neutral words') &&
      sentimentCard.includes('Negative words'),
    'Sentiment Dictionary tab must expose custom language creation and Positive/Neutral/Negative boxes',
  );
  assert.ok(
    reviewCard.includes('splitCommentSegments') &&
      reviewCard.includes('findMatchingWordIndexes') &&
      reviewCard.includes('Add word or phrase to sentiment dictionary') &&
      reviewCard.includes('saveSentimentTermsBatch') &&
      reviewCard.includes('toneTextClass') &&
      reviewCard.includes('suggestCommentSentiment') &&
      reviewCard.includes('reviewCommentSentiment'),
    'CommentReviewCard must support batch click-a-word dictionary additions (matching repeated words), polarity colorization, Dean label verification, and Faculty suggestions',
  );
  assert.ok(
    sentimentActions.includes('rescoreUnreviewedComments') &&
      !read('src/components/EvalForm.tsx').includes('Sentiment tone:') &&
      read('src/components/dashboard/AdminCatalogTables.tsx').includes('AddQuestionForm') &&
      read('src/components/dashboard/AdminCatalogTables.tsx').includes('DEFAULT_QUESTION_CATEGORIES'),
    'Dictionary edits must rescore unreviewed comments, EvalForm must hide sentiment preview from students, and AdminCatalogTables must provide question category choices',
  );
  assert.ok(
    sentimentActions.includes("requireRole('faculty')") &&
      sentimentActions.includes("requireRole('dean', 'admin')") &&
      !read('src/app/(portal)/faculty/page.tsx').includes('mode="dean"'),
    'Faculty may only suggest sentiment corrections while Dean/Admin retains review & dictionary write control',
  );
  assert.ok(
    authCard.includes('Student ID or Email') &&
      authCard.includes('This is a Faculty & Staff account.') &&
      authCard.includes('This is a Student account.') &&
      !authCard.includes("replace(/[^0-9-]/g, '')"),
    'Student login must allow email typing and Student/Staff login tabs must stay role-isolated',
  );
});
