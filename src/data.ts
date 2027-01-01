'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./data"
//
// The data-dense components. The DataGrid and TreeGrid are the ones that matter.
//
// The DataGrid is ported from Foundation v1
// (packages/foundation/ui/src/data/DataGrid.tsx) as a *thin rendering layer* over
// `./grid-columns`: column order, width, pinning and the virtual window are computed by
// `applyColumnOrder`, `applyColumnPinning`, `resolveColumnLayout`, `computeVirtualWindow`
// and friends — the component renders their result and persists it as one serialisable
// `DataGridColumnState`, it does not reimplement any of the maths. Resize is a focusable
// `role="separator"` (WAI-ARIA resize pattern); reorder and pin are button controls AND
// have an Alt+arrow keyboard alternative (Blueprint ch. 56 requires every drag operation to
// keep a keyboard path). Virtualization reports `aria-rowcount`/`aria-rowindex` over the
// *whole* dataset, not the rendered window.
//
// The TreeGrid is ported from the same v1 module's Tree.tsx (the hierarchical branch
// pattern a tree-grid's row expansion uses) — collapsible branches with an arrow-key
// expand/collapse contract, plus the loading/empty/error states.
//
// What changed from the v1 sources: JSX rendered via React.createElement (this package's
// convention — no .tsx/JSX), the v1 `ott-*`/`ott-table` class names renamed to the
// package's `.ottili-*` prefix, pagination wired to this package's own `Pagination`
// (which gained an `onPageChange`), label defaults routed through the message catalogue
// (`foundation.data.*` in foundation-design/messages.ts) with overridable `DataGridLabels`
// (ch. 57: a product supplies its catalogue strings or passes its own), a screen-reader live
// region for the asynchronous loading state, and reorder given an additional Alt+arrow
// keyboard path.

import {
  cloneElement,
  createElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { Board, BoardCard } from '@ottili/foundation-design/board';
import {
  COLUMN_RESIZE_STEP,
  MAX_COLUMN_WIDTH,
  MIN_COLUMN_WIDTH,
  MIN_TARGET_SIZE,
  clampColumnWidth,
  computeVirtualWindow,
  focusableCellId,
  moveColumn,
  resolveColumnLayout,
  rovingTabIndex,
  targetSizeClass,
  type ColumnPin,
  type DataGridColumnState,
} from './grid-columns.js';
import type { FilterExpression, SortExpression } from '@ottili/foundation-contracts/saved-view';
import { applyFilter, applySort, type FieldReader, defaultFieldReader } from '@ottili/foundation-core/saved-view';
import { calendarMonth, monthName, shiftMonth } from './calendar.js';
import { createTranslator, formatDateTime, formatMoney, type Localization } from '@ottili/foundation-core/i18n';
import { EN } from '@ottili/foundation-design/messages';
import { Avatar, classNames as cx, Glyph, Heading, initialsOf, Skeleton, StatusPill, type StatusName } from './primitives.js';
import { Icon } from './icons.js';
import { useUi } from './theme.js';
import { EmptyState, ErrorState } from './feedback.js';
import { Pagination } from './navigation.js';
import type {
  WorkbookCellValue,
  WorkbookColumn,
  WorkbookSheet,
} from './office-workbook.js';

export const MODULE_ID = 'ottili.foundation.ui/data' as const;

export interface DataGridColumn<T> {
  readonly id: string;
  readonly header: ReactNode;
  readonly cell: (row: T) => ReactNode;
  readonly align?: 'start' | 'end';
  readonly width?: string;
  readonly sortable?: boolean;
}

export type DataGridSortDirection = 'asc' | 'desc';

export interface DataGridBulkAction {
  readonly id: string;
  readonly label: string;
  readonly onAction: (selectedKeys: readonly string[]) => void;
  /** Destructive actions get the danger treatment. */
  readonly tone?: 'default' | 'danger';
}

export interface DataGridPaginationState {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly onPageChange: (page: number) => void;
}

/**
 * Every customer-visible string the grid can render.
 *
 * English fallbacks so an uninstrumented caller still works, but ch. 57 forbids Foundation
 * being a second, uncontrolled text world: a German product must be able to override all of
 * them. `{count}`, `{column}` and `{row}` are substituted.
 */
export interface DataGridLabels {
  readonly columnsMenu: string;
  readonly toggleColumns: string;
  readonly bulkActions: string;
  /** `{count}` — rows currently selected. */
  readonly selectedCount: string;
  readonly selectAllOnPage: string;
  /** `{row}` — the row's key, so each checkbox has a distinct name. */
  readonly selectRow: string;
  readonly rowActions: string;
  /** `{column}` — resize handle for one column. */
  readonly resizeColumn: string;
  readonly moveColumnStart: string;
  readonly moveColumnEnd: string;
  readonly pinColumnStart: string;
  readonly pinColumnEnd: string;
  readonly unpinColumn: string;
  readonly columnOptions: string;
  readonly errorTitle: string;
}

const enDefaults = createTranslator(EN);
/**
 * The exported English fallback, derived from the catalogue (ch. 57) rather than a sibling
 * literal, so it can never drift from what the component renders with no UiProvider — the
 * live defaults come from `useUi().translate(...)` and this object is the single English
 * answer a consumer can spread as the base for their own overrides.
 */
export const DEFAULT_DATA_GRID_LABELS: DataGridLabels = {
  columnsMenu: enDefaults('foundation.data.columns_menu'),
  toggleColumns: enDefaults('foundation.data.toggle_columns'),
  bulkActions: enDefaults('foundation.data.bulk_actions'),
  selectedCount: enDefaults('foundation.data.selected_count'),
  selectAllOnPage: enDefaults('foundation.data.select_all_page'),
  selectRow: enDefaults('foundation.data.select_row_number'),
  rowActions: enDefaults('foundation.data.actions'),
  resizeColumn: enDefaults('foundation.data.resize_column'),
  moveColumnStart: enDefaults('foundation.data.move_column_start'),
  moveColumnEnd: enDefaults('foundation.data.move_column_end'),
  pinColumnStart: enDefaults('foundation.data.pin_column_start'),
  pinColumnEnd: enDefaults('foundation.data.pin_column_end'),
  unpinColumn: enDefaults('foundation.data.unpin_column'),
  columnOptions: enDefaults('foundation.data.column_options'),
  errorTitle: enDefaults('foundation.data.error_title'),
};

function fillLabel(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => values[key] ?? '');
}

/**
 * The props that make the grid's scroll region reachable from a keyboard.
 *
 * ch. 56 requires that a table too wide for the viewport switch to horizontal scroll rather than
 * silently dropping columns, and `styles.css` gives `.ottili-data-grid__scroll` the `overflow`
 * that makes that true. A scrollbar is a pointer affordance: a keyboard user who cannot focus the
 * region has no way to pan it, so every column to the right of the fold is unreachable however
 * well the sighted layout works. That is WCAG 2.2 AA SC 2.1.1 (Keyboard), and axe reports it as
 * `scrollable-region-focusable` — but only when the region actually clips, which is why it hides
 * on a wide viewport and appears the moment a grid is narrow enough to scroll.
 *
 * The focusable scroll region is the documented remedy (GOV.UK's table container and Carbon's
 * `DataTable` both ship it), and `role="region"` is what lets a screen reader announce what just
 * took focus: without it the reader says only "group". The name is the table's own caption, so
 * the region and the table can never be named differently.
 */
const SCROLL_REGION_PROPS = (captionId: string) =>
  ({
    tabIndex: 0,
    role: 'region',
    'aria-labelledby': captionId,
  }) as const;

export interface DataGridProps<T> {
  readonly columns: readonly DataGridColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly caption: string;
  /** Hides the caption visually; it still names the grid for assistive technology. */
  readonly captionHidden?: boolean;
  readonly loading?: boolean;
  /** `title` defaults to `labels.errorTitle`, overridable per ch. 57. */
  readonly error?: { readonly title?: string; readonly message: string; readonly onRetry?: () => void } | null;
  readonly empty?: { readonly title: string; readonly description?: string; readonly action?: ReactNode };

  /**
   * Controlled sort. The caller decides whether that means a client-side re-sort or a
   * server-side refetch — DataGrid only renders the current sort state and reports the
   * requested change.
   */
  readonly sort?: { readonly columnId: string; readonly direction: DataGridSortDirection } | null;
  readonly onSortChange?: (columnId: string, direction: DataGridSortDirection) => void;

  /** Controlled column visibility. Omit to show every column with no toggle menu. */
  readonly columnVisibility?: Readonly<Record<string, boolean>>;
  readonly onColumnVisibilityChange?: (columnId: string, visible: boolean) => void;

  /** Controlled selection. Omit to disable selection entirely (no checkbox column). */
  readonly selectedKeys?: readonly string[];
  readonly onSelectionChange?: (keys: readonly string[]) => void;
  /** Rendered as a bar above the grid once at least one row is selected. */
  readonly bulkActions?: readonly DataGridBulkAction[];

  /** Controlled, page-based pagination. Omit to render every row with no pager. */
  readonly pagination?: DataGridPaginationState;

  readonly onRowActivate?: (row: T) => void;
  /**
   * Rendered in a trailing actions column, e.g. a row menu.
   *
   * Returned once per row from a single factory, so any `id` inside the returned element is
   * emitted N times — see `scopeRowActionId`, which namespaces it rather than trusting every
   * consumer to remember to.
   */
  readonly rowActions?: (row: T) => ReactNode;

  /** Keeps the header pinned while the body scrolls. */
  readonly stickyHeader?: boolean;

  /**
   * Controlled column order, widths and pinning.
   *
   * One serialisable object rather than three props, because it is persisted as a unit: a
   * product stores it in Foundation preferences and hands it back, and a resized column
   * survives a reload. Omitted, the grid renders declared order at natural width and shows no
   * resize or pin controls — there is nowhere to put the result, so offering the affordance
   * would be a lie.
   */
  readonly columnState?: DataGridColumnState;
  readonly onColumnStateChange?: (next: DataGridColumnState) => void;

  /**
   * Renders only the rows near the viewport.
   *
   * Off by default: virtualization costs a fixed row height and a scroll container, which a
   * 20-row table should not pay. Turn it on for the thousands-of-rows case it exists for.
   * The windowing maths live in `grid-columns.computeVirtualWindow`.
   */
  readonly virtualization?: {
    /** Uniform row height in pixels. Required — windowing cannot measure rows it has not rendered. */
    readonly rowHeight: number;
    /** Scroll viewport height in pixels. */
    readonly viewportHeight: number;
    /** Rows rendered beyond the viewport, so scrolling does not flash blank. Defaults to 6. */
    readonly overscan?: number;
  };

  readonly labels?: Partial<DataGridLabels>;
  readonly className?: string;
}

/**
 * Namespace an id a row action brought with it, so the same menu is not mounted once per row.
 *
 * The defect this exists for is not cosmetic. `openOverlay` resolves the popup with
 * `document.getElementById` and `controllerFor` finds the trigger with
 * `document.querySelector('[data-ottili-controls="..."]')`, so with one id shared by every
 * row's menu both lookups return the *first* row's pair: right-clicking row 12 opened row 1's
 * menu somewhere else on the page, set `aria-expanded` on row 1's trigger, and moved focus into
 * a menu belonging to a row the user never touched. A keyboard user pressing Shift+F10 got a
 * menu for the wrong record — WCAG 4.1.1, and far worse than a duplicated attribute.
 *
 * Only an id that is already there is namespaced. The function never invents one, because a
 * component that silently gained an `id` it never asked for would be a new way to collide; a
 * consumer that wants per-row wiring uses the prefix it was given.
 */
function scopeRowActionId(node: ReactNode, prefix: string): ReactNode {
  if (!isValidElement(node)) return node;
  const id = (node.props as { readonly id?: unknown }).id;
  if (typeof id !== 'string' || id.length === 0) return node;
  return cloneElement(node, { id: `${prefix}-${id}` } as never);
}

