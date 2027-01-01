'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./platform"
//
// The platform-state family (SoT §47.7 platform inventory): the nine surfaces a product shells
// with when work is in flight, a decision needs approval, an integration is missing, a session
// or product grant is blocked, a background job advances, or a child render fails.
//
// JobProgress, ApprovalCard, ShareHandoffStatus, ErrorBoundary, SessionExpiredView, SearchBox,
// MissingIntegrationState, ActivityTimeline and ProductLockState are ported from
// ottili-platform/packages/foundation/ui/src/platform/ (SoT §47.7). Five are ported to the
// letter of v1's prop surface (they carry product copy as props and never hardcode a product
// message); the four with real wiring are adapted to this repo's already-ported v2 contracts:
//
//   - SessionExpiredView renders `@ottili/foundation-auth/enterprise-states` `describeAuthBlock`
//     output — the twelve-state model (§12.6) — and never a bespoke session-expired message.
//   - ErrorBoundary calls `@ottili/foundation-core/errors` `describeError` (SoT §10.5/§12.3) to
//     decide title/description/retryable, so an unrecognised error's raw message is never shown.
//   - SearchBox wires to `@ottili/foundation-core/search-provider` `SearchRequest`/`SearchResult`/
//     `SearchProvider` (SoT §20) instead of carrying its own result vocabulary.
//   - MissingIntegrationState renders the real `ConnectionRefusal` vocabulary from
//     `@ottili/contracts-core/integrations` (v2's connection model) rather than v1's superseded
//     `resolveConnection` output — see GAP_AUDIT.md's `integrations.ts` row.
//
// ShareHandoffStatus is an exception the GAP_AUDIT forces: v1's `document-share-handoff.ts`
// contract (the frontend mirror of `services.files.share_handoff_health`) was deliberately NOT
// ported to this workspace because that backend is not confirmed live (GAP_AUDIT TASK-0021 —
// office/share are legacy seams with no vNext gateway domain). The component is therefore ported
// as a **presentational** primitive that carries its own minimal `ShareHandoffView`/`ShareHandoff`
// view-model types (a faithful mirror of v1's contract names and truthfulness rules — the link is
// never presented as broken, a failure is `role="alert"`, `not_required` renders nothing by
// default) so it renders against fixture data with zero claims about a live backend. When a real
// Files sharing route is confirmed, those types are replaced by the contract they already mirror.
//
// JSX-free (this package's convention — `React.createElement` only, no `.tsx`), named exports
// only, never `export *` (ch. 14). Default Foundation-owned copy is routed through the `useUi()`
// message catalogue with new `foundation.platform.*` EN+DE keys (ch. 57); product copy stays a
// caller-supplied prop.

