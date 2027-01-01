/**
 * DataGrid column state — order, width, pinning (mission §5).
 *
 * Pure functions, deliberately separate from the component. Column state is the part users
 * *persist*: a resized column that snaps back on reload, or a reorder that a second tab does not
 * see, is the failure mode. Keeping the transitions here means a product can store
 * `DataGridColumnState` in Foundation preferences and replay it, and it means the ordering and
 * clamping rules are unit-testable without a DOM.
 *
 * Ported from Foundation v1 (packages/foundation/ui/src/data/grid-columns.ts) unchanged -- a
 * real gap, zero dependencies, no v2 equivalent found anywhere. v1's own test coverage was
 * only indirect, through datagrid-enterprise.test.tsx rendering the actual DataGrid component
 * -- which foundation-2.1 has not ported. This package's own test exercises these functions
 * directly instead.
 */

/** Where a column is frozen. `null` scrolls with the body. */
export type ColumnPin = "start" | "end" | null;

export interface DataGridColumnState {
  /** Column ids in display order. Ids absent from a grid's columns are ignored on apply. */
  order?: readonly string[];
  /** Pixel widths by column id. */
  widths?: Readonly<Record<string, number>>;
  /** Pinned side by column id. */
  pinned?: Readonly<Record<string, ColumnPin>>;
  /** Hidden columns, shared with the existing `columnVisibility` prop. */
  hidden?: Readonly<Record<string, boolean>>;
}

/** A column as far as the layout is concerned. */
export interface LayoutColumn {
  id: string;
  width?: string;
}

export const MIN_COLUMN_WIDTH = 64;
export const MAX_COLUMN_WIDTH = 960;
/** Keyboard resize step. One press should be perceptible but not jump a whole column. */
export const COLUMN_RESIZE_STEP = 16;

/**
 * Clamps a width to something usable.
 *
 * A column narrower than ~64px shows an ellipsis and nothing else, which is not a smaller column
 * but an unreadable one; past ~960px a single column pushes every other off-screen. Enforced here
 * rather than in CSS so a persisted value cannot restore an unusable layout.
 */
export function clampColumnWidth(width: number): number {
  if (!Number.isFinite(width)) return MIN_COLUMN_WIDTH;
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, Math.round(width)));
}

/**
 * Applies a saved order to the grid's actual columns.
 *
 * Ids in `order` that the grid no longer has are dropped, and columns the order does not mention
 * keep their declared position *after* the ordered ones. That is what makes a persisted order
 * survive a release that adds or removes a column — without it, adding a column to the product
 * would make every saved layout drop it silently.
 */
export function applyColumnOrder<T extends LayoutColumn>(
  columns: readonly T[],
  order: readonly string[] | undefined,
): readonly T[] {
  if (!order || order.length === 0) return columns;
  const byId = new Map(columns.map((column) => [column.id, column]));
  const ordered: T[] = [];
  for (const id of order) {
    const column = byId.get(id);
    if (column) {
      ordered.push(column);
      byId.delete(id);
    }
  }
  // Anything the saved order did not mention keeps its declared order at the end.
  for (const column of columns) if (byId.has(column.id)) ordered.push(column);
  return ordered;
}

/**
 * Moves a column by `delta` positions within the visible order.
 *
 * Returns the full id order so the caller can persist one value. Clamped rather than wrapping:
 * a user pressing "move left" on the first column expects nothing to happen, not a jump to the end.
 */
export function moveColumn(
  order: readonly string[],
  columnId: string,
  delta: number,
): readonly string[] {
  const from = order.indexOf(columnId);
  if (from === -1) return order;
  const to = Math.min(order.length - 1, Math.max(0, from + delta));
  if (to === from) return order;
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, columnId);
  return next;
}

/**
 * Sorts columns so pinned-start come first and pinned-end last, preserving relative order within
 * each group.
 *
 * Pinning has to reorder rather than only style: a `position: sticky` column that is visually
 * frozen but sits third in the DOM leaves a screen-reader user hearing the columns in a different
 * order from the one they see.
 */
export function applyColumnPinning<T extends LayoutColumn>(
  columns: readonly T[],
  pinned: Readonly<Record<string, ColumnPin>> | undefined,
): readonly T[] {
  if (!pinned) return columns;
  const start: T[] = [];
  const middle: T[] = [];
  const end: T[] = [];
  for (const column of columns) {
    const side = pinned[column.id] ?? null;
    if (side === "start") start.push(column);
    else if (side === "end") end.push(column);
    else middle.push(column);
  }
  return [...start, ...middle, ...end];
}

export interface ResolvedColumnLayout<T extends LayoutColumn> {
  columns: readonly T[];
  /** Cumulative left offset per pinned-start column, so each sticks beside the previous one. */
  startOffsets: Readonly<Record<string, number>>;
  /** Cumulative right offset per pinned-end column. */
  endOffsets: Readonly<Record<string, number>>;
}

/**
 * The final column list plus the sticky offsets pinning needs.
 *
 * Offsets are cumulative because two pinned columns must not stack on top of each other: the
 * second one's `left` is the first one's width. Computed from the resolved widths, so a resize of
 * a pinned column moves the ones beside it.
 */
