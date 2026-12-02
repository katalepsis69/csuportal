/**
 * RLS smoke tests — verify role isolation directly against PostgREST using
 * self-contained throwaway users/classes so the suite works against any live DB.
 * Run: npm test   (node --test scripts/tests/)
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANON,
  URL,
  admin,
  cleanupOpenClass,
  cleanupTestUser,
  createOpenClass,
  createTestUser,
  rest,
  signIn,
} from './helpers.mjs';

let student1;
let student2;
let faculty;
let dean;
let cls;
let evalId;

before(async () => {
  [student1, student2, faculty, dean] = await Promise.all([
    createTestUser('student', 'RLS Test Student 1'),
    createTestUser('student', 'RLS Test Student 2'),
    createTestUser('faculty', 'RLS Test Faculty'),
    createTestUser('dean', 'RLS Test Dean'),
  ]);
  cls = await createOpenClass({ facultyId: faculty.id });

  await admin.from('enrollments').insert([
    { student_id: student1.id, section_subject_id: cls.classId },
    { student_id: student2.id, section_subject_id: cls.classId },
  ]);

  const { data: questions } = await admin
    .from('questions')
    .select('id')
    .eq('active', true)
    .order('sort_order');
  const answers = (questions ?? []).map((q) => ({ question_id: q.id, rating: 4 }));

  const s1 = await signIn(student1.email, student1.password);
  const sub = await rest(s1.token)('/rpc/rpc_submit_evaluation', {
    method: 'POST',
    body: JSON.stringify({
      p_section_subject_id: cls.classId,
      p_anonymous: true,
      p_comment: 'rls fixture comment',
      p_sentiment: 'neutral',
      p_sentiment_score: 0,
      p_signature: [[{ x: 0.1, y: 0.5 }, { x: 0.4, y: 0.3 }]],
      p_answers: answers,
      p_payload_hash: 'a'.repeat(64),
    }),
  });
  assert.equal(sub.body?.ok, true, `RLS fixture submit failed: ${JSON.stringify(sub.body)}`);
  evalId = sub.body.evaluation_id;
});

after(async () => {
  if (student1) await cleanupTestUser(student1.id);
  if (student2) await cleanupTestUser(student2.id);
  if (cls) await cleanupOpenClass(cls);
  if (faculty) await cleanupTestUser(faculty.id);
  if (dean) await cleanupTestUser(dean.id);
});

test('student sees only their own evaluations', async () => {
  const s = await signIn(student1.email, student1.password);
  const { body } = await rest(s.token)('/evaluations?select=id,student_id&limit=1000');
  assert.ok(Array.isArray(body) && body.length > 0, 'student1 should see own evals');
  for (const row of body) assert.equal(row.student_id, s.id, 'leaked foreign evaluation');

  const s2 = await signIn(student2.email, student2.password);
  const { body: body2 } = await rest(s2.token)(`/evaluations?select=id&id=eq.${evalId}`);
  assert.deepEqual(body2, [], 'student2 must not see student1 evaluation');
});

test('faculty cannot read evaluations directly (student identity protected)', async () => {
  const f = await signIn(faculty.email, faculty.password);
  const { body } = await rest(f.token)('/evaluations?select=id&limit=1000');
  assert.ok(Array.isArray(body), 'expected array');
  assert.equal(body.length, 0, 'faculty must not select evaluations directly');
});

test('faculty reads answers only for their own classes', async () => {
  const f = await signIn(faculty.email, faculty.password);
  const { body } = await rest(f.token)(`/evaluation_answers?select=id&evaluation_id=eq.${evalId}`);
  assert.ok(Array.isArray(body) && body.length > 0, 'faculty should see own class answers');
});

test('dean sees all evaluations', async () => {
  const d = await signIn(dean.email, dean.password);
  const { body } = await rest(d.token)(`/evaluations?select=id&id=eq.${evalId}`);
  assert.ok(Array.isArray(body) && body.length === 1, 'dean should see department evals');
});

test('anon (no auth) is denied outright', async () => {
  const res = await fetch(
    `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/evaluations?select=id&limit=10`,
    { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } },
  );
  // REVOKE ... FROM anon (migration 0001) denies by grant before RLS even applies
  assert.ok(
    res.status === 401 || res.status === 403,
    `anon must be denied, got ${res.status}`,
  );
  const body = await res.json();
  assert.match(body.message ?? '', /permission denied/i);
});

test('student cannot write reference data (admin-only)', async () => {
  const s = await signIn(student1.email, student1.password);
  const { ok, status } = await rest(s.token)('/programs', {
    method: 'POST',
    body: JSON.stringify({ code: 'HACK', name: 'Hack' }),
  });
  assert.equal(ok, false, 'student program insert must be denied');
  assert.ok(status === 401 || status === 403 || status === 400, `unexpected status ${status}`);
});

test('faculty cannot modify questions (admin-only)', async () => {
  const f = await signIn(faculty.email, faculty.password);
  // PostgREST returns 204 even when RLS filters all rows — assert the DATA is untouched
  const before = await rest(f.token)('/questions?select=id,category&limit=1');
  const qId = before.body[0]?.id;
  const original = before.body[0]?.category;
  assert.ok(qId, 'expected at least one question');
  await rest(f.token)(`/questions?id=eq.${qId}`, {
    method: 'PATCH',
    body: JSON.stringify({ category: 'Hacked' }),
  });
  const after = await rest(f.token)(`/questions?select=category&id=eq.${qId}`);
  assert.equal(after.body[0]?.category, original, 'faculty must not be able to modify questions');
});

test('evaluations are immutable for the student who wrote them', async () => {
  const s = await signIn(student1.email, student1.password);
  const r = rest(s.token);
  const mine = await r(`/evaluations?select=id,payload_hash&id=eq.${evalId}`);
  const id = mine.body[0]?.id;
  assert.ok(id, 'expected student1 evaluation row');

  const originalHash = mine.body[0].payload_hash;

  // PostgREST returns 204 on zero affected rows — assert the DATA is untouched
  await r(`/evaluations?id=eq.${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ payload_hash: 'tampered' }),
  });
  const afterPatch = await r(`/evaluations?select=payload_hash&id=eq.${id}`);
  assert.equal(afterPatch.body.length, 1, 'evaluation row must still exist');
  assert.equal(
    afterPatch.body[0].payload_hash,
    originalHash,
    'PATCH must not modify the evaluation',
  );

  await r(`/evaluations?id=eq.${id}`, { method: 'DELETE' });
  const afterDelete = await r(`/evaluations?select=id&id=eq.${id}`);
  assert.equal(afterDelete.body.length, 1, 'DELETE must not remove the evaluation');
});

test('no role can read evaluation_comments directly (identity-free by schema)', async () => {
  for (const user of [student1, faculty, dean]) {
    const { token } = await signIn(user.email, user.password);
    const { body } = await rest(token)('/evaluation_comments?select=id&limit=5');
    assert.ok(Array.isArray(body), `${user.role}: expected an array`);
    assert.equal(body.length, 0, `${user.role} must not select comments directly`);
  }
});

test('anon may verify a receipt but learns nothing else', async () => {
  const res = await fetch(`${URL}/rest/v1/rpc/rpc_receipt_for`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_evaluation_id: evalId }),
  });
  assert.ok(res.ok, `receipt rpc must succeed for anon, got ${res.status}`);

  const receipt = await res.json();
  assert.equal(receipt.evaluation_id, evalId);
  assert.ok(!('student_id' in receipt), 'receipt must not expose the student id');
  assert.ok(!('comment' in receipt), 'receipt must not expose comment text');
  assert.ok(!('anonymous' in receipt), 'receipt must not expose the anonymity flag');
});

test('student cannot promote themselves to admin (column-scoped profile update)', async () => {
  const s = await signIn(student1.email, student1.password);
  const r = rest(s.token);

  // the attack: a PATCH carrying role must not change the role
  await r(`/profiles?id=eq.${s.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ role: 'admin' }),
  });
  const { body } = await r(`/profiles?select=role&id=eq.${s.id}`);
  assert.equal(body[0]?.role, 'student', 'role must not be writable by its owner');

  // legitimate self-service: the granted column still updates
  const ren = await r(`/profiles?id=eq.${s.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ full_name: 'Renamed By Self' }),
  });
  assert.ok(ren.ok, `full_name update must be allowed, got ${ren.status}`);
  const { body: after } = await r(`/profiles?select=full_name&id=eq.${s.id}`);
  assert.equal(after[0]?.full_name, 'Renamed By Self', 'full_name stays owner-writable');
});

test('dean aggregates are gated: students get empty shells and no direct labels', async () => {
  const s = await signIn(student1.email, student1.password);
  const r = rest(s.token);
  const deanAgg = await r('/rpc/rpc_dean_overview', { method: 'POST', body: JSON.stringify({}) });
  assert.deepEqual(deanAgg.body, {}, 'student must not read the dean overview');
  const trend = await r('/rpc/rpc_semester_trend', { method: 'POST', body: JSON.stringify({}) });
  assert.deepEqual(trend.body, [], 'student must not read the semester trend');
  const labels = await r('/comment_labels?select=id&limit=5');
  assert.ok(!Array.isArray(labels.body) || labels.body.length === 0,
    'comment_labels must not be readable by students');
});

test('drafts are student-scoped', async () => {
  const s2 = await signIn(student2.email, student2.password);
  const s1 = await signIn(student1.email, student1.password);
  const r2 = rest(s2.token);

  const saved = await r2('/rpc/rpc_save_draft', {
    method: 'POST',
    body: JSON.stringify({
      p_section_subject_id: cls.classId,
      p_answers: [],
      p_comment: 'rls test draft',
      p_anonymous: true,
    }),
  });
  assert.equal(saved.body.ok, true, 'draft save failed');

  const mine = await r2(`/drafts?select=id&section_subject_id=eq.${cls.classId}`);
  assert.equal(mine.body.length, 1, 'owner should see own draft');

  const theirs = await rest(s1.token)(
    `/drafts?select=id&section_subject_id=eq.${cls.classId}`,
  );
  assert.equal(theirs.body.length, 0, 'other student must not see the draft');

  // cleanup
  const del = await r2(`/drafts?section_subject_id=eq.${cls.classId}`, {
    method: 'DELETE',
  });
  assert.equal(del.ok, true, 'draft cleanup failed');
});
