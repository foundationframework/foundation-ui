# PLT-W1-55 — Primitive Component Contract

Status: **DRAFT** (TASK-0002 of 6 — component contract).
Scope: `packages/foundation-ui/src/primitives/**` and consumers thereof.
Authoritative sources: `packages/foundation-ui/src/primitives/*.ts`, `packages/foundation-ui/src/theme.ts`,
`packages/foundation-ui/src/accessibility.ts`, `packages/foundation-ui/src/styles.css`.

> Every component listed below consumes tokens from `@ottili/foundation-design` only. No product copy,
> no domain logic. German copy first, English second, identical keys, no hard-coded UI strings.

## 0. Public surface

Re-exported from `packages/foundation-ui/src/primitives.ts` (named exports only):

| Export | Module | Kind |
|---|---|---|
| `Button` | `primitives/interactive.ts` | component |
| `IconButton` | `primitives/interactive.ts` | component |
| `Link` | `primitives/interactive.ts` | component |
| `Text` | `primitives/typography.ts` | component |
| `Heading` | `primitives/typography.ts` | component |
| `Badge` | `primitives/typography.ts` | component |
| `Tag` | `primitives/typography.ts` | component |
| `Avatar` | `primitives/display.ts` | component |
| `Icon` | `primitives/display.ts` | component |
| `Spinner` | `primitives/display.ts` | component |
| `Skeleton` | `primitives/display.ts` | component |
| `Progress` | `primitives/display.ts` | component |
| `Divider` | `primitives/layout.ts` | component |
| `Stack` | `primitives/layout.ts` | component |
| `Grid` | `primitives/layout.ts` | component |
| `Cluster` | `primitives/layout.ts` | component |
| `Card` | `primitives/display.ts` | component |
| `Alert` | `primitives/feedback.ts` | component |
| `EmptyState` | `primitives/feedback.ts` | component |
| `Tooltip` | `primitives/overlays.ts` | component |
| `VisuallyHidden` | `primitives/utility.ts` | component |
| `Portal` | `primitives/utility.ts` | component |
| `FocusScope` | `primitives/utility.ts` | hook |
| `useFocusTrap` | `primitives/utility.ts` | hook |

Internal (not exported): `primitives/tokens.ts`, `primitives/a11y.ts`, `primitives/classnames.ts`.

## 1. Tokens consumed

Each component declares the exact token list it reads. All come from the design token set
(colour, spacing, typography, radius, elevation, motion, density). See `primitives/tokens.ts`.

## 2. Accessibility contract (per component)

See per-component sections below. Common rules:

- Minimum interactive target: **24 × 24 px** (WCAG 2.2 AA, success criterion 2.5.5).
- Keyboard-only operation; visible focus indicator on every interactive element.
- Icon-only controls carry an accessible name (`aria-label` or `title`), never `aria-hidden` alone.
- Live regions for status announcements (`role="status"` / `aria-live="polite"`).
- `prefers-reduced-motion`: no motion animation when the OS flag is set.
- Forced colours / high contrast: no background-image, no colour-only encoding, logical CSS
  (`margin-inline-start`, `padding-block`, `grid-template-columns`).
- RTL-safe: all spacing uses logical properties.
- SSR-safe: no `window`/`document` at import time; no module-load side effects.

## 3. Internationalisation

No hard-coded strings. Every user-facing string goes through `useUi().translate(key)`.
Number, date and currency formatting uses `Intl` with the active locale.

## 4. Versioning

Public API = the named exports above. Breaking changes require a changeset entry
(`docs/changesets/`) and a major bump. Internal helpers may change without notice.

## 5. Per-component contract

Each entry lists: **props** (with defaults), **states**, **keyboard map**, **tokens consumed**,
**a11y notes**. "Internal" means not re-exported from `primitives.ts`.

### 5.1 Button (`primitives/interactive.ts`, re-exported from barrel)
- **Props:** `children`, `variant?` (`primary`|`secondary`|`danger`|`ghost`), `size?` (`sm`|`md`|`lg`), `disabled?`, `loading?`, `type?` (`button`|`submit`|`reset`), `aria-label?`, `onClick?`, `className?`.
- **Default:** `variant=primary`, `size=md`, `type=button`, `disabled=false`, `loading=false`.
- **States:** `default` → `hover` → `focus-visible` → `active` → `disabled` (non-interactive, `aria-disabled="true"`, `tabindex="-1"`) → `loading` (spinner + `aria-busy="true"`, label kept in DOM for AT).
- **Keyboard map:** `Enter`/`Space` activate (fires `onClick`); `Tab`/`Shift+Tab` traverse; `Space` must `preventDefault` on `keydown` to prevent the scroll that a native `<button type=button>` would otherwise trigger on a focused button inside a scrollable container; `disabled` removes from tab order.
- **Tokens:** colour `--ottili-color-*` (variant), spacing `--ottili-spacing-*` (padding), radius `--ottili-radius-*`, density `--ottili-density-*`, motion `--ottili-motion-duration-*`.
- **A11y:** min target 24×24 via CSS `--lg` token; `aria-busy` while loading; icon-only path uses `resolveIconName` for the accessible name.

