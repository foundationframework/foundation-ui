'use client';
// @ottili/foundation-ui — internal module `./primitives/display` (re-exported via `./primitives`)
//
// The display primitives: Card, CardHeader, Spinner.
//
// Ported from the v1 letter `display.tsx` under
//   ottili-platform/packages/foundation/ui/src/primitives/  (SoT §47.2)
//
// Privilege check: v1's `display.tsx` also bundled Badge, Avatar, Skeleton and Progress; those
// four already exist in this package's `./primitives` (the same four names) and were not ported
// a second time — the GAP_AUDIT rule of "never build a second answer to a question already
// answered". Only Card, CardHeader and Spinner, which had no v2 equivalent (KpiCard is a
// metric, not a container surface), are ported here.
//
// What changed from v1:
//   - CardHeader dropped its `as` prop (h2/h3/h4). The title level comes from the heading-level
//     context this package threads down the tree (`useHeadingLevel`), so a card nested in a
//     dialog gets the right level without the caller guessing — the same rule `Heading` follows.
//   - Card/Spinner use the `data-ottili-*` hook vocabulary and theme token variables rather than
//     v1's `ott-*`/`data-tone`.
//
// These are presentational only: ARIA + `data-ottili-*` attributes, no state.
//
import { createElement, type ReactElement, type ReactNode } from 'react';
import { classNames as cx } from '../classnames.js';
import { useHeadingLevel, useUi } from '../theme.js';

export type CardTone = 'default' | 'flat' | 'accent';

export interface CardProps {
  readonly className?: string;
  readonly children?: ReactNode;
  /** `flat` drops the shadow; used inside an already-elevated surface. */
  readonly tone?: CardTone;
  /** Inner padding on the token scale. */
  readonly padded?: boolean;
  /** The semantic element to render; a product may want `section` or `article`. */
  readonly as?: 'div' | 'section' | 'article' | 'aside';
}

/**
 * A surface container.
 *
 * The generic card: a bordered, rounded surface that groups related content. It is a shape, not
 * a product, so it carries no title semantics — use CardHeader for that.
 */
export function Card(props: CardProps): ReactElement {
  return createElement(
    props.as ?? 'div',
    {
      className: cx(
        'ottili-card',
        `ottili-card--${props.tone ?? 'default'}`,
        props.padded === false && 'ottili-card--bare',
        props.className,
      ),
      'data-ottili-tone': props.tone ?? 'default',
    },
    props.children,
  );
}

export interface CardHeaderProps {
  readonly title: ReactNode;
  readonly description?: ReactNode;
  /** Actions rendered on the trailing edge, e.g. a menu or a compact button. */
  readonly actions?: ReactNode;
}

/**
 * A card's title block.
 *
 * The heading level is inherited from the surrounding heading-level context, so the same card
 * renders h3 on a page and h4 inside a dialog without the caller knowing either.
 */
export function CardHeader(props: CardHeaderProps): ReactElement {
  const level = useHeadingLevel();
  return createElement(
    'div',
    { className: 'ottili-card__header' },
    createElement(
      'div',
      { className: 'ottili-card__heading' },
      createElement(
        `h${level}`,
        { className: 'ottili-card__title' },
        props.title,
      ),
      props.description === undefined
        ? null
        : createElement('p', { className: 'ottili-card__description' }, props.description),
    ),
    props.actions === undefined
      ? null
      : createElement('div', { className: 'ottili-card__actions' }, props.actions),
  );
}

export interface SpinnerProps {
  readonly id?: string;
  /** A visible status label; makes the spinner `role="status"`. Omit for decoration only. */
  readonly labelKey?: string;
  readonly size?: 'sm' | 'md' | 'lg';
  readonly className?: string;
}

/**
 * An indeterminate progress indicator.
 *
 * A labelled spinner is a `role="status"` live region; an unlabelled one is decorative and
 * `aria-hidden`. A spinner that communicated progress only through motion would fail the rule
 * the status pills follow, so a labelled spinner always says what it is doing in text.
 */
export function Spinner(props: SpinnerProps): ReactElement {
  const { translate } = useUi();
  const label = props.labelKey === undefined ? undefined : translate(props.labelKey);
  return createElement(
    'span',
    {
      id: props.id,
      className: cx('ottili-spinner', `ottili-spinner--${props.size ?? 'md'}`, props.className),
      role: label === undefined ? 'presentation' : 'status',
      'aria-hidden': label === undefined ? 'true' : undefined,
      'aria-label': label,
    },
    createElement('span', { className: 'ottili-spinner__ring', 'aria-hidden': 'true' }),
    label === undefined
      ? null
      : createElement('span', { className: 'ottili-visually-hidden' }, label),
  );
}

export type IconName =
  | 'check'
  | 'cross'
  | 'dash'
  | 'ellipsis'
  | 'caret-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'arrow-up'
  | 'arrow-down';

export interface IconProps {
  /** The icon name. Must be one of `IconName` — a name outside the set is a compile error. */
  readonly name: IconName;
  readonly className?: string;
  readonly labelKey?: string;
  /** Caller data used verbatim — never product copy from Foundation. */
  readonly label?: string;
}

/**
 * A semantic icon.
 *
 * An icon is a shape, not a name. When it is the only content of a control the control carries
 * the name in `aria-label` and the icon is `aria-hidden`; when the icon stands alone as a
 * status glyph it takes a visible name through `labelKey`/`label` so a screen reader can say
 * what it means. The set of names is closed: a caller that passes a name outside `IconName`
 * gets a compile error, which is the only way to keep the glyph catalogue from silently
 * growing a second answer to "what does this mark mean?".
 */
export function Icon(props: IconProps): ReactElement {
  const { translate } = useUi();
  const name = translate(`foundation.icon.${props.name}`);
  return createElement(
    'span',
    {
      className: cx('ottili-icon', `ottili-icon--${props.name}`, props.className),
      'data-icon': props.name,
      'aria-label': props.label ?? (props.labelKey === undefined ? name : translate(props.labelKey)),
    },
    createElement('span', { className: `ottili-icon__glyph ottili-icon__glyph--${props.name}`, 'aria-hidden': 'true' }),
  );
}
