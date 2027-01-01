// The Ottili kit — Business: what stands above a list: its views, filters, columns and order.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactElement } from 'react';

import { Button, cx, Icon, IconButton, Input, MenuItem, Popover, SearchInput, Segmented, Select } from '../components.js';
import { useDebounced } from '../core.js';
import { FieldInput, type LookupOption } from './fields.js';
import { fieldText } from './field-text.js';
import { word } from './labels.js';
import { fieldOf, filterOperators, filtersOne, visibleFields, type Field, type Filter, type FilterOperator, type ObjectDefinition, type Row, type View } from './registry.js';
import { useBusiness } from './source.js';
import { differsFromView, stateOfView, type ListState } from './view-state.js';
import { named, say } from './words.js';

interface ToolProps {
  readonly object: ObjectDefinition;
  readonly state: ListState;
  readonly onState: (next: ListState) => void;
}

const operatorWord = (operator: FilterOperator): string => word(`op_${operator}`);
const WITHOUT_VALUE: readonly FilterOperator[] = ['empty', 'not_empty'];
const AMOUNTS = ['money', 'quantity', 'rate', 'number'];

// ------------------------------------------------------------------ names of records in filters

const names = new Map<string, string>();
/** An address names a record by its id only; a person needs its name. */
function useNames(field: Field, ids: readonly string[]): (id: string) => string {
  const { registry, source } = useBusiness();
  const [, redraw] = useState(0);
  const to = field.type === 'reference' ? field.to : null;
  const wanted = to === null ? '' : ids.join('\n');
  useEffect(() => {
    if (to === null || wanted === '') return undefined;
    const control = new AbortController();
    const object = registry.get(to);
    for (const id of wanted.split('\n')) {
      if (names.has(`${to}/${id}`)) continue;
      source.read(object, id, control.signal).then(
        (row) => {
          names.set(`${to}/${id}`, object.title(row));
          if (!control.signal.aborted) redraw((n) => n + 1);
        },
        () => undefined,
      );
    }
    return () => control.abort();
  }, [registry, source, to, wanted]);
  return (id) => names.get(`${to ?? ''}/${id}`) ?? '…';
}

const asRow = (field: Field, value: string): Row => ({ [field.id]: AMOUNTS.includes(field.type) ? Number(value) : field.type === 'boolean' ? value === 'true' : field.type === 'tags' ? [value] : value });

function FilterText({ field, filter }: { readonly field: Field; readonly filter: Filter }): ReactElement {
  const nameOf = useNames(field, filter.values);
  const values = filter.values.map((value) => (field.type === 'reference' ? nameOf(value) : fieldText(field, asRow(field, value)))).join(', ');
  return (
    <>
      <span>{say(field.label)}</span> <span className="ok-filter__op">{operatorWord(filter.operator)}</span>
      {values === '' ? null : <> <span className="ok-filter__value">{values}</span></>}
    </>
  );
}

// ------------------------------------------------------------------ one filter

/** Several values of a reference: search, and tick what should be in. */
function PickRecords({ field, picked, onPick, one }: { readonly one: boolean; readonly field: Field & { readonly type: 'reference' }; readonly picked: readonly string[]; readonly onPick: (ids: readonly string[]) => void }): ReactElement {
  const { registry, source } = useBusiness();
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<readonly LookupOption[] | null>(null);
  const settled = useDebounced(search, 180);
  useEffect(() => {
    const control = new AbortController();
    source.lookup(registry.get(field.to), settled, control.signal).then(
      (options) => {
        for (const option of options) names.set(`${field.to}/${option.id}`, option.label);
        if (!control.signal.aborted) setFound(options);
      },
      () => {
        if (!control.signal.aborted) setFound([]);
      },
    );
    return () => control.abort();
  }, [field.to, registry, settled, source]);
  const nameOf = useNames(field, picked);
  const kept = picked.filter((id) => found?.some((option) => option.id === id) !== true).map((id) => ({ id, label: nameOf(id) }));
  return (
    <>
      <SearchInput size="sm" value={search} onChange={setSearch} label={word('search', { name: named(field.label) })} placeholder={word('search', { name: named(field.label) })} data-autofocus />
      <Choices options={[...kept, ...(found ?? [])].map((option) => ({ value: option.id, label: option.label }))} picked={picked} onPick={onPick} one={one} empty={found === null ? word('searching') : word('noMatches')} />
    </>
  );
}

