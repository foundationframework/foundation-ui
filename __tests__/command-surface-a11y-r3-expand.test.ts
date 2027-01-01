/**
 * p9-foundation-ui-r3-09 — PASS 2/3 EXPAND: command surface blocked-state text safety +
 * accessibility. Written FIRST; fails until `command-surface-a11y.ts` lands.
 *
 * Three rows the EXPAND pass adds on top of the composite renderer:
 *   1. blocked-state text safety — a blocked row's visible text never contains a permission or
 *      entitlement identifier; it resolves through the design layer's `presentState` vocabulary
 *      (`foundation.state.<name>`), and identifier-bearing states carry a `safe_detail`.
 *   2. DE/EN — every visible string resolves through a product-supplied `translate`, keyed by
 *      the catalogue, so the surface is DE/EN rather than English-only (ch. 57).
 *   3. accessibility — a blocked row is `aria-disabled`, never `disabled`, which a screen reader
 *      announces as "not focusable" and hides the reason. The reason lives in a sibling
 *      `role="note"` so the a11y tree never buries it inside the button, and the row keeps a
 *      stable `aria-labelledby` target even when the label is translated — a translated id is a
 *      different id, so the *target* must be stable and only its *text* must move.
 *
 * The EN/DE fixture tables below are NOT hand-maintained copies of the catalogue: they are
 * derived from `@ottili/foundation-design/messages` (the single source of truth, ch. 57) so a
 * drift between the catalogue and this test is a compile-time failure rather than a silent
 * mismatch. The keys the design layer publishes are the only keys this surface may render.
 */
import { describe, it, expect } from 'vitest';
import { EN, DE } from '@ottili/foundation-design/messages';
import {
  blockedStateSafeText,
  type BlockedStateSafeTextInput,
} from '../src/command-surface-a11y.js';

/** A translator keyed by the catalogue keys the design layer emits (ch. 57). */
const enTranslator = (key: string): string => EN[key as keyof typeof EN] ?? key;
const deTranslator = (key: string): string => DE[key as keyof typeof DE] ?? EN[key as keyof typeof EN] ?? key;

const row = (over: Partial<BlockedStateSafeTextInput> = {}): BlockedStateSafeTextInput => ({
  state: 'permission_denied',
  unavailable_reason: 'permission_missing',
  translate: enTranslator,
  ...over,
});

describe('command surface — blocked-state text safety (EXPAND)', () => {
  it('never renders the raw permission or entitlement identifier', () => {
    const out = blockedStateSafeText(row());
    expect(out.text).not.toMatch(/permission_missing|entitlement_missing|product_not_granted/);
    expect(out.text).not.toMatch(/permission\b/i);
  });

  it('identifier-bearing states resolve through safe_detail, not the title', () => {
    const out = blockedStateSafeText(row({ state: 'permission_denied' }));
    expect(out.text).toBe(EN['foundation.state.permission_denied.safe_detail']);
    expect(out.source).toBe('safe_detail');
  });

  it('states without an identifier present the title instead', () => {
    for (const state of ['rate_limited', 'offline', 'maintenance', 'read_only', 'failed']) {
      const out = blockedStateSafeText(row({ state: state as BlockedStateSafeTextInput['state'] }));
      expect(out.source).toBe('title');
      expect(out.text).toBe(EN[`foundation.state.${state}.title` as keyof typeof EN]);
    }
  });

  it('resolves in both locales when a translator is supplied', () => {
    const en = blockedStateSafeText(row({ translate: enTranslator }));
    const de = blockedStateSafeText(row({ translate: deTranslator }));
    expect(en.text).not.toBe(de.text);
    expect(de.text).toBe(DE['foundation.state.permission_denied.safe_detail']);
  });

  it('falls back to the catalogue key when no translator is supplied — never throws', () => {
    const out = blockedStateSafeText(row({ translate: undefined }));
    expect(out.text).toBe('foundation.state.permission_denied.safe_detail');
    expect(out.source).toBe('fallback');
  });
});

describe('command surface — accessibility (EXPAND)', () => {
  it('a blocked row is aria-disabled, not disabled', () => {
    const out = blockedStateSafeText(row());
    expect(out.ariaDisabled).toBe(true);
    expect((out as { disabled?: boolean }).disabled).toBeUndefined();
  });

  it('the reason lives in a sibling role="note" so the a11y tree does not bury it', () => {
    const out = blockedStateSafeText(row());
    expect(out.reasonRole).toBe('note');
    expect(out.reasonId).toMatch(/^cs-reason-/);
  });

  it('the row keeps a stable aria-labelledby target even when the label is translated', () => {
    const a = blockedStateSafeText(row());
    const b = blockedStateSafeText(row({ state: 'entitlement_locked' }));
    expect(a.labelledBy).toBe(b.labelledBy);
    expect(a.labelledBy).toMatch(/^cs-row-/);
  });
});
