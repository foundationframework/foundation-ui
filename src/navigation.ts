'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./navigation"
//
// The application frame and everything that moves between places in it.

import { createElement, type ReactElement, type ReactNode } from 'react';
import { classNames as cx, Glyph } from './primitives.js';
import { Icon } from './icons.js';
import { themeAttributes, useUi, HeadingLevel } from './theme.js';
import type { Appearance } from '@ottili/foundation-design';

export const MODULE_ID = 'ottili.foundation.ui/navigation' as const;

export interface NavigationItem {
  readonly id: string;
  readonly labelKey: string;
  readonly href: string;
  readonly icon?: string;
  readonly badge?: string;
  readonly current?: boolean;
  readonly disabled?: boolean;
}

export interface NavigationGroup {
  readonly id: string;
  readonly labelKey?: string;
  readonly items: readonly NavigationItem[];
}

export type SidebarVariant = 'default' | 'compact' | 'rail' | 'collapsed';

export interface SidebarProps {
  readonly groups: readonly NavigationGroup[];
  readonly variant?: SidebarVariant;
  readonly brand?: ReactNode;
  readonly footer?: ReactNode;
}

/**
 * The primary navigation.
 *
 * `aria-current="page"` marks the current item — not a class, not a colour. In the rail and
 * collapsed variants the label is still in the accessibility tree and only visually hidden,
 * because a collapsed sidebar is a visual economy and must not become an unlabelled one.
 */
export function Sidebar(props: SidebarProps): ReactElement {
  const { translate } = useUi();
  const variant = props.variant ?? 'default';
  const iconOnly = variant === 'rail' || variant === 'collapsed';
  return createElement(
    'nav',
    {
      className: cx('ottili-sidebar', `ottili-sidebar--${variant}`),
      'aria-label': translate('foundation.navigation.primary'),
      'data-ottili-behaviour': 'sidebar',
    },
    props.brand === undefined
      ? null
      : createElement('div', { className: 'ottili-sidebar__brand' }, props.brand),
    ...props.groups.map((group) =>
      createElement(
        'div',
        { key: group.id, className: 'ottili-sidebar__group' },
        group.labelKey === undefined
          ? null
          : createElement(
              'h2',
              {
                className: cx('ottili-sidebar__group-title', iconOnly && 'ottili-visually-hidden'),
                id: `nav-group-${group.id}`,
              },
              translate(group.labelKey),
            ),
        createElement(
          'ul',
          {
            className: 'ottili-sidebar__list',
            'aria-labelledby': group.labelKey === undefined ? undefined : `nav-group-${group.id}`,
          },
          ...group.items.map((item) =>
            createElement(
              'li',
              { key: item.id, className: 'ottili-sidebar__item' },
              createElement(
                'a',
                {
                  href: item.disabled === true ? undefined : item.href,
                  className: cx('ottili-sidebar__link', item.current === true && 'is-current'),
                  'aria-current': item.current === true ? 'page' : undefined,
                  'aria-disabled': item.disabled === true ? 'true' : undefined,
                  'data-ottili-nav-item': item.id,
                },
                item.icon === undefined
                  ? null
                  : createElement(
                      'span',
                      {
                        className: 'ottili-icon',
                        'data-icon': item.icon,
                        'aria-hidden': 'true',
                      },
                      createElement(Icon, { name: item.icon, size: 18 }),
                    ),
                createElement(
                  'span',
                  { className: cx('ottili-sidebar__label', iconOnly && 'ottili-visually-hidden') },
                  translate(item.labelKey),
                ),
                item.badge === undefined
                  ? null
                  : createElement('span', { className: 'ottili-sidebar__badge' }, item.badge),
              ),
            ),
          ),
        ),
      ),
    ),
    props.footer === undefined
      ? null
      : createElement('div', { className: 'ottili-sidebar__footer' }, props.footer),
  );
}

