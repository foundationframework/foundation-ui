'use client';
// @ottili/foundation-ui — subpath "./data-grid"
//
// The virtualised data grid (PLT-W1-58). A rendering layer over `../grid-columns`: the column
// layout, pinning, resize and windowing maths live there and are unit-tested there. This
// module is the composition that makes a 100k-row grid usable — server-driven sort/filter with
// keyset cursors, stable selection across pages, inline editing, the ARIA grid keyboard model,
// clipboard, export, grouping and density — and the contract that says what is public.
//
// SSR-safe: no window/document at import time, no module-load side effects, tree-shakeable
// named exports, no global state. Everything reaches the DOM through hooks.

import { useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  MIN_TARGET_SIZE,
  computeVirtualWindow,
  focusableCellId,
  rovingTabIndex,
  targetSizeClass,
  type ColumnPin,
  type DataGridColumnState,
  type LayoutColumn,
  type RovingTabIndex,
  type ResolvedColumnLayout,
  type VirtualWindow,
} from '../grid-columns.js';
import { useUi } from '../theme.js';
import { buildDefaultLabels, resolveLabels } from './labels.js';
import {
  buildDataGridRows,
  defaultRowReader,
  resolveDataGridPage,
  type DataGridRowReader,
} from './rows.js';
import { useDataGridLiveRegion, type DataGridLiveRegionHandle } from './live-region.js';
import {
  keysetCursorToString,
  makeKeysetCursor,
  parseKeysetCursor,
  type DataGridKeysetCursor,
  type DataGridSort,
} from './cursors.js';
import type {
  DataGridBulkAction,
  DataGridDensity,
  DataGridExportFormat,
  DataGridExportRequest,
  DataGridExportResult,
  DataGridInlineEdit,
  DataGridLabels,
  DataGridPaginationState,
  DataGridProps,
  DataGridRow,
  DataGridSortDirection,
} from './types.js';

// ---------------------------------------------------------------------------
// Internal hook: stable selection set
// ---------------------------------------------------------------------------

/** A controlled selection set that stays stable across re-renders and page changes. */
function useSelection(keys?: readonly string[]): ReadonlySet<string> {
  return useSyncExternalStore(
    () => {},
    () => (keys ? new Set(keys) : new Set<string>()),
    () => (keys ? new Set(keys) : new Set<string>()),
  );
}

// ---------------------------------------------------------------------------
// Cursor helpers
// ---------------------------------------------------------------------------

/** Build a cursor from the last visible row of the current page and the active sort. */
export function cursorFromPage<T>(
  rows: readonly T[],
  sort: DataGridSort | null,
  rowKey: (row: T) => string,
): string | undefined {
  if (sort === null || rows.length === 0) return undefined;
  const last = rows[rows.length - 1] as Record<string, unknown>;
  const cursor = makeKeysetCursor(last, sort);
  return cursor ? keysetCursorToString(cursor) : undefined;
}

/** Decode a pagination cursor back into its keyset form for inspection/testing. */
export function cursorToKeyset(cursor?: string): DataGridKeysetCursor | undefined {
  if (!cursor) return undefined;
  try {
    return parseKeysetCursor(cursor);
  } catch {
    return undefined;
  }
}

/** The next page request the grid would issue for offset-style pagination. */
export function pageOffset(state: DataGridPaginationState): number {
  const page = resolveDataGridPage(state);
  return page.start;
}

// ---------------------------------------------------------------------------
// Internal hook: focus + roving tabindex
// ---------------------------------------------------------------------------

interface FocusState {
  rowKey: string | null;
  columnId: string | null;
}

/** Roving-tabindex focus manager for the grid body. */
function useGridFocus() {
  const [focus, setFocus] = useState<FocusState>({ rowKey: null, columnId: null });
  return {
    focus,
    setFocus,
    move: (direction: 'row' | 'column', cellIds: string[], current: string | null, rowCount: number, colCount: number) => {
      if (cellIds.length === 0) return;
      const result: RovingTabIndex = rovingTabIndex({
        focusedCellId: current ?? cellIds[0] ?? '',
        cellIds,
        direction,
        rowCount,
        colCount,
      });
      setFocus((prev) => {
        const parts = result.focusedCellId.split(':');
        return { rowKey: parts[0] ?? null, columnId: parts.slice(1).join(':') || prev.columnId };
      });
      return result;
    },
  };
}