export function DataGrid<T extends object>(props: DataGridProps<T>): ReactElement {
  const {
    columns,
    rows,
    rowKey,
    caption,
    captionHidden = true,
    loading = false,
    error = null,
    empty,
    sort = null,
    onSortChange,
    columnVisibility,
    onColumnVisibilityChange,
    selectedKeys,
    onSelectionChange,
    bulkActions,
    pagination,
    onRowActivate,
    rowActions,
    stickyHeader = true,
    columnState,
    onColumnStateChange,
    virtualization,
    labels,
    className,
  } = props;
  const { translate } = useUi();
  /*
   * Defaults come from the catalogue (ch. 57) so a grid renders translated strings with no
   * product needing to pass a label; an explicit `labels` entry then overrides one key. This
   * mirrors how `states.ts` routes its presentation copy through `translate`, rather than
   * hardcoding English beside the component.
   */
  const text: DataGridLabels = {
    columnsMenu: translate('foundation.data.columns_menu'),
    toggleColumns: translate('foundation.data.toggle_columns'),
    bulkActions: translate('foundation.data.bulk_actions'),
    selectedCount: translate('foundation.data.selected_count'),
    selectAllOnPage: translate('foundation.data.select_all_page'),
    selectRow: translate('foundation.data.select_row_number'),
    rowActions: translate('foundation.data.actions'),
    resizeColumn: translate('foundation.data.resize_column'),
    moveColumnStart: translate('foundation.data.move_column_start'),
    moveColumnEnd: translate('foundation.data.move_column_end'),
    pinColumnStart: translate('foundation.data.pin_column_start'),
    pinColumnEnd: translate('foundation.data.pin_column_end'),
    unpinColumn: translate('foundation.data.unpin_column'),
    columnOptions: translate('foundation.data.column_options'),
    errorTitle: translate('foundation.data.error_title'),
    ...labels,
  };

  /*
   * `columnVisibility` predates `columnState.hidden` and both are supported: existing callers
   * keep working, and a caller adopting column state does not have to migrate visibility at the
   * same time. `columnVisibility` wins where they disagree, because it is the more specific prop.
   */
  const effectiveState = useMemo<DataGridColumnState | undefined>(() => {
    if (!columnState && !columnVisibility) return undefined;
    const hidden: Record<string, boolean> = { ...(columnState?.hidden ?? {}) };
    if (columnVisibility) {
      for (const [id, visible] of Object.entries(columnVisibility)) hidden[id] = visible === false;
    }
    return { ...columnState, hidden };
  }, [columnState, columnVisibility]);

  const layout = useMemo(() => resolveColumnLayout(columns, effectiveState), [columns, effectiveState]);
  const visibleColumns = layout.columns;

  // The scroll region's name. The caption already says what this grid is — it is the table's
  // accessible name, and hiding it visually does not remove it from the accessibility tree — so
  // the region is named by that same element rather than by a second string that could drift
  // away from it. `useId` is the repo's hydration-safe id source (see `WorkbookColumnFilter`).
  const captionId = `${useId().replace(/[:]/g, '')}-caption`;

  const columnsAdjustable = columnState !== undefined && onColumnStateChange !== undefined;

  // Roving-tabindex state for keyboard navigation within the grid body. Only one row is a Tab stop at a time.
  const [focusedRowKey, setFocusedRowKey] = useState<string | null>(null);
  const focusRow = useCallback((key: string) => { setFocusedRowKey(key); }, []);

  /*
   * Local mirror of the controlled `sort` prop.
   *
   * `aria-sort` is a live region: it must reflect what the user *sees*, which on a click is the
   * new direction immediately, before the caller's `onSortChange` has re-rendered the rows. The
   * prop stays the source of truth for what the server/caller has actually applied; the local
   * copy is what the header advertises. They reconcile when the prop arrives.
   */
  const [localSort, setLocalSort] = useState(sort);
  useEffect(() => { setLocalSort(sort); }, [sort]);

  const emitState = useCallback(
    (patch: Partial<DataGridColumnState>) => {
      onColumnStateChange?.({ ...columnState, ...patch });
    },
    [columnState, onColumnStateChange],
  );

  const setColumnWidth = useCallback(
    (columnId: string, width: number) => {
      emitState({ widths: { ...(columnState?.widths ?? {}), [columnId]: clampColumnWidth(width) } });
    },
    [columnState?.widths, emitState],
  );

  const nudgeColumn = useCallback(
    (columnId: string, delta: number) => {
      // Reorder against the full declared order, not the visible slice, so moving a column
      // while another is hidden does not drop the hidden one from the persisted order.
      const base = columnState?.order?.length ? columnState.order : columns.map((column) => column.id);
      emitState({ order: moveColumn(base, columnId, delta) });
    },
    [columnState?.order, columns, emitState],
  );

  const setColumnPin = useCallback(
    (columnId: string, pin: ColumnPin) => {
      emitState({ pinned: { ...(columnState?.pinned ?? {}), [columnId]: pin } });
    },
    [columnState?.pinned, emitState],
  );

  /*
   * Pointer resize.
   *
   * Pointer events rather than mouse events so a touch or pen drag works too, and pointer
   * capture so the drag survives the cursor leaving the 4px handle — without it a fast drag
   * stops the moment the pointer outruns the element.
   */
  const resizeRef = useRef<{ columnId: string; startX: number; startWidth: number } | null>(null);

  const onResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLSpanElement>, columnId: string, currentWidth: number) => {
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      resizeRef.current = { columnId, startX: event.clientX, startWidth: currentWidth };
    },
    [],
  );

  const onResizePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLSpanElement>) => {
      const active = resizeRef.current;
      if (!active) return;
      setColumnWidth(active.columnId, active.startWidth + (event.clientX - active.startX));
    },
    [setColumnWidth],
  );

  const endResize = useCallback((event: ReactPointerEvent<HTMLSpanElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resizeRef.current = null;
  }, []);

  const onResizeKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLSpanElement>, columnId: string, currentWidth: number) => {
      // Arrow keys are the whole reason resize is reachable without a mouse. The plain arrows
      // implement the WAI-ARIA `separator` resize contract; Alt+arrows are the same resize as
      // ch.56's drag-alternative-with-modifier, landing at the same step.
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setColumnWidth(columnId, currentWidth - COLUMN_RESIZE_STEP);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setColumnWidth(columnId, currentWidth + COLUMN_RESIZE_STEP);
      } else if (event.key === 'Home') {
        event.preventDefault();
        setColumnWidth(columnId, MIN_COLUMN_WIDTH);
      } else if (event.key === 'End') {
        event.preventDefault();
        setColumnWidth(columnId, MAX_COLUMN_WIDTH);
      }
    },
    [setColumnWidth],
  );

  /*
   * Keyboard reorder (ch. 56 drag alternative).
   *
   * Alt+ArrowLeft/ArrowRight on a column header controls group moves the column, so a keyboard
   * user gets reorder as a drag alternative without reaching for the move buttons.
   */
  const onColumnControlsKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLSpanElement>, columnId: string) => {
      if (!event.altKey) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        nudgeColumn(columnId, -1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        nudgeColumn(columnId, 1);
      }
    },
    [nudgeColumn],
  );

  /*
   * Virtualization.
   *
   * The scroll position is state rather than a ref because the rendered window derives from it.
   * `rows` is the caller's current page; virtualization windows *within* it, so it composes with
   * pagination rather than replacing it.
   */
  const [scrollTop, setScrollTop] = useState(0);
  const virtualWindow = useMemo(
    () =>
      virtualization
        ? computeVirtualWindow({
            rowCount: rows.length,
            rowHeight: virtualization.rowHeight,
            viewportHeight: virtualization.viewportHeight,
            scrollTop,
            ...(virtualization.overscan !== undefined ? { overscan: virtualization.overscan } : {}),
          })
        : null,
    [virtualization, rows.length, scrollTop],
  );

  // A shorter page must not leave the view scrolled past the end with nothing rendered.
  useEffect(() => {
    if (!virtualization) return;
    const maxScroll = Math.max(
      0,
      rows.length * virtualization.rowHeight - virtualization.viewportHeight,
    );
    setScrollTop((current) => (current > maxScroll ? maxScroll : current));
  }, [rows.length, virtualization]);

  const renderedRows = virtualWindow
    ? rows.slice(virtualWindow.startIndex, virtualWindow.endIndex + 1)
    : rows;

  // When the grid is keyboard-navigable, the first rendered row is the default Tab stop so
  // focus lands inside the widget on first Tab rather than on nothing at all.
  useEffect(() => {
    if (onRowActivate === undefined) return;
    if (focusedRowKey !== null) return;
    const firstRow = renderedRows[0];
    if (!firstRow) return;
    setFocusedRowKey(rowKey(firstRow));
  }, [onRowActivate, renderedRows, rowKey, focusedRowKey]);

  const selectable = selectedKeys !== undefined && onSelectionChange !== undefined;
  const pageRowKeys = useMemo(() => rows.map(rowKey), [rows, rowKey]);
  const selectedOnPage = useMemo(
    () => (selectedKeys ? pageRowKeys.filter((key) => selectedKeys.includes(key)) : []),
    [pageRowKeys, selectedKeys],
  );
  const allOnPageSelected =
    selectable && pageRowKeys.length > 0 && selectedOnPage.length === pageRowKeys.length;
  const someOnPageSelected = selectable && selectedOnPage.length > 0 && !allOnPageSelected;

  if (error) {
    return createElement(
      ErrorState,
      {
        title: error.title ?? text.errorTitle,
        description: error.message,
        ...(error.onRetry === undefined ? {} : { onRetry: error.onRetry }),
      },
    );
  }

  if (!loading && rows.length === 0 && empty) {
    return createElement(
      EmptyState,
      {
        title: empty.title,
        ...(empty.description === undefined ? {} : { description: empty.description }),
        ...(empty.action === undefined ? {} : { action: empty.action }),
      },
    );
  }

  function toggleRow(key: string, checked: boolean): void {
    if (!selectedKeys || !onSelectionChange) return;
    onSelectionChange(checked ? [...selectedKeys, key] : selectedKeys.filter((k) => k !== key));
  }

  function toggleAllOnPage(checked: boolean): void {
    if (!selectedKeys || !onSelectionChange) return;
    if (checked) {
      const merged = new Set([...selectedKeys, ...pageRowKeys]);
      onSelectionChange([...merged]);
    } else {
      onSelectionChange(selectedKeys.filter((key) => !pageRowKeys.includes(key)));
    }
  }

  /*
   * Header cells.
   */
  const selectColHeader =
    selectable === false
      ? null
      : createElement(
          'th',
          { key: '__select__', scope: 'col', className: 'ottili-data-grid__select-col' },
          createElement('input', {
            type: 'checkbox',
            'aria-label': text.selectAllOnPage,
            checked: allOnPageSelected,
            ref: (node) => {
              if (node) node.indeterminate = someOnPageSelected;
            },
            onChange: (event) => toggleAllOnPage(event.target.checked),
          }),
        );

  const columnHeaderCells = visibleColumns.map((column, columnIndex) => {
    const sorted = localSort?.columnId === column.id ? localSort.direction : null;
    const pin = columnState?.pinned?.[column.id] ?? null;
    const storedWidth = columnState?.widths?.[column.id];
    const headerLabel = typeof column.header === 'string' ? column.header : column.id;

    const pinStyle =
      pin === 'start'
        ? { position: 'sticky' as const, insetInlineStart: layout.startOffsets[column.id] ?? 0, zIndex: 3 }
        : pin === 'end'
          ? { position: 'sticky' as const, insetInlineEnd: layout.endOffsets[column.id] ?? 0, zIndex: 3 }
          : undefined;

    const widthStyle =
      storedWidth !== undefined
        ? { width: `${storedWidth}px` }
        : column.width !== undefined
          ? { width: column.width }
          : undefined;

    const sortButton =
      column.sortable
        ? createElement(
            'button',
            {
              type: 'button',
              tabIndex: 0,
              className: targetSizeClass('ottili-table__sort'),
              style: { minHeight: `${MIN_TARGET_SIZE}px`, minWidth: `${MIN_TARGET_SIZE}px` },
              onClick: () => {
                const next: DataGridSortDirection = sorted === 'asc' ? 'desc' : 'asc';
                setLocalSort({ columnId: column.id, direction: next });
                onSortChange?.(column.id, next);
              },
            },
            column.header,
            createElement(
              'span',
              { className: 'ottili-table__sort-glyph', 'aria-hidden': 'true' },
              createElement(Icon, {
                name: sorted === 'asc' ? 'sort-asc' : sorted === 'desc' ? 'sort-desc' : 'chevrons-up-down',
                size: 14,
              }),
            ),
          )
        : column.header;

    const controls =
      columnsAdjustable === false
        ? null
        : createElement(
            'span',
            {
              className: 'ottili-data-grid__column-controls',
              role: 'group',
              'aria-label': fillLabel(text.columnOptions, { column: headerLabel }),
              onKeyDown: (event) => onColumnControlsKeyDown(event, column.id),
              'data-column-controls': column.id,
            },
            createElement(
              'button',
            {
                type: 'button',
              className: 'ottili-data-grid__column-move',
              'aria-label': fillLabel(text.moveColumnStart, { column: headerLabel }),
              disabled: columnIndex === 0,
              onClick: () => nudgeColumn(column.id, -1),
              },
              createElement('span', { 'aria-hidden': 'true' }, '\u2039'),
            ),
            createElement(
              'button',
              {
                type: 'button',
                className: 'ottili-data-grid__column-pin',
                'aria-pressed': pin !== null ? 'true' : 'false',
                'aria-label': fillLabel(
                  pin === null
                    ? text.pinColumnStart
                    : pin === 'start'
                      ? text.pinColumnEnd
                      : text.unpinColumn,
                  { column: headerLabel },
                ),
                onClick: () =>
                  setColumnPin(
                    column.id,
                    pin === null ? 'start' : pin === 'start' ? 'end' : null,
                  ),
              },
              createElement(
                'span',
                { 'aria-hidden': 'true' },
                pin === null ? '\u21E4' : pin === 'start' ? '\u2194' : '\u21E5',
              ),
            ),
            createElement(
              'button',
            {
                type: 'button',
              className: 'ottili-data-grid__column-move',
              'aria-label': fillLabel(text.moveColumnEnd, { column: headerLabel }),
              disabled: columnIndex === visibleColumns.length - 1,
              onClick: () => nudgeColumn(column.id, 1),
              },
              createElement('span', { 'aria-hidden': 'true' }, '\u203A'),
            ),
          );

    const resize =
      columnsAdjustable === false
        ? null
        : createElement('span', {
            className: 'ottili-data-grid__resize',
            role: 'separator',
            tabIndex: 0,
            'aria-orientation': 'vertical',
            'aria-label': fillLabel(text.resizeColumn, { column: headerLabel }),
            'aria-valuenow': storedWidth ?? MIN_COLUMN_WIDTH,
            'aria-valuemin': MIN_COLUMN_WIDTH,
            'aria-valuemax': MAX_COLUMN_WIDTH,
            onPointerDown: (event) => onResizePointerDown(event, column.id, storedWidth ?? MIN_COLUMN_WIDTH),
            onPointerMove: onResizePointerMove,
            onPointerUp: endResize,
            onPointerCancel: endResize,
            onKeyDown: (event) => onResizeKeyDown(event, column.id, storedWidth ?? MIN_COLUMN_WIDTH),
          });

    return createElement(
      'th',
      {
        key: column.id,
        scope: 'col',
        style: { ...(widthStyle ?? {}), ...(pinStyle ?? {}) },
        'data-column': column.id,
        'data-align': column.align ?? 'start',
        ...(pin !== null ? { 'data-pinned': pin } : {}),
        'aria-sort':
          sorted === null
            ? undefined
            : sorted === 'asc'
              ? 'ascending'
              : 'descending',
      },
      createElement(
        'span',
        { className: 'ottili-data-grid__header-inner' },
        sortButton,
        controls,
      ),
      resize,
    );
  });

  const actionsHeader =
    rowActions === undefined
      ? null
      : createElement(
          'th',
          { key: '__actions__', scope: 'col', className: 'ottili-table__actions-head' },
          createElement('span', { className: 'ottili-visually-hidden' }, text.rowActions),
        );

  const headerCells: ReactNode[] = [selectColHeader, ...columnHeaderCells, actionsHeader];

  /*
   * Body cells.
   */
  const topSpacer =
    virtualWindow !== null && virtualWindow.paddingTop > 0
      ? createElement('tr', {
          key: '__pad-top__',
          'aria-hidden': 'true',
          style: { height: `${virtualWindow.paddingTop}px` },
        })
      : null;

  const dataCells: ReactNode[] =
    loading === true
      ? Array.from({ length: 5 }, (_, index) =>
          createElement(
            'tr',
            { key: `skeleton-${index}`, className: 'ottili-table__row', 'aria-hidden': 'true' },
            selectable
              ? createElement('td', { key: '__sk-select__' }, createElement(Skeleton, { variant: 'row', lines: 1 }))
              : null,
            ...visibleColumns.map((column) =>
              createElement('td', { key: column.id }, createElement(Skeleton, { variant: 'text', lines: 1 })),
            ),
            rowActions !== undefined ? createElement('td', { key: '__sk-actions__' }) : null,
          ),
        )
      : renderedRows.map((row, windowIndex) => {
          const key = rowKey(row);
          const absoluteIndex = (virtualWindow?.startIndex ?? 0) + windowIndex;
          const selected = selectedKeys?.includes(key) ?? false;
          const rowInteractive =
            onRowActivate !== undefined
              ? {
                  tabIndex: focusedRowKey === key ? 0 : -1,
                  onClick: () => {
                    setFocusedRowKey(key);
                    onRowActivate(row);
                  },
                  onKeyDown: (event: ReactKeyboardEvent<HTMLTableRowElement>) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setFocusedRowKey(key);
                      onRowActivate(row);
                    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                      event.preventDefault();
                      const list = renderedRows;
                      const idx = list.findIndex((r) => rowKey(r) === key);
                      const next = list[idx + (event.key === 'ArrowDown' ? 1 : -1)];
                      if (next) {
                        const nextKey = rowKey(next);
                        setFocusedRowKey(nextKey);
                        focusRow(nextKey);
                      }
                    }
                  },
                }
              : {};
          return createElement(
            'tr',
            {
              key,
              className: 'ottili-table__row',
              'aria-rowindex': virtualWindow ? absoluteIndex + 2 : undefined,
              style: virtualization !== undefined ? { height: `${virtualization.rowHeight}px` } : undefined,
              ...(selected ? { 'data-selected': '' } : {}),
              ...(selectable ? { 'aria-selected': selected ? 'true' : 'false' } : {}),
              ...rowInteractive,
            },
            selectable
              ? createElement(
                  'td',
                  {
                    key: '__cell-select__',
                    onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(),
                  },
                  createElement('input', {
                    type: 'checkbox',
                    'aria-label': fillLabel(text.selectRow, { row: key }),
                    checked: selected,
                    onChange: (event: { currentTarget: HTMLInputElement }) =>
                      toggleRow(key, event.currentTarget.checked),
                  }),
                )
              : null,
            ...visibleColumns.map((column) => {
              const cellPin = columnState?.pinned?.[column.id] ?? null;
              const cellStyle =
                cellPin === 'start'
                  ? { position: 'sticky' as const, insetInlineStart: layout.startOffsets[column.id] ?? 0 }
                  : cellPin === 'end'
                    ? { position: 'sticky' as const, insetInlineEnd: layout.endOffsets[column.id] ?? 0 }
                    : undefined;
              return createElement(
                'td',
                {
                  key: column.id,
                  'data-column': column.id,
                  'data-align': column.align ?? 'start',
                  ...(cellPin !== null ? { 'data-pinned': cellPin } : {}),
                  ...(cellStyle !== undefined ? { style: cellStyle } : {}),
                },
                column.cell(row),
              );
            }),
            rowActions !== undefined
              ? createElement(
                  'td',
                  {
                    key: '__cell-actions__',
                    onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(),
                  },
                  scopeRowActionId(rowActions(row), `${captionId}-row-${key}`),
                )
              : null,
          );
        });

  const bottomSpacer =
    virtualWindow !== null && virtualWindow.paddingBottom > 0
      ? createElement('tr', {
          key: '__pad-bottom__',
          'aria-hidden': 'true',
          style: { height: `${virtualWindow.paddingBottom}px` },
        })
      : null;

  const bodyCells: ReactNode[] = [topSpacer, ...dataCells, bottomSpacer];

  const rootClass = cx('ottili-data-grid', className !== undefined ? className : undefined);

  const showColumnsMenu = columnVisibility !== undefined && onColumnVisibilityChange !== undefined;
  const showBulkBar =
    selectable &&
    selectedKeys !== undefined &&
    selectedKeys.length > 0 &&
    bulkActions !== undefined &&
    bulkActions.length > 0;

  const toolbar =
    showColumnsMenu || showBulkBar
      ? createElement(
          'div',
          { className: 'ottili-data-grid__toolbar' },
          showBulkBar
            ? createElement(
                'div',
                {
                  className: 'ottili-data-grid__bulk-bar',
                  role: 'toolbar',
                  'aria-label': text.bulkActions,
                },
                createElement(
                  'span',
                  { className: 'ottili-data-grid__bulk-count' },
                  fillLabel(text.selectedCount, { count: String(selectedKeys?.length ?? 0) }),
                ),
                ...(bulkActions ?? []).map((action) =>
                  createElement(
                    'button',
                    {
                      key: action.id,
                      type: 'button',
                      className:
                        action.tone === 'danger'
                          ? 'ottili-button ottili-button--danger ottili-button--sm'
                          : 'ottili-button ottili-button--secondary ottili-button--sm',
                      onClick: () => action.onAction(selectedKeys ?? []),
                    },
                    action.label,
                  ),
                ),
              )
            : createElement('span', { className: 'ottili-data-grid__toolbar-spacer' }),
          showColumnsMenu && columnVisibility !== undefined && onColumnVisibilityChange
            ? createElement(
                'details',
                { className: 'ottili-data-grid__columns-menu' },
                createElement(
                  'summary',
                  { className: 'ottili-button ottili-button--ghost ottili-button--sm' },
                  text.columnsMenu,
                ),
                createElement(
                  'div',
                  {
                    className: 'ottili-data-grid__columns-list',
                    role: 'group',
                    'aria-label': text.toggleColumns,
                  },
                  ...columns.map((column) =>
                    createElement(
                      'label',
                      { key: column.id, className: 'ottili-data-grid__column-option' },
                      createElement('input', {
                        type: 'checkbox',
                        checked: columnVisibility[column.id] !== false,
                        onChange: (event) => onColumnVisibilityChange(column.id, event.target.checked),
                      }),
                      column.header,
                    ),
                  ),
                ),
              )
            : null,
        )
      : null;

  const scrollAttrs =
    virtualization !== undefined
      ? {
          className: cx('ottili-data-grid__scroll', 'ottili-data-grid__scroll--virtual'),
          ...SCROLL_REGION_PROPS(captionId),
          style: {
            maxBlockSize: `${virtualization.viewportHeight}px`,
            overflowY: 'auto' as const,
            overflowX: 'auto' as const,
          },
          onScroll: (event: { currentTarget: HTMLDivElement }) =>
            setScrollTop(event.currentTarget.scrollTop),
        }
      : { className: 'ottili-data-grid__scroll', ...SCROLL_REGION_PROPS(captionId) };

  const table = createElement(
    'table',
    {
      role: 'grid',
      className: cx('ottili-table', stickyHeader ? 'ottili-data-grid__table--sticky' : undefined),
      'aria-busy': loading ? 'true' : undefined,
      'aria-rowcount': virtualization ? rows.length + 1 : undefined,
    },
    createElement(
      'caption',
      {
        id: captionId,
        className: captionHidden ? 'ottili-visually-hidden' : 'ottili-table__caption',
      },
      caption,
    ),
    createElement('thead', null, createElement('tr', null, ...headerCells)),
    createElement('tbody', null, ...bodyCells),
  );

  return createElement(
    'div',
    { className: rootClass },
    toolbar,
    /*
     * Screen-reader announcement for the asynchronous loading state (ch. 56). The skeleton rows
     * are aria-hidden and the table is aria-busy, but neither tells a screen-reader *what* is
     * happening; a visually hidden live region carries the message so the change of state is
     * announced rather than silently ignoring the fetch. `role="status"`/polite, matching the
     * loading presentation the state family uses (states.ts).
     *
     * Rendered in EVERY state, with the text as the only thing that changes, and that is the
     * whole point: a live region announces a *change to its contents*, and one mounted in the
     * same commit that fills it is announced by nothing in NVDA, JAWS or VoiceOver. This region
     * used to be `loading ? <div role="status">…</div> : null`, so the grid announced nothing,
     * on every page, for every fetch. The pattern is the one `Kanban` and the workbook already
     * used; see `StateAnnouncer` in states.ts for the long form.
     */
    createElement(
      'div',
      {
        role: 'status',
        'aria-live': 'polite',
        'aria-atomic': 'true',
        className: 'ottili-visually-hidden',
      },
      loading ? translate('foundation.data.loading') : '',
    ),
    createElement('div', scrollAttrs, table),
    pagination !== undefined
      ? createElement(
          'div',
          { className: 'ottili-data-grid__footer' },
          createElement(Pagination, {
            page: pagination.page,
            pageCount: Math.max(1, Math.ceil(pagination.total / pagination.pageSize)),
            from: Math.max(1, pagination.page * pagination.pageSize + 1),
            to: Math.min(pagination.total, (pagination.page + 1) * pagination.pageSize),
            total: pagination.total,
            onPageChange: pagination.onPageChange,
          }),
        )
      : null,
  );
}


/**
 * A collapsible tree — the hierarchical branch pattern a tree-grid's row expansion uses.
 *
 * Ported from Foundation v1's data/Tree.tsx (see the module header for what changed). The
 * structure is nested so assistive technology can compute levels from the DOM, and it carries
 * the same loading/empty/error contract as the rest of the data family.
 */
export interface TreeGridNode {
  readonly id: string;
  readonly label: ReactNode;
  readonly children?: readonly TreeGridNode[];
  readonly disabled?: boolean;
}

export interface TreeGridProps {
  readonly nodes: readonly TreeGridNode[];
  readonly label: string;
  readonly onSelect?: (id: string) => void;
  readonly className?: string;
  readonly loading?: boolean;
  /** `title` defaults to an English fallback, overridable per ch. 57. */
  readonly error?: { readonly title?: string; readonly message: string; readonly onRetry?: () => void } | null;
  readonly empty?: { readonly title: string; readonly description?: string; readonly action?: ReactNode };
}

export function TreeGrid(props: TreeGridProps): ReactElement {
  const { nodes, label, onSelect, className, loading = false, error = null, empty } = props;
  const { translate } = useUi();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  if (error) {
    return createElement(
      ErrorState,
      {
        title: error.title ?? translate('foundation.data.tree_error_title'),
        description: error.message,
        ...(error.onRetry === undefined ? {} : { onRetry: error.onRetry }),
      },
    );
  }

  if (!loading && nodes.length === 0 && empty) {
    return createElement(
      EmptyState,
      {
        title: empty.title,
        ...(empty.description === undefined ? {} : { description: empty.description }),
        ...(empty.action === undefined ? {} : { action: empty.action }),
      },
    );
  }

  if (loading) {
    return createElement(
      'ul',
      {
        className: cx('ottili-treegrid', className !== undefined ? className : undefined),
        role: 'tree',
        'aria-label': label,
        'aria-busy': 'true',
      },
      ...Array.from({ length: 4 }, (_, index) =>
        createElement(
          'li',
          { key: `skeleton-${index}`, className: 'ottili-treegrid__branch', 'aria-hidden': 'true' },
          createElement(Skeleton, { variant: 'row' }),
        ),
      ),
    );
  }

  const toggle = (id: string): void => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>): void => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const target = event.target as HTMLElement;
      const id = target.getAttribute('data-id');
      if (!id) return;
      const hasChildren = target.getAttribute('data-has-children') === 'true';
      const isExpanded = expanded.has(id);
      if (event.key === 'ArrowRight' && hasChildren && !isExpanded) {
        event.preventDefault();
        toggle(id);
      } else if (event.key === 'ArrowLeft' && hasChildren && isExpanded) {
        event.preventDefault();
        toggle(id);
      }
    }
  };

  const renderBranch = (node: TreeGridNode, level: number): ReactElement => {
    const isExpanded = expanded.has(node.id);
    const hasChildren = node.children !== undefined && node.children.length > 0;
    return createElement(
      'li',
      {
        key: node.id,
        className: 'ottili-treegrid__branch',
        role: 'treeitem',
        ...(hasChildren ? { 'aria-expanded': isExpanded ? 'true' : 'false' } : {}),
        'aria-level': level,
      },
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-treegrid__row',
          'data-id': node.id,
          'data-has-children': hasChildren ? 'true' : 'false',
          onClick: () => {
            if (hasChildren) toggle(node.id);
            onSelect?.(node.id);
          },
          ...(node.disabled === true ? { disabled: true, 'aria-disabled': 'true' } : {}),
        },
        hasChildren
          ? createElement('span', { className: 'ottili-treegrid__chevron', 'aria-hidden': 'true' }, '\u25B8')
          : createElement('span', { 'aria-hidden': 'true' }, '\u00A0'),
        node.label,
      ),
      hasChildren && isExpanded
        ? createElement(
            'ul',
            { className: 'ottili-treegrid__children', role: 'group' },
            ...(node.children ?? []).map((child) => renderBranch(child, level + 1)),
          )
        : null,
    );
  };

  return createElement(
    'ul',
    {
      className: cx('ottili-treegrid', className !== undefined ? className : undefined),
      role: 'tree',
      'aria-label': label,
      onKeyDown,
    },
    ...nodes.map((node) => renderBranch(node, 1)),
  );
}