### 5.2 IconButton (`primitives/interactive.ts`)
- **Props:** `icon` (glyph name), `aria-label` **or** `labelKey` **or** `labelledBy` (exactly one required — throws `AccessibleNameMissing` otherwise), `variant?`, `size?`, `disabled?`, `loading?`, `onClick?`, `className?`.
- **Default:** `variant=ghost`, `size=md`.
- **States:** as Button, plus `pressed` (toggle) when `pressed` prop is set.
- **Keyboard map:** same activation rules as Button; the visible glyph is `aria-hidden`; the accessible name comes from `aria-label`/`labelKey`/`labelledBy`.
- **Tokens:** as Button, minus text typography.
- **A11y:** icon-only control — never `aria-hidden` alone; min target 24×24.

### 5.3 Link (`primitives/interactive.ts`)
- **Props:** see §3 in v1 contract; defaults `variant=default`, `disabled=false`, `external=false`.
- **States:** `default` → `hover` → `focus-visible` → `active` → `disabled` (`aria-disabled`, `tabindex=-1`) → `external` (opens `_blank` + `rel="noopener noreferrer"`).
- **Keyboard map:** `Enter`/`Space` activate; `Space` on a link does **not** scroll the page (unlike a native anchor in some browsers), so the handler must `preventDefault` on `keydown` only when the link is not navigating — documented here so the test list is derivable. `Tab`/`Shift+Tab` traverse in document order, no wrap.
- **Tokens:** colour, spacing, radius, density, motion.
- **A11y:** renders `<a>` when `href` is set, otherwise a `<span role="link" tabIndex=0>` so a link without a destination stays focusable but does not announce a page it cannot reach. Min target 24×24.

### 5.4 Heading (`primitives.ts` — barrel, re-exported)
- **Props:** `children`, `id?`, `className?`. No `level` prop — the level comes from `useHeadingLevel()` context.
- **States:** none (presentational). Renders `<hN>` where N = current heading level (1..6).
- **Keyboard map:** none (not interactive).
- **Tokens:** typography `--ottili-type-*` (size/weight/line-height), colour `--ottili-color-*` (tone).
- **A11y:** every screen has exactly one h1; nested headings auto-increment via context so the outline is never wrong. Never render `h3` because a card "looks like a level three".

### 5.5 Text (`primitives/typography.ts`)
- **Props:** `children`, `size?` (`xs`|`sm`|`base`|`lg`|`xl`, default `base`), `weight?` (`regular`|`medium`|`semibold`|`bold`, default `regular`), `tone?` (`primary`|`secondary`|`tertiary`|`disabled`|`interactive`|`danger`, default `primary`), `as?` (`span`|`p`|`strong`|`em`|`code`|`div`, default `span`), `id?`, `className?`.
- **States:** none.
- **Keyboard map:** none.
- **Tokens:** typography, colour (tone).
- **A11y:** defaults to `<span>` so a run of body copy inside a button is not an invalid `<p>`.

### 5.6 Badge (`primitives.ts` — barrel)
- **Props:** `children`, `intent?` (`neutral`|`informative`|`success`|`warning`|`danger`), `className?`.
- **Default:** `intent=neutral`.
- **States:** `default` → `tone` (mapped from intent).
- **Keyboard map:** none (non-interactive status pill).
- **Tokens:** colour (intent→tone), radius, spacing, typography.
- **A11y:** a badge is a status marker, not a control; it must not be focusable. If it carries meaning it pairs with a `Text` run.