// ---------------------------------------------------------------------------
// Column-state bridge
// ---------------------------------------------------------------------------

/**
 * The grid's public `DataGridColumnState` (order/widths/visibility/pins/groups) and the layout
 * package's `DataGridColumnState` (order/widths/pinned/hidden) are two different shapes on
 * purpose: the grid owns the user's mental model, the layout package owns the maths. This
 * adapter is the only place the two meet, so a change in either can be absorbed here without
 * rippling into the other.
 */
function toLayoutState(state: DataGridColumnState | undefined): DataGridColumnState | undefined {
  if (!state) return undefined;
  const pinned: Record<string, ColumnPin> = {};
  for (const [id, pin] of Object.entries(state.pins)) {
    pinned[id] = pin === false ? null : pin;
  }
  return {
    order: state.order.length ? state.order : undefined,
    widths: Object.keys(state.widths).length ? state.widths : undefined,
    pinned: Object.keys(pinned).length ? pinned : undefined,
    hidden: Object.keys(state.visibility).length
      ? Object.fromEntries(Object.entries(state.visibility).map(([k, v]) => [k, !v]))
      : undefined,
  };
}

// ---------------------------------------------------------------------------
// Internal hook: density
// ---------------------------------------------------------------------------

const DENSITIES: readonly DataGridDensity[] = ['compact', 'comfortable', 'spacious'];

function useDensity(initial?: DataGridDensity): [DataGridDensity, (d: DataGridDensity) => void] {
  const [density, setDensity] = useState<DataGridDensity>(initial ?? 'comfortable');
  return [density, setDensity];
}

// ---------------------------------------------------------------------------
// Internal hook: column menu
// ---------------------------------------------------------------------------

interface MenuState {
  open: boolean;
  columnId: string | null;
  anchor: { x: number; y: number } | null;
}

function useColumnMenu() {
  const [menu, setMenu] = useState<MenuState>({ open: false, columnId: null, anchor: null });
  return {
    menu,
    open: (columnId: string, e: { clientX: number; clientY: number }) =>
      setMenu({ open: true, columnId, anchor: { x: e.clientX, y: e.clientY } }),
    close: () => setMenu({ open: false, columnId: null, anchor: null }),
    toggle: (columnId: string, e: { clientX: number; clientY: number }) =>
      setMenu((prev) =>
        prev.columnId === columnId ? { open: false, columnId: null, anchor: null } : { open: true, columnId, anchor: { x: e.clientX, y: e.clientY } },
      ),
  };
}

// ---------------------------------------------------------------------------
// Internal hook: inline editing
// ---------------------------------------------------------------------------

interface EditState {
  position: { rowKey: string; columnId: string } | null;
  value: unknown;
  error: string | null;
  submitting: boolean;
}

function useInlineEdit() {
  const [edit, setEdit] = useState<EditState>({ position: null, value: undefined, error: null, submitting: false });
  return {
    edit,
    begin: (rowKey: string, columnId: string, value: unknown) =>
      setEdit({ position: { rowKey, columnId }, value, error: null, submitting: false }),
    cancel: () => setEdit((prev) => ({ ...prev, position: null, error: null, submitting: false })),
    setError: (error: string | null) => setEdit((prev) => ({ ...prev, error })),
    setSubmitting: (submitting: boolean) => setEdit((prev) => ({ ...prev, submitting })),
    setValue: (value: unknown) => setEdit((prev) => ({ ...prev, value })),
    clear: () => setEdit({ position: null, value: undefined, error: null, submitting: false }),
  };
}

// ---------------------------------------------------------------------------
// Internal hook: export menu
// ---------------------------------------------------------------------------

interface ExportMenuState {
  open: boolean;
  anchor: { x: number; y: number } | null;
}

function useExportMenu() {
  const [menu, setMenu] = useState<ExportMenuState>({ open: false, anchor: null });
  return {
    menu,
    open: (e: { clientX: number; clientY: number }) =>
      setMenu({ open: true, anchor: { x: e.clientX, y: e.clientY } }),
    close: () => setMenu({ open: false, anchor: null }),
  };
}

// ---------------------------------------------------------------------------
// Row height by density
// ---------------------------------------------------------------------------

function rowHeightFor(density: DataGridDensity): number {
  switch (density) {
    case 'compact':
      return 32;
    case 'spacious':
      return 56;
    default:
      return 44;
  }
}