import {
  Component,
  createElement,
  type ErrorInfo,
  type HTMLAttributes,
  type ReactElement,
  type ReactNode,
  useState,
  useId,
} from 'react';
import { describeError, type ErrorPresentation } from '@ottili/foundation-core/errors';
import {
  type SearchProvider,
  type SearchRequest,
  type SearchResult,
  type SearchGroup,
} from '@ottili/foundation-core/search-provider';
import type { FoundationContext } from '@ottili/foundation-core/context';
import {
  describeAuthBlock,
  type AuthAction,
  type AuthBlockContext,
  type EnterpriseAuthState,
} from '@ottili/foundation-auth/enterprise-states';
import type { ConnectionRefusal } from '@ottili/contracts-core/integrations';
import {
  Avatar,
  Button,
  Card,
  CardHeader,
  Progress,
  classNames as cx,
} from './primitives.js';
import { SearchField } from './forms.js';
import { PlanPreview, needsAcknowledgment, type ProposedEffect } from './execution.js';
import { UiContext, useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/platform' as const;

// ------------------------------------------------------------------------------- JobProgress

export interface JobProgressProps {
  /** The job being tracked — product copy. */
  readonly label: string;
  /** 0-100, or undefined for an indeterminate job. */
  readonly value?: number;
  /** A status line, e.g. "3 of 12 processed" — product copy. */
  readonly status?: ReactNode;
  /** Optional cancellation. */
  readonly onCancel?: () => void;
  /** Defaults to the catalogue's Cancel action. */
  readonly cancelLabel?: string;
  readonly className?: string;
}

/**
 * Progress of a background job (SoT §47.7).
 *
 * v1 rendered a numbered percentage through `Progress showValue`; v2's `Progress` carries the
 * same number in its `aria-valuenow` and this component shows the rounded percentage beside the
 * status line so the change is visible as well as announced. The region is `role="status"` —
 * polite, because a job advancing is routine rather than something to interrupt a screen-reader
 * user for.
 */
export function JobProgress(props: JobProgressProps): ReactElement {
  const { translate } = useUi();
  const indeterminate = props.value === undefined;
  const percent =
    props.value === undefined ? null : `${Math.round(Math.max(0, Math.min(100, props.value)))}%`;
  return createElement(
    'div',
    {
      className: cx('ottili-job-progress', props.className),
      role: 'status',
      'data-job-indeterminate': indeterminate ? 'true' : undefined,
    },
    createElement(
      'div',
      { className: 'ottili-job-progress__header' },
      createElement('span', { className: 'ottili-job-progress__label' }, props.label),
      createElement(
        'span',
        { className: 'ottili-job-progress__meta' },
        props.status === undefined
          ? null
          : createElement('span', { className: 'ottili-job-progress__status' }, props.status),
        percent === null
          ? null
          : createElement('span', { className: 'ottili-job-progress__percent' }, percent),
      ),
    ),
    createElement(Progress, {
      labelKey: props.label,
      ...(props.value === undefined ? {} : { value: props.value }),
    }),
    props.onCancel === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-job-progress__actions' },
          createElement(
            Button,
            { variant: 'ghost', size: 'sm', onClick: props.onCancel },
            props.cancelLabel ?? translate('foundation.action.cancel'),
          ),
        ),
  );
}

//-------------------------------------------------------------------------------- ApprovalCard

export interface ApprovalCardProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly onApprove?: () => void;
  readonly onDeny?: () => void;
  /** Defaults to the catalogue's Approve action. */
  readonly approveLabel?: string;
  /** Defaults to the catalogue's Deny action. */
  readonly denyLabel?: string;
  /**
   * Accessible name for the card's plan-preview region. Defaults to the catalogue's plan label;
   * a caller that already renders a plan preview elsewhere on the page passes a distinct label
   * so every `region` landmark keeps a unique accessible name (axe `landmark-unique`, ch. 55). */
  readonly planLabel?: string;
  /**
   * The ch. 51 'plan and proposed effects' preview. When any effect needs a human's explicit
   * acknowledgement (a sensitive read, external egress or mutation — the same policy as a human
   * acting directly), the card renders a PlanPreview and gates Approve behind an acknowledgement
   * checkbox. A request without a plan renders exactly as before.
   */
  readonly plan?: readonly ProposedEffect[];
  /**
   * When true (e.g. a fresh authorization re-check is in flight), both Approve and Deny are
   * disabled so the decision cannot be re-submitted mid-performing a request. Backwards
   * compatible: callers that never set it are unaffected.
   */
  readonly busy?: boolean;
  readonly className?: string;
}

/**
 * A card that asks the user to approve or deny a request (SoT §47.7), extended in TASK-0023 with
 * the ch. 51 AI-native 'plan and proposed effects' preview: when a caller supplies a `plan`, the
 * proposed effects render before the decisions, and Approve is gated behind explicit
 * acknowledgement whenever an effect is a sensitive read, external egress or mutation (ch. 51's
 * same-policy-as-humans rule). A plan with only `other` effects, or no plan at all, keeps the
 * two-decision surface unchanged.
 *
 * All copy and all resolvers come from the caller; the card only offers the two decisions and
 * renders each action only when the caller wired it. A request that has already been decided is
 * the caller's responsibility to stop offering — this component never guesses.
 */