export function TableToolbar(props: {
  readonly labelKey?: string;
  readonly search?: ReactNode;
  readonly filters?: ReactNode;
  readonly actions?: ReactNode;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      className: 'ottili-grid__toolbar',
      role: 'toolbar',
      'aria-label': translate(props.labelKey ?? 'foundation.data.toolbar'),
    },
    props.search,
    props.filters,
    props.actions,
  );
}

export function FilterChips(props: {
  readonly chips: readonly { readonly id: string; readonly label: string }[];
  readonly onClearAllAction?: string;
}): ReactElement | null {
  const { translate } = useUi();
  if (props.chips.length === 0) return null;
  return createElement(
    'div',
    {
      className: 'ottili-filter-chips',
      role: 'group',
      'aria-label': translate('foundation.data.filters'),
    },
    ...props.chips.map((chip) =>
      createElement(
        'span',
        { key: chip.id, className: 'ottili-chip' },
        createElement('span', { className: 'ottili-chip__label' }, chip.label),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-chip__remove',
            'aria-label': `${translate('foundation.action.dismiss')}: ${chip.label}`,
            'data-ottili-action': 'remove-filter',
          },
          createElement(Glyph, { name: 'cross' }),
        ),
      ),
    ),
    createElement(
      'button',
      {
        type: 'button',
        className: 'ottili-filter-chips__clear',
        'data-ottili-action': 'clear-filters',
      },
      translate('foundation.action.clear_filters'),
    ),
  );
}

export function DefinitionList(props: {
  readonly labelKey?: string;
  readonly entries: readonly { readonly term: string; readonly value: ReactNode }[];
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'dl',
    {
      className: 'ottili-definition-list',
      'aria-label': props.labelKey === undefined ? undefined : translate(props.labelKey),
    },
    ...props.entries.flatMap((entry) => [
      createElement('dt', { key: `${entry.term}-t` }, entry.term),
      createElement('dd', { key: `${entry.term}-d` }, entry.value),
    ]),
  );
}

export function KpiCard(props: {
  readonly title: string;
  readonly value: string;
  readonly delta?: {
    readonly direction: 'up' | 'down';
    readonly label: string;
    readonly good: boolean;
    /** What the change is measured against ("vs. last month"), shown beside the hint line. */
    readonly context?: string;
  };
  readonly chart?: ReactNode;
  readonly icon?: string;
  /** The tile's semantic tint. Absent means by position (info, insight, success, attention). */
  readonly tone?: 'info' | 'insight' | 'success' | 'attention';
  /** A short line under the value when there is no delta or chart (never fake data). */
  readonly hint?: ReactNode;
}): ReactElement {
  return createElement(
    'article',
    { className: 'ottili-kpi', 'data-tone': props.tone },
    createElement(
      'header',
      { className: 'ottili-kpi__header' },
      props.icon === undefined
        ? null
        : createElement(
            'span',
            {
              className: 'ottili-icon',
              'data-icon': props.icon,
              'aria-hidden': 'true',
            },
            createElement(Icon, { name: props.icon, size: 20 }),
          ),
      createElement(Heading, { className: 'ottili-kpi__title' }, props.title),
    ),
    // Deliberately not a `<p>` and deliberately not a heading.
    //
    // `<p>` asserts a paragraph of prose, and "128,560" is not prose — it is the value of the
    // statistic the `ottili-kpi__title` heading above already names, so the structure a
    // screen-reader user navigates by is the title. Making it a heading instead would fix the
    // axe `p-as-heading` finding and cost more than it bought: a dashboard of twelve KPI tiles
    // would put twenty-four entries in the headings list, twelve of them reading only a number,
    // which is how a headings list stops being usable. The css already supplies the h1 type the
    // design asked for, and `<div>` keeps the rendered pixels identical to the `<p>` it was.
    createElement('div', { className: 'ottili-kpi__value' }, props.value),
    props.delta === undefined
      ? null
      : createElement(
          'p',
          {
            className: cx('ottili-kpi__delta', props.delta.good ? 'is-good' : 'is-bad'),
            // The arrow is decorative; the direction is in the text, because "↑ 12.5 %" read
            // aloud as "12.5 %" loses the half that says which way.
          },
          createElement(Icon, {
            name: props.delta.direction === 'up' ? 'trend-up' : 'trend-down',
            size: 14,
          }),
          props.delta.label,
        ),
    props.hint === undefined && props.delta?.context === undefined
      ? null
      : createElement(
          'p',
          { className: 'ottili-kpi__hint' },
          props.delta?.context ?? null,
          props.delta?.context !== undefined && props.hint !== undefined ? ' · ' : null,
          props.hint ?? null,
        ),
    props.chart === undefined
      ? null
      : createElement('div', { className: 'ottili-kpi__chart' }, props.chart),
  );
}

export function ActivityFeed(props: {
  readonly labelKey?: string;
  readonly entries: readonly {
    readonly id: string;
    readonly actor: string;
    readonly action: string;
    readonly timestamp: string;
  }[];
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      role: 'feed',
      className: 'ottili-feed',
      'aria-label': translate(props.labelKey ?? 'foundation.data.activity'),
    },
    ...props.entries.map((entry, index) =>
      createElement(
        'article',
        {
          key: entry.id,
          className: 'ottili-feed__item',
          'aria-posinset': index + 1,
          'aria-setsize': props.entries.length,
          tabIndex: 0,
        },
        createElement('p', { className: 'ottili-feed__text' }, `${entry.actor} — ${entry.action}`),
        createElement('time', { dateTime: entry.timestamp }, entry.timestamp),
      ),
    ),
  );
}

/**
 * A board.
 *
 * Cards are buttons, not draggable `div`s with a mouse handler. Dragging is an enhancement on
 * top of a keyboard contract — Space picks up, arrows move, Enter drops, Escape cancels — and a
 * board that only supports dragging is a board a whole class of people cannot use at all.
 */
export function BoardView(props: {
  readonly board: Board;
  readonly labelKey: string;
  readonly cardsFor: (columnId: string) => readonly BoardCard[];
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      className: 'ottili-board',
      'data-ottili-behaviour': 'board',
      'aria-label': translate(props.labelKey),
      role: 'application',
    },
    ...props.board.columns.map((column) => {
      const cards = props.cardsFor(column.id);
      return createElement(
        'section',
        {
          key: column.id,
          className: 'ottili-board__column',
          'aria-labelledby': `board-col-${column.id}`,
        },
        createElement(
          Heading,
          { className: 'ottili-board__title', id: `board-col-${column.id}` },
          translate(column.titleKey),
          createElement('span', { className: 'ottili-board__count' }, String(cards.length)),
        ),
        createElement(
          'ul',
          { className: 'ottili-board__list' },
          ...cards.map((card) =>
            createElement(
              'li',
              { key: card.id, className: 'ottili-board__card' },
              createElement(
                'button',
                {
                  type: 'button',
                  className: 'ottili-board__card-button',
                  'data-card-id': card.id,
                  'data-card-revision': String(card.revision),
                },
                card.title,
              ),
            ),
          ),
        ),
      );
    }),
  );
}

/**
 * One timeline entry — deliberately domain-free so every product's timeline (Console/Cloud's
 * release-comparison timeline, Rooke's run timeline) composes the same primitive (Blueprint
 * ch. 53's ownership table reserves the generic timeline for Foundation).
 *
 * `timestamp` is any ISO-ish string (`yyyy-mm-dd` or `yyyy-mm-ddThh:mm:ss[±hh:mm]`) and drives
 * the chronological order. `status` is a shared `StatusName` rendered as a status-pill per entry.
 * `label`/`detail` are opaque — Foundation renders them, products decide what they mean.
 */
export interface TimelineEntry {
  readonly id: string;
  /** ISO-ish timestamp; single source of the ordering. */
  readonly timestamp: string;
  readonly label: ReactNode;
  readonly status: StatusName;
  readonly detail?: ReactNode;
}

/** Stable ascending sort of ISO timestamps so the rendered order is always chronological. */
export function compareIso(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Return the given timeline entries sorted ascending by timestamp (the component's render
 * contract — always chronological, never the caller's input order). Kept as a pure helper so the
 * ordering is unit-testable without a DOM.
 */
export function sortTimelineEntries<T extends Pick<TimelineEntry, 'timestamp'>>(
  entries: readonly T[],
): T[] {
  return [...entries].sort((a, b) => compareIso(a.timestamp, b.timestamp));
}

export function Timeline(props: {
  readonly label?: string;
  readonly entries: readonly TimelineEntry[];
}): ReactElement {
  const ordered = sortTimelineEntries(props.entries);
  return createElement(
    'ol',
    {
      className: 'ottili-timeline',
      ...(props.label === undefined ? {} : { 'aria-label': props.label }),
    },
    ...ordered.map((entry) =>
      createElement(
        'li',
        { key: entry.id, className: 'ottili-timeline__entry' },
        createElement('span', { className: 'ottili-timeline__marker', 'aria-hidden': 'true' }),
        createElement(
          'div',
          { className: 'ottili-timeline__content' },
          createElement(
            'time',
            { className: 'ottili-timeline__time', dateTime: entry.timestamp },
            entry.timestamp,
          ),
          createElement('p', { className: 'ottili-timeline__label' }, entry.label),
          entry.detail === undefined
            ? null
            : createElement('p', { className: 'ottili-timeline__detail' }, entry.detail),
          createElement(StatusPill, { status: entry.status }),
        ),
      ),
    ),
  );
}

export interface ListItem {
  readonly id: string;
  /** The primary label; also the accessible name of the option. */
  readonly label: ReactNode;
  /** Extra content on the right. */
  readonly trailing?: ReactNode;
  readonly disabled?: boolean;
}

export interface ListProps {
  readonly items: readonly ListItem[];
  /** ids of selected items. */
  readonly selectedKeys?: readonly string[];
  readonly onSelect?: (id: string) => void;
  readonly onActivate?: (id: string) => void;
  /** Accessible name for the listbox. */
  readonly label: string;
  readonly className?: string;
  readonly loading?: boolean;
  /** Title defaults to an English fallback, overridable per ch. 57. */
  readonly error?: { readonly title?: string; readonly message: string; readonly onRetry?: () => void } | null;
  readonly empty?: { readonly title: string; readonly description?: string; readonly action?: ReactNode };
}

/**
 * A vertical list, ported from v1 `data/List.tsx` (SoT §47.5) — arrow/Home/End keyboard
 * roving, selection + activation, and the loading/empty/error states a fetch-backed list needs.
 * Rendered via createElement (this package's convention); `ott-list*` → `ottili-list*`;
 * states via the shared ErrorState/EmptyState and Skeleton.
 */
export function List(props: ListProps): ReactElement {
  const { items, selectedKeys = [], onSelect, onActivate, label, className, loading = false, error = null, empty } = props;
  const { translate } = useUi();
  const rootRef = useRef<HTMLUListElement | null>(null);
  // The listbox owns a single Tab stop (WAI-ARIA roving tab index): the active option has
  // `tabIndex: 0` and the rest `-1`, so a keyboard user can enter the list and the a11y audit's
  // scrollable-region rule sees focusable content. The active slot is the first selected option,
  // else the first selectable one, and it travels with arrow/Home/End navigation. It is React
  // state so the `tabIndex` moves with the focus (a ref would leave the old Tab stop behind).
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(
      0,
      items.findIndex((item) => selectedKeys.includes(item.id) && !item.disabled),
    ),
  );

  const onKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>): void => {
    const options = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>('[role="option"]:not([aria-disabled="true"])') ?? [],
    );
    if (options.length === 0) return;
    // Resolve the current position relative to the *selectable* options (disabled ones are
    // excluded from the query), then map the result back onto the rendered item index so the
    // `tabIndex` stays aligned with `items`.
    const selectableIndex = items.findIndex((item) => !item.disabled);
    let activeOffset = selectableIndex < 0 ? 0 : activeIndex - selectableIndex;
    if (activeOffset < 0 || activeOffset >= options.length) activeOffset = 0;
    const index = options.indexOf(document.activeElement as HTMLElement);
    if (index >= 0) activeOffset = index;
    let next: number | null = null;
    if (event.key === 'ArrowDown') next = (activeOffset + 1) % options.length;
    else if (event.key === 'ArrowUp') next = activeOffset <= 0 ? options.length - 1 : activeOffset - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = options.length - 1;
    if (next === null) return;
    event.preventDefault();
    const activeNode = options[next];
    if (activeNode === undefined) return;
    // Compute the corresponding item index (skip disabled items) so the Tab stop follows.
    let itemIndex = -1;
    let selectableSeen = -1;
    for (let i = 0; i < items.length && itemIndex < 0; i += 1) {
      if (!items[i]!.disabled) {
        selectableSeen += 1;
        if (selectableSeen === next) itemIndex = i;
      }
    }
    setActiveIndex(itemIndex);
    activeNode.focus();
  };

  if (error) {
    return createElement(
      ErrorState,
      {
        title: error.title ?? translate('foundation.data.error_title'),
        description: error.message,
        ...(error.onRetry === undefined ? {} : { onRetry: error.onRetry }),
      },
    );
  }

  if (!loading && items.length === 0 && empty) {
    return createElement(
      EmptyState,
      {
        title: empty.title,
        ...(empty.description === undefined ? {} : { description: empty.description }),
        ...(empty.action === undefined ? {} : { action: empty.action }),
      },
    );
  }

  // The live region announcing the fetch is a sibling of — never a child of — the `role="listbox"`
  // (a listbox may only contain options; a `role="status"` child trips axe's
  // `aria-required-children`). The listbox and the visually-hidden announcement share a wrapper.
  return createElement(
    'div',
    { className: 'ottili-list__wrap' },
    // Always mounted, text only when loading — see the DataGrid's region for why the region has
    // to pre-exist the message it announces.
    createElement(
      'div',
      {
        role: 'status',
        'aria-live': 'polite',
        'aria-atomic': 'true',
        className: 'ottili-visually-hidden',
      },
      loading ? translate('foundation.data.loading') : '',
    ),
    createElement(
      'ul',
      {
        ref: rootRef,
        className: cx('ottili-list', className !== undefined ? className : undefined),
        role: 'listbox',
        'aria-label': label,
        'aria-multiselectable': 'true',
        ...(loading ? { 'aria-busy': 'true' } : {}),
        onKeyDown,
      },
      ...(loading
        ? Array.from({ length: 4 }, (__, index) =>
            createElement(
              'li',
              { key: `skeleton-${index}`, className: 'ottili-list__item', 'aria-hidden': 'true' },
              createElement(Skeleton, { variant: 'row' }),
            ),
          )
        : items.map((item, index) => {
            const selected = selectedKeys.includes(item.id);
            return createElement(
              'li',
              {
                key: item.id,
                className: 'ottili-list__item',
                role: 'option',
                ...(selected ? { 'aria-selected': 'true' } : { 'aria-selected': 'false' }),
                ...(item.disabled ? { 'aria-disabled': 'true' } : {}),
                tabIndex: item.disabled || activeIndex !== index ? -1 : 0,
                onClick: () => {
                  if (item.disabled) return;
                  setActiveIndex(index);
                  onActivate?.(item.id);
                  onSelect?.(item.id);
                },
              },
              createElement('span', { className: 'ottili-list__label' }, item.label),
              item.trailing === undefined
                ? null
                : createElement('span', { className: 'ottili-list__trailing' }, item.trailing),
            );
          })),
    ),
  );
}

export interface KanbanCard {
  readonly id: string;
  readonly title: ReactNode;
  readonly columnId: string;
  /** Rendered below the title. */
  readonly content?: ReactNode;
}

export interface KanbanColumn {
  readonly id: string;
  readonly title: ReactNode;
  readonly cardIds?: readonly string[];
  /**
   * Explicit accessible name for the column. Falls back to `title` when it is a string;
   * required for a rich `title` (a badge plus a count) to have any accessible name at all.
   */
  readonly ariaLabel?: string;
}

export interface KanbanMoveRequest {
  readonly cardId: string;
  readonly fromColumnId: string;
  readonly toColumnId: string;
  /** Index within the destination column's card order, after the move. */
  readonly toIndex: number;
}

export interface KanbanMoveVerdict {
  readonly allowed: boolean;
  /** Shown in the live region when a move is rejected. */
  readonly reason?: string;
}

export interface KanbanProps {
  readonly columns: readonly KanbanColumn[];
  readonly cards: readonly KanbanCard[];
  readonly label: string;
  readonly onCardActivate?: (cardId: string) => void;
  /**
   * The permission/business-rule gate (SoT §47.5). Return `{ allowed: false }` (sync or async) to
   * reject a move — the card visually stays where it started. A plain `boolean` is accepted as
   * shorthand for `{ allowed }`.
   */
  readonly onBeforeMove?: (
    request: KanbanMoveRequest,
  ) => boolean | KanbanMoveVerdict | Promise<boolean | KanbanMoveVerdict>;
  /** Called after a move is accepted, for backend persistence. A throwing promise rolls the move back. */
  readonly onMove?: (request: KanbanMoveRequest) => void | Promise<void>;
  readonly onMoveRejected?: (request: KanbanMoveRequest, reason: string | undefined) => void;
  readonly onMoveError?: (request: KanbanMoveRequest, error: unknown) => void;
  /** Columns that do not accept drops (e.g. a terminal "Done" column). */
  readonly disabledColumnIds?: readonly string[];
  /** Cards that cannot be moved (e.g. locked by policy). */
  readonly disabledCardIds?: readonly string[];
  readonly loading?: boolean;
  readonly error?: { readonly title?: string; readonly message: string; readonly onRetry?: () => void } | null;
  readonly empty?: { readonly title: string; readonly description?: string; readonly action?: ReactNode };
  readonly className?: string;
}

export interface ColumnOrder {
  [columnId: string]: string[];
}

/**
 * Build the canonical per-column card id order from the column definitions and the card set. A
 * column's declared `cardIds` win; otherwise cards are folded in by their `columnId`. Pure helper
 * extracted for DOM-free unit testing (the same order the board renders and the `onMove` mirror
 * persists).
 */
export function kanbanOrder(columns: readonly KanbanColumn[], cards: readonly KanbanCard[]): ColumnOrder {
  const order: ColumnOrder = {};
  for (const column of columns) {
    order[column.id] = column.cardIds
      ? [...column.cardIds]
      : cards.filter((card) => card.columnId === column.id).map((card) => card.id);
  }
  return order;
}

/**
 * Apply a {@link KanbanMoveRequest} to a board order — remove the card from its source column and
 * splice it into the destination at `toIndex`, clamped to the destination length. Returns a fresh
 * object and never mutates `current` (the caller relies on that for rollback). Pure helper
 * extracted for DOM-free unit testing.
 */
