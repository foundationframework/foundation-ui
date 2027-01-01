/**
 * Backend → surface adapter — SoT §47.8.
 *
 * The Office Spreadsheets backend (`services/unified_api/office_suite`) serves a workbook as
 * *separate* responses: an `OfficeSheetResponse` list (id + name + metadata, but **no cells**)
 * and, per sheet, an `OfficeCellResponse` list (1-indexed `row`/`column`, `value` as a string,
 * `data_type` one of `string | number | boolean | error`). The Foundation `WorkbookGrid` surface
 * expects a richer shape — named, ordered columns with alignment and a row-major `rows` matrix —
 * because that is what assistive technology and the keyboard model need (stable column ids,
 * end-aligned numeric columns, a header row to name).
 *
 * Two helpers bridge the two:
 *
 *  - `officeWorkbookToSheets` takes an already-assembled `OfficeSheetLike[]` (a sheet with its
 *    flat `cells` grid). This is the pure transform the surface ultimately consumes and what the
 *    unit tests exercise directly.
 *  - `officeWorkbookResponsesToSheets` consumes the *actual* API shape —
 *    `OfficeSheetResponseLike[]` plus a per-sheet lookup of `OfficeCellResponseLike[]` — and
 *    assembles the `OfficeSheetLike[]` the first helper needs. A real client calls the two list
 *    endpoints and hands the results here; the field names mirror the real response schemas so
 *    the models pass through unchanged:
 *
 *      GET /api/v1/office-suite/sheets/by-workbook/{workbook_id}  -> OfficeSheetListResponse
 *      GET /api/v1/office-suite/cells?sheet_id={sheet_id}         -> OfficeCellListResponse
 *
 *    Two properties of those endpoints shape this adapter:
 *
 *      1. The sheet list returns *every* sheet by default — `is_visible` and `is_protected` are
 *         optional filters (NOT `is_active`; that is a repository-only parameter) — and carries
 *         `position`, which is what a workbook's tab order
 *         means. So hidden/archived sheets are dropped here and the order follows `position`
 *         rather than the array order a cache or a merged page happens to produce.
 *      2. The cell list is paginated (`page_size` ≤ 100), so a high-density company sheet
 *         arrives in pages. `maxRows`/`maxColumns` let a caller lay out a bounded window while
 *         the returned sheet still reports the sheet's true extent (`totalRows`/`totalCols`),
 *         which is what `WorkbookGrid` announces through `aria-rowcount`/`aria-colcount`.
 *
 * Both are deliberately free of any I/O so they can be unit-tested against synthesized
 * backend-shaped data and reused by whatever wires the fetch (a Unified API client, a
 * Spreadsheets dashboard route, the Lab).
 *
 * Ported from Foundation v1 `packages/foundation/ui/src/data/officeWorkbookAdapter.ts` with the
 * `WorkbookCellValue`/`WorkbookColumn`/`WorkbookSheet` types it consumed from the component moved
 * into this module — it is a standalone pure-data module and must not import from the rendering
 * layer, exactly this repo's split of logic from presentation.
 */

/** React-node cell value the grid surface renders per cell. */
export type WorkbookCellValue = unknown;

export interface WorkbookColumn {
  id: string;
  /** Column header; may be a React node (an icon + label). */
  header: unknown;
  width?: string;
  align?: 'start' | 'end';
  /** True when the column header should render a sort control (controlled by the caller). */
  sortable?: boolean;
  /** True when the column header should render a filter control (controlled by the caller). */
  filterable?: boolean;
}

export interface WorkbookSheet {
  id: string;
  name: string;
  columns: readonly WorkbookColumn[];
  /** Row-major matrix. Each row should align to `columns.length`. */
  rows: readonly (readonly WorkbookCellValue[])[];
  /** True data-row count when `rows` is only a window of a larger sheet (per sheet; sizes differ). */
  totalRows?: number;
  /** True column count when `columns` is only a window. See `totalRows`. */
  totalCols?: number;
}

export interface OfficeCellLike {
  /** 1-indexed row number, matching `OfficeCellResponse.row`. */
  row: number;
  /** 1-indexed column number, matching `OfficeCellResponse.column`. */
  column: number;
  /** Cell value as a string, matching `OfficeCellResponse.value`. */
  value?: string | null;
  /** Cell data type, matching `OfficeCellResponse.data_type`. */
  data_type?: string | null;
}