export function TopBar(props: {
  readonly search?: ReactNode;
  readonly companySwitcher?: ReactNode;
  readonly productSwitcher?: ReactNode;
  readonly actions?: ReactNode;
  readonly account: ReactNode;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'header',
    { className: 'ottili-topbar', 'aria-label': translate('foundation.navigation.topbar') },
    props.search === undefined
      ? null
      : createElement('div', { className: 'ottili-topbar__search' }, props.search),
    createElement(
      'div',
      { className: 'ottili-topbar__end' },
      props.companySwitcher,
      props.productSwitcher,
      props.actions,
      props.account,
    ),
  );
}

export function Breadcrumbs(props: {
  readonly trail: readonly {
    readonly labelKey?: string;
    readonly label?: string;
    readonly href?: string;
  }[];
}): ReactElement {
  const { translate } = useUi();
  const last = props.trail.length - 1;
  return createElement(
    'nav',
    {
      className: 'ottili-breadcrumbs',
      'aria-label': translate('foundation.navigation.breadcrumbs'),
    },
    createElement(
      'ol',
      null,
      ...props.trail.map((crumb, index) => {
        const text = crumb.label ?? (crumb.labelKey === undefined ? '' : translate(crumb.labelKey));
        return createElement(
          'li',
          { key: `${index}-${text}` },
          index === last || crumb.href === undefined
            ? createElement('span', { 'aria-current': index === last ? 'page' : undefined }, text)
            : createElement('a', { href: crumb.href }, text),
        );
      }),
    ),
  );
}

export interface TabDefinition {
  readonly id: string;
  readonly labelKey: string;
  readonly disabled?: boolean;
  readonly badge?: string;
}

/**
 * Tabs with a roving tab stop.
 *
 * Exactly one tab is reachable with Tab; the arrow keys move between them. That is the ARIA
 * pattern, and the reason for it is practical: a page with three tab sets and a natural tab
 * order through every tab is a page a keyboard user has to press Tab thirty times to cross.
 */
export function Tabs(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly tabs: readonly TabDefinition[];
  readonly activeId: string;
  readonly children?: ReactNode;
  /**
   * Makes the tabs controlled. Activation follows focus (the arrow keys move between tabs and the
   * focused tab becomes active), the ARIA "automatic activation" pattern; disabled tabs are skipped.
   */
  readonly onSelect?: (id: string) => void;
}): ReactElement {
  const { translate } = useUi();
  const select = (tab: TabDefinition): void => {
    if (tab.disabled !== true && tab.id !== props.activeId) props.onSelect?.(tab.id);
  };
  return createElement(
    'div',
    { className: 'ottili-tabs' },
    createElement(
      'div',
      {
        role: 'tablist',
        className: 'ottili-tabs__list',
        'aria-label': translate(props.labelKey),
        'data-ottili-behaviour': 'tabs',
      },
      ...props.tabs.map((tab) =>
        createElement(
          'button',
          {
            key: tab.id,
            type: 'button',
            role: 'tab',
            id: `${props.id}-tab-${tab.id}`,
            className: cx('ottili-tabs__tab', tab.id === props.activeId && 'is-active'),
            'aria-selected': tab.id === props.activeId ? 'true' : 'false',
            'aria-controls': `${props.id}-panel-${tab.id}`,
            'aria-disabled': tab.disabled === true ? 'true' : undefined,
            tabIndex: tab.id === props.activeId ? 0 : -1,
            ...(props.onSelect === undefined ? {} : { onClick: () => select(tab), onFocus: () => select(tab) }),
          },
          translate(tab.labelKey),
          tab.badge === undefined
            ? null
            : createElement('span', { className: 'ottili-tabs__badge' }, tab.badge),
        ),
      ),
    ),
    createElement(
      'div',
      {
        role: 'tabpanel',
        id: `${props.id}-panel-${props.activeId}`,
        'aria-labelledby': `${props.id}-tab-${props.activeId}`,
        tabIndex: 0,
        className: 'ottili-tabs__panel',
      },
      props.children,
    ),
  );
}

