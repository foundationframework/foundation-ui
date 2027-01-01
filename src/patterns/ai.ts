'use client';
// @ottili/foundation-ui/patterns — evidence (LD3) and AI workspace (Alran) pieces.
//
// Two rules from the blueprints shape both: confidence and credibility are never colour alone
// (they are labelled in words), and an AI action states its effects before it runs — what it
// reads, what it changes, what leaves the company — and asks for approval where policy says so.

import { createElement, type ReactElement, type ReactNode } from 'react';
import { classNames as cx } from '../classnames.js';
import { Icon } from '../icons.js';
import { useUi } from '../theme.js';
import { Avatar, StatusPill, type StatusName } from '../primitives.js';

/* ---------------------------------------------------------------------- evidence */

export type Credibility = 'high' | 'medium' | 'low';

export interface EvidenceSource {
  readonly id: string;
  readonly title: string;
  readonly publisher: string;
  readonly credibility: Credibility;
  readonly stance: 'supports' | 'contradicts';
  readonly excerpt?: ReactNode;
  readonly href?: string;
}

export interface ClaimCardProps {
  readonly claim: ReactNode;
  readonly status: StatusName;
  /** Confidence 0–1, shown as a labelled meter and as text. */
  readonly confidence: number;
  readonly confidenceLabel: string;
  readonly sources: readonly EvidenceSource[];
  readonly selected?: boolean;
  readonly onSelect?: () => void;
}

/** A claim in the claims list: text, status, confidence (in words), source and contradiction counts. */
export function ClaimCard(props: ClaimCardProps): ReactElement {
  const { translate, localization } = useUi();
  const supports = props.sources.filter((s) => s.stance === 'supports').length;
  const contradicts = props.sources.length - supports;
  const percent = new Intl.NumberFormat(localization?.locale ?? 'en', { style: 'percent' }).format(props.confidence);
  return createElement(
    props.onSelect === undefined ? 'article' : 'button',
    {
      className: cx('ottili-claim', props.selected === true && 'is-selected'),
      ...(props.onSelect === undefined ? {} : { type: 'button', onClick: props.onSelect, 'aria-pressed': props.selected === true ? 'true' : 'false' }),
    },
    createElement('p', { className: 'ottili-claim__text' }, props.claim),
    createElement(
      'div',
      { className: 'ottili-claim__meta' },
      createElement(StatusPill, { status: props.status }),
      createElement(
        'span',
        { className: 'ottili-claim__confidence' },
        createElement('meter', { min: 0, max: 1, value: props.confidence, 'aria-label': translate('foundation.pattern.evidence_confidence') }),
        `${props.confidenceLabel} · ${percent}`,
      ),
      createElement('span', { className: 'ottili-claim__count is-supports' }, createElement(Icon, { name: 'check-circle', size: 14 }), `${supports} ${translate('foundation.pattern.evidence_supports')}`),
      contradicts === 0
        ? null
        : createElement('span', { className: 'ottili-claim__count is-contradicts' }, createElement(Icon, { name: 'alert', size: 14 }), `${contradicts} ${translate('foundation.pattern.evidence_contradicts')}`),
    ),
  );
}

/** A source card with its credibility chip and stance. */
export function SourceCard(props: { readonly source: EvidenceSource }): ReactElement {
  const { translate } = useUi();
  const s = props.source;
  return createElement(
    'article',
    { className: cx('ottili-source', `is-${s.stance}`) },
    createElement(
      'header',
      { className: 'ottili-source__header' },
      createElement('span', { className: 'ottili-source__icon', 'aria-hidden': 'true' }, createElement(Icon, { name: 'source', size: 18 })),
      createElement(
        'div',
        { className: 'ottili-source__heading' },
        s.href === undefined
          ? createElement('span', { className: 'ottili-source__title' }, s.title)
          : createElement('a', { className: 'ottili-source__title', href: s.href }, s.title),
        createElement('span', { className: 'ottili-source__publisher' }, s.publisher),
      ),
      createElement('span', { className: cx('ottili-credibility', `is-${s.credibility}`) }, translate(`foundation.pattern.credibility_${s.credibility}`)),
    ),
    s.excerpt === undefined ? null : createElement('blockquote', { className: 'ottili-source__excerpt' }, s.excerpt),
    createElement(
      'p',
      { className: 'ottili-source__stance' },
      createElement(Icon, { name: s.stance === 'supports' ? 'check-circle' : 'alert', size: 14 }),
      translate(s.stance === 'supports' ? 'foundation.pattern.evidence_supports' : 'foundation.pattern.evidence_contradicts'),
    ),
  );
}

/** Supporting and contradicting evidence side by side. */
export function EvidenceCompare(props: { readonly sources: readonly EvidenceSource[] }): ReactElement {
  const { translate } = useUi();
  const column = (stance: EvidenceSource['stance']): ReactElement =>
    createElement(
      'div',
      { className: cx('ottili-evidence-compare__column', `is-${stance}`) },
      createElement('h3', { className: 'ottili-evidence-compare__title' }, translate(stance === 'supports' ? 'foundation.pattern.evidence_supports' : 'foundation.pattern.evidence_contradicts')),
      ...props.sources.filter((s) => s.stance === stance).map((source) => createElement(SourceCard, { key: source.id, source })),
    );
  return createElement('div', { className: 'ottili-evidence-compare' }, column('supports'), column('contradicts'));
}

/* ---------------------------------------------------------------------- AI workspace */

