# Overlay & feedback component contract

`@ottili/foundation-ui` — job PLT-W1-57. Normative contract; the types in
`overlays.ts`, `navigation.ts`, `feedback.ts` are derived from it, and TASK-0006 derives the
test list from it. Sections 0–1 are cross-cutting; §2–§17 are per component / hook / utility.

## 0. How to read this document

Each component section lists, in order: (1) public API — exported name, props with defaults,
controlled/uncontrolled usage, events, slots/composition, refs, polymorphism; (2) design tokens
consumed — exact token families and the CSS custom properties that back them; (3) accessibility
contract — roles and ARIA attributes, the complete keyboard map, focus order and restoration,
live-region announcements, minimum target sizes, behaviour under `forced-colors` and
`reduced-motion`, RTL-safe logical properties; (4) internationalisation — every string comes
through `useUi().translate` or a prop, never a hard-coded literal, `Intl` for numbers/dates;
(5) states — the explicit states rendered and which are the caller's responsibility.

## 1. Cross-cutting rules

### 1.1 SSR safety
No `window`/`document` at import time, no module-load side effects, tree-shakeable named exports,
no module-level global state. `behaviour.ts` is the only module that touches the DOM directly and
it is loaded lazily through `data-ottili-behaviour` attachment — components never import it at
module scope for side effects.

### 1.2 Composition model
Every overlay is a function component returning a `ReactElement` built with `createElement`.
Props are `readonly`, optional where a default exists, never mutated. Children are `ReactNode`.
There are no render-prop APIs in this family — composition is via `children`, `actions` and
slots.

### 1.3 Controlled vs uncontrolled
`open` is always a controlled prop. There is no internal "open by default" state: an overlay that
appears on mount is the caller's decision and the caller owns the close handler. The one
exception is `useToast`/`useUndoToast`, which own their state and render through a provider.

### 1.4 Tokens
All styling goes through CSS custom properties declared by `@ottili/foundation-design`
(`PLATFORM_TOKENS`) and consumed via class names. Components never set hex values.

| family | property prefix | used by |
|---|---|---|
| colour | `--ottili-color-*` | every component |
| spacing | `--ottili-space-*` | padding/gap in every component |
| typography | `--otti-typo-*` | headings, labels |
| radius | `--ottili-radius-*` | dialog, drawer, sheet, popover, toast |
| elevation | `--ottili-elevation-*` | dialog, drawer, sheet, popover, menu, toast |
| motion | `--ottili-motion-*` | open/close transitions |
| density | `--ottili-density-*` | tap targets, row height |

### 1.5 Accessibility cross-cutting
Every interactive role has a documented keyboard map below. Focus is trapped inside open
overlays and restored to the trigger on close (behaviour module `returnFocus`). Live regions use
`aria-live="polite"` for non-blocking feedback and `aria-live="assertive"` for blocking intent.
Minimum tap target is 24×24 px via `--ottili-density-*`. Under `prefers-reduced-motion` all
overlays toggle through `hidden`/class rather than animating, so nothing breaks. Under
`forced-colors` no transition is used. All spacing uses logical properties (`inline-end`,
`block-start`) so the whole family is RTL-safe.

### 1.6 Versioning
Public API is whatever is re-exported from `src/index.ts` (barrel) and the `./overlays`,
`./navigation`, `./feedback` subpaths in `package.json` exports. Internal helpers (anything not
re-exported) may change without notice. Breaking changes to a public prop/type are communicated
through a changeset entry naming the component, the removed prop and the migration.

### 1.7 Focus-trap primitive (`focusTrap` / `useFocusTrap`)
Exported from `overlays.ts` as the single shared spec; the DOM work is delegated to
`behaviour.ts`'s `trapTab`/`focusables` (re-exported, not rewritten).

| member | type | notes |
|---|---|---|
| `focusTrap.selector` | `string` | CSS hook: targets `[data-ottili-behaviour="focus-trap"]` |
| `focusTrap.trap` | `(root: Element) => () => void` | returns a detach function; delegates to `behaviour.trapTab` |
| `focusTrap.focusables` | `string` | the selector string `behaviour.focusables` re-exports |
| `useFocusTrap(ref)` | `Element \| null` | effect-bound hook; attaches on mount, detaches on unmount, returns the container |

Keyboard map inside any trap: `Tab`/`Shift+Tab` cycle among focusables within the root; `Escape`
closes the owning overlay (handled by the overlay, not the trap); focus never leaves the root
while open; on detach the previously focused element is restored via `returnFocus`.

### 1.8 Live-region taxonomy
| intent | region | `aria-live` |
|---|---|---|
| toast success / undo | toast viewport | `polite` |
| toast informative | toast viewport | `polite` |
| toast warning | toast viewport | `polite` |
| toast danger | toast viewport | `assertive` |
| banner | banner row | `polite` |
| dialog hint / mismatch | dialog `aria-describedby` | announced with the dialog open |
