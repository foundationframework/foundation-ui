/**
 * TASK-0031 — ch. 51 AI-native UX `ActionPreflightPanel` against the real Action preflight.
 *
 * This module is net-new (no v1 source), so it is hand-built against hand fixtures in the repo's
 * established pattern. It exercises:
 *
 *   - the pure `preflightEffectsToProposedEffects` mapping (sensitive read / external egress /
 *     mutation derivations from the contract's `declared_effects`);
 *   - the pure `savedViewDiffHunks` build over the real `@ottili/foundation-core/saved-view`
 *     `diffView` (the diff/undo wiring);
 *   - the CRITICAL gate: the panel re-checks authorization against a fresh server call at confirm
 *     time and never acts on the preflight cached at press time — proven with a fixture where the
 *     preflight is stale by the time Confirm/Approve is clicked and the fresh check refuses;
 *   - the decision surfaces: `deny` blocks, `approval_required`/`challenge` gate behind the
 *     TASK-0023 ApprovalCard (with the acknowledgement checkbox), `allow` uses the plain confirm
 *     button.
 *
 * Runs in the package's default jsdom environment (there is no `@vitest-environment` directive).
 * React 18 `act` needs `IS_REACT_ACT_ENVIRONMENT` set for async state updates to flush.
 */
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { createElement, type ReactElement } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createTranslator } from '@ottili/foundation-core/i18n';
import { EN } from '@ottili/foundation-design/messages';
import type { ActionEffects, ActionPreflightResult } from '@ottili/contracts-core/action';
import type { SavedView } from '@ottili/foundation-contracts/saved-view';

import { needsAcknowledgment } from '@ottili/foundation-ui/execution';
import {
  ActionPreflightPanel,
  MODULE_ID,
  preflightEffectsToProposedEffects,
  savedViewDiffHunks,
  type ActionPreflightAiContext,
} from '@ottili/foundation-ui/action-preflight';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const translate = (key: string, values?: Readonly<Record<string, string | number>>): string =>
  createTranslator(EN)(key, values === undefined ? undefined : { values });

/** A real `ActionPreflightResult` fixture (the shape `foundation-command/execution.ts` consumes). */
const PREFLIGHT_ALLOW: ActionPreflightResult = {
  schema_version: 'ottili.action.preflight-result/v1',
  decision: 'allow',
  policy_revision: 'rev:1',
  reason_code: 'allowed',
  declared_effects: {
    mutation: 'update',
    externality: 'third_party',
    reversibility: 'compensatable',
    reads: ['personal_data', 'public'],
    writes: ['personal_data'],
    destinations: ['third_party'],
  },
  plan_digest: 'sha256:' + 'a'.repeat(64),
};

const SENSITIVE_EFFECTS: ActionEffects = PREFLIGHT_ALLOW.declared_effects;

function withDecision(
  base: ActionPreflightResult,
  decision: ActionPreflightResult['decision'],
): ActionPreflightResult {
  return { ...base, decision };
}

describe('MODULE_ID', () => {
  it('identifies the subpath module for the behaviour/metadata system', () => {
    expect(MODULE_ID).toBe('ottili.foundation.ui/action-preflight');
  });
});

describe('preflightEffectsToProposedEffects (pure ch. 51 mapping)', () => {
  it('derives sensitive_read, external_egress and mutation from a sensitive action', () => {
    const effects = preflightEffectsToProposedEffects(SENSITIVE_EFFECTS, translate);
    const kinds = effects.map((e) => e.kind);
    expect(kinds).toContain('sensitive_read');
    expect(kinds).toContain('external_egress');
    expect(kinds).toContain('mutation');
    // ch. 51: these all require a human's explicit acknowledgement (same policy as humans).
    expect(needsAcknowledgment(effects)).toBe(true);
    // summaries carry the contract vocabulary, not invented product copy.
    const sensitive = effects.find((e) => e.kind === 'sensitive_read');
    expect(sensitive?.summary).toContain('personal_data');
  });

  it('maps a strict read-only, internal action to a single non-blocking "other" effect', () => {
    const readOnly: ActionEffects = {
      mutation: 'none',
      externality: 'none',
      reversibility: 'reversible',
      reads: ['operational'],
      writes: [],
      destinations: [],
    };
    const effects = preflightEffectsToProposedEffects(readOnly, translate);
    expect(effects.map((e) => e.kind)).toEqual(['other']);
    expect(needsAcknowledgment(effects)).toBe(false);
  });

  it('treats a public-internet destination as external egress', () => {
    const egress: ActionEffects = {
      mutation: 'none',
      externality: 'public',
      reversibility: 'reversible',
      reads: [],
      writes: [],
      destinations: ['public_internet'],
    };
    const kinds = preflightEffectsToProposedEffects(egress, translate).map((e) => e.kind);
    expect(kinds).toContain('external_egress');
  });
});

