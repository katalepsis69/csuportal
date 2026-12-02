/**
 * rpc_eval_form: the one round trip behind the student evaluation form.
 *
 * Why this exists: the eval page used to issue three separate reads (the
 * student_evals view, the active questions, the caller's draft). Measured on
 * this deployment each one alone is 131-168ms, but the three together cost
 * ~730ms, because concurrent requests to the Supabase origin each pay their own
 * TLS handshake instead of reusing one warm connection. Folding them into a
 * single call removes two handshakes.
 *
 * SECURITY INVOKER is the whole design: the function runs under the caller's
 * RLS, so it can only ever see the caller's own draft. These tests pin that
 * down rather than trusting the grant line.
 *
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { admin, signIn, rest, createTestStudent, cleanupTestStudent, createOpenClass, cleanupOpenClass } from './helpers.mjs';

async function activeQuestionCount() {
  const { data, error } = await admin.from('questions').select('id').eq('active', true);
  assert.equal(error, null, `questions read: ${error?.message}`);
  return (data ?? []).length;
}

test('rpc_eval_form returns class, questions and draft in one call', async () => {
  const cls = await createOpenClass();
  const student = await createTestStudent();
  try {
    await admin.from('enrollments').insert({ student_id: student.id, section_subject_id: cls.classId });
    const { token } = await signIn(student.email);
    const call = rest(token);

    const res = await call('/rpc/rpc_eval_form', {
      method: 'POST',
      body: JSON.stringify({ p_section_subject_id: cls.classId }),
    });
    assert.equal(res.status, 200, `expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);

    const body = res.body ?? {};
    assert.ok('class' in body, 'must expose the student_evals row as "class"');
    assert.ok(Array.isArray(body.questions), 'must expose the active rubric as "questions"');
    assert.ok('draft' in body, 'must expose the caller draft slot as "draft"');
    assert.equal(body.questions.length, await activeQuestionCount(),
      'questions must be the full active rubric, in sort order');
    assert.equal(body.class?.subject_code !== undefined, true,
      'an enrolled, open class must resolve its subject code');
  } finally {
    await cleanupTestStudent(student.id);
    await cleanupOpenClass(cls);
  }
});

test('rpc_eval_form never leaks another student draft', async () => {
  const cls = await createOpenClass();
  const a = await createTestStudent();
  const b = await createTestStudent();
  try {
    for (const s of [a, b]) {
      await admin.from('enrollments').insert({ student_id: s.id, section_subject_id: cls.classId });
    }
    const secret = 'PRIVATE-A-answers-must-not-cross';
    const { data: saved, error: insErr } = await admin.from('drafts').insert({
      student_id: a.id,
      section_subject_id: cls.classId,
      answers: { note: secret },
      comment: secret,
      anonymous: false,
    }).select('id').maybeSingle();
    // drafts may be guarded by a trigger requiring an open window; assert the
    // fixture actually exists so a silent no-op cannot pass this test.
    assert.equal(insErr, null, `draft fixture insert: ${insErr?.message}`);
    assert.ok(saved?.id, 'draft fixture must be written before the leak check runs');

    const { token: tokenB } = await signIn(b.email);
    const resB = await rest(tokenB)('/rpc/rpc_eval_form', {
      method: 'POST',
      body: JSON.stringify({ p_section_subject_id: cls.classId }),
    });
    assert.equal(resB.status, 200, `student B call failed: ${JSON.stringify(resB.body)}`);
    assert.doesNotMatch(JSON.stringify(resB.body ?? {}), new RegExp(secret),
      'SECURITY INVOKER must keep RLS active: B must not see A draft content');
    assert.equal(resB.body?.draft, null, 'B must get a null draft, not A draft row');

    const { token: tokenA } = await signIn(a.email);
    const resA = await rest(tokenA)('/rpc/rpc_eval_form', {
      method: 'POST',
      body: JSON.stringify({ p_section_subject_id: cls.classId }),
    });
    assert.match(JSON.stringify(resA.body ?? {}), new RegExp(secret),
      'A must still see their own draft through the same function');
  } finally {
    await admin.from('drafts').delete().eq('section_subject_id', cls.classId);
    for (const s of [a, b]) await cleanupTestStudent(s.id);
    await cleanupOpenClass(cls);
  }
});

test('rpc_eval_form yields no class row for a subject the caller is not enrolled in', async () => {
  const cls = await createOpenClass();
  const stranger = await createTestStudent();
  try {
    const { token } = await signIn(stranger.email);
    const res = await rest(token)('/rpc/rpc_eval_form', {
      method: 'POST',
      body: JSON.stringify({ p_section_subject_id: cls.classId }),
    });
    assert.equal(res.status, 200, `expected an empty class, not an error: ${JSON.stringify(res.body)}`);
    assert.equal(res.body?.class ?? null, null,
      'an unenrolled caller must see class=null so the page renders its "not assigned" state');
    assert.equal(res.body?.draft ?? null, null, 'and must see no draft');
  } finally {
    await cleanupTestStudent(stranger.id);
    await cleanupOpenClass(cls);
  }
});
