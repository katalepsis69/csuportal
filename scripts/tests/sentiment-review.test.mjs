/**
 * Live RLS & RPC integration tests for the curated multilingual sentiment
 * dictionary, Faculty comment suggestion workflow, and Dean approval workflow.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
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

test('sentiment dictionary: English & Tagalog seeded; RLS allows read and restricts writes to Dean/Admin', async () => {
  const { data: langs, error: langErr } = await admin
    .from('sentiment_languages')
    .select('id, name, slug')
    .in('slug', ['english', 'tagalog']);
  assert.equal(langErr, null);
  assert.equal(langs?.length, 2, 'English and Tagalog base languages must exist');

  const student = await createTestStudent();
  try {
    const s = await signIn(student.email, student.password);
    const r = rest(s.token);
    const readRes = await r('/sentiment_languages?select=slug');
    assert.equal(readRes.ok, true, 'authenticated student can read dictionary languages');

    const writeLang = await r('/sentiment_languages', {
      method: 'POST',
      body: JSON.stringify({ name: 'HijackedLang', slug: 'hijacked-lang' }),
    });
    assert.equal(writeLang.ok, false, 'student must be blocked from creating languages');

    const writeTerm = await r('/sentiment_terms', {
      method: 'POST',
      body: JSON.stringify({ language_id: langs[0].id, term: 'badword', polarity: 'positive' }),
    });
    assert.equal(writeTerm.ok, false, 'student must be blocked from mutating dictionary terms');
  } finally {
    await cleanupTestStudent(student.id);
  }
});

test('comment review RPCs: Dean approves/changes label while preserving auto_label; Faculty only suggests', async () => {
  const dean = await signIn('dean@cetc.test');
  const faculty = await createTestUser('faculty');
  const student = await createTestStudent();
  const cls = await createOpenClass({ facultyId: faculty.id });
  const facSession = await signIn(faculty.email, faculty.password);
  const stuSession = await signIn(student.email, student.password);
  let langId = null;

  try {
    // 1. Dean adds Maguindanaon language
    const deanRest = rest(dean.token);
    const langSlug = `maguindanaon-test-${Date.now()}`;
    const createLang = await deanRest('/sentiment_languages?select=id', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ name: `Maguindanaon ${Date.now()}`, slug: langSlug }),
    });
    assert.equal(createLang.ok, true, `Dean must be able to create custom language: ${JSON.stringify(createLang.body)}`);
    langId = createLang.body?.[0]?.id;

    // 2. Student submits evaluation with negative comment
    await admin.from('enrollments').insert({ student_id: student.id, section_subject_id: cls.classId });
    const { data: questions } = await admin.from('questions').select('id').eq('active', true).order('sort_order');
    const answers = (questions ?? []).map((q) => ({ question_id: q.id, rating: 4 }));
    const studentRest = rest(stuSession.token);

    const sub = await studentRest('/rpc/rpc_submit_evaluation', {
      method: 'POST',
      body: JSON.stringify({
        p_section_subject_id: cls.classId,
        p_anonymous: true,
        p_comment: 'Mapia su turo pero unclear minsan',
        p_sentiment: 'negative',
        p_sentiment_score: 0.6,
        p_signature: [[{ x: 0.1, y: 0.5 }]],
        p_answers: answers,
      }),
    });
    assert.equal(sub.body?.ok, true, `rpc_submit_evaluation failed: ${JSON.stringify(sub)}`);

    // 3. Faculty reads own comments via rpc_faculty_overview and suggests 'positive' (does NOT change sentiment_label)
    const facRest = rest(facSession.token);
    const overview1 = await facRest('/rpc/rpc_faculty_overview', {
      method: 'POST',
      body: JSON.stringify({ p_semester_id: cls.semesterId }),
    });
    const commentRow = overview1.body?.comments?.[0];
    assert.ok(commentRow?.id, 'rpc_faculty_overview must expose comment id for review');
    assert.equal(commentRow.label, 'negative');
    assert.equal(commentRow.auto_label, 'negative');

    const suggest = await facRest('/rpc/rpc_suggest_comment_sentiment', {
      method: 'POST',
      body: JSON.stringify({ p_comment_id: commentRow.id, p_label: 'positive' }),
    });
    assert.equal(suggest.body?.ok, true);

    // Faculty cannot directly finalize review via Dean RPC
    const facTryApprove = await facRest('/rpc/rpc_review_comment_sentiment', {
      method: 'POST',
      body: JSON.stringify({ p_comment_id: commentRow.id, p_label: 'positive' }),
    });
    assert.equal(facTryApprove.body?.ok, false);
    assert.equal(facTryApprove.body?.error, 'forbidden');

    // Dean queue sees suggestion before approval
    const queue1 = await deanRest('/rpc/rpc_dean_comment_queue', {
      method: 'POST',
      body: JSON.stringify({ p_semester_id: cls.semesterId }),
    });
    const queued = (queue1.body ?? []).find((c) => c.id === commentRow.id);
    assert.ok(queued, 'Dean queue must show submitted comment');
    assert.equal(queued.suggested_label, 'positive');
    assert.equal(queued.label, 'negative', 'Faculty suggestion must not override published sentiment_label');

    // Dean approves as 'positive' -> label updates, auto_label preserved, suggested_label cleared
    const review = await deanRest('/rpc/rpc_review_comment_sentiment', {
      method: 'POST',
      body: JSON.stringify({ p_comment_id: commentRow.id, p_label: 'positive' }),
    });
    assert.equal(review.body?.ok, true);

    const overview2 = await facRest('/rpc/rpc_faculty_overview', {
      method: 'POST',
      body: JSON.stringify({ p_semester_id: cls.semesterId }),
    });
    const updated = overview2.body?.comments?.[0];
    assert.equal(updated.label, 'positive');
    assert.equal(updated.auto_label, 'negative');
    assert.ok(updated.reviewed_at);
    assert.equal(updated.suggested_label, null);
  } finally {
    if (langId) await admin.from('sentiment_languages').delete().eq('id', langId);
    await cleanupTestStudent(student.id);
    await cleanupTestUser(faculty.id);
    await cleanupOpenClass(cls);
  }
});
