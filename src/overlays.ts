'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./overlays"
//
// Dialogs, drawers, sheets, menus, tooltips, the command palette and the inspector. SoT §47, §14.15.
//
// The tooltip is the component this file exists to get right. A tooltip has to observe focus and
// hover on an element that already has its own handlers, and the obvious implementation — clone
// the child and set `onFocus`, `onBlur`, `onMouseEnter` — silently destroys whatever the child
// already had. `composeHandlers` is the fix and it is not optional: every place this file
// attaches a handler to somebody else's element goes through it.
//
// AlertDialog, Sheet, Inspector and the full CommandPalette were ported from Foundation v1
// (ottili-platform/packages/foundation/ui/src/overlays/Dialog.tsx, .../Inspector.tsx and
// ottili-platform/packages/foundation/command/src/CommandPalette.tsx). Ported onto the
// behaviour-attachment system (TASK-0011): open/close, focus trap and Escape are delegated to
// `./behaviour` via `data-ottili-*` attributes instead of v1's React-state open/close. The
// CommandPalette now drives foundation-command's real search paths through injected `search`/
// `onSelect` (foundation-ui cannot depend on foundation-command without a cycle).

import {
  createElement,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import type { SearchGroup, SearchResult } from '@ottili/foundation-core/search-provider';
import { presentState } from '@ottili/foundation-design';
import { Badge, classNames as cx, Glyph, Heading, Spinner, TextInput } from './primitives.js';
import { Icon } from './icons.js';
import { computeVirtualWindow, type VirtualWindow } from './grid-columns.js';
import { HeadingLevel, useUi } from './theme.js';
import {
  closeOverlay,
  openOverlay,
  isContextMenuChord,
  openContextMenuAt,
  setTooltipVisible,
  trapTab,
  focusables,
} from './behaviour.js';

export const MODULE_ID = 'ottili.foundation.ui/overlays' as const;

/**
 * Focus for a modal opened and closed by React state (`open`).
 *
 * The behaviour module moves focus when it opens an overlay itself; a dialog a product shows by
 * setting `open` used to appear with focus left behind on the page. On the change to open this
 * hands the overlay to `openOverlay` (which remembers the trigger and focuses the first control);
 * on the change to closed it puts focus back on that trigger. When the behaviour closes it (Escape,
 * scrim, close button) by hiding it, `onClose` tells the owner, so the owner's state follows.
 * A modal that is already open on the first render keeps today's behaviour (no focus move).
 */
function useModalFocus(id: string, open: boolean | undefined, onClose: (() => void) | undefined): void {
  const wasOpen = useRef(open !== false);
  // The prop as of the latest render: when React itself hides the overlay, the observer below
  // sees `false` here and leaves the closing (and the focus return) to the effect.
  const openNow = useRef(open !== false);
  openNow.current = open !== false;
  useEffect(() => {
    const isOpen = open !== false;
    if (isOpen && !wasOpen.current) openOverlay(id);
    else if (!isOpen && wasOpen.current) closeOverlay(id);
    wasOpen.current = isOpen;
  }, [id, open]);
  useEffect(() => {
    if (onClose === undefined || open === false || typeof MutationObserver !== 'function') return undefined;
    const overlay = document.getElementById(id);
    const layer = overlay?.closest<HTMLElement>('[data-ottili-layer]') ?? overlay;
    if (layer === null || layer === undefined) return undefined;
    const observer = new MutationObserver(() => {
      if (openNow.current && (layer.hidden || overlay?.hidden === true)) {
        wasOpen.current = false;
        onClose();
      }
    });
    observer.observe(layer, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    return () => observer.disconnect();
  }, [id, open, onClose]);
}

type Handler<E> = ((event: E) => void) | undefined;

/**
 * Call the caller's handler first, then ours.
 *
 * The caller's runs first so it can inspect an untouched event, and ours is skipped when the
 * caller called `preventDefault` — a child that already handled Escape does not also want the
 * tooltip's Escape.
 */
export function composeHandlers<E extends { defaultPrevented: boolean }>(
  theirs: Handler<E>,
  ours: Handler<E>,
): (event: E) => void {
  return (event: E) => {
    theirs?.(event);
    if (!event.defaultPrevented) ours?.(event);
  };
}

export interface TooltipProps {
  readonly id: string;
  readonly labelKey?: string;
  readonly text?: string;
  readonly placement?: 'top' | 'right' | 'bottom' | 'left';
  readonly intent?: 'neutral' | 'informative' | 'success' | 'warning' | 'danger';
  readonly children: ReactElement;
}

/**
 * A tooltip attached to an existing element.
 *
 * The trigger keeps every handler it arrived with. `aria-describedby` is *appended* to whatever
 * the child already declared rather than replacing it, for the same reason: a field with a
 * description and a tooltip needs both announced, and an implementation that overwrites the
 * attribute silently drops the description that was there first.
 */
export function Tooltip(props: TooltipProps): ReactElement {
  const { translate } = useUi();
  const text = props.text ?? (props.labelKey === undefined ? '' : translate(props.labelKey));
  const child = props.children;
  if (!isValidElement(child)) return child;

  const existing = child.props as Record<string, unknown>;
  const describedBy = [existing['aria-describedby'], props.id]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join(' ');

  const show = (): void => setTooltipVisible(props.id, true);
  const hide = (): void => setTooltipVisible(props.id, false);

  const trigger = cloneElement(child as ReactElement<Record<string, unknown>>, {
    // Same two spellings as `ContextMenu`: a Foundation control reads `attributes`, a host
    // element reads the attributes directly.
    attributes: {
      ...((existing['attributes'] as Record<string, string> | undefined) ?? {}),
      'aria-describedby': describedBy,
      'data-ottili-tooltip-for': props.id,
    },
    'aria-describedby': describedBy,
    'data-ottili-tooltip-for': props.id,
    onFocus: composeHandlers(existing['onFocus'] as Handler<SyntheticEvent>, show),
    onBlur: composeHandlers(existing['onBlur'] as Handler<SyntheticEvent>, hide),
    onMouseEnter: composeHandlers(existing['onMouseEnter'] as Handler<SyntheticEvent>, show),
    onMouseLeave: composeHandlers(existing['onMouseLeave'] as Handler<SyntheticEvent>, hide),
    onKeyDown: composeHandlers(existing['onKeyDown'] as Handler<ReactKeyboardEvent>, (event) => {
      if (event.key === 'Escape') hide();
    }),
  });

  return createElement(
    'span',
    { className: 'ottili-tooltip-anchor', 'data-ottili-behaviour': 'tooltip' },
    trigger,
    createElement(
      'span',
      {
        id: props.id,
        role: 'tooltip',
        className: cx(
          'ottili-tooltip',
          `ottili-tooltip--${props.placement ?? 'top'}`,
          `ottili-tooltip--${props.intent ?? 'neutral'}`,
        ),
        hidden: true,
      },
      text,
    ),
  );
}

export interface DialogProps {
  readonly id: string;
  readonly titleKey?: string;
  readonly title?: string;
  readonly descriptionKey?: string;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
  readonly open?: boolean;
  /** Called when Escape, the scrim or the close control closed it, so `open` can follow. */
  readonly onClose?: () => void;
  readonly destructive?: boolean;
}

/**
 * A modal dialog.
 *
 * `aria-modal` plus a title the dialog owns, and the focus trap is declared through
 * `data-ottili-behaviour` so the one implementation in `./behaviour` handles trap, Escape and
 * focus restore. A dialog whose trap was written inline would be a dialog whose restore was
 * forgotten, which is the failure people notice: they close a dialog and focus is on the body.
 */
export function Dialog(props: DialogProps): ReactElement {
  const { translate } = useUi();
  useModalFocus(props.id, props.open, props.onClose);
  const title = props.title ?? (props.titleKey === undefined ? '' : translate(props.titleKey));
  return createElement(
    'div',
    {
      className: cx('ottili-dialog-layer', props.open === false && 'is-hidden'),
      'data-ottili-layer': 'modal',
      hidden: props.open === false,
    },
    createElement('div', { className: 'ottili-scrim', 'data-ottili-scrim': 'true' }),
    createElement(
      'div',
      {
        role: 'dialog',
        id: props.id,
        className: cx('ottili-dialog', props.destructive === true && 'ottili-dialog--destructive'),
        'aria-modal': 'true',
        'aria-labelledby': `${props.id}-title`,
        'aria-describedby':
          props.descriptionKey === undefined ? undefined : `${props.id}-description`,
        'data-ottili-behaviour': 'focus-trap',
      },
      createElement(Heading, { className: 'ottili-dialog__title', id: `${props.id}-title` }, title),
      props.descriptionKey === undefined
        ? null
        : createElement(
            'p',
            { className: 'ottili-dialog__description', id: `${props.id}-description` },
            translate(props.descriptionKey),
          ),
      createElement(
        'div',
        { className: 'ottili-dialog__body' },
        createElement(HeadingLevel, null, props.children),
      ),
      props.actions === undefined
        ? null
        : createElement('div', { className: 'ottili-dialog__actions' }, props.actions),
    ),
  );
}

export function Drawer(
  props: DialogProps & { readonly side?: 'start' | 'end'; readonly width?: 'default' | 'wide' },
): ReactElement {
  const { translate } = useUi();
  useModalFocus(props.id, props.open, props.onClose);
  const title = props.title ?? (props.titleKey === undefined ? '' : translate(props.titleKey));
  return createElement(
    'div',
    {
      className: cx('ottili-drawer-layer', props.open === false && 'is-hidden'),
      'data-ottili-layer': 'drawer',
      hidden: props.open === false,
    },
    createElement('div', { className: 'ottili-scrim', 'data-ottili-scrim': 'true' }),
    createElement(
      'div',
      {
        role: 'dialog',
        id: props.id,
        className: cx(
          'ottili-drawer',
          `ottili-drawer--${props.side ?? 'end'}`,
          `ottili-drawer--${props.width ?? 'default'}`,
        ),
        'aria-modal': 'true',
        'aria-labelledby': `${props.id}-title`,
        'data-ottili-behaviour': 'focus-trap',
      },
      createElement(
        'div',
        { className: 'ottili-drawer__header' },
        createElement(Heading, { id: `${props.id}-title` }, title),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-drawer__close',
            'aria-label': translate('foundation.action.close'),
            'data-ottili-action': 'dismiss',
          },
          createElement(Glyph, { name: 'cross' }),
        ),
      ),
      createElement(
        'div',
        { className: 'ottili-drawer__body' },
        createElement(HeadingLevel, null, props.children),
      ),
      props.actions === undefined
        ? null
        : createElement('div', { className: 'ottili-drawer__actions' }, props.actions),
    ),
  );
}