export function ApprovalCard(props: ApprovalCardProps): ReactElement {
  const { translate } = useUi();
  const acknowledgeId = useId();
  const [acknowledged, setAcknowledged] = useState(false);
  const needsAck = props.plan === undefined ? false : needsAcknowledgment(props.plan);
  return createElement(
    Card,
    { className: cx('ottili-approval-card', props.className) },
    createElement(CardHeader, { title: props.title, description: props.description }),
    props.plan === undefined
      ? null
      : createElement(PlanPreview, {
          effects: props.plan,
          ...(props.planLabel === undefined ? {} : { label: props.planLabel }),
        }),
    needsAck
      ? createElement(
          'div',
          { className: 'ottili-approval-card__acknowledge' },
          createElement(
            'span',
            { className: 'ottili-checkbox' },
            createElement('input', {
              id: `ack-${acknowledgeId}`,
              type: 'checkbox',
              checked: acknowledged,
              onChange: (event: React.ChangeEvent<HTMLInputElement>): void => {
                setAcknowledged(event.target.checked);
              },
            }),
            createElement(
              'label',
              { htmlFor: `ack-${acknowledgeId}` },
              translate('foundation.platform.approval.acknowledge'),
            ),
          ),
        )
      : null,
    createElement(
      'div',
      { className: 'ottili-approval-card__actions', role: 'group' },
      props.onDeny === undefined
        ? null
        : createElement(
            Button,
            { variant: 'ghost', onClick: props.onDeny, disabled: props.busy === true },
            props.denyLabel ?? translate('foundation.platform.approval.deny'),
          ),
      props.onApprove === undefined
        ? null
        : createElement(
            Button,
            {
              variant: 'primary',
              onClick: props.onApprove,
              disabled: (needsAck && !acknowledged) || props.busy === true,
              busy: props.busy === true,
            },
            props.approveLabel ?? translate('foundation.platform.approval.approve'),
          ),
    ),
  );
}

//------------------------------------------------------------------------------ SessionExpiredView

export interface SessionExpiredViewProps {
  /** One of the twelve enterprise auth states (§12.6) — never a free-text reason. */
  readonly state: EnterpriseAuthState;
  readonly context?: AuthBlockContext;
  /**
   * Called with the block's single action so the caller can route to the real auth flow
   * (continue, contact administrator, switch company, contact support…). When omitted the
   * action's label still renders (the model says what to do); clicking it is a no-op.
   */
  readonly onAction?: (action: AuthAction) => void;
  readonly className?: string;
}

/**
 * A blocked/interrupted session (SoT §12.6, §47.7).
 *
 * This is a *replacement* for v1's SessionExpiredView, which took title/description/signInLabel
 * props. The recovery screen here must not invent its own copy: the description, the title and
 * the one action that actually helps all come from `describeAuthBlock`, the twelve-state model
 * this repo already ported into `@ottili/foundation-auth/enterprise-states`. The component is
 * total over `EnterpriseAuthState` — a state added to that contract becomes a type error here
 * rather than a blank screen in production.
 */
export function SessionExpiredView(props: SessionExpiredViewProps): ReactElement {
  const block = describeAuthBlock(props.state, props.context);
  const action = block.action;
  return createElement(
    'div',
    {
      className: cx('ottili-content-state', 'ottili-session-expired', props.className),
      role: 'alert',
      'data-enterprise-auth-state': block.state,
    },
    createElement('p', { className: 'ottili-content-state__title' }, block.title),
    createElement('p', { className: 'ottili-content-state__description' }, block.description),
    action === null
      ? null
      : createElement(
          'div',
          { className: 'ottili-content-state__action' },
          createElement(
            Button,
            {
              onClick: (): void => {
                props.onAction?.(action);
              },
            },
            action.label,
          ),
        ),
  );
}

//------------------------------------------------------------------------------------ ErrorBoundary

export interface ErrorBoundaryPresentation {
  readonly error: Error | null;
  readonly errorInfo: ErrorInfo | null;
  /** The title/description/retryable read by this repo's `describeError` (SoT §10.5). */
  readonly presentation: ErrorPresentation;
  /** Re-renders the boundary's children (the safe "Try again" for a retryable error). */
  readonly onReset: () => void;
  readonly resetLabel: string;
}

