'use client';
// @ottili/foundation-ui/patterns — TableCard and its toolbar.
//
// A list is one card: segmented tabs with counts, a toolbar strip (search, filter chips, "Add
// filter", "Clear filters", saved views, columns, export), the table, and a footer band with the
// count and pagination. Never a form-style filter bar of empty fields (DESIGN_BRIEF §4): filters
// are chips, more of them come from "Add filter", and the power features sit behind menus.

import { createElement, type ReactElement, type ReactNode } from 'react';
import { classNames as cx } from '../classnames.js';
import { Icon } from '../icons.js';
import { Button, type ButtonVariant } from '../primitives.js';
import { useUi } from '../theme.js';

export interface FilterChipProps {
  /** "Owner" */
  readonly label: string;
  /** "Anna Bergmann" */
  readonly value: string;
  /** Opens the filter's editor (a popover the product owns). */
  readonly onOpen?: () => void;
  readonly onRemove?: () => void;
}

/** A dropdown filter chip: "Owner: Anna Bergmann ▾ ×". */
export function FilterChip(props: FilterChipProps): ReactElement {
  const { translate } = useUi();
  const text = `${props.label}: ${props.value}`;
  return createElement(
    'span',
    { className: 'ottili-filter-chip' },
    createElement(
      'button',
      { type: 'button', className: 'ottili-filter-chip__open', onClick: props.onOpen, 'aria-haspopup': 'dialog' },
      createElement('span', { className: 'ottili-filter-chip__label' }, `${props.label}:`),
      createElement('span', { className: 'ottili-filter-chip__value' }, props.value),
      createElement(Icon, { name: 'chevron-down', size: 14 }),
    ),
    props.onRemove === undefined
      ? null
      : createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-filter-chip__remove',
            'aria-label': translate('foundation.pattern.filter_remove', { label: text }),
            onClick: props.onRemove,
          },
          createElement(Icon, { name: 'close', size: 14 }),
        ),
  );
}

export interface TableCardTab {
  readonly id: string;
  readonly label: string;
  readonly count?: number;
}

export interface TableCardProps {
  readonly label: string;
  readonly tabs?: readonly TableCardTab[];
  readonly activeTab?: string;
  readonly onTabChange?: (id: string) => void;
  /** A SearchField. */
  readonly search?: ReactNode;
  readonly filters?: readonly (FilterChipProps & { readonly id: string })[];
  readonly onAddFilter?: () => void;
  readonly onClearFilters?: () => void;
  /** A saved-views menu button (the product owns the menu). */
  readonly onSavedViews?: () => void;
  readonly onColumns?: () => void;
  readonly onExport?: () => void;
  /** Extra toolbar items, right-aligned before saved views. */
  readonly toolbarExtra?: ReactNode;
  /** The table: a DataGrid with `captionHidden`. */
  readonly children: ReactNode;
  /** Total number of records for the footer count. */
  readonly total?: number;
  /** A Pagination element for the footer band. */
  readonly pagination?: ReactNode;
}

function toolbarButton(icon: string, label: string, onClick: () => void, className?: string): ReactElement {
  return createElement(
    'button',
    { type: 'button', className: cx('ottili-button ottili-button--secondary ottili-button--sm', className), onClick },
    createElement(Icon, { name: icon, size: 16 }),
    label,
  );
}