export interface ChatMessageProps {
  readonly author: string;
  readonly role: 'user' | 'assistant';
  readonly children: ReactNode;
  readonly streaming?: boolean;
}

/** One message in the conversation; the assistant's may be streaming. */
export function ChatMessage(props: ChatMessageProps): ReactElement {
  const { translate } = useUi();
  return createElement(
    'article',
    { className: cx('ottili-chat-message', `is-${props.role}`), 'aria-busy': props.streaming === true ? 'true' : undefined },
    props.role === 'assistant'
      ? createElement('span', { className: 'ottili-chat-message__bot', 'aria-hidden': 'true' }, createElement(Icon, { name: 'sparkle', size: 18 }))
      : createElement(Avatar, { name: props.author }),
    createElement(
      'div',
      { className: 'ottili-chat-message__body' },
      createElement('p', { className: 'ottili-chat-message__author' }, props.author),
      createElement('div', { className: 'ottili-chat-message__text' }, props.children),
      props.streaming === true
        ? createElement(
            'p',
            { className: 'ottili-chat-message__streaming', role: 'status' },
            createElement('span', { className: 'ottili-streaming-dots', 'aria-hidden': 'true' }, createElement('span'), createElement('span'), createElement('span')),
            translate('foundation.pattern.streaming'),
          )
        : null,
    ),
  );
}

export type ToolEffect = 'read' | 'write' | 'external';

export interface ToolCallCardProps {
  readonly tool: string;
  readonly summary: ReactNode;
  readonly effects: readonly ToolEffect[];
  readonly status: StatusName;
  readonly detail?: ReactNode;
}

/** A tool call with its explicit effects: what it reads, changes, or sends outside. */
export function ToolCallCard(props: ToolCallCardProps): ReactElement {
  const { translate } = useUi();
  return createElement(
    'article',
    { className: 'ottili-tool-call' },
    createElement(
      'header',
      { className: 'ottili-tool-call__header' },
      createElement('span', { className: 'ottili-tool-call__icon', 'aria-hidden': 'true' }, createElement(Icon, { name: 'terminal', size: 16 })),
      createElement('code', { className: 'ottili-tool-call__name' }, props.tool),
      createElement(StatusPill, { status: props.status }),
    ),
    createElement('p', { className: 'ottili-tool-call__summary' }, props.summary),
    createElement(
      'ul',
      { className: 'ottili-tool-call__effects' },
      ...props.effects.map((effect) =>
        createElement(
          'li',
          { key: effect, className: cx('ottili-effect', `is-${effect}`) },
          createElement(Icon, { name: effect === 'read' ? 'eye' : effect === 'write' ? 'edit' : 'external', size: 14 }),
          translate(`foundation.pattern.tool_effect_${effect}`),
        ),
      ),
    ),
    props.detail === undefined ? null : createElement('div', { className: 'ottili-tool-call__detail' }, props.detail),
  );
}

/** A plan as a checklist with per-step status. */
export function PlanChecklist(props: {
  readonly label: string;
  readonly steps: readonly { readonly id: string; readonly label: ReactNode; readonly status: StatusName }[];
}): ReactElement {
  return createElement(
    'ol',
    { className: 'ottili-plan', 'aria-label': props.label },
    ...props.steps.map((step, index) =>
      createElement(
        'li',
        { key: step.id, className: cx('ottili-plan__step', `is-${step.status}`) },
        createElement(
          'span',
          { className: 'ottili-plan__marker', 'aria-hidden': 'true' },
          step.status === 'succeeded' || step.status === 'approved'
            ? createElement(Icon, { name: 'check', size: 14 })
            : String(index + 1),
        ),
        createElement('span', { className: 'ottili-plan__label' }, step.label),
        createElement(StatusPill, { status: step.status }),
      ),
    ),
  );
}

/** An approval request with its effects and the two decisions. */
export function ApprovalPrompt(props: {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly effects: readonly ToolEffect[];
  readonly onApprove?: () => void;
  readonly onReject?: () => void;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'section',
    { className: 'ottili-approval-prompt', 'aria-label': translate('foundation.pattern.approval_needed') },
    createElement(
      'header',
      { className: 'ottili-approval-prompt__header' },
      createElement('span', { className: 'ottili-approval-prompt__icon', 'aria-hidden': 'true' }, createElement(Icon, { name: 'shield', size: 18 })),
      createElement(
        'div',
        null,
        createElement('p', { className: 'ottili-approval-prompt__eyebrow' }, translate('foundation.pattern.approval_needed')),
        createElement('h3', { className: 'ottili-approval-prompt__title' }, props.title),
      ),
    ),
    props.description === undefined ? null : createElement('p', { className: 'ottili-approval-prompt__description' }, props.description),
    createElement(
      'ul',
      { className: 'ottili-tool-call__effects' },
      ...props.effects.map((effect) =>
        createElement(
          'li',
          { key: effect, className: cx('ottili-effect', `is-${effect}`) },
          createElement(Icon, { name: effect === 'read' ? 'eye' : effect === 'write' ? 'edit' : 'external', size: 14 }),
          translate(`foundation.pattern.tool_effect_${effect}`),
        ),
      ),
    ),
    createElement(
      'div',
      { className: 'ottili-approval-prompt__actions' },
      createElement('button', { type: 'button', className: 'ottili-button ottili-button--secondary', onClick: props.onReject }, translate('foundation.pattern.reject')),
      createElement('button', { type: 'button', className: 'ottili-button ottili-button--primary', onClick: props.onApprove }, translate('foundation.pattern.approve')),
    ),
  );
}
