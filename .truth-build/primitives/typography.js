'use client';
// @ottili/foundation-ui — internal module `./primitives/typography` (re-exported via `./primitives`)
//
// The text-level primitives: Text, Tag.
//
// `Heading` already lives in `./primitives` (the barrel) and is not duplicated here. What this
// module adds is the pair the barrel lacks: `Text`, the body type with every size and weight a
// product needs without reaching for a `<p>` and a class name, and `Tag`, a small labelled
// pill used in place, status and filter contexts.
//
// Presentational only: ARIA + `data-ottili-*` attributes, no state (ADR-0021).
import { createElement } from 'react';
import { classNames as cx } from '../classnames.js';
import { useUi } from '../theme.js';
/**
 * Body text.
 *
 * Every size, weight and tone a product needs is expressible from one component, so a product
 * cannot invent a one-off class name and drift from the type scale. The element defaults to a
 * `<span>` rather than a `<p>`: a `<p>` inside a button is invalid HTML, and most text in an
 * enterprise UI is not a paragraph, it is a run of copy in a cell or a label.
 */
export function Text(props) {
    return createElement(props.as ?? 'span', {
        id: props.id,
        className: cx('ottili-text', `ottili-text--${props.size ?? 'base'}`, `ottili-text--${props.weight ?? 'regular'}`, `ottili-text--${props.tone ?? 'primary'}`, props.className),
        'data-ottili-text-size': props.size,
        'data-ottili-text-weight': props.weight,
        'data-ottili-text-tone': props.tone,
    }, props.children);
}
/**
 * A small pill label.
 *
 * A tag is a badge with a removable option: it labels a record, a filter or a membership, and
 * lets the user drop one without leaving the row. The dismiss button is icon-only and takes its
 * name from `removeLabelKey`, which defaults to the catalogue's `foundation.action.close`.
 */
export function Tag(props) {
    const { translate } = useUi();
    const removeLabel = props.removeLabelKey ?? 'foundation.action.close';
    return createElement('span', {
        className: cx('ottili-tag', `ottili-tag--${props.intent ?? 'neutral'}`, props.className),
        'data-ottili-tag': 'true',
    }, createElement('span', { className: 'ottili-tag__label' }, props.children), props.removable === true
        ? createElement('button', {
            type: 'button',
            className: 'ottili-tag__remove',
            'aria-label': translate(removeLabel),
            'data-ottili-action': 'tag-remove',
            onClick: props.onRemove,
        }, createElement('span', { className: 'ottili-glyph ottili-tag__remove-glyph', 'aria-hidden': 'true' }, '\u00d7'))
        : null);
}