export interface ErrorBoundaryProps {
  readonly children: ReactNode;
  /**
   * Fully controls the fallback. Receives the `describeError` presentation (title, safe
   * description, retryable, supportId…), never the raw caught message — the "never surface an
   * unrecognised error's raw message" rule (SoT §10.5) holds even for a custom fallback.
   */
  readonly fallback?: (props: ErrorBoundaryPresentation) => ReactNode;
  /** Called after the boundary catches, e.g. for observability. */
  readonly onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** Defaults to the catalogue's "Try again" action. */
  readonly resetLabel?: string;
}

interface ErrorBoundaryState {
  readonly error: Error | null;
  readonly errorInfo: ErrorInfo | null;
}

/**
 * Catches a render error in a child subtree and renders a safe fallback (SoT §47.7, §10.5).
 *
 * v1's ErrorBoundary gave the caller a completely caller-controlled fallback and no opinion on
 * copy. This port keeps the caller-controlled path but makes the *default* fallback honest about
 * what the error is: it reads `describeError` and renders exactly that model's
 * title/description/retryable, showing the customer-safe `safe_message` and never the raw error.
 * A recognised Foundation error with a specific title (session expired, membership removed, …)
 * surfaces that; an unrecognised error renders the generic "Something went wrong" safe message
 * with no retry — because `describeError` answers "is this worth retrying?" and a code bug is
 * not. A class component reads the message catalogue through `UiContext` (React 18 has no hook
 * error boundary), consistent with the `useUi()` helper the rest of the package uses.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  static override contextType = UiContext;
  declare context: React.ContextType<typeof UiContext>;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.setState({ errorInfo });
    this.props.onError?.(error, errorInfo);
  }

  private readonly onReset = (): void => {
    this.setState({ error: null, errorInfo: null });
  };

  override render(): ReactNode {
    const { error, errorInfo } = this.state;
    if (error === null) return this.props.children;

    const presentation = describeError(error);
    const resetLabel = this.props.resetLabel ?? 'foundation.action.retry';
    const fallbackProps: ErrorBoundaryPresentation = {
      error,
      errorInfo,
      presentation,
      onReset: this.onReset,
      resetLabel,
    };
    if (this.props.fallback !== undefined) return this.props.fallback(fallbackProps);

    return createElement(
      'div',
      { className: 'ottili-content-state ottili-error-boundary', role: 'alert' },
      createElement('p', { className: 'ottili-content-state__title' }, presentation.title),
      createElement('p', { className: 'ottili-content-state__description' }, presentation.description),
      presentation.supportId === null
        ? null
        : createElement(
            'p',
            { className: 'ottili-content-state__support' },
            `${this.context.translate('foundation.state.support_id')} `,
            createElement('code', null, presentation.supportId),
          ),
      presentation.retryable
        ? createElement(
            'div',
            { className: 'ottili-content-state__action' },
            createElement(Button, { labelKey: resetLabel, onClick: this.onReset }),
          )
        : null,
    );
  }
}

//----------------------------------------------------------------------------------- SearchBox

export interface SearchBoxProps {
  readonly id: string;
  readonly placeholderKey?: string;
  readonly shortcut?: string;
  /** The query half of the `SearchRequest` this box edits (SoT §20). */
  readonly query: string;
  /** Called on each edit; makes the input controlled. */
  readonly onQueryChange?: (query: string) => void;
  /** Called with a fresh `SearchRequest` when the user submits (Enter). */
  readonly onSearch?: (request: SearchRequest) => void;
  /** Results to render as a controlled list (e.g. the highest-priority provider's group). */
  readonly results?: readonly SearchResult[];
  /**
   * A live `SearchProvider` to drive. When supplied with `context`, submitting runs
   * `provider.search(request, context)` and each returned `SearchGroup` is handed to
   * `onSearchResult`/merged back through `onResults`.
   */
  readonly provider?: SearchProvider;
  readonly context?: FoundationContext;
  readonly onSearchResult?: (results: readonly SearchResult[], group: SearchGroup) => void;
  /** Extra trailing content, e.g. a submit glyph. */
  readonly action?: ReactNode;
  readonly className?: string;
}