export function kanbanApplyMove(current: ColumnOrder, request: KanbanMoveRequest): ColumnOrder {
  const next: ColumnOrder = {};
  for (const [columnId, ids] of Object.entries(current)) {
    next[columnId] = ids.filter((id) => id !== request.cardId);
  }
  const destination = [...(next[request.toColumnId] ?? [])];
  const boundedIndex = Math.max(0, Math.min(request.toIndex, destination.length));
  destination.splice(boundedIndex, 0, request.cardId);
  next[request.toColumnId] = destination;
  return next;
}

/**
 * A Foundation-owned kanban surface, ported from v1 `data/Kanban.tsx` (SoT §47.5) with two
 * methods to move a card — native HTML5 pointer drag **and** a full keyboard contract (Space
 * picks up, arrows move column/row, Enter drops, Escape cancels), satisfying ch. 56's rule that
 * a drag operation keeps a keyboard path.
 *
 * Moves are optimistic and roll back if the caller's `onMove` rejects; `onBeforeMove` is the
 * permission/business-rule gate accredited by SoT §47.5. A polite live region announces pick-up,
 * move and drop to assistive technology, and keyboard focus is restored to a card after it
 * remounts in its new column. Rendered via createElement; `ott-kanban*` → `ottili-kanban*`.
 */
export function Kanban(props: KanbanProps): ReactElement {
  const { columns, cards, label, onCardActivate, onBeforeMove, onMove, onMoveRejected, onMoveError, disabledColumnIds, disabledCardIds, loading = false, error = null, empty, className } = props;
  const { translate } = useUi();
  const cardMap = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const disabledColumns = useMemo(() => new Set(disabledColumnIds ?? []), [disabledColumnIds]);
  const disabledCards = useMemo(() => new Set(disabledCardIds ?? []), [disabledCardIds]);

  const [order, setOrder] = useState<ColumnOrder>(() => kanbanOrder(columns, cards));
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const [pickedUpCardId, setPickedUpCardId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const cardRefs = useRef(new Map<string, HTMLDivElement | null>());
  const justMovedRef = useRef(false);
  const pendingMoves = useRef(0);

  // Resync from props once every in-flight move has settled (a slow onMove must not cause a
  // card to snap back and forward).
  useEffect(() => {
    if (pendingMoves.current === 0) setOrder(kanbanOrder(columns, cards));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, cards]);

  // Restore keyboard focus after a keyboard move: React unmounts the card from its old column
  // and mounts it in the new one, dropping focus. Return it to the picked-up card.
  useLayoutEffect(() => {
    if (justMovedRef.current && pickedUpCardId) {
      justMovedRef.current = false;
      cardRefs.current.get(pickedUpCardId)?.focus();
    }
  });

  function columnOf(cardId: string): string | null {
    for (const [columnId, ids] of Object.entries(order)) {
      if (ids.includes(cardId)) return columnId;
    }
    return null;
  }

  async function attemptMove(request: KanbanMoveRequest): Promise<void> {
    if (disabledColumns.has(request.toColumnId) || disabledCards.has(request.cardId)) return;

    const verdict = onBeforeMove ? await onBeforeMove(request) : true;
    const allowed = typeof verdict === 'boolean' ? verdict : verdict.allowed;
    if (!allowed) {
      const reason = typeof verdict === 'object' ? verdict.reason : undefined;
      setAnnouncement(reason ?? translate('foundation.data.kanban.move_not_allowed'));
      onMoveRejected?.(request, reason);
      return;
    }

    const previousOrder = order;
    setOrder(kanbanApplyMove(previousOrder, request));
    pendingMoves.current += 1;

    const toColumn = columns.find((c) => c.id === request.toColumnId);
    const toName = typeof toColumn?.title === 'string' ? toColumn.title : request.toColumnId;
    setAnnouncement(
      translate('foundation.data.kanban.moved_to', { column: toName }),
    );

    try {
      await onMove?.(request);
    } catch (moveError) {
      // Roll back on rejection/failure — the conflict-handling path (SoT §47.5).
      setOrder(previousOrder);
      setAnnouncement(translate('foundation.data.kanban.move_undone'));
      onMoveError?.(request, moveError);
    } finally {
      pendingMoves.current -= 1;
    }
  }

  function handleDragStart(cardId: string): (event: ReactDragEvent<HTMLDivElement>) => void {
    return (event) => {
      if (disabledCards.has(cardId)) {
        event.preventDefault();
        return;
      }
      event.dataTransfer.setData('text/plain', cardId);
      event.dataTransfer.effectAllowed = 'move';
      setDraggingCardId(cardId);
    };
  }

  function handleDragEnd(): void {
    setDraggingCardId(null);
  }

  function handleColumnDragOver(columnId: string): (event: ReactDragEvent<HTMLDivElement>) => void {
    return (event) => {
      if (disabledColumns.has(columnId)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    };
  }

  function handleColumnDrop(columnId: string, toIndex: number): (event: ReactDragEvent<HTMLDivElement>) => void {
    return (event) => {
      event.preventDefault();
      const cardId = event.dataTransfer.getData('text/plain') || draggingCardId;
      setDraggingCardId(null);
      if (!cardId) return;
      const fromColumnId = columnOf(cardId);
      if (!fromColumnId) return;
      void attemptMove({ cardId, fromColumnId, toColumnId: columnId, toIndex });
    };
  }

  function handleCardKeyDown(card: KanbanCard): (event: ReactKeyboardEvent<HTMLDivElement>) => void {
    return (event) => {
      if (disabledCards.has(card.id)) return;
      const pickedUp = pickedUpCardId === card.id;

      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (pickedUp) {
          setPickedUpCardId(null);
          setAnnouncement(translate('foundation.data.kanban.dropped'));
        } else if (pickedUpCardId) {
          // Another card is already picked up; ignore rather than surprise-move it.
          return;
        } else if (onCardActivate && event.key === 'Enter') {
          onCardActivate(card.id);
        } else {
          setPickedUpCardId(card.id);
          setAnnouncement(translate('foundation.data.kanban.pickup'));
        }
        return;
      }

      if (!pickedUp) return;

      const columnIds = columns.map((c) => c.id);
      const currentColumnId = columnOf(card.id);
      if (!currentColumnId) return;
      const columnIndex = columnIds.indexOf(currentColumnId);

      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const targetColumnIndex = event.key === 'ArrowRight' ? columnIndex + 1 : columnIndex - 1;
        if (targetColumnIndex < 0 || targetColumnIndex >= columnIds.length) return;
        const toColumnId = columnIds[targetColumnIndex]!;
        justMovedRef.current = true;
        void attemptMove({
          cardId: card.id,
          fromColumnId: currentColumnId,
          toColumnId,
          toIndex: (order[toColumnId] ?? []).length,
        });
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const ids = order[currentColumnId] ?? [];
        const cardIndex = ids.indexOf(card.id);
        const targetIndex = event.key === 'ArrowDown' ? cardIndex + 1 : cardIndex - 1;
        if (targetIndex < 0 || targetIndex >= ids.length) return;
        justMovedRef.current = true;
        void attemptMove({
          cardId: card.id,
          fromColumnId: currentColumnId,
          toColumnId: currentColumnId,
          toIndex: targetIndex,
        });
      } else if (event.key === 'Escape') {
        event.preventDefault();
        setPickedUpCardId(null);
        setAnnouncement(translate('foundation.data.kanban.cancelled'));
      }
    };
  }

  if (error) {
    return createElement(
      ErrorState,
      {
        title: error.title ?? translate('foundation.data.kanban.error_title'),
        description: error.message,
        ...(error.onRetry === undefined ? {} : { onRetry: error.onRetry }),
      },
    );
  }

  if (!loading && cards.length === 0 && empty) {
    return createElement(
      EmptyState,
      {
        title: empty.title,
        ...(empty.description === undefined ? {} : { description: empty.description }),
        ...(empty.action === undefined ? {} : { action: empty.action }),
      },
    );
  }

  return createElement(
    'div',
    {
      className: cx('ottili-kanban', className !== undefined ? className : undefined),
      role: 'region',
      'aria-label': label,
      ...(loading ? { 'aria-busy': 'true' } : {}),
    },
    createElement(
      'span',
      { className: 'ottili-visually-hidden', 'aria-live': 'polite', role: 'status' },
      // Announce the asynchronous fetch (ch. 56) the same way the DataGrid does; the skeletons
      // are aria-hidden and the columns aria-busy, so the live region is what tells a screen
      // reader the board is loading.
      loading ? translate('foundation.data.loading') : announcement,
    ),
    ...columns.map((column) => {
      const disabled = disabledColumns.has(column.id);
      const columnCardIds = loading ? [] : order[column.id] ?? [];
      // An empty `role="list"` would leave zero `role="listitem"` children, which trips axe's
      // `aria-required-children` (critical). A column with cards is a list; an empty column is a
      // labelled `role="group"` (cards never render there, so there is no orphaned listitem).
      const listRole = columnCardIds.length > 0;

      return createElement(
        'div',
        {
          key: column.id,
          className: 'ottili-kanban__column',
          ...(disabled ? { 'data-disabled': 'true' } : {}),
          role: listRole ? 'list' : 'group',
          'aria-label': column.ariaLabel ?? (typeof column.title === 'string' ? column.title : undefined),
          onDragOver: handleColumnDragOver(column.id),
          onDrop: handleColumnDrop(column.id, columnCardIds.length),
        },
        createElement('div', { className: 'ottili-kanban__header' }, column.title),
        ...(loading
          ? Array.from({ length: 2 }, (__, index) =>
              createElement(
                'div',
                { key: `skeleton-${index}`, className: 'ottili-kanban__card', 'aria-hidden': 'true' },
                createElement(Skeleton, { lines: 2, variant: 'card' }),
              ),
            )
          : columnCardIds.map((cardId, index) => {
              const card = cardMap.get(cardId);
              if (!card) return null;
              const cardDisabled = disabledCards.has(card.id);
              return createElement(
                'div',
                {
                  key: card.id,
                  className: 'ottili-kanban__card',
                  role: 'listitem',
                  'data-card-id': card.id,
                  ref: (el) => {
                    cardRefs.current.set(card.id, el as HTMLDivElement | null);
                  },
                  ...(draggingCardId === card.id ? { 'data-dragging': 'true' } : {}),
                  ...(pickedUpCardId === card.id ? { 'data-picked-up': 'true' } : {}),
                  ...(cardDisabled ? { 'data-disabled': 'true' } : {}),
                  draggable: !cardDisabled,
                  tabIndex: 0,
                  'aria-roledescription': translate('foundation.data.kanban.card_role'),
                  'aria-keyshortcuts': 'Enter Space ArrowLeft ArrowRight ArrowUp ArrowDown Escape',
                  ...(cardDisabled ? { 'aria-disabled': 'true' } : {}),
                  onDragStart: handleDragStart(card.id),
                  onDragEnd: handleDragEnd,
                  onDragOver: (event) => {
                    if (disabled || cardDisabled) return;
                    event.preventDefault();
                    event.stopPropagation();
                  },
                  onDrop: (event) => {
                    if (disabled) return;
                    event.stopPropagation();
                    handleColumnDrop(column.id, index)(event as ReactDragEvent<HTMLDivElement>);
                  },
                  onClick:
                    pickedUpCardId === null && onCardActivate
                      ? () => onCardActivate(card.id)
                      : undefined,
                  onKeyDown: handleCardKeyDown(card),
                },
                createElement('div', { className: 'ottili-kanban__card-title' }, card.title),
                card.content === undefined
                  ? null
                  : createElement('div', { className: 'ottili-kanban__card-content' }, card.content),
              );
            })),
      );
    }),
  );
}

export interface CalendarViewProps<T> {
  /** 1-based month the grid renders. */
  readonly year: number;
  readonly month: number;
  /** Called when the pager moves to another month. */
  readonly onMonthChange?: (year: number, month: number) => void;
  readonly events: readonly T[];
  /** Returns the ISO `yyyy-mm-dd` a given event belongs to; groups events into day cells. */
  readonly timingOf: (event: T) => string;
  readonly titleOf: (event: T) => ReactNode;
  /**
   * Reads a field by name for the `FilterExpression`/`SortExpression` evaluation — defaults to
   * `defaultFieldReader`, the same reader `@ottili/foundation-core/saved-view` ships.
   */
  readonly fieldReader?: FieldReader<T>;
  /** Filter applied to `events` before placement, via `applyFilter` (never widens). */
  readonly filter?: FilterExpression;
  /** Sort applied to `events` (and within a day cell) before placement, via `applySort`. */
  readonly sort?: readonly SortExpression[];
  /** ISO date rendered as the selected day, if present in the grid. */
  readonly selected?: string;
  readonly label?: string;
  readonly empty?: { readonly title: string; readonly description?: string; readonly action?: ReactNode };
}

/**
 * Bucket a set of events into a per-ISO-date map, preserving the caller's array order within a
 * day cell. Pure helper extracted for DOM-free unit testing of the month-grid placement.
 */
export function groupEventsByDay<T>(
  events: readonly T[],
  timingOf: (event: T) => string,
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const event of events) {
    const date = timingOf(event);
    const bucket = map.get(date) ?? [];
    bucket.push(event);
    map.set(date, bucket);
  }
  return map;
}

/**
 * A minimal Calendar view — the generic calendar rendering the task asks for, built against
 * `foundation-contracts/saved-view.ts`'s existing `FilterExpression`/`SortExpression` types for
 * consistency (v1 had no calendar view at all: its DatePicker/DateTimePicker delegate to native
 * `type="date"` inputs, and TASK-0012's calendar popover is a date-input auxiliary folded into
 * `forms.ts`, not a data view).
 *
 * The month grid geometry comes from `./calendar` `calendarMonth` (TASK-0012); events are
 * filtered and sorted via `@ottili/foundation-core/saved-view` `applyFilter`/`applySort` — real
 * reuse of the same contract machinery a table view uses, not a reimplementation. Domain-free:
 * this is a Foundation-owned surface that a product (team calendar, release calendar) composes.
 */
export function CalendarView<T>(props: CalendarViewProps<T>): ReactElement {
  const {
    year,
    month,
    onMonthChange,
    events,
    timingOf,
    titleOf,
    fieldReader = defaultFieldReader,
    filter,
    sort,
    selected,
    label,
    empty,
  } = props;
  const { translate } = useUi();

  const visibleEvents = useMemo(() => {
    const filtered = filter ? applyFilter(events, filter, fieldReader) : [...events];
    return sort ? applySort(filtered, sort, fieldReader) : filtered;
  }, [events, filter, sort, fieldReader]);

  const monthData = calendarMonth(year, month, { selected, today: undefined });

  const eventsByDay = useMemo(() => {
    return groupEventsByDay(visibleEvents, timingOf);
  }, [visibleEvents, timingOf]);

  const shift = (delta: number): void => {
    const target = shiftMonth(year, month, delta);
    onMonthChange?.(target.year, target.month);
  };

  // The month-navigation toolbar (its two buttons) is a sibling of — never a child of — the
  // `role="grid"`. ARIA grids may only contain rows/cells; a `<button>` directly inside the grid
  // trips axe's `aria-required-children` (critical). The toolbar stays keyboard-reachable in the
  // normal tab order and the grid holds the weekday header plus the week rows.
  return createElement(
    'div',
    { className: 'ottili-calendar' },
    createElement(
      'div',
      { className: 'ottili-calendar__toolbar' },
      createElement(
        'button',
        { type: 'button', className: 'ottili-calendar__nav ottili-button ottili-button--secondary ottili-button--sm', 'aria-label': translate('foundation.form.previous_month'), onClick: () => shift(-1) },
        '\u2039',
      ),
      createElement('div', { className: 'ottili-calendar__title' }, monthName(year, month)),
      createElement(
        'button',
        { type: 'button', className: 'ottili-calendar__nav ottili-button ottili-button--secondary ottili-button--sm', 'aria-label': translate('foundation.form.next_month'), onClick: () => shift(1) },
        '\u203A',
      ),
    ),
    createElement(
      'div',
      {
        className: 'ottili-calendar__grid',
        role: 'grid',
        'aria-label': label ?? `${monthName(year, month)}`,
        'aria-rowcount': monthData.days.length + 1,
        'aria-colcount': 7,
      },
      createElement(
        'div',
        { className: 'ottili-calendar__weekdays', role: 'row' },
        ...translate('foundation.form.weekday_header').split(' ').map((day) =>
          createElement('span', { key: day, className: 'ottili-calendar__weekday', role: 'columnheader' }, day),
        ),
      ),
      ...monthData.days.map((row, rowIndex) =>
        createElement(
          'div',
          { key: rowIndex, className: 'ottili-calendar__week', role: 'row' },
          ...row.map((cell) => {
            const dayEvents = eventsByDay.get(cell.date) ?? [];
            const hasEmpty = empty !== undefined && dayEvents.length === 0 && !cell.outside;
            return createElement(
              'div',
              {
                key: cell.date,
                className: cx(
                  'ottili-calendar__day',
                  cell.outside ? 'is-outside' : undefined,
                  cell.today ? 'is-today' : undefined,
                  cell.selected ? 'is-selected' : undefined,
                ),
                role: 'gridcell',
                'data-date': cell.date,
              },
              createElement('span', { className: 'ottili-calendar__day-number', 'aria-hidden': 'true' }, String(cell.day)),
              hasEmpty
                ? createElement(
                    'p',
                    { className: 'ottili-calendar__empty' },
                    String(empty?.title ?? ''),
                  )
                : dayEvents.map((event, eventIndex) =>
                    createElement(
                      'div',
                      { key: `${cell.date}-${eventIndex}`, className: 'ottili-calendar__event' },
                      titleOf(event),
                    ),
                  ),
            );
          }),
        ),
      ),
    ),
  );
}

// --------------------------------------------------------------------------------------------- file
//
// TASK-0017: the generic display primitives and the domain-free Diff.
//
// Wave 2 of the data family (TASK-0016 shipped List/Kanban/Timeline/CalendarView). These are the
// small components v1 shipped alongside the grid — `Diff.tsx`, `CodeBlock.tsx`, `JsonViewer.tsx`,
// `Status.tsx`, `KeyValue.tsx`, `Metric.tsx`, `Table.tsx` — ported from Foundation v1
// (packages/foundation/ui/src/data/*) into this `./data` module.
//
// What changed from the v1 sources: JSX rendered via React.createElement (this package's
// convention), the v1 `ott-*`/`ott-widget__*` class names renamed to `.ottili-*`, the v1
// `Status`/`StatusPill`-style dot visual shared with `primitives.StatusPill`, and every
// user-facing string routed through the message catalogue (`foundation.data.json.*`,
// `foundation.metric.*`, `foundation.diff.*`, `foundation.code.label`) so a caller with a
// translator is never stuck with English (ch. 57).
//
// **Diff is deliberately generic (ch. 53).** v1's `Diff` only *rendered* pre-computed
// add/remove/unchanged rows; the caller had to compute the diff itself, and the only caller was
// the Console, which baked the hunk shape into the component. This port makes `Diff` the
// Foundation-shared primitive: it takes two comparable values or two ordered line arrays and
// *computes* additions/removals/changes itself (LCS), so Console's release diff and any future
// document/config diff compose the same component with nothing product-specific in it. The
// richer hunk-aware `DiffView` in `./surfaces` remains for callers that already hold hunks; it is
// a different beast (takes pre-computed hunks, renders grouping) and both can coexist.
//
// **JsonViewer is a real ARIA tree, not a formatted <pre>.** v1 pretty-printed JSON as static
// text, so a large object was a wall of text a keyboard could not collapse. Per ch. 42 ("real
// renderer, deterministic ids") and ch. 55 (keyboard navigation) this port renders a
// navigable tree with collapse/expand on the arrow keys and Enter/Space — deterministic node
// paths, roving tabindex, `aria-expanded`, and a collapse summary that is read out rather than
// hidden.

export type DiffLineKind = 'unchanged' | 'add' | 'remove' | 'change';

export interface DiffLine {
  readonly kind: DiffLineKind;
  /** The before-side text; null on `add` rows. */
  readonly before: string | null;
  /** The after-side text; null on `remove` rows. */
  readonly after: string | null;
  /** 1-based line index on the before side, for rows that have one. */
  readonly beforeLine: number | null;
  /** 1-based line index on the after side, for rows that have one. */
  readonly afterLine: number | null;
}