export function TableCard(props: TableCardProps): ReactElement {
  const { translate, localization } = useUi();
  const locale = localization?.locale ?? 'en';
  const countText =
    props.total === undefined
      ? null
      : translate(
          new Intl.PluralRules(locale).select(props.total) === 'one' ? 'foundation.pattern.rows_one' : 'foundation.pattern.rows_other',
          { count: new Intl.NumberFormat(locale).format(props.total) },
        );
  const hasFilters = props.filters !== undefined && props.filters.length > 0;
  return createElement(
    'section',
    { className: 'ottili-table-card', 'aria-label': props.label },
    props.tabs === undefined
      ? null
      : createElement(
          'div',
          { className: 'ottili-table-card__tabs', role: 'tablist', 'aria-label': props.label },
          ...props.tabs.map((tab) =>
            createElement(
              'button',
              {
                key: tab.id,
                type: 'button',
                role: 'tab',
                className: 'ottili-table-card__tab',
                'aria-selected': tab.id === props.activeTab ? 'true' : 'false',
                tabIndex: tab.id === props.activeTab ? 0 : -1,
                onClick: () => props.onTabChange?.(tab.id),
              },
              tab.label,
              tab.count === undefined
                ? null
                : createElement('span', { className: 'ottili-table-card__count' }, new Intl.NumberFormat(locale).format(tab.count)),
            ),
          ),
        ),
    createElement(
      'div',
      { className: 'ottili-table-card__toolbar' },
      props.search === undefined ? null : createElement('div', { className: 'ottili-table-card__search' }, props.search),
      createElement(
        'div',
        { className: 'ottili-table-card__filters' },
        ...(props.filters ?? []).map((filter) => createElement(FilterChip, { key: filter.id, ...filter })),
        props.onAddFilter === undefined
          ? null
          : toolbarButton('plus', translate('foundation.pattern.add_filter'), props.onAddFilter, 'ottili-table-card__add-filter'),
        hasFilters && props.onClearFilters !== undefined
          ? createElement(
              'button',
              { type: 'button', className: 'ottili-button ottili-button--ghost ottili-button--sm', onClick: props.onClearFilters },
              translate('foundation.pattern.clear_filters'),
            )
          : null,
      ),
      createElement(
        'div',
        { className: 'ottili-table-card__tools' },
        props.toolbarExtra ?? null,
        props.onSavedViews === undefined ? null : toolbarButton('bookmark', translate('foundation.pattern.saved_views'), props.onSavedViews),
        props.onColumns === undefined ? null : toolbarButton('columns', translate('foundation.pattern.columns'), props.onColumns),
        props.onExport === undefined ? null : toolbarButton('export', translate('foundation.pattern.export'), props.onExport),
      ),
    ),
    createElement('div', { className: 'ottili-table-card__body' }, props.children),
    countText === null && props.pagination === undefined
      ? null
      : createElement(
          'footer',
          { className: 'ottili-table-card__footer' },
          countText === null ? createElement('span', null) : createElement('span', { className: 'ottili-table-card__total' }, countText),
          props.pagination ?? null,
        ),
  );
}

/** The "⋮" button at the end of a row; its name says which row ("Actions for D-10400"). */
export function RowActionsButton(props: {
  readonly name: string;
  readonly onClick?: () => void;
  /** The id of a behaviour menu this button opens. */
  readonly controls?: string;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'button',
    {
      type: 'button',
      className: 'ottili-icon-button ottili-icon-button--ghost ottili-row-actions',
      'aria-label': translate('foundation.pattern.row_actions', { name: props.name }),
      onClick: props.onClick,
      ...(props.controls === undefined
        ? {}
        : { 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': props.controls, 'data-ottili-controls': props.controls }),
    },
    createElement(Icon, { name: 'more-vertical', size: 18 }),
  );
}

/** One action rendered inside a stacked action cell. */
export interface TableActionButton {
  /** Message key translated through the catalogue; names the button for assistive technology. */
  readonly labelKey: string;
  /** Fired when the person clicks the button. */
  readonly onClick: () => void;
  readonly disabled?: boolean;
  readonly variant?: ButtonVariant;
}

/** Props for `TableActionCell`. */
export interface TableActionCellProps {
  /** The actions to stack, in order. */
  readonly actions: readonly TableActionButton[];
  /** Gap between stacked buttons, in pixels. Defaults to 6. */
  readonly gap?: number;
}

/**
 * A table cell whose actions stack vertically, one button per row.
 *
 * The Console's members table used a hand-rolled `display: flex; flex-direction: column; gap: 6`
 * block inside a `width: '230px'` column. `TableActionCell` is that pattern, promoted to
 * Foundation so HQ, LD3 and any future app inherit the same stacked action cell.
 *
 * A cell that renders `TableActionCell` pairs with a `Column` whose `width` is set to
 * `'230px'` (or whatever the actions need), since the column width is a column concern, not a
 * cell concern.
 */
export function TableActionCell(props: TableActionCellProps): ReactElement {
  return createElement(
    'div',
    {
      style: {
        display: 'flex',
        flexDirection: 'column',
        gap: props.gap ?? 6,
      },
    },
    ...props.actions.map((action, index) =>
      createElement(Button, {
        key: index,
        variant: action.variant ?? 'secondary',
        disabled: action.disabled === true,
        labelKey: action.labelKey,
        onClick: action.onClick,
      }),
    ),
  );
}
