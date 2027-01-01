/**
 * Records family pure logic — Blueprint ch. 42/43, SoT §42.
 *
 * NEW-BUILD work: a thorough audit of ottili-platform/packages/foundation/ui/src/ found no
 * genuine v1 equivalents for the Records family (only a presentation-only
 * `platform/ActivityTimeline.tsx`, and a capabilities audit contract never ported), so the
 * components and their helpers are written fresh against v2's real contracts. Following the
 * repo's established pattern (see `data.test.ts` and `primitives.test.ts` for precedent), the
 * DOM-free pure logic the components are built on is exported as helpers and exercised here
 * directly in a node environment; the mounted DOM contract (tabs, activity feed, blocked
 * action) is asserted separately in `tests/browser/records.spec.ts`.
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { DEFAULT_APPEARANCE, PLATFORM_TOKENS, resolveTheme } from '@ottili/foundation-design';
import type { UiContextValue } from '@ottili/foundation-ui/theme';
import {
  actionBlocked,
  columnLabel,
  formatField,
  recordKey,
  slug,
  type RecordColumnConfiguration,
} from '@ottili/foundation-ui/records';

/** A minimal catalogued UiContextValue: locale-aware formatters resolve against it. */
const ui: UiContextValue = {
  theme: resolveTheme(PLATFORM_TOKENS, 'ottili', DEFAULT_APPEARANCE),
  locale: 'en',
  translate: (key) => (key === 'foundation.records.yes' ? 'Yes' : key === 'foundation.records.no' ? 'No' : key),
  localization: { locale: 'en-GB', timezone: 'UTC', currency: 'EUR' },
};

const column = (
  extra: Partial<Omit<RecordColumnConfiguration, 'columnId' | 'visible'>> = {},
  order = 0,
): RecordColumnConfiguration => ({ columnId: 'field', visible: true, order, ...extra });

describe('slug', () => {
  it('reduces a label to a legal id prefix', () => {
    expect(slug('Contact Name')).toBe('contact-name');
    expect(slug('Account #42!')).toBe('account-42');
  });

  it('collapses stray separators and trims edges', () => {
    expect(slug('  Key   Value  ')).toBe('key-value');
    expect(slug('----')).toBe('x');
  });
});

describe('columnLabel', () => {
  it('prefers an explicit label, then a translated key, then the raw columnId', () => {
    const translate = (key: string): string => `[[${key}]]`;
    expect(columnLabel(translate, column({ label: 'Cool' }))).toBe('Cool');
    expect(columnLabel(translate, column({ labelKey: 'm.key' }))).toBe('[[m.key]]');
    expect(columnLabel(translate, column())).toBe('field');
  });
});

describe('recordKey', () => {
  it('uses the keyField reader value when present', () => {
    expect(recordKey({ id: 'rec-7', name: 'X' }, 'id', 2)).toBe('rec-7');
  });

  it('falls back to the row index when the key field is absent or empty', () => {
    expect(recordKey({ name: 'X' }, 'id', 3)).toBe('row-3');
    expect(recordKey({ id: '' }, 'id', 4)).toBe('row-4');
  });
});

describe('actionBlocked', () => {
  it('respects an explicit blocked gate verbatim', () => {
    const gate = { state: 'locked_by_plan' as const, entitlement: 'advanced' };
    expect(actionBlocked({ id: 'a', blocked: gate }, new Set(['p']))).toBe(gate);
  });

  it('reports a missing permission as blocked only when absent from the held set', () => {
    const action = { id: 'a', permission: 'contacts.write' };
    expect(actionBlocked(action, new Set(['other']))).toEqual({
      state: 'missing_permission',
      permission: 'contacts.write',
    });
    expect(actionBlocked(action, new Set(['contacts.write']))).toBeNull();
    expect(actionBlocked({ id: 'a' }, new Set())).toBeNull();
  });
});

describe('formatField', () => {
  it('renders empty and null raw values as an em dash', () => {
    expect(formatField(column(), { field: null }, ui)).toBe('—');
    expect(formatField(column(), { field: undefined }, ui)).toBe('—');
    expect(formatField(column(), { field: '' }, ui)).toBe('—');
  });

  it('formats a plain number with the locale number format', () => {
    const out = formatField(column({ kind: 'number' }), { field: 1234567.5 }, ui);
    expect(typeof out).toBe('string');
    expect(out).toContain('1');
    expect(out).toContain('.');
  });

  it('formats currency in the configured currency', () => {
    const out = formatField(column({ kind: 'currency' }), { field: '42.5' }, ui);
    expect(typeof out).toBe('string');
    expect(out).toMatch(/€/);
  });

  it('translates booleans through the catalogue', () => {
    expect(formatField(column({ kind: 'boolean' }), { field: 'true' }, ui)).toBe('Yes');
    expect(formatField(column({ kind: 'boolean' }), { field: false }, ui)).toBe('No');
  });

  it('honours a custom render over the built-in formatter', () => {
    expect(
      formatField(
        column({ render: (raw) => `custom:${String(raw)}` }),
        { field: 'z' },
        ui,
      ),
    ).toBe('custom:z');
  });
});
