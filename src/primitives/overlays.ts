'use client';
// @ottili/foundation-ui — internal module `./primitives/overlays` (re-exported via `./primitives`)
//
// The overlay primitives: Tooltip.
//
// A tooltip is a description, not a target: it appears on hover or focus of its trigger and
// disappears on Escape. The panel is never focusable — Tab skips it — and the trigger keeps
// every handler it arrived with, with `aria-describedby` *appended* rather than replaced.
//
// Presentational only: ARIA + `data-ottili-*` attributes, no state (ADR-0021). The open/close
// behaviour is the caller's: this component only ties the trigger to the panel by id.

import {
  cloneElement,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { classNames as cx } from '../classnames.js';
import { useUi } from '../theme.js';

export type TooltipPlacement = 'top' | 'right' | 'bottom' | 'left';
export type TooltipIntent = 'neutral' | 'informative' | 'success' | 'warning' | 'danger';

export interface TooltipProps {
  /** The id that ties the trigger to the panel. Required. */
  readonly id: string;
  /** A message key for the visible tooltip text. */
  readonly labelKey?: string;
  /** Caller data used verbatim — never product copy from Foundation. */
  readonly text?: ReactNode;
  readonly placement?: TooltipPlacement;
  readonly intent?: TooltipIntent;
  /** A single ReactElement — the trigger. Its props are spread onto the clone. */
  readonly children: ReactElement;
}

/**
 * A tooltip.
 *
 * Renders nothing of its own: it clones the trigger, appending `aria-describedby` and
 * `data-ottili-tooltip` to whatever the trigger already declared, and exposes the panel slot
 * through `data-ottili-tooltip-panel` for the caller (or `./behaviour`) to mount. The trigger
 * keeps every handler it arrived with — a field with a description and a tooltip needs both
 * announced, so the id is appended, never the existing attributes replaced.
 */
export function Tooltip(props: TooltipProps): ReactElement {
  const { translate } = useUi();
  const text = props.text ?? (props.labelKey === undefined ? undefined : translate(props.labelKey));
  const child = isValidElement(props.children) ? props.children : null;
  if (child === null) {
    throw new Error('Tooltip requires a single child element as its trigger');
  }
  const triggerProps = child.props as Record<string, unknown>;
  const describedBy = triggerProps['aria-describedby'];
  const nextDescribedBy = describedBy === undefined
    ? props.id
    : Array.isArray(describedBy)
      ? [...describedBy, props.id].join(' ')
      : `${describedBy} ${props.id}`;
  return cloneElement(child as ReactElement<Record<string, unknown>>, {
    'aria-describedby': nextDescribedBy,
    'data-ottili-tooltip': props.id,
    'data-ottili-tooltip-placement': props.placement ?? 'top',
    'data-ottili-tooltip-intent': props.intent ?? 'neutral',
  }) as ReactElement;
}

/**
 * The panel a tooltip renders into.
 *
 * Not exported from the barrel — it is the caller's markup, wired through `./behaviour` or a
 * product's own open/close logic. It carries `role="tooltip"` so a screen reader announces the
 * description when the trigger's `aria-describedby` points at it.
 */
export interface TooltipPanelProps {
  readonly id: string;
  readonly children?: ReactNode;
  readonly className?: string;
  readonly placement?: TooltipPlacement;
  readonly intent?: TooltipIntent;
}

export function TooltipPanel(props: TooltipPanelProps): ReactElement {
  return createElement('div', {
    id: props.id,
    className: cx(
      'ottili-tooltip',
      `ottili-tooltip--${props.placement ?? 'top'}`,
      `ottili-tooltip--${props.intent ?? 'neutral'}`,
      props.className,
    ),
    role: 'tooltip',
    'data-ottili-tooltip-panel': 'true',
  }, props.children);
}
