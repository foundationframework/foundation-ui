# Data grid contract — PLT-W1-58

Normative contract for every component, hook and utility owned by
`packages/foundation-ui/src/data-grid/**`. Reviewers derive the test list from this document.
Where this document and `types.ts` disagree, **the types win**; both are kept in sync in this commit.

Scope: a virtualised data grid (100k rows, server sort/filter, selection, ARIA grid keyboard).
It is a *rendering layer* over `../grid-columns`: the column layout, pinning, resize and windowing
maths live there and are unit-tested there. This package composes them into a usable grid.

## 0. Design tokens consumed

Every component consumes only tokens from `@ottili/foundation-design`. None is hard-coded here;
the list is the contract so a token rename cannot silently break the grid.

| Token family | Tokens consumed | Where |
|---|---|---|
| Colour | `color.surface.canvas`, `color.surface.selected`, `color.surface.hover`, `color.text.primary`, `color.text.secondary`, `color.text.muted`, `color.text.danger`, `color.text.brand`, `color.border.subtle`, `color.border.default`, `color.border.strong`, `color.focus.ring`, `color.fill.danger`, `color.fill.danger-subtle`, `color.fill.brand`, `color.fill.informative-subtle` | body, header, selection, focus ring, bulk actions |
| Spacing | `space.tight`, `space.snug`, `space.base`, `space.loose`, `space.row`, `space.control-height`, `space.touch-target` | padding, gap, row cell padding, minimum target size |
| Typography | `type.body`, `type.small`, `type.caption`, `type.mono`, `type.overline` | headers, cells, row actions, code cells |
| Radius | `radius.sm`, `radius.md` | chips, menu, card fallback |
| Elevation | `elevation.raised`, `elevation.floating`, `elevation.overlay` | column menu, export menu, sticky shadow |
| Motion | `motion.tint`, `motion.fast`, `motion.normal`, `motion.enter`, `motion.exit` | focus ring, menu open, row reflow |
| Focus | `focus.default`, `focus.high-contrast` | cell focus ring (forced-colours aware) |
| Layer | `zindex.sticky`, `zindex.dropdown`, `zindex.popover` | sticky header, menus |

Density is **not** a token in the catalogue (see `docs/gaps/PLT-W1-58.md` G5); it is a
prop-driven triple that maps to the spacing/typography ramps above. The three values —
`compact` (row 32px, `space.tight`), `comfortable` (row 44px, `space.snug`), `spacious`
(row 56px, `space.base`) — are enumerated in `DataGridDensity` and are the only three values
the switcher offers.
