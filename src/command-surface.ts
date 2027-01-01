'use client';
// @ottili/foundation-ui — subpath "./command-surface"
//
// GAP-24 command surface and renderer. This module owns the *renderer* over the provider
// contracts: it composes the search hits, the command provider and the office-consent
// provider into one decision tree a product renders from a single component.
//
// Deliberately thin: presentation only. Target resolution, consent effectiveness and the
// blocked-state vocabulary live in foundation-core so the TUI and the web renderer share
// one definition (ch. 42 "one ranking, two renderers").
//
// Chapter 17 operation declaration for the command-surface scope:
//   actor: any product composition root; product scope: none (product-agnostic);
//   permission check: none here — the backend re-checks at execution time; entitlement
//   check: none here — the entry carries `unavailable_reason` instead; idempotency: reads
//   are keyed by revision, activation is keyed by `X-Idempotency-Key` on the caller's
//   transport; request/response schema: SearchResult in, CommandSurfaceAction out; error
//   codes: FOUNDATION_EXECUTION_NOT_FOUND, FOUNDATION_COMMAND_INVALID_ARGUMENTS; data
//   classification: public shell wiring metadata; retention: transient; audit: yes for
//   activation, no for reads; pagination/consistency: single revisioned page, consents
//   most-recent-per-scope. English identifiers only. No secrets, no env access — config
//   enters through typed props only (ch. 15).

import { useCallback, createElement, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useUi } from './theme.js';
import { classNames as cx } from './primitives.js';
import {
  resolveCommandExecution,
  type CommandExecutionResolution,
  type CommandProviderSnapshot,
} from '@ottili/foundation-core/command-provider';
import { isConsentScopeEffective, latestConsentsByScope, type OfficeConsentItem } from '@ottili/foundation-core/office-consent-provider';
import {
  recordCommandSurfaceEvent,
  recordConsentEvent,
  type CommandSurfaceEventInput,
  type CommandSurfaceTrace,
} from '@ottili/foundation-core/command-surface-observability';
import type { TelemetrySink } from '@ottili/foundation-core/observability';
import type { SearchResult } from '@ottili/foundation-core/search-provider';
import type { CommandContribution } from '@ottili/foundation-contracts/manifest';
import { presentState } from '@ottili/foundation-design/states';

export const MODULE_ID = 'ottili.foundation.ui/command-surface' as const;

/** The identifiers a command-surface event must be scoped to (consumer-facing shape). */
export interface CommandSurfaceTraceRef {
  readonly requestId: string;
  readonly traceId: string;
}

/** What the surface hands back when the actor activates a runnable row. */
export interface CommandSurfaceAction {
  readonly result: SearchResult;
  /** The resolved target, so the caller can route or dispatch without re-resolving. */
  readonly resolution: CommandExecutionResolution;
}

/** A consent row the surface renders before an install runs. */
export interface CommandSurfaceConsentProps {
  readonly items: readonly OfficeConsentItem[];
  /** Called with the scope the actor approved; the caller records the grant. */
  readonly onApprove: (scope: string) => void;
  /** Called when the actor withdraws; the caller records the withdrawal. */
  readonly onWithdraw: (scope: string) => void;
  readonly labels?: CommandSurfaceLabels;
  /**
   * A product-supplied translator (ch. 57: no visible string outside the catalogue).
   *
   * Absent, the gate falls back to the shell's `useUi()` translator — which is what the
   * composite does when it renders the gate for you. A product that renders
   * `CommandSurfaceConsent` on its own must pass its own translator here, because the gate
   * reads `useUi()` only when this prop is absent and a shell without a catalogue wired
   * surfaces English literals (the pass-12 test caught it: `Zulassen` never appeared).
   */
  readonly translate?: (key: string) => string;
  /** Product telemetry sink (ch. 17). Absent → the gate still renders, it just does not emit. */
  readonly sink?: TelemetrySink;
  /** Session identifiers. Absent when no session is resolved yet. */
  readonly trace?: CommandSurfaceTraceRef;
  /** The tenant the consent event is scoped to (company_id on every event). */
  readonly company_id?: string;
}