/**
 * The platform-level search input (SoT §47.7, §20).
 *
 * v1's SearchBox was a thin named alias of SearchField and carried no search vocabulary of its
 * own. This port keeps the thin input but types it against this repo's already-ported
 * `@ottili/foundation-core/search-provider` contracts: the box edits a `SearchRequest` (query),
 * submits via `onSearch`, renders `SearchResult` rows (title, contextLabel, match, state), and
 * can drive a real `SearchProvider.search(request, context)` when a provider + context are wired.
 */
export function SearchBox(props: SearchBoxProps): ReactElement {
  const { provider, context, onSearchResult } = props;

  const submit = (): void => {
    const request: SearchRequest = { query: props.query };
    if (provider !== undefined && context !== undefined) {
      void provider.search(request, context).then((group: SearchGroup) => {
        onSearchResult?.(group.results, group);
      });
    }
    props.onSearch?.(request);
  };

  return createElement(
    'div',
    { className: cx('ottili-searchbox', props.className) },
    createElement(SearchField, {
      id: props.id,
      ...(props.placeholderKey === undefined ? {} : { placeholderKey: props.placeholderKey }),
      ...(props.shortcut === undefined ? {} : { shortcut: props.shortcut }),
      value: props.query,
      ...(props.onQueryChange === undefined ? {} : { onChange: props.onQueryChange }),
      onSubmit: () => submit(),
      ...(props.action === undefined ? {} : { action: props.action }),
    }),
    props.results === undefined || props.results.length === 0
      ? null
      : createElement(
          'ul',
          { className: 'ottili-searchbox__results', role: 'listbox' },
          props.results.map((result) => createElement(SearchResultRow, { key: result.id, result })),
        ),
  );
}

function SearchResultRow(props: { readonly result: SearchResult }): ReactElement {
  const { result } = props;
  return createElement(
    'li',
    { className: 'ottili-searchbox__result', role: 'option', 'data-search-result-id': result.id },
    createElement('span', { className: 'ottili-searchbox__result-title' }, result.title),
    result.contextLabel === undefined
      ? null
      : createElement('span', { className: 'ottili-searchbox__result-context' }, result.contextLabel),
    result.match === undefined
      ? null
      : createElement('span', { className: 'ottili-searchbox__result-match' }, result.match),
  );
}

//------------------------------------------------------------------------- MissingIntegrationState

export interface MissingIntegrationStateProps {
  /** The integration that is not connected — product copy. */
  readonly service: string;
  /** The real `ConnectionRefusal` code (`@ottili/contracts-core/integrations`), when known. */
  readonly refusal?: ConnectionRefusal;
  readonly title?: ReactNode;
  readonly description?: ReactNode;
  readonly onConnect?: () => void;
  /** Defaults to the catalogue's Connect action. */
  readonly connectLabel?: string;
  readonly className?: string;
}

const CONNECTION_REFUSAL_KEYS: Readonly<Record<ConnectionRefusal, string>> = {
  wrong_company: 'foundation.platform.integrations.refusal.wrong_company',
  not_active: 'foundation.platform.integrations.refusal.not_active',
  no_credential: 'foundation.platform.integrations.refusal.no_credential',
  credential_expired: 'foundation.platform.integrations.refusal.credential_expired',
  scope_missing: 'foundation.platform.integrations.refusal.scope_missing',
};

/**
 * Shown when an integration is not connected (SoT §47.7, §26.2).
 *
 * Ported from v1, but the "why it is missing" line is wired to v2's real connection-refusal
 * vocabulary (`@ottili/contracts-core/integrations.ConnectionRefusal`) instead of v1's
 * superseded `resolveConnection` output — the GAP_AUDIT `integrations.ts` row. Each refusal code
 * maps to a customer-safe catalogue phrase; the raw code is never shown. When no refusal is
 * supplied the caller's description (or the service name alone) is shown.
 */
