# @ottili/foundation-ui

Ottili Foundation v2 package, stage **D0**.

Runtime support (declared): `B / - / S / -` (B/N/S/T).
Runtime support proven by the D0 packed-consumer harness: `S`.

Public subpaths: `.`, `./theme`, `./primitives`, `./forms`, `./states`, `./navigation`, `./overlays`, `./data`, `./surfaces`, `./charts`, `./behaviour`, `./styles.css`.

D0 contains no domain logic and no service behavior. It fixes the package identity,
export surface and dependency edges so consumers can be tested against real artifacts.

## Help (SoT §25.7)

`HelpPanel` renders the help for the route the reader is on, plus an in-memory search over the
documentation a product supplies. Both are exported from the package root.

```js
import { HelpPanel, createDocsIndex } from '@ottili/foundation-ui';

const index = createDocsIndex([
  {
    id: 'billing.invoices',
    title: 'Invoices',
    summary: 'Every invoice a company has been issued.',
    body: 'An invoice is issued per billing period.',
    href: '/docs/billing/invoices',
    routeIds: ['one.hq.billing.invoices'],
  },
]);

<HelpPanel
  routeId="one.hq.billing.invoices"
  index={index}
  query={query}
  onQueryChange={setQuery}
/>;
```

The index is built from entries the product owns — Foundation ships no documentation corpus and no
search request: `createDocsIndex` is pure, synchronous and frozen, `index.search(query, options)`
ranks title over keyword over body and requires every term to match, `resolveRouteHelp(index,
routeId)` answers the page-aware list and returns nothing for a route that documents nothing rather
than guessing an article from its name. `HelpPanel` is controlled and renders only what is already
in memory, so help still works when nothing else does.

## The Ottili kit (`@ottili/foundation-ui/kit`) — start here for a new product

The kit is **the Ottili Foundation's look** — the Console, the AI Platform, LD3, Leitstand and HQ. Its
colours are the Foundation's design tokens (`@ottili/foundation-design` `KIT_PALETTE`), so the older
components in `styles.css`, the terminal renderer and a tenant's theme all start from the same values;
`tests/foundation/kit-palette.test.mjs` fails when `kit-tokens.css` and the tokens differ. A
product brings its pages, its words and its data; the frame, the components, the states, the tokens
and the brand data are the kit's. The live reference is the **workbench** (every component in every
state, theme, language, density and accent):

```sh
node tooling/workspace/typecheck.mjs && (cd packages/foundation-ui && node ../../tooling/workspace/build-package.mjs)
node tooling/foundation-gallery/kit/workbench.mjs            # (prints the local workbench URL)
node tooling/foundation-gallery/kit/workbench.mjs --audit    # axe (WCAG 2.2 AA tags) on 40 pages, screenshots
```

### Wire it up

```tsx
import '@ottili/foundation-ui/fonts.css';
import '@ottili/foundation-ui/kit-tokens.css';   // roles: colour, type, spacing, radius, motion, density
import '@ottili/foundation-ui/kit.css';          // the components
import { AppFrame, Button, DataTable, configureKit } from '@ottili/foundation-ui/kit';

configureKit({
  locale: 'de',                                   // the kit's own words (close, retry, “3 selected”…) in de/en
  labels: { retry: t('common.retry') },           // optional: your words win, the rest stay the kit's
  headers: () => ({ 'x-ottili-project': projectId }),
  onUnauthenticated: () => location.assign('/login'),
});
```

On `<html>` (written by the server, so the first paint is right):

| Attribute | Values | Effect |
|---|---|---|
| `data-theme` | `light`, `dark`, `system` | colour roles (`system` follows the OS) |
| `data-product` | `console`, `ai`, `hq`, `ld3` | the product's accent (LD3 emerald); a company's `--ottili-color-accent` still wins |
| `data-density` | `comfortable`, `compact` | control heights, row heights, card and page padding |
| `data-motion` | `reduced` | every duration 0 (the OS preference does the same) |

