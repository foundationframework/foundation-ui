'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./execution"
//
// The generic AI/Execution primitives Foundation owns (Blueprint ch. 42 AI/Execution family,
// ch. 51 AI-native UX, ch. 53 Foundation TUI ownership table).
//
// Ch. 53's component-ownership table is the boundary this module is drawn along: Foundation
// owns the *domain-free, generic* execution primitives that any product (Rooke included)
// composes, and owns nothing that carries product or chat semantics. Concretely this module
// ships:
//
//   - a generic Terminal/stream viewer (bounded + virtualized output, ANSI-safe rendering);
//   - a generic Artifact/Evidence display (a labelled, typed reference to an external resource
//     with a preview slot — NOT chat-specific);
//   - a generic Cost/usage indicator (labels model/provider and the data-use profile per ch. 51);
//   - the ch. 51 'plan and proposed effects' preview shape, composed into the TASK-0022
//     `ApprovalCard` (see `./platform.ts`).
//
// Chat transcript, tool-call renderer and plan/reason view are DELIBERATELY NOT built here: the
// ch. 53 table gives those to Rooke's `packages/rooke-ui` ("Chat transcript, tool call,
// plan/reason view, run timeline, task/Bimbo/project semantics | Rooke packages/rooke-ui |
// Rooke product semantics; may compose Foundation primitives"). The decision and its chapter
// citation are recorded in GAP_AUDIT.md `## TASK-0023`.
//
// This is a NEW-BUILD module (no v1 source exists for terminal/artifact/evidence/cost anywhere
// in `ottili-platform/packages/foundation/ui/src/`). Terminal text safety reuses the canonical
// `@ottili/foundation-tui` pure logic rather than shipping a second answer: `sanitizeTerminalText`
// strips C0/C1 control characters, ESC sequences and the OSC hyperlink form. Row virtualization
// reuses this package's own `grid-columns.computeVirtualWindow` (the same math the DataGrid
// uses). The bounded-buffer contract that a live producer needs is carried here so this web
// viewer owns its DOM bound independently of the (terminal-output) `LineStream`.
//
// JSX-free (this package's convention — `React.createElement` only), named exports only, never
// `export *` (ch. 14). Default Foundation-owned copy routes through the `useUi()` message
// catalogue with new `foundation.execution.*` EN+DE keys (ch. 57); product copy stays a
// caller-supplied prop.

