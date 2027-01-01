'use client';
// @ottili/foundation-ui — internal module `./primitives/feedback` (re-exported via `./primitives`)
//
// The feedback primitives: Alert, EmptyState.
//
// Both are "state surfaces" — they translate a machine state (an error, an empty result) into
// something a person can act on. They are not product surfaces: they carry no domain copy, only
// a tone, a title, a description and an optional action, all supplied as message keys.
//
// Presentational only: ARIA + `data-ottili-*` attributes, no state (ADR-0021).

import { createElement, type ReactElement, type ReactNode } from 'react';
import { classNames as cx } from '../classnames.js';
import { useUi } from '../theme.js';

export type AlertTone = 'informative' | 'success' | 'warning' | 'danger';

export interface AlertProps {
  readonly tone?: AlertTone;
  /** A message key for the visible title. */
  readonly titleKey?: string;
  /** Caller data used verbatim — never product copy from Foundation. */
  readonly title?: ReactNode;
  /** A message key for the description. */
  readonly descriptionKey?: string;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
  /** A dismiss control. The label is a message key. */
  readonly dismissible?: boolean;
  readonly onDismiss?: () => void;
  readonly dismissLabelKey?: string;
  /** When false the alert is announced only once on mount (role="status"); when true it is
   *  announced on every render (role="alert"). */
  readonly assertive?: boolean;
}

/**
 * An inline alert.
 *
 * A dismissible alert is a live region: announce it once and a screen reader reads the title,
 *  then ignore it until it changes. An assertive alert interrupts — use it for a state that
 *  invalidates what the person is looking at (a save failed). The dismiss button is icon-only
 *  and carries its name from `dismissLabelKey`, defaulting to `foundation.action.dismiss`.
 */
export function Alert(props: AlertProps): ReactElement {
  const { translate } = useUi();
  const title = props.title ?? (props.titleKey === undefined ? undefined : translate(props.titleKey));
  const description =
    props.description ?? (props.descriptionKey === undefined ? undefined : translate(props.descriptionKey));
  const dismissLabel = props.dismissLabelKey ?? 'foundation.action.dismiss';
  return createElement(
    'div',
    {
      className: cx(
        'ottili-alert',
        `ottili-alert--${props.tone ?? 'informative'}`,
        props.className,
      ),
      role: props.assertive === true ? 'alert' : 'status',
      'aria-live': props.assertive === true ? 'assertive' : 'polite',
      'data-ottili-alert': 'true',
    },
    createElement('span', { className: 'ottili-alert__icon', 'aria-hidden': 'true' }),
    createElement(
      'div',
      { className: 'ottili-alert__body' },
      title === undefined ? null : createElement('p', { className: 'ottili-alert__title' }, title),
      description === undefined ? null : createElement('p', { className: 'ottili-alert__description' }, description),
      props.children,
    ),
    props.dismissible === true
      ? createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-alert__dismiss',
            'aria-label': translate(dismissLabel),
            'data-ottili-action': 'alert-dismiss',
            onClick: props.onDismiss,
          },
          createElement('span', { className: 'ottili-glyph', 'aria-hidden': 'true' }, '\u00d7'),
        )
      : null,
  );
}

