// The Ottili kit — Business: the list of an object, complete from its registry entry. What it shows
// is in the address, so a list can be sent to a colleague and the back button does what it should.
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';

import { Button, Empty, ErrorState, PageHeader, SearchInput } from '../components.js';
import { useDebounced, useRouter, useToast } from '../core.js';
import { ApiError } from '../api.js';
import { today } from '../logic.js';
import { BulkBar } from '../patterns.js';
import { useActions } from './actions.js';
import { collect, csvOf, download } from './export.js';
import { FormDrawer } from './form.js';
import { fieldText } from './field-text.js';
import { columnsOf, DataGrid } from './grid.js';
import { word } from './labels.js';
import { DisplayMenu, FilterBar, useViews, ViewBar } from './list-tools.js';
import { recordPath } from './paths.js';
import { availableActions, fieldOf, type ObjectDefinition, type Row } from './registry.js';
import { problemOf, useBusiness, type ListRequest, type SaveResult } from './source.js';
import { ObjectBoard } from './object-board.js';
import { useRecords } from './use-records.js';
import { narrowedBy, nextSort, readState, writeState, type ListState } from './view-state.js';
import { named, say } from './words.js';

type Maybe<T> = T | undefined;

/** What the grid shows when a cell could not be saved. */
export const refusal = (result: SaveResult): string | null => {
  if (result.ok) return null;
  if (result.kind === 'conflict') return word('changedMeanwhile');
  if (result.kind === 'failed') return result.message;
  return [result.message, ...Object.values(result.fields)].filter(Boolean).join(' ');
};

export function NoPermission({ object }: { readonly object: ObjectDefinition }): ReactElement {
  return <Empty icon="lock" title={word('noPermissionTitle')} body={word('noPermissionBody', { name: named(object.label.many) })} />;
}

export interface ObjectListProps {
  /** The id of the object in the registry. */
  readonly object: string;
  /** More buttons next to "New". */
  readonly actions?: Maybe<ReactNode>;
  /** What to say, and offer, when there is nothing yet. */
  readonly emptyBody?: Maybe<ReactNode>;
  readonly emptyActions?: Maybe<ReactNode>;
  /** Replaces the drawer with the form, for objects with a screen of their own. */
  readonly onCreate?: Maybe<() => void>;
  /** Which rows this list lets people edit in place, beyond permission and the `editable` rule of the object. */
  readonly editable?: Maybe<(row: Row) => boolean>;
  readonly height?: Maybe<number | string>;
}

export function ObjectList({ object: id, actions, emptyBody, emptyActions, onCreate, editable, height }: ObjectListProps): ReactElement {
  const { registry, can } = useBusiness();
  const object = registry.get(id);
  return can(object.permissions.read) ? <List key={id} {...{ object, actions, emptyBody, emptyActions, onCreate, editable, height }} /> : <NoPermission object={object} />;
}