export interface AlertDialogProps {
  readonly id: string;
  readonly titleKey?: string;
  readonly title?: string;
  readonly descriptionKey?: string;
  readonly description?: string;
  readonly confirmLabelKey?: string;
  readonly confirmLabel?: string;
  readonly cancelLabelKey?: string;
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly destructive?: boolean;
  /** When true the confirm control is disabled and aria-busy (a submitInProgress flag). */
  readonly busy?: boolean;
  readonly open?: boolean;
}

/**
 * A modal confirmation surface.
 *
 * `role="alertdialog"` announces the surface as an urgent choice — the field the dialog closes
 * around is a destructive or consequential one. Escape and the scrim still cancel (the safe
 * choice); the behaviour module owns the focus trap, so tab stays inside and focus returns to
 * the trigger on close. The confirm button is deliberately distinct from the dismissable parts:
 * it never carries `data-ottili-action="dismiss"`, so the scrim/Escape cannot sweep an
 * irreversible choice away.
 *
 * Ported from v1 (ottili-platform/packages/foundation/ui/src/overlays/Dialog.tsx `AlertDialog`)
 * — the v1 called `onClose` through Dialog and kept confirm/cancel in the footer.
 */
export function AlertDialog(props: AlertDialogProps): ReactElement {
  const { translate } = useUi();
  // Escape on an alert dialog is the cancel answer.
  useModalFocus(props.id, props.open, props.onCancel);
  const title = props.title ?? (props.titleKey === undefined ? '' : translate(props.titleKey));
  const confirmLabel =
    props.confirmLabel ??
    (props.confirmLabelKey === undefined ? translate('foundation.action.confirm') : translate(props.confirmLabelKey));
  const cancelLabel =
    props.cancelLabel ??
    (props.cancelLabelKey === undefined ? undefined : translate(props.cancelLabelKey));
  const description =
    props.description ??
    (props.descriptionKey === undefined ? undefined : translate(props.descriptionKey));
  return createElement(
    'div',
    {
      className: 'ottili-dialog-layer',
      'data-ottili-layer': 'modal',
      hidden: props.open === false,
    },
    createElement('div', { className: 'ottili-scrim', 'data-ottili-scrim': 'true' }),
    createElement(
      'div',
      {
        role: 'alertdialog',
        id: props.id,
        className: 'ottili-dialog ottili-dialog--alert',
        'aria-modal': 'true',
        'aria-labelledby': `${props.id}-title`,
        'aria-describedby': description === undefined ? undefined : `${props.id}-description`,
        'data-ottili-behaviour': 'focus-trap',
      },
      createElement(Heading, { className: 'ottili-dialog__title', id: `${props.id}-title` }, title),
      description === undefined
        ? null
        : createElement(
            'p',
            { className: 'ottili-dialog__description', id: `${props.id}-description` },
            description,
          ),
      createElement(
        'div',
        { className: 'ottili-dialog__actions' },
        cancelLabel === undefined
          ? null
          : createElement(
              'button',
              {
                type: 'button',
                className: 'ottili-button ottili-button--secondary',
                'data-ottili-action': 'dismiss',
                onClick: props.onCancel,
              },
              cancelLabel,
            ),
        createElement(
          'button',
          {
            type: 'button',
            className: cx('ottili-button', props.destructive === true ? 'ottili-button--danger' : 'ottili-button--primary'),
            disabled: props.busy === true,
            'aria-busy': props.busy === true ? 'true' : undefined,
            onClick: props.onConfirm,
          },
          confirmLabel,
        ),
      ),
    ),
  );
}

