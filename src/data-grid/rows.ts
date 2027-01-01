'use client';
// @ottili/foundation-ui — subpath "./data-grid/rows"
//
// Row normalisation and pagination resolution.
//
// The grid renders `DataGridRow<T>` objects, not raw `T`s, because a row needs a stable key,
// an accessible name and a stable index independent of how the server chose to order the
// page. `defaultRowReader` is the zero-config path: it uses `rowKey` for the key and the
// row's own stringification for the accessible name, which is good enough for most domains
// and wrong enough everywhere else that a domain that cares passes its own reader.

import type {
  DataGridPaginationState,
  DataGridRow,
  DataGridRowReader,
} from './types.js';

/**
 * The default reader: key from `rowKey`, name from the first string-typed accessor it finds.
 *
 * It deliberately does not `JSON.stringify` the row — that produces a wall of braces that a
 * screen reader reads as data, not as a row. It picks the first human-readable value instead.
 */
export function defaultRowReader<T>(row: T, index: number, rowKey: (row: T) => string): DataGridRow<T> {
  const key = rowKey(row);
  const name = firstStringValue(row) ?? `Row ${index + 1}`;
  return { key, data: row, ariaLabel: name };
}

function firstStringValue(row: unknown): string | undefined {
  if (row === null || row === undefined) return undefined;
  if (typeof row === 'string') return row;
  if (typeof row === 'number' || typeof row === 'boolean') return String(row);
  if (Array.isArray(row)) {
    for (const item of row) {
      const v = firstStringValue(item);
      if (v !== undefined) return v;
    }
    return undefined;
  }
  if (typeof row === 'object') {
    for (const value of Object.values(row as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim().length > 0) return value;
    }
  }
  return undefined;
}

/**
 * Normalise a page of raw rows through a reader. The reader is called once per row, in page
 * order, so the index is the *visible* index — never the absolute dataset index.
 */
export function buildDataGridRows<T>(
  rows: readonly T[],
  rowKey: (row: T) => string,
  reader: DataGridRowReader<T> = (r, i) => defaultRowReader(r, i, rowKey),
): DataGridRow<T>[] {
  return rows.map((row, index) => reader(row, index));
}


/**
 * Resolve the pagination model the grid should present.
 *
 * `page` is 1-based because that is what a human types. Internally the grid asks the server
 * for `(page - 1) * pageSize` offset rows when offset pagination is in use, or for the page
 * after `cursor` when keyset pagination is in use — `resolveDataGridPage` does not care which,
 * it only reports what the UI should show.
 */
export function resolveDataGridPage(state: DataGridPaginationState): {
  readonly page: number;
  readonly pageSize: number;
  readonly totalCount: number;
  readonly totalPages: number;
  readonly start: number;
  readonly end: number;
  readonly hasNext: boolean;
  readonly hasPrevious: boolean;
} {
  const page = Math.max(1, Math.floor(state.page));
  const pageSize = Math.max(1, Math.floor(state.pageSize));
  const totalCount = Math.max(0, Math.floor(state.totalCount));
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const end = Math.min(start + pageSize, totalCount);
  return {
    page: safePage,
    pageSize,
    totalCount,
    totalPages,
    start,
    end,
    hasNext: safePage < totalPages,
    hasPrevious: safePage > 1,
  };
}
