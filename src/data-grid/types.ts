'use client';
// @ottili/foundation-ui — subpath "./data-grid/types"
//
// The type contract of the virtualised data grid (PLT-W1-58). Every public prop, event,
// slot and hook signature in this package is declared here. Internal helpers that are not
// exported from index.ts live next to their implementation and are not part of this file.
//
// SSR-safe: types are plain interfaces and type aliases — no runtime, no side effects.

// ---------------------------------------------------------------------------
// Sort
// ---------------------------------------------------------------------------

/** A single sort key the server understands. The grid never sorts in the browser:
// the server does, and the grid only asks. */
export type DataGridSortDirection = 'asc' | 'desc';

export interface DataGridSort {
  readonly columnId: string;
  readonly direction: DataGridSortDirection;
}

export interface DataGridSortRequest {
  readonly columnId: string;
  readonly direction: DataGridSortDirection;
}

// ---------------------------------------------------------------------------
// Keyset (stable) cursors
// ---------------------------------------------------------------------------

/** A keyset cursor is a base64url of a JSON object holding the sort columns of the
// last row of the previous page. It is stable across filter/sort changes because it
// encodes the actual row values, never a page number. */
export interface DataGridKeysetCursor {
  readonly values: Readonly<Record<string, unknown>>;
  readonly direction: DataGridSortDirection;
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

export interface DataGridPaginationState {
  readonly page: number;
  readonly pageSize: number;
  readonly totalCount: number;
  readonly cursor?: string;
  readonly hasMore?: boolean;
}

// ---------------------------------------------------------------------------
// Columns
// ---------------------------------------------------------------------------

export type DataGridColumnPin = false | 'left' | 'right';

export interface DataGridColumnGroup {
  readonly id: string;
  readonly title: string;
  readonly columnIds: readonly string[];
}

export interface DataGridColumn<T = unknown> {
  readonly id: string;
  readonly title: string;
  readonly accessor?: string | ((row: T) => unknown);
  readonly width?: number;
  readonly minWidth?: number;
  readonly maxWidth?: number;
  readonly resizable?: boolean;
  readonly reorderable?: boolean;
  readonly pinnable?: boolean;
  readonly hideable?: boolean;
  readonly pin?: DataGridColumnPin;
  readonly visible?: boolean;
  readonly sortable?: boolean;
  readonly filterable?: boolean;
  readonly group?: string;
  readonly align?: 'left' | 'right' | 'center';
  readonly headerTooltip?: string;
  readonly cellTooltip?: (row: T) => string | undefined;
  readonly cellClassName?: string;
  readonly formatter?: (value: unknown, row: T) => string;
  readonly editor?: DataGridInlineEdit<T>;
}

export interface DataGridColumnState {
  readonly order: readonly string[];
  readonly widths: Readonly<Record<string, number>>;
  readonly visibility: Readonly<Record<string, boolean>>;
  readonly pins: Readonly<Record<string, DataGridColumnPin>>;
  readonly groups: readonly DataGridColumnGroup[];
}

// ---------------------------------------------------------------------------
// Selection
// ---------------------------------------------------------------------------

export interface DataGridBulkAction {
  readonly id: string;
  readonly label: string;
  readonly icon?: string;
  readonly destructive?: boolean;
  readonly confirmation?: string;
  readonly onSelect: (keys: readonly string[]) => void | Promise<void>;
}

// ---------------------------------------------------------------------------
// Inline editing
// ---------------------------------------------------------------------------

export type DataGridInlineEdit<T> = {
  readonly type: 'text' | 'number' | 'select' | 'date' | 'checkbox';
  readonly initialValue?: (row: T) => unknown;
  readonly validate?: (value: unknown, row: T) => string | null;
  readonly commit: (row: T, value: unknown) => T | Promise<T>;
  readonly options?: readonly { label: string; value: string }[];
};

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

export interface DataGridRow<T = unknown> {
  readonly key: string;
  readonly data: T;
  readonly ariaLabel?: string;
  readonly ariaDescribedBy?: string;
}

export type DataGridRowReader<T> = (row: T, index: number) => DataGridRow<T>;

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

export type DataGridExportFormat = 'csv' | 'json' | 'xlsx';

export interface DataGridExportRequest {
  readonly format: DataGridExportFormat;
  readonly scope: 'page' | 'selection' | 'all';
  readonly columns?: readonly string[];
  readonly filename?: string;
}

export interface DataGridExportResult {
  readonly ok: true;
  readonly format: DataGridExportFormat;
  readonly filename: string;
  readonly byteLength: number;
  readonly url?: string;
  readonly cancelled?: false;
}

// ---------------------------------------------------------------------------
// Density
// ---------------------------------------------------------------------------

export type DataGridDensity = 'compact' | 'comfortable' | 'spacious';

// ---------------------------------------------------------------------------
// Labels — every visible string in the grid comes through here. No hard-coded text.
// ---------------------------------------------------------------------------

export interface DataGridLabels {
  readonly toolbar: string;
  readonly bulkActions: string;
  readonly loading: string;
  readonly errorTitle: string;
  readonly selectAll: string;
  readonly selectAllPage: string;
  readonly selectRow: string;
  readonly selectRowNumber: (row: number) => string;
  readonly selectedCount: (count: number) => string;
  readonly showingRange: (from: number, to: number, total: number) => string;
  readonly sortAscending: string;
  readonly sortDescending: string;
  readonly toggleColumns: string;
  readonly columnOptions: (column: string) => string;
  readonly columnsMenu: string;
  readonly rowActions: string;
  readonly actions: string;
  readonly resizeColumn: (column: string) => string;
  readonly pinColumnStart: (column: string) => string;
  readonly pinColumnEnd: (column: string) => string;
  readonly unpinColumn: (column: string) => string;
  readonly moveColumnStart: (column: string) => string;
  readonly moveColumnEnd: (column: string) => string;
  readonly filters: string;
  readonly treeErrorTitle: string;
}

// ---------------------------------------------------------------------------
// Live region
// ---------------------------------------------------------------------------

export interface DataGridLiveRegionAnnouncement {
  readonly id: string;
  readonly message: string;
  readonly politeness?: 'polite' | 'assertive';
  readonly timestamp: number;
}

export interface DataGridLiveRegionHandle {
  readonly announce: (message: string, politeness?: 'polite' | 'assertive') => void;
  readonly clear: () => void;
}

// ---------------------------------------------------------------------------
// Persisted column state
// ---------------------------------------------------------------------------

export interface DataGridPersistedState {
  readonly version: 1;
  readonly columnState: DataGridColumnState;
  readonly density: DataGridDensity;
}

export type DataGridRestoreOutcome =
  | { ok: true; state: DataGridPersistedState }
  | { ok: false; reason: string };

// ---------------------------------------------------------------------------
// Component props
// ---------------------------------------------------------------------------

export interface DataGridProps<T = unknown> {
  readonly columns: readonly DataGridColumn<T>[];
  readonly rows: readonly T[];
  readonly rowKey: (row: T) => string;
  readonly caption: string;
  readonly captionHidden?: boolean;
  readonly loading?: boolean;
  readonly error?: { readonly title?: string; readonly message: string; readonly onRetry?: () => void } | null;
  readonly empty?: { readonly title: string; readonly description?: string; readonly action?: React.ReactNode };
  readonly sort?: DataGridSort | null;
  readonly onSortChange?: (columnId: string, direction: DataGridSortDirection) => void;
  readonly columnVisibility?: Readonly<Record<string, boolean>>;
  readonly onColumnVisibilityChange?: (columnId: string, visible: boolean) => void;
  readonly selectedKeys?: readonly string[];
  readonly onSelectionChange?: (keys: readonly string[]) => void;
  readonly bulkActions?: readonly DataGridBulkAction[];
  readonly pagination?: DataGridPaginationState;
  readonly onPaginationChange?: (next: DataGridPaginationState) => void;
  readonly onRowActivate?: (row: T) => void;
  readonly rowActions?: (row: T) => React.ReactNode;
  readonly stickyHeader?: boolean;
  readonly columnState?: DataGridColumnState;
  readonly onColumnStateChange?: (next: DataGridColumnState) => void;
  readonly virtualization?: { readonly rowHeight: number; readonly viewportHeight: number; readonly overscan?: number };
  readonly density?: DataGridDensity;
  readonly onDensityChange?: (density: DataGridDensity) => void;
  readonly labels?: Partial<DataGridLabels>;
  readonly className?: string;
  readonly children?: React.ReactNode;
}

export interface DataGridAriaGridProps {
  readonly 'aria-label': string;
  readonly 'aria-labelledby'?: string;
  readonly role: 'grid';
  readonly tabIndex: number;
  readonly 'aria-rowcount': number;
  readonly 'aria-colcount': number;
  readonly 'aria-multiselectable': boolean;
  readonly 'aria-readonly': boolean;
  readonly 'aria-busy': boolean;
}

export interface DataGridHeaderCellProps<T = unknown> {
  readonly column: DataGridColumn<T>;
  readonly sort: DataGridSort | null;
  readonly onSort: (columnId: string, direction: DataGridSortDirection) => void;
  readonly onPin: (columnId: string, pin: DataGridColumnPin) => void;
  readonly onVisibility: (columnId: string, visible: boolean) => void;
  readonly onResize: (columnId: string, width: number) => void;
  readonly onMenuOpen: (columnId: string) => void;
  readonly menuOpen: boolean;
  readonly labels: DataGridLabels;
}

export interface DataGridBodyCellProps<T = unknown> {
  readonly row: T;
  readonly rowKey: string;
  readonly column: DataGridColumn<T>;
  readonly selected: boolean;
  readonly focused: boolean;
  readonly editing: boolean;
  readonly onEdit: (value: unknown) => void;
  readonly onCommit: (value: unknown) => void;
  readonly onCancel: () => void;
  readonly onActivate: () => void;
  readonly labels: DataGridLabels;
}

export interface DataGridRowProps<T = unknown> {
  readonly row: T;
  readonly rowKey: string;
  readonly index: number;
  readonly selected: boolean;
  readonly focused: boolean;
  readonly onActivate: () => void;
  readonly onSelectionChange: (key: string, selected: boolean) => void;
  readonly rowActions?: (row: T) => React.ReactNode;
  readonly labels: DataGridLabels;
  readonly children: React.ReactNode;
}

export interface DataGridToolbarProps {
  readonly labels: DataGridLabels;
  readonly selectedCount: number;
  readonly onClearSelection: () => void;
  readonly bulkActions: readonly DataGridBulkAction[];
  readonly onExport: (request: DataGridExportRequest) => void;
  readonly onDensityChange: (density: DataGridDensity) => void;
  readonly density: DataGridDensity;
  readonly columnPicker: React.ReactNode;
  readonly children?: React.ReactNode;
}

export interface DataGridColumnMenuProps {
  readonly column: DataGridColumn;
  readonly open: boolean;
  readonly anchor: { x: number; y: number } | null;
  readonly onClose: () => void;
  readonly onPin: (pin: DataGridColumnPin) => void;
  readonly onVisibility: (visible: boolean) => void;
  readonly onSort: (direction: DataGridSortDirection) => void;
  readonly labels: DataGridLabels;
  readonly children?: React.ReactNode;
}

export interface DataGridEmptyStateProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: React.ReactNode;
  readonly labels: DataGridLabels;
}

