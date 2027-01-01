// The Ottili kit — Business: the object registry. One definition per business object says which fields,
// relations, tabs, actions and permissions it has; list, record, form and search all read it.
// This file knows nothing about React or HTTP. Definitions are checked when the registry is made:
// a mistake in the product's own objects throws, a mistake in an app's extension leaves that app out.
import type { Words } from './words.js';

export type Row = Readonly<Record<string, unknown>>;
export type Can = (permission: string) => boolean;
export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export interface Option {
  readonly value: string;
  readonly label: Words;
  readonly tone?: StatusTone;
}

/** `one`: the server compares with a single value, so no second one can be ticked. */
export type Filterable = boolean | { readonly operators?: readonly FilterOperator[]; readonly one?: boolean };

interface FieldBase {
  readonly id: string;
  readonly label: Words;
  readonly help?: Words;
  readonly required?: boolean;
  /** `true`: set by the server. `after_create`: chosen once, then fixed. */
  readonly readOnly?: boolean | 'after_create';
  /** The section of the form and the record this field belongs to. */
  readonly group?: string;
  /** Whoever lacks it never sees the field. */
  readonly permission?: string;
  /** Whoever lacks it sees the field but cannot change it. */
  readonly editPermission?: string;
  readonly sortable?: boolean;
  /** Say what the server can do when it can do less than the field type offers. */
  readonly filterable?: Filterable;
  /** `false`: never a column, for values that make no sense in a list. */
  readonly column?: false;
  readonly width?: number;
  /** Show the field in the form only while this holds. */
  readonly when?: (values: Row) => boolean;
}

export type PlainFieldType = 'text' | 'longtext' | 'email' | 'phone' | 'url' | 'number' | 'date' | 'datetime' | 'boolean' | 'tags' | 'address';
/** Amounts are integers: money in minor units, quantity in thousandths, rate in basis points. */
export type Field =
  | (FieldBase & { readonly type: PlainFieldType })
  | (FieldBase & { readonly type: 'rate' })
  | (FieldBase & { readonly type: 'money'; readonly currency: { readonly field: string } | { readonly code: string } })
  | (FieldBase & { readonly type: 'quantity'; readonly unitField?: string })
  | (FieldBase & { readonly type: 'select' | 'status'; readonly options: readonly Option[] })
  | (FieldBase & {
      readonly type: 'reference';
      readonly to: string;
      /** The field of this row that already carries the name, so a list needs no second request. */
      readonly labelField?: string;
      /** Offer "create new" while searching. */
      readonly creatable?: boolean;
    })
  /** Points to a record of any of these kinds: what a task or a note is about. The value is a `RecordLink`. */
  | (FieldBase & { readonly type: 'record'; readonly to: readonly string[] });
export type FieldType = Field['type'];

export interface Group {
  readonly id: string;
  readonly label: Words;
}

/** Other records that point to this one: the invoices of a company, through their `organization_id`; its tasks, through a field of type `record`. */
export interface Relation {
  readonly id: string;
  readonly label: Words;
  readonly to: string;
  readonly by: string;
  readonly permission?: string;
  /** Whoever adds one stays on this page: small things like tasks and notes. */
  readonly stay?: boolean;
}

/** A tab shows a relation, or a screen the product registers under `slot`. */
export type Tab = {
  readonly id: string;
  readonly label: Words;
  readonly permission?: string;
} & ({ readonly relation: string } | { readonly slot: string });

export interface Action {
  readonly id: string;
  readonly label: Words;
  /** What is said when it worked: "Quote sent". */
  readonly done?: Words;
  readonly permission: string;
  /** `primary` is the expected next step. `danger` cannot be undone. */
  readonly kind?: 'primary' | 'default' | 'danger';
  /** The states in which the step exists. Leave out for a step that is always possible. */
  readonly from?: readonly string[];
  /** Why the step is not possible right now, or null. Shown next to the disabled step. */
  readonly blocked?: (row: Row) => Words | null;
  readonly input?: readonly Field[];
  /** First values the record does not carry itself: today's date, the open amount. */
  readonly proposal?: (row: Row) => Row;
  readonly confirm?: { readonly title: Words; readonly body: Words };
  readonly bulk?: boolean;
}

