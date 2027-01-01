# Business — `@ottili/foundation-ui/kit/business`

Lists, records, forms and line editors for business objects. An object is described once in the
registry; the screens read that description. Load `kit.css` and then `kit-business.css` after it.

## An ordinary object is one entry

```tsx
import '@ottili/foundation-ui/kit-business.css';
import {
  BusinessProvider,
  createRegistry,
  defineObject,
  ObjectList,
  ObjectRecord,
  words,
} from '@ottili/foundation-ui/kit/business';

const COMPANY = defineObject({
  id: 'company',
  label: { one: words('Company', 'Firma'), many: words('Companies', 'Firmen') },
  path: '/companies',
  title: (row) => String(row.name),
  permissions: { read: 'crm.read', create: 'crm.write', update: 'crm.write' },
  fields: [
    { id: 'name', type: 'text', label: words('Name', 'Name'), required: true, sortable: true },
    { id: 'website', type: 'url', label: words('Website', 'Website') },
  ],
  views: [
    { id: 'all', label: words('All companies', 'Alle Firmen'), columns: ['name', 'website'] },
  ],
});

<BusinessProvider value={{ registry: createRegistry([COMPANY]), can, source }}>
  <ObjectList object="company" /> {/* /companies */}
  <ObjectRecord object="company" id={id} /> {/* /companies/<id> */}
</BusinessProvider>;
```

`source` is the one place that knows the API: `list`, `read`, `lookup`, `create`, `update`, `run`, and
optionally `allowed`, `history`, `similar`, `merge`, `board` and `views` (`source.ts`). It answers a save with a `SaveResult`:
saved, invalid fields, a conflict with the newest record, or a message. It never hides an error.

## Promise only what the server can do

A filter the server ignores shows wrong rows, so say what it has:

- `filterable: true`: everything the field type offers.
- `filterable: { operators: ['is'], one: true }`: only this comparison, with one value.
- `sortable: true`: only for columns the server sorts by.
- `searchable: false` on the object: no free text search, so no search field.

## New records and closed records

- `initial: () => ({ currency: 'EUR' })` on the object: what a new record starts with. The usual answer
  is already there; what the caller passes (`FormDrawer initial`) wins.
- `editable: (row, field) => row.status === 'draft'`: which records, or which of their fields, can
  still be changed. The server decides; this only keeps the form from promising more.

## Numbers are integers

| Field type | Stored as                      | Example            |
| ---------- | ------------------------------ | ------------------ |
| `money`    | minor units, with its currency | `56049` = 560.49 € |
| `quantity` | thousandths                    | `6500` = 6.5       |
| `rate`     | basis points                   | `1900` = 19 %      |

The components never add up money. Totals and tax come from the server.

## A record that can be about anything

A task belongs to a company, a quote or an invoice. `reference` points to one kind of object, `record`
to several:

```ts
about: { type: 'record', to: ['organization', 'quote', 'invoice'] }
```

Its value is `{ object, id, label }`. One search asks every kind the person may read and says which kind
each answer is. On the other side, a relation `{ object: 'task', by: 'about', stay: true }` shows the
tasks of a record; `stay` keeps whoever adds one on the page. The source gets `relation.of`, the kind of
the record the list belongs to.

## Entered twice

Companies and contacts are easily created a second time. `duplicates` on the object says so:

```ts
duplicates: {
  permissions: { find: 'company.read', merge: 'company.merge' },
  by: ['name', 'website'],          // worth comparing while typing
  fills: ['website', 'email'],      // taken from the other one when empty
  moves: words('Quotes move to the company that stays.', 'Angebote ziehen zur verbleibenden Firma um.'),
  mergedInto: (row) => row.merged_into_id ?? null,
}
```

With `source.similar` the form names what is already there and offers to use it, and the record lists
the ones that look like it. With `source.merge` two of them can be compared and made one. The page of a
merged record offers no steps any more and leads to the one that stayed. `fills` only shows what the
owning module does; the module decides.

## Pieces

| Component                              | What it is                                                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `ObjectList`                           | Search, filters, views, columns, sorting, inline edit, bulk steps and export. Its state is in the address. |
| `ObjectRecord`                         | Header with status and the allowed steps, facts, tabs, related records, history.                           |
| `RecordPanel`                          | The same record in a side panel, for a quick look.                                                         |
| `RecordForm`, `FormDrawer`             | The form of an object. Asks before unsaved work is lost and resolves conflicts field by field.             |
| `FieldsDrawer`                         | The same form for values that are no record: settings, bank details. Brings its own `load` and `save`.      |
| `DocumentPreview`, `DocumentSheet`     | A quote, an invoice, a reminder as A4 paper: shown to scale, printed or saved as PDF with one button.      |
| `LineItems`                            | The lines of a quote, an order or an invoice. Each line is saved when it is left.                          |
| `SimilarRecords`, `MergeDialog`        | Records that look like this one, and making one of two. `ObjectRecord` shows both by itself.               |
| `DataGrid`, `FieldInput`, `FieldValue` | The parts, for a screen the registry does not cover.                                                       |

## A screen of its own

- A tab with `slot: 'x'` shows what the product passes as `slots={{ x: ({ row, reload }) => … }}`.
  The slot `overview` stands above the details of the first tab, over the whole width.
- `side` and `actions` of `ObjectRecord` add to the side column and the header.
- For anything else, build the page from the kit and use `useRecord`, `useRecords` and `useActions`.

## Steps

An `Action` is a step of the owning module: its permission, the states it is possible `from`, a reason
why it is `blocked`, and the `input` it asks for. The list, the record and bulk selection offer the
same steps. If the server knows better which steps are allowed, return their ids from `source.allowed`.

A step that needs first values the record does not carry says so with `proposal`: `proposal: (row) => ({ received_on: today(), amount_minor: row.open_minor })`. The dialog starts with the values of the record, then these.

An object whose records move through columns gets a board: `board: { permission, sum? }` on the definition, `board: true` on a view, and
`source.board` with `lanes` (the columns) and `move` (the step). The list then asks once per column (`request.column`). Search, filters,
saved views and the choice of fields work as in the list. `closed` columns take nothing new and disappear when they are empty.

`StageBar` shows the stages a record passes and moves it with one click: `<StageBar label="Stage of this deal" stages={stages} current={row.stage_id} onSelect={(id) => move(row, id)} />`.

`ProcessView` shows the way through several documents and how far it has come: `<ProcessView label="Progress of this order" steps={steps} />`.
A step says whether it is `done`, with a `note` and `links` to its documents; the first one that is not done is marked as the next.
A step that ended everything is `stopped`. It only informs: what a person can do stands in the header of the record.

## Documents

`DocumentSheet` lays out what it is given and calculates nothing: sender, recipient, facts, lines, totals
and texts come from the product as finished text. Its `language` is the one of the reader, not of the
screen; `formatMinor`, `formatQuantity`, `formatRate`, `formatDay`, `addressLines` and `sayIn` take that
language as their last (for `sayIn`: first) argument. `DocumentPreview` shows the sheet in a drawer and
prints only the sheet; what the person should know before it goes out belongs in `notice`, which is
never printed.

## Apps

`createRegistry(objects, extensions)` lets an app add objects, fields, groups, relations, tabs and
actions. Every id it brings starts with `<app>:`. A faulty extension is left out and listed in
`registry.rejected`; a mistake in the product's own objects throws.

## Words

The module's words are in `labels.ts`, English and German. Words of an object are written with
`words(en, de)` next to it.
