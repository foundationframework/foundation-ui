'use client';
// @ottili/foundation-ui — subpath "./forms/error-summary"
//
// Top-of-form error summary with focus management.
//
// The summary is a live region that lists every field with an error and, when the user
// activates an entry, moves focus to that field's control. It is the "fix the highlighted
// fields" message the catalogue already ships (`foundation.form.form_invalid`) given a body.
// SSR-safe: no window/document at import time, no module-load side effects.

import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useUi } from '../theme.js';
import { classNames as cx } from '../classnames.js';

export interface ErrorSummaryItem {
  readonly name: string;
  readonly label: string;
  readonly message: string;
  /** The DOM id of the field's control, when known. */
  readonly controlId?: string;
}

export interface FormErrorSummaryProps {
  readonly errors: readonly ErrorSummaryItem[];
  /** Called when the user activates an entry; the component focuses the field itself too. */
  readonly onActivate?: (name: string) => void;
  readonly className?: string;
  readonly children?: ReactNode;
}

/**
 * Move focus to the first focusable element inside the named field, if any.
 *
 * The summary cannot know the control's id, so it asks the DOM for the field by its
 * `data-ottili-field` marker and lands focus on the first focusable descendant. When the
 * product passes `controlId` the summary uses it directly and skips the walk.
 */
function focusField(name: string, explicitId?: string): void {
  if (typeof document === 'undefined') return;
  if (explicitId !== undefined) {
    const byId = document.getElementById(explicitId);
    if (byId !== null) {
      (byId as HTMLElement).focus?.();
      return;
    }
  }
  const field = document.querySelector<HTMLElement>(`[data-ottili-field="${CSS.escape(name)}"]`);
  if (field === null) return;
  const focusable = field.querySelector<HTMLElement>(
    'input, select, textarea, button, [tabindex]:not([tabindex="-1"])',
  );
  (focusable ?? field).focus?.();
}

/**
 * Error summary — the body of `foundation.form.form_invalid`.
 *
 * Renders nothing when there are no errors (the empty state is the absence of the summary,
 * which is what "no errors" looks like). When there are errors it is a `role="alert"` live
 * region so a screen reader announces it after the last field was left invalid.
 */
export function FormErrorSummary(props: FormErrorSummaryProps): ReactElement | null {
  const { translate } = useUi();
  const [active, setActive] = useState<string | undefined>(undefined);
  const items = useMemo(
    () => props.errors.filter((e) => e.message !== '' && e.message !== undefined),
    [props.errors],
  );

  useEffect(() => {
    if (items.length > 0) setActive(items[0]?.name);
  }, [items]);

  if (items.length === 0) return null;

  const activate = (item: ErrorSummaryItem): void => {
    setActive(item.name);
    focusField(item.name, item.controlId);
    props.onActivate?.(item.name);
  };

  return createElement(
    'section',
    {
      className: cx('ottili-error-summary', props.className),
      role: 'alert',
      'aria-live': 'polite',
      'aria-labelledby': 'ottili-error-summary__title',
    },
    [
      createElement('h2', {
        id: 'ottili-error-summary__title',
        className: 'ottili-error-summary__title',
        children: translate('foundation.form.form_invalid'),
      }),
      createElement('ol', {
        className: 'ottili-error-summary__list',
        children: items.map((item) =>
          createElement('li', {
            key: item.name,
            className: cx(
              'ottili-error-summary__item',
              active === item.name && 'ottili-error-summary__item--active',
            ),
            children: createElement('button', {
              type: 'button',
              className: 'ottili-error-summary__button',
              onClick: () => activate(item),
              children: [
                createElement('span', {
                  className: 'ottili-error-summary__label',
                  children: item.label,
                }),
                createElement('span', {
                  className: 'ottili-error-summary__message',
                  children: item.message,
                }),
              ],
            }),
          }),
        ),
      }),
      props.children ?? null,
    ],
  );
}

/**
 * Hook: derive the error-summary items from a `FieldErrors` map and a label map.
 *
 * The summary needs a *label* per field (not just the name) to be useful, so the product
 * supplies one; when a field has no label the name is used as a last resort.
 */
export function useErrorSummaryFocus(
  errors: Readonly<Record<string, string | undefined>>,
  labels: Readonly<Record<string, string>>,
): ErrorSummaryItem[] {
  return useMemo(
    () =>
      Object.keys(errors)
        .filter((name) => errors[name] !== undefined && errors[name] !== '')
        .map((name) => ({
          name,
          label: labels[name] ?? name,
          message: errors[name] as string,
        })),
    [errors, labels],
  );
}