function Choices({ options, picked, onPick, one, empty }: { readonly one: boolean; readonly options: readonly { readonly value: string; readonly label: string }[]; readonly picked: readonly string[]; readonly onPick: (values: readonly string[]) => void; readonly empty?: string }): ReactElement {
  const name = useId();
  if (options.length === 0) return <p className="ok-filter__none" role="status">{empty ?? word('noChoices')}</p>;
  return (
    <div className="ok-filter__choices">
      {options.map((option) => (
        <label key={option.value} className="ok-filter__choice">
          {one ? (
            <input type="radio" name={name} checked={picked[0] === option.value} onChange={() => onPick([option.value])} />
          ) : (
            <input type="checkbox" checked={picked.includes(option.value)} onChange={(event) => onPick(event.target.checked ? [...picked, option.value] : picked.filter((value) => value !== option.value))} />
          )}
          <span className="ok-truncate">{option.label}</span>
        </label>
      ))}
    </div>
  );
}

function FilterEditor({ field, filter, onApply, onBack }: { readonly field: Field; readonly filter: Filter | null; readonly onApply: (filter: Filter) => void; readonly onBack?: (() => void) | undefined }): ReactElement {
  const operators = filterOperators(field);
  const one = filtersOne(field);
  const id = useId();
  const [operator, setOperator] = useState<FilterOperator>(filter?.operator ?? operators[0] ?? 'is');
  const [values, setValues] = useState<readonly string[]>(filter?.values ?? []);
  const [problem, setProblem] = useState<string | null>(null);
  const bare = WITHOUT_VALUE.includes(operator);
  const form = useRef<HTMLFormElement>(null);
  // The value is what a person came for; the way back and the comparison are one Tab away.
  useEffect(() => form.current?.querySelector<HTMLElement>('input, [role="radio"]')?.focus({ preventScroll: true }), []);
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    if (problem !== null || (!bare && values.length === 0)) return;
    onApply({ field: field.id, operator, values: bare ? [] : values });
  };
  const single = (): ReactElement => {
    if (field.type === 'boolean') {
      return <Segmented size="sm" label={say(field.label)} value={values[0] ?? ''} onChange={(value) => setValues([value])} options={[{ value: 'true', label: word('yes') }, { value: 'false', label: word('no') }]} />;
    }
    // An amount or a day is typed like everywhere else, everything else is plain text.
    const typed = AMOUNTS.includes(field.type) || field.type === 'date' || field.type === 'datetime';
    if (!typed) return <Input id={id} size="sm" value={values[0] ?? ''} aria-label={say(field.label)} onChange={(event) => setValues(event.target.value === '' ? [] : [event.target.value])} data-autofocus />;
    const plain: Field = field.type === 'datetime' ? { id: field.id, label: field.label, type: 'date' } : field;
    return (
      <FieldInput
        id={id}
        size="sm"
        field={plain}
        label={say(field.label)}
        values={values[0] === undefined ? {} : asRow(plain, values[0])}
        invalid={problem !== null}
        onChange={(changes, wrong) => {
          const next = changes[field.id];
          setProblem(wrong);
          setValues(next === null || next === undefined || next === '' ? [] : [String(next)]);
        }}
      />
    );
  };
  return (
    <form className="ok-filter" ref={form} onSubmit={submit}>
      <div className="ok-filter__head">
        {onBack === undefined ? null : <IconButton icon="chevron-left" label={word('back')} size="sm" onClick={onBack} />}
        <strong>{say(field.label)}</strong>
      </div>
      {operators.length < 2 ? null : (
        <Select
          size="sm"
          label={say(field.label)}
          value={operator}
          onChange={(value) => setOperator(value as FilterOperator)}
          options={operators.map((entry) => ({ value: entry, label: operatorWord(entry) }))}
        />
      )}
      {bare ? null : field.type === 'select' || field.type === 'status' ? (
        <Choices options={field.options.map((option) => ({ value: option.value, label: say(option.label) }))} picked={values} onPick={setValues} one={one} />
      ) : field.type === 'reference' ? (
        <PickRecords field={field} picked={values} onPick={setValues} one={one} />
      ) : (
        single()
      )}
      {problem === null ? null : <p className="ok-form__message" role="alert">{problem}</p>}
      <Button type="submit" size="sm" variant="primary" block disabled={problem !== null || (!bare && values.length === 0)}>{word('apply')}</Button>
    </form>
  );
}