import { createElement, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { CSSProperties } from 'react';
import { sanitizeTerminalText } from '@ottili/foundation-tui/text';
import { computeVirtualWindow } from './grid-columns.js';
import { Button, classNames as cx } from './primitives.js';
import { useUi } from './theme.js';

export const MODULE_ID = 'ottili.foundation.ui/execution' as const;

/** The default mono row height the virtualizer assumes when a caller does not supply one. */
export const TERMINAL_DEFAULT_ROW_HEIGHT = 20 as const;
/** The default scroll-viewport height, in px. */
export const TERMINAL_DEFAULT_VIEWPORT_HEIGHT = 320 as const;
/** Rows rendered beyond the visible viewport by default so scrolling does not flash empty space. */
export const TERMINAL_DEFAULT_OVERSCAN = 6 as const;

// ---------------------------------------------------------------- Terminal/stream viewer (ch. 42)

export interface TerminalViewProps {
  /** The output lines to render (bounded upstream or by `maxLines` here). */
  readonly lines: readonly string[];
  /**
   * When provided, only the most recent `maxLines` lines render (a bounded buffer). Dropped lines
   * are counted and surfaced as a gap notice rather than silently absent, so a live producer that
   * outruns the viewer tells the reader the truth.
   */
  readonly maxLines?: number;
  /** A completed-stream drop count to add to any `maxLines` drops (e.g. from `LineStream`). */
  readonly droppedCount?: number;
  /** Follow the tail: announce new lines (`aria-live`) and auto-scroll to the newest line. */
  readonly followTail?: boolean;
  /** Accessible name for the stream region; defaults to the catalogue's terminal label. */
  readonly label?: string;
  /**
   * CSS max-block-size of the scroll viewport, in px. Defaults to
   * `TERMINAL_DEFAULT_VIEWPORT_HEIGHT`.
   */
  readonly viewportHeight?: number;
  /** Pixel row height used by virtualization; defaults to `TERMINAL_DEFAULT_ROW_HEIGHT`. */
  readonly rowHeight?: number;
  /** Rows rendered beyond the visible viewport; defaults to `TERMINAL_DEFAULT_OVERSCAN`. */
  readonly overscan?: number;
  readonly className?: string;
}

/**
 * A generic, bounded and virtualized terminal/stream viewer (ch. 42 Terminal/stream, ch. 53
 * generic stream primitive — Foundation owns the domain-free data slot, not product semantics).
 *
 * Every line is passed through `sanitizeTerminalText` before it reaches the DOM, so a control
 * sequence or OSC-8 hyperlink embedded in output is stripped rather than followed/executed (an
 * untrusted tool's log must never become a clickable link or render as garbage). Output is
 * virtualized with this package's `computeVirtualWindow`: only the visible window plus
 * `overscan` mounts DOM rows, and padding reserves the remaining lines so the scrollbar stays
 * truthful. `followTail` makes the region a polite live region and keeps the newest line in view
 * without fighting an explicit scroll to review history.
 */
export function TerminalView(props: TerminalViewProps): ReactElement {
  const { translate } = useUi();
  const rowHeight = props.rowHeight ?? TERMINAL_DEFAULT_ROW_HEIGHT;
  const overscan = props.overscan ?? TERMINAL_DEFAULT_OVERSCAN;
  const viewportHeight = props.viewportHeight ?? TERMINAL_DEFAULT_VIEWPORT_HEIGHT;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);

  // Bound the buffer so a live producer cannot grow the DOM without limit; count what dropped so
  // the reader is told, never left with a silent gap.
  const bounded =
    props.maxLines === undefined || props.maxLines <= 0 ? props.lines : props.lines.slice(-props.maxLines);
  const droppedHere =
    props.maxLines === undefined || props.maxLines <= 0
      ? 0
      : Math.max(0, props.lines.length - props.maxLines);

  // Sanitize exactly once per render pass, before anything reaches the DOM.
  const sanitizedLines = useMemo(
    () => bounded.map((line) => sanitizeTerminalText(line)),
    [bounded],
  );

  // The scrolled window — the same math the DataGrid uses for row virtualization.
  const virtualWindow = useMemo(
    () =>
      computeVirtualWindow({
        rowCount: sanitizedLines.length,
        rowHeight,
        viewportHeight: viewportHeight > 0 ? viewportHeight : 1,
        scrollTop,
        overscan,
      }),
    [sanitizedLines.length, rowHeight, viewportHeight, scrollTop, overscan],
  );

  // Auto-follow the tail: when the user is already at (or never left) the bottom, new output
  // keeps the newest line in view. An explicit scroll up moves the reader out of follow mode.
  const wasAtBottom = useRef(true);
  const followTail = props.followTail === true;
  useEffect(() => {
    if (!followTail) return;
    const node = scrollRef.current;
    if (node === null) return;
    const atBottom = node.scrollHeight - node.scrollTop - node.clientHeight < rowHeight * 2;
    if (atBottom || wasAtBottom.current) {
      node.scrollTop = node.scrollHeight;
      wasAtBottom.current = true;
    } else {
      wasAtBottom.current = false;
    }
  }, [sanitizedLines.length, rowHeight, followTail]);

  const label = props.label ?? translate('foundation.execution.terminal.label');
  const gapCount = (props.droppedCount ?? 0) + droppedHere;
  const gapNotice =
    gapCount > 0
      ? translate('foundation.execution.terminal.gap', { count: gapCount })
      : null;

  const renderedWindow = sanitizedLines.slice(virtualWindow.startIndex, virtualWindow.endIndex + 1);

  const viewportStyle: CSSProperties = { maxBlockSize: `${viewportHeight}px` };

  return createElement(
    'div',
    {
      className: cx('ottili-terminal', props.className),
      role: 'log',
      'aria-label': label,
      'aria-live': followTail ? 'polite' : undefined,
      'data-ottili-terminal': '',
    },
    gapNotice === null
      ? null
      : createElement('p', { className: 'ottili-terminal__gap', role: 'status' }, gapNotice),
    createElement(
      'div',
      {
        ref: scrollRef,
        className: 'ottili-terminal__viewport',
        style: viewportStyle,
        // The scroll container is what a keyboard scroller focuses; a scroll region that cannot
        // receive focus is unconsumable to a keyboard-only reader (axe `focusable-element`).
        tabIndex: 0,
        onScroll: (event: React.SyntheticEvent<HTMLDivElement>) => {
          const node = event.currentTarget;
          const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - rowHeight;
          wasAtBottom.current = atBottom;
          setScrollTop(node.scrollTop);
        },
      },
      wrapTerminalWindow(sanitizedLines, virtualWindow, renderedWindow, rowHeight),
    ),
  );
}