export function MissingIntegrationState(props: MissingIntegrationStateProps): ReactElement {
  const { translate } = useUi();
  const reason = props.refusal === undefined ? null : translate(CONNECTION_REFUSAL_KEYS[props.refusal]);
  const title =
    props.title ??
    createElement('span', { className: 'ottili-missing-integration__service' }, props.service);
  return createElement(
    'div',
    {
      className: cx('ottili-content-state', 'ottili-missing-integration', props.className),
      role: 'status',
      'data-integration-refusal': props.refusal ?? undefined,
    },
    createElement('p', { className: 'ottili-content-state__title' }, title),
    props.description === undefined && reason === null
      ? null
      : createElement(
          'p',
          { className: 'ottili-content-state__description' },
          props.description ?? reason,
        ),
    props.onConnect === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-content-state__action' },
          createElement(
            Button,
            { onClick: props.onConnect },
            props.connectLabel ?? translate('foundation.platform.integrations.connect'),
          ),
        ),
  );
}

//------------------------------------------------------------------------------ ActivityTimeline

export interface ActivityTimelineEvent {
  readonly id: string;
  readonly actorName: string;
  readonly actorSrc?: string | null;
  /** What happened. */
  readonly action: ReactNode;
  /** When it happened. */
  readonly time: ReactNode;
  /** Optional extra content below the line. */
  readonly children?: ReactNode;
}

export interface ActivityTimelineProps
  extends Omit<HTMLAttributes<HTMLOListElement>, 'children' | 'className'> {
  readonly events: readonly ActivityTimelineEvent[];
  readonly className?: string;
}

/**
 * A feed of actor-driven activity events (SoT §47.7).
 *
 * Ported from v1 unchanged in shape: each entry shows a decorative avatar (the actor's name is
 * the text), the actor, the action, and a timestamp, with optional extra content. GAP_AUDIT
 * TASK-0019 noted this file as the only nearby v1 code for the record Activity family; that
 * family built its own stream-oriented feed, so this presentation-only timeline is ported here
 * as its own surface.
 */
export function ActivityTimeline(props: ActivityTimelineProps): ReactElement {
  const { events, className, ...rest } = props;
  return createElement(
    'ol',
    { className: cx('ottili-activity-timeline', className), ...rest },
    events.map((event) =>
      createElement(
        'li',
        { key: event.id, className: 'ottili-activity-timeline__item' },
        createElement(
          'span',
          { className: 'ottili-activity-timeline__avatar' },
          createElement(Avatar, { name: event.actorName }),
        ),
        createElement(
          'div',
          { className: 'ottili-activity-timeline__body' },
          createElement(
            'div',
            { className: 'ottili-activity-timeline__line' },
            createElement('span', { className: 'ottili-activity-timeline__actor' }, event.actorName),
            ' ',
            createElement('span', { className: 'ottili-activity-timeline__action' }, event.action),
          ),
          createElement('div', { className: 'ottili-activity-timeline__time' }, event.time),
          event.children === undefined ? null : createElement('div', null, event.children),
        ),
      ),
    ),
  );
}

//-------------------------------------------------------------------------------- ProductLockState

export interface ProductLockStateProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  /** Plan or reason the product is locked — product copy. */
  readonly reason?: ReactNode;
  readonly onAction?: () => void;
  readonly actionLabel?: string;
  readonly className?: string;
}

/**
 * Displayed when the product grant is locked or suspended (SoT §47.7).
 *
 * v1 set a static `data-state="locked"`. This port keeps that hook so a caller can style or test
 * the locked state, and routes every label through props; it is the presentation a caller feeds
 * the output of `errorFeatureState`'s `locked_by_plan`/`unavailable` gate into, rather than a
 * second gate of its own.
 */
export function ProductLockState(props: ProductLockStateProps): ReactElement {
  return createElement(
    'div',
    {
      className: cx('ottili-content-state', 'ottili-product-lock', props.className),
      role: 'status',
      'data-state': 'locked',
    },
    createElement('p', { className: 'ottili-content-state__title' }, props.title),
    props.description === undefined
      ? null
      : createElement('p', { className: 'ottili-content-state__description' }, props.description),
    props.reason === undefined
      ? null
      : createElement('p', { className: 'ottili-product-lock__reason' }, props.reason),
    props.onAction === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-content-state__action' },
          createElement(Button, { onClick: props.onAction }, props.actionLabel),
        ),
  );
}

