/**
 * Hardening tests: close the audit's test-gap category. Each test states the
 * bug it would have caught. Additive only — source stays read-only here.
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  admin,
  cleanupOpenClass,
  cleanupTestStudent,
  cleanupTestUser,
  createOpenClass,
  createTestStudent,
  createTestUser,
  rest,
  signIn,
} from './helpers.mjs';

/** Answers payload matching every active question. */
async function fullAnswers() {
  const { data: questions } = await admin
    .from('questions')
    .select('id')
    .eq('active', true)
    .order('sort_order');
  return (questions ?? []).map((q) => ({ question_id: q.id, rating: 4 }));
}

test('rpc_history: naming a faculty returns the detail branch, not the subject list', async () => {
  // Would have caught: 0006 tested p_subject_id before p_faculty_id, so the
  // dean dossier drawer received the subject list for a faculty-only query.
  const d = await signIn('dean@cetc.test');
  const r = rest(d.token);

  // a section_subject that actually has evaluations (live data)
  const { data: rows } = await admin
    .from('section_subjects')
    .select('id, faculty_id, semester_id, semesters!inner(academic_year, term), evaluations!inner(id)')
    .limit(1);
  if (!rows?.length) return; // no submitted evaluations on this project yet

  const row = rows[0];
  const { body } = await r('/rpc/rpc_history', {
    method: 'POST',
    body: JSON.stringify({
      p_academic_year: row.semesters.academic_year,
      p_term: row.semesters.term,
      p_subject_id: null,
      p_faculty_id: row.faculty_id,
    }),
  });
  assert.ok(body && typeof body === 'object' && !Array.isArray(body),
    'faculty-named call must return the detail object');
  assert.ok(Array.isArray(body.per_question), 'detail must carry per_question');
  assert.ok(Array.isArray(body.comments), 'detail must carry comments');
});

test('comment attribution is bound to the evaluation row (forgery rejected)', async () => {
  // Would have caught: an unbound insert policy let a client write a comment
  // attributed to any section/semester combination.
  const student = await createTestStudent();
  const cls = await createOpenClass();
  try {
    const { error: enrollErr } = await admin
      .from('enrollments')
      .insert({ student_id: student.id, section_subject_id: cls.classId });
    assert.ok(!enrollErr, `enroll failed: ${enrollErr?.message}`);

    const s = await signIn(student.email, student.password);
    const r = rest(s.token);
    const submit = await r('/rpc/rpc_submit_evaluation', {
      method: 'POST',
      body: JSON.stringify({
        p_section_subject_id: cls.classId,
        p_anonymous: true,
        p_comment: 'hardening test comment',
        p_sentiment: 'positive',
        p_sentiment_score: 0.5,
        p_signature: [[{ x: 0.1, y: 0.5 }]],
        p_answers: await fullAnswers(),
      }),
    });
    assert.equal(submit.body.ok, true, `submit failed: ${JSON.stringify(submit.body)}`);
    const evalId = submit.body.evaluation_id;

    // another class to forge against
    const { data: other } = await admin.from('section_subjects').select('id').neq('id', cls.classId).limit(1);

    const attempts = [
      // wrong section_subject_id
      {
        evaluation_id: evalId,
        section_subject_id: other?.[0]?.id ?? crypto.randomUUID(),
        semester_id: cls.semesterId,
      },
      // wrong semester_id
      {
        evaluation_id: evalId,
        section_subject_id: cls.classId,
        semester_id: other?.[0]?.id ?? crypto.randomUUID(),
      },
    ];
    for (const [i, forged] of attempts.entries()) {
      const res = await r('/evaluation_comments', {
        method: 'POST',
        body: JSON.stringify({ ...forged, comment: 'forged attribution', sentiment_label: 'positive', sentiment_score: 0.9 }),
      });
      assert.ok(!res.ok, `forged attempt ${i + 1} must be rejected, got ${res.status}`);
    }

    // a correctly-bound insert still works (the owner can write their comment row)
    const ok = await r('/evaluation_comments', {
      method: 'POST',
      body: JSON.stringify({
        evaluation_id: evalId,
        section_subject_id: cls.classId,
        semester_id: cls.semesterId,
        comment: 'owner rewrite',
        sentiment_label: 'neutral',
        sentiment_score: 0,
      }),
    });
    assert.ok(ok.ok || ok.body?.code === '23505',
      'correctly-bound insert must be allowed (or blocked only by the one-comment constraint)');
  } finally {
    await cleanupTestStudent(student.id);
    await cleanupOpenClass(cls);
  }
});

test('eval window edges: closed window rejects; manual override trumps the window', async () => {
  // Would have caught: regressions in the derived open state (override first,
  // then window) or in the submit RPC's period check.
  const pairs = [
    { opts: { closesInDays: -1 }, expect: 'period_closed', label: 'closed window' },
    { opts: { override: 'closed' }, expect: 'period_closed', label: 'override closed over open window' },
    { opts: { closesInDays: -1, override: 'open' }, expect: 'ok', label: 'override open over closed window' },
  ];

  for (const pair of pairs) {
    const student = await createTestStudent();
    const cls = await createOpenClass(pair.opts);
    try {
      const { error: enrollErr } = await admin
        .from('enrollments')
        .insert({ student_id: student.id, section_subject_id: cls.classId });
      assert.ok(!enrollErr, `${pair.label}: enroll failed: ${enrollErr?.message}`);

      const s = await signIn(student.email, student.password);
      const res = await rest(s.token)('/rpc/rpc_submit_evaluation', {
        method: 'POST',
        body: JSON.stringify({
          p_section_subject_id: cls.classId,
          p_anonymous: true,
          p_comment: '',
          p_sentiment: 'neutral',
          p_sentiment_score: 0,
          p_signature: [[{ x: 0.1, y: 0.5 }]],
          p_answers: await fullAnswers(),
        }),
      });

      if (pair.expect === 'ok') {
        assert.equal(res.body.ok, true, `${pair.label}: submit must succeed, got ${JSON.stringify(res.body)}`);
      } else {
        assert.equal(res.body.error, pair.expect,
          `${pair.label}: expected ${pair.expect}, got ${JSON.stringify(res.body)}`);
      }
    } finally {
      await cleanupTestStudent(student.id);
      await cleanupOpenClass(cls);
    }
  }
});