export type FilterOperator = 'is' | 'is_not' | 'contains' | 'from' | 'to' | 'empty' | 'not_empty';
export interface Filter {
  readonly field: string;
  readonly operator: FilterOperator;
  readonly values: readonly string[];
}
export interface Sort {
  readonly field: string;
  readonly direction: 'asc' | 'desc';
}
export interface View {
  readonly id: string;
  readonly label: Words;
  readonly columns: readonly string[];
  readonly filters?: readonly Filter[];
  readonly sort?: Sort;
  /** Shows the records as cards in columns, for an object with a `board`. `columns` are then what a card says below its name. */
  readonly board?: boolean;
  /** A person's own view that the whole company is offered. */
  readonly shared?: boolean;
  /** Somebody else's shared view: it can be opened, not changed. */
  readonly foreign?: boolean;
}

/** The columns a record moves through, like the stages of a deal. Which ones there are, the source answers (`board`). */
export interface BoardSpec {
  /** Who may move a card. */
  readonly permission: string;
  /** The money field that is added up above each column. */
  readonly sum?: string;
}

export interface ObjectDefinition {
  readonly id: string;
  readonly label: { readonly one: Words; readonly many: Words };
  readonly icon?: string;
  /** Where its list lives; a record is `<path>/<id>`. */
  readonly path: string;
  /** `false`: the server has no free text search for these records, so the list shows no search field. */
  readonly searchable?: boolean;
  readonly title: (row: Row) => string;
  readonly subtitle?: (row: Row) => string | null;
  readonly fields: readonly Field[];
  readonly groups?: readonly Group[];
  readonly status?: string;
  /** Facts shown in the record header, in this order. */
  readonly facts?: readonly string[];
  readonly relations?: readonly Relation[];
  readonly tabs?: readonly Tab[];
  readonly actions?: readonly Action[];
  readonly permissions: { readonly read: string; readonly create?: string; readonly update?: string };
  /**
   * What the state of a record still lets anybody change, beyond permission: nothing on a sent quote,
   * everything but the customer on a confirmed order. Decides over the form, the list and the edit
   * button alike, so nobody is offered a change the server refuses. Leave out when there is no such state.
   */
  readonly editable?: (row: Row, field: Field) => boolean;
  readonly duplicates?: Duplicates;
  readonly board?: BoardSpec;
  /**
   * What a new record starts with where the answer is nearly always the same: the currency, the unit,
   * a date in thirty days. It can be changed in the form, and what the caller already knows goes first.
   */
  readonly initial?: () => Row;
  /** The first view is the one the list opens with. */
  readonly views: readonly [View, ...View[]];
}

/** What an app adds. Every id it brings starts with `<app>:`, so it can never replace something. */
export interface Extension {
  readonly app: string;
  readonly objects?: readonly ObjectDefinition[];
  readonly extend?: readonly {
    readonly object: string;
    readonly fields?: readonly Field[];
    readonly groups?: readonly Group[];
    readonly relations?: readonly Relation[];
    readonly tabs?: readonly Tab[];
    readonly actions?: readonly Action[];
  }[];
}

export interface Registry {
  readonly objects: readonly ObjectDefinition[];
  /** Throws for an id nobody registered: that is a programming mistake, not a missing record. */
  readonly get: (id: string) => ObjectDefinition;
  readonly find: (id: string) => ObjectDefinition | undefined;
  /** Apps that were left out, and why. */
  readonly rejected: readonly { readonly app: string; readonly problems: readonly string[] }[];
}

/**
 * For records that are easily entered twice, like companies. A new one is compared with what is there
 * while it is typed, a record names the ones that look like it, and two of them can become one.
 */