### 5.7 Tag (`primitives/typography.ts`)
- **Props:** `children`, `intent?` (default `neutral`), `removable?`, `onRemove?`, `removeLabelKey?` (default `foundation.action.close`), `className?`.
- **States:** `default` → `removable` (dismiss control present) → `removed` (after `onRemove`).
- **Keyboard map:** the dismiss button is a real `<button type=button>`: `Enter`/`Space` fire `onRemove`; `Tab` moves into it from the label and out to the next focusable; `Shift+Tab` returns. The button is icon-only and takes its accessible name from `removeLabelKey`.
- **Tokens:** as Badge.
- **A11y:** the dismiss glyph is `aria-hidden`; the button carries `aria-label` from the catalogue.

### 5.8 Avatar (`primitives.ts` — barrel)
- **Props:** `name` (required for the accessible name), `src?` (image URL), `size?` (`sm`|`md`|`lg`), `className?`.
- **States:** `image` (src loaded) → `fallback` (no src, or image fails) → `initials` (derived from `name`).
- **Keyboard map:** none (presentational image). When it carries a name it is announced by AT through `aria-label`.
- **Tokens:** radius (`--ottili-radius-full`), colour (tone from name hash), spacing, typography (initials).
- **A11y:** announces `name`; falls back to `initialsOf(name)` or `?` when no name — never an empty string, which would announce nothing.

### 5.9 Icon (`primitives/display.ts`)
- **Props:** `name` (closed `IconName` union — compile error outside the set), `labelKey?`, `label?`, `className?`.
- **Default:** accessible name resolves from `label` → `labelKey` → `foundation.icon.<name>`.
- **States:** none.
- **Keyboard map:** none (decorative glyph; the control that hosts it carries the name).
- **Tokens:** colour (currentColor), size (via CSS).
- **A11y:** the glyph span is `aria-hidden`; the icon span carries `aria-label`. Closed name set prevents a second answer to "what does this mark mean?".

### 5.10 Spinner (`primitives/display.ts`)
- **Props:** `labelKey?` (omitted = decorative), `size?` (`sm`|`md`|`lg`, default `md`), `id?`, `className?`.
- **States:** `decorative` (`role="presentation"`, `aria-hidden`) → `labelled` (`role="status"`, `aria-live="polite"` implicit via status role, visible label hidden visually).
- **Keyboard map:** none.
- **Tokens:** colour, radius, motion (rotation), density.
- **A11y:** a spinner that communicates progress only through motion fails the status-pill rule, so a labelled spinner always says what it is doing in text.

### 5.11 Skeleton (`primitives.ts`)
- **Props:** `lines?` (default 3), `variant?` (`text`|`card`|`chart`|`row`).
- **States:** none.
- **Keyboard map:** none.
- **Tokens:** colour, radius, spacing.
- **A11y:** `aria-hidden` and no role — a skeleton is a shape standing in for content that has not arrived. The loading state is announced once by the state panel in a live region, not by a dozen skeletons.

### 5.12 Progress (`primitives.ts`)
- **Props:** `labelKey` (required), `value?` (omitted = indeterminate), `max?` (default 100).
- **States:** `indeterminate` (no `aria-valuenow`) → `determinate` (`role="progressbar"`, `aria-valuenow`, `aria-valuemin=0`, `aria-valuemax`).
- **Keyboard map:** none.
- **Tokens:** colour, radius, motion.
- **A11y:** indeterminate progress omits `aria-valuenow` rather than sending zero — a screen reader told "0 percent" repeats it, and a person waiting on an upload hears it has not started when in fact nobody knows how far it is.

### 5.13 Divider (`primitives/layout.ts`)
- **Props:** `orientation?` (`horizontal`|`vertical`), `variant?` (`subtle`|`default`|`strong`), `className?`.
- **Default:** `orientation=horizontal`, `variant=default`.
- **States:** none.
- **Keyboard map:** none.
- **Tokens:** colour (border), spacing.
- **A11y:** horizontal divider is `role="separator"` (no `aria-hidden`); vertical divider in a row is decorative and `aria-hidden`. A separator that is not a heading separator must not be assumed to structure the outline.

### 5.14 Stack (`primitives/layout.ts`)
- **Props:** `children`, `space?` (space token), `direction?` (`row`|`column`|`row-reverse`|`column-reverse`), `align?`, `justify?`, `wrap?`, `className?`.
- **Default:** `direction=column`, `space=base`.
- **States:** none.
- **Keyboard map:** none.
- **Tokens:** spacing (`--ottili-spacing-*`), density.
- **A11y:** presentational wrapper; logical CSS (`flex-direction` uses logical values where the token set provides them) so it reflows at 320 px and under 200 % zoom.

