// The Ottili kit — Business: the data grid. One tab stop, arrow keys between cells, only the rows
// on screen in the document, and editing in place. On a phone the same rows are cards.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode } from 'react';

import { Button, cx, Icon, Skeleton } from '../components.js';
import { FieldInput, FieldValue, type LookupOption } from './fields.js';
import { isNumeric } from './field-text.js';
import { word } from './labels.js';
import { mayEdit, type Can, type Field, type ObjectDefinition, type Row, type Sort } from './registry.js';
import { formatCount } from './values.js';
import { say } from './words.js';

type Maybe<T> = T | undefined;

export interface GridColumn {
  readonly id: string;
  readonly header: string;
  /** Pixels; a wider grid shares the rest out in proportion. */
  readonly width: number;
  readonly numeric?: boolean;
  readonly sortable?: boolean;
  readonly cell: (row: Row) => ReactNode;
  /** The field that can be changed in place, or null when this row does not allow it. */
  readonly edit?: ((row: Row) => Field | null) | undefined;
}

const WIDTH: Partial<Record<Field['type'], number>> = {
  longtext: 280, address: 260, email: 220, url: 200, reference: 200, record: 220, tags: 200, status: 150, select: 150, datetime: 170, date: 130, boolean: 90, number: 110, quantity: 120, money: 140, rate: 100, phone: 160,
};
/** Long texts, addresses and tags need more room than a cell: they are changed in the record. */
const IN_PLACE = (field: Field): boolean => !['longtext', 'address', 'tags', 'record'].includes(field.type);
/** Choosing one of these is the whole edit: there is nothing left to confirm. */
const AT_ONCE = (field: Field): boolean => ['select', 'status', 'boolean', 'reference'].includes(field.type);

/** The columns of an object's list, from the registry. A status only changes through its actions. */
export function columnsOf(object: ObjectDefinition, ids: readonly string[], can: Can, editable?: (row: Row) => boolean): GridColumn[] {
  return ids.flatMap((id, index): GridColumn[] => {
    const field = object.fields.find((entry) => entry.id === id);
    if (field === undefined || field.column === false || (field.permission !== undefined && !can(field.permission))) return [];
    const open = field.type !== 'status' && IN_PLACE(field) && mayEdit(object, field, can, false);
    return [{
      id,
      header: say(field.label),
      width: field.width ?? (index === 0 ? 240 : (WIDTH[field.type] ?? 180)),
      numeric: isNumeric(field),
      sortable: field.sortable === true,
      cell: (row) => <FieldValue field={field} row={row} plain />,
      edit: open ? (row) => ((editable === undefined || editable(row)) && mayEdit(object, field, can, false, row) ? field : null) : undefined,
    }];
  });
}

export interface DataGridProps {
  readonly label: string;
  readonly columns: readonly GridColumn[];
  /** null while the first page is on its way. */
  readonly rows: readonly Row[] | null;
  readonly total?: Maybe<number | null>;
  /** New rows are on their way for the same grid (another order, another filter). */
  readonly busy?: Maybe<boolean>;
  readonly sort?: Maybe<Sort | null>;
  readonly onSort?: Maybe<(field: string) => void>;
  readonly selected?: Maybe<ReadonlySet<string>>;
  readonly onSelect?: Maybe<(next: ReadonlySet<string>) => void>;
  readonly onOpen?: Maybe<(row: Row) => void>;
  /** The address of a record, so it can be opened in a new tab. */
  readonly href?: Maybe<(row: Row) => string>;
  /** Stores a change. The answer is null, or what went wrong in words for the reader. */
  readonly onSave?: Maybe<(row: Row, changes: Row) => Promise<string | null>>;
  readonly lookup?: Maybe<(object: string, search: string, signal: AbortSignal) => Promise<readonly LookupOption[]>>;
  readonly more?: Maybe<'idle' | 'loading' | 'failed'>;
  readonly onMore?: Maybe<() => void>;
  readonly empty?: Maybe<ReactNode>;
  readonly error?: Maybe<ReactNode>;
  /** The height of the scrolling part; it fills its container unless this is given. */
  readonly height?: Maybe<number | string>;
  /** As tall as its rows, but never taller than this. For a grid inside a page that scrolls itself. */
  readonly maxHeight?: Maybe<number | string>;
  /** A card is headed by its first column. This names the rows where that column has nothing to show (a draft has no
   *  number yet); null for every other row. */
  readonly cardName?: Maybe<(row: Row) => string | null>;
}