A product stylesheet names roles and steps, never values: `var(--ottili-kit-space-5)`,
`var(--ottili-kit-text-muted)`. `tooling/gates/foundation-guard` counts a literal colour or spacing in
product code as a finding.

### What is in it

| Area | Components |
|---|---|
| Frame | `AppFrame` (header, sidebar, skip link, main landmark, ⌘K), `Brand`, `SwitcherButton`, `Sidebar`, `CommandPalette` (local entries + `remote` search), `NotificationsMenu`, `AvatarButton` |
| Actions | `Button` (default, primary, ghost, danger, danger-ghost, dark; sm/lg; loading; icon), `IconButton`, `LinkButton`, `CopyButton`, `HiddenSubmit` |
| Forms | `Field` (label, hint, error, optional/required), `Input`, `Textarea`, `Select`, `Combobox`, `SearchInput`, `MoneyInput`, `DateInput`, `FileInput`, `Checkbox`, `RadioGroup`, `Switch`, `Segmented` |
| Choices | `FilterChips`, `RadioCards` + `ThemePreview`, `SwatchPicker`, `ActionTile(s)`, `Disclosure`, `Accordion` |
| Navigation | `Tabs`, `Breadcrumbs`, `Pagination`, `SettingsLayout`, `Link`, `RouterProvider`/`useRouter` |
| Data | `DataTable` (loading, empty, error; sortable columns with `aria-sort`; selection column + `BulkBar`; `rowDisabled`), `TableSkeleton`, `KeyValues`, `Timeline` (audit trail), `Json`, `CodeBlock` (tabs), `CopyField` |
| Display | `Badge`, `Chip`, `Avatar`, `StatusDot`, `Kpi`, `Meter`, `ProgressBar`, `Share`, `TimeChart`, `Sparkline` |
| States | `Empty` (says why), `ErrorState` (sentence, support reference, retry), `Alert`, `Banner` (info, warning, danger, success, degraded, read-only), `DegradedNotice`, `Skeleton`, `Spinner`, toasts (`useToast`) |
| Overlays | `Modal`, `ConfirmDialog`, `Drawer`, `Popover` + `MenuItem`/`MenuLabel`/`MenuSeparator`, `Tooltip`, `ShortcutsDialog` |
| Layout | `PageHeader`, `Card`, `Section`, `Stack`, `Inline`, `Grid`, `Toolbar`, `SplitView`, `RecordLayout` (header · facts · body · timeline), `ListDetail` |
| Text and changes | `Markdown` (elements only, never HTML; safe links), `MarkdownEditor` (side by side, one pane on a phone), `DiffView` (lines and words, unchanged stretches folded) |
| Page templates | `ListPage` (search, filters, table, pages; its loading, empty, no-result and error states), `DetailPage`, `DashboardPage`, `ReportPage` (tabs, one row of filters, old figures stay while new ones load), `FocusScreen` (sign-in, setup), `StatusScreen` (not found, forbidden, failed, offline, maintenance) |
| Flows | `Wizard` and `Stepper`, `useDraft` with `SaveBar` (⌘S / Ctrl+S, asks before leaving), `useUndo` (do it, offer to take it back), `Checklist` |
| Board and calendar | `Board` (drag, or move by menu for keyboard and touch; apply a move with `moveItem`), `Calendar` (month; days are `YYYY-MM-DD`) |
| Small elements | `ProgressRing`, `AvatarStack`, `TagInput`, `Kpi` with `delta` and `trend`; a toast can carry an `action` |
| Motion | `Modal`, `Drawer` and `Popover` animate out on their own; `Collapse`, `Stagger`, `AnimatedNumber`, `useFlip` (lists that glide when they change), `<RouterProvider transitions>` |
| Data without React | `kit/api` (`api`, `ApiError` with code, request id, field details), `kit/format` (money in micro-USD, dates, durations, in the configured language), `kit/search` (palette ranking), `kit/config` (`labelsFor`, `pseudo`), `kit/brand` (`PRODUCT_MARKS`, `ACCENT_CHOICES`). `diffLines`, `foldDiff`, `parseMarkdown`, `safeHref` come from `kit` |
| Hooks | `useResource(path, deps?, { interval, enabled })`, `useQueryParam`, `useHotkey`, `useDebounced`, `useCopy`, `useTitle`, `useIsDark` |

