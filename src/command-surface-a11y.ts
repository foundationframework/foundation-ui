// @ottili/foundation-ui — subpath "./command-surface-a11y"
//
// GAP-24 command surface and renderer, EXPAND half: the *blocked-state text safety* and
// *accessibility* contract for a blocked command-surface row.
//
// The composite renderer in `./command-surface` owns presentation; this module owns the two
// things that presentation must get right for a blocked row and that are easy to get wrong:
//
//   1. Text safety. A blocked row says *why* a command cannot run, and "why" is where the
//      authorisation model leaks: the raw `unavailable_reason` (`permission_missing`,
//      `entitlement_missing`, `product_not_granted`) tells an unauthorised actor which
//      permission to ask for. So the visible text resolves through the design layer's
//      `presentState` vocabulary (`foundation.state.<name>`), and identifier-bearing states
//      carry a `safe_detail` while states with nothing to hide (rate_limited, offline,
//      maintenance, read_only, failed) present the title instead.
//
//   2. Accessibility. A blocked row is `aria-disabled`, never `disabled`: `disabled` on a
//      button announces "not focusable" and hides the reason, which is the opposite of what a
//      person who has been denied needs. The reason lives in a sibling `role="note"` so the
//      a11y tree never buries it inside the control, and the row keeps a stable
//      `aria-labelledby` target even when the label is translated — a translated id is a
//      different id, so the *target* must be stable and only its *text* must move.
//
// Pure and framework-free so the web renderer and any future TUI share one definition (ch. 42).
//
// Chapter 17 operation declaration for the command-surface-a11y scope:
//   actor: any product composition root; product scope: none (the surface is product-agnostic);
//   permission check: none here — the backend re-checks at execution time; entitlement check:
//   none here — the entry carries `unavailable_reason` instead; idempotency: pure, no state;
//   request/response schema: BlockedStateSafeTextInput in, BlockedStateSafeText out; error
//   codes: none (never throws); data classification: customer-facing wording, no identifiers;
//   retention: transient; audit: no (presentation only); pagination/consistency: n/a. English
//   identifiers only. No background processes; no secrets; no env access — configuration enters
//   through typed props only (ch. 15).

import { presentState, type StatePresentation } from '@ottili/foundation-design/states';
import type { FeatureStateName } from '@ottili/foundation-contracts/renderer';

export const MODULE_ID = 'ottili.foundation.ui/command-surface-a11y' as const;

/**
 * The blocked states whose reason carries an identifier the customer must never see. The
 * design layer's `safeDetail` is the catalogue key the renderer shows instead; everything else
 * has nothing to hide and presents the title.
 */
/**
 * The blocked states whose reason carries an identifier the customer must never see. The
 * design layer's `safeDetail` is the catalogue key the renderer shows instead; everything else
 * has nothing to hide and presents the title. `failed` is deliberately *not* here: its
 * `detail` is a request id, which is support-tooling metadata, but the row shows the title
 * ("Something went wrong") rather than the detail, so there is nothing to hide and the title
 * is the honest customer wording (ch. 57).
 */
const IDENTIFIER_BEARING_STATES: ReadonlySet<string> = new Set([
  'permission_denied',
  'entitlement_locked',
  'approval_pending',
]);

/** A translator keyed by the catalogue keys the design layer emits (ch. 57). */
export type Translate = (key: string) => string;

/** The input a blocked row hands this helper. */
export interface BlockedStateSafeTextInput {
  readonly state: FeatureStateName;
  /** The raw reason the entry carries. Never rendered. */
  readonly unavailable_reason?: string;
  /** The product's translator, or undefined for a surface without one. */
  readonly translate?: Translate;
}

/** The output: safe text plus the a11y wiring a blocked row needs. */
export interface BlockedStateSafeText {
  /** Customer-facing wording. Never a permission or entitlement identifier. */
  readonly text: string;
  /** Where the wording came from: the safe_detail, the title, or the catalogue key. */
  readonly source: 'safe_detail' | 'title' | 'fallback';
  /** `true` so a screen reader announces the row as unavailable; never the DOM `disabled`. */
  readonly ariaDisabled: true;
  /** The sibling element that carries the reason, so the a11y tree does not bury it. */
  readonly reasonRole: 'note';
  /** A stable id for that sibling element. */
  readonly reasonId: string;
  /** A stable id the row's `aria-labelledby` points at; only its text moves with the locale. */
  readonly labelledBy: string;
}

/**
 * Resolve the safe, translated wording for a blocked command-surface row.
 *
 * Never throws: if the design layer has no presentation for the state, or no translator is
 * supplied, the catalogue key itself is the wording — a visible, honest fallback rather than
 * a blank or a crash.
 */
export function blockedStateSafeText(input: BlockedStateSafeTextInput): BlockedStateSafeText {
  const presentation: StatePresentation | undefined = presentState({ state: input.state } as never);
  const key = IDENTIFIER_BEARING_STATES.has(input.state)
    ? (presentation?.safeDetail ?? `foundation.state.${input.state}.safe_detail`)
    : (presentation?.titleKey ?? `foundation.state.${input.state}.title`);
  // `presentState` is authoritative for the catalogue key it publishes; the fallback string
  // below only fires when the design layer has no entry for the state, which is a defect in
  // the catalogue rather than a reason to invent wording here (ch. 57).
  const translated = input.translate?.(key);
  // When no translator is supplied the catalogue key is the wording and the source records
  // that the surface is showing an unresolved key rather than a customer-facing string — a
  // visible, honest fallback (ch. 57: no visible string outside the catalogue).
  const text = translated ?? key;
  const source: BlockedStateSafeText['source'] = translated === undefined
    ? 'fallback'
    : IDENTIFIER_BEARING_STATES.has(input.state)
      ? 'safe_detail'
      : 'title';
  return {
    text,
    source,
    ariaDisabled: true,
    reasonRole: 'note',
    reasonId: `cs-reason-${input.state}`,
    // The *target* id must be stable across states and locales: a row's label may be
    // translated (its text moves) but the element it points at must not, or a screen reader
    // following `aria-labelledby` would announce a different control each render. State is
    // carried by the sibling `role="note"` (reasonId), not by the label target (ch. 36).
    labelledBy: 'cs-row-command',
  };
}
