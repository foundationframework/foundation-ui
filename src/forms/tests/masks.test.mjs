'use strict';
// @ottili/foundation-ui — unit tests for ./forms/masks
//
// Pure-logic tests (node --test). These cover the table-driven mask contract in
// docs/CONTRACT.md §4: every mask accepts valid German input and rejects invalid
// input with a stable canonical value. No DOM, no browser.

import assert from 'node:assert';
import { maskIban, maskVatId, maskGermanPostcode, maskGermanPhone, unmask } from '../masks.js';

// ---------------------------------------------------------------------------
// maskIban
// ---------------------------------------------------------------------------

{
  const r = maskIban('DE89 3704 0044 0532 0130 00');
  assert.strictEqual(r.value, 'DE89370400440532013000');
  assert.strictEqual(r.display, 'DE89 3704 0044 0532 0130 00');
  // every mask position must be a space, never a digit
  for (const p of r.maskedPositions) assert.strictEqual(r.display[p], ' ');
}

{
  const r = maskIban('de89370400440532013000');
  assert.strictEqual(r.value, 'DE89370400440532013000');
  assert.strictEqual(r.display, 'DE89 3704 0044 0532 0130 00');
}

{
  // too short: no crash, value preserved as-is
  const r = maskIban('DE89');
  assert.strictEqual(r.value, 'DE89');
  assert.strictEqual(r.display, 'DE89');
  assert.deepStrictEqual(r.maskedPositions, []);
}

{
  // garbage stripped
  const r = maskIban('DE89 37-04! 0044');
  assert.strictEqual(r.value, 'DE8937040044');
}

// ---------------------------------------------------------------------------
// maskVatId
// ---------------------------------------------------------------------------

{
  const r = maskVatId('DE123456789');
  assert.strictEqual(r.value, 'DE123456789');
  assert.strictEqual(r.display, 'DE123456789');
}

{
  const r = maskVatId('de 12 34 56 789');
  assert.strictEqual(r.value, 'DE123456789');
}

{
  // other member state shape preserved verbatim
  const r = maskVatId('FR12345678901');
  assert.strictEqual(r.value, 'FR12345678901');
}

// ---------------------------------------------------------------------------
// maskGermanPostcode — 5 digits, no separators, DE formats
// ---------------------------------------------------------------------------

{
  const r = maskGermanPostcode('10115');
  assert.strictEqual(r.value, '10115');
  assert.strictEqual(r.display, '10115');
}

{
  // leading zeros preserved (Berlin 10115, München 80333, Frankfurt 60311)
  for (const plz of ['01067', '20095', '50667', '99972']) {
    const r = maskGermanPostcode(plz);
    assert.strictEqual(r.value, plz, `plz ${plz}`);
    assert.strictEqual(r.display, plz);
  }
}

{
  // non-digit characters stripped, then truncated to 5
  const r = maskGermanPostcode('10 11 5x');
  assert.strictEqual(r.value, '10115');
}

{
  // 6 digits truncated to 5
  const r = maskGermanPostcode('101159');
  assert.strictEqual(r.value, '10115');
}

{
  // empty
  const r = maskGermanPostcode('');
  assert.strictEqual(r.value, '');
}

// ---------------------------------------------------------------------------
// maskGermanPhone — national/international, 3-2-2 / 3-3-2 grouping
// ---------------------------------------------------------------------------

{
  const r = maskGermanPhone('0301234567');
  assert.strictEqual(r.value, '0301234567');
  assert.strictEqual(r.display, '030 12 34 567');
}

{
  // international prefix normalised to national
  const r = maskGermanPhone('+49 30 1234567');
  assert.strictEqual(r.value, '0301234567');
  assert.strictEqual(r.display, '030 12 34 567');
}

{
  // short extension stays as typed
  const r = maskGermanPhone('1234');
  assert.strictEqual(r.value, '01234');
  assert.strictEqual(r.display, '01234');
}

{
  // 3 digits
  const r = maskGermanPhone('30');
  assert.strictEqual(r.value, '030');
  assert.strictEqual(r.display, '030');
}

{
  // empty
  const r = maskGermanPhone('');
  assert.strictEqual(r.value, '');
  assert.strictEqual(r.display, '');
}

// ---------------------------------------------------------------------------
// unmask — the inverse of every mask
// ---------------------------------------------------------------------------

assert.strictEqual(unmask('DE89 3704 0044 0532 0130 00'), 'DE89370400440532013000');
assert.strictEqual(unmask('030 12 34 567'), '0301234567');
assert.strictEqual(unmask(''), '');

console.log('masks.test.mjs: all assertions passed');