describe('savedViewDiffHunks (reuses foundation-core diffView for diff/undo)', () => {
  const saved: SavedView = {
    viewId: 'view_1',
    productId: 'accounts',
    resourceType: 'account',
    scope: 'user',
    name: 'Open accounts',
    columns: [{ columnId: 'name', visible: true, order: 0 }],
    filters: { kind: 'and', children: [] },
    sort: [],
    density: 'comfortable',
    version: 3,
  };

  it('produces a hunk per field the user actually changed', () => {
    const proposed: Partial<SavedView> = {
      columns: [
        { columnId: 'name', visible: true, order: 0 },
        { columnId: 'region', visible: true, order: 1 },
      ],
      density: 'compact',
    };
    const hunks = savedViewDiffHunks(saved, proposed);
    const headers = hunks.map((h) => h.header);
    expect(headers).toContain('Columns');
    expect(headers).toContain('Density');
    // the simultaneous rows parse from the same diffView verdict: only changed fields appear.
    expect(headers).not.toContain('Filters');
    const columnsHunk = hunks.find((h) => h.header === 'Columns');
    expect(columnsHunk?.lines.some((l) => l.kind === 'added' && l.text.includes('region'))).toBe(true);
  });

  it('renders nothing when the proposed edit matches the saved baseline', () => {
    expect(savedViewDiffHunks(saved, {})).toEqual([]);
  });
});

// -------------------------------------------------- DOM interaction (jsdom, real React tree)

interface Mounted {
  host: HTMLDivElement;
  root: Root;
}

function mount(element: ReactElement): Mounted {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(element);
  });
  return { host, root };
}

let mounted: Mounted | null = null;

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  mounted?.root.unmount();
  document.body.innerHTML = '';
  mounted = null;
});

function setCheckbox(host: HTMLDivElement): void {
  const box = host.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
  if (box === null) throw new Error('expected an acknowledgement checkbox');
  // React 18 wires a controlled checkbox's onChange through the native click, not the change
  // event, so simulate a real click (which also toggles `checked` in jsdom).
  act(() => {
    box.click();
  });
}

describe('ActionPreflightPanel — the confirm gate re-checks fresh, never trusts cached state', () => {
  it('the stale-preflight gate: fresh check refuses, so the action does NOT run', async () => {
    // The preflight shown to the user said `allow`, but by the time the user presses Confirm the
    // server's fresh authorization has changed (the fixture is now stale).
    const onConfirm = vi.fn().mockResolvedValue(withDecision(PREFLIGHT_ALLOW, 'deny'));
    const onExecute = vi.fn();
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'audit.customer.export',
        preflight: PREFLIGHT_ALLOW,
        aiContext: { provider: 'openai', model: 'gpt-5' },
        onConfirm,
        onExecute,
      }),
    );
    const host = mounted.host;

    // The panel shows the plan + the ch. 51 AI label when the request carried an AI context.
    expect(host.querySelector('[data-ottili-plan-preview]')).not.toBeNull();
    expect(host.querySelector('[data-ottili-preflight-ai]')).not.toBeNull();

    const confirmBtn = host.querySelector('[data-ottili-preflight-confirm]') as HTMLButtonElement | null;
    expect(confirmBtn).not.toBeNull();

    await act(async () => {
      confirmBtn?.click();
    });

    // The fresh server call happened with the real action id + plan digest...
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith({
      actionId: 'audit.customer.export',
      planDigest: PREFLIGHT_ALLOW.plan_digest,
    });
    // ...and the cached 'allow' was NOT acted upon.
    expect(onExecute).not.toHaveBeenCalled();
    // The refusal is surfaced as an assertive alert, never silent.
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Denied');
  });

  it('re-checks and only runs when the fresh decision is a clean allow', async () => {
    const onConfirm = vi.fn().mockResolvedValue(PREFLIGHT_ALLOW);
    const onExecute = vi.fn();
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'audit.customer.export',
        preflight: PREFLIGHT_ALLOW,
        onConfirm,
        onExecute,
      }),
    );
    const host = mounted.host;
    const confirmBtn = host.querySelector('[data-ottili-preflight-confirm]') as HTMLButtonElement | null;
    await act(async () => {
      confirmBtn?.click();
    });
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('gates approve_required behind the TASK-0023 ApprovalCard and re-checks before Approve runs', async () => {
    const onConfirm = vi.fn().mockResolvedValue(PREFLIGHT_ALLOW);
    const onExecute = vi.fn();
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'audit.customer.export',
        preflight: withDecision(PREFLIGHT_ALLOW, 'approval_required'),
        onConfirm,
        onExecute,
      }),
    );
    const host = mounted.host;

    // The decision surface is the ApprovalCard (plan + acknowledgement gate), not a bare button.
    expect(host.querySelector('.ottili-approval-card')).not.toBeNull();
    expect(host.querySelector('[data-ottili-plan-preview]')).not.toBeNull();

    const approve = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Approve');
    expect(approve).toBeDefined();
    // ch. 51 same-policy-as-humans: Approve is disabled until the effects are acknowledged.
    expect((approve as HTMLButtonElement).disabled).toBe(true);

    // The user acknowledges the proposed effects...
    setCheckbox(host);
    expect((approve as HTMLButtonElement).disabled).toBe(false);

    // ...and Approve performs a FRESH re-check before the action runs.
    await act(async () => {
      (approve as HTMLButtonElement).click();
    });
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onExecute).toHaveBeenCalledTimes(1);
  });

  it('refuses a challenge decision whose fresh check still demands verification', async () => {
    const onConfirm = vi.fn().mockResolvedValue(withDecision(PREFLIGHT_ALLOW, 'challenge'));
    const onExecute = vi.fn();
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'audit.customer.export',
        preflight: withDecision(PREFLIGHT_ALLOW, 'challenge'),
        onConfirm,
        onExecute,
      }),
    );
    const host = mounted.host;
    expect(host.querySelector('.ottili-approval-card')).not.toBeNull();
    const approve = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === 'Approve') as HTMLButtonElement;
    setCheckbox(host);
    await act(async () => {
      approve.click();
    });
    // Fresh result is still not a clean allow → never executes.
    expect(onExecute).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('deny renders a blocked notice and no confirm path', () => {
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'audit.customer.export',
        preflight: withDecision(PREFLIGHT_ALLOW, 'deny'),
        onConfirm: vi.fn(),
        onExecute: vi.fn(),
      }),
    );
    const host = mounted.host;
    expect(host.querySelector('[data-ottili-preflight-confirm]')).toBeNull();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('not permitted');
  });
});

