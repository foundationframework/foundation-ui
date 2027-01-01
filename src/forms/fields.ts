'use client';
// @ottili/foundation-ui — subpath "./forms/fields"
//
// v2 form primitives: Field/Label/Hint/Error wiring, the text-like inputs, the toggles, the
// field array and the money input. Each component is a thin renderer over DOM semantics plus
// the i18n runtime; masking, formatting and validation logic live in `masks.ts` /
// `validation.ts` and are wired in by the product through props. SSR-safe: no window/document
// at import time, no module-load side effects.
//
// Contract: packages/foundation-ui/src/forms/docs/CONTRACT.md §2, §5.1–5.2, §5.6.

import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react';
import { useId as useReactId } from 'react';
import { classNames as cx } from '../classnames.js';
import { useUi } from '../theme.js';
import { MIN_TARGET_CSS } from '../primitives/a11y.js';
import { maskIban, maskGermanPostcode, maskGermanPhone, maskVatId, unmask } from './masks.js';

// ---------------------------------------------------------------------------
// Field parts — the composition model the product wires.
// ---------------------------------------------------------------------------

export interface FieldProps {
  readonly name: string;
  readonly className?: string;
  readonly children?: ReactNode;
  /** `aria-describedby` is wired to the hint; `aria-errormessage` to the error. */
  readonly id?: string;
}

export function Field(props: FieldProps): ReactElement {
  return createElement('div', {
    className: cx('ottili-field', props.className),
    'data-ottili-field': props.name,
    id: props.id,
    children: props.children,
  });
}

export interface LabelProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly id?: string;
  readonly required?: boolean;
  readonly error?: boolean;
}

export function Label(props: LabelProps): ReactElement {
  const { translate } = useUi();
  return createElement('label', {
    className: cx(
      'ottili-label',
      props.error && 'ottili-label--error',
      props.className,
    ),
    id: props.id,
    'data-ottili-label': 'true',
    children: [
      props.children,
      props.required
        ? createElement('span', {
            'aria-hidden': 'true',
            className: 'ottili-label__required',
            children: ` ${translate('foundation.form.required')}`,
          })
        : null,
    ],
  });
}

export interface HintProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly id?: string;
}

export function Hint(props: HintProps): ReactElement {
  return createElement('p', {
    className: cx('ottili-hint', props.className),
    id: props.id,
    'data-ottili-hint': 'true',
    children: props.children,
  });
}

export interface ErrorProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly id?: string;
  readonly live?: boolean;
}

export function Error(props: ErrorProps): ReactElement {
  if (props.children === undefined || props.children === null || props.children === '') {
    return createElement('span', { 'aria-hidden': 'true', style: { display: 'none' } });
  }
  return createElement('span', {
    className: cx('ottili-error', props.className),
    id: props.id,
    role: props.live !== false ? 'alert' : undefined,
    'data-ottili-error': 'true',
    children: props.children,
  });
}

/**
 * The fieldset and its legend live in `../primitives.ts`, next to `Field`.
 *
 * They were written here, and this module is not on the package's public surface: the export map
 * points `./forms` at `../forms.ts`, so nothing a product imports could reach them. One
 * implementation, publicly reachable, is the point — so this module re-exports the public ones
 * rather than keeping a second copy.
 */
export { Fieldset, FieldLegend } from '../primitives.js';
export type { FieldsetProps, FieldLegendProps } from '../primitives.js';

// ---------------------------------------------------------------------------
// Text-like inputs
// ---------------------------------------------------------------------------

export interface TextInputProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly labelKey?: string;
  readonly hintKey?: string;
  readonly errorKey?: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly 'aria-invalid'?: boolean;
  readonly 'aria-describedby'?: string;
  readonly 'aria-errormessage'?: string;
  readonly className?: string;
  readonly inputClassName?: string;
  readonly onChange?: (value: string) => void;
  readonly onSubmit?: (value: string) => void;
  readonly onBlur?: (value: string) => void;
  readonly inputRef?: Ref<HTMLInputElement>;
  readonly 'data-ottili-field'?: string;
}

