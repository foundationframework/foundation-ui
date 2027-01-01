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

import {
  cloneElement,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { classNames as cx } from './classnames.js';
import { Icon } from './icons.js';
import { useHeadingLevel, useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/primitives' as const;

/**
 * A decorative shape.
 *
 * Drawn, not typed. A caret rendered as the character `\u25be` depends on the reader's font
 * covering it — and where it is the *only* content of a control, an automated contrast check
 * cannot measure it at all and reports "content contains only non-text characters", which is a
 * measurement that did not happen rather than one that passed. Every one of these is
 * `aria-hidden`: the control carries its name in text or in `aria-label`, never in the shape.
 */
export type GlyphName =
  | 'caret-down'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'arrow-up'
  | 'arrow-down'
  | 'cross'
  | 'check'
  | 'dash'
  | 'ellipsis';

const GLYPH_PATHS: Readonly<Record<GlyphName, string>> = Object.freeze({
  'caret-down': 'M3 6l5 5 5-5z',
  'chevron-down': 'M3 6l5 5 5-5-1-1-4 4-4-4z',
  'chevron-left': 'M6 8l5-5 1 1-4 4-4 4-1-1z',
  'chevron-right': 'M6 3l5 5-5 5-1-1 4-4-4-4z',
  'arrow-up': 'M8 3l5 5h-3v5H6V8H3z',
  'arrow-down': 'M8 13l5-5h-3V3H6v5H3z',
  cross: 'M4 3L3 4l4 4-4 4 1 1 4-4 4 4 1-1-4-4 4-4-1-1-4 4z',
  check: 'M13 4l-1-1-5 5-2-2-1 1 3 3z',
  dash: 'M3 7h10v2H3z',
  ellipsis: 'M3 7h2v2H3zm4 0h2v2H7zm4 0h2v2h-2z',
});

export function Glyph(props: {
  readonly name: GlyphName;
  readonly className?: string;
}): ReactElement {
  return createElement(
    'svg',
    {
      className: cx('ottili-glyph', props.className),
      viewBox: '0 0 16 16',
      width: 16,
      height: 16,
      'aria-hidden': 'true',
      focusable: 'false',
    },
    createElement('path', { d: GLYPH_PATHS[props.name], fill: 'currentColor' }),
  );
}

/**
 * A heading at whatever level this position in the tree calls for.
 *
 * Never `h3` because a card "looks like a level three". The level comes from the context the
 * component was rendered into, so the same card is `h2` on a page and `h3` inside a section
 * without either the card or the page knowing about the other.
 */
export function Heading(props: {
  readonly id?: string;
  readonly className?: string;
  readonly children?: ReactNode;
}): ReactElement {
  const level = useHeadingLevel();
  return createElement(`h${level}`, { id: props.id, className: props.className }, props.children);
}

export class AccessibleNameMissing extends Error {
  readonly reason_code = 'accessible_name_missing' as const;
  constructor(readonly component: string) {
    super(`${component} renders no text and was given no label`);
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
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}


export type Intent = 'neutral' | 'informative' | 'success' | 'warning' | 'danger';
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive' | 'link';
export type ControlSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  readonly variant?: ButtonVariant;
  readonly size?: ControlSize;
  /** A leading icon from the Ottili set; decorative, the label names the button. */
  readonly icon?: string;
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly labelKey?: string;
  readonly children?: ReactNode;
  readonly id?: string;
  readonly action?: string;
  readonly onClick?: () => void;
  readonly describedBy?: string;
  /**
   * `aria-*` and `data-*` attributes a wrapper needs to put on this control.
   *
   * `ContextMenu` and `Tooltip` clone their child and hand it the attributes their behaviour is
   * found by. A component that silently dropped unknown props would leave those wrappers looking
   * correct and doing nothing — which is exactly what happened here before this existed, and
   * only a browser run found it. Filtered rather than spread: an arbitrary prop reaching the DOM
   * is how `onClick` handlers and internal state end up as attributes on a shipped page.
   */
  readonly attributes?: Readonly<Record<string, string | undefined>>;
}

/** Keep only the attributes a wrapper is allowed to place on a control. */
export function passthrough(
  attributes: Readonly<Record<string, string | undefined>> | undefined,
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === undefined) continue;
    if (name.startsWith('aria-') || name.startsWith('data-')) out[name] = value;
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
export function Button(props: ButtonProps): ReactElement {
  const { translate } = useUi();
  const label = props.labelKey === undefined ? null : translate(props.labelKey);
  if (label === null && props.children === undefined) throw new AccessibleNameMissing('Button');
  return createElement(
    'button',
    {
      type: 'button',
      id: props.id,
      className: cx(
        'ottili-button',
        `ottili-button--${props.variant ?? 'secondary'}`,
        `ottili-button--${props.size ?? 'md'}`,
      ),
      disabled: props.disabled === true || props.busy === true,
      'aria-busy': props.busy === true ? 'true' : undefined,
      'aria-describedby': props.describedBy,
      'data-ottili-action': props.action,
      onClick: props.onClick,
      ...passthrough(props.attributes),
    },
    props.icon === undefined ? null : createElement(Icon, { name: props.icon, size: props.size === 'sm' ? 16 : 18 }),
    props.children ?? label,
  );
}

export interface IconButtonProps {
  readonly labelKey: string;
  readonly icon: string;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  readonly action?: string;
  readonly id?: string;
  /** See `ButtonProps.attributes`. */
  readonly attributes?: Readonly<Record<string, string | undefined>>;
}

/** An icon-only button. The label is required by the type, not by a runtime check. */
export function IconButton(props: IconButtonProps): ReactElement {
  const { translate } = useUi();
  return createElement(
    'button',
    {
      type: 'button',
      id: props.id,
      className: cx('ottili-icon-button', `ottili-icon-button--${props.variant ?? 'ghost'}`),
      disabled: props.disabled === true,
      'aria-label': translate(props.labelKey),
      'data-ottili-action': props.action,
      ...passthrough(props.attributes),
    },
    createElement(
      'span',
      {
        className: 'ottili-icon',
        'data-icon': props.icon,
        'aria-hidden': 'true',
      },
      createElement(Icon, { name: props.icon, size: 18 }),
    ),
  );
}

export interface FieldProps {
  readonly id: string;
  readonly labelKey: string;
  readonly required?: boolean;
  readonly descriptionKey?: string;
  readonly errorKey?: string;
  readonly children: (ids: {
    readonly inputId: string;
    readonly describedBy: string | undefined;
    readonly required: boolean | undefined;
    readonly invalid: boolean;
    readonly labelledBy: string;
  }) => ReactNode;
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
function nameControl(control: ReactNode, labelledBy: string): ReactNode {
  if (!isValidElement(control)) return control;
  const existing = control.props as {
    readonly labelKey?: string;
    readonly label?: string;
    readonly labelledBy?: string;
  };
  if (
    existing.labelKey !== undefined ||
    existing.label !== undefined ||
    existing.labelledBy !== undefined
  ) {
    return control;
  }
  return cloneElement(control as ReactElement<Record<string, unknown>>, { labelledBy });
}

export function Field(props: FieldProps): ReactElement {
  const { translate } = useUi();
  const descriptionId = props.descriptionKey === undefined ? undefined : `${props.id}-description`;
  const errorId = props.errorKey === undefined ? undefined : `${props.id}-error`;
  const describedBy =
    [descriptionId, errorId].filter((v): v is string => v !== undefined).join(' ') || undefined;
  return createElement(
    'div',
    { className: cx('ottili-field', props.errorKey !== undefined && 'ottili-field--invalid') },
    createElement(
      'label',
      { className: 'ottili-field__label', htmlFor: props.id, id: `${props.id}-label` },
      translate(props.labelKey),
      props.required === true
        ? createElement(
            'span',
            { className: 'ottili-field__required' },
            ` ${translate('foundation.form.required')}`,
          )
        : null,
    ),
    props.descriptionKey === undefined
      ? null
      : createElement(
          'p',
          { className: 'ottili-field__description', id: descriptionId },
          translate(props.descriptionKey),
        ),
    // The control is named by this field's label, whether or not the caller remembered to say
    // so. Threading `labelledBy` through every call site is a rule that gets followed until the
    // first hurried change, and the control it is forgotten on is announced as "edit text".
    nameControl(
      props.children({
        inputId: props.id,
        describedBy,
        invalid: props.errorKey !== undefined,
        labelledBy: `${props.id}-label`,
        required: props.required === true,
      }),
      `${props.id}-label`,
    ),
    props.errorKey === undefined
      ? null
      : createElement(
          'p',
          { className: 'ottili-field__error', id: errorId, role: 'alert' },
          translate(props.errorKey),
        ),
  );
}

export interface FieldsetProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly id?: string;
}

/**
 * A group of related fields.
 *
 * **Accessibility.** A `<fieldset>` groups the controls it contains into one landmark-free region
 * a screen reader can navigate as a unit. The group's name comes from its `<legend>` — the
 * element browsers expose as the group's label — so the legend is the fieldset's accessible name
 * and not merely a caption above it.
 *
 * The component lives here, next to `Field`, because a fieldset without fields is a box: the
 * two belong to the same module and a product should never have to reach for one of them in a
 * different place. (It was written in `forms/fields.ts`, which the package's export map does not
 * expose — a component nobody can import is a component nobody uses. See the audit.)
 */
export function Fieldset(props: FieldsetProps): ReactElement {
  return createElement('fieldset', {
    className: cx('ottili-fieldset', props.className),
    id: props.id,
    children: props.children,
  });
}

export interface FieldLegendProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly id?: string;
}

/**
 * The legend of a `Fieldset`: the group's accessible name.
 *
 * The first `<legend>` inside a `<fieldset>` is what assistive technology announces for the
 * group, so it must be the first child — a legend after the first control names nothing.
 */
export function FieldLegend(props: FieldLegendProps): ReactElement {
  return createElement('legend', {
    className: cx('ottili-fieldlegend', props.className),
    id: props.id,
    children: props.children,
  });
}

export interface TextInputProps {
  readonly id: string;
  readonly value?: string;
  readonly placeholderKey?: string;
  readonly readOnly?: boolean;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  /** An `aria-label` from the catalogue, for a control that stands alone. */
  readonly labelKey?: string;
  /** Caller data used verbatim — a column name, a file name. Never product copy from Foundation. */
  readonly label?: string;
  /** The id of a visible label. `Field` supplies this; a caller placing its own label may too. */
  readonly labelledBy?: string;
  /**
   * The input type. `password` is in the set because a credential is typed into a field and a
   * plain text field puts it in plain sight — and a Platform that asks for a secret has to be
   * able to offer a masked one without every product hand-rolling an `<input>`.
   */
  readonly type?: 'text' | 'email' | 'search' | 'url' | 'password';
}

/**
 * The naming rule, in one place.
 *
 * A form control has to be named by something: a visible label it points at, or a catalogue key.
 * Neither is a throw, not a warning — axe finds an unnamed input in a browser run, but only after
 * it has already shipped in whatever page nobody ran the lab against.
 */
function controlName(
  component: string,
  translate: (key: string) => string,
  props: { readonly labelKey?: string; readonly label?: string; readonly labelledBy?: string },
): { readonly 'aria-label'?: string; readonly 'aria-labelledby'?: string } {
  if (props.labelledBy !== undefined) return { 'aria-labelledby': props.labelledBy };
  if (props.label !== undefined) return { 'aria-label': props.label };
  if (props.labelKey !== undefined) return { 'aria-label': translate(props.labelKey) };
  throw new AccessibleNameMissing(component);
}

export function TextInput(props: TextInputProps): ReactElement {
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

export function Textarea(props: TextInputProps & { readonly rows?: number }): ReactElement {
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

export interface SelectOption {
  readonly value: string;
  readonly labelKey: string;
  readonly disabled?: boolean;
}

export function Select(props: {
  readonly id: string;
  readonly options: readonly SelectOption[];
  readonly value?: string;
  readonly disabled?: boolean;
  readonly describedBy?: string;
  readonly labelKey?: string;
  /** Caller data used verbatim. Never product copy from Foundation. */
  readonly label?: string;
  readonly labelledBy?: string;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'select',
    {
      id: props.id,
      className: 'ottili-select',
      defaultValue: props.value,
      disabled: props.disabled === true,
      'aria-describedby': props.describedBy,
      ...controlName('Select', translate, props),
    },
    ...props.options.map((option) =>
      createElement(
        'option',
        { key: option.value, value: option.value, disabled: option.disabled === true },
        translate(option.labelKey),
      ),
    ),
  );
}

export function Checkbox(props: {
  readonly id: string;
  /** A message key. Foundation copy is always a key; product copy never enters this package. */
  readonly labelKey?: string;
  /** Caller data used verbatim — a row name, a column name, a file name. Not product copy. */
  readonly label?: string;
  /** Keep the label in the accessibility tree but out of the layout, where a table header already
   *  carries it visually. It is never dropped: a checkbox with no label has no name at all. */
  readonly labelHidden?: boolean;
  readonly checked?: boolean;
  readonly indeterminate?: boolean;
  readonly disabled?: boolean;
  /** WCAG 2.2 SC 2.5.5 target size. `sm` keeps the native control; anything else (the default)
   *  applies the `--lg` token the stylesheet measures at 24×24 so a touch user can hit the box. */
  readonly size?: ControlSize;
}): ReactElement {
  const { translate } = useUi();
  const text =
    props.label ?? (props.labelKey === undefined ? undefined : translate(props.labelKey));
  if (text === undefined) throw new AccessibleNameMissing('Checkbox');
  /** WCAG 2.2 SC 2.5.5: a checkbox must expose a 24×24 target. The `--lg` class is the token the
   *  stylesheet measures; without it the control stays at its native 16×16 and a touch user
   *  cannot reliably hit the box. Defaulted to `lg` because a checkbox is almost always a touch
   *  target in an enterprise UI. */
  const controlClass = props.size === 'sm' ? undefined : 'ottili-checkbox__control--lg';
  return createElement(
    'span',
    { className: 'ottili-checkbox' },
    createElement('input', {
      id: props.id,
      type: 'checkbox',
      className: controlClass,
      defaultChecked: props.checked === true,
      disabled: props.disabled === true,
      // A tri-state checkbox is `aria-checked="mixed"`; the DOM `indeterminate` property is not
      // serialisable, so the behaviour layer sets it from this attribute after hydration.
      'aria-checked':
        props.indeterminate === true ? 'mixed' : props.checked === true ? 'true' : 'false',
      'data-ottili-indeterminate': props.indeterminate === true ? 'true' : undefined,
    }),
    createElement(
      'label',
      {
        htmlFor: props.id,
        className: props.labelHidden === true ? 'ottili-visually-hidden' : undefined,
      },
      text,
    ),
  );
}

export function Switch(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly checked?: boolean;
  readonly disabled?: boolean;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'span',
    { className: 'ottili-switch' },
    createElement('button', {
      id: props.id,
      type: 'button',
      role: 'switch',
      className: 'ottili-switch__control',
      'aria-checked': props.checked === true ? 'true' : 'false',
      'aria-label': translate(props.labelKey),
      disabled: props.disabled === true,
      'data-ottili-behaviour': 'switch',
    }),
    createElement(
      'label',
      { htmlFor: props.id, className: 'ottili-switch__label' },
      translate(props.labelKey),
    ),
  );
}

export function RadioGroup(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly options: readonly SelectOption[];
  readonly value?: string;
  /** Makes the group controlled: `value` is then the checked option and changes report here. */
  readonly onValueChange?: (value: string) => void;
}): ReactElement {
  const { translate } = useUi();
  const controlled = props.onValueChange !== undefined;
  return createElement(
    'div',
    {
      role: 'radiogroup',
      'aria-label': translate(props.labelKey),
      className: 'ottili-radio-group',
      'data-ottili-behaviour': 'roving',
    },
    ...props.options.map((option, index) =>
      createElement(
        'span',
        { key: option.value, className: 'ottili-radio' },
        createElement('input', {
          type: 'radio',
          id: `${props.id}-${option.value}`,
          name: props.id,
          ...(controlled
            ? {
                checked: props.value === option.value,
                onChange: () => props.onValueChange?.(option.value),
              }
            : { defaultChecked: props.value === undefined ? index === 0 : props.value === option.value }),
          disabled: option.disabled === true,
        }),
        createElement(
          'label',
          { htmlFor: `${props.id}-${option.value}` },
          translate(option.labelKey),
        ),
      ),
    ),
  );
}

export type StatusName =
  | 'healthy'
  | 'warning'
  | 'critical'
  | 'informative'
  | 'neutral'
  | 'disabled'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'overdue'
  | 'draft'
  | 'paused'
  | 'running'
  | 'queued'
  | 'scheduled'
  | 'cancelled'
  | 'succeeded'
  | 'failed';

/**
 * A status pill.
 *
 * The status word is rendered as text, always. A pill that communicated only through colour
 * would fail the same rule the chart palette is built around, and would say nothing at all in
 * the terminal renderer or to a screen reader.
 */
export function StatusPill(props: {
  readonly status: StatusName;
  /**
   * A domain label in place of the status word ("Proposal" on an informative pill). The status
   * still picks the family; the label must say the same thing the colour says.
   */
  readonly label?: ReactNode;
}): ReactElement {
  const { theme, translate } = useUi();
  const intent = theme.status[props.status] ?? 'neutral';
  return createElement(
    'span',
    {
      className: cx('ottili-status', `ottili-status--${intent}`),
      'data-status': props.status,
    },
    createElement('span', { className: 'ottili-status__dot', 'aria-hidden': 'true' }),
    props.label ?? translate(`foundation.status.${props.status}`),
  );
}

export function Badge(props: {
  readonly children: ReactNode;
  readonly intent?: Intent;
}): ReactElement {
  return createElement(
    'span',
    { className: cx('ottili-badge', `ottili-badge--${props.intent ?? 'neutral'}`) },
    props.children,
  );
}

export function Chip(props: {
  readonly children: ReactNode;
  readonly removeLabelKey?: string;
  readonly action?: string;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'span',
    { className: 'ottili-chip' },
    createElement('span', { className: 'ottili-chip__label' }, props.children),
    props.removeLabelKey === undefined
      ? null
      : createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-chip__remove',
            'aria-label': translate(props.removeLabelKey),
            'data-ottili-action': props.action,
          },
          createElement(Glyph, { name: 'cross' }),
        ),
  );
}

