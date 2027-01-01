/**
 * Primitives pure logic — initials derivation (SoT §47.2).
 *
 * Ported from v1's `foundation/ui/src/__tests__/primitives.test.tsx`
 * ("derives initials from the first and last name parts", and its edge cases).
 * v1 exercised `initialsOf` both through the exported function and by rendering
 * v1's `Avatar` via React Testing Library. This repo's Avatar is a presentational
 * primitive whose DOM mount contract is asserted in the browser harness
 * (tests/browser/primitives-display.spec.ts) — per the repo rule a jsdom render
 * is not proof a component works. The function itself is pure logic, so it is
 * unit-tested directly here in a node environment.
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { initialsOf } from '@ottili/foundation-ui/primitives';

describe('initialsOf', () => {
  it('uses the first and last name parts of a multi-part name', () => {
    expect(initialsOf('Willi Ott')).toBe('WO');
    expect(initialsOf('Ada Byron Lovelace')).toBe('AL');
  });

  it('takes the first two letters of a single-part name', () => {
    expect(initialsOf('Prince')).toBe('PR');
    expect(initialsOf('singleword')).toBe('SI');
  });

  it('returns the fallback for whitespace-only input rather than the empty string', () => {
    expect(initialsOf('   ')).toBe('?');
    expect(initialsOf('')).toBe('?');
  });

  it('is case-normalised to upper-case', () => {
    expect(initialsOf('ada lovelace')).toBe('AL');
  });
});