export function FilterBar({ object, state, onState }: ToolProps): ReactElement {
  const { can } = useBusiness();
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<Field | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const fields = visibleFields(object, can).filter((field) => filterOperators(field).length > 0);
  // A second question about the same field would replace the first on the server, so it is not offered.
  const free = fields.filter((field) => !filtersOne(field) || !state.filters.some((filter) => filter.field === field.id));
  const set = (filters: readonly Filter[]): void => onState({ ...state, filters });
  const open = (next: boolean): void => {
    setAdding(next);
    setChosen(null);
  };
  if (fields.length === 0) return <></>;
  return (
    <div className="ok-filters">
      {state.filters.map((filter, index) => {
        const field = fieldOf(object, filter.field);
        if (field === undefined) return null;
        return (
          <span key={`${filter.field}-${filter.operator}-${index}`} className="ok-filter-chip">
            <Popover
              label={say(field.label)}
              width={260}
              open={editing === index}
              onOpenChange={(next) => setEditing(next ? index : null)}
              trigger={({ open: shown, toggle }) => (
                <button type="button" className="ok-filter-chip__text" aria-haspopup="dialog" aria-expanded={shown} onClick={toggle}><FilterText field={field} filter={filter} /></button>
              )}
            >
              <FilterEditor field={field} filter={filter} onApply={(next) => { set(state.filters.map((entry, at) => (at === index ? next : entry))); setEditing(null); }} />
            </Popover>
            <button type="button" className="ok-filter-chip__drop" aria-label={word('removeFilter', { name: say(field.label) })} onClick={() => set(state.filters.filter((_, at) => at !== index))}><Icon name="close" size={12} /></button>
          </span>
        );
      })}
      <Popover
        label={word('addFilter')}
        width={260}
        open={adding}
        onOpenChange={open}
        trigger={({ open: shown, toggle }) => <Button size="sm" variant="ghost" icon="filter" aria-haspopup="dialog" aria-expanded={shown} onClick={toggle}>{word('filter')}</Button>}
      >
        {chosen === null ? (
          <div className="ok-menu" role="menu" aria-label={word('addFilter')}>
            {free.map((field) => <MenuItem key={field.id} onSelect={() => setChosen(field)}>{say(field.label)}</MenuItem>)}
          </div>
        ) : (
          <FilterEditor key={chosen.id} field={chosen} filter={null} onBack={() => setChosen(null)} onApply={(next) => { set([...state.filters, next]); open(false); }} />
        )}
      </Popover>
    </div>
  );
}

// ------------------------------------------------------------------ columns and order