/**
 * A progress bar.
 *
 * Indeterminate progress omits `aria-valuenow` rather than sending zero. A screen reader that is
 * told "0 percent" repeats it, and a person waiting on an upload hears that it has not started
 * when in fact nobody knows how far it is.
 */
export function Progress(props: {
  readonly labelKey: string;
  readonly value?: number;
  readonly max?: number;
}): ReactElement {
  const { translate } = useUi();
  const indeterminate = props.value === undefined;
  return createElement(
    'div',
    {
      className: cx('ottili-progress', indeterminate && 'ottili-progress--indeterminate'),
      role: 'progressbar',
      'aria-label': translate(props.labelKey),
      'aria-valuemin': 0,
      'aria-valuemax': props.max ?? 100,
      'aria-valuenow': indeterminate ? undefined : props.value,
    },
    createElement('div', {
      className: 'ottili-progress__fill',
      style: indeterminate
        ? undefined
        : { inlineSize: `${Math.round(((props.value ?? 0) / (props.max ?? 100)) * 100)}%` },
    }),
  );
}

/**
 * A skeleton placeholder.
 *
 * `aria-hidden` and no role: a skeleton is a shape standing in for content that has not arrived,
 * and announcing a dozen of them is noise. The loading state itself is announced once, by the
 * state panel, in a live region.
 */
