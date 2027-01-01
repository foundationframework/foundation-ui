'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
//
// @ottili/foundation-ui — subpath "./data-grid"
//
// The virtualised data grid (PLT-W1-58). A rendering layer over `../grid-columns`: the column
// layout, pinning, resize and windowing maths live there and are unit-tested there. This
// package's job is the composition that makes a 100k-row grid usable — server-driven
// sort/filter with keyset cursors, stable selection across pages, inline editing, the ARIA
// grid keyboard model, clipboard, export, grouping and density — and the contract that says
// what is public and what is not.
//
// SSR-safe: no window/document at import time, no module-load side effects, tree-shakeable
// named exports, no global state. Everything reaches the DOM through hooks.

export {
  DataGrid,
  DEFAULT_DATA_GRID_LABELS,
  buildDataGridRows,
  defaultRowReader,
  keysetCursorToString,
  parseKeysetCursor,
  resolveDataGridPage,
  startDataGridLiveRegion,
  useDataGridLiveRegion,
} from './data-grid.js';
export type {
  DataGridBulkAction,
  DataGridColumn,
  DataGridLabels,
  DataGridPaginationState,
  DataGridSortDirection,
  DataGridProps,
  DataGridRow,
  DataGridSort,
  DataGridSortRequest,
  DataGridExportFormat,
  DataGridExportRequest,
  DataGridExportResult,
  DataGridInlineEdit,
  DataGridDensity,
  DataGridLiveRegionAnnouncement,
  DataGridLiveRegionHandle,
  DataGridColumnGroup,
  DataGridColumnPin,
  DataGridPersistedState,
  DataGridRestoreOutcome,
  DataGridAriaGridProps,
  DataGridHeaderCellProps,
  DataGridBodyCellProps,
  DataGridRowProps,
  DataGridToolbarProps,
  DataGridColumnMenuProps,
  DataGridEmptyStateProps,
  DataGridLoadingStateProps,
  DataGridErrorStateProps,
  DataGridExportMenuProps,
  DataGridDensitySwitcherProps,
} from './types.js';
export { DEFAULT_DATA_GRID_LABELS, resolveLabels } from './labels.js';