export interface Duplicates {
  /** `find` compares, `merge` makes one of two. Without the second right the page only names them. */
  readonly permissions: { readonly find: string; readonly merge: string };
  /** The text fields that tell whether it is the same thing: name, website, VAT id. */
  readonly by: readonly string[];
  /** Fields the record that stays takes from the other one when its own are empty. The owning module decides; this only says it. */
  readonly fills: readonly string[];
  /** What moves over with a merge, as a sentence. */
  readonly moves: Words;
  /** The id of the record this one was merged into, or null. */
  readonly mergedInto: (row: Row) => string | null;
}

/** Types and completes a definition where it is written. */
export const defineObject = (definition: ObjectDefinition): ObjectDefinition => definition;

/** The first one is what a new filter starts with. */
const OPERATORS: Readonly<Record<FieldType, readonly FilterOperator[]>> = {
  text: ['contains', 'is', 'empty', 'not_empty'],
  longtext: ['contains', 'empty', 'not_empty'],
  email: ['contains', 'is', 'empty', 'not_empty'],
  phone: ['contains', 'is', 'empty', 'not_empty'],
  url: ['contains', 'empty', 'not_empty'],
  number: ['from', 'to', 'is'],
  quantity: ['from', 'to', 'is'],
  money: ['from', 'to', 'is'],
  rate: ['from', 'to', 'is'],
  date: ['from', 'to', 'is', 'empty', 'not_empty'],
  datetime: ['from', 'to', 'empty', 'not_empty'],
  boolean: ['is'],
  tags: ['is', 'is_not', 'empty', 'not_empty'],
  address: ['contains'],
  select: ['is', 'is_not', 'empty', 'not_empty'],
  status: ['is', 'is_not'],
  reference: ['is', 'is_not', 'empty', 'not_empty'],
  record: [],
};
export const operatorsFor = (type: FieldType): readonly FilterOperator[] => OPERATORS[type];
/** How this field can be filtered; empty when it cannot. */
export function filterOperators(field: Field): readonly FilterOperator[] {
  if (field.filterable === undefined || field.filterable === false) return [];
  const own = field.filterable === true ? undefined : field.filterable.operators;
  return own ?? OPERATORS[field.type];
}
export const filtersOne = (field: Field): boolean => typeof field.filterable === 'object' && field.filterable.one === true;

const repeated = (ids: readonly string[]): string[] => [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];