export function Skeleton(props: {
  readonly lines?: number;
  readonly variant?: 'text' | 'card' | 'chart' | 'row';
}): ReactElement {
  const lines = props.lines ?? 3;
  return createElement(
    'div',
    {
      className: cx('ottili-skeleton', `ottili-skeleton--${props.variant ?? 'text'}`),
      'aria-hidden': 'true',
    },
    ...Array.from({ length: lines }, (_unused, index) =>
      createElement('span', { key: index, className: 'ottili-skeleton__line' }),
    ),
  );
}

export function Avatar(props: { readonly name: string; readonly initials?: string; readonly src?: string }): ReactElement {
  const initials = props.initials ?? initialsOf(props.name);
  return createElement(
    'span',
    { className: cx('ottili-avatar', props.src !== undefined && 'ottili-avatar--image'), title: props.name },
    props.src === undefined
      ? createElement('span', { 'aria-hidden': 'true' }, initials)
      : createElement('img', { className: 'ottili-avatar__image', src: props.src, alt: '' }),
    createElement('span', { className: 'ottili-visually-hidden' }, props.name),
  );
}

export { classNames } from './classnames.js';

// ------------------------------------------------------------------------ primitives family
//
// The primitives message is organized into themed modules under `./primitives/*` and re-exported
// here so consumers keep a single import surface. Named exports only (the repo's rule): every
// file below is re-exported by name, never `export *`.