/**
 * The shared focus-trap primitive.
 *
 * `behaviour.ts` owns the real implementation (`trapTab` + `focusables`), attached through
 * `data-ottili-behaviour="focus-trap"`. This re-export exists so a consumer that wants to
 * *drive* a trap from a hook — measuring the first focusable, announcing a region, or
 * programmatically closing — reaches one implementation instead of a second one written
 * inline. The two spellings are kept in sync deliberately: `focusTrap` here is a thin wrapper
 * over the behaviour module, not a new algorithm.
 */
export const focusTrap = {
  /** The CSS selector that marks every element inside the trap. */
  selector: '[data-ottili-behaviour="focus-trap"]',
  /**
   * The focusable selector used by `trapTab`. Kept here so a caller building a trap that is
   * not attached through `behaviour` can reuse the same list.
   */
  focusableSelector:
    'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
} as const;

export type FocusTrapSpec = typeof focusTrap;

/**
 * A hook that returns the first focusable element inside a trap, or `null` when the trap has
 * none. Used by `TypeConfirmDialog` to land focus on the confirmation input rather than the
 * first button, which is the difference between a destructive dialog that is *typed* and one
 * that is merely *clicked*.
 */
export function useFocusTrap(trapRef: { readonly current: Element | null }): Element | null {
  const [first, setFirst] = useState<Element | null>(null);

  useEffect(() => {
    const node = trapRef.current;
    if (node === null) {
      setFirst(null);
      return;
    }
    const compute = (): void => {
      const items = Array.from(
        node.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        ),
      );
      setFirst(items.length > 0 ? (items[0] as Element) : null);
    };
    compute();
    const observer = new ResizeObserver(compute);
    observer.observe(node);
    return () => observer.disconnect();
  }, [trapRef.current]);

  return first;
}

export interface SheetProps {
  readonly id: string;
  readonly titleKey?: string;
  readonly title?: string;
  readonly descriptionKey?: string;
  readonly children: ReactNode;
  readonly actions?: ReactNode;
  readonly side?: 'start' | 'end' | 'bottom';
  readonly open?: boolean;
  /** Called when Escape, the scrim or the close control closed it, so `open` can follow. */
  readonly onClose?: () => void;
}

/**
 * A modal that slides up from the bottom edge (or, like a drawer, from an inline edge).
 *
 * Same modal contract as `Dialog`: `aria-modal` + a focus trap declared through
 * `data-ottili-behaviour`, closed by Escape, scrim click or the explicit close control. The
 * edge is a presentational choice; the behaviour is identical to every other modal in this
 * module. v1 shipped Sheet as the `presentation="sheet"` arm of Dialog
 * (ottili-platform/packages/foundation/ui/src/overlays/Dialog.tsx `Sheet`); here it is its own
 * component because the foundation-ui port already exposes a distinct Drawer for start/end.
 */
export function Sheet(props: SheetProps): ReactElement {
  const { translate } = useUi();
  useModalFocus(props.id, props.open, props.onClose);
  const title = props.title ?? (props.titleKey === undefined ? '' : translate(props.titleKey));
  return createElement(
    'div',
    {
      className: 'ottili-sheet-layer',
      'data-ottili-layer': 'sheet',
      hidden: props.open === false,
    },
    createElement('div', { className: 'ottili-scrim', 'data-ottili-scrim': 'true' }),
    createElement(
      'div',
      {
        role: 'dialog',
        id: props.id,
        className: cx('ottili-sheet', `ottili-sheet--${props.side ?? 'bottom'}`),
        'aria-modal': 'true',
        'aria-labelledby': `${props.id}-title`,
        'aria-describedby':
          props.descriptionKey === undefined ? undefined : `${props.id}-description`,
        'data-ottili-behaviour': 'focus-trap',
      },
      createElement(
        'div',
        { className: 'ottili-sheet__header' },
        createElement(Heading, { id: `${props.id}-title` }, title),
        createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-sheet__close',
            'aria-label': translate('foundation.action.close'),
            'data-ottili-action': 'dismiss',
          },
          createElement(Glyph, { name: 'cross' }),
        ),
      ),
      props.descriptionKey === undefined
        ? null
        : createElement(
            'p',
            { className: 'ottili-sheet__description', id: `${props.id}-description` },
            translate(props.descriptionKey),
          ),
      createElement(
        'div',
        { className: 'ottili-sheet__body' },
        createElement(HeadingLevel, null, props.children),
      ),
      props.actions === undefined
        ? null
        : createElement('div', { className: 'ottili-sheet__actions' }, props.actions),
    ),
  );
}

export interface InspectorSection {
  readonly id: string;
  readonly titleKey?: string;
  readonly title?: string;
  readonly children?: ReactNode;
}

export interface InspectorProps {
  readonly id: string;
  /** Visible label for the inspector region. */
  readonly labelKey?: string;
  readonly label?: string;
  readonly sections?: readonly InspectorSection[];
  readonly children?: ReactNode;
  /** Called when the close affordance is activated. `dismiss`-tagged for behaviour. */
  readonly onClose?: () => void;
  readonly closeLabelKey?: string;
  readonly closeLabel?: string;
}

/**
 * A non-modal side panel for inspecting a selected record.
 *
 * Deliberately does not trap focus (v1: "It does not trap focus so the user can still interact
 * with the main content"), and it is not a layer — it sits in the content flow. It keeps an
 * accessible region label and an optional close affordance.
 *
 * Ported from v1 (ottili-platform/packages/foundation/ui/src/overlays/Inspector.tsx).
 */
export function Inspector(props: InspectorProps): ReactElement {
  const { translate } = useUi();
  const label = props.label ?? (props.labelKey === undefined ? '' : translate(props.labelKey));
  const closeLabel =
    props.closeLabel ??
    (props.closeLabelKey === undefined
      ? translate('foundation.navigation.close_inspector')
      : translate(props.closeLabelKey));
  const hasClose = props.onClose !== undefined;
  return createElement(
    'aside',
    {
      id: props.id,
      className: 'ottili-inspector',
      role: 'complementary',
      'aria-label': label,
    },
    createElement(
      'div',
      { className: 'ottili-inspector__header' },
      createElement(Heading, { className: 'ottili-inspector__title', id: `${props.id}-title` }, label),
      hasClose
        ? createElement(
            'button',
            {
              type: 'button',
              className: 'ottili-inspector__close',
              'aria-label': closeLabel,
              'data-ottili-action': 'dismiss',
              onClick: props.onClose,
            },
            createElement(Glyph, { name: 'cross' }),
          )
        : null,
    ),
    props.sections === undefined
      ? props.children
      : props.sections.map((section) =>
          createElement(
            'section',
            {
              key: section.id,
              className: 'ottili-inspector__section',
              'aria-labelledby': `${props.id}-section-${section.id}`,
            },
            createElement(
              Heading,
              { className: 'ottili-inspector__section-title', id: `${props.id}-section-${section.id}` },
              section.title ?? (section.titleKey === undefined ? '' : translate(section.titleKey)),
            ),
            section.children,
          ),
        ),
  );
}

export interface MenuItem {
  readonly id: string;
  readonly labelKey: string;
  readonly icon?: string;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
  readonly separatorBefore?: boolean;
}