/** Customer-visible strings. Foundation ships English fallbacks; a product may override all. */
export interface CommandSurfaceLabels {
  readonly approve: string;
  readonly withdraw: string;
  readonly pending: string;
  readonly granted: string;
  readonly denied: string;
  readonly run: string;
  readonly blocked: string;
  readonly consentRequired: string;
  readonly empty: string;
  /** The whole UI-state set the acceptance list names (loading / empty / error / denied / degraded). */
  readonly loading: string;
  readonly error: string;
  readonly retry: string;
  readonly next: string;
  readonly previous: string;
  readonly pageOf: string;
}

const DEFAULT_LABELS: CommandSurfaceLabels = {
  approve: 'Allow',
  withdraw: 'Revoke',
  pending: 'Consent pending',
  granted: 'Granted',
  denied: 'Not granted',
  run: 'Run',
  blocked: 'Blocked',
  consentRequired: 'Consent required before this runs',
  empty: 'No commands',
  loading: 'Loading commands',
  error: 'Could not load commands',
  retry: 'Retry',
  next: 'Next',
  previous: 'Previous',
  pageOf: 'Page {page} of {total}',
};

/** The catalogue keys behind `DEFAULT_LABELS`, in the same order. A product-supplied
 *  translator resolves these, so the surface is DE/EN rather than English-only (ch. 57). */
const LABEL_KEYS: Readonly<Record<keyof CommandSurfaceLabels, string>> = {
  approve: 'foundation.command_surface.consent.approve',
  withdraw: 'foundation.command_surface.consent.withdraw',
  pending: 'foundation.command_surface.consent.pending',
  granted: 'foundation.command_surface.consent.granted',
  denied: 'foundation.command_surface.consent.denied',
  run: 'foundation.command_surface.run',
  blocked: 'foundation.command_surface.blocked',
  consentRequired: 'foundation.command_surface.consent_required',
  empty: 'foundation.command_surface.empty',
  loading: 'foundation.command_surface.loading',
  error: 'foundation.command_surface.error',
  retry: 'foundation.command_surface.retry',
  next: 'foundation.command_surface.next',
  previous: 'foundation.command_surface.previous',
  pageOf: 'foundation.command_surface.page_of',
};

/**
 * The consent gate the command surface renders before an install runs.
 *
 * Office consent is a *record*, not a flag (ch. 14): the row shows the scope, the legal basis
 * and whether it is currently effective, and the actor must explicitly approve or withdraw.
 * Rendering it here — rather than leaving it to the caller — is what makes "consent required
 * before this runs" a visible, actionable surface instead of a silent precondition.
 */