/**
 * Compute an LCS diff of two ordered line arrays and return aligned rows.
 *
 * The result is domain-free: no product names, no terminology, no hunks. It only ever says
 * whether a line is unchanged, added, removed, or changed (a removed line whose successor is an
 * added line at the same position is merged into a single `change` row so a screen reader hears
 * "changed" rather than a meaningless remove-and-re-add of the same line).
 *
 * Two identical arrays return all-`unchanged` rows — that is a valid, truthful answer and the
 * caller renders it as no-op. The worst case is O(before.length × after.length) space for the
 * LCS table; line arrays are held in memory already, so this only doubles the DOM-sized cost for
 * the duration of the call.
 */
export function computeDiff(before: readonly string[], after: readonly string[]): DiffLine[] {
  const n = before.length;
  const m = after.length;
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      const bi = before[i];
      const aj = after[j];
      table[i]![j] =
        bi === aj
          ? table[i + 1]![j + 1]! + 1
          : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }

  const ops: { kind: 'unchanged' | 'add' | 'remove'; line: string; beforeLine: number | null; afterLine: number | null }[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const bi = before[i];
    const aj = after[j];
    if (bi === aj) {
      ops.push({ kind: 'unchanged', line: bi!, beforeLine: i + 1, afterLine: j + 1 });
      i += 1;
      j += 1;
    } else if ((table[i + 1]![j] ?? 0) >= (table[i]![j + 1] ?? 0)) {
      ops.push({ kind: 'remove', line: bi!, beforeLine: i + 1, afterLine: null });
      i += 1;
    } else {
      ops.push({ kind: 'add', line: aj!, beforeLine: null, afterLine: j + 1 });
      j += 1;
    }
  }
  while (i < n) {
    ops.push({ kind: 'remove', line: before[i]!, beforeLine: i + 1, afterLine: null });
    i += 1;
  }
  while (j < m) {
    ops.push({ kind: 'add', line: after[j]!, beforeLine: null, afterLine: j + 1 });
    j += 1;
  }

  // Merge a `remove` immediately followed by an `add` into a single `change` row: they are the
  // same position on opposite sides, so a reader comparing before/after sees one "changed" line.
  const rows: DiffLine[] = [];
  let k = 0;
  while (k < ops.length) {
    const op = ops[k]!;
    const next = ops[k + 1];
    if (op.kind === 'remove' && next !== undefined && next.kind === 'add') {
      rows.push({ kind: 'change', before: op.line, after: next.line, beforeLine: op.beforeLine, afterLine: next.afterLine });
      k += 2;
      continue;
    }
    rows.push(
      op.kind === 'unchanged'
        ? { kind: 'unchanged', before: op.line, after: op.line, beforeLine: op.beforeLine, afterLine: op.afterLine }
        : op.kind === 'remove'
          ? { kind: 'remove', before: op.line, after: null, beforeLine: op.beforeLine, afterLine: op.afterLine }
          : { kind: 'add', before: null, after: op.line, beforeLine: op.beforeLine, afterLine: op.afterLine },
    );
    k += 1;
  }
  return rows;
}

/** Split a comparable string into ordered lines for `Diff`, trimming a trailing newline. */
export function splitLines(value: string): string[] {
  const lines = value.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export interface DiffProps {
  /** Names the region for assistive technology and the heading for the change list. */
  readonly label: string;
  /** Ordered before-side lines. */
  readonly beforeLines: readonly string[];
  /** Ordered after-side lines. */
  readonly afterLines: readonly string[];
  /** Optional column caption for the before side (e.g. "before"). */
  readonly beforeCaption?: string;
  /** Optional column caption for the after side (e.g. "after"). */
  readonly afterCaption?: string;
  readonly className?: string;
}

/**
 * The domain-free diff primitive (ch. 53).
 *
 * Give it two ordered line arrays and it renders additions, removals and changes. It is
 * deliberately free of any product vocabulary and union types from an application — Console's
 * release diff, a document editor's change list and a config review all compose this same
 * component with their own captions and labels. See `computeDiff` for the algorithm.
 */
export function Diff(props: DiffProps): ReactElement {
  const { translate } = useUi();
  const rows = computeDiff(props.beforeLines, props.afterLines);
  const hasChanges = rows.some((row) => row.kind !== 'unchanged');
  const markerClasses: Record<DiffLineKind, string> = {
    add: 'ottili-diff__row is-add',
    remove: 'ottili-diff__row is-remove',
    change: 'ottili-diff__row is-change',
    unchanged: 'ottili-diff__row is-unchanged',
  };
  const lineLabels: Record<DiffLineKind, string> = {
    add: translate('foundation.diff.added'),
    remove: translate('foundation.diff.removed'),
    change: translate('foundation.diff.changed'),
    unchanged: translate('foundation.diff.unchanged'),
  };
  return createElement(
    'section',
    { className: cx('ottili-diff', props.className), 'aria-label': props.label, role: 'group' },
    createElement('h3', { className: 'ottili-diff__title' }, props.label),
    !hasChanges
      ? createElement('p', { className: 'ottili-diff__none' }, translate('foundation.diff.unchanged'))
      : createElement(
          'dl',
          { className: 'ottili-diff__body', 'aria-label': translate('foundation.diff.changes_title') },
          ...rows.map((row, index) =>
            createElement(
              'div',
              { key: index, className: markerClasses[row.kind], 'data-kind': row.kind },
              createElement('dt', { className: 'ottili-visually-hidden' }, lineLabels[row.kind]),
              row.kind === 'remove' || row.kind === 'unchanged' || row.kind === 'change'
                ? createElement('dd', { className: 'ottili-diff__side is-before' }, row.before)
                : null,
              row.kind === 'add' || row.kind === 'unchanged' || row.kind === 'change'
                ? createElement('dd', { className: 'ottili-diff__side is-after' }, row.after)
                : null,
            ),
          ),
        ),
  );
}

// ---------------------------------------------------------------------------------------- JSON

export interface JsonNode {
  readonly path: string;
  readonly key: string | null;
  readonly level: number;
  readonly kind: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
  readonly collapsed: boolean;
  /** Present on `object`/`array`; the ordered children (recursively). */
  readonly children: readonly JsonNode[];
  /** The literal JSON text for a primitive, or the opening token for an object/array. */
  readonly text: string;
}

function jsonKind(value: unknown): JsonNode['kind'] {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const t = typeof value;
  if (t === 'object') return 'object';
  if (t === 'string') return 'string';
  if (t === 'number') return 'number';
  if (t === 'boolean') return 'boolean';
  return 'null';
}

function jsonPrimitiveText(value: unknown): string {
  if (typeof value === 'string') return JSON.stringify(value);
  return String(value);
}

/**
 * Build the tree for a JSON value. `collapsed` is a set of node paths that are currently closed;
 * a closed branch keeps only its opening token and a child-count summary. Paths are stored as
 * strings (`a.b.0.c`) so they are stable, deterministic identifiers across re-renders — never a
 * counter, so folding one branch cannot renumber another and confuse the keyboard focus (ch. 42).
 */
export function buildJsonNodes(value: unknown, collapsed: ReadonlySet<string>): JsonNode {
  const build = (
    current: unknown,
    path: string,
    key: string | null,
    level: number,
  ): JsonNode => {
    const kind = jsonKind(current);
    const isBranch = kind === 'object' || kind === 'array';
    const isCollapsed = isBranch && collapsed.has(path);
    const entries: readonly (readonly [string, unknown])[] =
      kind === 'object'
        ? Object.entries(current as Record<string, unknown>).map(([k, v], index) => [k ?? `${index}`, v] as const)
        : kind === 'array'
          ? (current as readonly unknown[]).map((item, index) => [`${index}`, item] as const)
          : [];
    const children: JsonNode[] = isBranch
      ? entries.map(([childKey, childValue], index) =>
          build(childValue, `${path}.${index}`, kind === 'array' ? null : childKey, level + 1),
        )
      : [];
    const text =
      kind === 'string'
        ? JSON.stringify(current)
        : kind === 'null'
          ? 'null'
          : kind === 'object'
            ? '{'
            : kind === 'array'
              ? '['
              : String(current);
    return { path, key, level, kind, collapsed: isCollapsed, children, text };
  };
  return build(value, 'root', null, 1);
}

/** Flatten the tree into the visible nodes, in document order, honouring collapse state. */
export function visibleJsonNodes(root: JsonNode): JsonNode[] {
  const out: JsonNode[] = [];
  const walk = (node: JsonNode): void => {
    out.push(node);
    if (node.kind !== 'object' && node.kind !== 'array') return;
    if (node.collapsed) return;
    for (const child of node.children) walk(child);
  };
  walk(root);
  return out;
}

export interface JsonViewerProps {
  /** Accessible name for the tree. */
  readonly label?: string;
  readonly value: unknown;
  /** Number of spaces for pretty-printed leaf text (the tree drives semantics, not indentation). */
  readonly space?: number;
  readonly className?: string;
}

/**
 * A navigable JSON tree, not a pretty-printed `<pre>`.
 *
 * Object and array nodes are collapsible with the keyboard:
 *
 *   - ArrowRight expands a collapsed node, or moves to its first child;
 *   - ArrowLeft collapses an expanded node, or moves to its parent;
 *   - ArrowDown / ArrowUp move between visible nodes;
 *   - Home / End jump to the first / last visible node;
 *   - Enter / Space toggle the current node.
 *
 * Only the focused node is tabbable (roving tabindex), so tabbing once into the tree gives the
 * user the whole tree. `aria-expanded` / `aria-level` are set on every object/array node and the
 * collapse summary is rendered as text, so the state is announced rather than inferred.
 */
export function JsonViewer(props: JsonViewerProps): ReactElement {
  const { translate } = useUi();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [focusedPath, setFocusedPath] = useState<string>('root');
  const focusRef = useRef<HTMLElement | null>(null);

  const tree = useMemo(() => buildJsonNodes(props.value, collapsed), [props.value, collapsed]);
  const visible = useMemo(() => visibleJsonNodes(tree), [tree]);

  // Keep keyboard focus on the node that owns it across collapse/expand re-renders. Guarded so a
  // server render (no `document`) still mounts cleanly.
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    if (focusRef.current !== null && document.activeElement !== focusRef.current) {
      focusRef.current.focus();
    }
  }, [focusedPath, collapsed]);

  const toggle = (node: JsonNode): void => {
    if (node.kind !== 'object' && node.kind !== 'array') return;
    const next = new Set(collapsed);
    if (next.has(node.path)) next.delete(node.path);
    else next.add(node.path);
    setCollapsed(next);
    setFocusedPath(node.path);
  };

  const focusAdjacent = (delta: number): void => {
    const index = visible.findIndex((node) => node.path === focusedPath);
    if (index === -1) return;
    const target = visible[index + delta];
    if (target !== undefined) setFocusedPath(target.path);
  };

  const expand = (node: JsonNode): void => {
    if (node.kind !== 'object' && node.kind !== 'array') return;
    if (collapsed.has(node.path)) {
      const next = new Set(collapsed);
      next.delete(node.path);
      setCollapsed(next);
    } else {
      const child = node.children[0];
      if (child !== undefined) setFocusedPath(child.path);
    }
  };

  const collapse = (node: JsonNode): void => {
    if (node.kind !== 'object' && node.kind !== 'array') return;
    if (!collapsed.has(node.path)) {
      const next = new Set(collapsed);
      next.add(node.path);
      setCollapsed(next);
    } else {
      const parentPath = node.path.lastIndexOf('.');
      if (parentPath > 0) setFocusedPath(node.path.slice(0, parentPath));
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent, node: JsonNode): void => {
    // Keydown events from a focused treeitem bubble up to its ancestors; without stopping the
    // propagation the same Arrow/shift would be handled again by an outer branch (e.g. collapsing
    // a child AND its parent — a whole-tree collapse). Guard with stopPropagation (preventDefault
    // alone does not stop React's synthetic-event bubbling).
    event.stopPropagation();
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusAdjacent(+1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusAdjacent(-1);
        break;
      case 'ArrowRight':
        event.preventDefault();
        expand(node);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        collapse(node);
        break;
      case 'Home':
        event.preventDefault();
        setFocusedPath(visible[0]?.path ?? 'root');
        break;
      case 'End':
        event.preventDefault();
        setFocusedPath(visible[visible.length - 1]?.path ?? 'root');
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        toggle(node);
        break;
      default:
        break;
    }
  };

  const renderNode = (node: JsonNode): ReactElement => {
    const isBranch = node.kind === 'object' || node.kind === 'array';
    const focused = node.path === focusedPath;
    const keyLabel = node.key === null ? node.text : `${JSON.stringify(node.key)}: ${node.text}`;
    const announce = isBranch
      ? node.collapsed
        ? translate('foundation.data.json.expand_node', { node: keyLabel })
        : translate('foundation.data.json.collapse_node', { node: keyLabel })
      : keyLabel;
    return createElement(
      'div',
      {
        key: node.path,
        className: cx(
          'ottili-json__node',
          isBranch && 'is-branch',
          node.collapsed && 'is-collapsed',
          focused && 'is-focused',
        ),
        'data-json-path': node.path,
        'data-json-kind': node.kind,
        // The treeitem role rides the node wrapper (not the presentational row) so the DOM is
        // the WAI-ARIA tree shape — tree > treeitem > group > treeitem — with no role-less div
        // between an owner and its owned node (a malformed shape fails axe's
        // aria-required-children at impact serious/critical).
        role: 'treeitem',
        'aria-level': node.level,
        'aria-expanded': isBranch ? (!node.collapsed) : undefined,
        'aria-label': announce,
        tabIndex: focused ? 0 : -1,
        ref: isBranch && focused ? (el: HTMLElement | null): void => { focusRef.current = el; } : undefined,
        onKeyDown: isBranch ? (event: ReactKeyboardEvent) => onKeyDown(event, node) : undefined,
        onClick: isBranch
          ? (event: ReactMouseEvent) => {
              event.stopPropagation();
              toggle(node);
            }
          : undefined,
      },
      createElement(
        'div',
        { className: cx('ottili-json__row', isBranch && 'is-branch') },
        isBranch
          ? createElement('span', { className: 'ottili-json__toggle', 'aria-hidden': 'true' }, node.collapsed ? '▸' : '▾')
          : null,
        createElement(
          'span',
          { className: 'ottili-json__content' },
          node.key === null ? node.text : `${node.key}:`,
        ),
        isBranch && node.collapsed
          ? createElement(
              'span',
              { className: 'ottili-json__summary' },
              node.kind === 'object'
                ? `… ${translate('foundation.data.json.object_keys', { count: String(node.children.length) })}`
                : `… ${translate('foundation.data.json.array_items', { count: String(node.children.length) })}`,
            )
          : !isBranch || node.collapsed
            ? null
            : createElement('span', { className: 'ottili-json__open' }, node.text),
      ),
      isBranch && !node.collapsed
        ? createElement(
            'div',
            { className: 'ottili-json__branch', role: 'group' },
            ...node.children.map((child) => renderNode(child)),
          )
        : null,
    );
  };

  return createElement(
    'div',
    { className: cx('ottili-json', props.className) },
    createElement(
      'div',
      {
        className: 'ottili-json__tree',
        role: 'tree',
        'aria-label': props.label ?? translate('foundation.data.json.tree'),
        'data-json-root': 'true',
      },
      renderNode(tree),
    ),
  );
}

// ------------------------------------------------------------------------------------ CodeBlock

export interface CodeBlockProps {
  /** The code content, rendered inside `<pre><code>`. */
  readonly code: string;
  /** Optional language, exposed as `data-language` for syntax-highlighting tooling. */
  readonly language?: string;
  readonly className?: string;
}

/**
 * A plain, unstyled code block (Foundation ships the unhighlighted version; products layer a
 * highlighter on top). Ported from v1 `data/CodeBlock.tsx`; the only change beyond the class
 * rename is that the accessible name and language are exposed as a labelled group so a screen
 * reader hears what the <pre> holds rather than a nameless wall of text (ch. 55).
 */
export function CodeBlock(props: CodeBlockProps): ReactElement {
  const { translate } = useUi();
  return createElement(
    'pre',
    {
      className: cx('ottili-code-block', props.className),
      'data-language': props.language,
      tabIndex: 0,
      role: 'group',
      'aria-label': `${translate('foundation.code.label')}${props.language !== undefined ? ` (${props.language})` : ''}`,
    },
    createElement('code', null, props.code),
  );
}

// ----------------------------------------------------------------------------------------- Status

export interface StatusProps {
  readonly children: ReactNode;
  /** The semantic status; drives the tone class and the (shared) status dot. */
  readonly status?: StatusName;
  /** Hides the leading dot when the label alone already describes the state. */
  readonly noDot?: boolean;
  readonly className?: string;
}

/**
 * A status label with a leading dot so the meaning is never conveyed by colour alone (§14.17).
 * Ported from v1 `data/Status.tsx` on top of the same `.ottili-status` visual the primitive
 * `StatusPill` uses — `Status` is the generic, labelled variant (any text), `StatusPill` the
 * fixed-`StatusName` one; they share one dot so the platform never presents two status idioms.
 */
export function Status(props: StatusProps): ReactElement {
  const { theme } = useUi();
  const intent = props.status !== undefined ? (theme.status[props.status] ?? 'neutral') : 'neutral';
  return createElement(
    'span',
    {
      className: cx('ottili-status', `ottili-status--${intent}`, props.className),
      'data-status': props.status,
    },
    props.noDot === true
      ? null
      : createElement('span', { className: 'ottili-status__dot', 'aria-hidden': 'true' }),
    props.children,
  );
}

// -------------------------------------------------------------------------------------- KeyValue

export interface KeyValueItem {
  readonly key: string;
  /** The label rendered in the `<dt>`. */
  readonly label: ReactNode;
  /** The value rendered in the `<dd>`. */
  readonly value: ReactNode;
}

export interface KeyValueProps {
  readonly items: readonly KeyValueItem[];
  readonly className?: string;
}

/**
 * A read-only definition list for details panels. Keys and values are data, so the layout is
 * shared but the content is caller-controlled. Ported from v1 `data/KeyValue.tsx` with only the
 * class rename.
 */
export function KeyValue(props: KeyValueProps): ReactElement {
  return createElement(
    'dl',
    { className: cx('ottili-key-value', props.className) },
    ...props.items.map((item) =>
      createElement(
        'div',
        { key: item.key, className: 'ottili-key-value__row' },
        createElement('dt', { className: 'ottili-key-value__key' }, item.label),
        createElement('dd', { className: 'ottili-key-value__value' }, item.value),
      ),
    ),
  );
}

// ----------------------------------------------------------------------------------------- Metric

export type MetricDirection = 'up' | 'down' | 'flat';
export type MetricSentiment = 'positive' | 'negative' | 'neutral';

export interface MetricProps {
  /** Pre-formatted for the reader's locale (§17.2); the component never formats numbers. */
  readonly value: ReactNode;
  /** Change since the comparison period, pre-formatted. */
  readonly delta?: ReactNode;
  /** Which way the number moved — a fact about the data. */
  readonly direction?: MetricDirection;
  /**
   * Whether that movement is good news.
   *
   * Omitted, it is derived from `higherIsBetter`, which defaults to true — the common case.
   */
  readonly sentiment?: MetricSentiment;
  /** False for churn, cost, error rate, days-to-close: metrics where a fall is the win. */
  readonly higherIsBetter?: boolean;
  /** What the delta is measured against. Without it a delta is a number with no meaning. */
  readonly caption?: ReactNode;
  /**
   * Accessible description of the change — what a screen reader hears (colour and an arrow are
   * the same information twice and neither survives a screen reader or a monochrome display).
   * Omitted, a sensible one is built from the direction.
   */
  readonly deltaLabel?: string;
  /** Labels the metric group for assistive technology when the caption is not enough. */
  readonly label?: string;
  readonly className?: string;
}

const DIRECTION_SYMBOL: Readonly<Record<MetricDirection, string>> = { up: '▲', down: '▼', flat: '→' };

/**
 * Decide whether a movement is good news. `direction` is a fact; `sentiment` is an evaluation the
 * metric's owner knows and the component cannot infer — so they are separate inputs.
 */
export function resolveSentiment(
  direction: MetricDirection | undefined,
  higherIsBetter: boolean,
  explicit?: MetricSentiment,
): MetricSentiment {
  if (explicit !== undefined) return explicit;
  if (direction === undefined || direction === 'flat') return 'neutral';
  const good = direction === 'up' ? higherIsBetter : !higherIsBetter;
  return good ? 'positive' : 'negative';
}

