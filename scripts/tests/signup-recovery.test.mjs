/**
 * Regression tests for student signup cleanup and rate-limit recovery.
 * Guards against permanent student_no lockout after unconfirmed/rate-limited signups.
 * Run: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { admin, cleanupTestStudent } from './helpers.mjs';

function randomStudentNo() {
  return `99${String(Math.floor(10000 + Math.random() * 89999))}`;
}

test('prepareStudentSignupWithAdmin cleans up unconfirmed student profile before email change', async () => {
  const { prepareStudentSignupWithAdmin } = await import('../../src/lib/auth-signup.ts');
  const studentNo = randomStudentNo();
  const email1 = `signup-test-1-${Date.now()}@cetc.test`;
  const email2 = `signup-test-2-${Date.now()}@cetc.test`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: email1,
    password: 'password123',
    email_confirm: false,
    user_metadata: { role: 'student', full_name: 'Signup Test', student_no: studentNo },
  });
  assert.equal(createErr, null, `setup createUser failed: ${createErr?.message}`);
  const firstId = created.user.id;

  try {
    // Restart signup with the same Student ID and a corrected email
    const prep = await prepareStudentSignupWithAdmin(admin, {
      fullName: 'Signup Test',
      studentNo,
      email: email2,
      password: 'password123',
    });
    assert.equal(prep.ok, true, `expected ok: true, got ${JSON.stringify(prep)}`);
    assert.equal(prep.resendOnly, false);

    // The old profile row must be gone so a fresh signup with studentNo can succeed
    const { data: leftover } = await admin
      .from('profiles')
      .select('id')
      .eq('student_no', studentNo)
      .maybeSingle();
    assert.equal(leftover, null, 'stale unconfirmed profile must be removed before new signup');
  } finally {
    await cleanupTestStudent(firstId);
  }
});

test('prepareStudentSignupWithAdmin cleans up orphaned profiles row with missing auth user', async () => {
  const { prepareStudentSignupWithAdmin } = await import('../../src/lib/auth-signup.ts');
  const studentNo = randomStudentNo();
  const orphanId = randomUUID();
  const email = `signup-orphan-${Date.now()}@cetc.test`;

  const { error: insertErr } = await admin.from('profiles').insert({
    id: orphanId,
    role: 'student',
    full_name: 'Orphan Student',
    student_no: studentNo,
  });
  assert.equal(insertErr, null, `setup orphan insert failed: ${insertErr?.message}`);

  try {
    const prep = await prepareStudentSignupWithAdmin(admin, {
      fullName: 'Orphan Student',
      studentNo,
      email,
      password: 'password123',
    });
    assert.equal(prep.ok, true, `expected ok: true, got ${JSON.stringify(prep)}`);

    const { data: leftover } = await admin
      .from('profiles')
      .select('id')
      .eq('id', orphanId)
      .maybeSingle();
    assert.equal(leftover, null, 'orphaned profile row must be removed');
  } finally {
    await admin.from('profiles').delete().eq('id', orphanId);
  }
});

test('prepareStudentSignupWithAdmin cleans up unconfirmed email when retrying with a new Student ID', async () => {
  const { prepareStudentSignupWithAdmin } = await import('../../src/lib/auth-signup.ts');
  const studentNo1 = randomStudentNo();
  const studentNo2 = randomStudentNo();
  const sharedEmail = `signup-email-${Date.now()}@cetc.test`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: sharedEmail,
    password: 'password123',
    email_confirm: false,
    user_metadata: { role: 'student', full_name: 'Email Retry', student_no: studentNo1 },
  });
  assert.equal(createErr, null, `setup createUser failed: ${createErr?.message}`);
  const firstId = created.user.id;

  try {
    const prep = await prepareStudentSignupWithAdmin(admin, {
      fullName: 'Email Retry',
      studentNo: studentNo2,
      email: sharedEmail,
      password: 'password123',
    });
    assert.equal(prep.ok, true, `expected ok: true, got ${JSON.stringify(prep)}`);
    assert.equal(prep.resendOnly, false);

    const { data: oldAuth } = await admin.auth.admin.getUserById(firstId);
    assert.equal(oldAuth?.user ?? null, null, 'stale unconfirmed auth user for that email must be removed');
  } finally {
    await cleanupTestStudent(firstId);
  }
});

test('rate-limit helpers detect, parse cooldown, and format friendly messages', async () => {
  const { isRateLimitError, parseCooldownSeconds, formatAuthRateLimitError } = await import(
    '../../src/lib/auth-signup.ts'
  );

  assert.equal(isRateLimitError('email rate limit exceeded'), true);
  assert.equal(isRateLimitError('For security purposes, you can only request this after 15 seconds.'), true);
  assert.equal(isRateLimitError('Invalid login credentials'), false);

  assert.equal(
    parseCooldownSeconds('For security purposes, you can only request this after 42 seconds.', 60),
    42,
  );
  assert.equal(parseCooldownSeconds('email rate limit exceeded', 60), 60);

  const msg = formatAuthRateLimitError('email rate limit exceeded', 'resend');
  assert.ok(!msg.includes('rate limit exceeded'), 'should translate raw Supabase rate-limit error');
  assert.ok(msg.toLowerCase().includes('wait'), 'should tell the user how to proceed');

  const recMsg = formatAuthRateLimitError(
    'For security purposes, you can only request this after 15 seconds.',
    'recovery',
  );
  assert.equal(isRateLimitError(recMsg), true);
  assert.equal(parseCooldownSeconds(recMsg, 60), 15);
});
