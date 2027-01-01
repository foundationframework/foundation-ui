// The Ottili kit — Business: what a list currently shows, and how that reads in the address bar.
// `?view=open&q=muster&f.status=is:open,sent&f.total=from:10000&sort=-total&cols=number,total`
// Only what differs from the view is written, so a plain address stays plain. Whatever an address
// names that the object does not have (an old link, a removed app) is ignored.
import { fieldOf, filterOperators, filtersOne, type Can, type Filter, type FilterOperator, type ObjectDefinition, type Sort, type View } from './registry.js';

export interface ListState {
  readonly view: string;
  readonly search: string;
  readonly filters: readonly Filter[];
  readonly sort: Sort | null;
  readonly columns: readonly string[];
}

const FILTER = 'f.';
const NO_FILTERS = 'none';
const OWN = new Set(['view', 'q', 'sort', 'cols', 'filters']);
const WITHOUT_VALUE: readonly FilterOperator[] = ['empty', 'not_empty'];

const pack = (values: readonly string[]): string => values.map((value) => value.replace(/[\\,]/g, '\\$&')).join(',');
function unpack(text: string): string[] {
  const values = [''];
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? '';
    if (char === ',') values.push('');
    else {
      if (char === '\\') index += 1;
      values[values.length - 1] += char === '\\' ? (text[index] ?? '') : char;
    }
  }
  return values.filter((value) => value !== '');
}

export const stateOfView = (view: View): ListState => ({
  view: view.id,
  search: '',
  filters: view.filters ?? [],
  sort: view.sort ?? null,
  columns: view.columns,
});

const filterKey = (filter: Filter): string => JSON.stringify([filter.field, filter.operator, [...filter.values].sort()]);
const sameFilters = (a: readonly Filter[], b: readonly Filter[]): boolean =>
  a.length === b.length && a.map(filterKey).sort().join() === b.map(filterKey).sort().join();
const sameSort = (a: Sort | null, b: Sort | null): boolean => a?.field === b?.field && a?.direction === b?.direction;
const sameColumns = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((id, index) => id === b[index]);

/** Whether filters, sort or columns differ from the view: then there is something to save. */
export const differsFromView = (state: ListState, view: View): boolean =>
  !sameFilters(state.filters, view.filters ?? []) || !sameSort(state.sort, view.sort ?? null) || !sameColumns(state.columns, view.columns);

/** Reads the address. `views` are the object's own and the saved ones; the first is the default. */
export function readState(object: ObjectDefinition, views: readonly View[], query: string, can: Can = () => true): ListState {
  const params = new URLSearchParams(query);
  const view = views.find((entry) => entry.id === params.get('view')) ?? views[0] ?? object.views[0];
  const base = stateOfView(view);
  const seen = (id: string) => {
    const field = fieldOf(object, id);
    return field === undefined || (field.permission !== undefined && !can(field.permission)) ? undefined : field;
  };
  const usable = (filter: Filter): boolean => {
    const field = seen(filter.field);
    if (field === undefined || !filterOperators(field).includes(filter.operator) || (filtersOne(field) && filter.values.length > 1)) return false;
    return WITHOUT_VALUE.includes(filter.operator) ? filter.values.length === 0 : filter.values.length > 0;
  };

  const named: Filter[] = [];
  for (const [key, value] of params) {
    if (!key.startsWith(FILTER)) continue;
    const at = value.indexOf(':');
    named.push({
      field: key.slice(FILTER.length),
      operator: (at < 0 ? value : value.slice(0, at)) as FilterOperator,
      values: at < 0 ? [] : unpack(value.slice(at + 1)),
    });
  }
  const filters = named.length > 0 ? named : params.get('filters') === NO_FILTERS ? [] : base.filters;

  const sortText = params.get('sort');
  let asked = base.sort;
  if (sortText === '') asked = null;
  else if (sortText !== null) asked = { field: sortText.replace(/^-/, ''), direction: sortText.startsWith('-') ? 'desc' : 'asc' };
  const sort = asked !== null && seen(asked.field)?.sortable === true ? asked : null;

  const isColumn = (id: string): boolean => {
    const field = seen(id);
    return field !== undefined && field.column !== false;
  };
  const columns = [...new Set(unpack(params.get('cols') ?? ''))].filter(isColumn);
  return {
    view: view.id,
    search: params.get('q') ?? '',
    filters: filters.filter(usable),
    sort,
    columns: columns.length > 0 ? columns : base.columns.filter(isColumn),
  };
}

/** Writes the address. Parameters that belong to something else on the screen stay as they are. */
export function writeState(state: ListState, views: readonly View[], query = ''): string {
  const params = new URLSearchParams(query);
  for (const key of [...params.keys()]) if (OWN.has(key) || key.startsWith(FILTER)) params.delete(key);
  const view = views.find((entry) => entry.id === state.view);
  if (view === undefined || view !== views[0]) params.set('view', state.view);
  if (state.search !== '') params.set('q', state.search);
  if (view === undefined || !sameFilters(state.filters, view.filters ?? [])) {
    if (state.filters.length === 0) params.set('filters', NO_FILTERS);
    for (const { field, operator, values } of state.filters) {
      params.append(FILTER + field, WITHOUT_VALUE.includes(operator) ? operator : `${operator}:${pack(values)}`);
    }
  }
  if (view === undefined || !sameSort(state.sort, view.sort ?? null)) {
    // An empty `sort=` says "no order", where the view itself has one.
    params.set('sort', state.sort === null ? '' : (state.sort.direction === 'desc' ? '-' : '') + state.sort.field);
  }
  if (view === undefined || !sameColumns(state.columns, view.columns)) params.set('cols', pack(state.columns));
  // Colons, commas and slashes are allowed in a query and keep the address readable.
  const text = params.toString().replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%2F/g, '/');
  return text === '' ? '' : `?${text}`;
}

/** Who narrowed the list: nobody, the chosen view as it is, or the person with a search or filters of their own. */
export function narrowedBy(state: ListState, views: readonly View[]): 'nobody' | 'view' | 'person' {
  if (state.search !== '') return 'person';
  if (state.filters.length === 0) return 'nobody';
  const view = views.find((entry) => entry.id === state.view);
  return view !== undefined && sameFilters(state.filters, view.filters ?? []) ? 'view' : 'person';
}

/** Sorting by a column heading: ascending, descending, then back to no order of one's own. */
export function nextSort(sort: Sort | null, field: string): Sort | null {
  if (sort?.field !== field) return { field, direction: 'asc' };
  return sort.direction === 'asc' ? { field, direction: 'desc' } : null;
}