export interface OfficeSheetLike {
  /** Stable sheet id, matching `OfficeSheetResponse.id` (a UUID string). */
  id: string;
  /** Sheet name, matching `OfficeSheetResponse.name`. */
  name: string;
  /** Cells belonging to the sheet, matching a list of `OfficeCellResponse`. */
  cells: readonly OfficeCellLike[];
}

/**
 * The shape a workbook fetch actually receives from the backend — a sheet list and, looked up
 * by `sheet_id`, the cells for that sheet. Mirrors `OfficeSheetResponse` (only the fields the
 * surface needs) so a caller can pass the response objects through unchanged.
 */
export interface OfficeSheetResponseLike {
  /** Stable sheet id, matching `OfficeSheetResponse.id`. */
  id: string;
  /** Sheet name, matching `OfficeSheetResponse.name`. */
  name: string;
  /** Tab order inside the workbook, matching `OfficeSheetResponse.position`. */
  position?: number | null;
  /** Whether the sheet is visible, matching `OfficeSheetResponse.is_visible`. */
  is_visible?: boolean | null;
  /** Whether the sheet is active (not archived), matching `OfficeSheetResponse.is_active`. */
  is_active?: boolean | null;
}

/**
 * A single cell as returned by `GET /cells?sheet_id={sheet_id}`. Mirrors `OfficeCellResponse`
 * (only the fields the surface needs: position, value, type).
 */
export interface OfficeCellResponseLike {
  /** The sheet this cell belongs to, matching `OfficeCellResponse.sheet_id`. */
  sheet_id: string;
  /** 1-indexed row number, matching `OfficeCellResponse.row`. */
  row: number;
  /** 1-indexed column number, matching `OfficeCellResponse.column`. */
  column: number;
  /** Cell value as a string, matching `OfficeCellResponse.value`. */
  value?: string | null;
  /** Cell data type, matching `OfficeCellResponse.data_type`. */
  data_type?: string | null;
}

export interface OfficeWorkbookToSheetsOptions {
  /**
   * Treat the first data row (row 1) as the column headers. Default `true` — spreadsheets
   * almost always present headers in row 1, and the surface needs a name per column for
   * assistive technology. When `false`, columns are labelled with spreadsheet-style letters
   * (A, B, C…) and every row becomes data.
   */
  firstRowIsHeader?: boolean;
  /**
   * Lay out at most this many data rows. A spreadsheet cell can legitimately sit at row
   * 100000, and the grid shape is dense, so an unbounded transform turns one distant cell
   * into a six-figure DOM. The returned sheet still reports `totalRows`, so the surface
   * announces the sheet's true size while rendering only the window.
   */
  maxRows?: number;
  /** Lay out at most this many columns, for the same reason as `maxRows`. */
  maxColumns?: number;
  /**
   * Give every generated column a sort control. Off by default, because the surface must not
   * offer an ordering the caller cannot honour: `WorkbookGrid` is controlled, so a sort request
   * only means something when the caller re-fetches the sheet with the sort applied (or the
   * backend answers with a `filter_sort` state explaining why it cannot).
   *
   * Pass a predicate to enable it per column — a sheet where only some columns are sortable is
   * the normal case for a real company sheet (a computed or mixed-type column often is not).
   */
  sortable?: boolean | ((column: WorkbookColumn, index: number) => boolean);
  /** Give every generated column a filter control. Same contract as `sortable`. */
  filterable?: boolean | ((column: WorkbookColumn, index: number) => boolean);
}

/**
 * Resolve a per-column capability flag. `undefined` (the default) stays `undefined` on the column
 * rather than becoming `false`, so a sheet built without the option produces byte-identical
 * columns to before — the flag is additive for every existing caller.
 */
function resolveColumnFlag(
  option: boolean | ((column: WorkbookColumn, index: number) => boolean) | undefined,
  column: WorkbookColumn,
  index: number,
): true | undefined {
  if (option === undefined || option === false) return undefined;
  if (option === true) return true;
  return option(column, index) ? true : undefined;
}

