'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./primitives"
//
// Buttons, inputs and the small labelled things.
//
// Two rules run through every component here.
//
// A component that cannot be named does not render. `AccessibleNameMissing` is thrown rather
// than warned, because a warning in a server render is a line in a log nobody reads and a button
// a screen reader announces as "button". The catalogue says which components take their name
// from their content and which need one from the caller; this file enforces that answer.
//
// Interaction is not here. These components render semantics and `data-ottili-*` hooks; the
// keyboard behaviour lives in `./behaviour`, which is framework-free and is the one
// implementation both the browser tests and the shipped page use. ADR-0021 records why.
import { cloneElement, createElement, isValidElement, } from 'react';
import { classNames as cx } from './classnames.js';
import { useHeadingLevel, useUi } from './theme.js';
export const MODULE_ID = 'ottili.foundation.ui/primitives';
const GLYPH_PATHS = Object.freeze({
    'caret-down': 'M3 6l5 5 5-5z',
    'chevron-left': 'M6 8l5-5 1 1-4 4-4 4-1-1z',
    'chevron-right': 'M6 3l5 5-5 5-1-1 4-4-4-4z',
    'arrow-up': 'M8 3l5 5h-3v5H6V8H3z',
    'arrow-down': 'M8 13l5-5h-3V3H6v5H3z',
    cross: 'M4 3L3 4l4 4-4 4 1 1 4-4 4 4 1-1-4-4 4-4-1-1-4 4z',
    check: 'M13 4l-1-1-5 5-2-2-1 1 3 3z',
    dash: 'M3 7h10v2H3z',
    ellipsis: 'M3 7h2v2H3zm4 0h2v2H7zm4 0h2v2h-2z',
});
export function Glyph(props) {
    return createElement('svg', {
        className: cx('ottili-glyph', props.className),
        viewBox: '0 0 16 16',
        width: 16,
        height: 16,
        'aria-hidden': 'true',
        focusable: 'false',
    }, createElement('path', { d: GLYPH_PATHS[props.name], fill: 'currentColor' }));
}
/**
 * A heading at whatever level this position in the tree calls for.
 *
 * Never `h3` because a card "looks like a level three". The level comes from the context the
 * component was rendered into, so the same card is `h2` on a page and `h3` inside a section
 * without either the card or the page knowing about the other.
 */
export function Heading(props) {
    const level = useHeadingLevel();
    return createElement(`h${level}`, { id: props.id, className: props.className }, props.children);
}
export class AccessibleNameMissing extends Error {
    component;
    reason_code = 'accessible_name_missing';
    constructor(component) {
        super(`${component} renders no text and was given no label`);
        this.component = component;
        this.name = 'AccessibleNameMissing';
    }
}
/**
 * Derive a person's initials from their name.
 *
 * Ported from v1's `display.tsx` (SoT §47.2 inventory, `initialsOf`). First + last name parts
 * ("Ada Byron Lovelace" -> "AL"), a single part takes its first two letters ("Prince" -> "PR"),
 * and a name with no parts (whitespace only) returns the fallback "?" rather than the empty
 * string — an empty avatar announced nothing at all.
 */
export function initialsOf(name) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0)
        return '?';
    if (parts.length === 1)
        return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
/** Keep only the attributes a wrapper is allowed to place on a control. */
export function passthrough(attributes) {
    const out = {};
    for (const [name, value] of Object.entries(attributes ?? {})) {
        if (value === undefined)
            continue;
        if (name.startsWith('aria-') || name.startsWith('data-'))
            out[name] = value;
    }
    return out;
}
/**
 * A button.
 *
 * `busy` sets `aria-busy` and disables the control, but keeps it in the tab order — a button
 * that vanishes from the tab order mid-submit moves focus to the document body, and the person
 * using a keyboard loses their place in a form they have just submitted.
 */