export interface DataGridLoadingStateProps {
  readonly labels: DataGridLabels;
  readonly message?: string;
}

export interface DataGridErrorStateProps {
  readonly title: string;
  readonly message: string;
  readonly onRetry?: () => void;
  readonly labels: DataGridLabels;
}

export interface DataGridExportMenuProps {
  readonly open: boolean;
  readonly anchor: { x: number; y: number } | null;
  readonly onClose: () => void;
  readonly onExport: (request: DataGridExportRequest) => void;
  readonly labels: DataGridLabels;
  readonly scope: 'page' | 'selection' | 'all';
  readonly onScopeChange: (scope: 'page' | 'selection' | 'all') => void;
  readonly formats: readonly DataGridExportFormat[];
}

export interface DataGridDensitySwitcherProps {
  readonly density: DataGridDensity;
  readonly onChange: (density: DataGridDensity) => void;
  readonly labels: DataGridLabels;
}

// ---------------------------------------------------------------------------
// Live region component props
// ---------------------------------------------------------------------------

export interface DataGridLiveRegionProps {
  readonly announcement: DataGridLiveRegionAnnouncement | null;
  readonly onConsumed: () => void;
  readonly children?: React.ReactNode;
}

// ---------------------------------------------------------------------------
// Cell position and editing state
// ---------------------------------------------------------------------------