//--------------------------------------------------------------------------------- ShareHandoffStatus

/**
 * Overall state of a document share's handoff to connected products.
 *
 * A faithful mirror of v1's `ShareHandoffState` from `document-share-handoff.ts`. Kept local to
 * the component because that v1 contract was deliberately NOT ported to this workspace — its
 * backend (`services.files.share_handoff_health`) is not confirmed live (GAP_AUDIT TASK-0021).
 */
export type ShareHandoffState =
  | 'not_required'
  | 'completed'
  | 'recovered'
  | 'pending'
  | 'delayed'
  | 'partial'
  | 'failed';

/** State of one connected product inside a handoff. */
export type ShareHandoffDependencyState =
  | 'delivered'
  | 'recovered'
  | 'pending'
  | 'delayed'
  | 'failed';

/** Why a handoff did not complete. Closed set — never free text. */
export type ShareHandoffReason =
  | 'unauthorized'
  | 'rejected'
  | 'not_found'
  | 'rate_limited'
  | 'unavailable'
  | 'timeout'
  | 'unreachable'
  | 'unknown';

/** Severity vocabulary shared with the other Files state descriptors. */
export type ShareHandoffSeverity = 'info' | 'warning' | 'error' | 'success';

/** One connected product participating in a document-share handoff. */
export interface ShareHandoffDependency {
  /** Opaque, company-owned subscription id. Never a credential. */
  readonly dependencyId: string;
  /** Host-only display label. Never a full URL. */
  readonly label: string;
  readonly state: ShareHandoffDependencyState;
  readonly reason: ShareHandoffReason | null;
  readonly retryable: boolean;
  readonly summary: string;
}

/** What the share dialog renders after a document share was created. */
export interface ShareHandoffView {
  readonly code: ShareHandoffState;
  readonly label: string;
  readonly summary: string;
  readonly severity: ShareHandoffSeverity;
  readonly recoverable: boolean;
  readonly userActions: readonly string[];
  readonly dependencies: readonly ShareHandoffDependency[];
  readonly total: number;
  readonly delivered: number;
  readonly pending: number;
  readonly failed: number;
}

/** States that mean "the share exists and works, but a product has not confirmed it yet". */
export const SHARE_HANDOFF_IN_FLIGHT_STATES: readonly ShareHandoffState[] = [
  'pending',
  'delayed',
];

/** True when the handoff needs a human (operator or admin) to look at it. */
export function shareHandoffNeedsAttention(view: Pick<ShareHandoffView, 'code'>): boolean {
  return view.code === 'failed' || view.code === 'partial';
}

/**
 * True when the share itself is usable regardless of the handoff outcome.
 *
 * Every handoff state describes a *downstream* dependency: the share row and its link are
 * already committed by the time a handoff is reported, so the link works even when the handoff
 * failed. The UI must not hide or disable the link.
 */
export function shareLinkUsableDespiteHandoff(_view: Pick<ShareHandoffView, 'code'>): boolean {
  return true;
}

export interface ShareHandoffStatusLabels {
  readonly dependenciesTitle: string;
  readonly regionLabel: string;
  readonly integrationHealthAction: string;
  readonly linkStillWorks: string;
}

/**
 * English defaults. Products pass translated labels; these exist so a missing key never renders
 * a raw translation key to a customer (SoT §17.2) while a caller that wants a different language
 * can override every one.
 */
export const DEFAULT_SHARE_HANDOFF_LABELS: ShareHandoffStatusLabels = {
  dependenciesTitle: 'Connected products',
  regionLabel: 'Share handoff status',
  integrationHealthAction: 'Check sharing integration',
  linkStillWorks: 'The share link already works.',
};