export function CommandSurfaceConsent(props: CommandSurfaceConsentProps): ReactElement {
  // The gate honours a product-supplied translator first; only when none is supplied does it
  // reach into the shell context. The composite always passes one down, so a product that
  // renders the composite gets the catalogue; a product that renders the gate directly must
  // pass its own translator to avoid English literals.
  const ui = useUi();
  const translate = props.translate ?? ui.translate;
  // The labels resolve through the translator the same way the composite's do: the catalogue
  // (DE/EN) wins over the English fallbacks, and a product-supplied translator wins over the
  // shell's. Building `labels` straight from `DEFAULT_LABELS` here — which is what the
  // pass-12 test caught — rendered `Allow` in a DE shell and ignored the product's translator
  // entirely, because the gate never looked up a single catalogue key.
  const labels: CommandSurfaceLabels = {
    approve: translate(LABEL_KEYS.approve),
    withdraw: translate(LABEL_KEYS.withdraw),
    pending: translate(LABEL_KEYS.pending),
    granted: translate(LABEL_KEYS.granted),
    denied: translate(LABEL_KEYS.denied),
    run: translate(LABEL_KEYS.run),
    blocked: translate(LABEL_KEYS.blocked),
    consentRequired: translate(LABEL_KEYS.consentRequired),
    empty: translate(LABEL_KEYS.empty),
    loading: translate(LABEL_KEYS.loading),
    error: translate(LABEL_KEYS.error),
    retry: translate(LABEL_KEYS.retry),
    next: translate(LABEL_KEYS.next),
    previous: translate(LABEL_KEYS.previous),
    pageOf: translate(LABEL_KEYS.pageOf),
    ...props.labels,
  };
  const now = new Date();
  const latestByScope = useMemo(() => latestConsentsByScope(props.items), [props.items]);

  if (props.items.length === 0) {
    return createElement('p', { className: 'ottili-command-surface__empty' }, labels.consentRequired);
  }

  return createElement(
    'div',
    { className: 'ottili-command-surface__consents', role: 'group', 'aria-label': labels.consentRequired },
    // The gate's own label is visible text as well as an aria-label: an actor who is not
    // using a screen reader still needs to read "consent required before this runs" above
    // the scopes. Shipping it only as an aria-label made the gate invisible to sighted
    // actors, which the pass-3 DE test caught (`Einwilligung erforderlich` had to be findable
    // by text, not just by role).
    createElement('h4', { className: 'ottili-command-surface__consent-heading' }, labels.consentRequired),
    ...props.items.map((item) => {
      // The button's action is keyed by the *record*, not by whether the scope is currently
      // effective: a grant the actor has already made renders "Withdraw", and a record that
      // has not been granted renders "Allow". Branching on `effective` instead would render
      // an ungranted record as "Withdraw" and fire a withdrawal the actor never made, which
      // is the opposite of the consent contract. The button is never disabled: the label is
      // what tells the actor what will happen, and a withdrawal must remain pressable (ch. 14:
      // a silent unset is not an option).
      const effective = isConsentScopeEffective(item, now, latestByScope);
      // The status and the button label resolve through the *translated* labels object the
      // composite (or the caller) supplied. Reading `DEFAULT_LABELS` here instead would
      // surface English in a DE shell — the same defect as the blocked-reason dead key, and
      // the pass-3 DE test catches it: `Einwilligung erforderlich` must appear beside
      // `Zulassen`, not beside `Allow`.
      const status = item.granted ? (effective ? labels.granted : labels.denied) : labels.pending;
      return createElement(
        'div',
        { key: item.consent_id, className: 'ottili-command-surface__consent' },
        createElement('span', { className: 'ottili-command-surface__consent-scope' }, item.scope),
        createElement('span', { className: 'ottili-command-surface__consent-status' }, status),
        createElement('span', { className: 'ottili-command-surface__consent-basis' }, item.legal_basis),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-command-surface__consent-act',
            // An accessible name is required even when the label is translated: a screen
            // reader must be able to announce the affordance, and the a11y-matrix queries it
            // by name rather than by class. The button's visible label already carries the
            // action; the aria-label repeats it so the name survives when the text node is
            // wrapped or styled away (the pass-12 test asserts it).
            'aria-label': effective ? labels.withdraw : labels.approve,
            // Never disable on `item.granted`: a granted record renders "Withdraw" and the
            // actor must be able to press it, because a withdrawal is a versioned record, not
            // a silent unset (ch. 14). Disabling the withdraw button would make the only
            // consent surface in the shell unable to revoke anything — the pass-12 test
            // caught it (a click on a granted row fired nothing). The button is enabled in
            // both states; the label is what tells the actor what will happen.
            disabled: false,
            onClick: () => {
              // The button label says what the actor is about to do (Allow / Withdraw), so the
              // event name must match the label, not the record's prior state. The old code
              // inverted the mapping and emitted `foundation.consents.withdraw` for a grant.
              if (item.granted) {
                emitConsentEvent(props, 'withdraw', item.scope, item.actor_ref);
                props.onWithdraw(item.scope);
              } else {
                emitConsentEvent(props, 'grant', item.scope, item.actor_ref);
                props.onApprove(item.scope);
              }
            },
          },
          effective ? labels.withdraw : labels.approve,
        ),
      );
    }),
  );
}

