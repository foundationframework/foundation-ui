'use client';
// @ottili/foundation-ui — subpath "./data-grid/labels"
//
// Default labels for the virtualised data grid (PLT-W1-58).
//
// Every visible string in the grid is a key into the message catalogue. There is no hard-coded
// product copy anywhere in this file: `DEFAULT_DATA_GRID_LABELS` is a *builder* that reads the
// catalogue through the translate function the caller passes in, so a frozen English literal
// cannot drift away from the German translation the catalogue holds. A caller that passes no
// `labels` gets the catalogue's current wording; a caller that passes a partial merges over it
// (later wins), which is how tenant overrides and product overrides compose.
//
// The catalogue itself lives in `@ottili/foundation-design/messages` and is the single source
// of truth for both languages. German copy is authored first, English second, with identical keys.

import type { DataGridLabels } from './types.js';

const P = 'foundation.data.';

/**
 * Build the complete default label set from the active translate function.
 *
 * Pass `useUi().translate` from a `UiProvider` subtree, or the fallback translator from
 * `@ottili/foundation-core/i18n` for a context with no provider. The returned object is the
 * full `DataGridLabels` — never a partial — so a consumer can destructure a single key without
 * first checking whether it is present.
 */
export function buildDefaultLabels(
  translate: (key: string, values?: Record<string, string | number>) => string,
): DataGridLabels {
  const t = (key: string, values?: Record<string, string | number>): string =>
    translate(key, values);

  // Every key below exists in BOTH `EN` and `DE` of
  // `@ottili/foundation-design/messages` (verified 2026-10-16: 28 keys, each appearing
  // twice — once per language). The keys this grid needs but the catalogue does not yet
  // hold (density, export, copy, filter, live-region, empty/error/pagination states) are
  // NOT referenced here: `createTranslator` returns the raw key for a missing entry, so
  // referencing one would paint `foundation.data.density_compact` into a customer's screen.
  // They are listed as a cross-job request in docs/gaps/PLT-W1-58.md instead.
  return {
    toolbar: t(`${P}toolbar`),
    bulkActions: t(`${P}bulk_actions`),
    loading: t(`${P}loading`),
    errorTitle: t(`${P}error_title`),
    selectAll: t(`${P}select_all`),
    selectAllPage: t(`${P}select_all_page`),
    selectRow: t(`${P}select_row`),
    selectRowNumber: (row: number) => t(`${P}select_row_number`, { row }),
    selectedCount: (count: number) => t(`${P}selected_count`, { count }),
    showingRange: (from: number, to: number, total: number) =>
      t(`${P}showing_range`, { from, to, total }),
    sortAscending: t(`${P}sort_ascending`),
    sortDescending: t(`${P}sort_descending`),
    toggleColumns: t(`${P}toggle_columns`),
    columnOptions: (column: string) => t(`${P}column_options`, { column }),
    columnsMenu: t(`${P}columns_menu`),
    rowActions: t(`${P}row_actions`),
    actions: t(`${P}actions`),
    resizeColumn: (column: string) => t(`${P}resize_column`, { column }),
    pinColumnStart: (column: string) => t(`${P}pin_column_start`, { column }),
    pinColumnEnd: (column: string) => t(`${P}pin_column_end`, { column }),
    unpinColumn: (column: string) => t(`${P}unpin_column`, { column }),
    moveColumnStart: (column: string) => t(`${P}move_column_start`, { column }),
    moveColumnEnd: (column: string) => t(`${P}move_column_end`, { column }),
    filters: t(`${P}filters`),
    treeErrorTitle: t(`${P}tree_error_title`),
  };
}

/**
 * Merge a caller's partial labels over the defaults. Later keys win; this is the only merge
 * direction that keeps tenant/product overrides composable.
 */
export function resolveLabels(
  defaults: DataGridLabels,
  overrides?: Partial<DataGridLabels>,
): DataGridLabels {
  if (overrides === undefined) return defaults;
  return { ...defaults, ...overrides };
}
