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
import { createElement, } from 'react';
import { classNames as cx } from '../classnames.js';
const spaceVar = (token) => `var(--ottili-space-${token})`;
const radiusVar = (token) => `var(--ottili-radius-${token})`;
const surfaceVar = (token) => `var(--ottili-color-surface-${token})`;
const borderVar = (token) => `var(--ottili-color-border-${token})`;
/**
 * The lowest-level layout primitive.
 *
 * Lays out nothing on its own; it carries the token-inspired spacing/surface hooks products use
 * instead of inventing one-off class names or hard-coded breakpoints. The values travel as CSS
 * custom properties so a density or theme re-seed reaches them without a component change.
 */
export function Box(props) {
    const style = {
        ...(props.padding !== undefined && { padding: spaceVar(props.padding) }),
        ...(props.margin !== undefined && { margin: spaceVar(props.margin) }),
        ...(props.width !== undefined && { inlineSize: props.width }),
    };
    return createElement('div', {
        id: props.id,
        className: cx('ottili-box', props.className),
        style: Object.keys(style).length > 0 ? style : undefined,
        'data-ottili-padding': props.padding,
        'data-ottili-margin': props.margin,
        'data-ottili-surface': props.surface,
        'data-ottili-radius': props.radius,
        'data-ottili-border': props.border,
    }, props.children);
}
/**
 * A vertical stack of items.
 *
 * Uses the logical-axis gap scale so a stack never sprouts ad-hoc margins. `align`/`justify`
 * are the flex axis keywords a caller cannot express with margins.
 */
export function Stack(props) {
    return createElement('div', {
        id: props.id,
        className: cx('ottili-stack', props.className),
        'data-ottili-orientation': 'vertical',
        'data-ottili-gap': props.gap ?? 'base',
        'data-ottili-align': props.align,
        'data-ottili-justify': props.justify,
    }, props.children);
}
/**
 * A horizontal row of items that wraps by default.
 *
 * The row keeps items baseline-aligned on the gutter token unless the caller changes the gap or
 * the alignment — the two knobs products reach for without inventing a new abstraction.
 */
export function Inline(props) {
    return createElement('div', {
        id: props.id,
        className: cx('ottili-inline', props.className),
        'data-ottili-orientation': 'horizontal',
        'data-ottili-gap': props.gap ?? 'gutter',
        'data-ottili-align': props.align,
        'data-ottili-nowrap': props.nowrap === true ? 'true' : undefined,
    }, props.children);
}
/**
 * A responsive grid over the column token.
 *
 * Products say how many columns they want, never `grid-template-columns`; the responsive break
 * (auto-fill collapsing to fewer columns on narrow surfaces) is the stylesheet's job.
 */
export function Grid(props) {
    return createElement('div', {
        id: props.id,
        className: cx('ottili-grid', props.className),
        'data-ottili-grid-columns': String(props.columns ?? 'auto-fill'),
        'data-ottili-gap': String(props.gap ?? 'gutter'),
    }, props.children);
}
/**
 * A semantic separator.
 *
 * Exposed as `role="separator"` by default and `role="presentation"` when decorative, so a
 * purely ornamental hairline is not announced. Orientation travels both as the ARIA value and
 * as a data hook for the stylesheet that draws it.
 */
export function Divider(props) {
    const orientation = props.orientation ?? 'horizontal';
    return createElement('hr', {
        className: cx('ottili-divider', props.className),
        'aria-orientation': props.decorative === true ? undefined : orientation,
        role: props.decorative === true ? 'presentation' : 'separator',
        'data-ottili-orientation': orientation,
    });
}
/**
 * A cluster.
 *
 * A cluster is a row that keeps its items together: it wraps as a unit rather than letting
 * individual items drift to a second line, which is what an `Inline` does. It is the primitive
 * behind "a set of related actions that belong together" — a toolbar of icon buttons, a row of
 * badges — where wrapping mid-group would split a semantic unit.
 */
export function Cluster(props) {
    return createElement('div', {
        id: props.id,
        className: cx('ottili-cluster', props.className),
        'data-ottili-cluster-count': props.count === undefined ? undefined : String(props.count),
        'data-ottili-gap': props.gap ?? 'gutter',
    }, props.children);
}
/**
 * A scrollable container.
 *
 * A labelled scroll area is a landmark; an unlabelled one stays a plain div so a screen reader
 * is not told about an anonymous region. `tabIndex` stays off unless a region needs to receive
 * focus directly — a scroll container that grabs a tab stop by default steals focus inside a
 * form.
 */
export function ScrollArea(props) {
    return createElement('div', {
        id: props.id,
        className: cx('ottili-scroll-area', props.className),
        role: props.label === undefined ? undefined : 'region',
        'aria-label': props.label,
        'data-ottili-scroll': props.axis ?? 'both',
    }, props.children);
}