export function DisplayMenu({ object, state, onState }: ToolProps): ReactElement {
  const { can } = useBusiness();
  const id = useId();
  const fields = visibleFields(object, can);
  const sortable = fields.filter((field) => field.sortable === true);
  const shown = state.columns.map((column) => fieldOf(object, column)).filter((field): field is Field => field !== undefined);
  const hidden = fields.filter((field) => field.column !== false && !state.columns.includes(field.id));
  const move = (index: number, by: number): void => {
    const columns = [...state.columns];
    const [column] = columns.splice(index, 1);
    if (column !== undefined) columns.splice(index + by, 0, column);
    onState({ ...state, columns });
  };
  return (
    <Popover label={word('display')} width={280} align="end" trigger={({ open, toggle }) => <Button size="sm" variant="ghost" icon="columns" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>{word('display')}</Button>}>
      <div className="ok-display">
        {sortable.length === 0 ? null : (
          <div className="ok-display__sort">
            <label htmlFor={id} className="ok-display__title">{word('sortBy')}</label>
            <Select
              id={id}
              size="sm"
              value={state.sort?.field ?? ''}
              onChange={(value) => onState({ ...state, sort: value === '' ? null : { field: value, direction: state.sort?.direction ?? 'asc' } })}
              options={[{ value: '', label: word('noOrder') }, ...sortable.map((field) => ({ value: field.id, label: say(field.label) }))]}
            />
            {state.sort === null ? null : (
              <Segmented size="sm" label={word('sortBy')} value={state.sort.direction} onChange={(direction) => state.sort !== null && onState({ ...state, sort: { field: state.sort.field, direction: direction as 'asc' | 'desc' } })} options={[{ value: 'asc', label: word('ascending') }, { value: 'desc', label: word('descending') }]} />
            )}
          </div>
        )}
        <p className="ok-display__title">{word('columns')}</p>
        <ul className="ok-display__columns">
          {shown.map((field, index) => (
            <li key={field.id}>
              <label className="ok-filter__choice">
                <input type="checkbox" checked disabled={shown.length === 1} onChange={() => onState({ ...state, columns: state.columns.filter((column) => column !== field.id) })} />
                <span className="ok-truncate">{say(field.label)}</span>
              </label>
              <IconButton icon="arrow-up" size="sm" label={word('moveUp', { field: say(field.label) })} disabled={index === 0} onClick={() => move(index, -1)} />
              <IconButton icon="arrow-down" size="sm" label={word('moveDown', { field: say(field.label) })} disabled={index === shown.length - 1} onClick={() => move(index, 1)} />
            </li>
          ))}
          {hidden.map((field) => (
            <li key={field.id}>
              <label className="ok-filter__choice">
                <input type="checkbox" checked={false} onChange={() => onState({ ...state, columns: [...state.columns, field.id] })} />
                <span className="ok-truncate">{say(field.label)}</span>
              </label>
            </li>
          ))}
        </ul>
      </div>
    </Popover>
  );
}

// ------------------------------------------------------------------ views

/** The person's own views. They stand behind the ones the product brings. */
export function useViews(object: ObjectDefinition): { readonly own: readonly View[]; readonly all: readonly View[]; readonly ready: boolean; readonly store: ((views: readonly View[]) => Promise<void>) | undefined; readonly shareable: boolean } {
  const { source } = useBusiness();
  // Everything that was loaded: the person's own views and the ones others share.
  const [saved, setSaved] = useState<readonly View[] | null>(source.views === undefined ? [] : null);
  useEffect(() => {
    if (source.views === undefined) return undefined;
    let gone = false;
    source.views.load(object).then(
      (views) => !gone && setSaved(views),
      // Without the own views the list still works.
      () => !gone && setSaved([]),
    );
    return () => {
      gone = true;
    };
  }, [object, source]);
  const all = useMemo(() => [...object.views, ...(saved ?? [])], [object, saved]);
  const own = useMemo(() => (saved ?? []).filter((view) => view.foreign !== true), [saved]);
  const store = source.views === undefined || source.views.writable === false ? undefined : async (views: readonly View[]): Promise<void> => {
    await source.views?.store(object, views);
    setSaved([...views, ...(saved ?? []).filter((view) => view.foreign === true)]);
  };
  return { own, all, ready: saved !== null, store, shareable: source.views?.shareable === true };
}