export function Button(props) {
    const { translate } = useUi();
    const label = props.labelKey === undefined ? null : translate(props.labelKey);
    if (label === null && props.children === undefined)
        throw new AccessibleNameMissing('Button');
    return createElement('button', {
        type: 'button',
        id: props.id,
        className: cx('ottili-button', `ottili-button--${props.variant ?? 'secondary'}`, `ottili-button--${props.size ?? 'md'}`),
        disabled: props.disabled === true || props.busy === true,
        'aria-busy': props.busy === true ? 'true' : undefined,
        'aria-describedby': props.describedBy,
        'data-ottili-action': props.action,
        onClick: props.onClick,
        ...passthrough(props.attributes),
    }, props.children ?? label);
}
/** An icon-only button. The label is required by the type, not by a runtime check. */
export function IconButton(props) {
    const { translate } = useUi();
    return createElement('button', {
        type: 'button',
        id: props.id,
        className: cx('ottili-icon-button', `ottili-icon-button--${props.variant ?? 'ghost'}`),
        disabled: props.disabled === true,
        'aria-label': translate(props.labelKey),
        'data-ottili-action': props.action,
        ...passthrough(props.attributes),
    }, createElement('span', {
        className: 'ottili-icon',
        'data-icon': props.icon,
        'aria-hidden': 'true',
    }));
}
/**
 * A labelled field.
 *
 * The label, description and error are wired to the control through ids the field owns, so a
 * caller cannot forget `aria-describedby`. The error is `role="alert"` only when it appears —
 * a permanently mounted empty alert region announces nothing the first time and everything the
 * second.
 */
/**
 * Give a field's control the field label as its name, unless it already carries one.
 *
 * A caller that passed `labelKey` or `labelledBy` explicitly keeps it: an explicit name is a
 * decision, and overwriting decisions is how a component stops being predictable.
 */
function nameControl(control, labelledBy) {
    if (!isValidElement(control))
        return control;
    const existing = control.props;
    if (existing.labelKey !== undefined ||
        existing.label !== undefined ||
        existing.labelledBy !== undefined) {
        return control;
    }
    return cloneElement(control, { labelledBy });
}
export function Field(props) {
    const { translate } = useUi();
    const descriptionId = props.descriptionKey === undefined ? undefined : `${props.id}-description`;
    const errorId = props.errorKey === undefined ? undefined : `${props.id}-error`;
    const describedBy = [descriptionId, errorId].filter((v) => v !== undefined).join(' ') || undefined;
    return createElement('div', { className: cx('ottili-field', props.errorKey !== undefined && 'ottili-field--invalid') }, createElement('label', { className: 'ottili-field__label', htmlFor: props.id, id: `${props.id}-label` }, translate(props.labelKey), props.required === true
        ? createElement('span', { className: 'ottili-field__required' }, ` ${translate('foundation.form.required')}`)
        : null), props.descriptionKey === undefined
        ? null
        : createElement('p', { className: 'ottili-field__description', id: descriptionId }, translate(props.descriptionKey)), 
    // The control is named by this field's label, whether or not the caller remembered to say
    // so. Threading `labelledBy` through every call site is a rule that gets followed until the
    // first hurried change, and the control it is forgotten on is announced as "edit text".
    nameControl(props.children({
        inputId: props.id,
        describedBy,
        invalid: props.errorKey !== undefined,
        labelledBy: `${props.id}-label`,
        required: props.required === true,
    }), `${props.id}-label`), props.errorKey === undefined
        ? null
        : createElement('p', { className: 'ottili-field__error', id: errorId, role: 'alert' }, translate(props.errorKey)));
}
/**
 * The naming rule, in one place.
 *
 * A form control has to be named by something: a visible label it points at, or a catalogue key.
 * Neither is a throw, not a warning — axe finds an unnamed input in a browser run, but only after
 * it has already shipped in whatever page nobody ran the lab against.
 */