export function Segmented(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly options: readonly {
    readonly value: string;
    readonly labelKey: string;
    readonly disabled?: boolean;
  }[];
  readonly value: string;
  /** Optional. When given, selecting an option calls it; without it the control is display-only. */
  readonly onValueChange?: (value: string) => void;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      role: 'radiogroup',
      className: 'ottili-segmented',
      'aria-label': translate(props.labelKey),
      'data-ottili-behaviour': 'roving',
    },
    ...props.options.map((option) =>
      createElement(
        'button',
        {
          key: option.value,
          type: 'button',
          role: 'radio',
          className: cx('ottili-segmented__option', option.value === props.value && 'is-selected'),
          'aria-checked': option.value === props.value ? 'true' : 'false',
          'aria-disabled': option.disabled === true ? 'true' : undefined,
          tabIndex: option.value === props.value ? 0 : -1,
          ...(props.onValueChange === undefined
            ? {}
            : { onClick: () => props.onValueChange?.(option.value) }),
        },
        translate(option.labelKey),
      ),
    ),
  );
}

export function Pagination(props: {
  readonly page: number;
  readonly pageCount: number;
  readonly from: number;
  readonly to: number;
  readonly total: number;
  /**
   * What this pagination paginates.
   *
   * Two `nav` landmarks both named "Pagination" are indistinguishable in a landmark list, and a
   * page with a paged table and a paged side list has exactly that. The caller names it; the
   * generic label is the fallback for the single-pagination page, not the answer for every page.
   */
  readonly label?: string;
  /** Optional page-change handler. The page buttons are informative unless this advances them. */
  readonly onPageChange?: (page: number) => void;
}): ReactElement {
  const { translate, localization } = useUi();
  const onPageChange = props.onPageChange;
  const number = (n: number): string =>
    localization === undefined ? String(n) : new Intl.NumberFormat(localization.locale).format(n);
  const step = (target: number, icon: 'chevron-left' | 'chevron-right', labelKey: string): ReactElement =>
    createElement(
      'li',
      { key: labelKey },
      createElement(
        'button',
        {
          type: 'button',
          className: 'ottili-pagination__page ottili-pagination__step',
          'aria-label': translate(labelKey),
          disabled: target < 1 || target > props.pageCount,
          'data-ottili-page': String(target),
          onClick: onPageChange === undefined ? undefined : () => onPageChange(target),
        },
        createElement(Icon, { name: icon, size: 16 }),
      ),
    );
  const pages: (number | 'gap')[] = [];
  for (let n = 1; n <= props.pageCount; n += 1) {
    if (n <= 2 || n > props.pageCount - 2 || Math.abs(n - props.page) <= 1) pages.push(n);
    else if (pages[pages.length - 1] !== 'gap') pages.push('gap');
  }
  return createElement(
    'nav',
    {
      className: 'ottili-pagination',
      'aria-label': props.label ?? translate('foundation.navigation.pagination'),
    },
    createElement(
      'p',
      { className: 'ottili-pagination__summary' },
      translate('foundation.data.showing_range')
        .replace('{from}', number(props.from))
        .replace('{to}', number(props.to))
        .replace('{total}', number(props.total)),
    ),
    createElement(
      'ul',
      { className: 'ottili-pagination__pages' },
      props.pageCount > 1 ? step(props.page - 1, 'chevron-left', 'foundation.navigation.previous_page') : null,
      ...pages.map((entry, index) =>
        createElement(
          'li',
          { key: `${entry}-${index}` },
          entry === 'gap'
            ? createElement(Glyph, { name: 'ellipsis' })
            : createElement(
                'button',
                {
                  type: 'button',
                  className: cx('ottili-pagination__page', entry === props.page && 'is-current'),
                  'aria-current': entry === props.page ? 'page' : undefined,
                  'data-ottili-page': String(entry),
                  onClick:
                    onPageChange === undefined ? undefined : () => onPageChange(entry),
                },
                String(entry),
              ),
        ),
      ),
      props.pageCount > 1 ? step(props.page + 1, 'chevron-right', 'foundation.navigation.next_page') : null,
    ),
  );
}

export interface TreeNode {
  readonly id: string;
  readonly labelKey?: string;
  readonly label?: string;
  readonly children?: readonly TreeNode[];
  readonly expanded?: boolean;
  readonly selected?: boolean;
}

