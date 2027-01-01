import { describe, it, expect } from 'vitest';
import {
  buildDataGridRows,
  cursorFromPage,
  cursorToKeyset,
  pageOffset,
  resolveDataGridPage,
  DEFAULT_DATA_GRID_LABELS,
  keysetCursorToString,
  parseKeysetCursor,
  makeKeysetCursor,
  compareKeyset,
} from '../../src/data-grid.js';
import { resolveLabels } from '../../src/data-grid/labels.js';
import type { DataGridSort } from '../../src/data-grid/types.js';

const t = (k: string) => k;
const labels = DEFAULT_DATA_GRID_LABELS(t);

describe('PLT-W1-58 contract: rows + pagination', () => {
  it('buildDataGridRows uses defaultRowReader with first string value', () => {
    const rows = buildDataGridRows([{ id: 1, name: 'Ada' }, { id: 2, name: 'Bob' }], (r) => String(r.id));
    expect(rows[0].key).toBe('1');
    expect(rows[0].ariaLabel).toBe('Ada');
    expect(rows[1].ariaLabel).toBe('Bob');
  });

  it('resolveDataGridPage clamps page to totalPages', () => {
    const p = resolveDataGridPage({ page: 99, pageSize: 50, totalCount: 120 });
    expect(p.page).toBe(3);
    expect(p.totalPages).toBe(3);
    expect(p.start).toBe(100);
    expect(p.end).toBe(120);
    expect(p.hasNext).toBe(false);
    expect(p.hasPrevious).toBe(true);
  });

  it('pageOffset returns the offset for the current page', () => {
    expect(pageOffset({ page: 2, pageSize: 50, totalCount: 1000 })).toBe(50);
    expect(pageOffset({ page: 1, pageSize: 50, totalCount: 1000 })).toBe(0);
  });
});

describe('PLT-W1-58 contract: keyset cursors', () => {
  const sort: DataGridSort = { columnId: 'name', direction: 'asc' };

  it('cursorFromPage encodes the last row of the page', () => {
    const rows = [{ name: 'Ada' }, { name: 'Bob' }, { name: 'Cy' }];
    const token = cursorFromPage(rows, sort, (r) => r.name);
    expect(typeof token).toBe('string');
    const parsed = parseKeysetCursor(token as string);
    expect(parsed.values.name).toBe('Cy');
    expect(parsed.direction).toBe('asc');
  });

  it('cursorFromPage returns undefined for empty page', () => {
    expect(cursorFromPage([], sort, (r) => r.name)).toBeUndefined();
  });

  it('cursorToKeyset round-trips through cursorFromPage', () => {
    const token = cursorFromPage([{ name: 'Cy' }], sort, (r) => r.name) as string;
    expect(cursorToKeyset(token)?.values.name).toBe('Cy');
  });

  it('parseKeysetCursor throws on malformed input', () => {
    expect(() => parseKeysetCursor('not-a-cursor')).toThrow();
  });

  it('makeKeysetCursor returns null when sort value is null', () => {
    expect(makeKeysetCursor({ name: null }, sort)).toBeNull();
  });

  it('compareKeyset respects direction', () => {
    expect(compareKeyset({ name: 'a' }, { name: 'b' }, sort)).toBe(-1);
    const desc: DataGridSort = { columnId: 'name', direction: 'desc' };
    expect(compareKeyset({ name: 'a' }, { name: 'b' }, desc)).toBe(1);
  });

  it('cursor token is stable for identical input', () => {
    const a = keysetCursorToString({ values: { name: 'Cy' }, direction: 'asc' });
    const b = keysetCursorToString({ values: { name: 'Cy' }, direction: 'asc' });
    expect(a).toBe(b);
  });
});

describe('PLT-W1-58 contract: labels', () => {
  it('DEFAULT_DATA_GRID_LABELS returns a full label set', () => {
    expect(labels.toolbar).toBe('foundation.data.toolbar');
    expect(typeof labels.selectRowNumber(3)).toBe('string');
    expect(typeof labels.showingRange(1, 50, 1000)).toBe('string');
  });

  it('resolveLabels merges overrides', () => {
    const merged = resolveLabels(labels, { toolbar: 'Toolbar' });
    expect(merged.toolbar).toBe('Toolbar');
    expect(merged.selectRow).toBe(labels.selectRow);
  });
});
