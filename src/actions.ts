'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./actions"
//
// The Actions family: button groups, link buttons, menu buttons, split buttons and toggles.
// SoT §47.2 (the v1 inventory's "Actions" axis) and ch. 42/43 (composite/grouped controls).
//
// Ported from Foundation v1:
//   ottili-platform/packages/foundation/ui/src/actions/ButtonGroup.tsx
//   ottili-platform/packages/foundation/ui/src/actions/LinkButton.tsx
//   ottili-platform/packages/foundation/ui/src/actions/MenuButton.tsx
//   ottili-platform/packages/foundation/ui/src/actions/SplitButton.tsx
//   ottili-platform/packages/foundation/ui/src/actions/Toggle.tsx
//   ottili-platform/packages/foundation/ui/src/actions/ToggleGroup.tsx
//
// What changed vs. v1: MenuButton and SplitButton now COMPOSE the v2 `Menu` primitive from
// `./overlays` (TASK-0011) and delegate open/close to `./behaviour`'s `openOverlay`/`closeOverlay`
// instead of v1's DropdownMenu + React useState. Outside-click and Escape close come from the
// behaviour module's dropdown layer for free. ToggleGroup's keyboard navigation is the behaviour
// system's roving tabindex (`data-ottili-behaviour="toggle-group"`, arrow keys move the single
// tab stop inside the group, Tab leaves it) rather than v1's React onKeyDown. Labels route
// through the message catalogue via useUi().translate (ch. 57); a literal override wins for
// callers that render their own text.

import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Menu, type MenuItem } from './overlays.js';
import { closeOverlay, isDisclosureChord, openOverlay } from './behaviour.js';
import { Glyph } from './primitives.js';
import { useUi } from './theme.js';
import { classNames as cx } from './classnames.js';

export const MODULE_ID = 'ottili.foundation.ui/actions' as const;

/**
 * Resolve a caller-facing label the same way every family in this package does.
 *
 * A literal is a decision and wins; otherwise the labelKey goes through the message catalogue
 * (ch. 57). Rendering an unlabelled group would be an ARIA failure, so both being absent throws
 * rather than silently producing an anonymous control.
 */
function resolveLabel(
  label: ReactNode | undefined,
  labelKey: string | undefined,
  translate: (key: string) => string,
  component: string,
): ReactNode {
  if (label !== undefined) return label;
  if (labelKey !== undefined) return translate(labelKey);
  throw new Error(`Actions: ${component} requires a label or labelKey`);
}

/**
 * Open/close state for a Menu that reconciles React with the behaviour module.
 *
 * `openOverlay`/`closeOverlay` in `./behaviour` flip the menu's `hidden` attribute — an outside
 * click or Escape closes it there, without React running — so React's `open` state must follow
 * the real DOM or a later re-render re-opens a menu the user just dismissed. This is the forms
 * module's `useCalendarOpen` pattern (ADR-0021: the single source of truth lives on the DOM the
 * behaviour owns).
 */
