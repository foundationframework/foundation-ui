'use client';
// @ottili/foundation-ui/patterns — page structure.
//
// Containment (DESIGN_BRIEF §2.2): every block on a page belongs to a named surface. Only the page
// header — title, one line of context, primary actions — sits directly on the canvas. Everything
// else is a SectionCard, a KpiRow or a TableCard.

import { createElement, type ReactElement, type ReactNode } from 'react';
import { classNames as cx } from '../classnames.js';
import { Icon } from '../icons.js';
import { useUi } from '../theme.js';

export interface PageHeaderProps {
  readonly title: ReactNode;
  /** One line of context under the title. */
  readonly subtitle?: ReactNode;
  /** Primary and secondary actions; the primary one last. */
  readonly actions?: ReactNode;
  /** Breadcrumbs or a back link above the title. */
  readonly eyebrow?: ReactNode;
  /** Right-aligned meta before the actions (a date, a period picker). */
  readonly meta?: ReactNode;
  /**
   * The id of the title element.
   *
   * A region that is labelled by its own title needs the title to have an id, and the title is
   * inside this component, so the id has to be passed in. A page whose region is labelled by
   * `aria-labelledby` and whose title has no id points at nothing.
   */
  readonly titleId?: string;
  /**
   * The heading level of the title.
   *
   * A page that is not the first in a document does not start a new heading sequence, and a
   * page header that is always an `h1` breaks the outline of every page that has one above it.
   * The default is `1`, which is right for a page that is the whole document; a product that
   * nests a page in a frame — a module in a shell, a dialog in a page — passes the level it
   * means.
   */
  readonly level?: 1 | 2 | 3 | 4 | 5 | 6;
}

/** The page's own header: the only thing besides actions that sits on the canvas. */
export function PageHeader(props: PageHeaderProps): ReactElement {
  const level = props.level ?? 1;
  return createElement(
    'header',
    { className: 'ottili-page-header' },
    props.eyebrow === undefined ? null : createElement('div', { className: 'ottili-page-header__eyebrow' }, props.eyebrow),
    createElement(
      'div',
      { className: 'ottili-page-header__row' },
      createElement(
        'div',
        { className: 'ottili-page-header__text' },
        // Meta (a status pill, a count) sits beside the title it qualifies, not across the page.
        createElement(
          'div',
          { className: 'ottili-page-header__title-row' },
          createElement(
            `h${level}` as 'h1',
            { className: 'ottili-page-header__title', id: props.titleId },
            props.title,
          ),
          props.meta === undefined ? null : createElement('div', { className: 'ottili-page-header__meta' }, props.meta),
        ),
        props.subtitle === undefined ? null : createElement('p', { className: 'ottili-page-header__subtitle' }, props.subtitle),
      ),
      props.actions === undefined
        ? null
        : createElement(
            'div',
            { className: 'ottili-page-header__aside' },
            createElement('div', { className: 'ottili-page-header__actions' }, props.actions),
          ),
    ),
  );
}

export interface DailyBriefingProps {
  /** "Good morning, Anna" — the caller formats the greeting from the catalogue. */
  readonly greeting: ReactNode;
  /** One line of what changed since the last visit. */
  readonly summary: ReactNode;
  /** Today's date, already formatted for the company locale. */
  readonly date?: ReactNode;
  /** The period picker (a Select or a menu button). */
  readonly period?: ReactNode;
  readonly actions?: ReactNode;
}

/** The DailyBriefing header of a home page: greeting, what changed, period. */
export function DailyBriefing(props: DailyBriefingProps): ReactElement {
  return createElement(PageHeader, {
    title: props.greeting,
    subtitle: props.summary,
    // Date and period sit at the end of the header row, like the actions of any page.
    actions:
      props.date === undefined && props.period === undefined && props.actions === undefined
        ? undefined
        : createElement(
            'div',
            { className: 'ottili-briefing__meta' },
            props.date === undefined ? null : createElement('span', { className: 'ottili-briefing__date' }, props.date),
            props.period ?? null,
            props.actions ?? null,
          ),
  });
}

/** A row of KPI tiles that reflows from four to two to one column with the space it has. */
export function KpiRow(props: { readonly children: ReactNode; readonly label?: string }): ReactElement {
  return createElement(
    'section',
    { className: 'ottili-kpi-row', ...(props.label === undefined ? {} : { 'aria-label': props.label }) },
    props.children,
  );
}

export interface SectionCardProps {
  readonly title: ReactNode;
  /** An icon name from the set, shown in front of the title. */
  readonly icon?: string;
  readonly description?: ReactNode;
  /** A "+ Add …" action. */
  readonly onAdd?: () => void;
  readonly addLabel?: string;
  /** A "View all" action. */
  readonly onViewAll?: () => void;
  readonly viewAllLabel?: string;
  /** Any further header actions (a select, a menu). */
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  /** `flush` lets a table or list run edge to edge inside the card. */
  readonly flush?: boolean;
  readonly className?: string;
  readonly id?: string;
}

/** A titled card with its own add/all actions — the unit every record and home section is made of. */
export function SectionCard(props: SectionCardProps): ReactElement {
  const { translate } = useUi();
  const headingId = props.id === undefined ? undefined : `${props.id}-title`;
  return createElement(
    'section',
    {
      id: props.id,
      className: cx('ottili-section-card', props.flush === true && 'ottili-section-card--flush', props.className),
      ...(headingId === undefined ? {} : { 'aria-labelledby': headingId }),
    },
    createElement(
      'header',
      { className: 'ottili-section-card__header' },
      createElement(
        'div',
        { className: 'ottili-section-card__heading' },
        props.icon === undefined
          ? null
          : createElement('span', { className: 'ottili-section-card__icon', 'aria-hidden': 'true' }, createElement(Icon, { name: props.icon, size: 20 })),
        createElement(
          'div',
          null,
          createElement('h2', { id: headingId, className: 'ottili-section-card__title' }, props.title),
          props.description === undefined ? null : createElement('p', { className: 'ottili-section-card__description' }, props.description),
        ),
      ),
      createElement(
        'div',
        { className: 'ottili-section-card__actions' },
        props.actions ?? null,
        props.onAdd === undefined
          ? null
          : createElement(
              'button',
              { type: 'button', className: 'ottili-button ottili-button--secondary ottili-button--sm', onClick: props.onAdd },
              createElement(Icon, { name: 'plus', size: 16 }),
              props.addLabel ?? translate('foundation.pattern.add'),
            ),
        props.onViewAll === undefined
          ? null
          : createElement(
              'button',
              { type: 'button', className: 'ottili-button ottili-button--secondary ottili-button--sm', onClick: props.onViewAll },
              props.viewAllLabel ?? translate('foundation.pattern.view_all'),
            ),
      ),
    ),
    createElement('div', { className: 'ottili-section-card__body' }, props.children),
  );
}

/** The page grid: a main column and an optional sticky side column, inside the max width. */
export function PageGrid(props: {
  readonly children: ReactNode;
  readonly aside?: ReactNode;
  readonly asideLabel?: string;
}): ReactElement {
  return createElement(
    'div',
    { className: cx('ottili-page-grid', props.aside !== undefined && 'ottili-page-grid--with-aside') },
    createElement('div', { className: 'ottili-page-grid__main' }, props.children),
    props.aside === undefined
      ? null
      : createElement(
          'aside',
          { className: 'ottili-page-grid__aside', ...(props.asideLabel === undefined ? {} : { 'aria-label': props.asideLabel }) },
          props.aside,
        ),
  );
}
