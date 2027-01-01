/**
 * DataGrid keyboard model — task p9-foundation-ui-r3-07.
 * Renders the real DataGrid and asserts the keyboard/ARIA contract end to end:
 * roving tabindex, sort-button target size + tabIndex 0, selection aria-selected,
 * column-resize separator role=separator tabIndex 0, virtualization aria-rowcount,
 * role=grid + aria-sort.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, fireEvent } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { DataGrid } from '../src/data.js';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const columns = [
  { id: 'name', header: 'Name', cell: (r: { name: string }) => r.name, sortable: true },
  { id: 'age', header: 'Age', cell: (r: { age: number }) => String(r.age) },
];
const rows = [
  { name: 'Ada', age: 36 },
  { name: 'Grace', age: 85 },
  { name: 'Linus', age: 53 },
];
const rowKey = (r: { name: string }) => r.name;

describe('DataGrid keyboard model', () => {
  it('renders role=grid with aria-sort on sortable headers', () => {
    const { container } = R(createElement(DataGrid, { columns, rows, rowKey }));
    expect(container.querySelector('[role=grid]')).toBeTruthy();
    const sortBtn = container.querySelector('.ottili-table__sort');
    expect(sortBtn).toBeTruthy();
    expect(sortBtn?.getAttribute('tabindex')).toBe('0');
    const header = sortBtn?.closest('th');
    expect(header?.getAttribute('aria-sort')).toBeNull();
  });

  it('applies target-size class and min size to sort button (WCAG 2.5.5)', () => {
    const { container } = R(createElement(DataGrid, { columns, rows, rowKey }));
    const sortBtn = container.querySelector('.ottili-table__sort') as HTMLElement;
    expect(sortBtn?.classList.contains('ottili-min-target')).toBe(true);
    expect(sortBtn?.style.minHeight).toBe('44px');
    expect(sortBtn?.style.minWidth).toBe('44px');
  });

  it('toggles aria-sort asc/desc on sort click', () => {
    const onSortChange = vi.fn();
    const { container } = R(
      createElement(DataGrid, { columns, rows, rowKey, sort: null, onSortChange }),
    );
    const sortBtn = container.querySelector('.ottili-table__sort') as HTMLElement;
    fireEvent.click(sortBtn);
    const header = sortBtn.closest('th');
    expect(header?.getAttribute('aria-sort')).toBe('ascending');
    fireEvent.click(sortBtn);
    expect(header?.getAttribute('aria-sort')).toBe('descending');
    expect(onSortChange).toHaveBeenCalledTimes(2);
  });

  it('renders selection with aria-selected on rows', () => {
    const { container } = R(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        selectedKeys: ['Ada'],
        onSelectionChange: vi.fn(),
      }),
    );
    const rowsEl = container.querySelectorAll('tbody tr');
    expect(rowsEl.length).toBe(3);
    expect(rowsEl[0].getAttribute('aria-selected')).toBe('true');
    expect(rowsEl[1].getAttribute('aria-selected')).toBe('false');
  });

  it('gives exactly one row tabIndex 0 (roving tabindex) when row-activate is wired', () => {
    const { container } = R(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        onRowActivate: vi.fn(),
      }),
    );
    const rowsEl = container.querySelectorAll('tbody tr');
    const tabStops = Array.from(rowsEl).filter((r) => r.getAttribute('tabindex') === '0');
    expect(tabStops.length).toBe(1);
  });

  it('renders resize separator with role=separator and tabIndex 0', () => {
    const { container } = R(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        columnState: {},
        onColumnStateChange: vi.fn(),
      }),
    );
    const sep = container.querySelector('[role=separator]');
    expect(sep).toBeTruthy();
    expect(sep?.getAttribute('tabindex')).toBe('0');
    expect(sep?.getAttribute('aria-orientation')).toBe('vertical');
  });

  it('reports aria-rowcount over the full dataset when virtualized', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ name: `r${i}`, age: i }));
    const { container } = R(
      createElement(DataGrid, {
        columns,
        rows: many,
        rowKey,
        virtualization: { rowHeight: 40, viewportHeight: 200 },
      }),
    );
    const table = container.querySelector('[role=grid]') as HTMLElement;
    expect(table?.getAttribute('aria-rowcount')).toBe(String(many.length + 1));
  });
});

describe('DataGrid keyboard model — added contract', () => {
  it('keeps the roving-tabindex focus on re-render with identical props (idempotency)', () => {
    const { rerender } = R(
      createElement(DataGrid, { columns, rows, rowKey, onRowActivate: vi.fn() }),
    );
    const first = document.querySelector('tbody tr[tabindex="0"]') as HTMLElement;
    expect(first).toBeTruthy();
    expect(first?.textContent).toContain('Ada');
    // Re-rendering with the same props must not move the Tab stop to a different row.
    rerender(createElement(DataGrid, { columns, rows, rowKey, onRowActivate: vi.fn() }));
    const after = document.querySelector('tbody tr[tabindex="0"]') as HTMLElement;
    expect(after?.textContent).toContain('Ada');
    const allStops = Array.from(document.querySelectorAll('tbody tr')).filter(
      (r) => r.getAttribute('tabindex') === '0',
    );
    expect(allStops.length).toBe(1);
  });

  it('renders the error state without leaking permission or capability names (blocked-state safety)', () => {
    R(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        error: { title: 'Could not load', message: 'The data could not be displayed.' },
      }),
    );
    const body = document.body.textContent ?? '';
    expect(body).toContain('Could not load');
    expect(body).not.toMatch(/permission|forbidden|denied|capability|scope|403|401/i);
  });

  it('lets a tenant override every customer-visible label via the labels prop (ch. 57)', () => {
    R(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        columnVisibility: { name: true, age: true },
        onColumnVisibilityChange: vi.fn(),
        labels: { columnsMenu: 'Spalten', selectRow: 'Zeile {row}' },
      }),
    );
    const summary = document.querySelector('.ottili-data-grid__columns-menu summary');
    expect(summary?.textContent ?? '').toContain('Spalten');
  });
});

describe('DataGrid keyboard model — hostile input & tenant isolation', () => {
  it('keeps exactly one tab stop when rows contain null/undefined cells', () => {
    const sparse = [
      { name: 'Ada', age: 36 },
      { name: null, age: undefined },
      { name: 'Grace', age: 85 },
    ];
    const { container } = R(
      createElement(DataGrid, { columns, rows: sparse, rowKey, onRowActivate: vi.fn() }),
    );
    const stops = Array.from(container.querySelectorAll('tbody tr')).filter(
      (r) => r.getAttribute('tabindex') === '0',
    );
    expect(stops.length).toBe(1);
    expect(container.querySelectorAll('tbody tr').length).toBe(3);
  });

  it('does not leak one tenant selection state into another tenant render', () => {
    const { container, rerender } = R(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        selectedKeys: ['Ada'],
        onSelectionChange: vi.fn(),
      }),
    );
    expect(container.querySelector('tbody tr')?.getAttribute('aria-selected')).toBe('true');
    rerender(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        selectedKeys: [],
        onSelectionChange: vi.fn(),
      }),
    );
    expect(container.querySelector('tbody tr')?.getAttribute('aria-selected')).toBe('false');
    const leaked = Array.from(container.querySelectorAll('tbody tr')).filter(
      (r) => r.getAttribute('aria-selected') === 'true',
    );
    expect(leaked.length).toBe(0);
  });

  it('ArrowDown moves the roving tab stop to the next row and the last row does not wrap', () => {
    const onRowActivate = vi.fn();
    const { container } = R(
      createElement(DataGrid, { columns, rows, rowKey, onRowActivate }),
    );
    const list = container.querySelectorAll('tbody tr');
    expect(list[0].getAttribute('tabindex')).toBe('0');
    // ArrowDown on the *focused* row moves the stop down; the grid does not wrap.
    fireEvent.keyDown(list[0], { key: 'ArrowDown' });
    expect(list[1].getAttribute('tabindex')).toBe('0');
    expect(list[0].getAttribute('tabindex')).toBe('-1');
    fireEvent.keyDown(list[1], { key: 'ArrowDown' });
    expect(list[2].getAttribute('tabindex')).toBe('0');
    expect(list[1].getAttribute('tabindex')).toBe('-1');
    // ArrowDown on the last row is a no-op — no wrap, no activation.
    fireEvent.keyDown(list[2], { key: 'ArrowDown' });
    expect(list[2].getAttribute('tabindex')).toBe('0');
    expect(onRowActivate).not.toHaveBeenCalled();
  });

  it('Enter activates the focused row exactly once (idempotent)', () => {
    const onRowActivate = vi.fn();
    const { container } = R(
      createElement(DataGrid, { columns, rows, rowKey, onRowActivate }),
    );
    const first = container.querySelector('tbody tr') as HTMLElement;
    fireEvent.keyDown(first, { key: 'Enter' });
    expect(onRowActivate).toHaveBeenCalledTimes(1);
    expect(onRowActivate).toHaveBeenCalledWith(rows[0]);
    // A second Enter on the same focused row is a second, legitimate activation — what must
    // never happen is the same keypress firing the handler twice.
    fireEvent.keyDown(first, { key: 'Enter' });
    expect(onRowActivate).toHaveBeenCalledTimes(2);
  });

  it('resize separator keeps a stable tabIndex 0 across re-renders (idempotent)', () => {
    const { container, rerender } = R(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        columnState: {},
        onColumnStateChange: vi.fn(),
      }),
    );
    expect(container.querySelector('[role=separator]')?.getAttribute('tabindex')).toBe('0');
    rerender(
      createElement(DataGrid, {
        columns,
        rows,
        rowKey,
        columnState: {},
        onColumnStateChange: vi.fn(),
      }),
    );
    expect(container.querySelector('[role=separator]')?.getAttribute('tabindex')).toBe('0');
  });

  it('virtualization reports aria-rowindex over the full dataset, not the window', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({ name: `r${i}`, age: i }));
    const { container } = R(
      createElement(DataGrid, {
        columns,
        rows: many,
        rowKey,
        virtualization: { rowHeight: 40, viewportHeight: 200 },
      }),
    );
    const table = container.querySelector('[role=grid]') as HTMLElement;
    expect(table?.getAttribute('aria-rowcount')).toBe(String(many.length + 1));
    const firstRow = container.querySelector('tbody tr') as HTMLElement;
    expect(firstRow?.getAttribute('aria-rowindex')).toBe('2');
  });

  it('renders the grid without crashing on an empty row set', () => {
    R(createElement(DataGrid, { columns, rows: [], rowKey }));
    expect(document.querySelector('[role=grid]')).toBeTruthy();
    expect(document.querySelectorAll('tbody tr').length).toBe(0);
  });
});
