/**
 * TASK-0017 generic data-display primitives — Blueprint ch. 42/53, SoT §47.5.
 *
 * v1's `data/` had no dedicated test file for these components either (its `__tests__` covered
 * them indirectly through component suites not ported here), so this file is new, built against
 * hand-built fixtures in the repo's established pattern (see `accessibility.test.ts`). It
 * exercises the exported pure logic — the LCS diff, the JSON tree, the metric sentiment — and,
 * for the chart determinism requirement (ch. 42 "deterministic IDs"), renders the real
 * `LineChart` twice and asserts the DOM ids are identical across separate renders.
 *
 * Chart ids are asserted via `react-dom/server`'s `renderToString`, not `@testing-library/react`:
 * the foundation-ui vitest run resolves react in its production build, where the testing-library
 * `act()` synchronizer is unavailable. SSR is the repo's established headless render path for
 * foundation-ui logic (the lab's own tests render through `renderToString`) and needs no DOM.
 */
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import {
  buildJsonNodes,
  computeDiff,
  resolveSentiment,
  visibleJsonNodes,
  splitLines,
} from '@ottili/foundation-ui/data';
import { LineChart } from '@ottili/foundation-ui/charts';
import type { ChartSpec } from '@ottili/foundation-design/chart';

describe('computeDiff (ch. 53 domain-free)', () => {
  const fixture = {
    before: ['alpha', 'beta', 'gamma', 'delta'],
    after: ['alpha', 'beta-x', 'gamma', 'delta', 'epsilon'],
  };

  it('keeps identical lines unchanged', () => {
    const rows = computeDiff(['a', 'b'], ['a', 'b']);
    expect(rows.map((r) => r.kind)).toEqual(['unchanged', 'unchanged']);
    expect(rows.every((r) => r.before === r.after)).toBe(true);
  });

  it('flags a removed line and an added line as a single change', () => {
    const rows = computeDiff(fixture.before, fixture.after);
    const change = rows.find((r) => r.kind === 'change');
    expect(change).toBeDefined();
    expect(change?.before).toBe('beta');
    expect(change?.after).toBe('beta-x');
    expect(rows.filter((r) => r.kind === 'change')).toHaveLength(1);
  });

  it('reports pure removals and additions separately', () => {
    // Removed and added lines that are NOT adjacent (an unchanged line sits between their
    // positions) stay distinct, so they are not folded into a single `change` row.
    const rows = computeDiff(['a', 'only-before', 'b', 'c'], ['a', 'b', 'c', 'only-after']);
    const remove = rows.find((r) => r.kind === 'remove');
    const add = rows.find((r) => r.kind === 'add');
    expect(remove?.before).toBe('only-before');
    expect(add?.after).toBe('only-after');
  });

  it('assigns stable 1-based line numbers to both sides', () => {
    const rows = computeDiff(['a', 'b', 'c'], ['a', 'b', 'x']);
    const change = rows.find((r) => r.kind === 'change')!;
    expect(change.beforeLine).toBe(3);
    expect(change.afterLine).toBe(3);
  });

  it('splitLines trims a trailing newline but preserves blank interior lines', () => {
    expect(splitLines('a\nb\n')).toEqual(['a', 'b']);
    expect(splitLines('a\n\nb')).toEqual(['a', '', 'b']);
  });
});

describe('JSON tree (ch. 42/55)', () => {
  it('builds a nested tree with deterministic dotted paths', () => {
    const collapsed = new Set<string>();
    const root = buildJsonNodes({ user: { name: 'Ada', roles: ['admin', 'ops'] }, age: 36 }, collapsed);
    const names = visibleJsonNodes(root).map((n) => n.path);
    expect(names).toEqual(['root', 'root.0', 'root.0.0', 'root.0.1', 'root.0.1.0', 'root.0.1.1', 'root.1']);
  });

  it('collapsing a branch hides its descendants from the visible list', () => {
    const collapsed = new Set<string>(['root.0']);
    const root = buildJsonNodes({ user: { name: 'Ada' }, age: 36 }, collapsed);
    const names = visibleJsonNodes(root).map((n) => n.path);
    expect(names).toEqual(['root', 'root.0', 'root.1']);
  });

  it('renders primitives with JSON quoting for strings and true for booleans', () => {
    const root = buildJsonNodes({ ok: true, s: 'hi' }, new Set());
    const truthy = root.children.find((c) => c.key === 'ok')!;
    const str = root.children.find((c) => c.key === 's')!;
    expect(truthy.kind).toBe('boolean');
    expect(str.kind).toBe('string');
    expect(str.text).toBe('"hi"');
  });
});

describe('resolveSentiment (v1 Metric port)', () => {
  it('derives sentiment from direction and higherIsBetter', () => {
    expect(resolveSentiment('up', true)).toBe('positive');
    expect(resolveSentiment('down', true)).toBe('negative');
    expect(resolveSentiment('down', false)).toBe('positive');
    expect(resolveSentiment('up', false)).toBe('negative');
    expect(resolveSentiment('flat', true)).toBe('neutral');
  });

  it('prefers an explicit sentiment', () => {
    expect(resolveSentiment('down', true, 'positive')).toBe('positive');
  });
});

describe('chart determinism (ch. 42)', () => {
  const spec: ChartSpec = {
    id: 'revenue-q3',
    type: 'line',
    titleKey: 'Docs',
    unitKey: ' EUR',
    width: 320,
    height: 120,
    series: [
      { key: 'actual', labelKey: 'Actual', kind: 'actual', points: [{ x: 'Jan', y: 10 }, { x: 'Feb', y: 20 }] },
    ],
  };

  function renderIds(): string {
    const html = renderToString(createElement(LineChart, { spec }));
    const ids = Array.from(html.matchAll(/\sid="([^"]+)"/g)).map((m) => m[1] as string);
    return ids.join('|');
  }

  it('renders the same DOM ids across two separate renders of the same config', () => {
    const first = renderIds();
    const second = renderIds();
    expect(first).toMatch(/^ottili-chart-revenue-q3-root/);
    expect(second).toBe(first);
  });
});