/**
 * A menu, usable entirely from the keyboard.
 *
 * `role="menu"` with `role="menuitem"` children, one tab stop, arrow keys inside, Escape to
 * close and focus back to the trigger. Disabled items stay in the arrow-key sequence and are
 * announced as disabled — skipping them entirely hides from a screen-reader user that the action
 * exists at all, which reads as a missing feature rather than an unavailable one.
 */
export function Menu(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly items: readonly MenuItem[];
  readonly open?: boolean;
  readonly context?: boolean;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      role: 'menu',
      id: props.id,
      className: cx('ottili-menu', props.context === true && 'ottili-menu--context'),
      'aria-label': translate(props.labelKey),
      'data-ottili-behaviour': props.context === true ? 'context-menu' : 'menu',
      'data-ottili-layer': 'dropdown',
      hidden: props.open === false,
    },
    ...props.items.flatMap((item, index) => {
      const nodes: ReactElement[] = [];
      if (item.separatorBefore === true) {
        nodes.push(
          createElement('div', {
            key: `${item.id}-sep`,
            role: 'separator',
            className: 'ottili-menu__separator',
          }),
        );
      }
      nodes.push(
        createElement(
          'button',
          {
            key: item.id,
            type: 'button',
            role: 'menuitem',
            className: cx(
              'ottili-menu__item',
              item.destructive === true && 'ottili-menu__item--destructive',
            ),
            'aria-disabled': item.disabled === true ? 'true' : undefined,
            tabIndex: index === 0 ? 0 : -1,
            'data-ottili-menu-item': item.id,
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
                createElement(Icon, { name: item.icon, size: 16 }),
              ),
          translate(item.labelKey),
        ),
      );
      return nodes;
    }),
  );
}

/**
 * A context menu with a keyboard opener.
 *
 * The trigger declares `Shift+F10` and the context-menu key in addition to right-click, and the
 * child's own handlers survive through `composeHandlers`. A context menu reachable only with a
 * pointer is a set of actions that does not exist for anyone using a keyboard, which is exactly
 * what the acceptance list means by "fully keyboard operable".
 */
export function ContextMenu(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly items: readonly MenuItem[];
  readonly children: ReactElement;
}): ReactElement {
  const child = props.children;
  const existing = isValidElement(child) ? (child.props as Record<string, unknown>) : {};
  const trigger = isValidElement(child)
    ? cloneElement(child as ReactElement<Record<string, unknown>>, {
        // Both spellings. A Foundation control takes its DOM attributes through `attributes`,
        // because a component that spread every prop it was given would put internal state on
        // the page; a plain host element (`<button>`, `<a>`) takes them directly. Sending both
        // is what lets `ContextMenu` wrap either without asking the caller which it has.
        attributes: {
          ...((existing['attributes'] as Record<string, string> | undefined) ?? {}),
          'aria-haspopup': 'menu',
          'aria-expanded': 'false',
          'data-ottili-controls': props.id,
          'data-ottili-context-trigger': props.id,
        },
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        'data-ottili-controls': props.id,
        'data-ottili-context-trigger': props.id,
        onKeyDown: composeHandlers(
          existing['onKeyDown'] as Handler<ReactKeyboardEvent>,
          (event) => {
            // The chord set comes from the behaviour module, which is also what a page with no
            // React at all runs. Restating it here would give the two paths room to disagree.
            if (isContextMenuChord(event)) {
              event.preventDefault();
              openContextMenuAt(props.id, event.currentTarget as unknown as Element);
            }
            if (event.key === 'Escape') closeOverlay(props.id);
          },
        ),
        onContextMenu: composeHandlers(
          existing['onContextMenu'] as Handler<ReactMouseEvent>,
          (event) => {
            event.preventDefault();
            openContextMenuAt(props.id, event.currentTarget as unknown as Element);
          },
        ),
      })
    : child;
  return createElement(
    'span',
    { className: 'ottili-context-menu' },
    trigger,
    createElement(Menu, {
      id: props.id,
      labelKey: props.labelKey,
      items: props.items,
      open: false,
      context: true,
    }),
  );
}

export function Popover(props: {
  readonly id: string;
  readonly labelKey: string;
  readonly children: ReactNode;
  readonly open?: boolean;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      role: 'dialog',
      id: props.id,
      className: 'ottili-popover',
      'aria-label': translate(props.labelKey),
      'data-ottili-behaviour': 'popover',
      'data-ottili-layer': 'popover',
      hidden: props.open === false,
    },
    props.children,
  );
}

export interface CommandPaletteProps {
  readonly id: string;
  /** Runs every registered provider. The caller owns transport and cancellation. */
  readonly search: (query: string, signal: AbortSignal) => Promise<readonly SearchGroup[]>;
  /** Called when the actor picks a runnable result. */
  readonly onSelect: (result: SearchResult) => void;
  /** Shown before the user types anything (SoT §20.4 "Recent"). */
  readonly recents?: readonly SearchResult[];
  readonly placeholder?: string;
  /** Category → visible heading. */
  readonly categoryLabels?: Readonly<Record<string, string>>;
  /** Rendered under the input: scope chips, "searching in Acme GmbH". */
  readonly scopeLabel?: string;
  readonly emptyHint?: string;
  /**
   * Optional virtualization. A palette that returns thousands of hits renders a window of them
   * over a scroll container rather than mounting every row: the DOM cost of 5000 `<option>`s is
   * the difference between a responsive palette and one that stutters for a second on every
   * keystroke (ch. 42's "Data: virtualization" row, and the same contract as `DataGrid`).
   *
   * Off by default -- a palette with a handful of results pays nothing, and a caller that never
   * says otherwise gets the full list, which is the honest default for a component that does
   * not know how many hits are coming.
   */
  readonly virtualization?: {
    readonly rowHeight: number;
    readonly viewportHeight: number;
    readonly overscan?: number;
  };
  /**
   * Customer-visible chrome strings. Foundation ships English fallbacks so an uninstrumented
   * caller still renders correctly, but SoT §17.2 forbids Foundation being a second, uncontrolled
   * text world: a product with a translator must be able to override every one of these.
   */
  readonly uiLabels?: {
    readonly dialogLabel?: string;
    readonly inputLabel?: string;
    readonly searching?: string;
    readonly resultsLabel?: string;
    readonly searchUnavailable?: string;
    readonly noResults?: (query: string) => string;
  };
}

const DEBOUNCE_MS = 160;

/** Category → catalogue key for the visible group heading (ch. 57). */
const CATEGORY_LABEL_KEYS: Readonly<Record<string, string>> = {
  pages: 'foundation.command.category.pages',
  commands: 'foundation.command.category.commands',
  records: 'foundation.command.category.records',
  files: 'foundation.command.category.files',
  flows: 'foundation.command.category.flows',
  help: 'foundation.command.category.help',
  settings: 'foundation.command.category.settings',
  integrations: 'foundation.command.category.integrations',
  extensions: 'foundation.command.category.extensions',
  recents: 'foundation.command.category.recents',
};

/** The palette's own chrome strings as catalogue keys, overridable per caller (ch. 57). */
const PALETTE_CHROME_KEYS = {
  dialogLabel: 'foundation.command.dialog_label',
  inputLabel: 'foundation.command.input_label',
  searching: 'foundation.command.searching',
  resultsLabel: 'foundation.command.results',
  searchUnavailable: 'foundation.command.search_unavailable',
} as const;

