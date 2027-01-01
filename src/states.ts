'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./states"
//
// Chapter 36's state family, rendered.
//
// One component covers all sixteen states, because the alternative — an `EmptyState`, an
// `ErrorState` and a `PermissionState`, each written when someone needed it — is how a product
// ends up with three of them and a blank screen for the other thirteen. `StatePanel` takes a
// `FeatureState` and cannot fail to have a rendering for it: the union is closed and the
// presentation lookup is total.

import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import type { FeatureState } from '@ottili/foundation-contracts/renderer';
import { presentState, resolveState } from '@ottili/foundation-design/states';
import { Button, classNames as cx, Heading } from './primitives.js';
import { Icon } from './icons.js';
import { useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/states' as const;

export interface StatePanelProps {
  readonly state: FeatureState;
  /** Shown instead of the panel when the state is `ready`. */
  readonly children?: ReactNode;
  readonly compact?: boolean;
}

/**
 * The node a state change is announced through.
 *
 * A live region only announces a *change to its contents*. A region that is mounted in the same
 * commit that fills it — which is what `loading ? <div role="status">Loading</div> : null` does —
 * is announced by nothing in NVDA, JAWS or VoiceOver: the assistive technology is not watching a
 * region that did not exist a moment ago, and by the time the region is in the tree its text has
 * been there since birth. The markup looks correct, axe has no rule for it, and the announcement
 * is simply never made. This is the WCAG 4.1.3 Status Messages (AA) failure the whole async
 * surface of this library had, and it is invisible to a conformance sweep for the second reason
 * below: the Lab never renders a component in a non-ready state, so the markup is on no audited
 * page at all.
 *
 * So the region is rendered in *every* state and only its text varies. `role="status"` is kept
 * constant rather than flipping to `role="alert"` for the assertive states, because the role
 * changing under a node is a second thing to get right and `status` + an explicit `aria-live` is
 * the same thing by construction: `alert` is defined as `status` with `aria-live="assertive"` and
 * `aria-atomic="true"`. Holding the role steady means the assistive technology has one live
 * region registered from first paint, and the transition is a text change inside it.
 *
 * This is the pattern `Kanban` and the workbook already use, and it is why those two announce
 * and the rest of the library did not.
 */
function StateAnnouncer(props: {
  readonly announce: 'off' | 'polite' | 'assertive';
  readonly message: string;
}): ReactElement {
  return createElement(
    'div',
    {
      className: 'ottili-visually-hidden',
      role: 'status',
      'aria-live': props.announce,
      'aria-atomic': 'true',
    },
    props.message,
  );
}

/**
 * Render a state, or the content when there is nothing to say.
 *
 * The live region is on the panel and carries the announcement level the presentation chose.
 * Putting it here rather than at the page root is deliberate: a page-level live region
 * re-announces on every unrelated update, which trains people to ignore it.
 */
export function StatePanel(props: StatePanelProps): ReactElement | null {
  const { translate } = useUi();
  const presentation = presentState(props.state);
  const ready = props.state.state === 'ready';
  // Present in every state, empty in `ready` — see StateAnnouncer.
  const announcer = createElement(StateAnnouncer, {
    announce: presentation.announce,
    message: ready ? '' : translate(presentation.titleKey),
  });
  if (ready) return createElement(Fragment, null, announcer, props.children ?? null);

  return createElement(
    Fragment,
    null,
    announcer,
    createElement(
      'div',
      {
        className: cx(
          'ottili-state',
          `ottili-state--${presentation.intent}`,
          props.compact === true && 'ottili-state--compact',
        ),
        'data-ottili-state': presentation.state,
      },
      createElement(
        'span',
        {
          className: 'ottili-state__icon',
          'data-icon': presentation.icon,
          'aria-hidden': 'true',
        },
        createElement(Icon, { name: presentation.icon, size: 20 }),
      ),
      createElement(
        Heading,
        { className: 'ottili-state__title' },
        translate(presentation.titleKey),
      ),
      createElement('p', { className: 'ottili-state__body' }, translate(presentation.bodyKey)),
      (presentation.safeDetail !== null)
        ? createElement('p', { className: 'ottili-state__detail'}, translate(presentation.safeDetail))
        : presentation.detail === null
        ? null
        : createElement(
            'p',
            { className: 'ottili-state__detail' },
            createElement('code', null, presentation.detail),
          ),
      presentation.action === null
        ? null
        : createElement(
            'div',
            { className: 'ottili-state__actions' },
            createElement(Button, {
              variant: presentation.intent === 'danger' ? 'primary' : 'secondary',
              labelKey: `foundation.action.${presentation.action}`,
              action: presentation.action,
            }),
          ),
    ),
  );
}

export interface StateBoundaryProps {
  /** Every state that currently applies. The most restrictive one is rendered. */
  readonly states: readonly FeatureState[];
  readonly children?: ReactNode;
  readonly compact?: boolean;
}

/**
 * The state a surface should show when several are true at once.
 *
 * Callers pass everything they know and let the precedence table decide. The alternative — a
 * chain of `if (denied) … else if (offline) …` written per surface — is where the ordering
 * quietly differs between two pages, and a person who lacks permission is told to check their
 * connection.
 */
export function StateBoundary(props: StateBoundaryProps): ReactElement | null {
  const resolved = resolveState(props.states);
  return createElement(
    StatePanel,
    { state: resolved, compact: props.compact === true },
    props.children,
  );
}

/** A loading skeleton that preserves the layout it stands in for, as image download-30 shows. */
export function LoadingLayout(props: {
  readonly labelKey: string;
  readonly percent?: number;
  readonly children: ReactNode;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    { className: 'ottili-loading-layout', 'data-ottili-state': 'loading' },
    createElement(
      'div',
      { className: 'ottili-loading-layout__banner', role: 'status', 'aria-live': 'polite' },
      createElement('span', null, translate(props.labelKey)),
      props.percent === undefined
        ? null
        : createElement(
            'span',
            { className: 'ottili-loading-layout__percent' },
            `${props.percent}%`,
          ),
    ),
    createElement(
      'div',
      { className: 'ottili-loading-layout__body', 'aria-hidden': 'true' },
      props.children,
    ),
  );
}

export interface FeatureStateViewProps {
  readonly state: FeatureState;
  /**
   * Rendered instead of the panel when the state is `ready`, and under the read-only notice when
   * the state is `read_only` (a read-only surface still shows its content — only writes are
   * blocked). For every other state the panel replaces the children entirely.
   */
  readonly children?: ReactNode;
  /** Bound to the retry/reload action of the states that can be retried. */
  readonly onRetry?: () => void;
  /** Bound to the upgrade action of `entitlement_locked`. */
  readonly onUpgrade?: () => void;
  /** Bound to the request-access action of `permission_denied`. */
  readonly onRequestAccess?: () => void;
  /** Bound to the reconnect action of `offline` (and `degraded` when the browser is offline). */
  readonly onConnect?: () => void;
  /** A support reference quoted to a service desk; never the raw error. */
  readonly supportId?: string;
  /** Renders the panel as a compact inline strip instead of a full-height panel. */
  readonly compact?: boolean;
  /**
   * Copy overrides, supplied by the product. The catalogue value is the default; these win so a
   * surface can keep its own wording without giving up the catalogue-driven default.
   */
  readonly title?: ReactNode;
  readonly description?: ReactNode;
}

/**
 * Which recovery action a state may offer.
 *
 * This is the switch that keeps the state catalogue honest. `presentState` in
 * `@ottili/foundation-design/states` already computes a distinct presentation (icon, intent,
 * copy, `action`) for every one of the sixteen states — this switch is a second, independent
 * path that decides whether a real `onClick` handler exists for that action. Because it matches
 * on `state.state` without a catch-all, a state added later to the `FeatureState` union fails to
 * typecheck here (`state.state` narrows to `never`) the same way `messageFor` in
 * `foundation-notifications/src/adapter.ts` refuses to compile — a silent blank render cannot
 * happen because the compiler stops the build first.
 */
function recoveryAction(
  state: FeatureState,
  handlers: {
    readonly onRetry?: (() => void) | undefined;
    readonly onUpgrade?: (() => void) | undefined;
    readonly onRequestAccess?: (() => void) | undefined;
    readonly onConnect?: (() => void) | undefined;
  },
): (() => void) | null {
  switch (state.state) {
    case 'ready':
    case 'loading':
      // A loading state is transient and a ready state renders its content; neither offers a
      // recovery action of its own.
      return null;
    case 'empty':
      // Nothing to retry: the create-first action is an affordance the surface owns, not a
      // recovery action this component can bind.
      return null;
    case 'partial':
    case 'stale':
    case 'degraded':
    case 'contract_mismatch':
    case 'conflict':
    case 'failed':
      return handlers.onRetry ?? null;
    case 'offline':
      return handlers.onConnect ?? null;
    case 'permission_denied':
      return handlers.onRequestAccess ?? null;
    case 'entitlement_locked':
      return handlers.onUpgrade ?? null;
    case 'approval_pending':
    case 'rate_limited':
    case 'maintenance':
      // Waiting is the correct action and it has no button — the panel says to wait.
      return null;
    case 'read_only':
      // Renders its children (with a notice) rather than a panel; handled in `FeatureStateView`.
      return null;
    default: {
      // Exhaustive per FeatureState today; a state the catalogue adds later becomes a compile
      // error above (state.state narrows to `never`) rather than a silently swallowed case here.
      const exhaustive: never = state;
      void exhaustive;
      return null;
    }
  }
}

/**
 * One component that answers "why can't I use this?" for every FeatureState.
 *
 * Ported from v1's `states/FeatureStateView.tsx` (SoT §14.16, §47.7). v1's version switched
 * over its own eight-state union (`available`, `read_only`, `missing_permission`, …); this v2
 * port is adapted to this repo's sixteen-state `FeatureState` (ready, loading, empty, partial,
 * stale, offline, permission_denied, entitlement_locked, approval_pending, rate_limited,
 * maintenance, degraded, contract_mismatch, conflict, read_only, failed) and reuses the shared
 * presentation in `@ottili/foundation-design/states` for a distinct, correct visual treatment
 * per state, so a permission denial and an empty list never look the same. The recovery action
 * (if any) is bound through `recoveryAction` above, which is the exhaustive switch the "state
 * added later must fail to compile" rule lives in.
 *
 * v1: `children` and the read-only notice render for `read_only`; every blocking state pasted a
 * generic panel. This port keeps both behaviours and adds `onRequestAccess` for the
 * `permission_denied` state, which v1 had folded into a single description with no call to act.
 */
export function FeatureStateView(props: FeatureStateViewProps): ReactElement | null {
  const { translate } = useUi();
  const ready = props.state.state === 'ready';
  const presentation = presentState(props.state);
  // Same announcer as StatePanel, and for the same reason: this is the component ErrorState,
  // EmptyState, LockedState, PermissionState and every data surface's error branch render
  // through, so a region mounted with its text took the whole library's failure announcements
  // with it. Present in every state, empty in `ready` — see StateAnnouncer.
  const announcer = createElement(StateAnnouncer, {
    announce: presentation.announce,
    message: ready ? '' : translate(presentation.titleKey),
  });
  if (ready) return createElement(Fragment, null, announcer, props.children ?? null);

  // A read-only surface still renders its content; only writes are blocked. The notice is a
  // polite live region so a screen reader hears it without being interrupted.
  if (props.state.state === 'read_only') {
    return createElement(
      Fragment,
      null,
      announcer,
      createElement(
        'div',
        { className: 'ottili-state-readonly', 'data-ottili-state': 'read_only' },
        createElement(
          'p',
          { className: 'ottili-state-readonly__notice' },
          translate(presentation.titleKey),
        ),
        props.children,
      ),
    ) as ReactElement;
  }

  const action = recoveryAction(props.state, {
    onRetry: props.onRetry,
    onUpgrade: props.onUpgrade,
    onRequestAccess: props.onRequestAccess,
    onConnect: props.onConnect,
  });

  return createElement(
    Fragment,
    null,
    announcer,
    createElement(
      'div',
      {
        className: cx(
          'ottili-state',
          `ottili-state--${presentation.intent}`,
          props.compact === true && 'ottili-state--compact',
        ),
        'data-ottili-state': presentation.state,
      },
      createElement(
        'span',
        {
          className: 'ottili-state__icon',
          'data-icon': presentation.icon,
          'aria-hidden': 'true',
        },
        createElement(Icon, { name: presentation.icon, size: 20 }),
      ),
      createElement(
        Heading,
        { className: 'ottili-state__title' },
        props.title ?? translate(presentation.titleKey),
      ),
      createElement(
        'p',
        { className: 'ottili-state__body' },
        props.description ?? translate(presentation.bodyKey),
      ),
      (presentation.safeDetail !== null)
        ? createElement('p', { className: 'ottili-state__detail'}, translate(presentation.safeDetail))
        : presentation.detail === null
        ? null
        : createElement(
            'p',
            { className: 'ottili-state__detail' },
            createElement('code', null, presentation.detail),
          ),
      props.supportId === undefined
        ? null
        : createElement(
            'p',
            { className: 'ottili-state__support' },
            `${translate('foundation.state.support_id')}: `,
            createElement('code', null, props.supportId),
          ),
      action === null
        ? null
        : createElement(
            'div',
            { className: 'ottili-state__actions' },
            createElement(Button, {
              variant: presentation.intent === 'danger' ? 'primary' : 'secondary',
              labelKey: `foundation.action.${presentation.action ?? 'retry'}`,
              action: presentation.action ?? 'retry',
              onClick: action,
            }),
          ),
    ),
  );
}