test('rpc_submit_evaluation rejects partial answers and malformed question_id cleanly', async () => {
  const student = await createTestStudent();
  const cls = await createOpenClass();
  try {
    await admin.from('enrollments').insert({ student_id: student.id, section_subject_id: cls.classId });
    const answers = await fullAnswers();
    const s = await signIn(student.email, student.password);
    const r = rest(s.token);

    if (answers.length > 1) {
      const partial = await r('/rpc/rpc_submit_evaluation', {
        method: 'POST',
        body: JSON.stringify({
          p_section_subject_id: cls.classId,
          p_anonymous: true,
          p_comment: '',
          p_sentiment: 'neutral',
          p_sentiment_score: 0,
          p_signature: [[{ x: 0.1, y: 0.5 }]],
          p_answers: answers.slice(0, 1),
        }),
      });
      assert.equal(partial.body?.error, 'incomplete_answers',
        `partial submit must return incomplete_answers, got ${JSON.stringify(partial.body)}`);
    }

    const malformed = await r('/rpc/rpc_submit_evaluation', {
      method: 'POST',
      body: JSON.stringify({
        p_section_subject_id: cls.classId,
        p_anonymous: true,
        p_comment: '',
        p_sentiment: 'neutral',
        p_sentiment_score: 0,
        p_signature: [[{ x: 0.1, y: 0.5 }]],
        p_answers: [{ question_id: 'not-a-uuid', rating: 4 }],
      }),
    });
    assert.equal(malformed.ok, true, `malformed question_id must return JSON error, got HTTP ${malformed.status}`);
    assert.equal(malformed.body?.error, 'invalid_answers');
  } finally {
    await cleanupTestStudent(student.id);
    await cleanupOpenClass(cls);
  }
});

test('rpc_public_programs returns programs to anon without exposing other tables', async () => {
  const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/rpc/rpc_public_programs`, {
    method: 'POST',
    headers: {
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });
  assert.ok(res.ok, `rpc_public_programs must succeed for anon, got ${res.status}`);
  const rows = await res.json();
  assert.ok(Array.isArray(rows) && rows.length > 0, 'expected seeded programs');
  assert.ok('code' in rows[0] && 'name' in rows[0]);
});

test('rpc_set_current_semester rejects non-admin callers and unknown ids', async () => {
  const student = await createTestStudent();
  const deanUser = await createTestUser('dean', 'API Test Dean');
  try {
    const s = await signIn(student.email, student.password);
    const denied = await rest(s.token)('/rpc/rpc_set_current_semester', {
      method: 'POST',
      body: JSON.stringify({ p_id: crypto.randomUUID() }),
    });
    assert.ok(!denied.ok || denied.body?.ok === false, 'student must not switch current semester');

    const d = await signIn(deanUser.email, deanUser.password);
    const missing = await rest(d.token)('/rpc/rpc_set_current_semester', {
      method: 'POST',
      body: JSON.stringify({ p_id: crypto.randomUUID() }),
    });
    assert.equal(missing.body?.ok, false, 'unknown semester id must fail cleanly');

    const { data: currents } = await admin.from('semesters').select('id').eq('is_current', true);
    assert.equal(currents?.length, 1, 'exactly one current semester must remain');
  } finally {
    await cleanupTestStudent(student.id);
    await cleanupTestUser(deanUser.id);
  }
});

test('rpc_faculty_overview separates per_subject by semester and lists 0-eval classes', async () => {
  const faculty = await createTestUser('faculty', 'API Test Faculty');
  const cls1 = await createOpenClass({ facultyId: faculty.id });
  const cls2 = await createOpenClass({ facultyId: faculty.id });
  try {
    // Share same subject & section name across two distinct semesters on one faculty
    await admin
      .from('section_subjects')
      .update({ subject_id: cls1.subjectId })
      .eq('id', cls2.classId);

    const f = await signIn(faculty.email, faculty.password);
    const { body } = await rest(f.token)('/rpc/rpc_faculty_overview', {
      method: 'POST',
      body: JSON.stringify({ p_semester_id: null }),
    });
    assert.ok(Array.isArray(body?.per_subject), 'per_subject must be an array');
    assert.equal(body.per_subject.length, 2, `expected 2 distinct semester rows, got ${body.per_subject.length}`);
    assert.ok(
      body.per_subject.every(
        (s) =>
          typeof s.academic_year === 'string' &&
          typeof s.term === 'string' &&
          s.evals === 0,
      ),
      'per_subject rows must include academic_year, term, and 0-eval classes',
    );
  } finally {
    // cls2.classId was repointed to cls1.subjectId above, so clean cls2 before cls1.
    await cleanupOpenClass(cls2);
    await cleanupOpenClass(cls1);
    await cleanupTestUser(faculty.id);
  }
});