/**
 * A `FeatureState` result the actor may actually activate.
 *
 * v2's catalogue (foundation-contracts/renderer) has `ready` where v1 named `available`; a
 * `read_only` result can still be opened read-only. Every other state blocks activation and is
 * explained on the row instead.
 */
function isActionable(state: SearchResult['state']): boolean {
  // `degraded` is actionable on purpose. ch. 40's "degraded navigation" exists so the actor can
  // see what the system can still do while a dependency is unhealthy; hiding the row would make
  // the degraded state invisible, which is the opposite of what degraded navigation asks for.
  // It is explained on the row through `blockedReason`'s safe detail, not gated off.
  return (
    state === undefined ||
    state.state === 'ready' ||
    state.state === 'read_only' ||
    state.state === 'degraded'
  );
}

/** What the results area says when it has nothing to list. `none` means it has options to show. */
export type PaletteMessage =
  | { readonly kind: 'alert'; readonly text: string }
  | { readonly kind: 'status'; readonly text: string }
  | { readonly kind: 'hint'; readonly text: string }
  | { readonly kind: 'none' };

/**
 * The message a search state renders, and how loudly it is announced.
 *
 * This is a function rather than an inline ternary chain because the *placement* of this message
 * is the defect it exists to prevent. All three no-result states used to be rendered as children
 * of the `role="listbox"`, which a listbox may not own -- `aria-required-children`, critical, on
 * every page that mounts a palette. Keeping the decision here means the component has exactly one
 * place to put it, beside the listbox, and this is where the four states are actually checkable:
 * a server render of `CommandPalette` only ever reaches the state it starts in, so the other
 * three would otherwise be unaudited by anything.
 *
 * The announcement levels are ch. 55's "screen-reader announcements for asynchronous state": a
 * failed search interrupts (`alert`) because the person must act on it, a search that came back
 * empty is announced politely (`status`), and the pre-typing hint is not a state change at all, so
 * it is not a live region and would otherwise re-announce on every unrelated render.
 */
export function paletteMessage(state: {
  readonly failed: boolean;
  readonly hasResults: boolean;
  readonly query: string;
  readonly busy: boolean;
  readonly unavailableText: string;
  readonly noResultsText: (query: string) => string;
  readonly hintText: string;
}): PaletteMessage {
  const trimmed = state.query.trim();
  if (state.failed) return { kind: 'alert', text: state.unavailableText };
  if (state.busy || state.hasResults) return { kind: 'none' };
  if (trimmed.length > 0) return { kind: 'status', text: state.noResultsText(trimmed) };
  return { kind: 'hint', text: state.hintText };
}

/**
 * The command palette.
 *
 * One palette for the whole platform. It shows results from every registered provider grouped by
 * category, and it never renders an action the actor cannot take: a blocked result says why
 * instead of failing on activation. Open/close, the focus trap and Escape come from
 * `./behaviour` (via `openOverlay`/`closeOverlay` + `data-ottili-layer="modal"` plus a focus
 * trap), exactly like the other modals in this module — the palette holds no React open/close
 * state, only the search/selection state the behaviour cannot own. The `hidden` attribute is the
 * source of truth: a MutationObserver turns behaviour's unhide/hide into local `open` state.
 *
 * Ported from v1 (ottili-platform/packages/foundation/command/src/CommandPalette.tsx). Changed:
 * v1 took `open`/`onClose` and drove close from React; here the behaviour module drives open and
 * close, and `usePaletteShortcut` calls `openOverlay`. Types come from
 * `@ottili/foundation-core/search-provider` (v2's home for search contracts) instead of
 * `@ottili/foundation-contracts`, and the blocked-reason line uses `presentState` from
 * `@ottili/foundation-design` rather than v1's `describeBlockedState` (which v2 does not have).
 */
