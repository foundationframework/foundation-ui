'use client';
// @ottili/foundation-ui — internal module `./primitives/interactive` (re-exported via `./primitives`)
//
// The interactive primitives: Link.
//
// `Button` and `IconButton` already live in `./primitives` (the barrel) and are not duplicated
// here — the GAP_AUDIT rule is "never build a second answer to a question already answered".
// This module exists for the one interactive primitive the barrel lacks: a semantic anchor that
// behaves like a link rather than like a button that looks like a link (`LinkButton`, in
// `./actions`, is the latter and is a different component with a different contract).
//
// Interaction is not here (ADR-0021): the component renders semantics and `data-ottili-*` hooks;
// the keyboard behaviour lives in `./behaviour`.
import { createElement } from 'react';
import { classNames as cx } from '../classnames.js';
import { useUi } from '../theme.js';
import { MIN_TARGET_CSS } from './a11y.js';
/**
 * A semantic link.
 *
 * Renders an `<a>` when `href` is set and a focusable `<span>` otherwise, so a link that has
 * no destination stays in the tab order but does not announce a page it cannot reach. The
 * minimum target size is applied through the stylesheet's `--lg` token; the constant is
 * declared here so the contract and the stylesheet cannot drift (WCAG 2.2 SC 2.5.5).
 *
 * Keyboard map (the only interactive role here):
 * - `Enter` / `Space` — activate the link (fires `onClick`, follows `href`). A link is the one
 *   native control where Space does not scroll the page, so it must be handled explicitly.
 * - `Tab` / `Shift+Tab` — move between links in document order, never wrap.
 * - Focus is visible by default through `:focus-visible` (styles.css owns the ring).
 */
export function Link(props) {
    const { translate } = useUi();
    const label = props.children ??
        (props.labelKey === undefined ? props.label : translate(props.labelKey));
    const disabled = props.disabled === true;
    const isAnchor = props.href !== undefined && !disabled;
    const common = {
        id: props.id,
        className: cx('ottili-link', `ottili-link--${props.variant ?? 'default'}`, disabled && 'ottili-link--disabled', props.className),
        'data-ottili-link': 'true',
        style: { minHeight: MIN_TARGET_CSS, minWidth: MIN_TARGET_CSS },
        onClick: props.onClick,
    };
    if (isAnchor) {
        return createElement('a', {
            ...common,
            href: props.href,
            target: props.external ? '_blank' : undefined,
            rel: props.external ? 'noopener noreferrer' : undefined,
            'aria-disabled': disabled ? 'true' : undefined,
            ...passthrough(props.attributes),
        }, label);
    }
    return createElement('span', {
        ...common,
        role: 'link',
        'aria-disabled': disabled ? 'true' : undefined,
        tabIndex: disabled ? -1 : 0,
        ...passthrough(props.attributes),
    }, label);
}
/** Keep only the attributes a wrapper is allowed to place on a control. */
function passthrough(attributes) {
    const out = {};
    for (const [name, value] of Object.entries(attributes ?? {})) {
        if (value === undefined)
            continue;
        if (name.startsWith('aria-') || name.startsWith('data-'))
            out[name] = value;
    }
    return out;
}