/**
 * A key-performance metric. Ported from v1 `data/Metric.tsx` in full — including the fix its own
 * header documents: v1's `.ott-widget__metric` styles colour by direction ("up is green"), which
 * paints genuinely good numbers red on churn/error-rate/days-to-close. `direction` (fact) and
 * `sentiment` (evaluation) are separate; the direction word rides a visually-hidden label so AS
 * hears "up"/"down"/"unchanged" through the catalogue, never a glyph.
 */
export function Metric(props: MetricProps): ReactElement {
  const { translate } = useUi();
  const tone = resolveSentiment(props.direction, props.higherIsBetter ?? true, props.sentiment);
  const WORD: Readonly<Record<MetricDirection, string>> = {
    up: translate('foundation.metric.up'),
    down: translate('foundation.metric.down'),
    flat: translate('foundation.metric.unchanged'),
  };
  const directionLabel = props.deltaLabel ?? ` ${WORD[props.direction ?? 'flat']}`;
  return createElement(
    'div',
    {
      className: cx('ottili-metric', props.className),
      ...(props.label !== undefined ? { role: 'group', 'aria-label': props.label } : {}),
    },
    createElement(
      'div',
      { className: 'ottili-metric__value' },
      props.value,
      props.delta !== undefined && props.delta !== null
        ? createElement(
            'span',
            {
              className: cx('ottili-metric__delta', `is-${tone}`),
              'data-direction': props.direction,
              'data-sentiment': tone,
            },
            props.direction !== undefined
              ? createElement('span', { 'aria-hidden': 'true' }, `${DIRECTION_SYMBOL[props.direction]} `)
              : null,
            props.delta,
            createElement('span', { className: 'ottili-visually-hidden' }, directionLabel),
          )
        : null,
    ),
    props.caption !== undefined && props.caption !== null
      ? createElement('p', { className: 'ottili-metric__caption' }, props.caption)
      : null,
  );
}

// ------------------------------------------------------------------------------------------ Table

export interface Column<T> {
  readonly id: string;
  readonly header: ReactNode;
  /** Cell renderer. Return a string for the common case. */
  readonly cell: (row: T) => ReactNode;
  /** Numeric columns align right so digits line up. */
  readonly align?: 'start' | 'end';
  readonly width?: string;
  readonly sortable?: boolean;
}

export type SortDirection = 'asc' | 'desc';

export interface TableProps {
  readonly caption: string;
  /** Hides the caption visually; it still names the table for assistive technology. */
  readonly captionHidden?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * A plain semantic table for hand-written content. Ported from v1 `data/Table.tsx` with only the
 * class rename; the caption is always in the accessibility tree (visually hidden by default).
 */
export function Table(props: TableProps): ReactElement {
  return createElement(
    'div',
    { className: cx('ottili-table-wrap', props.className) },
    createElement(
      'table',
      { className: 'ottili-table' },
      createElement(
        'caption',
        { className: props.captionHidden === false ? 'ottili-table__caption' : 'ottili-visually-hidden' },
        props.caption,
      ),
      props.children,
    ),
  );
}

export interface DataTableProps<T> {
  readonly columns: readonly Column<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly caption: string;
  /** Hides the caption visually; it still names the table for assistive technology. */
  readonly captionHidden?: boolean;
  readonly loading?: boolean;
  /**
   * `title` defaults to a catalogue string the caller can override (ch. 17.2: Foundation may
   * ship one, but a caller with a translator must be able to override it in every locale).
   */
  readonly error?: { readonly title?: string; readonly message: string; readonly onRetry?: () => void } | null;
  readonly empty?: { readonly title: string; readonly description?: string; readonly action?: ReactNode };
  readonly sort?: { readonly columnId: string; readonly direction: SortDirection } | null;
  readonly onSortChange?: (columnId: string, direction: SortDirection) => void;
  readonly onRowActivate?: (row: T) => void;
  readonly selectedKeys?: readonly string[];
  readonly className?: string;
  /** Rendered after the rows — pagination, totals. */
  readonly footer?: ReactNode;
}

/**
 * The data-driven companion to `Table`: it carries the states a real list always has — loading,
 * empty, error, selection — because a table that only renders rows pushes those four cases back
 * onto every caller (the exact gap that left the legacy dashboard with an unstyled blank area
 * for "no results", SoT §3.2). Ported from v1 `data/Table.tsx`; the error/empty states ride the
 * shared `ErrorState`/`EmptyState` (TASK-0010) and every default string routes through the
 * catalogue. A clickable row is keyboard-reachable (`tabIndex={0}` + Enter/Space activation).
 */
export function DataTable<T>(props: DataTableProps<T>): ReactElement {
  const { translate } = useUi();
  if (props.error != null) {
    const errorProps = props.error;
    const title = errorProps.title ?? translate('foundation.data.error_title');
    return createElement(ErrorState, {
      title,
      description: errorProps.message,
      ...(errorProps.onRetry !== undefined ? { onRetry: errorProps.onRetry } : {}),
    });
  }
  if (props.loading !== true && props.rows.length === 0 && props.empty !== undefined) {
    return createElement(
      EmptyState,
      {
        title: props.empty.title,
        description: props.empty.description,
      },
      props.empty.action,
    );
  }
  return createElement(
    'div',
    { className: cx('ottili-table-wrap', props.className) },
    createElement(
      'table',
      { className: 'ottili-table', 'aria-busy': props.loading === true ? 'true' : undefined },
      createElement(
        'caption',
        { className: props.captionHidden === false ? 'ottili-table__caption' : 'ottili-visually-hidden' },
        props.caption,
      ),
      createElement(
        'thead',
        null,
        createElement(
          'tr',
          null,
          ...props.columns.map((column) => {
            const sorted = props.sort !== null && props.sort !== undefined && props.sort.columnId === column.id
              ? props.sort.direction
              : null;
            return createElement(
              'th',
              {
                key: column.id,
                scope: 'col',
                style: column.width !== undefined ? { width: column.width } : undefined,
                'data-align': column.align ?? 'start',
                'aria-sort': sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined,
              },
              column.sortable === true && props.onSortChange !== undefined
                ? createElement(
                    'button',
                    {
                      type: 'button',
                      className: 'ottili-table__sort',
                      onClick: () => props.onSortChange?.(column.id, sorted === 'asc' ? 'desc' : 'asc'),
                    },
                    column.header,
                    createElement('span', { className: 'ottili-table__sort-glyph', 'aria-hidden': 'true' }, sorted === 'asc' ? '▲' : sorted === 'desc' ? '▼' : '↕'),
                  )
                : column.header,
            );
          }),
        ),
      ),
      createElement(
        'tbody',
        null,
        props.loading === true
          ? Array.from({ length: 5 }, (_, index) =>
              createElement(
                'tr',
                { key: `skeleton-${index}`, className: 'ottili-table__row', 'aria-hidden': 'true' },
                ...props.columns.map((column) =>
                  createElement('td', { key: column.id }, createElement(Skeleton, { variant: 'row', lines: 1 })),
                ),
              ),
            )
          : props.rows.map((row) => {
              const key = props.rowKey(row);
              const selected = props.selectedKeys?.includes(key) ?? false;
              return createElement(
                'tr',
                {
                  key,
                  className: 'ottili-table__row',
                  'data-selected': selected ? 'true' : undefined,
                  'aria-selected': props.selectedKeys !== undefined ? (selected ? 'true' : 'false') : undefined,
                  tabIndex: props.onRowActivate !== undefined ? 0 : undefined,
                  onClick: props.onRowActivate !== undefined ? () => props.onRowActivate?.(row) : undefined,
                  onKeyDown:
                    props.onRowActivate !== undefined
                      ? (event: ReactKeyboardEvent) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            props.onRowActivate?.(row);
                          }
                        }
                      : undefined,
                },
                ...props.columns.map((column) =>
                  createElement('td', { key: column.id, 'data-align': column.align ?? 'start' }, column.cell(row)),
                ),
              );
            }),
      ),
      props.footer !== undefined ? createElement('div', { className: 'ottili-table__footer' }, props.footer) : null,
    ),
  );
}

/* ------------------------------------------------------------------ *
 * WorkbookGrid + WorkbookColumnFilter — SoT ch. 47.8 (Office Spreadsheets)
 *
 * Ported from Foundation v1 `packages/foundation/ui/src/data/WorkbookGrid.tsx`
 * and `.../WorkbookColumnFilter.tsx` on 2026-09-23.
 *
 * What changed from v1: JSX rendered via React.createElement (this package's
 * convention — no .tsx/JSX), the v1 `ott-workbook*`/`ott-button`/`ott-visually-hidden`
 * class names renamed to the package's `.ottili-*` prefix, and every default
 * user-facing string routed through the message catalogue
 * (`foundation.data.workbook.*` in foundation-design/messages.ts, ch. 57) with
 * overridable props (emptyLabel/emptyRowsLabel/loadingLabel). WorkbookColumnFilter
 * is ported as its own exported component (createElement + createPortal).
 *
 * The workbook *data* types (WorkbookCellValue/WorkbookColumn/WorkbookSheet) now
 * live in ./office-workbook.ts (the standalone adapter); this surface imports them
 * and uses their `unknown` values as renderable React nodes where needed. Backend
 * wiring (services/office/office_suite) is out of scope — this grid is controlled:
 * sorting, filtering and editing report through callbacks and `sheets` is the single
 * source of truth. See GAP_AUDIT.md TASK-0018.
 * ------------------------------------------------------------------ */

export type WorkbookSortDirection = 'asc' | 'desc';

export interface WorkbookSort {
  columnId: string;
  direction: WorkbookSortDirection;
}

/**
 * What the caller's most recent sort/filter *request* is doing, expressed in terms of
 * the control rather than of the backend's vocabulary: `applying` (in flight, busy),
 * `denied` (refused, `aria-disabled`), `partial` (applied with caveats), `failed`
 * (did not finish), `applied` (settled), `empty` (nothing reported).
 */
export type WorkbookOperationStatus =
  | 'applying'
  | 'denied'
  | 'partial'
  | 'failed'
  | 'applied'
  | 'empty';

export interface WorkbookOperationState {
  status: WorkbookOperationStatus;
  /** Backend-authored one-line summary, used verbatim (no second source of truth). */
  message?: string;
  /** Column this state belongs to; omitted = sheet-wide. */
  columnId?: string;
  /** Id of an already-rendered state panel that explains this situation. */
  describedBy?: string;
  /** Backend-authored actions that win over the grid's per-status fallback. */
  availableActions?: readonly WorkbookEditAction[];
}

export interface WorkbookEditAction {
  /** Stable id the grid reports through `onEditAction` (e.g. `retry`, `dismiss`). */
  id: string;
  label: string;
  description: string;
  /** Guidance to read rather than a control to press (a still-saving "wait"). */
  advisory: boolean;
}

export interface WorkbookCellChange {
  sheetId: string;
  /** 0-based index into the sheet's data rows. */
  rowIndex: number;
  /** 0-based index into the sheet's data columns. */
  columnIndex: number;
  value: string;
}

export interface WorkbookGridProps {
  sheets: readonly WorkbookSheet[];
  /** Names the workbook for assistive technology. Required. */
  caption: string;
  /** Hides the caption visually; it still names the grid for AT. */
  captionHidden?: boolean;
  /** Label shown when the workbook has no sheets. */
  emptyLabel?: string;
  /** Label shown when the active sheet has columns but no data rows yet. */
  emptyRowsLabel?: string;
  /** Index of the initially active sheet. */
  initialSheet?: number;
  /** When true, cells can be edited inline. Off by default. */
  editable?: boolean;
  /** True while the workbook is being fetched. */
  loading?: boolean;
  /** A fetch/runtime failure. Renders a `role="alert"` error state. */
  error?: ReactNode;
  /** Label shown while `loading` is true. */
  loadingLabel?: string;
  /** Receives every committed edit; the grid is controlled. */
  onCellChange?: (change: WorkbookCellChange) => void;
  /** Override reported dimensions for a high-density window. */
  totalRows?: number;
  totalCols?: number;
  /** The active sort, when the caller drives sorting (controlled). */
  sort?: WorkbookSort | null;
  onSortChange?: (columnId: string, direction: WorkbookSortDirection | null) => void;
  /** The active per-column text filters, keyed by column id (controlled). */
  filters?: Readonly<Record<string, string>>;
  onFilterChange?: (columnId: string, value: string) => void;
  /** What happened to the caller's last sort request. */
  sortState?: WorkbookOperationState | null;
  /** What happened to the caller's last filter request. */
  filterState?: WorkbookOperationState | null;
  /** What happened to the caller's last cell-edit save. */
  editState?: WorkbookOperationState | null;
  onEditAction?: (actionId: string) => void;
  className?: string;
}

export interface WorkbookColumnFilterProps {
  /** Stable id of the column being filtered (for the dialog title / input label). */
  columnId: string;
  /** Plain-text header of the column, used to name the dialog and input. */
  columnHeaderText: string;
  /** The currently committed filter text, used to seed the draft. */
  value: string;
  /** Commit a new filter value (empty string clears the filter). */
  onApply: (value: string) => void;
  /** Remove the filter entirely (sets it to ""). */
  onClear: () => void;
  /** Close the popover without applying (focus returns to the trigger). */
  onClose: () => void;
  /** Backend-authored explanation of the last filter attempt on this column. */
  statusMessage?: string;
  /** The button that opened the popover; focus is returned here on close. */
  triggerRef: React.RefObject<HTMLButtonElement | null>;
}

const WORKBOOK_FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

const PAGE_ROWS = 10;

/** Coerce a node to a plain string for announcements. */
function workbookNodeToText(node: unknown): string {
  if (node == null) return '';
  if (
    typeof node === 'string' ||
    typeof node === 'number' ||
    typeof node === 'boolean'
  ) {
    return String(node);
  }
  return '';
}

/** The canonical Office grid-edit vocabulary (loading/denied/degraded/recoverable/completed). */
const EDIT_STATE_CANONICAL: Readonly<Record<WorkbookOperationStatus, string>> = {
  applying: 'loading',
  denied: 'denied',
  partial: 'degraded',
  failed: 'recoverable',
  applied: 'completed',
  empty: 'empty',
};

/** A control whose operation is in flight or refused must not fire the caller's handler. */
function isOperationBlocking(
  state: WorkbookOperationState | null | undefined,
): boolean {
  return state?.status === 'applying' || state?.status === 'denied';
}

/** Partial/failed operations stay usable but must be visibly and audibly flagged. */
function needsAttention(
  state: WorkbookOperationState | null | undefined,
): boolean {
  return state?.status === 'partial' || state?.status === 'failed';
}

/** Fallback announcement for a refused control when the caller supplied no backend copy. */
function blockedFallbackMessage(
  translate: (key: string) => string,
  operation: 'sort' | 'filter',
  status: WorkbookOperationStatus,
): string {
  const name = translate(
    operation === 'sort'
      ? 'foundation.data.workbook.operation_sort'
      : 'foundation.data.workbook.operation_filter',
  );
  const template =
    status === 'applying'
      ? translate('foundation.data.workbook.operation_applying')
      : translate('foundation.data.workbook.operation_unavailable');
  return fillLabel(template, { operation: name });
}

/**
 * The actions a cell-edit save state leaves available, derived from its status,
 * with labels routed through the catalogue.
 */
function workbookEditActions(
  translate: (key: string) => string,
  state: WorkbookOperationState,
): WorkbookEditAction[] {
  switch (state.status) {
    case 'applying':
      return [
        {
          id: 'wait',
          label: translate('foundation.data.workbook.act_wait_label'),
          description: translate('foundation.data.workbook.act_wait_desc'),
          advisory: true,
        },
      ];
    case 'denied':
    case 'partial':
    case 'applied':
      return [
        {
          id: 'dismiss',
          label: translate('foundation.data.workbook.act_dismiss_label'),
          description: state.message ?? '',
          advisory: false,
        },
      ];
    case 'failed':
      return [
        {
          id: 'retry',
          label: translate('foundation.data.workbook.act_retry_label'),
          description: translate('foundation.data.workbook.act_retry_desc'),
          advisory: false,
        },
      ];
    default:
      return [];
  }
}

/** Coerce a cell value to the editable string form. */
function workbookCellToEditableString(value: WorkbookCellValue): string {
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return String(value);
  }
  return '';
}

/** Whether a cell can be edited through the text editor at all. */
function workbookIsTextEditable(value: WorkbookCellValue): boolean {
  return (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

interface CellCoord {
  r: number;
  c: number;
}

interface EditingCell extends CellCoord {
  sheetId: string;
}

/**
 * WorkbookColumnFilter — the per-column filter popover for WorkbookGrid (port of
 * v1 WorkbookColumnFilter.tsx to createElement + createPortal). A focus-trapped,
 * `role="dialog"` popover portaled to `document.body` that returns focus to its
 * trigger on every exit path.
 */
export function WorkbookColumnFilter({
  columnId,
  columnHeaderText,
  value,
  onApply,
  onClear,
  onClose,
  statusMessage,
  triggerRef,
}: WorkbookColumnFilterProps): ReactElement | null {
  const { translate } = useUi();
  const idBase = useId().replace(/[:]/g, '');
  const labelId = `${idBase}-label`;
  const hintId = `${idBase}-hint`;
  const statusId = `${idBase}-status`;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [draft, setDraft] = useState(value);
  const name = columnHeaderText || 'column';
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  const close = () => {
    onClose();
    triggerRef.current?.focus();
  };

  const apply = () => {
    onApply(draft.trim());
    close();
  };

  const clear = () => {
    setDraft('');
    onClear();
  };

  // Position the dialog and focus the input before paint, so a keyboard user lands
  // typing immediately and there is no positional flash.
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const rect = trigger?.getBoundingClientRect();
    if (rect && typeof window !== 'undefined') {
      const margin = 8;
      const maxWidth = Math.min(320, window.innerWidth - margin * 2);
      let left = rect.left;
      if (left + maxWidth > window.innerWidth - margin) {
        left = Math.max(margin, window.innerWidth - maxWidth - margin);
      }
      setCoords({ top: rect.bottom + 4, left });
    }
    inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Dismiss on an outside click, but never on the trigger itself.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (dialogRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      event.preventDefault();
      close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === 'Tab') {
      const nodes = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(WORKBOOK_FOCUSABLE) ?? [],
      );
      if (nodes.length === 0) return;
      const first = nodes[0]!;
      const last = nodes[nodes.length - 1]!;
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const portalTarget = typeof document !== 'undefined' ? document.body : null;
  if (!portalTarget) return null;

  return createPortal(
    createElement(
      'div',
      {
        ref: dialogRef,
        className: 'ottili-workbook__filter-pop',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': labelId,
        onKeyDown,
        style: coords
          ? { position: 'fixed', top: coords.top, left: coords.left, right: 'auto' }
          : undefined,
      },
      createElement(
        'p',
        { id: labelId, className: 'ottili-workbook__filter-pop-title' },
        fillLabel(translate('foundation.data.workbook.filter_title'), { column: name }),
      ),
      createElement(
        'p',
        { id: hintId, className: 'ottili-visually-hidden' },
        translate('foundation.data.workbook.filter_hint'),
      ),
      statusMessage
        ? createElement(
            'p',
            { id: statusId, className: 'ottili-workbook__filter-pop-status', role: 'status' },
            statusMessage,
          )
        : null,
      createElement('input', {
        ref: inputRef,
        type: 'text',
        className: 'ottili-workbook__filter-input',
        'aria-label': fillLabel(translate('foundation.data.workbook.filter_input'), {
          column: name,
        }),
        'aria-describedby': statusMessage ? `${statusId} ${hintId}` : hintId,
        value: draft,
        placeholder: translate('foundation.data.workbook.filter_placeholder'),
        onChange: (event) => setDraft(event.target.value),
        onKeyDown: (event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            apply();
          }
        },
      }),
      createElement(
        'div',
        { className: 'ottili-workbook__filter-actions' },
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-button ottili-button--secondary',
            onClick: apply,
          },
          translate('foundation.data.workbook.filter_apply'),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-button ottili-button--secondary',
            onClick: clear,
            disabled: draft.length === 0 && value.length === 0,
          },
          translate('foundation.data.workbook.filter_clear'),
        ),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-button ottili-button--ghost',
            onClick: close,
          },
          translate('foundation.data.workbook.filter_cancel'),
        ),
      ),
    ),
    portalTarget,
  );
}