export function CommandPalette(props: CommandPaletteProps): ReactElement {
  const { translate } = useUi();
  // Defaults resolve from the message catalogue; a caller's explicit label/`uiLabels` override
  // still wins (ch. 57: no raw string below, and a product with a translator of its own can
  // replace any of these without forking the component).
  const labels = useMemo<Readonly<Record<string, string>>>(() => {
    const defaults = Object.fromEntries(
      Object.entries(CATEGORY_LABEL_KEYS).map(([category, key]) => [category, translate(key)]),
    );
    return { ...defaults, ...props.categoryLabels };
  }, [translate, props.categoryLabels]);
  const chrome = useMemo(
    () => ({
      dialogLabel: translate(PALETTE_CHROME_KEYS.dialogLabel),
      inputLabel: translate(PALETTE_CHROME_KEYS.inputLabel),
      searching: translate(PALETTE_CHROME_KEYS.searching),
      resultsLabel: translate(PALETTE_CHROME_KEYS.resultsLabel),
      searchUnavailable: translate(PALETTE_CHROME_KEYS.searchUnavailable),
      noResults: (query: string): string =>
        translate('foundation.command.no_results', { query }),
      ...props.uiLabels,
    }) as Required<NonNullable<CommandPaletteProps['uiLabels']>>,
    [translate, props.uiLabels],
  );

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<readonly SearchGroup[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  /**
   * One activation per open session. `closeOverlay` flips the layer's `hidden` attribute,
   * which the observer below turns into `setOpen(false)` -- an async React round-trip. A
   * second click on the same row therefore lands on a still-visible layer and re-fires
   * `onSelect`. Without this guard a double-click on a result calls the caller's transport
   * twice, which is exactly the idempotency failure ch. 17 puts on the operation: the
   * renderer has to make the second activation a no-op rather than trusting the caller to
   * de-duplicate. Cleared when the palette closes so a reopen can activate again.
   */
  const activatedRef = useRef(false);

  // The behaviour module flips `hidden` without a React re-render, so the component listens for
  // it rather than owning the open flag. Initial hidden (no `hidden` prop) means "closed".
  useEffect(() => {
    const layer = layerRef.current;
    if (layer === null) return;
    const sync = (): void => setOpen(!layer.hidden);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(layer, { attributes: true, attributeFilter: ['hidden'] });
    return () => observer.disconnect();
  }, []);

  // Reopening keeps nothing: a palette that remembers the last query shows stale results for a
  // page the user has already left (v1's own rationale, kept).
  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      return;
    }
    setQuery('');
    setGroups([]);
    setActiveIndex(0);
    setFailed(false);
    setBusy(false);
    activatedRef.current = false;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      setGroups([]);
      setBusy(false);
      setFailed(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setBusy(true);
      setFailed(false);
      props.search(trimmed, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) {
            setGroups(result);
            setActiveIndex(0);
          }
        })
        .catch(() => {
          // A failing provider must not close the palette: pages and commands from other
          // providers may still have arrived, and the user can still type.
          if (!controller.signal.aborted) {
            setGroups([]);
            setFailed(true);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, props.search]);

  // Flattened in render order, so one index can drive arrow keys across every group.
  const flat = useMemo<readonly SearchResult[]>(() => {
    if (query.trim().length === 0) return props.recents ?? [];
    return groups.flatMap((group) => group.results);
  }, [groups, query, props.recents]);

  // Virtualization windows *within* the flattened list, so a walk across groups stays contiguous
  // and the active index never falls outside the rendered window (ch. 42). The window is a pure
  // function of scrollTop and the flat list, exactly like DataGrid's.
  const virtualWindow = useMemo(() => {
    if (props.virtualization === undefined) return null;
    return computeVirtualWindow({
      rowCount: flat.length,
      rowHeight: props.virtualization.rowHeight,
      viewportHeight: props.virtualization.viewportHeight,
      scrollTop,
      ...(props.virtualization.overscan !== undefined ? { overscan: props.virtualization.overscan } : {}),
    });
  }, [flat.length, scrollTop, props.virtualization]);

  // A shorter result set must not leave the view scrolled past the end with nothing rendered.
  useEffect(() => {
    if (props.virtualization === undefined) return;
    const maxScroll = Math.max(
      0,
      flat.length * props.virtualization.rowHeight - props.virtualization.viewportHeight,
    );
    setScrollTop((current) => (current > maxScroll ? maxScroll : current));
  }, [flat.length, props.virtualization]);

  const activate = useCallback(
    (result: SearchResult): void => {
      // `isActionable` gates activation (a blocked/consent row never reaches onSelect);
      // the activatedRef guard gates re-activation. Both checked here, in one place.
      //
      // `result.id` is the contract's primary key (SearchResult.id: string, mandatory) and
      // the only thing the caller can key an action on. A result that arrives without one is
      // contract drift, and forwarding it to onSelect would hand the product an action it
      // cannot dispatch -- so it is refused here rather than rendered as a selectable row.
      if (
        !isActionable(result.state) ||
        activatedRef.current ||
        result.id === undefined ||
        result.id === ''
      )
        return;
      activatedRef.current = true;
      props.onSelect(result);
      closeOverlay(props.id);
    },
    [props.onSelect, props.id],
  );

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>): void => {
      // Escape is owned by the behaviour focus trap (`closeOverlay`); don't double-handle it.
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((current) => (flat.length === 0 ? 0 : (current + 1) % flat.length));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((current) =>
          flat.length === 0 ? 0 : (current - 1 + flat.length) % flat.length,
        );
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        // Space is not optional for a combobox: WAI-ARIA requires both Enter and Space to
        // commit the active option. Without it a keyboard-only actor who reaches the row with
        // Tab/arrow keys and presses the space bar (the default scroll action) gets nothing.
        event.preventDefault();
        const result = flat[activeIndex];
        if (result !== undefined) activate(result);
      }
    },
    [flat, activeIndex, activate],
  );

  // Keep the highlighted row in view when arrows walk past the visible window.
  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    if (active !== undefined && active !== null && typeof active.scrollIntoView === 'function') {
      active.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  const showRecents = query.trim().length === 0 && (props.recents ?? []).length > 0;
  const renderGroups: readonly SearchGroup[] = showRecents
    ? [{ category: 'recents', titleKey: 'search.recents', results: props.recents ?? [], truncated: false }]
    : groups;
  const hasResults = renderGroups.some((group) => group.results.length > 0);

  let optionIndex = -1;
  const resultsNodes: ReactNode[] = [];
  for (const group of renderGroups.filter((group) => group.results.length > 0)) {
    const rows: ReactNode[] = [];
    for (const result of group.results) {
      const flatIndex = flat.indexOf(result);
      if (
        virtualWindow !== null &&
        (flatIndex < virtualWindow.startIndex || flatIndex > virtualWindow.endIndex)
      ) {
        continue;
      }
      optionIndex += 1;
      const active = optionIndex === activeIndex;
      rows.push(
        createElement(
          'div',
          {
            key: result.id,
            className: cx('ottili-palette__row', active && 'is-active'),
            role: 'option',
            id: `${props.id}-option-${result.id}`,
            'aria-selected': active ? 'true' : 'false',
            'aria-disabled': isActionable(result.state) ? undefined : 'true',
            'data-active': active ? 'true' : undefined,
            onClick: () => activate(result),
            onMouseDown: (event: SyntheticEvent) => event.preventDefault(),
          },
          createElement(
            'span',
            { className: 'ottili-palette__row-icon', 'aria-hidden': 'true' },
            rowIcon(result.category),
          ),
          createElement(
            'span',
            { className: 'ottili-palette__row-text' },
            createElement('span', { className: 'ottili-palette__row-title' }, result.title),
            result.contextLabel === undefined
              ? null
              : createElement('span', { className: 'ottili-palette__row-context' }, result.contextLabel),
            blockedReason(result, translate) === null
              ? result.match === undefined
                ? null
                : createElement('span', { className: 'ottili-palette__row-match' }, result.match)
              : createElement(
                  'span',
                  { className: 'ottili-palette__row-blocked' },
                  blockedReason(result, translate) ?? '',
                ),
          ),
          result.primaryAction?.keyHint === undefined
            ? null
            : createElement('kbd', { className: 'ottili-palette__row-key' }, result.primaryAction.keyHint),
          result.category === 'commands'
            ? createElement(
                Badge,
                { intent: 'informative', children: translate('foundation.command.badge') },
              )
            : null,
        ),
      );
    }
    resultsNodes.push(
      createElement(
        'section',
        { key: group.category, className: 'ottili-palette__group', 'aria-label': labels[group.category] ?? group.category },
        createElement(
          'h2',
          { className: 'ottili-palette__group-title' },
          labels[group.category] ?? group.category,
        ),
        ...rows,
        group.truncated
          ? createElement(
              'p',
              { className: 'ottili-palette__truncated' },
              translate('foundation.command.more_results'),
            )
          : null,
      ),
    );
  }

  return createElement(
    'div',
    {
      className: 'ottili-palette-layer',
      'data-ottili-layer': 'modal',
      hidden: true,
      ref: layerRef,
    },
    createElement('div', { className: 'ottili-scrim', 'data-ottili-scrim': 'true' }),
    createElement(
      'div',
      {
        role: 'dialog',
        id: props.id,
        className: 'ottili-palette',
        'aria-modal': 'true',
        'aria-label': chrome.dialogLabel,
        'data-ottili-behaviour': 'focus-trap',
      },
      createElement(
        'div',
        { className: 'ottili-palette__input-row' },
        createElement(
          'span',
          { className: 'ottili-palette__icon', 'aria-hidden': 'true' },
          '\u2315',
        ),
        createElement('input', {
          ref: inputRef,
          type: 'text',
          role: 'combobox',
          className: 'ottili-palette__input',
          autoComplete: 'off',
          'aria-expanded': flat.length > 0 ? 'true' : 'false',
          'aria-controls': `${props.id}-results`,
          'aria-busy': busy ? 'true' : 'false',
          'aria-activedescendant':
            activeIndex >= 0 && flat[activeIndex] !== undefined
              ? `${props.id}-option-${flat[activeIndex]?.id}`
              : undefined,
          'aria-label': chrome.inputLabel,
          placeholder:
            props.placeholder ?? translate('foundation.command.input_placeholder'),
          value: query,
          onChange: (event: SyntheticEvent<HTMLInputElement>) => setQuery(event.currentTarget.value),
          onKeyDown,
        }),
        busy ? createElement(Spinner, { size: 'sm', labelKey: 'foundation.command.palette' }) : null,
        createElement(
          'kbd',
          { className: 'ottili-palette__hint' },
          translate('foundation.command.key_escape'),
        ),
      ),
      // A polite live region announces the outcome of every asynchronous search — how many
      // results arrived, that the search is running, or that it found nothing (ch. 55: a screen
      // reader has to hear async state without the pointer having to reach the results box).
      createElement(
        'div',
        { className: 'ottili-visually-hidden ottili-palette__live', 'aria-live': 'polite' },
        busy
          ? chrome.searching
          : hasResults
            ? resultCountLabel(flat.length, translate)
            : '',
      ),
      open && props.scopeLabel !== undefined
        ? createElement('p', { className: 'ottili-palette__scope' }, props.scopeLabel)
        : null,
      /*
       * The results listbox and the message that explains an empty one are siblings, never
       * parent and child.
       *
       * A `role="listbox"` may only own `option`(s), or a `group` of them, so the three
       * no-result branches that rendered their `<p>` inside the listbox produced
       * `aria-required-children` -- a *critical* axe violation -- on every Lab route that mounts
       * a command palette, and on every real consumer page that does the same. This is the
       * second occurrence of this exact defect class in the package: `ottili-list` in `data.ts`
       * already carries the fix and the reasoning ("a listbox may only contain options; a
       * `role="status"` child trips axe's `aria-required-children`"), and the rule was never
       * propagated here. An *empty* listbox is legitimate and is exactly what
       * search-with-no-matches now renders; only a non-option child is a violation.
       *
       * Moving the messages out also keeps them announced. The `failed` and `no results`
       * paragraphs are still live regions, so ch. 55's screen-reader announcements for
       * asynchronous state still hold -- a search that failed or came back empty is read out,
       * not merely drawn.
       */
      createElement(
        'div',
        { className: 'ottili-palette__results-wrap' },
        (() => {
          const message = paletteMessage({
            failed,
            hasResults,
            query,
            busy,
            unavailableText: chrome.searchUnavailable,
            noResultsText: chrome.noResults,
            hintText: props.emptyHint ?? translate('foundation.command.empty'),
          });
          if (message.kind === 'none') return null;
          return createElement(
            'p',
            // `hint` is the pre-typing empty state, not a transition, so it is not a live region.
            message.kind === 'hint'
              ? { className: 'ottili-palette__message' }
              : { className: 'ottili-palette__message', role: message.kind },
            message.text,
          );
        })(),
        createElement(
          'div',
          {
            className: 'ottili-palette__results',
            id: `${props.id}-results`,
            role: 'listbox',
            'aria-label': chrome.resultsLabel,
            'aria-busy': busy ? 'true' : 'false',
            'aria-rowcount': virtualWindow !== null ? flat.length : undefined,
            ...(virtualWindow !== null
              ? {
                  'aria-rowindex': activeIndex + 1,
                  style: {
                    position: 'relative',
                    height: `${props.virtualization!.viewportHeight}px`,
                    overflowY: 'auto',
                    overflowX: 'hidden',
                  },
                  onScroll: (event: { currentTarget: HTMLDivElement }) =>
                    setScrollTop(event.currentTarget.scrollTop),
                }
              : { ref: listRef }),
          },
          virtualWindow !== null
            ? [
                createElement('div', {
                  key: 'spacer-top',
                  className: 'ottili-palette__spacer',
                  'aria-hidden': 'true',
                  style: { height: `${virtualWindow.paddingTop}px` },
                }),
                ...resultsNodes,
                createElement('div', {
                  key: 'spacer-bottom',
                  className: 'ottili-palette__spacer',
                  'aria-hidden': 'true',
                  style: { height: `${virtualWindow.paddingBottom}px` },
                }),
              ]
            : resultsNodes,
        ),
      ),
      createElement(
        'footer',
        { className: 'ottili-palette__footer' },
        createElement(
          'span',
          null,
          createElement('kbd', null, '\u2191'),
          ' ',
          createElement('kbd', null, '\u2193'),
          ` ${translate('foundation.command.hint_navigate')}`,
        ),
        createElement(
          'span',
          null,
          createElement('kbd', null, '\u21B5'),
          ` ${translate('foundation.command.hint_select')}`,
        ),
        createElement(
          'span',
          null,
          createElement('kbd', null, translate('foundation.command.key_escape')),
          ` ${translate('foundation.command.hint_close')}`,
        ),
      ),
    ),
  );
}

