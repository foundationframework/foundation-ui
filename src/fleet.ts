'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./fleet"
//
// The generic Flow/Deploy primitives Foundation owns (Blueprint ch. 42 Flow/Deploy family,
// ch. 53 Foundation Console ownership table).
//
// Ch. 53's component-ownership table is the boundary this module is drawn along: deployment,
// fleet, environment and release-comparison *semantics* belong to Platform Console/Cloud UI, so
// Foundation owns only the domain-free shapes every product composes and nothing that carries
// Console meaning. Concretely this module ships the two genuinely Foundation-generic primitives
// the family is missing:
//
//   - a Log viewer (bounded + virtualized + filterable text stream);
//   - a generic status/Environment-badge primitive (a labelled pill with a semantic tone).
//
// The rest of the ch. 42 Flow/Deploy family is deliberately NOT built here because ch. 53 gives
// it to Console/Cloud product surfaces (they may compose the generic primitives):
//
//   - Node canvas -> the Flows product surface (Flow-editor-specific);
//   - Console-specific Release diff -> Platform Console (composes the generic `Diff` from
//     TASK-0017 `./data.ts`);
//   - Rollback dialog -> Platform Console/Cloud UI (deployment-specific copy).
//
// The decision and its chapter citation are recorded in GAP_AUDIT.md `## TASK-0024`. The generic
// Timeline (TASK-0016) and Diff (TASK-0017) in `./data.ts` are the *existing* Foundation
// timeline/diff primitives this family reuses — no second timeline or diff is built here.
//
// This is a NEW-BUILD module (no v1 source exists for a browseable log or an environment badge
// anywhere in `ottili-platform/packages/foundation/ui/src/`). Log text safety, bounding and row
// virtualization deliberately share the Terminal/stream-viewer implementation from TASK-0023
// (`./execution.ts`): `sanitizeTerminalText` from `@ottili/foundation-tui` and
// `computeVirtualWindow` from `./grid-columns.js` — the same helpers `TerminalView` uses — so the
// platform never ships two log/terminal answers. The badge reuses the canonical intent vocabulary
// from `@ottili/foundation-contracts/renderer` (the same `Intent` `Status.tsx` from TASK-0017
// composes) rather than declaring a parallel tone set.
//
// JSX-free (this package's convention — `React.createElement` only), named exports only, never
// `export *` (ch. 14). Default Foundation-owned copy routes through the `useUi()` message
// catalogue with new `foundation.fleet.*` EN+DE keys (ch. 57); product copy stays a
// caller-supplied prop.