function controlName(component, translate, props) {
    if (props.labelledBy !== undefined)
        return { 'aria-labelledby': props.labelledBy };
    if (props.label !== undefined)
        return { 'aria-label': props.label };
    if (props.labelKey !== undefined)
        return { 'aria-label': translate(props.labelKey) };
    throw new AccessibleNameMissing(component);
}
export function TextInput(props) {
    const { translate } = useUi();
    return createElement('input', {
        id: props.id,
        className: 'ottili-input',
        type: props.type ?? 'text',
        defaultValue: props.value,
        placeholder: props.placeholderKey === undefined ? undefined : translate(props.placeholderKey),
        readOnly: props.readOnly === true,
        disabled: props.disabled === true,
        'aria-invalid': props.invalid === true ? 'true' : undefined,
        'aria-describedby': props.describedBy,
        ...controlName('TextInput', translate, props),
    });
}
export function Textarea(props) {
    const { translate } = useUi();
    return createElement('textarea', {
        id: props.id,
        className: 'ottili-textarea',
        rows: props.rows ?? 3,
        defaultValue: props.value,
        placeholder: props.placeholderKey === undefined ? undefined : translate(props.placeholderKey),
        readOnly: props.readOnly === true,
        disabled: props.disabled === true,
        'aria-invalid': props.invalid === true ? 'true' : undefined,
        'aria-describedby': props.describedBy,
        ...controlName('Textarea', translate, props),
    });
}
export function Select(props) {
    const { translate } = useUi();
    return createElement('select', {
        id: props.id,
        className: 'ottili-select',
        defaultValue: props.value,
        disabled: props.disabled === true,
        'aria-describedby': props.describedBy,
        ...controlName('Select', translate, props),
    }, ...props.options.map((option) => createElement('option', { key: option.value, value: option.value, disabled: option.disabled === true }, translate(option.labelKey))));
}
export function Checkbox(props) {
    const { translate } = useUi();
    const text = props.label ?? (props.labelKey === undefined ? undefined : translate(props.labelKey));
    if (text === undefined)
        throw new AccessibleNameMissing('Checkbox');
    /** WCAG 2.2 SC 2.5.5: a checkbox must expose a 24×24 target. The `--lg` class is the token the
     *  stylesheet measures; without it the control stays at its native 16×16 and a touch user
     *  cannot reliably hit the box. Defaulted to `lg` because a checkbox is almost always a touch
     *  target in an enterprise UI. */
    const controlClass = props.size === 'sm' ? undefined : 'ottili-checkbox__control--lg';
    return createElement('span', { className: 'ottili-checkbox' }, createElement('input', {
        id: props.id,
        type: 'checkbox',
        className: controlClass,
        defaultChecked: props.checked === true,
        disabled: props.disabled === true,
        // A tri-state checkbox is `aria-checked="mixed"`; the DOM `indeterminate` property is not
        // serialisable, so the behaviour layer sets it from this attribute after hydration.
        'aria-checked': props.indeterminate === true ? 'mixed' : props.checked === true ? 'true' : 'false',
        'data-ottili-indeterminate': props.indeterminate === true ? 'true' : undefined,
    }), createElement('label', {
        htmlFor: props.id,
        className: props.labelHidden === true ? 'ottili-visually-hidden' : undefined,
    }, text));
}
export function Switch(props) {
    const { translate } = useUi();
    return createElement('span', { className: 'ottili-switch' }, createElement('button', {
        id: props.id,
        type: 'button',
        role: 'switch',
        className: 'ottili-switch__control',
        'aria-checked': props.checked === true ? 'true' : 'false',
        'aria-label': translate(props.labelKey),
        disabled: props.disabled === true,
        'data-ottili-behaviour': 'switch',
    }), createElement('label', { htmlFor: props.id, className: 'ottili-switch__label' }, translate(props.labelKey)));
}
export function RadioGroup(props) {
    const { translate } = useUi();
    return createElement('div', {
        role: 'radiogroup',
        'aria-label': translate(props.labelKey),
        className: 'ottili-radio-group',
        'data-ottili-behaviour': 'roving',
    }, ...props.options.map((option, index) => createElement('span', { key: option.value, className: 'ottili-radio' }, createElement('input', {
        type: 'radio',
        id: `${props.id}-${option.value}`,
        name: props.id,
        defaultChecked: props.value === undefined ? index === 0 : props.value === option.value,
        disabled: option.disabled === true,
    }), createElement('label', { htmlFor: `${props.id}-${option.value}` }, translate(option.labelKey)))));
}
/**
 * A status pill.
 *
 * The status word is rendered as text, always. A pill that communicated only through colour
 * would fail the same rule the chart palette is built around, and would say nothing at all in
 * the terminal renderer or to a screen reader.
 */