/**
 * The glyph shown for a search category. A decorative row marker, `aria-hidden`, so it never
 * conflicts with the title a screen reader announces.
 */
function rowIcon(category: SearchGroup['category']): string {
  switch (category) {
    case 'pages':
      return '\u25A4';
    case 'commands':
      return '\u203A';
    case 'records':
      return '\u25C8';
    case 'files':
      return '\u{1F5CE}';
    case 'flows':
      return '\u2043';
    case 'help':
      return '?';
    case 'settings':
      return '\u2699';
    case 'integrations':
      return '\u21C4';
    case 'extensions':
      return '\u29C9';
    default:
      return '\u21BA';
  }
}

/**
 * The screen-reader announcement of how many results a search produced, singular-aware and
 * routed through the message catalogue (ch. 55 + ch. 57). The two keys are the catalogue's only
 * plural switch — `{count}` interpolation is the strictest form `foundation-core/i18n` allows.
 */
function resultCountLabel(
  count: number,
  translate: (key: string, values?: Readonly<Record<string, string | number>>) => string,
): string {
  return translate(
    count === 1
      ? 'foundation.command.results_count_one'
      : 'foundation.command.results_count_other',
    { count },
  );
}

/**
 * The reason a result cannot be activated, translated from its `FeatureState`, or `null` when it
 * can.
 */
function blockedReason(
  result: SearchResult,
  translate: (key: string) => string,
): string | null {
  if (isActionable(result.state)) return null;
  // isActionable returned false, so the state is present -- narrow past the undefined arm.
  const state = result.state;
  if (state === undefined) return null;
  // Present the reason through the design layer's message-key vocabulary (ch. 36 / SoT §14.16) --
  // the state name always has a presentation in foundation-design (the whole catalogue is
  // covered), so the title key always resolves to a string.
  return translate(presentState(state).titleKey);
}

/**
 * Binds the global palette shortcut: Cmd+K on macOS, Ctrl+K elsewhere — deliberately not while
 * the user is typing into another field, where Ctrl+K may already mean something. It opens the
 * palette through the behaviour system (`openOverlay`), the same path a trigger click uses.
 */
export function usePaletteShortcut(open: () => void, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        open();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, enabled]);
}

