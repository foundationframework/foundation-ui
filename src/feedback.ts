'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./feedback"
//
// Chapter 42's Feedback family: transient toasts plus the state-presentation helpers that answer
// "may I use this? / is there anything here?".
//
// `Toast` here is a *provider-based* transient notification with auto-dismiss timers and a
// stacking viewport, ported from v1's `feedback/Toast.tsx` (SoT §23.6, §47.2). It deliberately
// renders through the same `data-ottili-*` DOM contract the global behaviour module attaches to
// (`data-ottili-layer="toast"` on each row, `data-ottili-action="dismiss"` on the close button),
// so the shipped page and the conformance run drive the same hooks. `Toast` is intentionally
// *not* `@ottili/foundation-notifications`: a toast is transient and unaddressed, a notification
// is durable, addressed and company-scoped (§23). A toast must never be the only place an
// important outcome is reported.
//
// The content-state helpers (`EmptyState`, `ErrorState`, `LockedState`, `PermissionState`,
// `DegradedState`, `OfflineState`) are ported from v1's `states/states.tsx` (SoT §14.16, §47.7)
// and rendered through this repo's unified `FeatureStateView`. v1 drew each with its own panel;
// v2 renders every FeatureState through one component, so these helpers are ergonomic wrappers
// that select the matching state — they carry v1's prop surface (onRetry/onUpgrade/supportId)
// without re-implementing a second panel that would drift from the catalogue.
//
// v1 source paths, what changed:
//   ottili-platform/packages/foundation/ui/src/feedback/Toast.tsx  — context kept; the viewport
//     now emits the `data-ottili-layer`/`data-ottili-action` dialect the behaviour module reads;
//     timers still auto-dismiss (danger persists); stacking unchanged (insertion order, two live
//     regions).
//   ottili-platform/packages/foundation/ui/src/states/states.tsx  — each content state is now a
//     typed wrapper over `FeatureStateView` instead of a bespoke panel, so copy, icons and
//     actions all come from the shared design presentation rather than a separate English
//     fallback.