export function StatusPill(props) {
    const { theme, translate } = useUi();
    const intent = theme.status[props.status] ?? 'neutral';
    return createElement('span', {
        className: cx('ottili-status', `ottili-status--${intent}`),
        'data-status': props.status,
    }, createElement('span', { className: 'ottili-status__dot', 'aria-hidden': 'true' }), translate(`foundation.status.${props.status}`));
}
export function Badge(props) {
    return createElement('span', { className: cx('ottili-badge', `ottili-badge--${props.intent ?? 'neutral'}`) }, props.children);
}
export function Chip(props) {
    const { translate } = useUi();
    return createElement('span', { className: 'ottili-chip' }, createElement('span', { className: 'ottili-chip__label' }, props.children), props.removeLabelKey === undefined
        ? null
        : createElement('button', {
            type: 'button',
            className: 'ottili-chip__remove',
            'aria-label': translate(props.removeLabelKey),
            'data-ottili-action': props.action,
        }, createElement(Glyph, { name: 'cross' })));
}
/**
 * A progress bar.
 *
 * Indeterminate progress omits `aria-valuenow` rather than sending zero. A screen reader that is
 * told "0 percent" repeats it, and a person waiting on an upload hears that it has not started
 * when in fact nobody knows how far it is.
 */
export function Progress(props) {
    const { translate } = useUi();
    const indeterminate = props.value === undefined;
    return createElement('div', {
        className: cx('ottili-progress', indeterminate && 'ottili-progress--indeterminate'),
        role: 'progressbar',
        'aria-label': translate(props.labelKey),
        'aria-valuemin': 0,
        'aria-valuemax': props.max ?? 100,
        'aria-valuenow': indeterminate ? undefined : props.value,
    }, createElement('div', {
        className: 'ottili-progress__fill',
        style: indeterminate
            ? undefined
            : { inlineSize: `${Math.round(((props.value ?? 0) / (props.max ?? 100)) * 100)}%` },
    }));
}
/**
 * A skeleton placeholder.
 *
 * `aria-hidden` and no role: a skeleton is a shape standing in for content that has not arrived,
 * and announcing a dozen of them is noise. The loading state itself is announced once, by the
 * state panel, in a live region.
 */
export function Skeleton(props) {
    const lines = props.lines ?? 3;
    return createElement('div', {
        className: cx('ottili-skeleton', `ottili-skeleton--${props.variant ?? 'text'}`),
        'aria-hidden': 'true',
    }, ...Array.from({ length: lines }, (_unused, index) => createElement('span', { key: index, className: 'ottili-skeleton__line' })));
}
export function Avatar(props) {
    const initials = props.initials ?? initialsOf(props.name);
    return createElement('span', { className: 'ottili-avatar', title: props.name }, createElement('span', { 'aria-hidden': 'true' }, initials), createElement('span', { className: 'ottili-visually-hidden' }, props.name));
}
export { classNames } from './classnames.js';
export { Box, Divider, Grid, Inline, ScrollArea, Stack } from './primitives/layout.js';
export { FocusRing, Portal, VisuallyHidden } from './primitives/utility.js';
export { Card, CardHeader, Spinner } from './primitives/display.js';
export { Combobox } from './primitives/combobox.js';
export { Alert } from './primitives/feedback.js';
export { Icon } from './primitives/display.js';
export { Link } from './primitives/interactive.js';
export { Cluster } from './primitives/layout.js';
export { FocusScope, Kbd } from './primitives/utility.js';
export { Text, Tag } from './primitives/typography.js';
export { useFocusTrap } from './primitives/utility.js';
