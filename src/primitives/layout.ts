'use client';
// @ottili/foundation-ui — internal module `./primitives/layout` (re-exported via `./primitives`)
//
// The layout primitives: Box, Stack, Grid, Inline, Divider, ScrollArea.
//
// Ported from the v1 letters `Box.tsx`, `Stack.tsx`, `Grid.tsx`, `Inline.tsx`, `Divider.tsx` and
// `ScrollArea.tsx` under
//   ottili-platform/packages/foundation/ui/src/primitives/  (SoT §47.1)
//
// What changed from v1:
//   - v1 sized with its own `ott-*` token vocabularies (SpaceToken / BorderToken / RadiusToken /
//     BackgroundToken); this port maps those same three concerns onto v2's generative theme's
//     CSS custom properties (`--ottili-space-*`, `--ottili-radius-*`, `--ottili-color-surface-*`,
//     `--ottili-color-border-*`) so a tenant's re-seed reaches them.
//   - v1 marked layout with `data-gap` / `data-align` / `data-columns` style hooks; v2's whole
//     package uses the `data-ottili-*` vocabulary, so every hook here is `data-ottili-*` and the
//     per-axis styling lives in styles.css.
//   - ScrollArea's `vertical`/`horizontal` booleans are folded into one `axis` prop, because the
//     two-bool encoding could express "neither" only by omission.
//
// These are presentational only: ARIA + `data-ottili-*` attributes, no state. Keyboard and focus
// behaviour are not here (ADR-0021) — the global behaviour system owns them.
//
import {
  createElement,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';
import { classNames as cx } from '../classnames.js';

/**
 * The theme's spacing steps. Map 1:1 onto the `space.*` dimensions of the resolved theme.
 */
export type SpaceToken =
  | 'none'
  | 'hair'
  | 'tight'
  | 'snug'
  | 'base'
  | 'loose'
  | 'section'
  | 'page'
  | 'gutter'
  | 'row';

/** Border emphasis, mapped onto the theme's border colour roles. */
export type BorderToken = 'subtle' | 'default' | 'strong';

/** Corner radii, mapped onto the theme's radius dimensions. */
export type RadiusToken = 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

/** A surface fill, mapped onto the theme's surface colour roles. */
export type SurfaceToken = 'canvas' | 'raised' | 'sunken';

const spaceVar = (token: SpaceToken): string => `var(--ottili-space-${token})`;
const radiusVar = (token: RadiusToken): string => `var(--ottili-radius-${token})`;
const surfaceVar = (token: SurfaceToken): string => `var(--ottili-color-surface-${token})`;
const borderVar = (token: BorderToken): string => `var(--ottili-color-border-${token})`;

export interface BoxProps {
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  /** Padding on every side. */
  readonly padding?: SpaceToken;
  /** Outer margin on every side. */
  readonly margin?: SpaceToken;
  /** A 1px border in the chosen emphasis. */
  readonly border?: BorderToken;
  readonly radius?: RadiusToken;
  readonly surface?: SurfaceToken;
  /** A keyword inline size for the box, e.g. `"240px"`. */
  readonly width?: string;
}

/**
 * The lowest-level layout primitive.
 *
 * Lays out nothing on its own; it carries the token-inspired spacing/surface hooks products use
 * instead of inventing one-off class names or hard-coded breakpoints. The values travel as CSS
 * custom properties so a density or theme re-seed reaches them without a component change.
 */
export function Box(props: BoxProps): ReactElement {
  const style: CSSProperties = {
    ...(props.padding !== undefined && { padding: spaceVar(props.padding) }),
    ...(props.margin !== undefined && { margin: spaceVar(props.margin) }),
    ...(props.width !== undefined && { inlineSize: props.width }),
  };
  return createElement(
    'div',
    {
      id: props.id,
      className: cx('ottili-box', props.className),
      style: Object.keys(style).length > 0 ? style : undefined,
      'data-ottili-padding': props.padding,
      'data-ottili-margin': props.margin,
      'data-ottili-surface': props.surface,
      'data-ottili-radius': props.radius,
      'data-ottili-border': props.border,
    },
    props.children,
  );
}

export interface StackProps {
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly gap?: SpaceToken;
  readonly align?: 'start' | 'center' | 'end' | 'stretch';
  readonly justify?: 'start' | 'center' | 'end' | 'between' | 'around';
}

/**
 * A vertical stack of items.
 *
 * Uses the logical-axis gap scale so a stack never sprouts ad-hoc margins. `align`/`justify`
 * are the flex axis keywords a caller cannot express with margins.
 */
export function Stack(props: StackProps): ReactElement {
  return createElement(
    'div',
    {
      id: props.id,
      className: cx('ottili-stack', props.className),
      'data-ottili-orientation': 'vertical',
      'data-ottili-gap': props.gap ?? 'base',
      'data-ottili-align': props.align,
      'data-ottili-justify': props.justify,
    },
    props.children,
  );
}

export interface InlineProps {
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly gap?: SpaceToken;
  readonly align?: 'start' | 'center' | 'end' | 'stretch';
  /** When true the items do not wrap to a second line. */
  readonly nowrap?: boolean;
}

/**
 * A horizontal row of items that wraps by default.
 *
 * The row keeps items baseline-aligned on the gutter token unless the caller changes the gap or
 * the alignment — the two knobs products reach for without inventing a new abstraction.
 */
export function Inline(props: InlineProps): ReactElement {
  return createElement(
    'div',
    {
      id: props.id,
      className: cx('ottili-inline', props.className),
      'data-ottili-orientation': 'horizontal',
      'data-ottili-gap': props.gap ?? 'gutter',
      'data-ottili-align': props.align,
      'data-ottili-nowrap': props.nowrap === true ? 'true' : undefined,
    },
    props.children,
  );
}

export type GridColumns = 1 | 2 | 3 | 4 | 5 | 6 | 'auto-fill';

export interface GridProps {
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly columns?: GridColumns;
  readonly gap?: SpaceToken;
}

/**
 * A responsive grid over the column token.
 *
 * Products say how many columns they want, never `grid-template-columns`; the responsive break
 * (auto-fill collapsing to fewer columns on narrow surfaces) is the stylesheet's job.
 */
export function Grid(props: GridProps): ReactElement {
  return createElement(
    'div',
    {
      id: props.id,
      className: cx('ottili-grid', props.className),
      'data-ottili-grid-columns': String(props.columns ?? 'auto-fill'),
      'data-ottili-gap': String(props.gap ?? 'gutter'),
    },
    props.children,
  );
}

export interface DividerProps {
  readonly className?: string;
  readonly orientation?: 'horizontal' | 'vertical';
  /** Removes the implicit separator role when the divider is purely decorative. */
  readonly decorative?: boolean;
}

/**
 * A semantic separator.
 *
 * Exposed as `role="separator"` by default and `role="presentation"` when decorative, so a
 * purely ornamental hairline is not announced. Orientation travels both as the ARIA value and
 * as a data hook for the stylesheet that draws it.
 */
export function Divider(props: DividerProps): ReactElement {
  const orientation = props.orientation ?? 'horizontal';
  return createElement('hr', {
    className: cx('ottili-divider', props.className),
    'aria-orientation': props.decorative === true ? undefined : orientation,
    role: props.decorative === true ? 'presentation' : 'separator',
    'data-ottili-orientation': orientation,
  });
}
export interface ClusterProps {
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  readonly gap?: SpaceToken;
  /** The number of items to bring together before the row wraps. */
  readonly count?: number;
}

/**
 * A cluster.
 *
 * A cluster is a row that keeps its items together: it wraps as a unit rather than letting
 * individual items drift to a second line, which is what an `Inline` does. It is the primitive
 * behind "a set of related actions that belong together" — a toolbar of icon buttons, a row of
 * badges — where wrapping mid-group would split a semantic unit.
 */
export function Cluster(props: ClusterProps): ReactElement {
  return createElement(
    'div',
    {
      id: props.id,
      className: cx('ottili-cluster', props.className),
      'data-ottili-cluster-count': props.count === undefined ? undefined : String(props.count),
      'data-ottili-gap': props.gap ?? 'gutter',
    },
    props.children,
  );
}


export interface ScrollAreaProps {
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
  /** Which axis may scroll (`both` when omitted). */
  readonly axis?: 'x' | 'y' | 'both';
  /** A visible label for the scrollable region; gives it `role="region"`. */
  readonly label?: string;
}

/**
 * A scrollable container.
 *
 * A labelled scroll area is a landmark; an unlabelled one stays a plain div so a screen reader
 * is not told about an anonymous region. `tabIndex` stays off unless a region needs to receive
 * focus directly — a scroll container that grabs a tab stop by default steals focus inside a
 * form.
 */
export function ScrollArea(props: ScrollAreaProps): ReactElement {
  return createElement(
    'div',
    {
      id: props.id,
      className: cx('ottili-scroll-area', props.className),
      role: props.label === undefined ? undefined : 'region',
      'aria-label': props.label,
      'data-ottili-scroll': props.axis ?? 'both',
    },
    props.children,
  );
}

/**
 * The width a split view gives its primary pane, as a fraction of the whole.
 *
 * A ratio, not a pixel width, because a pixel width is the thing that goes wrong: the same
 * 320 px inspector is a detail column on a 1440 px screen and a squeeze on a 1024 px one.
 *
 * Written as a string, not as `1 / 2`, because TypeScript reads `1 / 2` as a division and the
 * union would not type-check.
 */
export type SplitRatio = '1/2' | '2/3' | '3/4';

export interface SplitViewProps {
  readonly id?: string;
  readonly className?: string;
  /** The primary pane — the page's own content. */
  readonly primary: ReactNode;
  /** The secondary pane — a detail column, a filter rail, an inspector. */
  readonly secondary?: ReactNode;
  /** Which edge the secondary pane sits on. */
  readonly side?: 'end' | 'start';
  /** How much of the width the primary pane takes. */
  readonly ratio?: SplitRatio;
  /**
   * Below which breakpoint the panes stack instead of sitting side by side.
   *
   * `md` is the default: below 768 px there is no width for two panes, and a squeezed list
   * beside a squeezed detail column helps nobody.
   */
  readonly collapseBelow?: 'sm' | 'md' | 'lg';
  /** A visible label for the secondary pane; gives it `role="complementary"`. */
  readonly secondaryLabel?: string;
  /** A visible label for the primary pane; gives it `role="region"`. */
  readonly primaryLabel?: string;
}

/**
 * Two panes that share the width, side by side or stacked.
 *
 * The pane that a product actually wants — "a list on the left, the record on the right" — is
 * the one this component exists for, because the alternative is a hand-written flexbox with a
 * hard-coded width that nobody can make responsive later.
 *
 * **Accessibility.** The secondary pane is `role="complementary"` when it carries a label and
 * plain `div` otherwise, because an unlabelled complementary region is announced as a landmark
 * with no name — worse than no landmark at all. The primary pane is `role="region"` only when
 * it is labelled, for the same reason. The split never hides content: below the collapse
 * breakpoint the panes stack in the same order, so a keyboard user's tab order and a screen
 * reader's reading order are the same in both layouts.
 */
export function SplitView(props: SplitViewProps): ReactElement {
  const secondary = props.secondary;
  const side = props.side ?? 'end';
  return createElement(
    'div',
    {
      id: props.id,
      className: cx('ottili-split-view', props.className),
      'data-ottili-split-side': side,
      'data-ottili-split-ratio': props.ratio === undefined ? undefined : String(props.ratio),
      'data-ottili-split-collapse': props.collapseBelow ?? 'md',
    },
    createElement(
      'div',
      {
        className: 'ottili-split-view__primary',
        role: props.primaryLabel === undefined ? undefined : 'region',
        'aria-label': props.primaryLabel,
      },
      props.primary,
    ),
    secondary === undefined || secondary === null
      ? null
      : createElement(
          'div',
          {
            className: 'ottili-split-view__secondary',
            role: props.secondaryLabel === undefined ? undefined : 'complementary',
            'aria-label': props.secondaryLabel,
          },
          secondary,
        ),
  );
}