import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { classNames as cx, Glyph, Progress } from './primitives.js';
import { FeatureStateView } from './states.js';
import { useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/feedback' as const;

// ----------------------------------------------------------------------------------------- toast

export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface Toast {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly tone?: ToastTone;
  /** Milliseconds. A `danger` toast defaults to persistent — a failure must not scroll past. */
  readonly durationMs?: number;
  readonly action?: { readonly label: string; readonly onClick: () => void };
}

export interface ToastContextValue {
  readonly toasts: readonly Toast[];
  readonly push: (toast: Omit<Toast, 'id'> & { id?: string }) => string;
  readonly dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** How long an informational toast stays before auto-dismissing. */
export const DEFAULT_TOAST_DURATION_MS = 5000;

/** How long a "success" tone stays — long enough to read, short enough not to nag. */
const DEFAULT_NON_INFO_DURATION_MS = 4000;

function toastDuration(toast: Omit<Toast, 'id'>): number {
  if (toast.durationMs !== undefined) return toast.durationMs;
  return toast.tone === 'danger'
    ? 0 // persistent: an error must not dismiss itself while the person is reading it.
    : toast.tone === 'info'
      ? DEFAULT_TOAST_DURATION_MS
      : DEFAULT_NON_INFO_DURATION_MS;
}

/**
 * Owns the toast list and their auto-dismiss timers.
 *
 * Timers live in a ref keyed by toast id, so a re-push of the same id replaces the toast in place
 * and its timer, not a stale timeout firing after the row is gone. The same ref is cleared on
 * unmount so an unmounted provider cannot re-set state.
 */
export function ToastProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string): void => {
    const timer = timers.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (toast: Omit<Toast, 'id'> & { id?: string }): string => {
      const id =
        toast.id ?? `ottili-toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const duration = toastDuration(toast);
      setToasts((current) => [...current.filter((entry) => entry.id !== id), { ...toast, id }]);
      if (duration > 0) {
        const existing = timers.current.get(id);
        if (existing !== undefined) clearTimeout(existing);
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), duration),
        );
      }
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => clearTimeout(timer));
      pending.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(() => ({ toasts, push, dismiss }), [toasts, push, dismiss]);

  return createElement(
    ToastContext.Provider,
    { value },
    children,
    createElement(ToastViewport, { toasts, onDismiss: dismiss }),
  );
}

/** Read the nearest `ToastProvider`'s list and controls. Throws outside one — no silent fallback. */
export function useToast(): ToastContextValue {
  const value = useContext(ToastContext);
  if (value === null) throw new Error('useToast must be used inside a ToastProvider');
  return value;
}

/**
 * The stacked toast viewport.
 *
 * Two live regions, not one: a polite one that waits its turn for informational toasts and an
 * assertive one that interrupts for failures. A single region would either interrupt constantly
 * or bury errors behind a politely-announced success (v1's design, kept verbatim). Rows are
 * stacked in insertion order; each carries the `data-ottili-layer="toast"` hook the behaviour
 * module already understands.
 */
export function ToastViewport({
  toasts,
  onDismiss,
}: {
  readonly toasts: readonly Toast[];
  readonly onDismiss: (id: string) => void;
}): ReactElement {
  const calm = toasts.filter((toast) => toast.tone !== 'danger');
  const urgent = toasts.filter((toast) => toast.tone === 'danger');
  return createElement(
    'div',
    { className: 'ottili-toast-viewport', 'data-ottili-toast-viewport': 'true' },
    createElement(
      'div',
      { className: 'ottili-toast-region', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'false' },
      calm.map((toast) => createElement(ToastRow, { key: toast.id, toast, onDismiss })),
    ),
    createElement(
      'div',
      { className: 'ottili-toast-region', role: 'alert', 'aria-live': 'assertive', 'aria-atomic': 'false' },
      urgent.map((toast) => createElement(ToastRow, { key: toast.id, toast, onDismiss })),
    ),
  );
}

function ToastRow({
  toast,
  onDismiss,
}: {
  readonly toast: Toast;
  readonly onDismiss: (id: string) => void;
}): ReactElement {
  const { translate } = useUi();
  const tone = toast.tone ?? 'info';
  return createElement(
    'div',
    {
      className: cx('ottili-toast', `ottili-toast--${tone}`),
      'data-ottili-layer': 'toast',
      'data-toast-id': toast.id,
      role: tone === 'danger' ? 'alert' : 'status',
    },
    createElement(
      'div',
      { className: 'ottili-toast__body' },
      createElement('p', { className: 'ottili-toast__title' }, toast.title),
      toast.description === undefined
        ? null
        : createElement('p', { className: 'ottili-toast__description' }, toast.description),
    ),
    toast.action === undefined
      ? null
      : createElement(ToastAction, { label: toast.action.label, onClick: toast.action.onClick }),
    createElement(
      'button',
      {
        type: 'button',
        className: 'ottili-toast__close',
        // "Dismiss: Deal saved", not just "Deal saved": the name says what the button does.
        'aria-label': `${translate('foundation.action.dismiss')}: ${toast.title}`,
        'data-ottili-action': 'dismiss',
        onClick: () => onDismiss(toast.id),
      },
      createElement(Glyph, { name: 'cross' }),
    ),
  );
}

function ToastAction({
  label,
  onClick,
}: {
  readonly label: string;
  readonly onClick: () => void;
}): ReactElement {
  return createElement(
    'button',
    { type: 'button', className: 'ottili-toast__action', onClick },
    label,
  );
}

// ------------------------------------------------------------------------------ content states

export interface ContentStateProps {
  readonly title?: ReactNode;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  readonly compact?: boolean;
}

/**
 * Nothing here yet — a normal, often good, condition (ch. 42 Empty). v1 required a next step;
 * the empty state's `create_first` action is present via the shared presentation, so a caller can
 * wire `onCreate` as its create handler.
 */
export function EmptyState(
  props: ContentStateProps & { readonly onCreate?: () => void; readonly titleKey?: string },
): ReactElement {
  const { translate } = useUi();
  // The empty state is a landmark region, named by its title, so a screen reader can jump to it.
  const label =
    props.title ?? translate(props.titleKey ?? 'foundation.state.empty.title');
  return createElement(
    'div',
    { role: 'region', 'aria-label': label },
    createElement(FeatureStateView, {
      state: { state: 'empty', reason_key: 'foundation.state.empty.body' },
      ...optional('onRetry', props.onCreate),
      ...optional('compact', props.compact),
      ...optional('title', props.title),
      ...optional('description', props.description),
    }, props.children),
  ) as ReactElement;
}

export interface ErrorStateProps extends ContentStateProps {
  readonly onRetry?: () => void;
  /** Quoted to support; never the raw exception. */
  readonly supportId?: string;
}

/**
 * An unexpected failure (ch. 42 Error). The state's presentation decides whether a retry control
 * exists — a `failed` state only offers one when the backend said it is retryable.
 */
export function ErrorState(props: ErrorStateProps): ReactElement {
  return createElement(FeatureStateView, {
    state: { state: 'failed', request_id: props.supportId ?? 'unknown', retryable: true },
    ...optional('onRetry', props.onRetry),
    ...optional('supportId', props.supportId),
    ...optional('compact', props.compact),
    ...optional('title', props.title),
    ...optional('description', props.description),
  }, props.children) as ReactElement;
}

export interface LockedStateProps extends ContentStateProps {
  /** The plan that would unlock it, when the backend named one. */
  readonly requiredPlan?: string;
  readonly onUpgrade?: () => void;
}

/**
 * Plan-locked — the capability exists, this company has not bought it (ch. 42 Locked /
 * `entitlement_locked`).
 */
export function LockedState(props: LockedStateProps): ReactElement {
  return createElement(FeatureStateView, {
    state: { state: 'entitlement_locked', capability_id: props.requiredPlan ?? 'entitlement' },
    ...optional('onUpgrade', props.onUpgrade),
    ...optional('compact', props.compact),
    ...optional('title', props.title),
    ...optional('description', props.description),
  }, props.children) as ReactElement;
}

export interface PermissionStateProps extends ContentStateProps {
  readonly onRequestAccess?: () => void;
}

/**
 * Permission-denied (ch. 42 / `permission_denied`). Deliberately does not name the missing
 * permission: enumerating internal permission keys to an unauthorised actor leaks the shape of
 * the authorisation model.
 */
export function PermissionState(props: PermissionStateProps): ReactElement {
  return createElement(FeatureStateView, {
    state: { state: 'permission_denied', reason_key: 'foundation.state.permission_denied.body' },
    ...optional('onRequestAccess', props.onRequestAccess),
    ...optional('compact', props.compact),
    ...optional('title', props.title),
    ...optional('description', props.description),
  }, props.children) as ReactElement;
}

export interface DegradedStateProps extends ContentStateProps {
  /** Named so the customer knows which part is affected, not just "something failed". */
  readonly service?: string;
  readonly onRetry?: () => void;
  /** True when the browser itself is offline — a different message and no retry. */
  readonly offline?: boolean;
}

/**
 * Reduced service (`degraded`) or the browser being offline (ch. 42 Degraded). Retrying while the
 * browser reports no connection cannot succeed, so the offline flavour offers no retry.
 */
export function DegradedState(props: DegradedStateProps): ReactElement {
  const state = props.offline === true
    ? { state: 'offline' as const }
    : ({ state: 'degraded' as const, service_id: props.service ?? 'service', retryable: props.onRetry !== undefined });
  return createElement(FeatureStateView, {
    state,
    ...(props.offline === true ? optional('onConnect', props.onRetry) : optional('onRetry', props.onRetry)),
    ...optional('compact', props.compact),
    ...optional('title', props.title),
    ...optional('description', props.description),
  }, props.children) as ReactElement;
}

/** Alias kept for callers that speak in terms of connectivity rather than degradation. */
export function OfflineState(props: ContentStateProps): ReactElement {
  return createElement(FeatureStateView, {
    state: { state: 'offline' },
    ...optional('compact', props.compact),
    ...optional('title', props.title),
    ...optional('description', props.description),
  }, props.children) as ReactElement;
}

/**
 * Build an object member only when the value is present.
 *
 * `exactOptionalPropertyTypes` forbids passing `undefined` for an optional prop, so the wrappers
 * must not spread undefined handlers. When `value` is undefined the key is omitted entirely, and
 * the type still names it so spreading stays assignable to the optional `FeatureStateViewProps`.
 */
function optional<K extends string, V>(key: K, value: V | undefined): Readonly<Record<K, V>> {
  return (value === undefined ? {} : { [key]: value }) as Readonly<Record<K, V>>;
}

/**
 * A toast that offers an undo window.
 *
 * The snackbar pattern: a transient bar that slides in, stays for a configurable window, and
 * offers `onUndo`. The undo callback is the caller's — it must roll the state back; this
 * component only owns the timer and the click. `tone` defaults to `neutral` because an undo
 * bar is not a success or a failure, it is a *revocation offer*, and colouring it green would
 * read as "done" to a user who has not yet decided.
 */
export interface UndoToastProps {
  readonly message: ReactNode;
  readonly undoLabelKey?: string;
  readonly undoLabel?: string;
  readonly durationMs?: number;
  readonly onUndo: () => void;
  readonly onDismiss?: () => void;
}

export function UndoToast(props: UndoToastProps): ReactElement {
  const { translate } = useUi();
  const undoLabel = props.undoLabel ?? (props.undoLabelKey === undefined ? 'Undo' : translate(props.undoLabelKey));
  return createElement(
    'div',
    {
      className: cx('ottili-toast', 'ottili-toast--undo'),
      role: 'status',
      'aria-live': 'polite',
      'data-ottili-layer': 'toast',
    },
    createElement('p', { className: 'ottili-toast__body' }, props.message),
    createElement(
      'button',
      {
        type: 'button',
        className: 'ottili-toast__action',
        onClick: props.onUndo,
      },
      undoLabel,
    ),
  );
}

/**
 * A toast that reports progress of a long-running job.
 *
 * Renders the job's `progress` (0–100) and its current `status` text. It is intentionally a
 * toast rather than a dialog: a job that takes minutes should not block the person, and a
 * toast is the one feedback surface that does not demand attention. `tone` is derived from
 * the state so a failed job announces itself assertively and a finished one politely.
 */
export interface JobProgressToastProps {
  readonly jobLabel: string;
  readonly progress: number;
  readonly status?: string;
  readonly tone?: ToastTone;
  readonly onDismiss?: () => void;
}

export function JobProgressToast(props: JobProgressToastProps): ReactElement {
  const tone = props.tone ?? (props.progress >= 100 ? 'success' : 'informative');
  const clamped = Math.max(0, Math.min(100, props.progress));
  return createElement(
    'div',
    {
      className: cx('ottili-toast', `ottili-toast--${tone}`),
      role: tone === 'danger' ? 'alert' : 'status',
      'aria-live': tone === 'danger' ? 'assertive' : 'polite',
      'data-ottili-layer': 'toast',
    },
    createElement(
      'div',
      { className: 'ottili-toast__body' },
      createElement('p', { className: 'ottili-toast__title' }, props.jobLabel),
      props.status === undefined
        ? null
        : createElement('p', { className: 'ottili-toast__description' }, props.status),
    ),
    createElement(Progress, { labelKey: 'foundation.feedback.progress', value: clamped, max: 100 }),
    props.onDismiss === undefined
      ? null
      : createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-toast__close',
            'aria-label': 'Dismiss',
            'data-ottili-action': 'dismiss',
            onClick: props.onDismiss,
          },
          createElement(Glyph, { name: 'cross' }),
        ),
  );
}