export function resolveColumnLayout<T extends LayoutColumn>(
  columns: readonly T[],
  state: DataGridColumnState | undefined,
  defaultWidth = 160,
): ResolvedColumnLayout<T> {
  const visible = state?.hidden
    ? columns.filter((column) => state.hidden![column.id] !== true)
    : columns;
  const ordered = applyColumnPinning(applyColumnOrder(visible, state?.order), state?.pinned);

  const widthOf = (id: string): number => {
    const stored = state?.widths?.[id];
    if (typeof stored === "number") return clampColumnWidth(stored);
    return defaultWidth;
  };

  const startOffsets: Record<string, number> = {};
  let runningStart = 0;
  for (const column of ordered) {
    if ((state?.pinned?.[column.id] ?? null) !== "start") continue;
    startOffsets[column.id] = runningStart;
    runningStart += widthOf(column.id);
  }

  const endOffsets: Record<string, number> = {};
  let runningEnd = 0;
  // Right to left: the last column sits at offset 0 from the right edge.
  for (const column of [...ordered].reverse()) {
    if ((state?.pinned?.[column.id] ?? null) !== "end") continue;
    endOffsets[column.id] = runningEnd;
    runningEnd += widthOf(column.id);
  }

  return { columns: ordered, startOffsets, endOffsets };
}

/**
 * Windowing maths for row virtualization.
 *
 * A real calculation rather than a decorative one: `startIndex`/`endIndex` are what actually get
 * rendered, and `paddingTop`/`paddingBottom` reserve the space of the rows that are not, so the
 * scrollbar length and position stay truthful. `overscan` renders a few rows beyond the viewport
 * so scrolling does not reveal blank space before React commits.
 */
export interface VirtualWindow {
  startIndex: number;
  endIndex: number;
  paddingTop: number;
  paddingBottom: number;
}

export function computeVirtualWindow(options: {
  rowCount: number;
  rowHeight: number;
  viewportHeight: number;
  scrollTop: number;
  overscan?: number;
}): VirtualWindow {
  const { rowCount, rowHeight, viewportHeight, scrollTop } = options;
  const overscan = options.overscan ?? 6;

  if (rowCount === 0 || rowHeight <= 0 || viewportHeight <= 0) {
    return { startIndex: 0, endIndex: Math.max(0, rowCount - 1), paddingTop: 0, paddingBottom: 0 };
  }

  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const visibleCount = Math.ceil(viewportHeight / rowHeight);

  const startIndex = Math.max(0, first - overscan);
  const endIndex = Math.min(rowCount - 1, first + visibleCount + overscan);

  return {
    startIndex,
    endIndex,
    paddingTop: startIndex * rowHeight,
    // The space below is what keeps the scroll range equal to the full dataset. Getting this
    // wrong is how a virtualized table ends up unable to scroll to its last row.
    paddingBottom: Math.max(0, (rowCount - 1 - endIndex) * rowHeight),
  };
}

/**
 * Roving-tabindex helpers for a DataGrid body/header region (Blueprint chs 14-19).
 *
 * A grid body is a single Tab stop; the active cell is the one with `tabIndex: 0` and the
 * rest are `-1`. Moving focus moves the Tab stop rather than forcing the user to Tab through
 * every cell. These helpers are pure and DOM-free so a product can store the focused cell id
 * in a preference and replay it.
 */
export interface RovingTabIndex {
  /** id of the currently focused cell. */
  readonly focusedCellId: string;
  /** map every cell id -> true iff it is the single Tab stop. */
  readonly tabIndices: Readonly<Record<string, number>>;
}

/**
 * Build a stable cell id from a row index and column id.
 *
 * `rowIndex` is 0-based within the *rendered* window; the grid reports `aria-rowindex` over
 * the whole dataset separately. Keeping these apart means a product can persist the focused
 * cell without also persisting the virtual window.
 */
export function focusableCellId({ rowIndex, columnId }: { rowIndex: number; columnId?: string }): string {
  return `${rowIndex}:${columnId ?? 'row'}`;
}

/**
 * Compute the next focused cell id for a roving-tabindex move.
 *
 * `direction: 'row'` advances the column within the same row (ArrowRight/Left);
 * `direction: 'column'` advances the row within the same column (ArrowDown/Up). Wrapping at
 * the edge is deliberate: a grid is a 2-D widget and a user pressing ArrowDown on the last
 * row expects to land on the first row of that column, not to do nothing.
 */
export function rovingTabIndex(opts: {
  focusedCellId: string;
  cellIds: readonly string[];
  direction?: 'row' | 'column';
  rowCount?: number;
  colCount?: number;
}): RovingTabIndex {
  const { focusedCellId: current, cellIds, direction = 'row', rowCount = 0, colCount = 0 } = opts;
  const idx = cellIds.indexOf(current);
  const fallback = cellIds.length > 0 ? (cellIds[0] as string) : current;
  if (idx === -1) {
    return {
      focusedCellId: fallback,
      tabIndices: Object.fromEntries(cellIds.map((id) => [id, id === fallback ? 0 : -1])),
    };
  }
  const parts = current.split(':');
  const r = parseInt(parts[0] ?? "0", 10);
  const cStr = parts.slice(1).join(':');
  const c = colCount > 0 ? parseInt(cStr, 10) : -1;
  let next = current;
  if (direction === 'row') {
    const nc = c >= 0 ? c + 1 : idx + 1;
    if (nc >= 0 && nc < colCount) next = `${r}:${nc}`;
  } else {
    const nr = r + 1;
    if (nr >= 0 && nr < rowCount) next = `${nr}:${cStr}`;
    else if (rowCount > 0) next = `0:${cStr}`;
  }
  if (!cellIds.includes(next)) next = current;
  return {
    focusedCellId: next,
    tabIndices: Object.fromEntries(cellIds.map((id) => [id, id === next ? 0 : -1])),
  };
}

/**
 * Minimum interactive target size (WCAG 2.5.5 Target Size is a "success criterion" at AA level
 * for pointer targets >= 24px; Foundation's own threshold is 44px, the size a finger needs to
 * reliably hit without a tremor). Applied as a CSS class so a product can override the token
 * without touching the component.
 */
export const MIN_TARGET_SIZE = 44;
export function targetSizeClass(extra?: string): string {
  return ['ottili-min-target', extra].filter(Boolean).join(' ');
}