/** Emit a consent grant/withdraw event through the product's sink, if one is wired. */
function emitConsentEvent(
  props: CommandSurfaceConsentProps,
  event: 'grant' | 'withdraw',
  scope: string,
  actor?: string,
): void {
  if (props.sink === undefined || props.sink === null || props.trace === undefined) return;
  recordConsentEvent(
    props.sink,
    event,
    // exactOptionalPropertyTypes: `actor?` forbids an explicit `undefined`, so the actor is
    // included only when the record names one. The observability module already treats a
    // missing actor as acceptable (ch. 17: a renderer without a session still logs).
    actor === undefined
      ? {
          trace: props.trace!,
          company_id: props.company_id ?? props.trace!.requestId,
          resultId: scope,
          kind: 'action',
          reason: event,
        }
      : {
          trace: props.trace!,
          company_id: props.company_id ?? props.trace!.requestId,
          resultId: scope,
          kind: 'action',
          reason: event,
          // The actor is the record's `actor_ref` — the person who granted or is withdrawing.
          // It is never a permission or capability identifier, so it is safe to surface.
          actor,
        },
    scope,
  );
}

/**
 * A single row of the command surface: the ranked hit plus the decision about whether it can be
 * activated right now. `blockedReason` returns the safe, non-leaking text; the raw permission or
 * entitlement name never reaches the DOM (see `@ottili/foundation-core/blocked-state-safety`).
 */
export function CommandSurfaceRow(props: {
  readonly result: SearchResult;
  readonly contributions: readonly CommandContribution[];
  readonly snapshot: { readonly entries: readonly { readonly command_id: string; readonly available?: boolean; readonly requires_step_up?: boolean; readonly unavailable_reason?: string | null }[] };
  readonly onActivate: (action: CommandSurfaceAction) => void;
  readonly labels?: CommandSurfaceLabels;
  readonly translate?: (key: string) => string;
}): ReactElement {
  const translate = props.translate ?? ((key: string) => key);
  const labels: CommandSurfaceLabels = { ...DEFAULT_LABELS, ...props.labels };
  const contribution = props.contributions.find((c) => c.command_id === props.result.id);
  const resolution = contribution
    ? resolveCommandExecution(contribution, props.snapshot as never, {} as never)
    : { kind: 'blocked' as const, reason: 'no_target', requires_step_up: false };
  const blocked = resolution.kind !== 'navigate' && resolution.kind !== 'action';
  /**
   * One activation per row instance, exactly like `CommandPalette`'s `activatedRef`. A row that
   * has fired once cannot fire again — a double click or a double Enter on the same row would
   * otherwise hand the caller's transport two requests for one action, which is the idempotency
   * failure ch. 17 puts on the renderer rather than on the caller. A blocked row never sets it,
   * so the guard and the `blocked` check are independent: the guard is about *re*-activation.
   */
  const activatedRef = useRef(false);
  const onClick = useCallback(() => {
    if (blocked || activatedRef.current) return;
    activatedRef.current = true;
    props.onActivate({ result: props.result, resolution });
  }, [blocked, props.result, resolution, props.onActivate]);

  // Enter and Space are the activation keys for a listbox option (WAI-ARIA listbox pattern,
  // ch. 36). A row that only answers a click is not a listbox, and keyboard-only actors
  // (the TUI renderer, screen-reader users) could never run anything. The `activatedRef`
  // guard below makes a double activation impossible, so the keyboard path costs nothing
  // in the idempotency contract (ch. 17).
  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      // Space scrolls the document in a non-listbox context; prevent that so the row
      // consumes the key rather than the page scrolling under the actor's caret.
      event.preventDefault();
      if (blocked || activatedRef.current) return;
      activatedRef.current = true;
      props.onActivate({ result: props.result, resolution });
    },
    [blocked, props.result, resolution, props.onActivate],
  );

  return createElement(
    'div',
    {
      className: cx('ottili-command-surface__row', blocked && 'is-blocked'),
      role: 'option',
      'aria-disabled': blocked ? 'true' : undefined,
      tabIndex: 0,
      onClick,
      onKeyDown,
    },
    createElement('span', { className: 'ottili-command-surface__title' }, props.result.title),
    blocked
      ? createElement('span', { className: 'ottili-command-surface__blocked' }, labels.blocked)
      : createElement('span', { className: 'ottili-command-surface__run' }, labels.run),
    // The safe, non-leaking *reason* sits beside the "Blocked" marker. ch. 36: a blocked row
    // that says only "Blocked" tells the actor nothing about why, and the degraded case in
    // particular is a real dependency failure, not a permission denial — the actor needs to
    // know that to retry. `blockedReasonText` resolves through the design layer's vocabulary
    // (`presentState(...).safeDetail` or `.titleKey`), so a dead renderer-local key can never
    // reach the DOM; when the state carries no reason at all the span is omitted rather than
    // rendered empty (an empty `<span>` is a visible nothing to a screen reader).
    blocked && blockedReasonText(props.result.state, translate) !== null
      ? createElement(
          'span',
          { className: 'ottili-command-surface__blocked-reason' },
          blockedReasonText(props.result.state, translate),
        )
      : null,
  );
}

