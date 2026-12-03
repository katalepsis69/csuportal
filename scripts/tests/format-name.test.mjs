import assert from 'node:assert/strict';
import test from 'node:test';

const { formatNameLive } = await import('../../src/lib/format-name.ts');

test('formatNameLive: capitalizes completed words on space without trimming trailing space', () => {
  assert.equal(formatNameLive('omire'), 'omire');
  assert.equal(formatNameLive('omire '), 'Omire ');
  assert.equal(formatNameLive('omire ebrahim '), 'Omire Ebrahim ');
  assert.equal(formatNameLive('OMIRE   EBRAHIM '), 'Omire   Ebrahim ');
});

test('formatNameLive: handles hyphenated and apostrophe names and Roman numerals', () => {
  assert.equal(formatNameLive('dela-cruz '), 'Dela-Cruz ');
  assert.equal(formatNameLive("o'connor "), "O'Connor ");
  assert.equal(formatNameLive('juan iii '), 'Juan III ');
  assert.equal(formatNameLive('maria ii', true), 'Maria II');
  assert.equal(formatNameLive('omire ebrahim', true), 'Omire Ebrahim');
});