function problemsOf(object: ObjectDefinition, known: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  const say = (text: string): void => void problems.push(`${object.id}: ${text}`);
  const fields = new Map(object.fields.map((field) => [field.id, field]));
  const groups = new Set((object.groups ?? []).map((group) => group.id));
  const relations = new Set((object.relations ?? []).map((relation) => relation.id));

  const lists = { field: object.fields, group: object.groups, relation: object.relations, tab: object.tabs, action: object.actions, view: object.views };
  for (const [kind, list] of Object.entries(lists)) {
    for (const id of repeated((list ?? []).map((entry) => entry.id))) say(`${kind} "${id}" is defined twice`);
  }
  if (!object.path.startsWith('/')) say(`path "${object.path}" must start with "/"`);

  const checkFields = (list: readonly Field[], where: string, siblings: ReadonlyMap<string, Field>): void => {
    for (const field of list) {
      const name = `${where}field "${field.id}"`;
      for (const operator of filterOperators(field)) if (!OPERATORS[field.type].includes(operator)) say(`${name} is filtered with "${operator}", which a ${field.type} field does not have`);
      if (where === '' && field.group !== undefined && !groups.has(field.group)) say(`${name} is in unknown group "${field.group}"`);
      if (field.type === 'money' && 'field' in field.currency && !siblings.has(field.currency.field)) say(`${name} takes its currency from unknown field "${field.currency.field}"`);
      if (field.type === 'quantity' && field.unitField !== undefined && !siblings.has(field.unitField)) say(`${name} takes its unit from unknown field "${field.unitField}"`);
      if (field.type === 'reference' && !known.has(field.to)) say(`${name} points to unknown object "${field.to}"`);
      if (field.type === 'record') {
        if (field.to.length === 0) say(`${name} points to no object`);
        for (const to of field.to) if (!known.has(to)) say(`${name} points to unknown object "${to}"`);
      }
      if (field.type === 'select' || field.type === 'status') {
        if (field.options.length === 0) say(`${name} has no options`);
        for (const value of repeated(field.options.map((option) => option.value))) say(`${name} has option "${value}" twice`);
      }
    }
  };
  checkFields(object.fields, '', fields);

  const status = object.status === undefined ? undefined : fields.get(object.status);
  if (object.status !== undefined && status?.type !== 'status') say(`status "${object.status}" is not a field of type status`);
  const states = new Set(status?.type === 'status' ? status.options.map((option) => option.value) : []);

  for (const id of object.facts ?? []) if (!fields.has(id)) say(`fact "${id}" is not a field`);
  for (const relation of object.relations ?? []) if (!known.has(relation.to)) say(`relation "${relation.id}" points to unknown object "${relation.to}"`);
  for (const tab of object.tabs ?? []) if ('relation' in tab && !relations.has(tab.relation)) say(`tab "${tab.id}" shows unknown relation "${tab.relation}"`);
  for (const action of object.actions ?? []) {
    for (const state of action.from ?? []) if (!states.has(state)) say(`action "${action.id}" starts from unknown state "${state}"`);
    const input = action.input ?? [];
    for (const id of repeated(input.map((field) => field.id))) say(`action "${action.id}" asks for "${id}" twice`);
    checkFields(input, `action "${action.id}", `, new Map([...fields, ...input.map((field) => [field.id, field] as const)]));
  }
  if (object.board?.sum !== undefined && fields.get(object.board.sum)?.type !== 'money') say(`the board adds up "${object.board.sum}", which is not a money field`);
  for (const view of object.views) {
    if (view.board === true && object.board === undefined) say(`view "${view.id}" is a board, but the object has none`);
    if (view.columns.length === 0) say(`view "${view.id}" has no columns`);
    for (const id of view.columns) {
      const field = fields.get(id);
      if (field === undefined) say(`view "${view.id}" shows unknown field "${id}"`);
      else if (field.column === false) say(`view "${view.id}" shows "${id}", which is not a column`);
    }
    for (const filter of view.filters ?? []) {
      const field = fields.get(filter.field);
      if (field === undefined || filterOperators(field).length === 0) say(`view "${view.id}" filters by "${filter.field}", which is not filterable`);
      else if (!filterOperators(field).includes(filter.operator)) say(`view "${view.id}" filters "${filter.field}" with "${filter.operator}", which a ${field.type} field does not have`);
      else if (filtersOne(field) && filter.values.length > 1) say(`view "${view.id}" filters "${filter.field}" by several values, but the server takes one`);
    }
    if (view.sort !== undefined && fields.get(view.sort.field)?.sortable !== true) say(`view "${view.id}" sorts by "${view.sort.field}", which is not sortable`);
  }
  return problems;
}

function checkAll(objects: readonly ObjectDefinition[], among: readonly ObjectDefinition[] = objects): string[] {
  const known = new Set(among.map((object) => object.id));
  return [
    ...repeated(among.map((object) => object.id)).map((id) => `object "${id}" is defined twice`),
    ...repeated(among.map((object) => object.path)).map((path) => `path "${path}" is used twice`),
    ...objects.flatMap((object) => problemsOf(object, known)),
  ];
}

const joined = <T,>(base: readonly T[] | undefined, more: readonly T[] | undefined): readonly T[] => [...(base ?? []), ...(more ?? [])];