/** A tree with one tab stop and the standard arrow-key contract. */
export function Tree(props: {
  readonly labelKey: string;
  readonly nodes: readonly TreeNode[];
}): ReactElement {
  const { translate } = useUi();
  const renderNode = (node: TreeNode, level: number, tabbable: boolean): ReactElement => {
    const hasChildren = node.children !== undefined && node.children.length > 0;
    return createElement(
      'li',
      {
        key: node.id,
        role: 'treeitem',
        'aria-expanded': hasChildren ? (node.expanded === true ? 'true' : 'false') : undefined,
        'aria-selected': node.selected === true ? 'true' : 'false',
        'aria-level': level,
        tabIndex: tabbable ? 0 : -1,
        className: 'ottili-tree__item',
        'data-ottili-tree-node': node.id,
      },
      createElement(
        'span',
        { className: 'ottili-tree__label' },
        node.label ?? (node.labelKey === undefined ? node.id : translate(node.labelKey)),
      ),
      hasChildren && node.expanded === true
        ? createElement(
            'ul',
            { role: 'group', className: 'ottili-tree__group' },
            ...(node.children ?? []).map((child) => renderNode(child, level + 1, false)),
          )
        : null,
    );
  };
  return createElement(
    'ul',
    {
      role: 'tree',
      className: 'ottili-tree',
      'aria-label': translate(props.labelKey),
      'data-ottili-behaviour': 'tree',
    },
    ...props.nodes.map((node, index) => renderNode(node, 1, index === 0)),
  );
}

/**
 * The theme-scoped application frame.
 *
 * **This is not the product shell.** The shell — the one every product renders through, with
 * the drawer, the company and product switchers, the inspector, the degraded banner and the
 * responsive viewport — lives in `@ottili/foundation-shell` and is called `AppShell` there.
 *
 * The two used to share the name, which is the worst kind of duplication: a product that
 * imported `AppShell` from `@ottili/foundation-ui` got a frame with no navigation behaviour,
 * no switchers and no inspector, and nothing in the type system said so. This component is
 * therefore named `AppFrame`, and the old `AppShell` name is kept only as a deprecated alias
 * so that the forty agents building against `2.0.0-alpha.3` keep compiling.
 *
 * What `AppFrame` is for: a host that mounts Foundation content inside chrome it owns — the
 * gallery, the customisation preview, the terminal renderer, an embedded module. It applies
 * the theme attributes, provides the skip link and the content landmark, and takes the
 * surrounding regions as opaque slots.
 */
export interface AppFrameProps {
  readonly themeId: string;
  readonly appearance: Appearance;
  readonly sidebar: ReactNode;
  readonly topbar: ReactNode;
  readonly children: ReactNode;
  readonly aside?: ReactNode;
}

/**
 * The theme-scoped frame.
 *
 * The skip link is the first focusable element in the document, and it is a real anchor to a
 * real `id`. Every page in this system has one, because a keyboard user who lands on a page with
 * forty navigation links and no skip link presses Tab forty times on every single navigation.
 */
export function AppFrame(props: AppFrameProps): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      className: 'ottili-app',
      ...themeAttributes(props.themeId, props.appearance),
    },
    createElement(
      'a',
      { className: 'ottili-skip-link', href: '#ottili-main' },
      translate('foundation.navigation.skip_to_content'),
    ),
    props.topbar,
    createElement(
      'div',
      { className: 'ottili-app__body' },
      props.sidebar,
      createElement(
        'main',
        { id: 'ottili-main', className: 'ottili-app__main', tabIndex: -1 },
        props.children,
      ),
      props.aside === undefined
        ? null
        : createElement('aside', { className: 'ottili-app__aside' }, props.aside),
    ),
  );
}

/**
 * @deprecated Use `AppFrame`. The product shell is `AppShell` from `@ottili/foundation-shell`.
 */
export const AppShell = AppFrame;

/**
 * @deprecated Use `AppFrameProps`. The product shell's props are `AppShellProps` from
 * `@ottili/foundation-shell`.
 */
export type AppShellProps = AppFrameProps;

/**
 * A stepper, also called a wizard.
 *
 * Unlike `Tabs` the steps are sequential, not a free choice: each step has a state
 * (`complete`, `current`, `future`, `disabled`) and the only keyboard moves are Next/Back.
 * `aria-posinset`/`aria-posinset`/`aria-current` make the position and state explicit to a
 * screen reader, which is what separates a decorative step bar from one that announces
 * "step 3 of 5, current".
 */
