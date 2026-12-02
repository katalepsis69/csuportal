/**
 * Unit and structure tests for profile avatar ownership checks and settings helpers.
 * Run: npm test
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanupTestStudent, createTestStudent, rest, signIn } from './helpers.mjs';

const SUPABASE_URL = 'https://example.supabase.co';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';

test('isOwnedAvatarUrl only accepts public avatar URLs inside the caller user folder', async () => {
  const { isOwnedAvatarUrl } = await import('../../src/lib/avatar.ts');

  assert.equal(
    isOwnedAvatarUrl(
      `${SUPABASE_URL}/storage/v1/object/public/avatars/${USER_ID}/avatar-123.webp`,
      USER_ID,
      SUPABASE_URL,
    ),
    true,
  );
  assert.equal(
    isOwnedAvatarUrl(
      `${SUPABASE_URL}/storage/v1/object/public/avatars/${USER_ID}/avatar.png?t=99`,
      USER_ID,
      SUPABASE_URL,
    ),
    true,
  );

  // Cross-user path or path traversal must be rejected
  assert.equal(
    isOwnedAvatarUrl(
      `${SUPABASE_URL}/storage/v1/object/public/avatars/${OTHER_ID}/avatar.webp`,
      USER_ID,
      SUPABASE_URL,
    ),
    false,
  );
  assert.equal(
    isOwnedAvatarUrl(
      `${SUPABASE_URL}/storage/v1/object/public/avatars/${USER_ID}/../${OTHER_ID}/avatar.webp`,
      USER_ID,
      SUPABASE_URL,
    ),
    false,
  );

  // Arbitrary external origins and wrong buckets must be rejected
  assert.equal(
    isOwnedAvatarUrl('https://evil.example/avatar.png', USER_ID, SUPABASE_URL),
    false,
  );
  assert.equal(
    isOwnedAvatarUrl(
      `${SUPABASE_URL}/storage/v1/object/public/other/${USER_ID}/avatar.png`,
      USER_ID,
      SUPABASE_URL,
    ),
    false,
  );
});

test('formatYearLevel renders readable academic year labels', async () => {
  const { formatYearLevel } = await import('../../src/lib/avatar.ts');

  assert.equal(formatYearLevel(1), '1st Year');
  assert.equal(formatYearLevel(2), '2nd Year');
  assert.equal(formatYearLevel(3), '3rd Year');
  assert.equal(formatYearLevel(4), '4th Year');
  assert.equal(formatYearLevel(5), '5th Year');
  assert.equal(formatYearLevel(null), null);
});

test('0015 RLS allows student to update own avatar_url while still blocking role escalation', async () => {
  const student = await createTestStudent();
  try {
    const s = await signIn(student.email, student.password);
    const r = rest(s.token);

    const avatarUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${student.id}/test.webp`;
    const okRes = await r(`/profiles?id=eq.${student.id}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ avatar_url: avatarUrl }),
    });
    assert.equal(okRes.ok, true, `own avatar_url update failed: ${JSON.stringify(okRes.body)}`);
    assert.equal(okRes.body?.[0]?.avatar_url, avatarUrl);

    const roleRes = await r(`/profiles?id=eq.${student.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(roleRes.ok, false, '0015 column grant must still reject role escalation');
  } finally {
    await cleanupTestStudent(student.id);
  }
});
