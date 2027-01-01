/**
 * TASK-0023 generic AI-execution primitives — Blueprint ch. 42/51/53.
 *
 * This module has no v1, so the file is new, built against hand-built fixtures in the repo's
 * established pattern. It exercises the exported pure logic (the ANSI-safe sanitisation reuse,
 * the bounded/dropped-count contract, the `needsAcknowledgment` policy predicate) and, for the
 * components that render real DOM, the SSR render contract via `react-dom/server`'s
 * `renderToString` — the repo's established headless render path (see `data-primitives.test.ts`),
 * which needs no DOM and no UiProvider (the `useUi()` FALLBACK translate covers it, ch. 57).
 *
 * The interactive gates (approve disabled until acknowledged, follow-tail auto-scroll) are
 * asserted separately in `tests/browser/execution.spec.ts`; this file stays DOM-free.
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { sanitizeTerminalText } from '@ottili/foundation-tui/text';
import {
  ArtifactReference,
  CostUsage,
  MODULE_ID,
  PlanPreview,
  TerminalView,
  needsAcknowledgment,
  type ProposedEffect,
} from '@ottili/foundation-ui/execution';

describe('MODULE_ID', () => {
  it('identifies the subpath module for the behaviour/metadata system', () => {
    expect(MODULE_ID).toBe('ottili.foundation.ui/execution');
  });
});

describe('ANSI-safe sanitisation (reuses @ottili/foundation-tui/text)', () => {
  it('strips a C0 control character from the output', () => {
    expect(sanitizeTerminalText('line one\x07line two')).toBe('line oneline two');
  });

  it('strips an ESC clear-screen sequence rather than rendering it as garbage', () => {
    expect(sanitizeTerminalText('before\u001b[2Jafter')).not.toContain('\u001b');
    expect(sanitizeTerminalText('before\u001b[2Jafter')).toBe('beforeafter');
  });

  it('strips the OSC-8 hyperlink form so a tool log cannot become a clickable link', () => {
    const htmlOsc = '\u001b]8;;https://example.invalid/leak\u0007secret\u001b]8;;\u0007';
    const cleaned = sanitizeTerminalText(htmlOsc);
    expect(cleaned).not.toContain('\u001b');
    expect(cleaned).not.toContain('example.invalid');
    expect(cleaned).toContain('secret');
  });
});

describe('TerminalView — bounded buffer + virtualized window', () => {
  it('drops the oldest lines past maxLines and reports the honest gap count', () => {
    const lines = ['a', 'b', 'c', 'd', 'e'];
    const html = renderToString(
      createElement(TerminalView, { lines, maxLines: 3, followTail: false }),
    );
    // Only the most recent three lines remain; the two dropped are surfaced.
    expect(html).toContain('c');
    expect(html).toContain('d');
    expect(html).toContain('e');
    expect(html).not.toContain('>a<');
    expect(html).not.toContain('>b<');
    expect(html).toContain('dropped');
  });

  it('renders a virtualized window only when the dataset outgrows the viewport', () => {
    const viewportHeight = 60;
    const rowHeight = 20;
    const lines = Array.from({ length: 60 }, (_, i) => `line-${i}`);
    const html = renderToString(
      createElement(TerminalView, {
        lines,
        viewportHeight,
        rowHeight,
        overscan: 0,
        followTail: false,
      }),
    );
    // At scrollTop 0 the visible window is ~3 rows plus 0 overscan, so only a few render.
    expect(html).toContain('line-0');
    expect(html).not.toContain('line-30');
    // The spacer reserves the remaining rows so the scrollbar stays truthful.
    expect(html).toContain('ottili-terminal__spacer');
  });

  it('uses the catalogue terminal label as its accessible name when none is supplied', () => {
    const html = renderToString(
      createElement(TerminalView, { lines: ['x'], followTail: false }),
    );
    expect(html).toContain('aria-label="Terminal output"');
    expect(html).toContain('role="log"');
  });
});

describe('ArtifactReference — labelled, typed, not chat-specific', () => {
  it('renders a labelled, typed reference with the product input as plain data', () => {
    const html = renderToString(
      createElement(ArtifactReference, {
        label: 'Quarterly report',
        kind: 'document',
        uri: 'contracts://acme/reports/q3.pdf',
      }),
    );
    expect(html).toContain('data-artifact-kind="document"');
    expect(html).toContain('Quarterly report');
    expect(html).toContain('contracts://acme/reports/q3.pdf');
    expect(html).toContain('Type'); // the catalogue's label for the kind chip
    expect(html).not.toContain('role="log"'); // never a transcript surface
  });

  it('surfaces the preview slot content and an explicit open action label', () => {
    const html = renderToString(
      createElement(ArtifactReference, {
        label: 'Scope export',
        kind: 'dataset',
        uri: 'https://cdn.invalid/scope.csv',
        preview: createElement('div', { id: 'preview-instance' }, '192 rows'),
        onOpen: () => {},
        openLabel: 'Open file',
      }),
    );
    expect(html).toContain('preview-instance');
    expect(html).toContain('192 rows');
    expect(html).toContain('Open file');
  });
});

describe('CostUsage — a real role="meter"', () => {
  it('renders aria-valuemin/max/now and a numeric readout', () => {
    const html = renderToString(
      createElement(CostUsage, {
        label: 'Model tokens',
        used: 12,
        limit: 1000,
        unit: 'tokens',
        provider: 'gpt-4o',
        dataUseProfile: 'zero-retention',
        cost: 0.42,
        currency: 'USD',
      }),
    );
    expect(html).toContain('role="meter"');
    expect(html).toContain('aria-valuenow="12"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="1000"');
    expect(html).toContain('12 / 1000 tokens');
    expect(html).toContain('gpt-4o');
    expect(html).toContain('Data use: zero-retention');
    expect(html).toContain('Estimated cost');
    expect(html).toContain('USD0.42');
  });

  it('clamps the meter fill to the 0-100% range', () => {
    const html = renderToString(
      createElement(CostUsage, { label: 'Tokens', used: 5000, limit: 100 }),
    );
    expect(html).toContain('inline-size:100%');
  });
});

describe('needsAcknowledgment — ch. 51 same policy as humans', () => {
  it('requires acknowledgment for sensitive reads, external egress and mutations', () => {
    const sensitiveRead: ProposedEffect = { kind: 'sensitive_read', summary: 'reads a vault' };
    const externalEgress: ProposedEffect = { kind: 'external_egress', summary: 'posts harmlessness' };
    const mutation: ProposedEffect = { kind: 'mutation', summary: 'writes a record' };
    expect(needsAcknowledgment([sensitiveRead])).toBe(true);
    expect(needsAcknowledgment([externalEgress])).toBe(true);
    expect(needsAcknowledgment([mutation])).toBe(true);
  });

  it('does not require acknowledgment for an `other` effect on its own', () => {
    expect(needsAcknowledgment([{ kind: 'other', summary: 'informs only' }])).toBe(false);
  });
});

describe('PlanPreview — the ch. 51 proposed-effects list', () => {
  it('labels each non-other effect with its catalogue kind and keeps the summary', () => {
    const effects: readonly ProposedEffect[] = [
      { kind: 'sensitive_read', summary: 'Read the customer vault', detail: '3 records' },
      { kind: 'other', summary: 'Launches a read-only dry run' },
    ];
    const html = renderToString(createElement(PlanPreview, { effects }));
    expect(html).toContain('data-ottili-plan-preview');
    expect(html).toContain('Plan and proposed effects');
    expect(html).toContain('Reads data outside the safety boundary');
    expect(html).toContain('Read the customer vault');
    expect(html).toContain('3 records');
    expect(html).toContain('Launches a read-only dry run');
  });
});