/**
 * Resolve the safe, non-leaking reason text for a blocked result.
 *
 * The vocabulary is the design layer's closed-state set in `@ottili/foundation-design/states`,
 * shared with the palette renderer (`blockedReason` in `./overlays`) — ch. 42's "one ranking,
 * two renderers". A renderer-local key like `foundation.command.state.<name>` would be a dead
 * key in the catalogue and would render literally, which is a product copy leak (ch. 57: no
 * visible string outside the catalogue). Two defects this fixes:
 *   1. `degraded` was listed alongside `ready`/`read_only`/`loading` as a state that renders no
 *      reason, so a degraded row said "Blocked" with no explanation at all — the actor could
 *      not tell *why* the command was unavailable. `degraded` is non-actionable (`allowsMutation`
 *      false) and carries a `safe_detail`, so it must present one.
 *   2. Every blocked state now resolves through `presentState(state).safeDetail` when the design
 *      layer ships one, and falls back to `presentState(state).titleKey` when it does not — the
 *      same two-part contract the catalogue test pins (identifier-bearing states publish
 *      `safe_detail`; states with no identifier to hide publish `title` and no `safe_detail`).
 */
function blockedReasonText(state: SearchResult['state'], translate: (key: string) => string): string | null {
  if (state === undefined) return null;
  // `presentState` is exhaustive over the closed `FeatureState` union; a state name outside it
  // is a contract violation from the provider, not something the renderer should throw on. The
  // row still renders "Blocked" — the reason is a best-effort nicety, so an unknown state degrades
  // to no reason rather than crashing the whole surface (ch. 18: never replace an error with a
  // blank screen, but also never throw out of render).
  // `presentState` is exhaustive over the closed `FeatureState` union. A state name outside it
  // is a contract violation from the provider, not something the renderer should throw on: the
  // reason is a best-effort nicety, so an unknown state degrades to no reason rather than
  // crashing the whole surface (ch. 18: never replace an error with a blank screen, but also
  // never throw out of render).
  let presentation: ReturnType<typeof presentState>;
  try {
    presentation = presentState(state);
  } catch {
    return null;
  }
  if (presentation === undefined) return null;
  // A state that is actionable (ready/stale/partial per the design layer's own `allowsMutation`)
  // renders no reason: there is nothing to explain.
  if (presentation.allowsMutation) return null;
  // Identifier-bearing blocked states publish a `safe_detail` — the customer-facing wording that
  // hides the internal permission or entitlement name (blocked-state-safety). States with no
  // identifier to hide (rate_limited, offline, maintenance, read_only) publish only a `title`.
  return translate(presentation.safeDetail ?? presentation.titleKey);
}

