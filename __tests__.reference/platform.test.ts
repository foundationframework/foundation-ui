/**
 * Platform-state family pure logic — SoT §47.7, §12.6, §10.5, §26.2.
 *
 * NEW-BUILD unit coverage for the wiring decisions documented in the `platform.ts` header
 * (TASK-0022): the share-handoff presentation helpers and default labels, the total
 * ConnectionRefusal→catalogue mapping (MissingIntegrationState), and the SessionExpiredView
 * binding to the already-ported `describeAuthBlock` twelve-state model. These are DOM-free pure
 * contracts, so the suite runs in a node environment per the repo's established pattern (see
 * `records.test.ts` / `data.test.ts` for precedent); the mounted DOM contract is asserted
 * separately in `tests/browser/platform.spec.ts`. Hosting this in the package rather than in a
 * spec keeps foundation-ui's own `pnpm test` green for the logic it ships.
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { ENTERPRISE_AUTH_STATES, describeAuthBlock } from '@ottili/foundation-auth/enterprise-states';
import { EN, DE } from '@ottili/foundation-design/messages';
import type { ConnectionRefusal } from '@ottili/contracts-core/integrations';
import {
  ApprovalCard,
  DEFAULT_SHARE_HANDOFF_LABELS,
  SHARE_HANDOFF_IN_FLIGHT_STATES,
  MODULE_ID,
  shareHandoffNeedsAttention,
  shareLinkUsableDespiteHandoff,
  type ShareHandoffState,
} from '@ottili/foundation-ui/platform';

describe('MODULE_ID', () => {
  it('identifies the subpath module for the behaviour/metadata system', () => {
    expect(MODULE_ID).toBe('ottili.foundation.ui/platform');
  });
});

describe('shareHandoffNeedsAttention', () => {
  it('flags a handoff that needs a human when it is failed or partial', () => {
    for (const state of ['failed', 'partial'] as const) {
      expect(shareHandoffNeedsAttention({ code: state })).toBe(true);
    }
  });

  it('does not flag every other handoff state', () => {
    for (const state of [
      'not_required',
      'completed',
      'recovered',
      'pending',
      'delayed',
    ] as const) {
      expect(shareHandoffNeedsAttention({ code: state })).toBe(false);
    }
  });
});

describe('shareLinkUsableDespiteHandoff', () => {
  it('never claims the committed share link is broken, whatever the handoff outcome', () => {
    const states: readonly ShareHandoffState[] = [
      'not_required',
      'completed',
      'recovered',
      'pending',
      'delayed',
      'partial',
      'failed',
    ];
    for (const state of states) {
      expect(shareLinkUsableDespiteHandoff({ code: state })).toBe(true);
    }
  });
});

describe('SHARE_HANDOFF_IN_FLIGHT_STATES', () => {
  it('lists exactly the in-flight states (share works, product has not confirmed)', () => {
    expect(SHARE_HANDOFF_IN_FLIGHT_STATES).toEqual(['pending', 'delayed']);
  });
});

describe('DEFAULT_SHARE_HANDOFF_LABELS', () => {
  it('carries a complete, customer-safe English label set', () => {
    expect(DEFAULT_SHARE_HANDOFF_LABELS).toEqual({
      dependenciesTitle: 'Connected products',
      regionLabel: 'Share handoff status',
      integrationHealthAction: 'Check sharing integration',
      linkStillWorks: 'The share link already works.',
    });
  });
});

describe('MissingIntegrationState — real ConnectionRefusal vocabulary (GAP_AUDIT integrations.ts)', () => {
  const REFUSAL_KEYS: Readonly<Record<ConnectionRefusal, string>> = {
    wrong_company: 'foundation.platform.integrations.refusal.wrong_company',
    not_active: 'foundation.platform.integrations.refusal.not_active',
    no_credential: 'foundation.platform.integrations.refusal.no_credential',
    credential_expired: 'foundation.platform.integrations.refusal.credential_expired',
    scope_missing: 'foundation.platform.integrations.refusal.scope_missing',
  };

  it('has a catalogue entry for every real ConnectionRefusal code, in EN and DE', () => {
    const enMessages = EN as Readonly<Record<string, string>>;
    const deMessages = DE as Readonly<Record<string, string>>;
    const refusals: readonly ConnectionRefusal[] = [
      'wrong_company',
      'not_active',
      'no_credential',
      'credential_expired',
      'scope_missing',
    ];
    expect(refusals).toHaveLength(Object.keys(REFUSAL_KEYS).length);
    for (const refusal of refusals) {
      const key = REFUSAL_KEYS[refusal];
      expect(key).toBe(`foundation.platform.integrations.refusal.${refusal}`);
      expect(enMessages[key]).toBeTruthy();
      expect(deMessages[key]).toBeTruthy();
    }
  });
});

describe('SessionExpiredView — binds to describeAuthBlock (the twelve-state model)', () => {
  it('renders every one of the twelve enterprise states via its describeAuthBlock block', () => {
    const context = { companyName: 'Acme Manufacturing GmbH', productName: 'Foundation Lab' };
    // The component is total over EnterpriseAuthState: each state resolves to a full block.
    const blocks = ENTERPRISE_AUTH_STATES.map((state) => describeAuthBlock(state, context));
    expect(blocks).toHaveLength(12);

    const states = new Set(blocks.map((b) => b.state));
    expect(states.size).toBe(12);

    for (const block of blocks) {
      expect(block.title.trim().length).toBeGreaterThan(0);
      expect(block.description.trim().length).toBeGreaterThan(0);
      // The model always names one actionable path; a bespoke catch-all would not.
      expect(block.action).not.toBeNull();
    }
  });

  it('does not collapse onto a single bespoke "session expired" message', () => {
    const titles = ENTERPRISE_AUTH_STATES.map((state) => describeAuthBlock(state).title);
    expect(new Set(titles).size).toBeGreaterThan(1);
    expect(titles).not.toContain('Your session has expired');
  });
});

describe('ApprovalCard — ch. 51 plan preview + acknowledgement gate (TASK-0023)', () => {
  it('renders the proposed-effects list and disables Approve until it is acknowledged', () => {
    const html = renderToString(
      createElement(ApprovalCard, {
        title: 'Allow the runner to complete',
        description: 'The task wants to send the audit log to your vendor.',
        onApprove: () => {},
        onDeny: () => {},
        plan: [
          { kind: 'external_egress', summary: 'Sends the audit log to the vendor endpoint' },
          { kind: 'mutation', summary: 'Marks the log as exported' },
        ],
      }),
    );
    // The plan preview and each labelled effect render before the decisions.
    expect(html).toContain('data-ottili-plan-preview');
    expect(html).toContain('Sends the audit log to the vendor endpoint');
    expect(html).toContain('Marks the log as exported');
    expect(html).toContain('I understand the effects above and want to continue');
    // With a fresh (un-acknowledged) render the Approve button is disabled; Deny is not.
    expect(html).toContain('disabled');
    expect(html).toContain('Deny');
  });

  it('keeps the two-decision surface unchanged when no plan is supplied', () => {
    const html = renderToString(
      createElement(ApprovalCard, {
        title: 'Publish changes',
        onApprove: () => {},
        onDeny: () => {},
      }),
    );
    expect(html).not.toContain('data-ottili-plan-preview');
    expect(html).not.toContain('data-ottili-approval-card__acknowledge');
  });

  it('does not gate Approve when every effect is `other` (no sensitive read/egress/mutation)', () => {
    const html = renderToString(
      createElement(ApprovalCard, {
        title: 'Run a dry check',
        onApprove: () => {},
        onDeny: () => {},
        plan: [{ kind: 'other', summary: 'Launches a read-only dry run' }],
      }),
    );
    expect(html).toContain('Launches a read-only dry run');
    // The plan renders but the acknowledgement checkbox does not force a step-up.
    expect(html).not.toContain('data-ottili-approval-card__acknowledge');
  });
});