function applyExtension(objects: readonly ObjectDefinition[], extension: Extension): { objects: readonly ObjectDefinition[]; problems: string[] } {
  const prefix = `${extension.app}:`;
  const problems: string[] = [];
  const own = (kind: string, ids: readonly string[]): void => {
    for (const id of ids) if (!id.startsWith(prefix)) problems.push(`${kind} "${id}" must start with "${prefix}"`);
  };
  own('object', (extension.objects ?? []).map((object) => object.id));
  let next = joined(objects, extension.objects);
  const touched = new Set((extension.objects ?? []).map((object) => object.id));
  for (const part of extension.extend ?? []) {
    if (!next.some((object) => object.id === part.object)) {
      problems.push(`extends unknown object "${part.object}"`);
      continue;
    }
    touched.add(part.object);
    for (const [kind, list] of Object.entries({ field: part.fields, group: part.groups, relation: part.relations, tab: part.tabs, action: part.actions })) {
      own(kind, (list ?? []).map((entry) => entry.id));
    }
    // An app cannot fill in its own fields in the product's form, so it must not make them compulsory.
    for (const field of part.fields ?? []) if (field.required === true) problems.push(`field "${field.id}" cannot be required on "${part.object}"`);
    next = next.map((object) =>
      object.id !== part.object
        ? object
        : {
            ...object,
            fields: joined(object.fields, part.fields),
            groups: joined(object.groups, part.groups),
            relations: joined(object.relations, part.relations),
            tabs: joined(object.tabs, part.tabs),
            actions: joined(object.actions, part.actions),
          },
    );
  }
  problems.push(...checkAll(next.filter((object) => touched.has(object.id)), next));
  return { objects: next, problems };
}

export function createRegistry(objects: readonly ObjectDefinition[], extensions: readonly Extension[] = []): Registry {
  const mistakes = checkAll(objects);
  if (mistakes.length > 0) throw new Error(`The object registry has ${mistakes.length} problem(s):\n- ${mistakes.join('\n- ')}`);

  let all = objects;
  const rejected: { app: string; problems: readonly string[] }[] = [];
  for (const extension of extensions) {
    const result = applyExtension(all, extension);
    if (result.problems.length === 0) all = result.objects;
    else rejected.push({ app: extension.app, problems: result.problems });
  }
  const byId = new Map(all.map((object) => [object.id, object]));
  return {
    objects: all,
    rejected,
    find: (id) => byId.get(id),
    get: (id) => {
      const object = byId.get(id);
      if (object === undefined) throw new Error(`No object "${id}" is registered`);
      return object;
    },
  };
}

export const fieldOf = (object: ObjectDefinition, id: string): Field | undefined => object.fields.find((field) => field.id === id);

/** The fields this person may see. */
export const visibleFields = (object: ObjectDefinition, can: Can): readonly Field[] =>
  object.fields.filter((field) => field.permission === undefined || can(field.permission));

/** Whether this person may change the field, on a new record or an existing one. With `row`, also whether its state allows it. */
export function mayEdit(object: ObjectDefinition, field: Field, can: Can, creating: boolean, row?: Row): boolean {
  const permission = creating ? object.permissions.create : object.permissions.update;
  if (permission === undefined || !can(permission)) return false;
  if (field.readOnly === true || (field.readOnly === 'after_create' && !creating)) return false;
  if (field.permission !== undefined && !can(field.permission)) return false;
  if (!creating && row !== undefined && object.editable?.(row, field) === false) return false;
  return field.editPermission === undefined || can(field.editPermission);
}

export interface AvailableAction {
  readonly action: Action;
  readonly blocked: Words | null;
}

/**
 * The steps to offer on a record: those that exist in its state and that this person may take, the
 * expected next step first and the ones that cannot be undone last. When the server names the
 * allowed steps itself, its list decides over `from`.
 */
export function availableActions(object: ObjectDefinition, row: Row, can: Can, allowed?: readonly string[]): readonly AvailableAction[] {
  const state = object.status === undefined ? undefined : row[object.status];
  const rank = { primary: 0, default: 1, danger: 2 } as const;
  return (object.actions ?? [])
    .filter((action) => can(action.permission))
    .filter((action) =>
      allowed !== undefined ? allowed.includes(action.id) : action.from === undefined || (typeof state === 'string' && action.from.includes(state)),
    )
    .map((action) => ({ action, blocked: action.blocked?.(row) ?? null }))
    .sort((a, b) => rank[a.action.kind ?? 'default'] - rank[b.action.kind ?? 'default']);
}