export interface StepperStep {
  readonly id: string;
  readonly labelKey: string;
  readonly descriptionKey?: string;
  readonly state?: 'complete' | 'current' | 'future' | 'disabled' | 'error';
}

export function Stepper(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly steps: readonly StepperStep[];
  readonly onStep?: (stepId: string) => void;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'nav',
    {
      className: 'ottili-stepper',
      'aria-label': translate(props.labelKey),
      'data-ottili-behaviour': 'stepper',
    },
    createElement(
      'ol',
      { className: 'ottili-stepper__list' },
      ...props.steps.map((step, index) => {
        const state = step.state ?? (index === 0 ? 'current' : 'future');
        const isInteractive = (state === 'current' || state === 'complete') && props.onStep !== undefined;
        const label = translate(step.labelKey);
        const description =
          step.descriptionKey === undefined ? null : translate(step.descriptionKey);
        const ariaCurrent = state === 'current' ? 'step' : undefined;
        const content = createElement(
          'span',
          { className: 'ottili-stepper__label' },
          label,
        );
        return createElement(
          'li',
          {
            key: step.id,
            className: cx(
              'ottili-stepper__step',
              `ottili-stepper__step--${state}`,
              state === 'disabled' && 'ottili-stepper__step--disabled',
            ),
            'aria-current': ariaCurrent,
            'aria-posinset': String(index + 1),
            'aria-setsize': String(props.steps.length),
          },
          description === null
            ? content
            : createElement(
                'span',
                { className: 'ottili-stepper__description' },
                content,
                createElement('span', { className: 'ottili-stepper__description-text' }, description),
              ),
        );
      }),
    ),
  );
}

/**
 * An accordion: a list of disclosure widgets, exactly one of which may be open at a time
 * unless `allowMultiple` is set. `aria-expanded` on each button drives the panel visibility;
 * the panel is `role="region"` with `aria-labelledby` pointing back at its button, which is
 * what makes a collapsed panel invisible to a screen reader rather than merely hidden.
 */
export interface AccordionItem {
  readonly id: string;
  readonly titleKey: string;
  readonly children: ReactNode;
  readonly disabled?: boolean;
}

export function Accordion(props: {
  readonly id: string;
  readonly items: readonly AccordionItem[];
  readonly openIds?: readonly string[];
  readonly allowMultiple?: boolean;
  readonly onToggle?: (id: string, open: boolean) => void;
}): ReactElement {
  const { translate } = useUi();
  const openSet = new Set(props.openIds ?? []);
  return createElement(
    'div',
    {
      className: 'ottili-accordion',
      'data-ottili-behaviour': 'disclosure',
    },
    ...props.items.map((item) => {
      const isOpen = openSet.has(item.id);
      const title = translate(item.titleKey);
      return createElement(
        'div',
        { key: item.id, className: 'ottili-accordion__item' },
        createElement(
          'button',
          {
            type: 'button',
            className: cx('ottili-accordion__toggle', isOpen && 'is-open', item.disabled === true && 'is-disabled'),
            id: `${props.id}-toggle-${item.id}`,
            'aria-expanded': isOpen ? 'true' : 'false',
            'aria-controls': `${props.id}-panel-${item.id}`,
            'aria-disabled': item.disabled === true ? 'true' : undefined,
            'data-ottili-disclosure': item.id,
            disabled: item.disabled === true,
            onClick: () => props.onToggle?.(item.id, !isOpen),
          },
          createElement(Glyph, { name: isOpen ? 'chevron-down' : 'chevron-right' }),
          title,
        ),
        createElement(
          'div',
          {
            role: 'region',
            id: `${props.id}-panel-${item.id}`,
            'aria-labelledby': `${props.id}-toggle-${item.id}`,
            className: cx('ottili-accordion__panel', isOpen ? 'is-open' : 'is-closed'),
            hidden: !isOpen,
          },
          createElement(HeadingLevel, null, item.children),
        ),
      );
    }),
  );
}
