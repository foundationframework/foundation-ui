'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./action-preflight"
//
// The concrete ch. 51 AI-native UX for a real Action preflight (Blueprint ch. 33 Action contract,
// ch. 51 AI-native UX). Where `./execution` ships the generic, domain-free primitives a product
// composes, this module composes them against the real `@ottili/contracts-core/action`
// `ActionPreflightResult` — the same shape `@ottili/foundation-command/execution.ts` already
// consumes — into the `ActionPreflightPanel` a sensitive action is shown in before it runs.
//
// Ch. 51's rules implemented here, against real contract data rather than a parallel model:
//
//   - show the plan and proposed effects for sensitive reads / external egress / mutations,
//     derived from the preflight's `declared_effects` (`preflightEffectsToProposedEffects`);
//   - require approval/step-up per the same policy as a human: the TASK-0023 `ApprovalCard`
//     renders its proposed-effects list and gates Approve behind the acknowledgement checkbox
//     whenever the decision is `approval_required` or `challenge`;
//   - label model/provider, cost and data-use profile when relevant (the `CostUsage` from
//     `./execution`, fed only from an explicit `aiContext` prop — a UI never infers the model
//     from a response, ch. 51 "never infer authorization from a model response" fanned out to
//     never *claiming* an AI origin that the request did not carry);
//   - never infer authorization from a model response, and never trust a preflight after a
//     delay: the panel's confirm action ALWAYS re-checks authorization against a fresh server
//     call (`onConfirm`) at confirmation time, and only calls `onExecute` for a fresh `allow`.
//   - log action receipts / never hidden chain-of-thought is a contract/backend property (the
//     `ActionReceipt` lives in `@ottili/contracts-core/action`); the panel surfaces the evidence
//     (`plan_digest`, `policy_revision`) so a caller can render the source, and never shows a
//     model's chain-of-thought (that would be hidden reasoning, not inspectable evidence).
//
// diff/undo: when the affected entity is a saved view, this module reuses
// `@ottili/foundation-core/saved-view` `diffView` to render the concrete field-level changes and
// an Undo affordance. For any other entity the general mechanism is documented in GAP_AUDIT
// `## TASK-0031` (an entity-typed before/after snapshot plus entity-registered diff/merge/patch
// operations), because a generic diff cannot know how two arbitrary entities compare.
//
// This is a NEW-BUILD module: no v1 source for an Action conserve-panel exists anywhere in
// `ottili-platform/packages/foundation/ui/src/` (TASK-0023 established that the AI/execution
// family is net-new, hand-built against hand fixtures). Named exports only, never `export *`
// (ch. 14). Default Foundation-owned copy routes through the `useUi()` message catalogue with
// new `foundation.platform.preflight.*` EN+DE keys (ch. 57); product copy stays caller-supplied.