function List({ object, actions, emptyBody, emptyActions, onCreate, editable, height }: Omit<ObjectListProps, 'object'> & { readonly object: ObjectDefinition }): ReactElement {
  const { registry, can, source } = useBusiness();
  const router = useRouter();
  const toast = useToast();
  const views = useViews(object);
  const state = useMemo(() => readState(object, views.all, router.search, can), [object, views.all, router.search, can]);
  const setState = (next: ListState): void => router.go(`${router.path}${writeState(next, views.all, router.search)}`, { replace: true });

  // The field follows the keyboard; the address and the server follow after a pause.
  const [search, setSearch] = useState(state.search);
  const settled = useDebounced(search, 250);
  const written = useRef(state.search);
  const latest = useRef(setState);
  latest.current = setState;
  const current = useRef(state);
  current.current = state;
  useEffect(() => {
    if (settled === written.current) return;
    written.current = settled;
    latest.current({ ...current.current, search: settled });
  }, [settled]);
  useEffect(() => {
    if (state.search === written.current) return;
    written.current = state.search;
    setSearch(state.search);
  }, [state.search]);

  const request: Omit<ListRequest, 'cursor' | 'limit'> = { search: state.search, filters: state.filters, sort: state.sort };
  const board = object.board !== undefined && source.board !== undefined && views.all.find((view) => view.id === state.view)?.board === true;
  const records = useRecords(object, request, !board);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const question = JSON.stringify(request);
  // A selection belongs to what is on screen; nothing may happen to a record nobody sees any more.
  useEffect(() => setSelected(new Set()), [question]);
  const [creating, setCreating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const runner = useActions(object, (rows) => {
    for (const row of rows) records.put(row);
    setSelected(new Set());
  });

  const columns = useMemo(() => columnsOf(object, state.columns, can, editable), [object, state.columns, can, editable]);
  const picked = (records.rows ?? []).filter((row) => selected.has(String(row['id'])));
  const bulk = (object.actions ?? []).filter((action) => action.bulk === true && can(action.permission));
  const mayCreate = object.permissions.create !== undefined && can(object.permissions.create);
  const many = say(object.label.many);
  const narrowed = narrowedBy(state, views.all);

  const exportAll = async (): Promise<void> => {
    setExporting(true);
    try {
      const { rows, cut } = await collect(source, object, request, new AbortController().signal);
      const fields = state.columns.flatMap((column) => fieldOf(object, column) ?? []);
      download(`${many}-${today()}.csv`, csvOf(fields, rows));
      if (cut) toast(word('exportCut', { count: rows.length }), { timeout: 10_000 });
    } catch (error) {
      toast(word('exportFailed'), { tone: 'danger', detail: problemOf(error, 'load') });
    } finally {
      setExporting(false);
    }
  };
  const create = onCreate ?? (() => setCreating(true));
  const createButton = mayCreate ? <Button variant="primary" icon="plus" onClick={create}>{word('newOne', { name: named(object.label.one) })}</Button> : null;
  const forbidden = records.error instanceof ApiError && records.error.status === 403;

  const nothing = narrowed === 'person' ? (
    <Empty icon="search" title={word('noneFound')} body={word('noneFoundHelp')} actions={<Button onClick={() => { setSearch(''); written.current = ''; setState({ ...state, search: '', filters: [] }); }}>{word('clearFilters')}</Button>} />
  ) : narrowed === 'view' ? (
    <Empty icon={object.icon ?? 'inbox'} title={word('noneInView')} actions={emptyActions ?? createButton ?? undefined} />
  ) : (
    <Empty icon={object.icon ?? 'inbox'} title={word('noneYet', { name: named(object.label.many) })} body={emptyBody} actions={emptyActions ?? createButton ?? undefined} />
  );

  if (forbidden) return <NoPermission object={object} />;
  return (
    <div className="ok-list">
      <PageHeader title={many} actions={<>{actions}<Button icon="download" loading={exporting} onClick={() => void exportAll()}>{word('export')}</Button>{createButton}</>} />
      <ViewBar object={object} state={state} onState={setState} own={views.own} all={views.all} store={views.store} shareable={views.shareable} onProblem={(error) => toast(problemOf(error), { tone: 'danger' })} />
      <div className="ok-list__tools">
        {object.searchable === false ? null : <SearchInput className="ok-list__search" size="sm" value={search} onChange={setSearch} label={word('search', { name: named(object.label.many) })} placeholder={word('search', { name: named(object.label.many) })} />}
        <FilterBar object={object} state={state} onState={setState} />
        <span className="ok-grow" />
        <DisplayMenu object={object} state={state} onState={setState} />
      </div>
      {board || bulk.length === 0 ? null : (
        <BulkBar count={selected.size} onClear={() => setSelected(new Set())}>
          {bulk.map((action) => {
            // Only what every chosen record allows; otherwise the button would promise too much.
            const possible = picked.length > 0 && picked.every((row) => availableActions(object, row, can, source.allowed?.(object, row)).some((entry) => entry.action.id === action.id && entry.blocked === null));
            return <Button key={action.id} size="sm" variant={action.kind === 'danger' ? 'danger' : 'default'} disabled={!possible} loading={runner.running === action.id} onClick={() => runner.start(action, picked)}>{say(action.label)}</Button>;
          })}
        </BulkBar>
      )}
      {board ? <ObjectBoard object={object} request={request} fields={state.columns.flatMap((column) => fieldOf(object, column) ?? [])} empty={nothing} /> : <DataGrid
        label={many}
        height={height}
        columns={columns}
        rows={views.ready ? records.rows : null}
        total={records.total}
        busy={records.busy && records.rows !== null}
        sort={state.sort}
        onSort={(field) => setState({ ...state, sort: nextSort(state.sort, field) })}
        selected={bulk.length === 0 ? undefined : selected}
        onSelect={bulk.length === 0 ? undefined : setSelected}
        href={(row) => recordPath(object, row)}
        cardName={(row) => { const first = fieldOf(object, state.columns[0] ?? ''); return first !== undefined && fieldText(first, row) === '' ? object.title(row) : null; }}
        onOpen={(row) => router.go(recordPath(object, row))}
        lookup={(to, text, signal) => source.lookup(registry.get(to), text, signal)}
        onSave={async (row, changes) => {
          try {
            const result = await source.update(object, row, changes);
            if (result.ok) records.put(result.row);
            else if (result.kind === 'conflict') records.put(result.latest);
            return refusal(result);
          } catch (error) {
            return problemOf(error);
          }
        }}
        more={records.more}
        onMore={records.onMore}
        error={records.error === null ? null : <ErrorState error={records.error instanceof Error ? records.error : null} title={word('listFailed', { name: many })} message={problemOf(records.error, 'load')} onRetry={records.reload} />}
        empty={nothing}
      />}
      {runner.dialog}
      <FormDrawer open={creating} object={object} onClose={() => setCreating(false)} onSaved={(row) => { setCreating(false); router.go(recordPath(object, row)); }} />
    </div>
  );
}