export function Toast(props: {
  readonly intent: 'neutral' | 'informative' | 'success' | 'warning' | 'danger';
  readonly titleKey?: string;
  readonly title?: string;
  readonly body?: string;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    {
      className: cx('ottili-toast', `ottili-toast--${props.intent}`),
      role: props.intent === 'danger' ? 'alert' : 'status',
      'aria-live': props.intent === 'danger' ? 'assertive' : 'polite',
      'data-ottili-layer': 'toast',
    },
    createElement(
      'strong',
      { className: 'ottili-toast__title' },
      props.title ?? (props.titleKey === undefined ? '' : translate(props.titleKey)),
    ),
    props.body === undefined
      ? null
      : createElement('p', { className: 'ottili-toast__body' }, props.body),
    createElement(
      'button',
      {
        type: 'button',
        className: 'ottili-toast__dismiss',
        'aria-label': translate('foundation.action.dismiss'),
        'data-ottili-action': 'dismiss',
      },
      createElement(Glyph, { name: 'cross' }),
    ),
  );
}

export function Banner(props: {
  readonly intent: 'neutral' | 'informative' | 'success' | 'warning' | 'danger';
  readonly children: ReactNode;
  readonly dismissible?: boolean;
}): ReactElement {
  const { translate } = useUi();
  return createElement(
    'div',
    { className: cx('ottili-banner', `ottili-banner--${props.intent}`), role: 'status' },
    createElement('div', { className: 'ottili-banner__content' }, props.children),
    props.dismissible === false
      ? null
      : createElement(
          'button',
          {
            type: 'button',
            className: 'ottili-banner__dismiss',
            'aria-label': translate('foundation.action.dismiss'),
            'data-ottili-action': 'dismiss',
          },
          createElement(Glyph, { name: 'cross' }),
        ),
  );
}

/**
 * A destructive confirmation dialog that requires typed confirmation.
 *
 * A "Delete" button that opens a confirm dialog is still one click away from being pressed by
 * accident; a dialog that requires the actor to type the name of what they are destroying is
 * not. `onConfirm` fires only when the typed text matches `confirmText` exactly — the input is
 * compared, not a checkbox, because a checkbox is something you can glance past.
 *
 * The input is wired to the dialog's `aria-describedby` so a screen reader announces the
 * requirement with the dialog itself, and the input carries `aria-invalid` while the text
 * mismatches. Focus lands on the input on open (not the first button), which is what makes the
 * type-to-confirm path usable from a keyboard: Tab once from the trigger reaches the field.
 */
export interface TypeConfirmDialogProps {
  readonly id: string;
  readonly titleKey?: string;
  readonly title?: string;
  readonly descriptionKey?: string;
  readonly description?: string;
  /** The exact text the actor must type. Shown verbatim — it is the contract, not a label. */
  readonly confirmText: string;
  readonly confirmLabelKey?: string;
  readonly confirmLabel?: string;
  readonly cancelLabelKey?: string;
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly destructive?: boolean;
  readonly busy?: boolean;
  readonly open?: boolean;
}

export function TypeConfirmDialog(props: TypeConfirmDialogProps): ReactElement {
  const { translate } = useUi();
  const title = props.title ?? (props.titleKey === undefined ? '' : translate(props.titleKey));
  const description =
    props.description ??
    (props.descriptionKey === undefined ? undefined : translate(props.descriptionKey));
  const confirmLabel =
    props.confirmLabel ??
    (props.confirmLabelKey === undefined ? undefined : translate(props.confirmLabelKey));
  const cancelLabel =
    props.cancelLabel ??
    (props.cancelLabelKey === undefined ? undefined : translate(props.cancelLabelKey));

  const [typed, setTyped] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset the field whenever the dialog closes so a second open starts clean, and land focus
  // on the input when it opens. Both are effects-driven: the first render of an open dialog
  // must not touch the DOM, only the committed one may.
  useEffect(() => {
    if (props.open === false) {
      setTyped('');
      return;
    }
    setTyped('');
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [props.open]);

  const matched = typed === props.confirmText;
  const hintKey = matched
    ? 'foundation.dialog.type_confirm_matched'
    : 'foundation.dialog.type_confirm_hint';
  const mismatchKey = matched ? undefined : 'foundation.dialog.type_confirm_mismatch';

  return createElement(
    'div',
    {
      className: 'ottili-dialog-layer',
      'data-ottili-layer': 'modal',
      hidden: props.open === false,
    },
    createElement('div', { className: 'ottili-scrim', 'data-ottili-scrim': 'true' }),
    createElement(
      'div',
      {
        role: 'alertdialog',
        id: props.id,
        className: cx('ottili-dialog ottili-dialog--alert', props.destructive === true && 'ottili-dialog--destructive'),
        'aria-modal': 'true',
        'aria-labelledby': `${props.id}-title`,
        'aria-describedby': `${props.id}-description ${props.id}-hint`,
        'data-ottili-behaviour': 'focus-trap',
      },
      createElement(Heading, { className: 'ottili-dialog__title', id: `${props.id}-title` }, title),
      description === undefined
        ? null
        : createElement(
            'p',
            { className: 'ottili-dialog__description', id: `${props.id}-description` },
            description,
          ),
      createElement(
        'div',
        { className: 'ottili-dialog__body' },
        createElement('p', { className: 'ottili-dialog__hint', id: `${props.id}-hint` }, translate(hintKey)),
        mismatchKey === undefined
          ? null
          : createElement(
              'p',
              { className: 'ottili-dialog__hint ottili-dialog__hint--mismatch', id: `${props.id}-mismatch` },
              translate(mismatchKey),
            ),
        // A native input, not `TextInput`: the dialog needs a *focus* ref (to land the cursor
        // in the field on open) and a *controlled* value (to gate `onConfirm` on what was
        // typed). `TextInput` is uncontrolled and ref-less by design — it is a form field
        // primitive, not a focus target — so wiring it here would mean reaching past the
        // component's contract. The accessible name is the same one `controlName` would have
        // produced: a visible label pointing at the field, which is what the hint paragraph
        // (`aria-describedby`) also points at.
        createElement('input', {
          ref: inputRef,
          id: `${props.id}-confirm`,
          className: 'ottili-input',
          type: 'text',
          value: typed,
          'aria-label': props.confirmText,
          'aria-describedby': `${props.id}-hint`,
          'aria-invalid': (typed.length > 0 && !matched) === true ? 'true' : undefined,
          placeholder: props.confirmText,
          readOnly: props.busy === true,
          disabled: props.busy === true,
          onChange: (event: SyntheticEvent<HTMLInputElement>) =>
            setTyped((event.currentTarget as HTMLInputElement).value),
          onKeyDown: (event: ReactKeyboardEvent) => {
            if (event.key === 'Enter' && matched && props.busy !== true) {
              event.preventDefault();
              props.onConfirm();
            }
          },
        }),
      ),
      createElement(
        'div',
        { className: 'ottili-dialog__actions' },
        cancelLabel === undefined
          ? null
          : createElement(
              'button',
              {
                type: 'button',
                className: 'ottili-button ottili-button--secondary',
                'data-ottili-action': 'dismiss',
                disabled: props.busy === true,
                onClick: props.onCancel,
              },
              cancelLabel,
            ),
        createElement(
          'button',
          {
            type: 'button',
            className: cx('ottili-button', props.destructive === true ? 'ottili-button--danger' : 'ottili-button--primary'),
            disabled: !matched || props.busy === true,
            'aria-busy': props.busy === true ? 'true' : undefined,
            onClick: props.onConfirm,
          },
          confirmLabel,
        ),
      ),
    ),
  );
}