import {
  createElement,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { ActionEffects, ActionPreflightResult } from '@ottili/contracts-core/action';
import type { SavedView } from '@ottili/foundation-contracts/saved-view';
import { diffView, type ViewDiff } from '@ottili/foundation-core/saved-view';

import { PlanPreview, type ProposedEffect } from './execution.js';
import { ApprovalCard } from './platform.js';
import { DiffView } from './surfaces.js';
import { Button, Card, CardHeader, classNames as cx } from './primitives.js';
import { useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/action-preflight' as const;

// ------------------------------------------------ ch. 51 proposed-effects derivation (pure)

/** A data class read by an action (from the contract's `ActionEffects`). */
type EffectDataClass = ActionEffects['reads'][number];
/** A destination an action sends data to (from the contract's `ActionEffects`). */
type EffectDestination = ActionEffects['destinations'][number];

/** The data classes ch. 51 treats as a *sensitive read* that a human must acknowledge. */
const SENSITIVE_DATA_CLASSES: ReadonlySet<EffectDataClass> = new Set([
  'personal_data',
  'special_category',
  'company_confidential',
  'secret',
]);

/** Destinations that carry data outside the organization's safety boundary (ch. 51 egress). */
const EGRESS_DESTINATIONS: ReadonlySet<EffectDestination> = new Set([
  'customer_tenant',
  'third_party',
  'public_internet',
]);

function join(values: readonly string[]): string {
  return values.length === 0 ? '—' : values.join(', ');
}

/**
 * Map a preflight's `declared_effects` onto the ch. 51 proposed-effects list the panel shows.
 *
 * This is the source of the "show plan and proposed effects for sensitive reads / external
 * egress / mutations" rule: each distinct sensitive kind contributes one `ProposedEffect` whose
 * `kind` drives the labelled chip and the Acknowledgement policy (`needsAcknowledgment`). The
 * summaries are Foundation copy built from the contract's own vocabulary (data classes,
 * destinations, mutation level); a caller is free to pass a richer `detail`.
 */
export function preflightEffectsToProposedEffects(
  effects: ActionEffects,
  translate: (key: string, values?: Readonly<Record<string, string | number>>) => string,
): readonly ProposedEffect[] {
  const out: ProposedEffect[] = [];

  const sensitiveReads = effects.reads.filter((c) => SENSITIVE_DATA_CLASSES.has(c));
  if (sensitiveReads.length > 0) {
    out.push({
      kind: 'sensitive_read',
      summary: translate('foundation.platform.preflight.effect_sensitive_read_summary', {
        classes: join(sensitiveReads),
      }),
      detail: translate('foundation.platform.preflight.effect_reads_detail', {
        reads: join(effects.reads),
      }),
    });
  }

  const egressDestinations = effects.destinations.filter((d) => EGRESS_DESTINATIONS.has(d));
  if (effects.externality === 'third_party' || effects.externality === 'public' || egressDestinations.length > 0) {
    out.push({
      kind: 'external_egress',
      summary: translate('foundation.platform.preflight.effect_egress_summary', {
        externality: effects.externality,
        destinations: egressDestinations.length > 0 ? join(egressDestinations) : effects.externality,
      }),
    });
  }

  if (effects.mutation !== 'none') {
    out.push({
      kind: 'mutation',
      summary: translate('foundation.platform.preflight.effect_mutation_summary', {
        mutation: effects.mutation,
      }),
      detail: translate('foundation.platform.preflight.effect_writes_detail', {
        writes: join(effects.writes),
      }),
    });
  }

  if (out.length === 0) {
    out.push({
      kind: 'other',
      summary: translate('foundation.platform.preflight.effect_read_only', {
        reads: join(effects.reads),
      }),
    });
  }

  return out;
}

// --------------------------------------------------- saved-view diff/undo (real diffView)

export interface AffectedSavedView {
  /** The saved baseline the user's pending edits would replace. */
  readonly saved: SavedView;
  /** The user's pending (possibly AI-proposed) edits. */
  readonly proposed: Partial<SavedView>;
}

const VIEW_FIELD_LABEL: Readonly<Record<keyof ViewDiff, string>> = {
  columnsChanged: 'Columns',
  filtersChanged: 'Filters',
  sortChanged: 'Sort',
  groupingChanged: 'Grouping',
  densityChanged: 'Density',
  dirty: 'View',
};

function describeColumn(columns: readonly unknown[]): string {
  const byId = columns.map((c) => (c as { columnId?: string }).columnId ?? '?');
  return byId.length === 0 ? '—' : byId.join(', ');
}

/**
 * Build the DiffView hunks for a saved-view edit from the real `diffView` verdict.
 *
 * Reuses `@ottili/foundation-core/saved-view` `diffView`, so the same structural
 * (not reference-equality) comparison logic that drives the "unsaved view changes" badge drives
 * what the preflight shows a human before an AI-proposed view edit lands. Only fields the user
 * actually changed appear; each becomes an added/removed diff pair so the change is inspectable
 * and reversible.
 */
export function savedViewDiffHunks(
  saved: SavedView,
  proposed: Partial<SavedView>,
): readonly { header: string; lines: readonly { kind: 'context' | 'added' | 'removed'; text: string }[] }[] {
  const verdict = diffView(saved, proposed);
  const hunks: { header: string; lines: { kind: 'context' | 'added' | 'removed'; text: string }[] }[] = [];

  if (verdict.columnsChanged) {
    hunks.push({
      header: VIEW_FIELD_LABEL.columnsChanged,
      lines: [
        { kind: 'removed', text: describeColumn(saved.columns as unknown[]) },
        { kind: 'added', text: describeColumn((proposed.columns ?? saved.columns) as unknown[]) },
      ],
    });
  }
  if (verdict.filtersChanged) {
    hunks.push({
      header: VIEW_FIELD_LABEL.filtersChanged,
      lines: [
        { kind: 'removed', text: JSON.stringify(saved.filters) },
        { kind: 'added', text: JSON.stringify(proposed.filters ?? saved.filters) },
      ],
    });
  }
  if (verdict.sortChanged) {
    hunks.push({
      header: VIEW_FIELD_LABEL.sortChanged,
      lines: [
        { kind: 'removed', text: JSON.stringify(saved.sort) },
        { kind: 'added', text: JSON.stringify(proposed.sort ?? saved.sort) },
      ],
    });
  }
  if (verdict.groupingChanged) {
    hunks.push({
      header: VIEW_FIELD_LABEL.groupingChanged,
      lines: [
        { kind: 'removed', text: JSON.stringify(saved.grouping ?? []) },
        { kind: 'added', text: JSON.stringify(proposed.grouping ?? []) },
      ],
    });
  }
  if (verdict.densityChanged) {
    hunks.push({
      header: VIEW_FIELD_LABEL.densityChanged,
      lines: [
        { kind: 'removed', text: saved.density ?? '—' },
        { kind: 'added', text: proposed.density ?? '—' },
      ],
    });
  }

  return hunks;
}

// ------------------------------------------------------------------ the panel

/** The optional AI-origin context the panel labels per ch. 51 ("label model/provider, cost and
 *  data-use profile when relevant"). Only populated by the caller from a real request context —
 *  never inferred from a model response. */
export interface ActionPreflightAiContext {
  readonly model?: string;
  readonly provider?: string;
  /** An absorbed cost amount in `currency` minor units is caller data; render as a string here. */
  readonly costLabel?: string;
  readonly dataUseProfile?: string;
}

/** What a fresh authorization re-check needs from the panel at confirmation time. */
export interface ReauthorizeRequest {
  readonly actionId: string;
  /** Session-bound plan digest the original preflight returned. */
  readonly planDigest: string;
}

export interface ActionPreflightPanelProps {
  /** The action being planned. */
  readonly actionId: string;
  /**
   * The preflight this panel was *shown* with. Rendered as the plan. Crucially it is treated as
   * display content only — the confirm handler re-checks against `onConfirm` fresh at execution
   * time and never treats this result as still valid after any delay (ch. 51 + §33 execution-time
   * reauthorization).
   */
  readonly preflight: ActionPreflightResult;
  /** Shown only when the request genuinely originated in an AI context (ch. 51 label). */
  readonly aiContext?: ActionPreflightAiContext;
  /**
   * The *fresh* authorization re-check performed when the user confirms. Returns the server's
   * current decision; the panel executes only when that fresh decision is `allow`. It must make
   * a real server call — it is the ghost of ch. 51's "never infer authorization from a model
   * response" and §33's execution-time reauthorization.
   */
  readonly onConfirm: (request: ReauthorizeRequest) => Promise<ActionPreflightResult>;
  /** Called only after `onConfirm` returns a fresh `allow`. */
  readonly onExecute: () => void | Promise<void>;
  /** Optional human "deny / cancel" escape hatch, always available (Deny stays available before
   *  acknowledgement even when a plan is shown, per the TASK-0023 ApprovalCard contract). */
  readonly onDeny?: () => void;
  readonly title?: ReactNode;
  readonly description?: ReactNode;
  /** Accessible label for the plan preview landmark; defaults to the catalogue's plan label.
   *  A page rendering more than one panel (e.g. a compare view) passes a distinct label so the
   *  `region` landmarks keep unique names (axe `landmark-unique`, Blueprint ch. 55). */
  readonly label?: string;
  /** When the affected entity is a saved view, render the real `diffView`-derived diff + undo. */
  readonly affectedSavedView?: AffectedSavedView;
  /** Notifies the caller that the user asked to discard their pending view edits. */
  readonly onUndo?: () => void;
  readonly className?: string;
}

const DECISION_LABEL_KEY: Readonly<Record<ActionPreflightResult['decision'], string>> = {
  allow: 'foundation.platform.preflight.decision_allow',
  deny: 'foundation.platform.preflight.decision_deny',
  challenge: 'foundation.platform.preflight.decision_challenge',
  approval_required: 'foundation.platform.preflight.decision_approval_required',
};

/**
 * The ch. 51 AI-native UX for a real Action preflight.
 *
 * Renders the proposed-effects list derived from the preflight's `declared_effects`, labels
 * model/provider/cost/data-use when the request came from an AI context, and — for
 * `approval_required` / `challenge` — gates confirmation behind the TASK-0023 `ApprovalCard`
 * (with its same-policy-as-humans acknowledgement checkbox). A `deny` decision shows a blocked
 * notice with no confirm path.
 *
 * In every confirmable state the confirm button triggers a **fresh** authorization re-check via
 * `onConfirm` before `onExecute` is called. A stale-by-the-time-you-press-Confirm preflight can
 * never act: the panel surfaces a `role="alert"` stale state and does not run the action. This is
 * the behaviour the feature exists for, and it is proven by a unit test in this package.
 */
export function ActionPreflightPanel(props: ActionPreflightPanelProps): ReactElement {
  const { translate } = useUi();
  const [checking, setChecking] = useState(false);
  const [stale, setStale] = useState<string | null>(null);
  const [executed, setExecuted] = useState(false);

  const effects = useMemo(
    () => preflightEffectsToProposedEffects(props.preflight.declared_effects, translate),
    [props.preflight.declared_effects, translate],
  );

  // The plan-preview landmark accessible names. When a caller labels the panel (e.g. one of many
  // in a compare view), that same label names the body plan preview; the confirmation card's own
  // plan preview gets a distinct "- confirmation" suffix so no two `region` landmarks on the page
  // share an accessible name (axe `landmark-unique`, Blueprint ch. 55). Both phrases are catalogue
  // copies (ch. 57) rather than ad-hoc product strings.
  const planLabel =
    props.label ?? translate('foundation.platform.approval.plan');
  const confirmPlanLabel = `${planLabel} — ${translate(
    'foundation.platform.approval.plan_confirmation',
  )}`;

  // A fresh server call at confirmation time. The passed `preflight` is display data only; the
  // only authorization this confirm trusts is the one returned here.
  async function handleConfirm(): Promise<void> {
    if (checking || executed) return;
    setChecking(true);
    setStale(null);
    try {
      const fresh = await props.onConfirm({
        actionId: props.actionId,
        planDigest: props.preflight.plan_digest,
      });
      if (fresh.decision === 'allow') {
        await props.onExecute();
        setExecuted(true);
        return;
      }
      // Fresh result is not a clean allow (deny / challenge / still approval_required, or simply
      // stale/expired). Never act on it; tell the human the truth.
      setStale(translate('foundation.platform.preflight.recheck_stale', {
        decision: translate(DECISION_LABEL_KEY[fresh.decision]),
      }));
    } finally {
      setChecking(false);
    }
  }

  const blocked = props.preflight.decision === 'deny';
  const gatedByCard =
    props.preflight.decision === 'approval_required' || props.preflight.decision === 'challenge';
  const diffHunks =
    props.affectedSavedView === undefined
      ? []
      : savedViewDiffHunks(props.affectedSavedView.saved, props.affectedSavedView.proposed);

  return createElement(
    Card,
    { className: cx('ottili-action-preflight', props.className), as: 'section' },
    createElement(
      CardHeader,
      {
        title:
          props.title ?? translate('foundation.platform.preflight.decision_approval_required'),
        description:
          props.description ?? translate('foundation.platform.preflight.decision', {
            decision: translate(DECISION_LABEL_KEY[props.preflight.decision]),
            revision: props.preflight.policy_revision,
          }),
      },
    ),

    // ch. 51: label model/provider/cost/data-use only when the request really carried an AI
    // context. Never invented from the preflight or a model response. Each part renders only
    // when the caller supplied it; the label reads as a single group ("Proposed by X").
    props.aiContext === undefined
      ? null
      : createElement(
          'span',
          { className: 'ottili-action-preflight__ai', 'data-ottili-preflight-ai': '' },
          props.aiContext.provider === undefined && props.aiContext.model === undefined
            ? null
            : createElement(
                'span',
                { className: 'ottili-action-preflight__ai-model' },
                translate('foundation.platform.preflight.ai_proposed'),
                ' ',
                createElement(
                  'strong',
                  {},
                  [props.aiContext.provider, props.aiContext.model].filter(Boolean).join(' · '),
                ),
              ),
          props.aiContext.costLabel === undefined
            ? null
            : createElement(
                'span',
                { className: 'ottili-action-preflight__ai-cost' },
                translate('foundation.platform.preflight.ai_cost'),
                ' ',
                createElement('strong', {}, props.aiContext.costLabel),
              ),
          props.aiContext.dataUseProfile === undefined
            ? null
            : createElement(
                'span',
                { className: 'ottili-action-preflight__ai-data-use' },
                translate('foundation.platform.preflight.ai_data_use'),
                ' ',
                createElement('strong', {}, props.aiContext.dataUseProfile),
              ),
        ),

    // ch. 51: the plan and proposed effects, always shown before approval.
    createElement(
      'div',
      { className: 'ottili-action-preflight__plan' },
      createElement(PlanPreview, { effects, label: planLabel }),
    ),

    // Evidence always inspectable: the plan digest + policy revision the fresh recheck binds to.
    createElement(
      'dl',
      { className: 'ottili-action-preflight__evidence' },
      createElement(
        'div',
        { className: 'ottili-action-preflight__evidence-item' },
        createElement('dt', {}, translate('foundation.platform.preflight.plan_digest')),
        createElement('dd', {}, props.preflight.plan_digest),
      ),
      createElement(
        'div',
        { className: 'ottili-action-preflight__evidence-item' },
        createElement('dt', {}, translate('foundation.platform.preflight.policy_revision')),
        createElement('dd', {}, props.preflight.policy_revision),
      ),
    ),

    // diff/undo for a saved-view-affected action: the real diffView result, inspectable + reversible.
    props.affectedSavedView === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-action-preflight__diff' },
          createElement('h3', { className: 'ottili-action-preflight__diff-title' },
            translate('foundation.platform.preflight.saved_view_diff')),
          createElement(DiffView, { label: translate('foundation.platform.preflight.saved_view_diff'), hunks: diffHunks }),
          props.onUndo === undefined
            ? null
            : createElement(
                Button,
                {
                  variant: 'ghost',
                  size: 'sm',
                  onClick: props.onUndo,
                  attributes: { 'data-ottili-preflight-undo': '' },
                },
                translate('foundation.platform.preflight.undo'),
              ),
        ),

    // Role="status": waiting on the fresh re-check, never a silent block.
    checking
      ? createElement(
          'div',
          { className: 'ottili-action-preflight__status', role: 'status' },
          translate('foundation.platform.preflight.rechecking'),
        )
      : null,

    // Role="alert": the fresh re-check refused; the action did NOT run.
    stale === null
      ? null
      : createElement(
          'div',
          { className: 'ottili-action-preflight__stale', role: 'alert' },
          stale,
        ),

    // The decision surface.
    blocked
      ? createElement(
          'div',
          { className: 'ottili-action-preflight__blocked', role: 'alert' },
          translate('foundation.platform.preflight.blocked_deny'),
        )
      : executed
        ? createElement(
            'div',
            { className: 'ottili-action-preflight__executed', role: 'status' },
            translate('foundation.platform.preflight.executed'),
          )
        : gatedByCard
          ? createElement(ApprovalCard, {
              title: translate('foundation.platform.preflight.approval_title'),
              description: translate('foundation.platform.preflight.approval_description'),
              plan: effects,
              planLabel: confirmPlanLabel,
              onApprove: handleConfirm,
              ...(props.onDeny === undefined ? {} : { onDeny: props.onDeny }),
              busy: checking,
            })
          : createElement(
              'div',
              { className: 'ottili-action-preflight__confirm' },
              createElement(
                Button,
                {
                  variant: 'primary',
                  onClick: () => {
                    void handleConfirm();
                  },
                  busy: checking,
                  attributes: { 'data-ottili-preflight-confirm': '' },
                },
                translate('foundation.platform.preflight.confirm'),
              ),
              props.onDeny === undefined
                ? null
                : createElement(
                    Button,
                    { variant: 'ghost', onClick: props.onDeny },
                    translate('foundation.platform.preflight.cancel'),
                  ),
            ),
  );
}