/** Assembles the virtualized line window with truthful top/bottom padding. */
function wrapTerminalWindow(
  lines: readonly string[],
  windowShape: ReturnType<typeof computeVirtualWindow>,
  renderedWindow: readonly string[],
  rowHeight: number,
): ReactElement {
  return createElement(
    'div',
    { className: 'ottili-terminal__inner', style: { paddingTop: `${windowShape.paddingTop}px` } },
    ...renderedWindow.map((line, index) =>
      createElement(
        'pre',
        {
          key: windowShape.startIndex + index,
          className: 'ottili-terminal__line',
          style: { minBlockSize: `${rowHeight}px` },
          // Not focusable: the Foundation a11y audit treats any `[tabindex]` element (including
          // `-1`) as interactive and so demands an accessible name, which a bare `<pre>` line
          // cannot truthfully provide. The keyboard scroll surface is the parent `__viewport`
          // (tabIndex 0) and the log is announced via aria-live, so the lines need no focus target.
          'data-terminal-line-index': windowShape.startIndex + index,
        },
        line,
      ),
    ),
    // Padding-bottom keeps the scroll range equal to the full dataset (the DataGrid rationale).
    createElement('div', {
      className: 'ottili-terminal__spacer',
      style: { blockSize: `${Math.max(0, lines.length - windowShape.endIndex - 1) * rowHeight}px` },
    }),
  );
}

// ------------------------------------------------------------------ Artifact/Evidence (ch. 42)

export interface ArtifactReferenceProps {
  /** The artifact's accessible label — product copy, supplied by the caller. */
  readonly label: string;
  /**
   * A machine type tag (e.g. "document", "dataset", "image", "url", "log"). Foundation treats it
   * as an opaque label + `data-kind` marker, never as a vocabulary it interprets — a product can
   * use any stable tag and Foundation renders the same reference surface for all of them.
   */
  readonly kind: string;
  /** The external resource identifier/URI, shown as text. */
  readonly uri: string;
  /** A preview slot for an embed/thumbnail/render supplied by the caller (never chat-specific). */
  readonly preview?: ReactNode;
  /** Accessible alternative text for the preview slot (e.g. for an image embed). */
  readonly previewAlt?: string;
  /** Optional open action. When omitted the reference is informational (no fake link). */
  readonly onOpen?: () => void;
  /** Open control label; defaults to the catalogue's Open action. */
  readonly openLabel?: string;
  readonly className?: string;
}

/**
 * A generic Artifact/Evidence reference (ch. 42 Artifact/Evidence family): a labelled, typed
 * pointer to an external resource with a preview slot. It is deliberately NOT chat-specific — the
 * same reference surface composes into a transcript turn, an audit evidence list, a planning
 * step or a standalone attachment tray. `kind` is an opaque tag (surfaced as a labelled chip and
 * `data-artifact-kind`), never a vocabulary Foundation interprets.
 */
