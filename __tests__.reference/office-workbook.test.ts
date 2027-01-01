/**
 * Unit tests for the standalone `@ottili/foundation-ui/office-workbook` adapter (SoT §47.8).
 *
 * The adapter is pure data-transformation logic — backend sheet+cell responses → a
 * named-column row-major matrix — with no rendering concerns. These tests exercise
 * `officeWorkbookToSheets` (the pure transform) and `officeWorkbookResponsesToSheets` (the
 * actual API-shape bridge) directly against synthesized backend-shaped data.
 *
 * The three v1 test files (officeWorkbookAdapter.test.ts / .integration.test.ts /
 * .challenge.test.ts) are consolidated here so the standalone module carries the same
 * guarantee the component tests did: multi-sheet input, missing/empty cells, mixed data
 * types, alignment derivation, letter fallback, hidden/inactive sheet dropping, position
 * tab-order, corrupt-coordinate safety and bounded high-density windows.
 */
import { describe, expect, it } from 'vitest';

import {
  officeWorkbookResponsesToSheets,
  officeWorkbookToSheets,
  type OfficeCellLike,
  type OfficeCellResponseLike,
  type OfficeSheetLike,
  type OfficeSheetResponseLike,
} from '@ottili/foundation-ui/office-workbook';

/** Build a backend-shaped sheet from a header row + data rows for easy assertions. */
function sheetFromRows(
  id: string,
  name: string,
  rows: (string | null)[][],
  dataTypes?: (string | null)[][],
): OfficeSheetLike {
  const cells: OfficeCellLike[] = [];
  rows.forEach((row, r) => {
    row.forEach((value, c) => {
      cells.push({
        row: r + 1,
        column: c + 1,
        value,
        data_type: dataTypes?.[r]?.[c] ?? (value != null && value !== '' ? 'string' : null),
      });
    });
  });
  return { id, name, cells };
}

function cells(
  sheetId: string,
  list: Omit<OfficeCellResponseLike, 'sheet_id'>[],
): OfficeCellResponseLike[] {
  return list.map((cell) => ({ ...cell, sheet_id: sheetId }));
}