function useMenuOpen(
  menuId: string,
): readonly [boolean, (open: boolean, anchor: Element) => void] {
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  useEffect(() => {
    const overlay = document.getElementById(menuId);
    if (overlay === null) return;
    const sync = (): void => {
      const next = !overlay.hasAttribute('hidden');
      if (next !== openRef.current) {
        openRef.current = next;
        setOpen(next);
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
    return () => observer.disconnect();
  }, [menuId]);
  const commit = useCallback(
    (nextOpen: boolean, anchor: Element): void => {
      openRef.current = nextOpen;
      setOpen(nextOpen);
      if (nextOpen) openOverlay(menuId, anchor);
      else closeOverlay(menuId);
    },
    [menuId],
  );
  return [open, commit];
}

export interface ButtonGroupProps {
  readonly children: ReactNode;
  /** Visually attach the buttons into a segmented control. */
  readonly attach?: boolean;
  /** Required accessible name for the group. */
  readonly label: string;
  readonly className?: string;
}

/**
 * A labelled group of related actions.
 *
 * The `attach` variant visually merges its buttons into a segmented control; otherwise each
 * button keeps its own border. A set of buttons is not a toolbar, so the group carries no
 * roving behaviour of its own — the buttons keep their natural tab order.
 */
export function ButtonGroup(props: ButtonGroupProps): ReactElement {
  return createElement(
    'div',
    {
      className: cx('ottili-button-group', props.className),
      'data-attach': props.attach === true ? 'true' : undefined,
      role: 'group',
      'aria-label': props.label,
    },
    props.children,
  );
}

export interface LinkButtonProps {
  readonly children?: ReactNode;
  /** Makes the link button unavailable, with an accessible explanation when provided. */
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  readonly className?: string;
  readonly id?: string;
}

/**
 * A button that looks like a link.
 *
 * Used for in-page actions that must not be mistaken for navigation. The disabled reason is
 * carried as a `title` so a disabled action is explained rather than silently unavailable (a
 * disabled control with no reason is a SoT §5 rule 8 failure).
 */
export function LinkButton(props: LinkButtonProps): ReactElement {
  return createElement(
    'button',
    {
      type: 'button',
      id: props.id,
      className: cx('ottili-link-button', props.className),
      disabled: props.disabled === true,
      'aria-disabled': props.disabled === true ? 'true' : undefined,
      title: props.disabled === true ? props.disabledReason : undefined,
    },
    props.children,
  );
}

export interface ToggleProps {
  /** The visible label. */
  readonly label: ReactNode;
  readonly pressed: boolean;
  readonly onPressedChange: (pressed: boolean) => void;
  /** The value reported to a parent form, if any. */
  readonly value?: string;
  readonly disabled?: boolean;
  readonly className?: string;
}

/**
 * A standalone push button with `aria-pressed`.
 *
 * Clicking flips the pressed state through the caller's handler. A native button with an
 * explicit `role="button"` restates the semantics for any tooling that looks for the ARIA role.
 */
export function Toggle(props: ToggleProps): ReactElement {
  return createElement(
    'button',
    {
      type: 'button',
      role: 'button',
      className: cx('ottili-toggle', props.className),
      'aria-pressed': props.pressed ? 'true' : 'false',
      disabled: props.disabled === true,
      'aria-disabled': props.disabled === true ? 'true' : undefined,
      value: props.value,
      onClick: (): void => props.onPressedChange(!props.pressed),
    },
    props.label,
  );
}

export interface ToggleItem {
  readonly id: string;
  /** A literal label; wins over `labelKey` when both are present. */
  readonly label?: ReactNode;
  readonly labelKey?: string;
  readonly disabled?: boolean;
  /** A11y explanation for a disabled item. */
  readonly disabledReason?: string;
}

export interface ToggleGroupProps {
  readonly items: readonly ToggleItem[];
  /** Selected ids. For single-select, the array has one value. */
  readonly value: readonly string[];
  readonly onValueChange: (value: readonly string[]) => void;
  /** Required accessible name for the group. */
  readonly label?: string;
  readonly labelKey?: string;
  /** Single selection when false. */
  readonly multiple?: boolean;
  /** Visually merge the toggles. */
  readonly attach?: boolean;
  readonly className?: string;
}

/**
 * The item that owns the single tab stop in a roving group.
 *
 * The first selected, enabled item owns `tabindex="0"`; with nothing selected the first enabled
 * item does. Everything else is `tabindex="-1"`, so Tab lands on one item and the arrow keys move
 * between them without leaving the group — the ARIA toggle-group roving-tabindex pattern.
 *
 * Exported as a pure helper (per the repo's `records`/`primitives` precedent) so the tabstop
 * decision is unit-tested directly in a node environment; the group's in-browser roving
 * behaviour is asserted separately in `tests/browser/actions.spec.ts`.
 */
export function rovingStop(
  items: readonly ToggleItem[],
  value: readonly string[],
): string | undefined {
  const firstSelected = items.find((item) => value.includes(item.id) && !item.disabled);
  if (firstSelected !== undefined) return firstSelected.id;
  return items.find((item) => !item.disabled)?.id;
}

/**
 * A set of related toggles with roving-tabindex keyboard navigation.
 *
 * Single and multiple selection modes. One item owns the tab stop; ArrowRight/ArrowLeft (and the
 * behaviour system's Home/End) move it inside the group, and Tab leaves the group — the items
 * never trap the keyboard. Disabled items stay in the arrow sequence and are announced disabled,
 * matching the repo rule that a disabled control still exists for a screen-reader user.
 */
export function ToggleGroup(props: ToggleGroupProps): ReactElement {
  const { translate } = useUi();
  const label = resolveLabel(props.label, props.labelKey, translate, 'ToggleGroup');
  const stop = rovingStop(props.items, props.value);

  const toggle = (id: string): void => {
    const isSelected = props.value.includes(id);
    if (props.multiple === true) {
      props.onValueChange(
        isSelected ? props.value.filter((v) => v !== id) : [...props.value, id],
      );
    } else {
      props.onValueChange([id]);
    }
  };

  return createElement(
    'div',
    {
      className: cx('ottili-toggle-group', props.className),
      'data-attach': props.attach === true ? 'true' : undefined,
      'data-ottili-behaviour': 'toggle-group',
      role: 'group',
      'aria-label': label,
    },
    ...props.items.map((item) => {
      const pressed = props.value.includes(item.id);
      const itemLabel =
        item.label !== undefined ? item.label : translate(item.labelKey ?? item.id);
      return createElement(
        'button',
        {
          key: item.id,
          type: 'button',
          role: 'button',
          className: 'ottili-toggle',
          'aria-pressed': pressed ? 'true' : 'false',
          'aria-disabled': item.disabled === true ? 'true' : undefined,
          title: item.disabled === true ? item.disabledReason : undefined,
          tabIndex: stop === item.id ? 0 : -1,
          onClick: (): void => {
            if (item.disabled !== true) toggle(item.id);
          },
        },
        itemLabel,
      );
    }),
  );
}

export interface MenuButtonProps {
  /** The id of the menu this trigger opens. */
  readonly id: string;
  /** Accessible label for the whole menu (a catalogue key). */
  readonly menuLabelKey: string;
  /** The visible trigger label. */
  readonly label?: ReactNode;
  readonly labelKey?: string;
  readonly items: readonly MenuItem[];
  readonly disabled?: boolean;
  readonly className?: string;
}

/**
 * A trigger button that opens a dropdown menu.
 *
 * Composes the v2 `Menu` primitive (TASK-0011) rather than reimplementing dropdown positioning:
 * the trigger carries `data-ottili-controls`, opens through the behaviour module, and outside
 * click / Escape close come from the behaviour's dropdown layer. The trigger is a plain
 * foundation button so keyboard users can activate it and see `aria-expanded` update.
 */
export function MenuButton(props: MenuButtonProps): ReactElement {
  const { translate } = useUi();
  const triggerLabel =
    props.label !== undefined ? props.label : translate(props.labelKey ?? props.id);
  const [open, setOpen] = useMenuOpen(props.id);

  const onTriggerClick = (event: ReactMouseEvent<HTMLElement>): void => {
    setOpen(!open, event.currentTarget);
  };
  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (isDisclosureChord(event)) {
      event.preventDefault();
      setOpen(true, event.currentTarget);
    }
  };

  return createElement(
    'span',
    { className: cx('ottili-menu-button', props.className) },
    createElement(
      'button',
      {
        type: 'button',
        className: 'ott-button ott-button--secondary ott-menu-button__trigger ottili-button ottili-button--secondary ottili-menu-button__trigger',
        disabled: props.disabled === true,
        'aria-haspopup': 'menu',
        'aria-expanded': open ? 'true' : 'false',
        'data-ottili-controls': props.id,
        onClick: onTriggerClick,
        onKeyDown: onTriggerKeyDown,
      },
      triggerLabel,
    ),
    createElement(Menu, {
      id: props.id,
      labelKey: props.menuLabelKey,
      items: props.items,
      open,
    }),
  );
}

export interface SplitButtonProps {
  /** The id of this button's primary control. */
  readonly id: string;
  /** The id of the menu the disclosure opens. */
  readonly menuId: string;
  /** Accessible label for the disclosure / menu (a catalogue key). */
  readonly menuLabelKey: string;
  /** The primary action's label. */
  readonly label?: ReactNode;
  readonly labelKey?: string;
  /** Called when the primary action is activated. */
  readonly onAction: () => void;
  readonly items: readonly MenuItem[];
  readonly disabled?: boolean;
  /** Whether the primary action is in progress (disables the control, keeps it focusable). */
  readonly busy?: boolean;
  readonly className?: string;
}

/**
 * A primary action with a secondary dropdown.
 *
 * Two separate focusable controls, so a keyboard user can run the default action without opening
 * the menu and can reach the disclosure independently. The primary action fires on click (and a
 * native button's Enter); the disclosure opens the composed `Menu` on its own click or on
 * Alt+ArrowDown. Outside click and Escape close the menu through the behaviour module.
 */
export function SplitButton(props: SplitButtonProps): ReactElement {
  const { translate } = useUi();
  const primaryLabel =
    props.label !== undefined ? props.label : translate(props.labelKey ?? props.menuId);
  const menuLabel = translate(props.menuLabelKey);
  const [open, setOpen] = useMenuOpen(props.menuId);

  const onDisclosureClick = (event: ReactMouseEvent<HTMLElement>): void => {
    setOpen(!open, event.currentTarget);
  };
  const onDisclosureKeyDown = (event: ReactKeyboardEvent<HTMLElement>): void => {
    if (isDisclosureChord(event)) {
      event.preventDefault();
      setOpen(true, event.currentTarget);
    }
  };

  const unactionable = props.disabled === true || props.busy === true;

  return createElement(
    'span',
    { className: cx('ottili-split-button', props.className) },
    createElement(
      'button',
      {
        type: 'button',
        id: props.id,
        className: 'ott-button ott-button--primary ott-split-button__main ottili-button ottili-button--primary ottili-split-button__main',
        disabled: unactionable,
        'aria-disabled': unactionable ? 'true' : undefined,
        onClick: props.onAction,
      },
      primaryLabel,
    ),
    createElement(
      'button',
      {
        type: 'button',
        className: 'ott-button ott-button--primary ott-split-button__action ottili-button ottili-button--primary ottili-split-button__action',
        'aria-label': menuLabel,
        'aria-haspopup': 'menu',
        'aria-expanded': open ? 'true' : 'false',
        disabled: props.disabled === true,
        'aria-disabled': unactionable ? 'true' : undefined,
        'data-ottili-controls': props.menuId,
        onClick: onDisclosureClick,
        onKeyDown: onDisclosureKeyDown,
      },
      createElement(
        'span',
        { className: 'ottili-split-button__caret', 'aria-hidden': 'true' },
        createElement(Glyph, { name: 'caret-down' }),
      ),
    ),
    createElement(Menu, {
      id: props.menuId,
      labelKey: props.menuLabelKey,
      items: props.items,
      open,
    }),
  );
}