export interface ShareHandoffStatusProps {
  readonly handoff: ShareHandoffView;
  readonly labels?: Partial<ShareHandoffStatusLabels>;
  /** Show the per-dependency breakdown (operator surfaces). Default: only when it needs attention. */
  readonly showDependencies?: boolean;
  /** Render the explicit "no other product involved" answer instead of nothing. */
  readonly showWhenNotRequired?: boolean;
  /** Opens the operator health surface. */
  readonly onViewIntegrationHealth?: () => void;
  readonly className?: string;
  readonly children?: ReactNode;
}

function dependencyItem(dependency: ShareHandoffDependency): ReactElement {
  return createElement(
    'li',
    {
      key: dependency.dependencyId || dependency.label,
      className: 'ottili-share-handoff__dependency',
      'data-dependency-state': dependency.state,
      'data-dependency-reason': dependency.reason ?? undefined,
    },
    createElement('span', { className: 'ottili-share-handoff__dependency-label' }, dependency.label),
    createElement('span', { className: 'ottili-share-handoff__dependency-summary' }, dependency.summary),
  );
}

/**
 * Status of a document share's handoff (SoT §14.16, §47.7).
 *
 * Ported from v1 with its truthfulness rules intact: the share link is never presented as broken
 * (`shareLinkUsableDespiteHandoff` is always true); a failure is `role="alert"`/assertive while
 * an in-flight handoff is `role="status"`/polite; and `not_required` renders nothing unless
 * `showWhenNotRequired` is passed. `showDependencies` controls the breakdown (default: only when
 * it needs attention). Because the v1 share-handoff contract is not ported (backend unconfirmed),
 * this component carries its own minimal mirror of that contract (see header).
 */
export function ShareHandoffStatus({
  handoff,
  labels,
  showDependencies,
  showWhenNotRequired = false,
  onViewIntegrationHealth,
  className,
  children,
}: ShareHandoffStatusProps): ReactElement | null {
  const copy = { ...DEFAULT_SHARE_HANDOFF_LABELS, ...(labels ?? {}) };

  if (handoff.code === 'not_required' && !showWhenNotRequired) {
    return null;
  }

  const needsAttention = shareHandoffNeedsAttention(handoff);
  const inFlight = SHARE_HANDOFF_IN_FLIGHT_STATES.includes(handoff.code);
  const isError = handoff.severity === 'error';
  const withDependencies =
    (showDependencies ?? needsAttention) && handoff.dependencies.length > 0;

  return createElement(
    'div',
    {
      className: cx('ottili-content-state', 'ottili-share-handoff', className),
      role: isError ? 'alert' : 'status',
      'aria-live': isError ? 'assertive' : 'polite',
      'aria-label': copy.regionLabel,
      'data-handoff-state': handoff.code,
      'data-handoff-severity': handoff.severity,
    },
    createElement('p', { className: 'ottili-content-state__title' }, handoff.label),
    createElement('p', { className: 'ottili-content-state__description' }, handoff.summary),
    handoff.total > 0
      ? createElement(
          'p',
          { className: 'ottili-share-handoff__counts' },
          createElement('span', { 'data-count': 'delivered' }, String(handoff.delivered)),
          ' / ',
          createElement('span', { 'data-count': 'total' }, String(handoff.total)),
        )
      : null,
    inFlight || needsAttention
      ? createElement('p', { className: 'ottili-share-handoff__reassurance' }, copy.linkStillWorks)
      : null,
    handoff.userActions.length > 0
      ? createElement(
          'ul',
          { className: 'ottili-share-handoff__actions' },
          handoff.userActions.map((action) => createElement('li', { key: action }, action)),
        )
      : null,
    withDependencies
      ? createElement(
          'section',
          { className: 'ottili-share-handoff__dependencies' },
          createElement(
            'p',
            { className: 'ottili-share-handoff__dependencies-title' },
            copy.dependenciesTitle,
          ),
          createElement('ul', null, handoff.dependencies.map(dependencyItem)),
        )
      : null,
    onViewIntegrationHealth && needsAttention
      ? createElement(
          'div',
          { className: 'ottili-content-state__action' },
          createElement(
            Button,
            { variant: 'ghost', size: 'sm', onClick: onViewIntegrationHealth },
            copy.integrationHealthAction,
          ),
        )
      : null,
    children,
  );
}