export function ArtifactReference(props: ArtifactReferenceProps): ReactElement {
  const { translate } = useUi();
  const openLabel = props.openLabel ?? translate('foundation.execution.artifact.open');
  return createElement(
    'div',
    {
      className: cx('ottili-artifact', props.className),
      'data-artifact-kind': props.kind,
      'data-ottili-artifact': '',
    },
    createElement(
      'div',
      { className: 'ottili-artifact__meta' },
      createElement(
        'span',
        { className: 'ottili-artifact__badge' },
        createElement('span', { className: 'ottili-visually-hidden' }, translate('foundation.execution.artifact.type')),
        props.kind,
      ),
      createElement('span', { className: 'ottili-artifact__label' }, props.label),
      createElement('span', { className: 'ottili-artifact__uri' }, props.uri),
    ),
    props.preview === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-artifact__preview' },
          props.previewAlt === undefined
            ? null
            : createElement('span', { className: 'ottili-visually-hidden' }, props.previewAlt),
          props.preview,
        ),
    props.onOpen === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-artifact__actions' },
          createElement(
            Button,
            { variant: 'secondary', onClick: props.onOpen, attributes: { 'data-ottili-artifact-open': '' } },
            openLabel,
          ),
        ),
  );
}

// ---------------------------------------------------------------- Cost/usage indicator (ch. 51)

export interface CostUsageProps {
  /** The dimension being measured, e.g. "Tokens" — product copy. */
  readonly label: string;
  /** Current usage along `limit`. */
  readonly used: number;
  /** The allowance limit (denominator); must be > 0. */
  readonly limit: number;
  /** The unit, e.g. "tokens" — product copy, appended to the numeric readout. */
  readonly unit?: string;
  /** Optional model/provider label surfaced per ch. 51 ("label model/provider … when relevant"). */
  readonly provider?: string;
  /** Optional data-use profile label surfaced per ch. 51 ("…and data-use profile when relevant"). */
  readonly dataUseProfile?: string;
  /** Optional absorbed-cost amount, e.g. `0.42` — product copy. */
  readonly cost?: number;
  /** Optional currency code for `cost`, e.g. "USD". */
  readonly currency?: string;
  readonly className?: string;
}

/**
 * A generic cost/usage indicator (ch. 42 Cost/usage, ch. 51 "label model/provider, cost and
 * data-use profile when relevant"). A real `role="meter"` with `aria-valuenow/min/max`, a numeric
 * readout, an optional absorbed cost, and model/provider + data-use profile labels. Foundation
 * renders the shapes; the currencies, units and provider/profile strings are caller data.
 */
export function CostUsage(props: CostUsageProps): ReactElement {
  const { translate } = useUi();
  const percent = props.limit > 0 ? Math.min(100, Math.max(0, (props.used / props.limit) * 100)) : 0;
  const unit = props.unit ?? '';
  const numeric = `${props.used} / ${props.limit}${unit ? ` ${unit}` : ''}`;
  return createElement(
    'div',
    {
      className: cx('ottili-cost-usage', props.className),
      'data-ottili-cost-usage': '',
    },
    createElement(
      'div',
      { className: 'ottili-cost-usage__head' },
      createElement('span', { className: 'ottili-cost-usage__label' }, props.label),
      createElement(
        'div',
        { className: 'ottili-cost-usage__readout' },
        createElement(
          'div',
          {
            className: 'ottili-cost-usage__meter',
            role: 'meter',
            'aria-valuenow': props.used,
            'aria-valuemin': 0,
            'aria-valuemax': props.limit,
            'aria-label': `${props.label}: ${numeric}`,
            'data-ottili-cost-meter': '',
          },
          createElement('div', {
            className: 'ottili-cost-usage__meter-fill',
            style: { inlineSize: `${percent}%` },
          }),
        ),
        createElement('span', { className: 'ottili-cost-usage__numeric' }, numeric),
      ),
    ),
    props.cost === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-cost-usage__cost' },
          translate('foundation.execution.cost.cost'),
          createElement('span', { className: 'ottili-cost-usage__cost-value' }, `${props.currency ?? ''}${props.cost.toFixed(2)}`),
        ),
    props.provider === undefined && props.dataUseProfile === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-cost-usage__profile' },
          props.provider === undefined
            ? null
            : createElement('span', { className: 'ottili-cost-usage__provider' }, props.provider),
          props.dataUseProfile === undefined
            ? null
            : createElement(
                'span',
                { className: 'ottili-cost-usage__data-use' },
                translate('foundation.execution.cost.data_use', { profile: props.dataUseProfile }),
              ),
        ),
  );
}

