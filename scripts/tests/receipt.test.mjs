/**
 * Unit tests for Ed25519 receipt signing and public JWKS export.
 * Run: npm test
 */
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import { createLocalJWKSet, jwtVerify } from 'jose';

test('receipts: signReceipt verifies offline against receiptJwks with no private key leak', async () => {
  const { privateKey } = generateKeyPairSync('ed25519');
  process.env.RECEIPT_SIGNING_KEY = privateKey
    .export({ type: 'pkcs8', format: 'der' })
    .toString('base64');

  const { signReceipt, receiptJwks } = await import('../../src/lib/receipt.ts');
  const claims = {
    evaluation_id: '11111111-1111-4111-8111-111111111111',
    payload_hash: 'a'.repeat(64),
    section_subject_id: '22222222-2222-4222-8222-222222222222',
    semester_id: '33333333-3333-4333-8333-333333333333',
  };

  const token = await signReceipt(claims);
  assert.ok(token, 'expected signed JWS token');

  const jwks = await receiptJwks();
  assert.equal(jwks.keys.length, 1);
  assert.equal('d' in jwks.keys[0], false, 'public JWKS must never expose private component d');

  const keySet = createLocalJWKSet(jwks);
  const { payload, protectedHeader } = await jwtVerify(token, keySet, { issuer: 'cetc-portal' });
  assert.equal(protectedHeader.alg, 'EdDSA');
  assert.equal(payload.evaluation_id, claims.evaluation_id);
  assert.equal(payload.payload_hash, claims.payload_hash);
});