import { createElement, useEffect, useId, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { CSSProperties } from 'react';
import type { Intent } from '@ottili/foundation-contracts/renderer';
import { sanitizeTerminalText } from '@ottili/foundation-tui/text';
import { computeVirtualWindow } from './grid-columns.js';
import { classNames as cx } from './primitives.js';
import { useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/fleet' as const;

// Re-export the shared semantic-intent vocabulary this module composes, so a caller reaches it
// from the same subpath that renders the badge (named export only, ch. 14).
export type { Intent } from '@ottili/foundation-contracts/renderer';

/** The default mono row height the log virtualizer assumes when a caller does not supply one. */
export const LOG_DEFAULT_ROW_HEIGHT = 20 as const;
/** The default scroll-viewport height, in px. */
export const LOG_DEFAULT_VIEWPORT_HEIGHT = 320 as const;
/** Rows rendered beyond the visible viewport by default so scrolling does not flash empty space. */
export const LOG_DEFAULT_OVERSCAN = 6 as const;

/**
 * Case-insensitive substring filter over a log's text lines.
 *
 * An empty/whitespace-only term matches every line (a cleared or empty search is not a filter).
 * Domain-free: no product vocabulary, no key names — a caller searches for the text they care
 * about and Foundation matches it. Kept as a pure exported function so the filter contract is
 * unit-testable without a DOM and the component can rely on it for its rendered window.
 */
export function filterLogLines(lines: readonly string[], term: string): string[] {
  const needle = term.trim().toLowerCase();
  if (needle === '') return lines.slice();
  return lines.filter((line) => line.toLowerCase().includes(needle));
}

export interface LogViewerProps {
  /** The log lines to render (bounded upstream or by `maxLines` here). */
  readonly lines: readonly string[];
  /**
   * When provided, only the most recent `maxLines` lines render (a bounded buffer). Dropped lines
   * are counted and surfaced as a gap notice rather than silently absent, so a live producer that
   * outruns the viewer tells the reader the truth.
   */
  readonly maxLines?: number;
  /** A completed-stream drop count to add to any `maxLines` drops (e.g. from `LineStream`). */
  readonly droppedCount?: number;
  /** Accessible name for the log region; defaults to the catalogue's application-log label. */
  readonly label?: string;
  /** Accessible name for the filter field; defaults to the catalogue's filter label. */
  readonly filterLabel?: string;
  /** Placeholder text inside the filter field; defaults to the catalogue's search placeholder. */
  readonly filterPlaceholder?: string;
  /** Initial filter term when the viewer starts with a search already applied. */
  readonly initialFilter?: string;
  /**
   * CSS max-block-size of the scroll viewport, in px. Defaults to
   * `LOG_DEFAULT_VIEWPORT_HEIGHT`.
   */
  readonly viewportHeight?: number;
  /** Pixel row height used by virtualization; defaults to `LOG_DEFAULT_ROW_HEIGHT`. */
  readonly rowHeight?: number;
  /** Rows rendered beyond the visible viewport; defaults to `LOG_DEFAULT_OVERSCAN`. */
  readonly overscan?: number;
  readonly className?: string;
}

/**
 * A generic, bounded, virtualized and filterable log viewer (ch. 42 Log viewer, ch. 53 generic
 * log primitive — Foundation owns the domain-free data slot, not product semantics).
 *
 * The output is first bounded to the most recent `maxLines` (an honest overflow notice reports
 * what dropped), then filtered by the reader's search term (case-insensitive substring), then
 * virtualized with this package's `computeVirtualWindow` — the same row-window math the DataGrid
 * and the TASK-0023 `TerminalView` use — so only the visible window plus `overscan` mounts DOM
 * rows and the scrollbar stays truthful. Every line is passed through
 * `@ottili/foundation-tui` `sanitizeTerminalText` before it reaches the DOM, so a control
 * sequence or OSC-8 hyperlink embedded in a tool's log is stripped rather than followed or
 * rendered as garbage.
 *
 * The filter field is a real, labelled search input; the result summary (and the honest
 * "no matches" state) are announced via `role="status"` so a screen-reader user is told the
 * filter outcome, never left guessing from an emptied pane. Clearing the search restores every
 * visible line.
 */
export function LogViewer(props: LogViewerProps): ReactElement {
  const { translate } = useUi();
  const rowHeight = props.rowHeight ?? LOG_DEFAULT_ROW_HEIGHT;
  const overscan = props.overscan ?? LOG_DEFAULT_OVERSCAN;
  const viewportHeight = props.viewportHeight ?? LOG_DEFAULT_VIEWPORT_HEIGHT;
  const [filterTerm, setFilterTerm] = useState(props.initialFilter ?? '');
  const [scrollTop, setScrollTop] = useState(0);
  // Hydration-safe id for the filter field association (`htmlFor`/`aria-describedby`): `useId`
  // is stable across server and client renders, unlike a generated random suffix.
  const idPrefix = useId();

  // Bound the source so a live producer cannot grow the DOM without limit; count what dropped so
  // the reader is told, never left with a silent gap. Filtering happens after bounding.
  const bounded =
    props.maxLines === undefined || props.maxLines <= 0
      ? props.lines
      : props.lines.slice(-props.maxLines);
  const droppedHere =
    props.maxLines === undefined || props.maxLines <= 0
      ? 0
      : Math.max(0, props.lines.length - props.maxLines);

  // Sanitize + filter once per render pass, before anything reaches the DOM. Sanitising first
  // keeps the filter matching the same text the reader sees (a stripped ESC is not searchable).
  const sanitizedLines = useMemo(
    () => bounded.map((line) => sanitizeTerminalText(line)),
    [bounded],
  );
  const filteredLines = useMemo(
    () => filterLogLines(sanitizedLines, filterTerm),
    [sanitizedLines, filterTerm],
  );

  // A log starts at its newest line (the newest output is what an operator wants to see first)
  // and keeps following while the reader stays at the tail. An explicit scroll up moves the
  // reader out of follow mode, and running a filter grounds the view at the first match instead.
  const isFiltering = filterTerm.trim() !== '';
  const atBottomRef = useRef(true);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (isFiltering) return;
    const node = viewportRef.current;
    if (node === null) return;
    const atBottom = node.scrollHeight - node.scrollTop - node.clientHeight < rowHeight * 2;
    if (atBottom || atBottomRef.current) {
      node.scrollTop = node.scrollHeight;
      atBottomRef.current = true;
    } else {
      atBottomRef.current = false;
    }
  }, [filteredLines.length, isFiltering, rowHeight]);

  // The scrolled window — the same math the DataGrid and TerminalView use for row virtualization.
  const virtualWindow = useMemo(
    () =>
      computeVirtualWindow({
        rowCount: filteredLines.length,
        rowHeight,
        viewportHeight: viewportHeight > 0 ? viewportHeight : 1,
        scrollTop,
        overscan,
      }),
    [filteredLines.length, rowHeight, viewportHeight, scrollTop, overscan],
  );

  const label = props.label ?? translate('foundation.fleet.log.label');
  const filterLabel = props.filterLabel ?? translate('foundation.fleet.log.filter.label');
  const filterPlaceholder =
    props.filterPlaceholder ?? translate('foundation.fleet.log.filter.placeholder');

  const gapCount = (props.droppedCount ?? 0) + droppedHere;
  const gapNotice =
    gapCount > 0
      ? translate('foundation.execution.terminal.gap', { count: gapCount })
      : null;
  const hasMatches = filteredLines.length > 0;
  const matchSummary = hasMatches
    ? translate('foundation.fleet.log.filter.matches', { count: filteredLines.length })
    : translate('foundation.fleet.log.filter.no_matches');

  const viewportStyle: CSSProperties = { maxBlockSize: `${viewportHeight}px` };

  return createElement(
    'div',
    { className: cx('ottili-log-viewer', props.className), 'data-ottili-log': '' },
    createElement(
      'div',
      { className: 'ottili-log-viewer__toolbar' },
      createElement(
        'div',
        { className: 'ottili-log-viewer__filter' },
        createElement(
          'label',
          { className: 'ottili-log-viewer__filter-label', htmlFor: `${idPrefix}-filter` },
          filterLabel,
        ),
        createElement('input', {
          id: `${idPrefix}-filter`,
          type: 'search',
          className: 'ottili-log-viewer__filter-input',
          placeholder: filterPlaceholder,
          value: filterTerm,
          'aria-describedby': `${idPrefix}-summary`,
          onChange: (event: React.SyntheticEvent<HTMLInputElement>) => {
            setFilterTerm(event.currentTarget.value);
            setScrollTop(0);
          },
        }),
        filterTerm === ''
          ? null
          : createElement(
              'button',
              {
                type: 'button',
                className: 'ottili-log-viewer__clear',
                'aria-label': translate('foundation.fleet.log.filter.clear'),
                onClick: () => {
                  setFilterTerm('');
                  setScrollTop(0);
                },
              },
              '×',
            ),
      ),
      createElement(
        'div',
        {
          id: `${idPrefix}-summary`,
          className: 'ottili-log-viewer__summary',
          role: 'status',
          'aria-live': 'polite',
        },
        matchSummary,
      ),
    ),
    createElement(
      'div',
      {
        ref: viewportRef,
        className: 'ottili-log-viewer__viewport',
        role: 'log',
        'aria-label': label,
        style: viewportStyle,
        tabIndex: 0,
        onScroll: (event: React.SyntheticEvent<HTMLDivElement>) => {
          const node = event.currentTarget;
          const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - rowHeight;
          atBottomRef.current = atBottom;
          setScrollTop(node.scrollTop);
        },
      },
      gapNotice === null
        ? null
        : createElement('p', { className: 'ottili-log-viewer__gap', role: 'status' }, gapNotice),
      wrapLogWindow(filteredLines, virtualWindow, rowHeight),
    ),
  );
}