export interface DataGridCellPosition {
  readonly rowKey: string;
  readonly columnId: string;
  readonly rowIndex: number;
  readonly colIndex: number;
}

export interface DataGridCellEditState {
  readonly position: DataGridCellPosition;
  readonly value: unknown;
  readonly error: string | null;
  readonly submitting: boolean;
}

// ---------------------------------------------------------------------------
// Selection state
// ---------------------------------------------------------------------------

export interface DataGridSelectionState {
  readonly keys: ReadonlySet<string>;
  readonly indeterminate: boolean;
  readonly allSelected: boolean;
}

// ---------------------------------------------------------------------------
// Column drag state
// ---------------------------------------------------------------------------

export interface DataGridColumnDragState {
  readonly dragging: boolean;
  readonly dragColumnId: string | null;
  readonly dropColumnId: string | null;
  readonly dropPosition: 'before' | 'after' | null;
}

// ---------------------------------------------------------------------------
// Column menu state
// ---------------------------------------------------------------------------

export interface DataGridColumnMenuState {
  readonly open: boolean;
  readonly columnId: string | null;
  readonly anchor: { x: number; y: number } | null;
}

// ---------------------------------------------------------------------------
// Export state
// ---------------------------------------------------------------------------

export interface DataGridExportState {
  readonly open: boolean;
  readonly anchor: { x: number; y: number } | null;
  readonly scope: 'page' | 'selection' | 'all';
  readonly formats: readonly DataGridExportFormat[];
  readonly busy: boolean;
  readonly result: DataGridExportResult | null;
  readonly error: string | null;
}

// ---------------------------------------------------------------------------
// Density state
// ---------------------------------------------------------------------------

export interface DataGridDensityState {
  readonly density: DataGridDensity;
  readonly available: readonly DataGridDensity[];
}

// ---------------------------------------------------------------------------
// Card (responsive fallback) breakpoint
// ---------------------------------------------------------------------------

export type DataGridCardBreakpoint = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

// ---------------------------------------------------------------------------
// ARIA grid handle — what consumers get back from the grid ref
// ---------------------------------------------------------------------------

export interface DataGridAriaGridHandle {
  readonly focusCell: (position: Partial<DataGridCellPosition>) => void;
  readonly focusFirstCell: () => void;
  readonly focusLastCell: () => void;
  readonly scrollCellIntoView: (position: Partial<DataGridCellPosition>) => void;
  readonly announce: (message: string, politeness?: 'polite' | 'assertive') => void;
}
