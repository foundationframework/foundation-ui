/**
 * Actions family pure logic — the ToggleGroup roving-tabindex tabstop (SoT §47.2, ch. 42/43).
 *
 * v1's "Actions" describe block in `foundation/ui/src/__tests__/missing-components.test.tsx`
 * covered ButtonGroup's `role="group"`, LinkButton's disabled `title`, Toggle's `aria-pressed`
 * flip, and ToggleGroup multi-select via React Testing Library. Per this repo's rule a jsdom
 * render is not evidence a component works, so those DOM contracts are asserted in a real
 * browser in `tests/browser/actions.spec.ts`: ButtonGroup (v1 contract port #2), LinkButton
 * (port #3), Toggle (port #1), and ToggleGroup multi-select (port #4, added by this QUALITY
 * pass). The one piece of the family that is pure logic rather than DOM behaviour is the
 * roving-tabindex tabstop decision (`rovingStop`): which item owns `tabindex="0"`. Following
 * the repo's established pattern (`records.test.ts`, `primitives.test.ts`), it is exported and
 * exercised here directly in a node environment; the group's live in-browser roving behaviour
 * is verified in `tests/browser/actions.spec.ts`.
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { rovingStop, type ToggleItem } from '@ottili/foundation-ui/actions';

const item = (id: string, extra: Partial<Omit<ToggleItem, 'id'>> = {}): ToggleItem => ({
  id,
  ...extra,
});

describe('rovingStop', () => {
  it('returns the first selected, enabled item in a single-select group', () => {
    const items = [item('left'), item('center'), item('right')];
    expect(rovingStop(items, ['center'])).toBe('center');
    expect(rovingStop(items, ['left'])).toBe('left');
  });

  it('takes the first selected item in items order when several are selected', () => {
    const items = [item('left'), item('center'), item('right')];
    expect(rovingStop(items, ['right', 'center'])).toBe('center');
  });

  it('falls back to the first enabled item when nothing is selected', () => {
    const items = [item('left'), item('center'), item('right')];
    expect(rovingStop(items, [])).toBe('left');
  });

  it('never lets a disabled item host the stop and falls back to the first enabled item', () => {
    const items = [item('left'), item('center', { disabled: true }), item('right')];
    // "center" is selected but disabled, so it cannot host the tab stop.
    // Disabled never beats enabled: the fallback is the first enabled item in items order.
    expect(rovingStop(items, ['center'])).toBe('left');
    // With left selected it is both first and enabled, so it wins outright too.
    expect(rovingStop(items, ['left'])).toBe('left');
  });

  it('returns no stop when every item is disabled', () => {
    const items = [item('a', { disabled: true }), item('b', { disabled: true })];
    expect(rovingStop(items, ['a'])).toBeUndefined();
  });

  it('returns undefined for an empty group', () => {
    expect(rovingStop([], [])).toBeUndefined();
  });
});