// --------------------------------------- ch. 51 'plan and proposed effects' preview shape

/** The AI-native effect kinds ch. 51 requires a human to acknowledge before continuing. */
export type ProposedEffectKind = 'sensitive_read' | 'external_egress' | 'mutation' | 'other';

export interface ProposedEffect {
  /** The effect's semantic kind; drives the labelled chip and the acknowledgement policy. */
  readonly kind: ProposedEffectKind;
  /** A concise summary of the effect — product copy. */
  readonly summary: ReactNode;
  /** Optional supporting detail the reader can open once the summary is not enough. */
  readonly detail?: ReactNode;
}

/** The catalogue keys that label each effect kind (ch. 51); `other` uses caller copy. */
const EFFECT_KIND_LABEL_KEY: Readonly<Record<Exclude<ProposedEffectKind, 'other'>, string>> = {
  sensitive_read: 'foundation.platform.approval.effect_sensitive_read',
  external_egress: 'foundation.platform.approval.effect_external_egress',
  mutation: 'foundation.platform.approval.effect_mutation',
};

/**
 * True when any proposed effect is the kind ch. 51 says a human must acknowledge before it runs
 * (sensitive reads, external egress, mutations) — the same policy as a human acting directly.
 * `other` effects never block on their own; a caller can still gate on them explicitly.
 */
export function needsAcknowledgment(effects: readonly ProposedEffect[]): boolean {
  return effects.some((effect) => effect.kind !== 'other');
}

export interface PlanPreviewProps {
  /** The plan's proposed effects, rendered as a labelled list. */
  readonly effects: readonly ProposedEffect[];
  /** Accessible label for the list; defaults to the catalogue's plan section label. */
  readonly label?: string;
  readonly className?: string;
}

/**
 * The ch. 51 'plan and proposed effects' preview: a labelled list of the effects a sensitive
 * read, external egress or mutation will have before the human approves. Domain-free — the same
 * preview composes into an ApprovalCard, a consequence screen or a product's own planning view;
 * it never invents product semantics. The effect-kind labels are Foundation copy routed through
 * the `useUi()` catalogue; each effect's `summary`/`detail` are caller data.
 */
export function PlanPreview(props: PlanPreviewProps): ReactElement {
  const { translate } = useUi();
  const label = props.label ?? translate('foundation.platform.approval.plan');
  return createElement(
    'section',
    {
      className: cx('ottili-plan-preview', props.className),
      'aria-label': label,
      'data-ottili-plan-preview': '',
    },
    createElement('h3', { className: 'ottili-plan-preview__title' }, label),
    createElement(
      'ul',
      { className: 'ottili-plan-preview__effects' },
      props.effects.map((effect, index) =>
        createElement(
          'li',
          { key: index, className: cx('ottili-plan-preview__effect', `is-${effect.kind}`) },
          createElement(
            'span',
            { className: 'ottili-plan-preview__effect-kind' },
            effect.kind === 'other'
              ? effect.kind
              : translate(EFFECT_KIND_LABEL_KEY[effect.kind]),
          ),
          createElement('span', { className: 'ottili-plan-preview__effect-summary' }, effect.summary),
          effect.detail === undefined
            ? null
            : createElement(
                'p',
                { className: 'ottili-plan-preview__effect-detail' },
                effect.detail,
              ),
        ),
      ),
    ),
  );
}