const rowId = (row: Row): string => String(row['id']);
const OVERSCAN = 8;
const CHECK_WIDTH = 44;

const PHONE = '(max-width: 640px)';
const watchPhone = (tell: () => void): (() => void) => {
  const media = window.matchMedia(PHONE);
  media.addEventListener('change', tell);
  return () => media.removeEventListener('change', tell);
};
const usePhone = (): boolean => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);

function Check({ name, checked, partly, onToggle, tabIndex }: { readonly name: string; readonly checked: boolean; readonly partly?: boolean; readonly onToggle: (range: boolean) => void; readonly tabIndex?: number }): ReactElement {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (box.current !== null) box.current.indeterminate = partly === true;
  }, [partly]);
  return (
    <label className="ok-dgrid__check">
      <input ref={box} type="checkbox" tabIndex={tabIndex} aria-label={name} checked={checked} onClick={(event) => event.stopPropagation()} onChange={(event) => onToggle((event.nativeEvent as unknown as { shiftKey?: boolean }).shiftKey === true)} />
    </label>
  );
}

interface Editing {
  readonly id: string;
  readonly column: string;
  readonly field: Field;
  readonly changes: Row;
  readonly problem: string | null;
  readonly saving: boolean;
  /** Counts the refusals: the control is built anew and takes the focus again. */
  readonly attempt: number;
}