/**
 * WorkbookGrid — SoT ch. 47.8 (Office Spreadsheets).
 *
 * A multi-sheet grid a user can read, scan and (when `editable`) edit. `role="grid"`
 * with `aria-rowcount`/`aria-colcount`, a single roving focus driven by the arrow
 * keys, sheet tabs, sortable/filterable column headers, and a controlled edit-save
 * lifecycle. Backend wiring is out of scope: sorting/filtering/editing report through
 * callbacks and `sheets` stays the single source of truth (see GAP_AUDIT TASK-0018).
 */
export function WorkbookGrid(props: WorkbookGridProps): ReactElement {
  const {
    sheets,
    caption,
    captionHidden = true,
    emptyLabel,
    emptyRowsLabel,
    initialSheet = 0,
    editable = false,
    loading = false,
    error,
    loadingLabel,
    onCellChange,
    totalRows,
    totalCols,
    sort = null,
    onSortChange,
    filters,
    onFilterChange,
    sortState = null,
    filterState = null,
    editState = null,
    onEditAction,
    className,
  } = props;

  const { translate } = useUi();
  const emptyLabelText = emptyLabel ?? translate('foundation.data.workbook.empty');
  const emptyRowsLabelText =
    emptyRowsLabel ?? translate('foundation.data.workbook.empty_rows');
  const loadingLabelText =
    loadingLabel ?? translate('foundation.data.workbook.loading');

  const baseId = useId().replace(/[:]/g, '');
  const gridId = `${baseId}-grid`;
  const tablistId = `${baseId}-tabs`;

  const [activeSheet, setActiveSheet] = useState(() =>
    Math.min(Math.max(initialSheet, 0), Math.max(sheets.length - 1, 0)),
  );
  const sheetIndex =
    sheets.length > 0 ? Math.min(Math.max(activeSheet, 0), sheets.length - 1) : 0;
  const sheet = sheets.length > 0 ? sheets[sheetIndex] : undefined;
  const columns = (sheet?.columns ?? []) as readonly WorkbookColumn[];
  const rows = sheet?.rows ?? [];
  const lastRow = Math.max(rows.length - 1, 0);
  const lastCol = Math.max(columns.length, 0);
  const hasCells = rows.length > 0 && columns.length > 0;

  const [active, setActive] = useState<CellCoord>({ r: 0, c: 1 });
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [draft, setDraft] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [openFilter, setOpenFilter] = useState<{
    columnId: string;
    trigger: HTMLButtonElement;
  } | null>(null);

  const gridRef = useRef<HTMLTableElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const finalizedRef = useRef(false);
  const editingRef = useRef(false);
  const selectAllRef = useRef(false);

  const cellId = useCallback(
    (r: number, c: number) => `${baseId}-r${r}-c${c}`,
    [baseId],
  );

  const editTarget: EditingCell | null =
    editing &&
    editable &&
    hasCells &&
    !loading &&
    error == null &&
    sheet != null &&
    editing.sheetId === sheet.id &&
    editing.r >= 0 &&
    editing.r <= lastRow &&
    editing.c >= 1 &&
    editing.c <= lastCol
      ? editing
      : null;

  // Announce the lifecycle of the cell-edit save when it changes (deduped by signature).
  const prevEditStateSig = useRef<string | null>(null);
  useEffect(() => {
    if (!editState) {
      prevEditStateSig.current = null;
      return;
    }
    const sig = `${editState.status}:${editState.message ?? ''}`;
    if (sig === prevEditStateSig.current) return;
    prevEditStateSig.current = sig;
    const msg = editState.message;
    switch (editState.status) {
      case 'applying':
        setAnnouncement(msg ?? translate('foundation.data.workbook.save_applying'));
        break;
      case 'denied':
        setAnnouncement(msg ?? translate('foundation.data.workbook.save_denied'));
        break;
      case 'partial':
        setAnnouncement(msg ?? translate('foundation.data.workbook.save_partial'));
        break;
      case 'failed':
        setAnnouncement(msg ?? translate('foundation.data.workbook.save_failed'));
        break;
      case 'applied':
        setAnnouncement(msg ?? translate('foundation.data.workbook.save_applied'));
        break;
      default:
        break;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editState]);

  // Abandon an edit whose anchor cell (or edit permission) disappeared.
  useEffect(() => {
    if (!editing || editTarget) return;
    finalizedRef.current = true;
    editingRef.current = false;
    setEditing(null);
    setAnnouncement(
      editable
        ? translate('foundation.data.workbook.edit_gone')
        : translate('foundation.data.workbook.editing_unavailable'),
    );
    gridRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, editTarget, editable]);

  // Move focus into the inline editor synchronously as it mounts.
  useLayoutEffect(() => {
    if (editTarget && inputRef.current) {
      inputRef.current.focus();
      if (selectAllRef.current) inputRef.current.select();
    }
  }, [editTarget]);

  const announceCell = useCallback(
    (coord: CellCoord): string => {
      if (!hasCells) return '';
      const header = workbookNodeToText(columns[coord.c - 1]?.header);
      const value = rows[coord.r]?.[coord.c - 1];
      const valueText = workbookIsTextEditable(value)
        ? workbookCellToEditableString(value) || translate('foundation.data.workbook.empty_rows')
        : '';
      const suffix = valueText ? `: ${valueText}` : '';
      const template = header
        ? translate('foundation.data.workbook.row_announce')
        : translate('foundation.data.workbook.row_announce_pos');
      return fillLabel(template, {
        row: String(coord.r + 1),
        column: header ? String(header) : String(coord.c),
        suffix,
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasCells, columns, rows],
  );

  const clampActive = useCallback(
    (next: CellCoord): CellCoord => {
      const minCol = lastCol >= 1 ? 1 : 0;
      return {
        r: Math.min(Math.max(next.r, 0), lastRow),
        c: Math.min(Math.max(next.c, minCol), lastCol),
      };
    },
    [lastRow, lastCol],
  );

  const activeCoord = clampActive(active);
  const activeId = hasCells ? cellId(activeCoord.r, activeCoord.c) : undefined;
  const navigatedRef = useRef(false);

  useLayoutEffect(() => {
    if (editing || !activeId || !navigatedRef.current) return;
    const el = document.getElementById(activeId);
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } catch {
        /* non-visual environments may not implement layout scrolling */
      }
    }
  }, [activeId, editing]);

  const moveActive = useCallback(
    (delta: (from: CellCoord) => CellCoord) => {
      navigatedRef.current = true;
      setActive((prev) => {
        const next = clampActive(delta(clampActive(prev)));
        setAnnouncement(announceCell(next));
        return next;
      });
    },
    [clampActive, announceCell],
  );

  const beginEdit = useCallback(
    (seed?: string, coord?: CellCoord) => {
      if (!editable || !hasCells || !sheet) return;
      if (editBlocked) {
        setAnnouncement(editState?.message ?? translate('foundation.data.workbook.cant_edit_now'));
        return;
      }
      const target = coord ?? activeCoord;
      if (target.c < 1 || target.c > lastCol) return;
      if (!rows[target.r]) return;
      const current = rows[target.r]?.[target.c - 1];
      if (!workbookIsTextEditable(current)) {
        setAnnouncement(translate('foundation.data.workbook.not_text_editable'));
        return;
      }
      finalizedRef.current = false;
      editingRef.current = true;
      selectAllRef.current = seed === undefined;
      setDraft(seed ?? workbookCellToEditableString(rows[target.r]?.[target.c - 1]));
      setEditing({ sheetId: sheet.id, r: target.r, c: target.c });
      const header = workbookNodeToText(columns[target.c - 1]?.header);
      if (header) {
        setAnnouncement(
          fillLabel(translate('foundation.data.workbook.editing_announce'), {
            column: String(header),
            row: String(target.r + 1),
          }),
        );
      } else {
        setAnnouncement(
          fillLabel(translate('foundation.data.workbook.editing_row_announce'), {
            row: String(target.r + 1),
          }),
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editable, hasCells, sheet, activeCoord.r, activeCoord.c, lastCol, rows, columns],
  );

  const commitEdit = useCallback(
    (direction: 'down' | 'right' | 'none') => {
      if (!editTarget) return;
      finalizedRef.current = true;
      editingRef.current = false;
      const columnIndex = editTarget.c - 1;
      const header = workbookNodeToText(columns[columnIndex]?.header);
      if (columnIndex >= 0 && onCellChange) {
        onCellChange({
          sheetId: editTarget.sheetId,
          rowIndex: editTarget.r,
          columnIndex,
          value: draft,
        });
      }
      setEditing(null);
      const next =
        direction === 'down'
          ? clampActive({ r: editTarget.r + 1, c: editTarget.c })
          : direction === 'right'
            ? clampActive({ r: editTarget.r, c: editTarget.c + 1 })
            : clampActive(editTarget);
      setActive(next);
      gridRef.current?.focus();
      if (header) {
        setAnnouncement(
          fillLabel(translate('foundation.data.workbook.committed_announce'), {
            column: String(header),
            row: String(editTarget.r + 1),
          }),
        );
      } else {
        setAnnouncement(
          fillLabel(translate('foundation.data.workbook.committed_row_announce'), {
            row: String(editTarget.r + 1),
          }),
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editTarget, draft, onCellChange, clampActive, columns],
  );

  const cancelEdit = useCallback(() => {
    finalizedRef.current = true;
    editingRef.current = false;
    setEditing(null);
    gridRef.current?.focus();
    setAnnouncement(translate('foundation.data.workbook.edit_cancelled_announce'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filterTriggerRef = useRef<HTMLButtonElement | null>(null);

  const headerTextFor = useCallback(
    (columnIdToFind: string): string =>
      workbookNodeToText(columns.find((col) => col.id === columnIdToFind)?.header),
    [columns],
  );

  const stateForColumn = useCallback(
    (
      state: WorkbookOperationState | null,
      columnIdToFind: string,
    ): WorkbookOperationState | null => {
      if (!state) return null;
      if (state.columnId != null && state.columnId !== columnIdToFind) return null;
      return state;
    },
    [],
  );

  const refuseOperation = useCallback(
    (operation: 'sort' | 'filter', state: WorkbookOperationState) => {
      setAnnouncement(
        state.message ?? blockedFallbackMessage(translate, operation, state.status),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const handleSortActivate = useCallback(
    (columnIdToFind: string, currentDir: WorkbookSortDirection | null) => {
      const scoped = stateForColumn(sortState, columnIdToFind);
      if (scoped && isOperationBlocking(scoped)) {
        refuseOperation('sort', scoped);
        return;
      }
      if (!onSortChange) return;
      const next: WorkbookSortDirection | null =
        currentDir === null ? 'asc' : currentDir === 'asc' ? 'desc' : null;
      onSortChange(columnIdToFind, next);
      const label = headerTextFor(columnIdToFind) || 'column';
      setAnnouncement(
        next
          ? fillLabel(translate('foundation.data.workbook.sorted_announce'), {
              column: label,
              direction:
                next === 'asc'
                  ? translate('foundation.data.workbook.sort_asc_direction')
                  : translate('foundation.data.workbook.sort_desc_direction'),
            })
          : fillLabel(translate('foundation.data.workbook.clear_sort_announce'), {
              column: label,
            }),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onSortChange, headerTextFor, sortState, stateForColumn, refuseOperation],
  );

  const applyFilter = useCallback(
    (columnIdToFind: string, value: string) => {
      if (!onFilterChange) return;
      onFilterChange(columnIdToFind, value);
      const label = headerTextFor(columnIdToFind) || 'column';
      setAnnouncement(
        value
          ? fillLabel(translate('foundation.data.workbook.filter_applied_announce'), {
              column: label,
            })
          : fillLabel(translate('foundation.data.workbook.filter_cleared_announce'), {
              column: label,
            }),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onFilterChange, headerTextFor],
  );

  const clearFilter = useCallback(
    (columnIdToFind: string) => {
      if (!onFilterChange) return;
      onFilterChange(columnIdToFind, '');
      const label = headerTextFor(columnIdToFind) || 'column';
      setAnnouncement(
        fillLabel(translate('foundation.data.workbook.filter_cleared_announce'), {
          column: label,
        }),
      );
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onFilterChange, headerTextFor],
  );

  const onGridKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLTableElement>) => {
      if (editing || editingRef.current) return;
      const gridTarget = event.target as HTMLElement;
      if (gridTarget.closest('button, input, textarea, select, [role="dialog"]')) return;
      const { key, ctrlKey, metaKey } = event;
      const mod = ctrlKey || metaKey;

      switch (key) {
        case 'ArrowDown':
          event.preventDefault();
          moveActive((from) =>
            mod ? { r: lastRow, c: from.c } : { r: from.r + 1, c: from.c },
          );
          return;
        case 'ArrowUp':
          event.preventDefault();
          moveActive((from) =>
            mod ? { r: 0, c: from.c } : { r: from.r - 1, c: from.c },
          );
          return;
        case 'ArrowRight':
          event.preventDefault();
          moveActive((from) =>
            mod ? { r: from.r, c: lastCol } : { r: from.r, c: from.c + 1 },
          );
          return;
        case 'ArrowLeft':
          event.preventDefault();
          moveActive((from) =>
            mod ? { r: from.r, c: 1 } : { r: from.r, c: from.c - 1 },
          );
          return;
        case 'Home':
          event.preventDefault();
          moveActive((from) => (mod ? { r: 0, c: 0 } : { r: from.r, c: 0 }));
          return;
        case 'End':
          event.preventDefault();
          moveActive((from) =>
            mod ? { r: lastRow, c: lastCol } : { r: from.r, c: lastCol },
          );
          return;
        case 'PageDown':
          event.preventDefault();
          moveActive((from) => ({ r: from.r + PAGE_ROWS, c: from.c }));
          return;
        case 'PageUp':
          event.preventDefault();
          moveActive((from) => ({ r: from.r - PAGE_ROWS, c: from.c }));
          return;
        case 'Enter':
        case 'F2':
          if (editable && hasCells) {
            event.preventDefault();
            beginEdit();
          }
          return;
        default:
          if (
            editable &&
            hasCells &&
            key.length === 1 &&
            !mod &&
            !event.altKey
          ) {
            event.preventDefault();
            beginEdit(key);
          }
      }
    },
    [editing, editable, hasCells, beginEdit, moveActive, lastRow, lastCol],
  );

  const switchSheet = useCallback(
    (index: number) => {
      setActiveSheet(index);
      setActive({
        r: 0,
        c: (sheets[index]?.columns.length ?? 0) >= 1 ? 1 : 0,
      });
      setEditing(null);
      editingRef.current = false;
      finalizedRef.current = true;
      const name = sheets[index]?.name;
      if (name) {
        setAnnouncement(
          fillLabel(translate('foundation.data.workbook.switched_to'), { name }),
        );
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sheets],
  );

  const onTabListKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const count = sheets.length;
      if (count <= 1) return;
      let next = sheetIndex;
      switch (event.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          next = (sheetIndex + 1) % count;
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          next = (sheetIndex - 1 + count) % count;
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = count - 1;
          break;
        default:
          return;
      }
      event.preventDefault();
      switchSheet(next);
      const tab = document.getElementById(`${tablistId}-tab-${next}`);
      tab?.focus();
    },
    [sheetIndex, sheets.length, switchSheet, tablistId],
  );

  const captionId = `${baseId}-caption`;
  const hintId = `${baseId}-editor-hint`;
  const captionNode = createElement(
    'span',
    {
      className: captionHidden ? 'ottili-visually-hidden' : 'ottili-workbook__caption',
      id: captionId,
    },
    caption,
  );

  const wrapperClasses = ['ottili-workbook', className ?? '']
    .filter(Boolean)
    .join(' ');

  // What the asynchronous state has to say, if anything. A string error is announced; a caller that
  // passes rich content (a retry button, say) keeps the visible element and is not announced twice.
  const asyncMessage =
    error != null
      ? typeof error === 'string'
        ? error
        : ''
      : loading
        ? loadingLabelText
        : sheets.length === 0
          ? emptyLabelText
          : '';

  const liveRegion = createElement(
    'div',
    {
      className: 'ottili-visually-hidden',
      role: 'status',
      'aria-live': 'polite',
      'aria-atomic': 'true',
    },
    asyncMessage === '' ? announcement : asyncMessage,
  );

  /*
   * ONE root for all four renders, and two reasons it cannot be four.
   *
   * `aria-labelledby` is *prohibited* on a roleless element (ARIA 1.2), so the caption the loading
   * and error branches pointed at was being named to nobody — axe reports the node
   * `aria-prohibited-attr` and declines to decide, and a screen reader discards the name outright.
   * `role="region"` makes the name real and matches `SCROLL_REGION_PROPS`, the pattern the grid's
   * own scroll region already uses for the same job.
   *
   * And a live region announces a *change to its contents*. Four separate roots means the
   * `__loading`, `__error` and `__empty` elements were each mounted together with their text, so a
   * workbook that started loading, failed, or came back empty announced nothing at all — which is
   * the defect this pass is about, found here by the new `async` Lab family rather than by a reader.
   */
  const shell = (...children: ReactNode[]): ReactElement =>
    createElement(
      'div',
      {
        className: wrapperClasses,
        role: 'region',
        'aria-busy': loading ? 'true' : undefined,
        'aria-labelledby': captionId,
      },
      captionNode,
      liveRegion,
      ...children,
    );

  if (error != null) {
    return shell(createElement('div', { className: 'ottili-workbook__error' }, error));
  }

  if (loading) {
    return shell(
      createElement('div', { className: 'ottili-workbook__loading' }, loadingLabelText),
    );
  }

  if (sheets.length === 0) {
    return shell(createElement('div', { className: 'ottili-workbook__empty' }, emptyLabelText));
  }

  const ariaRowCount =
    Math.max(sheet?.totalRows ?? totalRows ?? rows.length, rows.length) + 1;
  const ariaColCount =
    Math.max(sheet?.totalCols ?? totalCols ?? columns.length, columns.length) + 1;

  const navShortcuts =
    'ArrowUp ArrowDown ArrowLeft ArrowRight Home End PageUp PageDown Control+Home Control+End Control+ArrowUp Control+ArrowDown Control+ArrowLeft Control+ArrowRight';
  const keyShortcuts = editable ? `${navShortcuts} Enter F2` : navShortcuts;

  const operationApplying =
    sortState?.status === 'applying' || filterState?.status === 'applying';

  const editApplying = editState?.status === 'applying';
  const editBlocked = isOperationBlocking(editState);
  const editNeedsAttention = needsAttention(editState);
  const editMessageId = `${baseId}-edit-state`;

  const editorHint = createElement(
    'p',
    { id: hintId, className: 'ottili-visually-hidden' },
    translate('foundation.data.workbook.editor_hint'),
  );
  const tabList =
    sheets.length > 1
      ? createElement(
          'div',
          {
            className: 'ottili-workbook__tabs',
            role: 'tablist',
            'aria-label': translate('foundation.data.workbook.tabs_label'),
            id: tablistId,
            onKeyDown: onTabListKeyDown,
          },
          ...sheets.map((s, index) =>
            createElement(
              'button',
              {
                key: s.id,
                type: 'button',
                id: `${tablistId}-tab-${index}`,
                role: 'tab',
                'aria-selected': index === sheetIndex,
                'aria-controls': gridId,
                tabIndex: index === sheetIndex ? 0 : -1,
                className: 'ottili-workbook__tab',
                onClick: () => switchSheet(index),
              },
              s.name,
            ),
          ),
        )
      : null;

  // column header cells
  const headerCells = columns.map((column, c) => {
    const sortDir = sort?.columnId === column.id ? sort.direction : null;
    const filterValue = filters?.[column.id] ?? '';
    const headerText = workbookNodeToText(column.header);
    const headerLabel = headerText || `Column ${c + 1}`;
    const ariaSort:
      | 'ascending'
      | 'descending'
      | 'none'
      | undefined = column.sortable
      ? sortDir === 'asc'
        ? 'ascending'
        : sortDir === 'desc'
          ? 'descending'
          : 'none'
      : undefined;
    const filterOpen = openFilter?.columnId === column.id;
    const columnSortState = column.sortable
      ? stateForColumn(sortState, column.id)
      : null;
    const columnFilterState = column.filterable
      ? stateForColumn(filterState, column.id)
      : null;
    const sortBlocked = isOperationBlocking(columnSortState);
    const filterBlocked = isOperationBlocking(columnFilterState);
    const sortMessageId =
      columnSortState?.message && !columnSortState.describedBy
        ? `${baseId}-col-${c}-sort-state`
        : undefined;
    const filterMessageId =
      columnFilterState?.message && !columnFilterState.describedBy
        ? `${baseId}-col-${c}-filter-state`
        : undefined;

    const sortButton =
      column.sortable === true
        ? createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-workbook__sort',
              'aria-label': sortDir
                ? sortDir === 'asc'
                  ? fillLabel(translate('foundation.data.workbook.sorted_asc'), {
                      column: headerLabel,
                    })
                  : fillLabel(translate('foundation.data.workbook.sorted_desc'), {
                      column: headerLabel,
                    })
                : fillLabel(translate('foundation.data.workbook.sort_by'), {
                    column: headerLabel,
                  }),
              'aria-pressed': sortDir != null,
              'aria-busy':
                columnSortState?.status === 'applying' ? true : undefined,
              'aria-disabled': sortBlocked ? true : undefined,
              'aria-describedby':
                columnSortState?.describedBy ?? sortMessageId,
              'data-status': columnSortState?.status,
              'data-needs-attention': needsAttention(columnSortState)
                ? 'true'
                : undefined,
              onClick: () => handleSortActivate(column.id, sortDir),
            },
            createElement(
              'span',
              { className: 'ottili-workbook__sort-glyph', 'aria-hidden': 'true' },
              sortDir === 'asc' ? '▲' : sortDir === 'desc' ? '▼' : '↕',
            ),
          )
        : null;

    const sortHidden =
      sortMessageId &&
      columnSortState?.message
        ? createElement(
            'span',
            { id: sortMessageId, className: 'ottili-visually-hidden' },
            columnSortState.message,
          )
        : null;

    const filterButton =
      column.filterable === true
        ? createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-workbook__filter',
              'aria-label': filterValue
                ? fillLabel(translate('foundation.data.workbook.filter_active'), {
                    column: headerLabel,
                    value: filterValue,
                  })
                : fillLabel(translate('foundation.data.workbook.filter_by'), {
                    column: headerLabel,
                  }),
              'aria-haspopup': 'dialog',
              'aria-expanded': filterOpen,
              'aria-pressed': filterValue.length > 0,
              'aria-busy':
                columnFilterState?.status === 'applying' ? true : undefined,
              'aria-disabled': filterBlocked ? true : undefined,
              'aria-describedby':
                columnFilterState?.describedBy ?? filterMessageId,
              'data-status': columnFilterState?.status,
              'data-needs-attention': needsAttention(columnFilterState)
                ? 'true'
                : undefined,
              onClick: (event) => {
                if (filterOpen) {
                  setOpenFilter(null);
                  return;
                }
                if (
                  columnFilterState &&
                  isOperationBlocking(columnFilterState)
                ) {
                  refuseOperation('filter', columnFilterState);
                  return;
                }
                const trigger = event.currentTarget as HTMLButtonElement;
                filterTriggerRef.current = trigger;
                setOpenFilter({
                  columnId: column.id,
                  trigger,
                });
              },
            },
            createElement(
              'svg',
              {
                className: 'ottili-workbook__filter-glyph',
                viewBox: '0 0 16 16',
                width: '1em',
                height: '1em',
                'aria-hidden': 'true',
                focusable: 'false',
              },
              createElement('path', {
                d: 'M2 3.5h12L9.5 9v4l-3 1.5v-5.5z',
                fill: 'currentColor',
              }),
            ),
          )
        : null;

    const filterHidden =
      filterMessageId && columnFilterState?.message
        ? createElement(
            'span',
            { id: filterMessageId, className: 'ottili-visually-hidden' },
            columnFilterState.message,
          )
        : null;

    const filterPopover =
      column.filterable && filterOpen
        ? (() => {
            const statusMsg = needsAttention(columnFilterState)
              ? columnFilterState?.message
              : undefined;
            const filterProps: WorkbookColumnFilterProps = {
              columnId: column.id,
              columnHeaderText: headerText,
              value: filterValue,
              triggerRef: filterTriggerRef,
              onApply: (value: string) => applyFilter(column.id, value),
              onClear: () => clearFilter(column.id),
              onClose: () => setOpenFilter(null),
            };
            if (statusMsg) filterProps.statusMessage = statusMsg;
            return createElement(WorkbookColumnFilter, filterProps);
          })()
        : null;

    return createElement(
      'th',
      {
        key: column.id,
        role: 'columnheader',
        scope: 'col',
        id: `${baseId}-col-${c}`,
        'aria-colindex': c + 2,
        'aria-sort': ariaSort,
        'aria-label':
          column.sortable || column.filterable ? headerLabel : undefined,
        className: 'ottili-workbook__colhead',
        'data-align': column.align ?? 'start',
        style: column.width ? { width: column.width } : undefined,
      },
      createElement(
        'span',
        { className: 'ottili-workbook__colhead-inner' },
        createElement(
          'span',
          { className: 'ottili-workbook__colhead-label' },
          column.header as ReactNode,
        ),
        sortButton,
        sortHidden,
        filterButton,
        filterHidden,
        filterPopover,
      ),
    );
  });

  const bodyRows = rows.map((row, r) => {
    const cells = columns.map((column, c) => {
      const isActive = activeCoord.r === r && activeCoord.c === c + 1;
      const isEditing =
        editTarget != null && editTarget.r === r && editTarget.c === c + 1;
      const value = row[c];
      const cellClass =
        'ottili-workbook__cell' +
        (isActive ? ' ottili-workbook__cell--active' : '') +
        (isEditing ? ' ottili-workbook__cell--editing' : '');
      const headerText = workbookNodeToText(column.header);
      return createElement(
        'td',
        {
          key: column.id,
          role: 'gridcell',
          id: cellId(r, c + 1),
          'aria-colindex': c + 2,
          'aria-readonly': editable ? undefined : true,
          'aria-selected': isActive || undefined,
          className: cellClass,
          'data-align': column.align ?? 'start',
          'data-cell': true,
          'data-r': r,
          'data-c': c + 1,
        },
        isEditing
          ? createElement('input', {
              ref: inputRef,
              type: 'text',
              className: 'ottili-workbook__editor',
              'aria-label': headerText
                ? fillLabel(translate('foundation.data.workbook.edit_cell_label'), {
                    column: String(headerText),
                    row: String(r + 1),
                  })
                : fillLabel(translate('foundation.data.workbook.edit_cell_label'), {
                    column: String(r + 1),
                    row: String(r + 1),
                  }),
              'aria-describedby': hintId,
              value: draft,
              onChange: (e) => setDraft(e.target.value),
              onKeyDown: (e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitEdit('down');
                } else if (e.key === 'Tab') {
                  e.preventDefault();
                  commitEdit('right');
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelEdit();
                }
              },
              onBlur: () => {
                if (!finalizedRef.current) commitEdit('none');
              },
            })
          : (value as ReactNode),
      );
    });

    return createElement(
      'tr',
      { key: r, role: 'row', 'aria-rowindex': r + 2 },
      createElement(
        'th',
        {
          role: 'rowheader',
          scope: 'row',
          id: cellId(r, 0),
          'aria-colindex': 1,
          className: 'ottili-workbook__rowhead',
          'data-cell': true,
          'data-r': r,
          'data-c': 0,
        },
        r + 1,
      ),
      ...cells,
    );
  });

  const emptyRowsState =
    rows.length === 0
      ? createElement(
          'div',
          { className: 'ottili-workbook__empty', role: 'status' },
          emptyRowsLabelText,
        )
      : null;

  // edit-state banner
  const editStateNode =
    editState != null
      ? (() => {
          const status: WorkbookOperationStatus = editState.status;
          const tone =
            status === 'denied'
              ? 'error'
              : status === 'applying'
                ? 'info'
                : status === 'applied'
                  ? 'success'
                  : status === 'empty'
                    ? 'neutral'
                    : 'warning';
          const isAlert =
            status === 'denied' || status === 'failed' || status === 'partial';
          const canonical = EDIT_STATE_CANONICAL[status] ?? status;
          const actions =
            editState.availableActions && editState.availableActions.length > 0
              ? [...editState.availableActions]
              : workbookEditActions(translate, editState);
          const controls = onEditAction
            ? actions.filter((action) => !action.advisory)
            : [];
          const advisories = actions.filter((action) => action.advisory);
          const retryNote =
            status === 'failed'
              ? translate('foundation.data.workbook.retry_note')
              : null;

          return createElement(
            'div',
            {
              id: editMessageId,
              className: 'ottili-workbook__edit-state',
              role: isAlert ? 'alert' : 'status',
              'data-status': status,
              'data-state': canonical,
              'data-tone': tone,
              'data-needs-attention': editNeedsAttention ? 'true' : undefined,
              'aria-busy': editApplying ? true : undefined,
            },
            createElement(
              'p',
              { className: 'ottili-workbook__edit-message' },
              editState.message ?? DEFAULT_EDIT_MESSAGE(translate, status),
            ),
            retryNote
              ? createElement(
                  'p',
                  {
                    className: 'ottili-workbook__edit-support',
                    'data-retry-note': 'true',
                  },
                  retryNote,
                )
              : null,
            ...advisories.map((action) =>
              createElement(
                'p',
                {
                  key: action.id,
                  className: 'ottili-workbook__edit-support',
                  'data-advisory': action.id,
                },
                action.description || action.label,
              ),
            ),
            controls.length > 0
              ? createElement(
                  'div',
                  { className: 'ottili-workbook__edit-actions' },
                  ...controls.map((action) => {
                    const descId = `${editMessageId}-${action.id}-desc`;
                    return createElement(
                      'div',
                      {
                        key: action.id,
                        className: 'ottili-workbook__edit-action-item',
                      },
                      createElement(
                        'button',
                        {
                          type: 'button',
                          className: 'ottili-button ottili-button--secondary',
                          onClick: () => onEditAction?.(action.id),
                          'aria-describedby': action.description
                            ? descId
                            : undefined,
                        },
                        action.label,
                      ),
                      action.description
                        ? createElement(
                            'span',
                            { id: descId, className: 'ottili-workbook__edit-support' },
                            action.description,
                          )
                        : null,
                    );
                  }),
                )
              : null,
          );
        })()
      : null;

  return shell(
    editorHint,
    tabList,
    createElement(
      'div',
      {
        className: 'ottili-workbook__scroll',
        role: 'tabpanel',
        id: gridId,
        'aria-labelledby':
          sheets.length > 1 ? `${tablistId}-tab-${sheetIndex}` : undefined,
        'aria-label': sheets.length > 1 ? undefined : sheet?.name,
      },
      createElement(
        'table',
        {
          className: 'ottili-workbook__grid',
          role: 'grid',
          'aria-labelledby': captionId,
          'aria-describedby': editState ? editMessageId : undefined,
          'aria-rowcount': ariaRowCount,
          'aria-colcount': ariaColCount,
          'aria-readonly': editable ? undefined : true,
          'aria-activedescendant': activeId,
          'aria-busy': operationApplying || editApplying ? true : undefined,
          'aria-keyshortcuts': keyShortcuts,
          tabIndex: 0,
          ref: gridRef,
          onKeyDown: onGridKeyDown,
          onClick: (event: ReactMouseEvent<HTMLTableElement>) => {
            if (inputRef.current?.contains(event.target as Node)) return;
            const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-cell]');
            if (!cell) return;
            const dataR = Number(cell.dataset.r);
            const dataC = Number(cell.dataset.c);
            if (!Number.isNaN(dataR) && !Number.isNaN(dataC)) {
              navigatedRef.current = true;
              setActive(clampActive({ r: dataR, c: dataC === 0 ? 1 : dataC }));
              gridRef.current?.focus();
            }
          },
          onDoubleClick: (event: ReactMouseEvent<HTMLTableElement>) => {
            if (!editable) return;
            if (inputRef.current?.contains(event.target as Node)) return;
            const cell = (event.target as HTMLElement).closest<HTMLElement>('[data-cell]');
            if (!cell) return;
            const dataR = Number(cell.dataset.r);
            const dataC = Number(cell.dataset.c);
            if (!Number.isNaN(dataR) && !Number.isNaN(dataC) && dataC >= 1) {
              setActive({ r: dataR, c: dataC });
              beginEdit(undefined, { r: dataR, c: dataC });
            }
          },
        },
        createElement(
          'thead',
          null,
          createElement(
            'tr',
            { role: 'row', 'aria-rowindex': 1 },
            createElement(
              'th',
              {
                role: 'columnheader',
                scope: 'col',
                className: 'ottili-workbook__corner',
                'aria-colindex': 1,
                id: `${baseId}-corner`,
              },
              createElement(
                'span',
                { className: 'ottili-visually-hidden' },
                translate('foundation.data.workbook.row_label'),
              ),
            ),
            ...headerCells,
          ),
        ),
        createElement('tbody', null, ...bodyRows),
      ),
      emptyRowsState,
    ),
    editStateNode,
  );
}

function DEFAULT_EDIT_MESSAGE(
  translate: (key: string) => string,
  status: WorkbookOperationStatus,
): string {
  switch (status) {
    case 'applying':
      return translate('foundation.data.workbook.save_applying');
    case 'denied':
    case 'partial':
      return translate('foundation.data.workbook.save_denied');
    case 'failed':
      return translate('foundation.data.workbook.save_failed');
    case 'applied':
      return translate('foundation.data.workbook.save_applied');
    default:
      return translate('foundation.data.workbook.save_empty');
  }
}

export type { WorkbookColumn, WorkbookSheet, WorkbookCellValue } from './office-workbook.js';

/* ----------------------------------------------------------------- table cells (v1) */

/** How many deterministic tints entity tiles cycle through (`color.entity.0..7`). */
export const ENTITY_TINTS = 8;

/**
 * A stable tint for a name: the same company gets the same colour on every screen and in every
 * session, without storing anything. FNV-1a over the UTF-16 code units, modulo the tint count.
 */
export function entityTint(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i += 1) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % ENTITY_TINTS;
}

export interface EntityTileProps {
  readonly name: string;
  /** A logo element (an <img> from Platform Files). Absent means initials on a tint. */
  readonly logo?: ReactNode;
  readonly size?: 'sm' | 'md' | 'lg';
}

/** The square initials (or logo) tile in front of a company or record. */
export function EntityTile(props: EntityTileProps): ReactElement {
  return createElement(
    'span',
    {
      className: cx(
        'ottili-entity-tile',
        `ottili-entity-tile--${props.size ?? 'md'}`,
        props.logo === undefined && `ottili-entity-tile--tint-${entityTint(props.name)}`,
      ),
      'aria-hidden': 'true',
    },
    props.logo ?? initialsOf(props.name),
  );
}

/** A two-line entity cell: tile, name, and an optional secondary line. One row, no sub-rows. */
export function EntityCell(props: {
  readonly name: string;
  readonly secondary?: ReactNode;
  readonly logo?: ReactNode;
  readonly href?: string;
}): ReactElement {
  const title = props.href === undefined
    ? createElement('span', { className: 'ottili-entity-cell__name' }, props.name)
    : createElement('a', { className: 'ottili-entity-cell__name', href: props.href }, props.name);
  return createElement(
    'span',
    // The full name on hover: a long name is truncated in the cell (DESIGN_BRIEF §5.6).
    { className: 'ottili-entity-cell', title: props.name },
    createElement(EntityTile, { name: props.name, logo: props.logo, size: 'sm' }),
    createElement(
      'span',
      { className: 'ottili-entity-cell__text' },
      title,
      props.secondary === undefined
        ? null
        : createElement('span', { className: 'ottili-entity-cell__secondary' }, props.secondary),
    ),
  );
}

/** A person: avatar (initials) and name. */
export function PersonCell(props: { readonly name: string; readonly secondary?: ReactNode }): ReactElement {
  return createElement(
    'span',
    { className: 'ottili-person-cell' },
    createElement(Avatar, { name: props.name }),
    createElement(
      'span',
      { className: 'ottili-entity-cell__text' },
      createElement('span', { className: 'ottili-person-cell__name' }, props.name),
      props.secondary === undefined
        ? null
        : createElement('span', { className: 'ottili-entity-cell__secondary' }, props.secondary),
    ),
  );
}

/** A calendar date in the company locale, with a calendar icon. Never a US date in a German UI. */
export function DateCell(props: {
  readonly value: string;
  readonly withIcon?: boolean;
  /** A second line under the date ("Quote sent"); it may wrap. */
  readonly secondary?: ReactNode;
}): ReactElement {
  const { localization } = useUi();
  // "02 Oct 2026" / "02. Okt. 2026": a short month reads faster in a column than 02.10.2026.
  const when = displayInstant(props.value, localization, { day: '2-digit', month: 'short', year: 'numeric' });
  const time = createElement('time', { dateTime: when.dateTime }, when.text);
  return createElement(
    'span',
    { className: cx('ottili-date-cell', props.secondary !== undefined && 'ottili-date-cell--stacked') },
    props.withIcon === false ? null : createElement(Icon, { name: 'calendar', size: 16, className: 'ottili-date-cell__icon' }),
    props.secondary === undefined
      ? time
      : createElement(
          'span',
          { className: 'ottili-date-cell__text' },
          time,
          createElement('span', { className: 'ottili-date-cell__secondary' }, props.secondary),
        ),
  );
}

/** Money from integer minor units in the company currency, symbol format, tabular figures. */
export function MoneyCell(props: {
  readonly minorUnits: number;
  readonly currencyDisplay?: 'symbol' | 'code';
  /**
   * `whole` rounds to whole currency units ("16.800 €") for estimates and pipeline values where
   * cents are noise; one column uses one precision. Default `minor` ("16.800,00 €").
   */
  readonly precision?: 'minor' | 'whole';
}): ReactElement {
  const { localization } = useUi();
  const company = localization ?? DEFAULT_LOCALIZATION;
  const whole = props.precision === 'whole' ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {};
  const text =
    props.currencyDisplay === 'code' || props.precision === 'whole'
      ? new Intl.NumberFormat(company.locale, {
          style: 'currency',
          currency: company.currency,
          currencyDisplay: props.currencyDisplay === 'code' ? 'code' : 'symbol',
          ...whole,
        }).format(props.minorUnits / 100)
      : formatMoney(props.minorUnits, company);
  return createElement('span', { className: 'ottili-money-cell' }, text);
}

/** A reference id (D-10400) in the mono companion face. */
export function ReferenceCell(props: { readonly value: string }): ReactElement {
  return createElement('span', { className: 'ottili-reference-cell' }, props.value);
}

/** The fallback when no company localization is provided: English, UTC, US dollars. */
const DEFAULT_LOCALIZATION: Localization = { locale: 'en', timezone: 'UTC', currency: 'USD' };

/** An ISO-8601 instant (date-time) or calendar date. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}(?:[T ][0-9:.]+(?:Z|[+-]\d{2}:?\d{2})?)?$/;

/**
 * Show a timestamp in the company's locale and time zone (v1). A value that is already a
 * display string (the pre-v1 contract let callers pass one) is shown as given, so nobody who
 * pre-formatted breaks; a value that is ISO-8601 is formatted, so nobody sees `2026-10-02T09:00Z`.
 */
export function displayInstant(
  value: string,
  localization: Localization | undefined,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
): { readonly text: string; readonly dateTime: string | undefined } {
  if (!ISO_INSTANT.test(value)) return { text: value, dateTime: undefined };
  const dateOnly = value.length === 10;
  try {
    return {
      text: formatDateTime(
        dateOnly ? `${value}T12:00:00Z` : value,
        localization ?? DEFAULT_LOCALIZATION,
        dateOnly
          ? options.dateStyle === undefined && options.timeStyle === undefined && options.hour === undefined
            ? options
            : { dateStyle: options.dateStyle ?? 'medium' }
          : options,
      ),
      dateTime: value,
    };
  } catch {
    return { text: value, dateTime: undefined };
  }
}