export function ViewBar({ object, state, onState, own, all, store, shareable, onProblem }: ToolProps & Omit<ReturnType<typeof useViews>, 'ready'> & { readonly onProblem: (error: unknown) => void }): ReactElement | null {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [forAll, setForAll] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const current = all.find((view) => view.id === state.view);
  const changed = current !== undefined && differsFromView(state, current);
  const mine = own.find((view) => view.id === state.view);
  const snapshot = (id: string, label: string): View => ({ id, label: { en: label, de: label }, columns: state.columns, filters: state.filters, ...(state.sort === null ? {} : { sort: state.sort }), ...(current?.board === true ? { board: true } : {}), ...(forAll ? { shared: true } : {}) });
  const keep = async (views: readonly View[], next: ListState): Promise<void> => {
    if (store === undefined) return;
    setBusy(true);
    try {
      await store(views);
      onState(next);
      setNaming(false);
      setName('');
    } catch (error) {
      onProblem(error);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [state.view]);
  if (all.length < 2 && !changed) return null;
  return (
    <div className="ok-views">
      <div ref={strip} className="ok-views__strip" role="group" aria-label={word('views')}>
        {all.map((view) => (
          <button key={view.id} type="button" className={cx('ok-views__view', view.id === state.view && 'is-current')} aria-current={view.id === state.view ? 'true' : undefined} onClick={() => onState({ ...stateOfView(view), search: state.search })}>
            {view.shared === true ? <span title={word('sharedView')}><Icon name="users" size={12} /> </span> : null}
            {say(view.label)}
          </button>
        ))}
      </div>
      {changed ? <Button size="sm" variant="ghost" onClick={() => current !== undefined && onState({ ...stateOfView(current), search: state.search })}>{word('resetFilters')}</Button> : null}
      {store === undefined || (!changed && mine === undefined) ? null : (
        <Popover label={word('saveView')} width={260} align="end" open={naming} onOpenChange={(open) => { if (open) setForAll(mine?.shared === true); setNaming(open); }} trigger={({ open, toggle }) => <Button size="sm" variant="ghost" icon="bookmark" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>{word('saveView')}</Button>}>
          <form
            className="ok-filter"
            onSubmit={(event) => {
              event.preventDefault();
              const label = name.trim();
              if (label === '' || busy) return;
              const view = snapshot(`own-${Date.now().toString(36)}`, label);
              void keep([...own, view], { ...state, view: view.id });
            }}
          >
            <Input size="sm" value={name} maxLength={60} aria-label={word('viewName')} placeholder={word('viewName')} onChange={(event) => setName(event.target.value)} data-autofocus />
            {shareable ? (
              <label className="ok-filter__choice">
                <input type="checkbox" checked={forAll} onChange={(event) => setForAll(event.target.checked)} />
                <span>{word('shareView')}</span>
              </label>
            ) : null}
            <Button type="submit" size="sm" variant="primary" block loading={busy} disabled={name.trim() === ''}>{word('saveView')}</Button>
            {mine === undefined ? null : (
              <>
                {changed || forAll !== (mine.shared === true) ? <Button size="sm" block disabled={busy} onClick={() => void keep(own.map((view) => (view.id === mine.id ? { ...snapshot(mine.id, ''), label: mine.label } : view)), state)}>{word('updateView', { name: say(mine.label) })}</Button> : null}
                <Button size="sm" variant="ghost" block disabled={busy} onClick={() => void keep(own.filter((view) => view.id !== mine.id), stateOfView(object.views[0]))}>{word('deleteView', { name: say(mine.label) })}</Button>
              </>
            )}
          </form>
        </Popover>
      )}
    </div>
  );
}