describe('officeWorkbookToSheets (pure transform)', () => {
  it('derives named columns from the header row and data rows beneath it', () => {
    const sheet = sheetFromRows('sh-1', 'Q3', [
      ['Region', 'Revenue'],
      ['North', '1200'],
      ['South', '900'],
    ]);
    const [result] = officeWorkbookToSheets([sheet]);

    expect(result!.columns.map((col) => col.header)).toEqual(['Region', 'Revenue']);
    expect(result!.rows).toEqual([
      ['North', '1200'],
      ['South', '900'],
    ]);
  });

  it('end-aligns numeric/boolean columns using the backend data_type', () => {
    const sheet = sheetFromRows(
      'sh-2',
      'Ledger',
      [
        ['Account', 'Balance', 'Active'],
        ['Cash', '500', 'true'],
      ],
      [
        ['string', 'number', 'boolean'],
        ['string', 'number', 'boolean'],
      ],
    );
    const [result] = officeWorkbookToSheets([sheet]);

    expect(result!.columns.map((col) => col.align)).toEqual([undefined, 'end', 'end']);
  });

  it('falls back to spreadsheet letter labels when firstRowIsHeader is false', () => {
    const sheet = sheetFromRows('sh-3', 'Raw', [
      ['North', '1200'],
      ['South', '900'],
    ]);
    const [result] = officeWorkbookToSheets([sheet], { firstRowIsHeader: false });

    expect(result!.columns.map((col) => col.header)).toEqual(['A', 'B']);
    // With no header row, every row is data.
    expect(result!.rows).toEqual([
      ['North', '1200'],
      ['South', '900'],
    ]);
  });

  it('preserves empty (missing) cells as empty strings rather than dropping them', () => {
    const sheet = sheetFromRows('sh-4', 'Sparse', [
      ['A', 'B'],
      ['x', null],
      [null, 'y'],
    ]);
    const [result] = officeWorkbookToSheets([sheet]);

    expect(result!.rows).toEqual([
      ['x', ''],
      ['', 'y'],
    ]);
  });

  it('emits an explicit empty-sheet shape for a sheet with no cells', () => {
    const [result] = officeWorkbookToSheets([{ id: 'sh-5', name: 'Empty', cells: [] }]);

    // The extent is reported too, so the surface announces '0 rows' rather than guessing.
    expect(result).toEqual({
      id: 'sh-5',
      name: 'Empty',
      columns: [],
      rows: [],
      totalRows: 0,
      totalCols: 0,
    });
  });

  it('handles multiple sheets independently', () => {
    const sheets = [
      sheetFromRows('a', 'One', [['H1'], ['v1']]),
      sheetFromRows('b', 'Two', [['H2', 'H3'], ['v2', 'v3']]),
    ];
    const result = officeWorkbookToSheets(sheets);

    expect(result!.map((s) => s.name)).toEqual(['One', 'Two']);
    expect(result[0]!.rows).toEqual([['v1']]);
    expect(result[1]!.rows).toEqual([['v2', 'v3']]);
  });

  it('end-aligns a numeric column whose header cell is a plain string, as the backend stores it', () => {
    const [result] = officeWorkbookToSheets([
      {
        id: 'sh-1',
        name: 'Ledger',
        cells: [
          { row: 1, column: 1, value: 'Region', data_type: 'string' },
          { row: 1, column: 2, value: 'Revenue', data_type: 'string' },
          { row: 2, column: 1, value: 'North', data_type: 'string' },
          { row: 2, column: 2, value: '1200', data_type: 'number' },
          { row: 3, column: 1, value: 'South', data_type: 'string' },
          { row: 3, column: 2, value: '900', data_type: 'number' },
        ],
      },
    ]);

    expect(result!.columns.map((col) => col.align)).toEqual([undefined, 'end']);
  });

  it('end-aligns numeric columns when there is no header row at all', () => {
    const [result] = officeWorkbookToSheets(
      [
        {
          id: 'sh-2',
          name: 'Raw',
          cells: [
            { row: 1, column: 1, value: 'North', data_type: 'string' },
            { row: 1, column: 2, value: '1200', data_type: 'number' },
          ],
        },
      ],
      { firstRowIsHeader: false },
    );

    expect(result!.columns.map((col) => col.align)).toEqual([undefined, 'end']);
  });

  it('leaves a mixed column text-aligned rather than right-aligning labels', () => {
    const [result] = officeWorkbookToSheets([
      {
        id: 'sh-3',
        name: 'Mixed',
        cells: [
          { row: 1, column: 1, value: 'Amount', data_type: 'string' },
          { row: 2, column: 1, value: '1200', data_type: 'number' },
          { row: 3, column: 1, value: 'n/a', data_type: 'string' },
        ],
      },
    ]);

    expect(result!.columns[0]!.align).toBeUndefined();
  });

  it('ignores error and empty cells when deciding a numeric column\'s alignment', () => {
    const [result] = officeWorkbookToSheets([
      {
        id: 'sh-4',
        name: 'Errors',
        cells: [
          { row: 1, column: 1, value: 'Margin', data_type: 'string' },
          { row: 2, column: 1, value: '380', data_type: 'number' },
          { row: 3, column: 1, value: '#DIV/0!', data_type: 'error' },
          { row: 4, column: 1, value: null, data_type: null },
        ],
      },
    ]);

    expect(result!.columns[0]!.align).toBe('end');
  });

  it('skips coordinates the backend schema forbids instead of distorting the grid', () => {
    const [result] = officeWorkbookToSheets([
      {
        id: 'sh-bad',
        name: 'Corrupt',
        cells: [
          { row: 1, column: 1, value: 'Region', data_type: 'string' },
          { row: 2, column: 1, value: 'North', data_type: 'string' },
          // Every one of these violates `row >= 1` / `column >= 1` (integers).
          { row: 0, column: 1, value: 'row zero', data_type: 'string' },
          { row: -3, column: 1, value: 'negative', data_type: 'string' },
          { row: 2.5, column: 1, value: 'fractional', data_type: 'string' },
          { row: Number.NaN, column: 1, value: 'nan', data_type: 'string' },
          { row: 2, column: 0, value: 'column zero', data_type: 'string' },
          { row: 2, column: Number.POSITIVE_INFINITY, value: 'infinite', data_type: 'string' },
        ],
      },
    ]);

    expect(result!.columns).toHaveLength(1);
    expect(result!.rows).toEqual([['North']]);
  });

  it('reports the true extent even when nothing is clamped', () => {
    const [result] = officeWorkbookToSheets([
      {
        id: 'sh-x',
        name: 'Small',
        cells: [
          { row: 1, column: 1, value: 'Region', data_type: 'string' },
          { row: 2, column: 1, value: 'North', data_type: 'string' },
        ],
      },
    ]);

    expect(result!.totalRows).toBe(1);
    expect(result!.totalCols).toBe(1);
  });
});

