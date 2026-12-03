/**
 * Runnable check for the lexicon (ponytail: one test, no framework).
 * Run: npm test  (node --test picks up scripts/tests/*.test.mjs)
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const { classifyComment, findMatchingWordIndexes, splitCommentSegments } = await import('../../src/lib/sentiment.ts');

test('lexicon: obvious English', async () => {
  assert.equal((await classifyComment('The instructor was very helpful and clear'))?.label, 'positive');
  assert.equal((await classifyComment('Classes were disorganized and the teacher was rude'))?.label, 'negative');
});

test('lexicon: Tagalog + Taglish', async () => {
  assert.equal((await classifyComment('Magaling magturo si sir, malinaw lahat'))?.label, 'positive');
  assert.equal((await classifyComment('Sobrang hirap ng exam at unfair ang grading'))?.label, 'negative');
});

test('lexicon: negation flips polarity', async () => {
  assert.equal((await classifyComment('Hindi magaling magturo si sir'))?.label, 'negative');
  assert.equal((await classifyComment('Hindi mabait ang instructor'))?.label, 'negative');
  assert.equal((await classifyComment('Not bad at all'))?.label, 'positive');
  assert.equal((await classifyComment('Hindi mahirap ang exam'))?.label, 'positive');
});

test('lexicon: multi-word phrases', async () => {
  assert.equal((await classifyComment('Walang kwenta ang mga handout'))?.label, 'negative');
});

test('lexicon: abstains on no signal', async () => {
  assert.equal(await classifyComment('ok'), null);
  assert.equal(await classifyComment(''), null);
});

test('lexicon: custom dictionary adds custom language words & phrases dynamically', async () => {
  const customDict = {
    languages: [{ id: 'l1', name: 'Maguindanaon', slug: 'maguindanaon' }],
    terms: [
      { id: 't1', language_id: 'l1', term: 'mapia', polarity: 'positive' },
      { id: 't2', language_id: 'l1', term: 'marata', polarity: 'negative' },
      { id: 't3', language_id: 'l1', term: 'sakto lang', polarity: 'neutral' },
    ],
  };
  assert.equal((await classifyComment('Mapia su turo nin', customDict))?.label, 'positive');
  assert.equal((await classifyComment('Marata su ugali', customDict))?.label, 'negative');
  assert.equal((await classifyComment('Sakto lang', customDict))?.label, 'neutral');
});

test('picker: picking a word selects every identical word or phrase in the whole comment', () => {
  const segments = splitCommentSegments('potanginamo mataba potang ina mataba, matabang');
  const wordIndexes = segments.map((s, i) => (s.isWord ? i : -1)).filter((i) => i >= 0);

  const singleMatches = findMatchingWordIndexes(segments, wordIndexes, 'mataba');
  assert.deepEqual(
    singleMatches.map((i) => segments[i].normalized),
    ['mataba', 'mataba'],
  );
  assert.equal(singleMatches.length, 2);

  const phraseSegments = splitCommentSegments('potang ina lagi, potang ina talaga');
  const phraseWordIndexes = phraseSegments.map((s, i) => (s.isWord ? i : -1)).filter((i) => i >= 0);
  const phraseMatches = findMatchingWordIndexes(phraseSegments, phraseWordIndexes, 'potang ina');
  assert.deepEqual(
    phraseMatches.map((i) => phraseSegments[i].normalized),
    ['potang', 'ina', 'potang', 'ina'],
  );
});