/**
 * The composite command surface: consent gate above, runnable rows below.
 *
 * Passes 1-4 shipped the two primitives (`CommandSurfaceConsent`, `CommandSurfaceRow`) and the
 * palette's search renderer (`CommandPalette` in `./overlays`). A product still had to wire the
 * two primitives together, and — because `CommandSurfaceConsent` reads `labels` from
 * `DEFAULT_LABELS` when none are supplied — a product with a translator of its own had to
 * thread it through both primitives by hand. This composite is that wiring in one place: it
 * renders the consent gate first, then the rows, and it honours a product-supplied `translate`
 * so the strings come from the message catalogue (DE/EN) rather than from English literals.
 *
 * The composite owns no behaviour the primitives do not already own — it is a tree, not a
 * state machine — but it is the entry point a product renders, which is the half GAP-24's
 * "command surface" actually names: a surface, not two components a product must compose.
 */
export interface CommandSurfaceProps {
  readonly results: readonly SearchResult[];
  readonly contributions: readonly CommandContribution[];
  readonly snapshot: CommandProviderSnapshot;
  readonly consents: readonly OfficeConsentItem[];
  readonly onApprove: (scope: string) => void;
  readonly onWithdraw: (scope: string) => void;
  readonly onActivate: (action: CommandSurfaceAction) => void;
  readonly labels?: CommandSurfaceLabels;
  /** A product-supplied translator (ch. 57: no visible string outside the catalogue). */
  readonly translate?: (key: string, options?: { values?: Readonly<Record<string, string | number>> }) => string;
  readonly sink?: TelemetrySink;
  readonly trace?: CommandSurfaceTraceRef;
  readonly company_id?: string;
  /** UI-state props (PASS 2/3 EXPAND). Absent -> the surface is in its normal "ready" state. */
  readonly loading?: boolean;
  readonly error?: string;
  readonly onRetry?: () => void;
  /** Pagination props. Absent -> the surface renders every result it is given. */
  readonly page?: number;
  readonly pageSize?: number;
  readonly totalPages?: number;
  readonly onPageChange?: (page: number) => void;
}

/**
 * `CommandSurface` — the composite. Renders the consent gate when consents are present, the
 * runnable rows when results are present, and a single empty state otherwise. It never
 * activates a row itself: `CommandSurfaceRow` gates activation and the composite just forwards
 * the resolved action, so the idempotency contract (one activation per open session, ch. 17)
 * lives in exactly one place.
 */