const COLUMN_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** 1-based column index → spreadsheet-style letter (1 → A, 27 → AA). */
function columnLetter(index: number): string {
  let n = index;
  let label = '';
  while (n > 0) {
    const remainder = (n - 1) % 26;
    label = COLUMN_LETTERS[remainder]! + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

/** Numeric/boolean backend types read better right-aligned, matching the surface's `align`. */
function deriveAlign(dataType?: string | null): 'start' | 'end' | undefined {
  if (dataType === 'number' || dataType === 'boolean') return 'end';
  return undefined;
}

/**
 * `row`/`column` are documented as `>= 1` integers (`OfficeCellCreate` enforces `ge=1`), so a
 * cell that violates that is corrupt. Skipping it is not data loss — the coordinate does not
 * exist in the grid — and it is also a hard safety bound: a single `column: Infinity` (or a
 * `NaN`) would otherwise drive the dense column loop forever and take the tab down with it.
 */
function isGridCoordinate(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}

/**
 * Alignment describes a *column*, but `data_type` describes a *cell*, so the column's data
 * cells are what decide it. Deriving it from the header cell instead would never right-align a
 * real company column, because a real header row is text: "Revenue" is stored as a `string`
 * cell even when everything beneath it is a `number`.
 *
 * A column is end-aligned when it carries at least one numeric/boolean cell and no textual
 * one. `error` cells (`#DIV/0!`) and empty/untyped cells are ignored — a broken formula in a
 * revenue column does not make it a text column.
 */
function deriveColumnAlign(dataCells: readonly (OfficeCellLike | undefined)[]): 'end' | undefined {
  let numeric = 0;
  for (const cell of dataCells) {
    if (!cell) continue;
    const type = cell.data_type;
    if (type === 'number' || type === 'boolean') {
      numeric += 1;
      continue;
    }
    if (type === 'string' && (cell.value ?? '') !== '') return undefined;
  }
  return numeric > 0 ? 'end' : undefined;
}

/** Clamp a dimension to an optional positive bound. */
function boundedBy(size: number, bound?: number): number {
  if (bound === undefined || !Number.isFinite(bound)) return size;
  return Math.max(Math.min(size, Math.floor(bound)), 0);
}

/**
 * Convert backend workbook sheets (flat cell grids) into the `WorkbookSheet[]` shape the
 * `WorkbookGrid` surface renders. A sheet with no cells yields an explicit empty-sheet
 * (`columns: []`, `rows: []`) so the surface shows its "no rows yet" state rather than an
 * empty workbook.
 */
export function officeWorkbookToSheets(
  sheets: readonly OfficeSheetLike[],
  options: OfficeWorkbookToSheetsOptions = {},
): WorkbookSheet[] {
  const firstRowIsHeader = options.firstRowIsHeader ?? true;
  return sheets.map((sheet) => {
    const cellByKey = new Map<string, OfficeCellLike>();
    let maxRow = 0;
    let maxCol = 0;
    for (const cell of sheet.cells) {
      // A coordinate the schema forbids cannot be placed in the grid, and an infinite or
      // NaN one would make the dense loops below never terminate.
      if (!isGridCoordinate(cell.row) || !isGridCoordinate(cell.column)) continue;
      if (cell.row > maxRow) maxRow = cell.row;
      if (cell.column > maxCol) maxCol = cell.column;
      cellByKey.set(`${cell.row}:${cell.column}`, cell);
    }

    if (maxRow === 0 || maxCol === 0) {
      return {
        id: sheet.id,
        name: sheet.name,
        columns: [],
        rows: [],
        totalRows: 0,
        totalCols: 0,
      };
    }

    const firstDataRow = firstRowIsHeader ? 2 : 1;
    // The sheet's *true* extent, independent of the window actually laid out below.
    const totalRows = Math.max(maxRow - firstDataRow + 1, 0);
    const totalCols = maxCol;
    const renderedCols = boundedBy(totalCols, options.maxColumns);
    const renderedRows = boundedBy(totalRows, options.maxRows);
    const lastRenderedRow = firstDataRow + renderedRows - 1;

    const columns: WorkbookColumn[] = [];
    for (let c = 1; c <= renderedCols; c += 1) {
      const headerCell = firstRowIsHeader ? cellByKey.get(`1:${c}`) : undefined;
      const headerText = headerCell?.value?.trim() || columnLetter(c);
      const dataCells: (OfficeCellLike | undefined)[] = [];
      for (let r = firstDataRow; r <= lastRenderedRow; r += 1) {
        dataCells.push(cellByKey.get(`${r}:${c}`));
      }
      // With no data rows at all (a header-only sheet) the header's declared type is the
      // only signal there is, so fall back to it. `align` is absent (not `undefined`) when the
      // cells decide no alignment, which keeps the emitted column shape clean under the repo's
      // `exactOptionalPropertyTypes` strictness without changing the v1 behaviour.
      const align =
        renderedRows > 0 ? deriveColumnAlign(dataCells) : deriveAlign(headerCell?.data_type);
      const column: WorkbookColumn = {
        id: `col-${c}`,
        header: headerText,
        ...(align !== undefined ? { align } : {}),
      };
      const index = c - 1;
      const sortable = resolveColumnFlag(options.sortable, column, index);
      if (sortable) column.sortable = true;
      const filterable = resolveColumnFlag(options.filterable, column, index);
      if (filterable) column.filterable = true;
      columns.push(column);
    }

    const rows: WorkbookCellValue[][] = [];
    for (let r = firstDataRow; r <= lastRenderedRow; r += 1) {
      const row: WorkbookCellValue[] = [];
      for (let c = 1; c <= renderedCols; c += 1) {
        row.push(cellByKey.get(`${r}:${c}`)?.value ?? '');
      }
      rows.push(row);
    }

    return { id: sheet.id, name: sheet.name, columns, rows, totalRows, totalCols };
  });
}

/**
 * Assemble `WorkbookSheet[]` for the `WorkbookGrid` surface from the *actual* backend response
 * shape: a sheet list (`OfficeSheetResponseLike[]`) and the cells for each sheet, looked up by
 * `sheet_id`. This is the function a real Spreadsheets client calls after fetching the two list
 * endpoints, because the backend serves sheets and cells separately — `OfficeSheetResponse` has
 * no `cells` field of its own. It normalises the split responses into `OfficeSheetLike[]` and
 * delegates the grid-shape transform to `officeWorkbookToSheets`.
 */
export function officeWorkbookResponsesToSheets(
  sheets: readonly OfficeSheetResponseLike[],
  cellsBySheet: ReadonlyMap<string, readonly OfficeCellResponseLike[]>,
  options: OfficeWorkbookToSheetsOptions = {},
): WorkbookSheet[] {
  const sheetLikes: OfficeSheetLike[] = orderSheets(sheets)
    // A hidden or archived sheet is not part of the workbook a user operates: rendering it as
    // a tab would expose data the owner hid and would put it in the keyboard tab order.
    .filter((sheet) => sheet.is_visible !== false && sheet.is_active !== false)
    .map((sheet) => ({
      id: sheet.id,
      name: sheet.name,
      cells: (cellsBySheet.get(sheet.id) ?? [])
        // A merged or cached cell list can carry a cell from another sheet; it must not leak
        // into this sheet's grid.
        .filter((cell) => cell.sheet_id == null || cell.sheet_id === sheet.id)
        .map((cell) => ({
          row: cell.row,
          column: cell.column,
          // `OfficeCellLike`'s optional fields are `string | null` under the repo's
          // `exactOptionalPropertyTypes`; omit a field whose response carried no value rather
          // than assigning `undefined` (semantically identical, type-clean).
          ...(cell.value !== undefined ? { value: cell.value } : {}),
          ...(cell.data_type !== undefined ? { data_type: cell.data_type } : {}),
        })),
    }));

  return officeWorkbookToSheets(sheetLikes, options);
}

/**
 * Tab order is `OfficeSheetResponse.position`, not the array order — a cache, a merged page or
 * a client-side update can reorder the list. Sorting is only applied when *every* sheet carries
 * a position, so a caller passing a partial shape keeps its own order instead of having
 * position-less sheets silently bunched at one end; ties keep the response order.
 */
function orderSheets(sheets: readonly OfficeSheetResponseLike[]): OfficeSheetResponseLike[] {
  const ordered = [...sheets];
  if (
    !ordered.every(
      (sheet) => typeof sheet.position === 'number' && Number.isFinite(sheet.position),
    )
  ) {
    return ordered;
  }
  return ordered
    .map((sheet, index) => ({ sheet, index }))
    .sort((a, b) => (a.sheet.position! - b.sheet.position!) || (a.index - b.index))
    .map((entry) => entry.sheet);
}
