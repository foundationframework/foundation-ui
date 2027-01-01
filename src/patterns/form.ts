'use client';
// @ottili/foundation-ui/patterns — FormPage pieces.
//
// Numbered section cards, a line-item table with drag handles, a sticky summary card whose totals
// are computed (never typed), and real draft autosave with a visible status. There is no
// "unsaved changes, not saved automatically" banner (DESIGN_BRIEF §3.2): drafts save themselves.

import { createElement, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { formatMoney, type Localization } from '@ottili/foundation-core/i18n';
import { classNames as cx } from '../classnames.js';
import { Icon } from '../icons.js';
import { useUi } from '../theme.js';

const DEFAULT_LOCALIZATION: Localization = { locale: 'en', timezone: 'UTC', currency: 'USD' };

export interface FormSectionProps {
  readonly step?: number;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
  readonly id?: string;
}

/** A numbered section card of a long form. */
export function FormSection(props: FormSectionProps): ReactElement {
  const titleId = props.id === undefined ? undefined : `${props.id}-title`;
  return createElement(
    'section',
    { id: props.id, className: 'ottili-form-section', ...(titleId === undefined ? {} : { 'aria-labelledby': titleId }) },
    createElement(
      'header',
      { className: 'ottili-form-section__header' },
      props.step === undefined ? null : createElement('span', { className: 'ottili-form-section__step', 'aria-hidden': 'true' }, String(props.step)),
      createElement(
        'div',
        { className: 'ottili-form-section__heading' },
        createElement('h2', { id: titleId, className: 'ottili-form-section__title' }, props.title),
        props.description === undefined ? null : createElement('p', { className: 'ottili-form-section__description' }, props.description),
      ),
      props.actions === undefined ? null : createElement('div', { className: 'ottili-form-section__actions' }, props.actions),
    ),
    createElement('div', { className: 'ottili-form-section__body' }, props.children),
  );
}

/* ------------------------------------------------------------------------- totals */

export interface QuoteLine {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly quantity: number;
  /** Unit price in integer minor units. */
  readonly unitPrice: number;
  /** Line discount in percent (0–100). */
  readonly discountPercent?: number;
}

export interface QuoteTotals {
  readonly lines: readonly (QuoteLine & { readonly net: number })[];
  readonly subtotal: number;
  /** Document discount amount (minor units), applied once, after line discounts. */
  readonly discount: number;
  readonly net: number;
  readonly vat: number;
  readonly total: number;
}

/**
 * Compute a quote in integer minor units. Line discounts apply to their line; the document
 * discount applies once, to the subtotal of discounted lines; VAT applies to the net. Rounding
 * happens per step to whole minor units, half away from zero — the order an invoice prints.
 */
export function quoteTotals(lines: readonly QuoteLine[], documentDiscountPercent = 0, vatPercent = 19): QuoteTotals {
  const round = (n: number): number => Math.sign(n) * Math.round(Math.abs(n));
  const priced = lines.map((line) => {
    const gross = line.quantity * line.unitPrice;
    const net = round(gross * (1 - (line.discountPercent ?? 0) / 100));
    return Object.freeze({ ...line, net });
  });
  const subtotal = priced.reduce((sum, line) => sum + line.net, 0);
  const discount = round(subtotal * (documentDiscountPercent / 100));
  const net = subtotal - discount;
  const vat = round(net * (vatPercent / 100));
  return Object.freeze({ lines: Object.freeze(priced), subtotal, discount, net, vat, total: net + vat });
}

export interface LineItemsTableProps {
  readonly label: string;
  readonly lines: readonly QuoteLine[];
  readonly columns: {
    readonly item: string;
    readonly quantity: string;
    readonly unitPrice: string;
    readonly discount: string;
    readonly total: string;
  };
  readonly onReorder?: (from: number, to: number) => void;
}

/** The line items of a quote: drag handle, item, quantity, unit price, discount, line total. */
export function LineItemsTable(props: LineItemsTableProps): ReactElement {
  const { translate, localization } = useUi();
  const company = localization ?? DEFAULT_LOCALIZATION;
  const totals = quoteTotals(props.lines);
  const percent = new Intl.NumberFormat(company.locale, { style: 'percent', maximumFractionDigits: 1 });
  const number = new Intl.NumberFormat(company.locale);
  return createElement(
    'table',
    { className: 'ottili-line-items', 'aria-label': props.label },
    createElement(
      'thead',
      null,
      createElement(
        'tr',
        null,
        createElement('th', { scope: 'col', className: 'ottili-line-items__handle-col' }, createElement('span', { className: 'ottili-visually-hidden' }, translate('foundation.pattern.more_actions'))),
        createElement('th', { scope: 'col' }, props.columns.item),
        createElement('th', { scope: 'col', 'data-align': 'end' }, props.columns.quantity),
        createElement('th', { scope: 'col', 'data-align': 'end' }, props.columns.unitPrice),
        createElement('th', { scope: 'col', 'data-align': 'end' }, props.columns.discount),
        createElement('th', { scope: 'col', 'data-align': 'end' }, props.columns.total),
      ),
    ),
    createElement(
      'tbody',
      null,
      ...totals.lines.map((line, index) =>
        createElement(
          'tr',
          { key: line.id },
          createElement(
            'td',
            { className: 'ottili-line-items__handle-col' },
            createElement(
              'button',
              {
                type: 'button',
                className: 'ottili-line-items__handle',
                'aria-label': translate('foundation.pattern.drag_handle', { name: line.name }),
                // Keyboard reorder: arrow up/down move the line; pointer drag is progressive.
                onKeyDown: (event: { key: string; preventDefault: () => void }) => {
                  if (event.key === 'ArrowUp' && index > 0) {
                    event.preventDefault();
                    props.onReorder?.(index, index - 1);
                  } else if (event.key === 'ArrowDown' && index < totals.lines.length - 1) {
                    event.preventDefault();
                    props.onReorder?.(index, index + 1);
                  }
                },
              },
              createElement(Icon, { name: 'grip', size: 16 }),
            ),
          ),
          createElement(
            'td',
            null,
            createElement('span', { className: 'ottili-line-items__name' }, line.name),
            line.description === undefined ? null : createElement('span', { className: 'ottili-line-items__description' }, line.description),
          ),
          createElement('td', { 'data-align': 'end' }, number.format(line.quantity)),
          createElement('td', { 'data-align': 'end' }, formatMoney(line.unitPrice, company)),
          createElement('td', { 'data-align': 'end' }, line.discountPercent ? percent.format(line.discountPercent / 100) : '—'),
          createElement('td', { 'data-align': 'end', className: 'ottili-line-items__total' }, formatMoney(line.net, company)),
        ),
      ),
    ),
  );
}

export interface SummaryCardProps {
  readonly title: ReactNode;
  readonly totals: QuoteTotals;
  readonly documentDiscountPercent?: number;
  readonly vatPercent?: number;
  /** Status select, validity date, … */
  readonly fields?: ReactNode;
  /** Primary and secondary submit. */
  readonly actions?: ReactNode;
  /** A "more options" list. */
  readonly more?: ReactNode;
  readonly autosave?: ReactNode;
}

/** The sticky summary card beside a long form. */
export function SummaryCard(props: SummaryCardProps): ReactElement {
  const { translate, localization } = useUi();
  const company = localization ?? DEFAULT_LOCALIZATION;
  const percent = new Intl.NumberFormat(company.locale, { style: 'percent', maximumFractionDigits: 1 });
  const row = (label: ReactNode, value: string, className?: string): ReactElement =>
    createElement(
      'div',
      { className: cx('ottili-summary-card__row', className) },
      createElement('dt', null, label),
      createElement('dd', null, value),
    );
  return createElement(
    'aside',
    { className: 'ottili-summary-card' },
    createElement('h2', { className: 'ottili-summary-card__title' }, props.title),
    props.fields === undefined ? null : createElement('div', { className: 'ottili-summary-card__fields' }, props.fields),
    createElement(
      'dl',
      { className: 'ottili-summary-card__totals' },
      row(translate('foundation.pattern.subtotal'), formatMoney(props.totals.subtotal, company)),
      props.totals.discount === 0
        ? null
        : row(
            `${translate('foundation.pattern.discount')} (${percent.format((props.documentDiscountPercent ?? 0) / 100)})`,
            formatMoney(-props.totals.discount, company),
            'is-discount',
          ),
      row(translate('foundation.pattern.net'), formatMoney(props.totals.net, company)),
      row(translate('foundation.pattern.vat', { rate: percent.format((props.vatPercent ?? 19) / 100) }), formatMoney(props.totals.vat, company)),
      row(translate('foundation.pattern.total'), formatMoney(props.totals.total, company), 'is-total'),
    ),
    props.actions === undefined ? null : createElement('div', { className: 'ottili-summary-card__actions' }, props.actions),
    props.autosave ?? null,
    props.more === undefined ? null : createElement('div', { className: 'ottili-summary-card__more' }, props.more),
  );
}

/* ------------------------------------------------------------------------- autosave */

export type AutosaveState =
  | { readonly state: 'idle' }
  | { readonly state: 'saving' }
  | { readonly state: 'saved'; readonly at: number }
  | { readonly state: 'failed' };

/**
 * Real draft autosave: `save` runs `delayMs` after the last change, never twice at once, and the
 * returned state drives AutosaveStatus. `save` is the product's (a PATCH of the draft).
 */
export function useAutosave<T>(value: T, save: (value: T) => Promise<void>, delayMs = 800): AutosaveState {
  const [status, setStatus] = useState<AutosaveState>({ state: 'idle' });
  const first = useRef(true);
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      setStatus({ state: 'saving' });
      latest
        .current(value)
        .then(() => setStatus({ state: 'saved', at: Date.now() }))
        .catch(() => setStatus({ state: 'failed' }));
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return status;
}

/** "Draft saved 2 min ago" — relative, in the company locale, announced politely. */
export function AutosaveStatus(props: { readonly status: AutosaveState; readonly now?: number }): ReactElement | null {
  const { translate, localization } = useUi();
  if (props.status.state === 'idle') return null;
  let text: string;
  if (props.status.state === 'saving') text = translate('foundation.pattern.autosave_saving');
  else if (props.status.state === 'failed') text = translate('foundation.pattern.autosave_failed');
  else {
    const seconds = Math.round(((props.now ?? Date.now()) - props.status.at) / 1000);
    const when =
      seconds < 45
        ? translate('foundation.pattern.autosave_just_now')
        : new Intl.RelativeTimeFormat(localization?.locale ?? 'en', { numeric: 'auto' }).format(-Math.round(seconds / 60), 'minute');
    text = translate('foundation.pattern.autosave_saved', { when });
  }
  return createElement(
    'p',
    { className: cx('ottili-autosave', `is-${props.status.state}`), role: 'status', 'aria-live': 'polite' },
    createElement(Icon, { name: props.status.state === 'failed' ? 'alert' : props.status.state === 'saving' ? 'refresh' : 'check-circle', size: 16 }),
    text,
  );
}