describe('officeWorkbookResponsesToSheets (backend → surface bridge)', () => {
  it('assembles sheets from the split sheet list + per-sheet cell lookup', () => {
    const sheets: OfficeSheetResponseLike[] = [{ id: 'sh-1', name: 'Q3' }];
    const cellsBySheet = new Map<string, OfficeCellResponseLike[]>([
      [
        'sh-1',
        [
          { sheet_id: 'sh-1', row: 1, column: 1, value: 'Region', data_type: 'string' },
          { sheet_id: 'sh-1', row: 1, column: 2, value: 'Revenue', data_type: 'number' },
          { sheet_id: 'sh-1', row: 2, column: 1, value: 'North', data_type: 'string' },
          { sheet_id: 'sh-1', row: 2, column: 2, value: '1200', data_type: 'number' },
        ],
      ],
    ]);

    const [result] = officeWorkbookResponsesToSheets(sheets, cellsBySheet);

    // Header row 1 is named; the numeric backend data_type becomes an end-aligned column.
    expect(result!.columns.map((col) => col.header)).toEqual(['Region', 'Revenue']);
    expect(result!.columns.map((col) => col.align)).toEqual([undefined, 'end']);
    expect(result!.rows).toEqual([['North', '1200']]);
    expect(result!.id).toBe('sh-1');
    expect(result!.name).toBe('Q3');
  });

  it('derives end-alignment for boolean columns from the backend data_type', () => {
    const [result] = officeWorkbookResponsesToSheets(
      [{ id: 'sh-b', name: 'Flags' }],
      new Map([
        [
          'sh-b',
          cells('sh-b', [
            { row: 1, column: 1, value: 'Account', data_type: 'string' },
            { row: 1, column: 2, value: 'Active', data_type: 'boolean' },
            { row: 2, column: 1, value: 'Cash', data_type: 'string' },
            { row: 2, column: 2, value: 'true', data_type: 'boolean' },
          ]),
        ],
      ]),
    );

    expect(result!.columns.map((col) => col.align)).toEqual([undefined, 'end']);
  });

  it('emits an explicit empty-sheet shape for a sheet the cell endpoint returned nothing for', () => {
    const [empty, withData] = officeWorkbookResponsesToSheets(
      [
        { id: 'sh-empty', name: 'New sheet' },
        { id: 'sh-data', name: 'With data' },
      ],
      new Map([
        [
          'sh-data',
          [{ sheet_id: 'sh-data', row: 1, column: 1, value: 'Header', data_type: 'string' }],
        ],
      ]),
    );

    expect(empty).toEqual({
      id: 'sh-empty',
      name: 'New sheet',
      columns: [],
      rows: [],
      totalRows: 0,
      totalCols: 0,
    });
    expect(withData!.rows).toEqual([]);
    expect(withData!.columns.map((c) => c.header)).toEqual(['Header']);
  });

  it('keeps every sheet independent when several cell lists are supplied', () => {
    const result = officeWorkbookResponsesToSheets(
      [
        { id: 'a', name: 'One' },
        { id: 'b', name: 'Two' },
      ],
      new Map([
        ['a', cells('a', [{ row: 1, column: 1, value: 'H1', data_type: 'string' }])],
        [
          'b',
          cells('b', [
            { row: 1, column: 1, value: 'H2', data_type: 'string' },
            { row: 1, column: 2, value: 'H3', data_type: 'string' },
          ]),
        ],
      ]),
    );

    expect(result!.map((s) => s.name)).toEqual(['One', 'Two']);
    expect(result[0]!.rows).toEqual([]);
    expect(result[1]!.columns).toHaveLength(2);
  });

  it('honours firstRowIsHeader:false from the real response shape (every row is data)', () => {
    const [result] = officeWorkbookResponsesToSheets(
      [{ id: 'sh-raw', name: 'Raw' }],
      new Map([
        [
          'sh-raw',
          cells('sh-raw', [
            { row: 1, column: 1, value: 'North', data_type: 'string' },
            { row: 1, column: 2, value: '1200', data_type: 'number' },
          ]),
        ],
      ]),
      { firstRowIsHeader: false },
    );

    // Letter labels, and the single row is now data (no header consumed).
    expect(result!.columns.map((col) => col.header)).toEqual(['A', 'B']);
    expect(result!.rows).toEqual([['North', '1200']]);
  });

  it('leaves columns without sort/filter controls by default', () => {
    const [result] = officeWorkbookResponsesToSheets(
      [{ id: 'sh-1', name: 'Q3' }],
      new Map([
        [
          'sh-1',
          cells('sh-1', [
            { row: 1, column: 1, value: 'Region', data_type: 'string' },
            { row: 2, column: 1, value: 'North', data_type: 'string' },
          ]),
        ],
      ]),
    );

    expect(result!.columns[0]!.sortable).toBeUndefined();
    expect(result!.columns[0]!.filterable).toBeUndefined();
  });

  it('marks every column sortable and filterable when the caller opts in', () => {
    const [result] = officeWorkbookResponsesToSheets(
      [{ id: 'sh-1', name: 'Q3' }],
      new Map([
        [
          'sh-1',
          cells('sh-1', [
            { row: 1, column: 1, value: 'Region', data_type: 'string' },
            { row: 1, column: 2, value: 'Revenue', data_type: 'string' },
            { row: 2, column: 1, value: 'North', data_type: 'string' },
            { row: 2, column: 2, value: '1200', data_type: 'number' },
          ]),
        ],
      ]),
      { sortable: true, filterable: true },
    );

    expect(result!.columns.map((col) => col.sortable)).toEqual([true, true]);
    expect(result!.columns.map((col) => col.filterable)).toEqual([true, true]);
    // The alignment derived from the data cells survives the added flags.
    expect(result!.columns.map((col) => col.align)).toEqual([undefined, 'end']);
  });

  it('resolves the flags per column through a predicate', () => {
    const sheets: OfficeSheetResponseLike[] = [{ id: 'sh-1', name: 'Q3' }];
    const cellsBySheet = new Map<string, OfficeCellResponseLike[]>([
      [
        'sh-1',
        cells('sh-1', [
          { row: 1, column: 1, value: 'Region', data_type: 'string' },
          { row: 1, column: 2, value: 'Revenue', data_type: 'string' },
          { row: 2, column: 1, value: 'North', data_type: 'string' },
          { row: 2, column: 2, value: '1200', data_type: 'number' },
        ]),
      ],
    ]);

    const [result] = officeWorkbookResponsesToSheets(sheets, cellsBySheet, {
      // Only the numeric column is sortable; only the text column is worth a text filter.
      sortable: (column) => column.align === 'end',
      filterable: (column) => column.align !== 'end',
    });
    expect(result!.columns.map((col) => col.sortable)).toEqual([undefined, true]);
    expect(result!.columns.map((col) => col.filterable)).toEqual([true, undefined]);

    // The predicate is called with the column's own index (0-based), matching the array order.
    const seen: number[] = [];
    officeWorkbookResponsesToSheets(sheets, cellsBySheet, {
      sortable: (_column, index) => {
        seen.push(index);
        return false;
      },
    });
    expect(seen).toEqual([0, 1]);
  });

  it('orders sheets by position rather than trusting the array order', () => {
    const sheets: OfficeSheetResponseLike[] = [
      { id: 'b', name: 'Pipeline', position: 2 },
      { id: 'a', name: 'Q3 Actuals', position: 1 },
    ];
    const result = officeWorkbookResponsesToSheets(
      sheets,
      new Map([
        ['a', cells('a', [{ row: 1, column: 1, value: 'Region', data_type: 'string' }])],
        ['b', cells('b', [{ row: 1, column: 1, value: 'Deal', data_type: 'string' }])],
      ]),
    );

    expect(result!.map((sheet) => sheet.name)).toEqual(['Q3 Actuals', 'Pipeline']);
  });

  it('keeps the response order for sheets that carry no position', () => {
    const result = officeWorkbookResponsesToSheets(
      [
        { id: 'b', name: 'Pipeline' },
        { id: 'a', name: 'Q3 Actuals' },
      ],
      new Map(),
    );

    expect(result!.map((sheet) => sheet.name)).toEqual(['Pipeline', 'Q3 Actuals']);
  });

  it('drops hidden and inactive sheets instead of showing them as tabs', () => {
    const sheets: OfficeSheetResponseLike[] = [
      { id: 'a', name: 'Q3 Actuals', position: 1 },
      { id: 'h', name: 'Scratch', position: 2, is_visible: false },
      { id: 'x', name: 'Archived', position: 3, is_active: false },
    ];
    const result = officeWorkbookResponsesToSheets(sheets, new Map());

    expect(result!.map((sheet) => sheet.name)).toEqual(['Q3 Actuals']);
  });

  it('only assigns cells to the sheet they belong to, ignoring a mismatched sheet_id', () => {
    const result = officeWorkbookResponsesToSheets(
      [{ id: 'a', name: 'Q3 Actuals' }],
      new Map([
        [
          'a',
          [
            { sheet_id: 'a', row: 1, column: 1, value: 'Region', data_type: 'string' },
            // A merged/cached cell list can carry a foreign cell; it must not leak into
            // another sheet's grid.
            { sheet_id: 'other', row: 1, column: 2, value: 'Leaked', data_type: 'string' },
          ],
        ],
      ]),
    );

    expect(result[0]!.columns.map((col) => col.header)).toEqual(['Region']);
  });
});