Files and flows are shared platform capabilities, so their interfaces are part of the kit as
separate entries. A product imports the entry and its stylesheet after `kit.css`:

| Entry | What it gives you |
| --- | --- |
| [`kit/files`](src/kit/files/README.md) + `kit-files.css` | `FileBrowser`, `UploadQueue`, `FileDetails`, `StorageQuota` |
| [`kit/flow-editor`](src/kit/flow-editor/README.md) + `kit-flow-editor.css` | `FlowEditor`, `FlowCanvas`, `FlowPalette`, `FlowInspector` for FlowSpec graphs |
| [`kit/business`](src/kit/business/README.md) + `kit-business.css` | `defineObject`, `BusinessProvider`, `ObjectList`, `ObjectRecord`, `RecordForm`, `LineItems`: lists, records, forms and document lines from one object definition |

### A list page, complete

```tsx
<ListPage
  title="Invoices"
  actions={<Button variant="primary" icon="plus">New invoice</Button>}
  search={{ value: query, onChange: setQuery, placeholder: 'Search invoices' }}
  columns={columns}
  rows={invoices.data}                 // null while loading
  rowKey={(row) => row.id}
  error={invoices.error}
  onRetry={invoices.refetch}
  empty={{ title: 'No invoices yet' }}
  filtered={{ active: query !== '', onReset: () => setQuery('') }}
/>
```

### Motion

Durations are the tokens `--ottili-kit-fast|normal|slow`. Reduced motion (the system setting or
`data-motion="reduced"`) sets them to zero, and the script-driven animations read the same
tokens. A closed dialog stays in the DOM, inert, for one duration with `data-leaving`; wait for
it to disappear in a browser test rather than asserting at once.

### Phones and touch

On a phone `Modal` and `Drawer` are sheets from the bottom, the `Calendar` shows dots with the chosen
day listed below, and the `Board` scrolls column by column.

* `AppFrame tabs={{ label, items }}` puts a bottom navigation under the page below 768 px.
* `DataTable stack` turns each row into a card with its column names below 640 px.
* On a coarse pointer controls grow to finger size (44 px) whatever the density; nothing to set.

### The rules every product keeps

* **Three states, never two.** Loading, failure and empty are different: a list that could not be read
  shows `ErrorState` (with retry and the support reference), never "nothing here".
* **Every word is a key.** The kit's own words come from `configureKit`; a product's from its catalogue,
  in `en` and `de`. Run the screen in the pseudo-locale (`labelsFor('pseudo')`, `pseudo(text)`): a plain
  string on it is a string that was never translated, and a label that overflows at +40 % overflows in
  German too.
* **Keyboard and names.** Dialogs trap and return the focus and close on Escape; radio groups move with
  the arrow keys; every icon-only control has a label; scrolling regions take the focus.
* **Colour is a role.** Text on a solid fill is 4.5:1 or more in both modes; `text-muted` is 4.5:1 on
  every surface up to `bg-emphasis` (tests in `tests/foundation/kit`).

### Getting a new kit into a product

Products vendor Foundation as tarballs. After building:

```sh
node tooling/pack/pack-one.mjs --package foundation-ui --out <product>/vendor/ottili --label kit
# then in the product: point "@ottili/foundation-ui" at file:./vendor/ottili/ottili-foundation-ui-<version>-kit.tgz
```