describe('ActionPreflightPanel — AI label & diff/undo wiring', () => {
  it('renders model/provider/cost/data-use only when an AI context is supplied', () => {
    const ai: ActionPreflightAiContext = {
      provider: 'openai',
      model: 'gpt-5',
      costLabel: '$0.42',
      dataUseProfile: 'zero-retention',
    };
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'audit.customer.export',
        preflight: PREFLIGHT_ALLOW,
        aiContext: ai,
        onConfirm: vi.fn(),
        onExecute: vi.fn(),
      }),
    );
    const aiLabel = mounted.host.querySelector('[data-ottili-preflight-ai]');
    expect(aiLabel).not.toBeNull();
    expect(aiLabel?.textContent).toContain('openai');
    expect(aiLabel?.textContent).toContain('gpt-5');
    expect(aiLabel?.textContent).toContain('$0.42');
    expect(aiLabel?.textContent).toContain('zero-retention');
  });

  it('renders no AI label without an AI context (never inferred from a model response)', () => {
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'audit.customer.export',
        preflight: PREFLIGHT_ALLOW,
        onConfirm: vi.fn(),
        onExecute: vi.fn(),
      }),
    );
    expect(mounted.host.querySelector('[data-ottili-preflight-ai]')).toBeNull();
  });

  it('renders the diff/undo affordance for a saved-view-affected action', () => {
    const saved: SavedView = {
      viewId: 'view_1',
      productId: 'accounts',
      resourceType: 'account',
      scope: 'user',
      name: 'Open accounts',
      columns: [{ columnId: 'name', visible: true, order: 0 }],
      filters: { kind: 'and', children: [] },
      sort: [],
      density: 'comfortable',
      version: 3,
    };
    const onUndo = vi.fn();
    mounted = mount(
      createElement(ActionPreflightPanel, {
        actionId: 'views.account.save',
        preflight: PREFLIGHT_ALLOW,
        onConfirm: vi.fn(),
        onExecute: vi.fn(),
        affectedSavedView: {
          saved,
          proposed: { columns: [...saved.columns, { columnId: 'region', visible: true, order: 1 }] },
        },
        onUndo,
      }),
    );
    const host = mounted.host;
    expect(host.querySelector('.ottili-diff')).not.toBeNull();
    const undo = host.querySelector('[data-ottili-preflight-undo]') as HTMLButtonElement | null;
    expect(undo).not.toBeNull();
    act(() => {
      undo?.click();
    });
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