/** Assembles the virtualized log window with truthful top/bottom padding. */
function wrapLogWindow(
  lines: readonly string[],
  windowShape: { startIndex: number; endIndex: number; paddingTop: number },
  rowHeight: number,
): ReactElement {
  const renderedWindow = lines.slice(windowShape.startIndex, windowShape.endIndex + 1);
  return createElement(
    'div',
    {
      className: 'ottili-log-viewer__inner',
      style: { paddingTop: `${windowShape.paddingTop}px` },
    },
    ...renderedWindow.map((line, index) =>
      createElement(
        'pre',
        {
          key: windowShape.startIndex + index,
          className: 'ottili-log-viewer__line',
          style: { minBlockSize: `${rowHeight}px` },
          'data-log-line-index': windowShape.startIndex + index,
        },
        line,
      ),
    ),
    // Padding-bottom keeps the scroll range equal to the full dataset (the DataGrid rationale).
    createElement('div', {
      className: 'ottili-log-viewer__spacer',
      style: {
        blockSize: `${Math.max(0, lines.length - windowShape.endIndex - 1) * rowHeight}px`,
      },
    }),
  );
}

export interface EnvironmentBadgeProps {
  /** The badge's accessible label — the environment/status text (product copy). */
  readonly label: string;
  /**
   * The semantic tone, drawn from the shared `Intent` vocabulary in
   * `@ottili/foundation-contracts/renderer` (the same tones `Status`/`StatusPill` from
   * TASK-0017 use) — never a colour. A colour, where present, is a token's job.
   */
  readonly intent: Intent;
  /** Optional brief text announcing meaning beyond the label (read by assistive tech only). */
  readonly ariaLabel?: string;
  /** Optional leading glyph; defaults to the shared status dot. Omitted → no glyph. */
  readonly dot?: boolean;
  readonly className?: string;
}

/**
 * A generic status/Environment-badge primitive (ch. 42 Environment badge, ch. 53 generic
 * Foundation primitive). A labelled pill whose semantic tone comes from the shared
 * `Intent` vocabulary — color-independent by construction, because the *label is text*: the
 * meaning is always stated, never left to a colour alone (§14.17 / the chart-palette rule).
 *
 * Deployment/fleet/environment *semantics* (which environment, what the badge reports) belong to
 * Platform Console/Cloud UI; Foundation renders only the labelled, toned pill a product composes
 * with its own label.
 */
export function EnvironmentBadge(props: EnvironmentBadgeProps): ReactElement {
  return createElement(
    'span',
    {
      className: cx('ottili-badge', 'ottili-env-badge', `ottili-badge--${props.intent}`, props.className),
      'data-env-badge': '',
      'data-env-badge-intent': props.intent,
      'aria-label': props.ariaLabel ?? props.label,
    },
    props.dot === undefined || props.dot
      ? createElement('span', { className: 'ottili-env-badge__dot', 'aria-hidden': 'true' })
      : null,
    props.label,
  );
}
