/**
 * Command surface renderer — observability wiring (GAP-24, PASS 2/3 EXPAND).
 *
 * The renderer is presentation only, but presentation is not silent. ch. 17 and the WIRING.md
 * row for this surface require a structured event with request_id, trace_id, company_id and
 * actor on every consent approval and withdrawal, so an audit trail can be built from the
 * telemetry stream alone without a second lookup. This test pins that contract at the
 * renderer boundary: an absent sink emits nothing, a present sink emits once per action with
 * the scope it names, and the raw permission or capability name never reaches the event.
 *
 * Written first; all expected to fail until the implementation lands.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { render, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
import { CommandSurfaceConsent } from '@ottili/foundation-ui/command-surface';
import { RecordingSink } from '@ottili/foundation-core/observability';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const item = (over: Partial<{ consent_id: string; scope: string; granted: boolean; legal_basis: string; actor_ref: string; granted_at?: string }> = {}) => ({
  consent_id: 'c1',
  scope: 'office:ai',
  granted: false,
  legal_basis: 'consent',
  actor_ref: 'usr_1',
  ...over,
});

describe('CommandSurfaceConsent — observability wiring', () => {
  it('emits nothing when no sink is wired (a renderer without a collector still renders)', () => {
    R(createElement(CommandSurfaceConsent, {
      items: [item()],
      onApprove: () => {},
      onWithdraw: () => {},
    }));
    // No sink, no trace: the gate renders and nothing is emitted. The test asserts by absence
    // of a throw rather than by spying on a sink that was never supplied.
    expect(document.querySelector('.ottili-command-surface__consent')).toBeTruthy();
  });

  it('emits a grant event carrying the scope and the four identifiers when the actor approves', () => {
    const approve = vi.fn();
    const sink = new RecordingSink();
    R(createElement(CommandSurfaceConsent, {
      items: [item()],
      onApprove: approve,
      sink,
      trace: { requestId: 'req_9', traceId: 'trc_9' },
      company_id: 'c_acme',
    }));
    const button = document.querySelector('.ottili-command-surface__consent-act') as HTMLButtonElement;
    expect(button.getAttribute('disabled')).toBeNull();
    act(() => { fireEvent.click(button); });
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve.mock.calls[0][0]).toBe('office:ai');
    const events = sink.events();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      name: 'foundation.consents.grant',
      scope: 'office:ai',
      requestId: 'req_9',
      traceId: 'trc_9',
      company_id: 'c_acme',
      cid: 'c_acme',
      actor: 'usr_1',
    });
  });

  it('emits a withdraw event — never a silent unset — when the actor presses Withdraw', () => {
    const withdraw = vi.fn();
    const sink = new RecordingSink();
    R(createElement(CommandSurfaceConsent, {
      items: [item({ granted: true, granted_at: '2026-10-01T00:00:00.000Z' })],
      onWithdraw: withdraw,
      sink,
      trace: { requestId: 'req_10', traceId: 'trc_10' },
      company_id: 'c_acme',
    }));
    // A granted record renders "Withdraw" and the button is *enabled*: a withdrawal is a
    // versioned record, not a silent unset (ch. 14), so the actor must be able to press it.
    // The pass-12 test caught the old defect, where the button was disabled on a granted
    // record and the only consent surface in the shell could not revoke anything.
    const button = document.querySelector('.ottili-command-surface__consent-act') as HTMLButtonElement;
    expect(button.getAttribute('disabled')).toBeNull();
    act(() => { fireEvent.click(button); });
    expect(withdraw).toHaveBeenCalledTimes(1);
    expect(withdraw.mock.calls[0][0]).toBe('office:ai');
    const events = sink.events();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      name: 'foundation.consents.withdraw',
      scope: 'office:ai',
      requestId: 'req_10',
      traceId: 'trc_10',
      company_id: 'c_acme',
      cid: 'c_acme',
      actor: 'usr_1',
    });
  });

  it('never leaks a permission or capability identifier into a consent event', () => {
    const approve = vi.fn();
    const sink = new RecordingSink();
    // The legal_basis is the actor-facing rationale; the scope is the scope. Neither is a raw
    // permission or capability identifier, so both may appear. What must NOT appear is the
    // internal reason code that the backend attaches to a blocked state.
    R(createElement(CommandSurfaceConsent, {
      items: [item({ scope: 'office:ai', legal_basis: 'consent for ai processing' })],
      onApprove: approve,
      sink,
      trace: { requestId: 'req_11', traceId: 'trc_11' },
      company_id: 'c_acme',
    }));
    act(() => { fireEvent.click(document.querySelector('.ottili-command-surface__consent-act') as HTMLButtonElement); });
    const text = JSON.stringify(sink.events());
    expect(text).not.toMatch(/capability_id|reason_code:|perm:/);
    expect(text).toContain('office:ai');
  });
});