describe('officeWorkbookResponsesToSheets — bounded high-density windows (Lane C)', () => {
  it('renders a bounded window of a high-density sheet while reporting its true size', () => {
    const many: OfficeCellResponseLike[] = [];
    for (let row = 1; row <= 5000; row += 1) {
      many.push({ sheet_id: 'big', row, column: 1, value: `L-${row}`, data_type: 'string' });
      many.push({
        sheet_id: 'big',
        row,
        column: 2,
        value: String(row * 10),
        data_type: 'number',
      });
    }
    const [result] = officeWorkbookResponsesToSheets(
      [{ id: 'big', name: 'Company ledger' }],
      new Map([['big', many]]),
      { maxRows: 100 },
    );

    // Only the window is laid out — 5000 rows in the DOM is not a usable surface.
    expect(result!.rows).toHaveLength(100);
    // …but assistive technology is still told the sheet's real size (4999 data rows).
    expect(result!.totalRows).toBe(4999);
    expect(result!.totalCols).toBe(2);
  });

  it('clamps columns as well, and reports the true column count', () => {
    const wide: OfficeCellResponseLike[] = [];
    for (let column = 1; column <= 40; column += 1) {
      wide.push({ sheet_id: 'w', row: 1, column, value: `H${column}`, data_type: 'string' });
      wide.push({ sheet_id: 'w', row: 2, column, value: String(column), data_type: 'number' });
    }
    const [result] = officeWorkbookResponsesToSheets(
      [{ id: 'w', name: 'Wide' }],
      new Map([['w', wide]]),
      { maxColumns: 10 },
    );

    expect(result!.columns).toHaveLength(10);
    expect(result!.rows[0]).toHaveLength(10);
    expect(result!.totalCols).toBe(40);
    expect(result!.totalRows).toBe(1);
  });
});