export function TextInput(props: TextInputProps): ReactElement {
  const { translate } = useUi();
  const [value, setValue] = useState<string>(props.value ?? props.defaultValue ?? '');
  const inputId = props.id ?? useReactId();
  const errorId = `${inputId}-error`;
  const hintId = props.hintKey ? `${inputId}-hint` : undefined;

  useEffect(() => {
    if (props.value !== undefined) setValue(props.value);
  }, [props.value]);

  const change = (e: ChangeEvent<HTMLInputElement>): void => {
    setValue(e.target.value);
    props.onChange?.(e.target.value);
  };

  const submit = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      props.onSubmit?.(value);
    }
  };

  const blur = (e: FocusEvent<HTMLInputElement>): void => {
    props.onBlur?.(e.target.value);
  };

  const describedby = useMemo(
    () => [hintId, props['aria-describedby']].filter(Boolean).join(' ') || undefined,
    [hintId, props['aria-describedby']],
  );

  return createElement('div', {
    className: cx('ottili-field-input', props.className),
    children: [
      createElement('input', {
        id: inputId,
        type: 'text',
        className: cx('ottili-input', props.inputClassName),
        value,
        placeholder: props.placeholder ?? translate('foundation.form.search'),
        disabled: props.disabled,
        readOnly: props.readOnly,
        required: props.required,
        'aria-invalid': props['aria-invalid'] ?? (props.errorKey ? true : undefined),
        'aria-describedby': describedby,
        'aria-errormessage': props['aria-errormessage'] ?? (props.errorKey ? errorId : undefined),
        'data-ottili-field': props['data-ottili-field'],
        onChange: change,
        onKeyDown: submit,
        onBlur: blur,
        ref: props.inputRef,
      }),
      props.errorKey
        ? createElement(Error, { id: errorId, children: translate(props.errorKey) })
        : null,
      props.hintKey
        ? createElement(Hint, { id: hintId, children: translate(props.hintKey) })
        : null,
    ],
  });
}

export interface TextareaProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  readonly labelKey?: string;
  readonly hintKey?: string;
  readonly errorKey?: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly rows?: number;
  readonly className?: string;
  readonly inputClassName?: string;
  readonly onChange?: (value: string) => void;
  readonly onSubmit?: (value: string) => void;
  readonly onBlur?: (value: string) => void;
  readonly inputRef?: Ref<HTMLTextAreaElement>;
}

export function Textarea(props: TextareaProps): ReactElement {
  const { translate } = useUi();
  const [value, setValue] = useState<string>(props.value ?? props.defaultValue ?? '');
  const inputId = props.id ?? useReactId();
  const errorId = `${inputId}-error`;
  const hintId = props.hintKey ? `${inputId}-hint` : undefined;

  useEffect(() => {
    if (props.value !== undefined) setValue(props.value);
  }, [props.value]);

  const change = (e: ChangeEvent<HTMLTextAreaElement>): void => {
    setValue(e.target.value);
    props.onChange?.(e.target.value);
  };

  const submit = (e: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      props.onSubmit?.(value);
    }
  };

  const blur = (e: FocusEvent<HTMLTextAreaElement>): void => {
    props.onBlur?.(e.target.value);
  };

  const describedby = useMemo(
    () => [hintId, props['aria-describedby']].filter(Boolean).join(' ') || undefined,
    [hintId, props['aria-describedby']],
  );

  return createElement('div', {
    className: cx('ottili-field-input', props.className),
    children: [
      createElement('textarea', {
        id: inputId,
        className: cx('ottili-input ottili-textarea', props.inputClassName),
        value,
        placeholder: props.placeholder ?? translate('foundation.form.field'),
        disabled: props.disabled,
        readOnly: props.readOnly,
        required: props.required,
        rows: props.rows ?? 4,
        'aria-invalid': props['aria-invalid'] ?? (props.errorKey ? true : undefined),
        'aria-describedby': describedby,
        'aria-errormessage': props['aria-errormessage'] ?? (props.errorKey ? errorId : undefined),
        onChange: change,
        onKeyDown: submit,
        onBlur: blur,
        ref: props.inputRef,
      }),
      props.errorKey
        ? createElement(Error, { id: errorId, children: translate(props.errorKey) })
        : null,
      props.hintKey
        ? createElement(Hint, { id: hintId, children: translate(props.hintKey) })
        : null,
    ],
  });
}