export function DataGrid(props: DataGridProps): ReactElement {
  const { label: name, columns, rows, total, busy, sort, onSort, selected, onSelect, onOpen, href, onSave, lookup, more = 'idle', onMore, empty, error, height, maxHeight, cardName } = props;
  const phone = usePhone();
  const helpId = useId();
  const errorId = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const selectable = selected !== undefined && onSelect !== undefined;
  const list = useMemo(() => rows ?? [], [rows]);
  const offset = selectable ? 1 : 0;
  const lastColumn = columns.length - 1 + offset;

  // ---------------------------------------------------------------- which rows are on screen
  const [view, setView] = useState({ top: 0, height: 600, row: 40 });
  const measure = useCallback(() => {
    const box = scroller.current;
    if (box === null) return;
    const row = box.querySelector<HTMLElement>('[data-row]')?.offsetHeight ?? 0;
    setView((before) => {
      const next = { top: box.scrollTop, height: box.clientHeight || before.height, row: row > 0 ? row : before.row };
      return next.top === before.top && next.height === before.height && next.row === before.row ? before : next;
    });
  }, []);
  useLayoutEffect(measure, [measure, list, phone]);
  useEffect(() => {
    const box = scroller.current;
    if (box === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [measure, phone]);
  const first = Math.max(0, Math.floor(view.top / view.row) - OVERSCAN);
  const last = Math.min(list.length, Math.ceil((view.top + view.height) / view.row) + OVERSCAN);

  useEffect(() => {
    if (more === 'idle' && onMore !== undefined && !phone && list.length > 0 && last >= list.length) onMore();
  }, [more, onMore, phone, last, list.length]);

  // ---------------------------------------------------------------- the active cell
  // Row -1 is the header. The active row stays in the document when it is scrolled away, so the
  // keyboard never loses its place.
  const [cursor, setCursor] = useState({ row: 0, column: offset });
  const active = { row: Math.min(cursor.row, list.length - 1), column: Math.min(cursor.column, lastColumn) };
  const wantsFocus = useRef(false);
  const move = (row: number, column: number): void => {
    wantsFocus.current = true;
    setCursor({ row: Math.max(-1, Math.min(row, list.length - 1)), column: Math.max(0, Math.min(column, lastColumn)) });
  };
  const [editing, setEditing] = useState<Editing | null>(null);
  useLayoutEffect(() => {
    if (!wantsFocus.current || editing !== null) return;
    wantsFocus.current = false;
    const cell = scroller.current?.querySelector<HTMLElement>(`[data-cell="${active.row}:${active.column}"]`);
    cell?.focus({ preventScroll: true });
    cell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  // ---------------------------------------------------------------- selection
  const anchor = useRef<number | null>(null);
  const toggle = (index: number, range: boolean): void => {
    if (!selectable) return;
    const row = list[index];
    if (row === undefined) return;
    const next = new Set(selected);
    const on = !next.has(rowId(row));
    const from = range && anchor.current !== null ? anchor.current : index;
    for (const entry of list.slice(Math.min(from, index), Math.max(from, index) + 1)) {
      if (on) next.add(rowId(entry));
      else next.delete(rowId(entry));
    }
    anchor.current = index;
    onSelect(next);
  };
  const chosen = selectable ? list.filter((row) => selected.has(rowId(row))).length : 0;
  const toggleAll = (): void => {
    if (!selectable) return;
    const next = new Set(selected);
    for (const row of list) {
      if (chosen === list.length) next.delete(rowId(row));
      else next.add(rowId(row));
    }
    onSelect(next);
  };

  // ---------------------------------------------------------------- editing in place
  const editor = useRef<HTMLDivElement>(null);
  const left = useRef(0);
  const attempt = editing?.attempt;
  const editKey = editing === null ? null : `${editing.id}:${editing.column}`;
  useEffect(() => {
    if (editKey === null) return;
    const control = editor.current?.querySelector<HTMLElement>('input, select, textarea, button');
    control?.focus();
    if (control instanceof HTMLInputElement && control.type !== 'checkbox') control.select();
  }, [editKey, attempt]);
  useEffect(() => () => window.clearTimeout(left.current), []);

  const fieldAt = (row: Maybe<Row>, column: number): Field | null =>
    row === undefined || onSave === undefined ? null : (columns[column - offset]?.edit?.(row) ?? null);
  const startEdit = (index: number, column: number): boolean => {
    const row = list[index];
    const field = fieldAt(row, column);
    if (row === undefined || field === null || editing?.saving === true) return false;
    setCursor({ row: index, column });
    setEditing({ id: rowId(row), column: field.id, field, changes: {}, problem: null, saving: false, attempt: 0 });
    return true;
  };
  const stopEdit = (refocus: boolean): void => {
    window.clearTimeout(left.current);
    if (refocus) wantsFocus.current = true;
    setEditing(null);
  };
  const commit = async (edit: Editing, refocus: boolean, then?: () => void): Promise<void> => {
    window.clearTimeout(left.current);
    const row = list.find((entry) => rowId(entry) === edit.id);
    if (edit.saving || edit.problem !== null) return;
    if (row === undefined || onSave === undefined || Object.entries(edit.changes).every(([key, value]) => (row[key] ?? null) === (value ?? null))) {
      stopEdit(refocus);
      then?.();
      return;
    }
    setEditing({ ...edit, saving: true });
    let refused: string | null;
    try {
      refused = await onSave(row, edit.changes);
    } catch (cause) {
      refused = cause instanceof Error && cause.message !== '' ? cause.message : word('saveFailed');
    }
    if (refused === null) {
      stopEdit(refocus);
      then?.();
    } else setEditing({ ...edit, saving: false, problem: refused, attempt: edit.attempt + 1 });
  };

  // ---------------------------------------------------------------- keys
  const onKey = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (editing !== null || event.altKey || !(event.target as HTMLElement).matches('[data-cell]')) return;
    const { row, column } = active;
    const jump = event.ctrlKey || event.metaKey;
    const page = Math.max(1, Math.floor(view.height / view.row) - 2);
    const current = list[row];
    switch (event.key) {
      case 'ArrowDown': move(jump ? list.length - 1 : row + 1, column); break;
      case 'ArrowUp': move(jump ? 0 : row - 1, column); break;
      case 'ArrowRight': move(row, jump ? lastColumn : column + 1); break;
      case 'ArrowLeft': move(row, jump ? 0 : column - 1); break;
      case 'Home': move(jump ? 0 : row, 0); break;
      case 'End': move(jump ? list.length - 1 : row, lastColumn); break;
      case 'PageDown': move(row + page, column); break;
      case 'PageUp': move(Math.max(0, row - page), column); break;
      case ' ':
        if (!selectable) return;
        if (row === -1) toggleAll();
        else toggle(row, event.shiftKey);
        break;
      case 'a':
      case 'A':
        if (!jump || !selectable) return;
        onSelect(new Set([...selected, ...list.map(rowId)]));
        break;
      case 'F2':
        if (!startEdit(row, column)) return;
        break;
      case 'Enter': {
        const target = columns[column - offset];
        if (row === -1) {
          if (target === undefined) toggleAll();
          else if (target.sortable === true) onSort?.(target.id);
        } else if (current !== undefined && (column === offset || !startEdit(row, column))) {
          if (jump && href !== undefined) window.open(href(current), '_blank', 'noopener');
          else onOpen?.(current);
        }
        break;
      }
      default:
        return;
    }
    event.preventDefault();
  };
  const open = (event: MouseEvent, row: Row): void => {
    if (onOpen === undefined || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onOpen(row);
  };
  const opening = (row: Row, content: ReactNode): ReactNode =>
    href !== undefined ? (
      <a className="ok-dgrid__open" href={href(row)} tabIndex={phone ? undefined : -1} onClick={(event) => open(event, row)}>{content}</a>
    ) : onOpen !== undefined ? (
      <button type="button" className="ok-dgrid__open" tabIndex={phone ? undefined : -1} onClick={() => onOpen(row)}>{content}</button>
    ) : (
      content
    );
  const title = (row: Row, column: GridColumn): ReactNode => opening(row, column.cell(row));

  // ---------------------------------------------------------------- what is shown
  if (error !== undefined && error !== null) return <>{error}</>;
  if (rows !== null && list.length === 0 && empty !== undefined && busy !== true) return <>{empty}</>;

  const foot =
    rows === null ? null : (
      <div className="ok-dgrid__foot">
        <span>{typeof total === 'number' ? word('shownOf', { shown: formatCount(list.length), total: formatCount(total) }) : onMore !== undefined ? word('shownMore', { shown: formatCount(list.length) }) : word('shownAll', { shown: formatCount(list.length) })}</span>
        <span className="ok-grow" role="status">{more === 'loading' ? word('loadingMore') : more === 'failed' ? word('loadMoreFailed') : ''}</span>
        {onMore !== undefined && (more === 'failed' || (phone && more === 'idle')) ? <Button size="sm" onClick={onMore}>{word(more === 'failed' ? 'retry' : 'loadMore')}</Button> : null}
      </div>
    );

  if (phone) {
    const [head, ...rest] = columns;
    return (
      <div className="ok-dgrid" aria-busy={busy === true || rows === null || undefined}>
        <ul className="ok-dgrid__cards" aria-label={name}>
          {rows === null
            ? Array.from({ length: 5 }, (_, index) => <li key={index} className="ok-dgrid__card" aria-hidden="true"><Skeleton width="60%" /><Skeleton width="40%" /></li>)
            : list.map((row, index) => {
                const instead = cardName?.(row) || null;
                return (
                  <li key={rowId(row)} className="ok-dgrid__card" data-selected={selectable && selected.has(rowId(row)) ? 'true' : undefined}>
                    <div className="ok-dgrid__card-head">
                      {selectable ? <Check name={word('selectRow')} checked={selected.has(rowId(row))} onToggle={(range) => toggle(index, range)} /> : null}
                      {/* A number says nothing without its name. */}
                      {instead === null && head?.numeric === true ? <span className="ok-muted">{head.header}</span> : null}
                      {instead !== null ? opening(row, instead) : head === undefined ? null : title(row, head)}
                    </div>
                    <dl className="ok-dgrid__facts">
                      {rest.map((column) => {
                        const value = column.cell(row);
                        return value === '' || value === null ? null : <div key={column.id}><dt>{column.header}</dt><dd>{value}</dd></div>;
                      })}
                    </dl>
                  </li>
                );
              })}
        </ul>
        {foot}
      </div>
    );
  }

  const template = [...(selectable ? [`${CHECK_WIDTH}px`] : []), ...columns.map((column) => `minmax(${column.width}px, ${column.width}fr)`)].join(' ');
  const width = columns.reduce((sum, column) => sum + column.width, selectable ? CHECK_WIDTH : 0);
  const line: CSSProperties = { gridTemplateColumns: template, minWidth: width };
  const cellProps = (row: number, column: number): { 'data-cell': string; tabIndex: number; 'aria-colindex': number } => ({
    'data-cell': `${row}:${column}`,
    tabIndex: active.row === row && active.column === column ? 0 : -1,
    'aria-colindex': column + 1,
  });
  const indexes = Array.from({ length: Math.max(0, last - first) }, (_, index) => first + index);
  if (active.row >= 0 && active.row < first) indexes.unshift(active.row);
  if (active.row >= last && active.row < list.length) indexes.push(active.row);

  return (
    <div className="ok-dgrid" aria-busy={busy === true || rows === null || undefined}>
      <span id={helpId} hidden>{word('gridHelp')}</span>
      <div className="ok-dgrid__scroll" ref={scroller} style={height === undefined && maxHeight === undefined ? undefined : { height, maxHeight }} onScroll={measure}>
        <div
          role="grid"
          aria-label={name}
          aria-describedby={helpId}
          aria-rowcount={typeof total === 'number' ? total + 1 : onMore !== undefined ? -1 : list.length + 1}
          aria-colcount={lastColumn + 1}
          aria-multiselectable={selectable || undefined}
          onKeyDown={onKey}
        >
          <div role="row" aria-rowindex={1} className="ok-dgrid__row ok-dgrid__row--head" style={line}>
            {selectable ? (
              <div role="columnheader" className="ok-dgrid__cell ok-dgrid__cell--check" {...cellProps(-1, 0)}>
                <Check tabIndex={-1} name={word('selectAll')} checked={list.length > 0 && chosen === list.length} partly={chosen > 0 && chosen < list.length} onToggle={toggleAll} />
              </div>
            ) : null}
            {columns.map((column, index) => {
              const sorted = sort?.field === column.id ? sort.direction : null;
              const sortable = column.sortable === true && onSort !== undefined;
              return (
                <div
                  key={column.id}
                  role="columnheader"
                  aria-sort={!sortable ? undefined : sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'}
                  className={cx('ok-dgrid__cell', index === 0 && 'ok-dgrid__cell--first', column.numeric === true && 'ok-dgrid__cell--numeric', sortable && 'ok-dgrid__cell--sortable')}
                  data-sorted={sorted ?? undefined}
                  onClick={sortable ? () => { move(-1, index + offset); onSort(column.id); } : undefined}
                  {...cellProps(-1, index + offset)}
                >
                  <span className="ok-truncate">{column.header}</span>
                  {sortable ? <Icon name={sorted === null ? 'sort' : sorted === 'asc' ? 'sort-asc' : 'sort-desc'} size={13} /> : null}
                </div>
              );
            })}
          </div>
          <div role="rowgroup" className="ok-dgrid__body" style={rows === null ? undefined : { height: list.length * view.row, minWidth: width }}>
            {rows === null
              ? Array.from({ length: 8 }, (_, index) => (
                  <div key={index} className="ok-dgrid__row ok-dgrid__row--ghost" style={line} aria-hidden="true">
                    {selectable ? <div className="ok-dgrid__cell" /> : null}
                    {columns.map((column, at) => <div key={column.id} className="ok-dgrid__cell"><Skeleton width={`${45 + ((index + at) % 3) * 15}%`} /></div>)}
                  </div>
                ))
              : indexes.map((index) => {
                  const row = list[index];
                  if (row === undefined) return null;
                  const id = rowId(row);
                  const marked = selectable && selected.has(id);
                  return (
                    <div key={id} role="row" data-row="" aria-rowindex={index + 2} aria-selected={selectable ? marked : undefined} className="ok-dgrid__row" data-selected={marked || undefined} style={{ ...line, top: index * view.row }}>
                      {selectable ? (
                        <div role="gridcell" className="ok-dgrid__cell ok-dgrid__cell--check" {...cellProps(index, 0)}>
                          <Check tabIndex={-1} name={word('selectRow')} checked={marked} onToggle={(range) => toggle(index, range)} />
                        </div>
                      ) : null}
                      {columns.map((column, at) => {
                        const edit = editing !== null && editing.id === id && editing.column === column.id ? editing : null;
                        const place = at + offset;
                        return (
                          <div
                            key={column.id}
                            role={at === 0 ? 'rowheader' : 'gridcell'}
                            aria-readonly={onSave === undefined ? undefined : fieldAt(row, place) === null}
                            className={cx('ok-dgrid__cell', at === 0 && 'ok-dgrid__cell--first', column.numeric === true && 'ok-dgrid__cell--numeric', edit !== null && 'ok-dgrid__cell--editing')}
                            onClick={(event) => {
                              if (edit === null && !(event.target as HTMLElement).closest('a, button, input')) move(index, place);
                            }}
                            onDoubleClick={(event) => {
                              // As Enter does: what cannot be edited here opens.
                              if (edit === null && !startEdit(index, place) && !(event.target as HTMLElement).closest('a, button, input')) onOpen?.(row);
                            }}
                            {...cellProps(index, place)}
                          >
                            {edit === null ? (
                              at === 0 ? title(row, column) : <span className="ok-truncate">{column.cell(row)}</span>
                            ) : (
                              <div
                                ref={editor}
                                className="ok-dgrid__editor"
                                aria-busy={edit.saving || undefined}
                                onFocus={() => window.clearTimeout(left.current)}
                                onBlur={() => {
                                  // A list or calendar of the control may take the focus next; only
                                  // when nothing of it does, the cell was left.
                                  window.clearTimeout(left.current);
                                  left.current = window.setTimeout(() => {
                                    if (document.hasFocus() && !edit.saving) void commit(edit, false);
                                  }, 0);
                                }}
                                onKeyDown={(event) => {
                                  if (event.defaultPrevented) return;
                                  if (event.key === 'Escape') {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    if (!edit.saving) stopEdit(true);
                                  } else if (event.key === 'Enter') {
                                    event.preventDefault();
                                    void commit(edit, true);
                                  } else if (event.key === 'Tab') {
                                    event.preventDefault();
                                    void commit(edit, true, () => move(index, place + (event.shiftKey ? -1 : 1)));
                                  }
                                }}
                              >
                                <FieldInput
                                  key={edit.attempt}
                                  field={edit.field}
                                  values={{ ...row, ...edit.changes }}
                                  size="sm"
                                  label={word('editing', { column: column.header })}
                                  describedBy={edit.problem === null ? undefined : errorId}
                                  invalid={edit.problem !== null}
                                  disabled={edit.saving}
                                  lookup={lookup}
                                  onChange={(changes, problem) => {
                                    const next = { ...edit, changes: { ...edit.changes, ...changes }, problem };
                                    setEditing(next);
                                    if (problem === null && AT_ONCE(edit.field)) void commit(next, true);
                                  }}
                                />
                                {edit.problem === null ? null : <span id={errorId} role="alert" className="ok-dgrid__error">{edit.problem}</span>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
          </div>
        </div>
      </div>
      {foot}
    </div>
  );
}