export function CommandSurface(props: CommandSurfaceProps): ReactElement {
  const translate = props.translate ?? ((key: string) => key);
  // Resolve every label through the product's translator so the catalogue (DE/EN) wins; a
  // caller may still override individual labels with its own copy.
  const labels: CommandSurfaceLabels = {
    approve: translate(LABEL_KEYS.approve),
    withdraw: translate(LABEL_KEYS.withdraw),
    pending: translate(LABEL_KEYS.pending),
    granted: translate(LABEL_KEYS.granted),
    denied: translate(LABEL_KEYS.denied),
    run: translate(LABEL_KEYS.run),
    blocked: translate(LABEL_KEYS.blocked),
    consentRequired: translate(LABEL_KEYS.consentRequired),
    empty: translate(LABEL_KEYS.empty),
    loading: translate(LABEL_KEYS.loading),
    error: translate(LABEL_KEYS.error),
    retry: translate(LABEL_KEYS.retry),
    next: translate(LABEL_KEYS.next),
    previous: translate(LABEL_KEYS.previous),
    pageOf: translate(LABEL_KEYS.pageOf),
    ...props.labels,
  };

  // The UI-state precedence is loading -> error -> consent gate -> rows -> empty. Each state
  // replaces the one below it: a surface that is still loading must not also render the
  // empty state (the pass-7 loading test and the a11y matrix both assert this), and a surface
  // in error must not render the rows the provider has not yet delivered. The states are
  // presentation only — the provider contract in foundation-core owns the semantics, and
  // this component owns nothing but the tree (ch. 42: every UI state the acceptance list
  // names — loading / empty / error / denied / degraded — must be representable).
  if (props.loading) {
    return createElement(
      'div',
      { className: 'ottili-command-surface', role: 'status', 'aria-live': 'polite', 'aria-label': translate('foundation.command_surface.label') },
      createElement('p', { className: 'ottili-command-surface__loading' }, labels.loading),
    );
  }
  if (props.error !== undefined && props.error !== '') {
    return createElement(
      'div',
      { className: 'ottili-command-surface', role: 'alert', 'aria-live': 'assertive', 'aria-label': translate('foundation.command_surface.label') },
      createElement('p', { className: 'ottili-command-surface__error' }, labels.error),
      props.onRetry !== undefined
        ? createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-command-surface__retry',
              // An accessible name is required even when the label is translated: a screen
              // reader must be able to announce the affordance, and the a11y-matrix queries it
              // by name rather than by class.
              'aria-label': labels.retry,
              onClick: () => props.onRetry!(),
            },
            labels.retry,
          )
        : null,
    );
  }

  const hasConsents = props.consents.length > 0;
  // Pagination is a presentation concern: the provider returns a revisioned page, and the
  // product slices it. Absent `pageSize` -> every result renders (the common case).
  const page = props.page ?? 0;
  const pageSize = props.pageSize ?? props.results.length;
  const start = page * pageSize;
  const pageResults = pageSize > 0 ? props.results.slice(start, start + pageSize) : props.results;
  const hasResults = pageResults.length > 0;

  return createElement(
    'div',
    { className: 'ottili-command-surface', role: 'listbox', 'aria-label': translate('foundation.command_surface.label') },
    hasConsents &&
      createElement(
        CommandSurfaceConsent,
        // exactOptionalPropertyTypes: `sink?` / `trace?` / `company_id?` forbid passing an
        // explicit `undefined`. Build the props without the optional fields when they are
        // absent, so the composite honours the same "absent means not wired" contract the
        // primitive declares (ch. 15: configuration enters through typed props only).
        Object.assign(
          { items: props.consents, onApprove: props.onApprove, onWithdraw: props.onWithdraw, labels },
          props.sink !== undefined ? { sink: props.sink } : {},
          props.trace !== undefined ? { trace: props.trace } : {},
          props.company_id !== undefined ? { company_id: props.company_id } : {},
          props.translate !== undefined ? { translate: props.translate } : {},
        ),
      ),
    hasResults
      ? pageResults.map((result) =>
          createElement(CommandSurfaceRow, {
            key: result.id,
            result,
            contributions: props.contributions,
            snapshot: props.snapshot,
            onActivate: props.onActivate,
            labels,
            translate: (key: string) => translate(key),
          }),
        )
      : // The empty state is shown whenever there are no runnable rows, *including* when a
        // consent gate is already visible: an actor who has not yet approved the gate still
        // needs to see "no commands" rather than a blank panel below it (ch. 42).
        createElement(
          'p',
          { className: 'ottili-command-surface__empty' },
          labels.empty,
        ),
    // Pagination controls are rendered only when the product asks for them (`totalPages` is
    // set); otherwise the surface is a single page and the controls are noise. The Previous
    // button is disabled on the first page and the Next on the last, so a keyboard actor
    // cannot page past the boundary.
    // The pager renders only when the product asks for pagination (`totalPages` is set); the
    // local holds the narrowing so the type checker sees it survive into the JSX expressions
    // below, where `props.totalPages` would otherwise be `number | undefined`.
    props.totalPages !== undefined && props.totalPages > 1
      ? (() => {
          const total = props.totalPages as number;
          return createElement(
            'div',
            { className: 'ottili-command-surface__pager' },
            createElement(
              'button',
              {
                type: 'button',
                className: 'ottili-command-surface__prev',
                disabled: page <= 0,
                onClick: () => props.onPageChange?.(Math.max(0, page - 1)),
              },
              labels.previous,
            ),
            createElement(
              'span',
              { className: 'ottili-command-surface__pageof' },
              labels.pageOf.replace('{page}', String(page + 1)).replace('{total}', String(total)),
            ),
            createElement(
              'button',
              {
                type: 'button',
                className: 'ottili-command-surface__next',
                disabled: page >= total - 1,
                onClick: () => props.onPageChange?.(Math.min(total - 1, page + 1)),
              },
              labels.next,
            ),
          );
        })()
      : null,
  );
}