### 5.15 Grid (`primitives/layout.ts`)
- **Props:** `children`, `columns?` (1..6 or `'auto-fill'`), `gap?`, `align?`, `justify?`, `className?`.
- **Default:** `columns=1`, `gap=base`.
- **States:** none.
- **Keyboard map:** none.
- **Tokens:** spacing, density.
- **A11y:** uses `grid-template-columns` with `repeat()` so the grid reflows rather than truncating; no `position:absolute` overlay that hides content at narrow widths.

### 5.16 Cluster (`primitives/layout.ts`)
- **Props:** `children`, `space?`, `align?`, `justify?`, `className?`.
- **Default:** `space=base`, `align=start`, `justify=start`.
- **States:** none.
- **Keyboard map:** none.
- **Tokens:** spacing, density.
- **A11y:** wraps items as a unit with consistent run-on spacing; the gap is a token so a cluster of badges never collapses to zero separation at compact density.

### 5.17 Tooltip (`src/overlays.ts`, re-exported via `./overlays`)
- **Props:** `id` (required, ties trigger to panel), `labelKey?`, `text?`, `placement?` (`top`|`right`|`bottom`|`left`), `intent?`, `children` (a single ReactElement — the trigger).
- **Default:** `placement=top`, `intent=neutral`.
- **States:** `hidden` (panel unmounted) → `shown` (panel mounted, trigger has `aria-describedby`).
- **Keyboard map:** the trigger keeps its own keyboard behaviour (a button activates on Enter/Space, a link on Enter/Space). The tooltip panel itself is not focusable — it is a description, not a target — so Tab skips it. Show/hide on hover and focus; hide on Escape.
- **Tokens:** colour (intent), radius, elevation, motion.
- **A11y:** `aria-describedby` is *appended* to whatever the child already declared rather than replaced, so a field with a description and a tooltip needs both announced. The trigger keeps every handler it arrived with.

### 5.18 VisuallyHidden (`primitives/utility.ts`)
- **Props:** `children`, `className?`.
- **States:** none.
- **Keyboard map:** none (it is a text node, not a control).
- **Tokens:** none (presentational class only).
- **A11y:** content kept in the accessibility tree but out of the layout. Announced exactly once by a screen reader and invisible to a sighted user. Never dropped — it carries the accessible name of a control that cannot show a visible label.

### 5.19 Portal (`primitives/utility.ts`)
- **Props:** `children`, `container?` (defaults to `document.body`).
- **States:** `ssr` (renders nothing — no `document.body` to carry it) → `mounted` (children teleported).
- **Keyboard map:** none.
- **Tokens:** none.
- **A11y:** lets a floating element escape a `overflow`/`clip`/`transform` ancestor that would otherwise trap it. Consumers whose output must be identical across SSR and hydration keep portal content in a client-only mount.

### 5.20 FocusScope (`primitives/utility.ts`, hook-style component)
- **Props:** `children`, `className?`, `trap?` (default false), `hidden?` (default false).
- **States:** `inactive` (outside the tab order) → `active` (in the tab order) → `trapped` (Tab is contained).
- **Keyboard map:** when `trap=true` the scope owns Tab: `Shift+Tab` from the first focusable jumps to the last, `Tab` from the last jumps to the first. When the scope contains no focusable element the trap is a no-op — focus still moves into the dialog on open and back out on close, but Tab does not leave the document body. `Escape` is the caller's job (Dialog/Sheet/Menu wire it through behaviour).
- **Tokens:** none.
- **A11y:** a scope is a region of the page that owns the tab order while active. It is not a focus trap by itself — `trap` opts into the trap, which `./behaviour` implements. The component renders the hook vocabulary so the behaviour module can find the boundary; it never touches focus itself (ADR-0021).

### 5.21 Kbd (`primitives/utility.ts`)
- **Props:** `children`, `className?`.
- **States:** none.
- **Keyboard map:** none.
- **Tokens:** typography, colour.
- **A11y:** renders its child in a `<kbd>` so a screen reader announces it as a key rather than as text. The content is caller data — a key name, a chord — never Foundation copy.

### 5.22 useFocusTrap (`primitives/utility.ts`, hook)
- **Signature:** `(): (event: React.KeyboardEvent<HTMLDivElement>) => void`
- **Returns:** the `onKeyDown` handler to attach to the trap container.
- **Keyboard map:** `Tab`/`Shift+Tab` containment as in FocusScope. Any other key is a no-op.
- **A11y:** a hook rather than a directive because it needs the live list of focusable children, which only exists after mount. When the scope contains no focusable element the trap is a no-op.