export type {
  BorderToken,
  BoxProps,
  DividerProps,
  GridColumns,
  GridProps,
  InlineProps,
  RadiusToken,
  ScrollAreaProps,
  SpaceToken,
  SplitRatio,
  SplitViewProps,
  StackProps,
  SurfaceToken,
} from './primitives/layout.js';
export { Box, Divider, Grid, Inline, ScrollArea, SplitView, Stack } from './primitives/layout.js';

export type { FocusRingProps, PortalProps, VisuallyHiddenProps } from './primitives/utility.js';
export { FocusRing, Portal, VisuallyHidden } from './primitives/utility.js';

export type { CardProps, CardTone, CardHeaderProps, SpinnerProps } from './primitives/display.js';
export { Card, CardHeader, Spinner } from './primitives/display.js';

export type { ComboboxOption, ComboboxProps } from './primitives/combobox.js';
export { Combobox } from './primitives/combobox.js';
export type { AlertProps, AlertTone } from './primitives/feedback.js';
export { Alert } from './primitives/feedback.js';

export type { IconName, IconProps } from './primitives/display.js';
export { Icon } from './primitives/display.js';

export type { LinkProps, LinkVariant } from './primitives/interactive.js';
export { Link } from './primitives/interactive.js';

export type { ClusterProps } from './primitives/layout.js';
export { Cluster } from './primitives/layout.js';

export type {
  FocusScopeProps,
  KbdProps,
} from './primitives/utility.js';
export { FocusScope, Kbd } from './primitives/utility.js';

export type {
  TextProps,
  TextSize,
  TextTone,
  TextWeight,
  TagProps,
} from './primitives/typography.js';
export { Text, Tag } from './primitives/typography.js';
export { useFocusTrap } from './primitives/utility.js';

export type {
  TooltipPlacement,
  TooltipProps,
  TooltipIntent,
  TooltipPanelProps,
} from './primitives/overlays.js';
export { Tooltip, TooltipPanel } from './primitives/overlays.js';

