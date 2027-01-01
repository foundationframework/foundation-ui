/**
 * TASK-0024 generic Flow/Deploy primitives — Blueprint ch. 42/53.
 *
 * This module has no v1, so the file is new, built against hand-built fixtures in the repo's
 * established pattern. It exercises the exported pure logic (the case-insensitive filter, the
 * bounded/dropped-count contract, Control-workflow vocabulary) and, for the components that
 * render real DOM, the SSR render contract via `react-dom/server`'s `renderToString` — the
 * repo's established headless render path (see `execution.test.ts` / `data-primitives.test.ts`),
 * which needs no DOM and no UiProvider (the `useUi()` FALLBACK translate covers it, ch. 57).
 *
 * The interactive gates (live filtering in the real search field, virtualization against a real
 * mounted viewport) are asserted separately in `tests/browser/fleet.spec.ts`; this file stays
 * DOM-free.
 */
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

import { sanitizeTerminalText } from '@ottili/foundation-tui/text';
import {
  EnvironmentBadge,
  LogViewer,
  MODULE_ID,
  filterLogLines,
  type Intent,
} from '@ottili/foundation-ui/fleet';

describe('MODULE_ID', () => {
  it('identifies the subpath module for the behaviour/metadata system', () => {
    expect(MODULE_ID).toBe('ottili.foundation.ui/fleet');
  });
});

describe('filterLogLines — case-insensitive substring filter', () => {
  it('returns every line for an empty or whitespace-only term', () => {
    const lines = ['deploy started', 'health check ok', 'release 1.4 ship'];
    expect(filterLogLines(lines, '')).toEqual(lines);
    expect(filterLogLines(lines, '   ')).toEqual(lines);
  });

  it('matches a term case-insensitively as a substring', () => {
    const lines = ['Deploy started', 'health check ok', 'release 1.4 SHIP'];
    expect(filterLogLines(lines, 'deploy')).toEqual(['Deploy started']);
    expect(filterLogLines(lines, 'ship')).toEqual(['release 1.4 SHIP']);
  });

  it('returns no lines when nothing matches', () => {
    expect(filterLogLines(['one', 'two'], 'three')).toEqual([]);
  });
});

describe('LogViewer — bounded + sanitized + filtered stream', () => {
  it('drops the oldest lines past maxLines and reports the honest gap count', () => {
    const lines = ['a', 'b', 'c', 'd', 'e'];
    const html = renderToString(
      createElement(LogViewer, { lines, maxLines: 3 }),
    );
    // Only the three most recent lines survive the bounded buffer.
    expect(html).toContain('c');
    expect(html).toContain('d');
    expect(html).toContain('e');
    expect(html).not.toContain('>a<');
    expect(html).toContain('line(s) dropped');
  });

  it('sanitizes control sequences so a tool log cannot render a surprise link', () => {
    const malicious = '\u001b]8;;https://evil.invalid/leak\u0007secret\u001b]8;;\u0007';
    const html = renderToString(createElement(LogViewer, { lines: [malicious] }));
    expect(html).not.toContain('\u001b');
    expect(html).not.toContain('evil.invalid');
    expect(html).toContain('secret');
  });

  it('renders the accessible filter field labelled against the catalogue', () => {
    const html = renderToString(createElement(LogViewer, { lines: ['one', 'two'] }));
    expect(html).toContain('type="search"');
    // The EN catalogue resolves the filter label and the search placeholder (ch. 57).
    expect(html).toContain('Filter log');
    expect(html).toContain('Search log…');
    // The field describes the match summary region to assistive technology.
    expect(html).toContain('aria-describedby');
  });
});

describe('EnvironmentBadge — labelled pill with a semantic tone', () => {
  const tone: readonly Intent[] = ['neutral', 'informative', 'success', 'warning', 'danger'];

  it('renders each tone with the matching tone class and a text label', () => {
    for (const intent of tone) {
      const html = renderToString(
        createElement(EnvironmentBadge, { label: 'production', intent }),
      );
      expect(html).toContain(`ottili-badge--${intent}`);
      expect(html).toContain(`data-env-badge-intent="${intent}"`);
      // The meaning is never only the tone: the text label is always in the DOM.
      expect(html).toContain('production');
    }
  });

  it('exposes an explicit accessible label so meaning is not colour alone', () => {
    const html = renderToString(
      createElement(EnvironmentBadge, {
        label: 'production',
        intent: 'danger',
        ariaLabel: 'Production environment is degraded',
      }),
    );
    expect(html).toContain('aria-label="Production environment is degraded"');
  });

  it('omits the dot when dot:false is passed', () => {
    const html = renderToString(
      createElement(EnvironmentBadge, { label: 'staging', intent: 'warning', dot: false }),
    );
    expect(html).not.toContain('ottili-env-badge__dot');
  });
});
