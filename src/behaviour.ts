'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./behaviour"
//
// Keyboard and focus behaviour, with no framework in it.
//
// The markup is rendered by React; the behaviour is this module. One implementation, attached to
// `data-ottili-behaviour` hooks, used by the shipped page and by the browser conformance run
// alike. ADR-0021 records why the two are separate: a behaviour written inside components is a
// behaviour that has to be re-tested per component, and the parts everybody forgets — focus
// restore after Escape, the roving tab index after a disabled item, the tab stop that survives a
// re-render — are exactly the parts that then differ between the eleven places they were
// written.
//
// Positioning contract (TASK-0011, ADR-0021): `openOverlay` owns the popover position. A popover
// opens below its controller (`data-ottili-controls` or `aria-controls`), clamped to the
// viewport so it never overflows at a narrow width. The component never sets its own left/top --
// one clamp, verified in the browser conformance run.
//
// This module imports nothing. It is the file the browser loads directly, which is also what
// keeps it inside its bundle budget.

export const MODULE_ID = 'ottili.foundation.ui/behaviour' as const;

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Where focus came from, per overlay. Restoring to the trigger is the point of storing it. */
const returnFocus = new Map<string, Element>();

function isElement(value: unknown): value is HTMLElement {
  return (
    typeof value === 'object' && value !== null && 'tagName' in (value as Record<string, unknown>)
  );
}

export function focusables(root: Element): readonly HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  );
}

export function setTooltipVisible(id: string, visible: boolean): void {
  if (typeof document === 'undefined') return;
  const tip = document.getElementById(id);
  if (tip === null) return;
  tip.hidden = !visible;
}

/**
 * Open an overlay and remember where focus was.
 *
 * The anchor is stored before focus moves, not read back afterwards: by the time the overlay has
 * focus, `document.activeElement` is inside the overlay and the trigger is unrecoverable.
 */

/**
 * Minimal overlay-change bus.
 *
 * `openOverlay`/`closeOverlay` mutate the DOM directly (that is the point of the behaviour
 * module: it works on a server-rendered page with no React hydration), so a React component
 * that renders `aria-expanded` from a prop cannot know whether the drawer is actually up --
 * the click that opened it was handled by `attach()`, not by a React handler. Without this bus
 * the toggle announced `aria-expanded="false"` while the drawer was open, which is the exact
 * inverse of the state a screen reader announces (ch. 42, ADR-0021).
 *
 * One bus, no framework: `subscribe` returns an unsubscribe function, and every open/close
 * emits to every subscriber. Callers that do not care simply do not subscribe.
 */
const overlayChangeListeners = new Set<(id: string, open: boolean) => void>();

export function onOverlayChange(callback: (id: string, open: boolean) => void): () => void {
  overlayChangeListeners.add(callback);
  return () => overlayChangeListeners.delete(callback);
}

function emitOverlayChange(id: string, open: boolean): void {
  for (const listener of Array.from(overlayChangeListeners)) listener(id, open);
}

export function openOverlay(id: string, anchor?: Element | null): void {
  if (typeof document === 'undefined') return;
  const overlay = document.getElementById(id);
  if (overlay === null) return;
  const trigger = anchor ?? document.activeElement;
  if (trigger !== null && isElement(trigger)) returnFocus.set(id, trigger);
  overlay.hidden = false;
  emitOverlayChange(id, true);
  const layer = overlay.closest('[data-ottili-layer]');
  if (layer !== null && layer !== overlay) (layer as HTMLElement).hidden = false;
  if (overlay.getAttribute('data-ottili-behaviour') === 'popover') {
    positionPopover(overlay, controllerFor(id));
  }
  const first = focusables(overlay)[0];
  if (first !== undefined) first.focus();
  const controller = controllerFor(id);
  if (controller !== null) controller.setAttribute('aria-expanded', 'true');
}

/**
 * Place a popover below its controller, clamped to the viewport (ADR-0021).
 *
 * A popover is the one overlay whose position changes with its trigger, so it is positioned in
 * the behaviour module rather than in the component: a component that positioned it would have
 * to know the viewport and would duplicate the clamp the conformance run checks. The preferred
 * position is just below the anchor's inline-start edge, clamped so the whole box stays on
 * screen at a narrow width.
 */
function positionPopover(overlay: HTMLElement, anchor: Element | null): void {
  const gap = 8;
  overlay.style.position = 'fixed';
  overlay.style.inset = '0 auto auto 0';
  const width = overlay.offsetWidth;
  const height = overlay.offsetHeight;
  const viewportWidth =
    typeof window === 'undefined' ? width : window.innerWidth;
  const viewportHeight =
    typeof window === 'undefined' ? height : window.innerHeight;
  let left: number;
  let top: number;
  if (anchor !== null && anchor instanceof HTMLElement) {
    const rect = anchor.getBoundingClientRect();
    left = rect.left;
    top = rect.bottom + gap;
  } else {
    left = gap;
    top = gap;
  }
  // Clamp horizontally and vertically; the box never overflows whichever edge it started on.
  left = Math.max(gap, Math.min(left, viewportWidth - width - gap));
  top = Math.max(gap, Math.min(top, viewportHeight - height - gap));
  overlay.style.left = `${left}px`;
  overlay.style.top = `${top}px`;
}

/**
 * The element that opens an overlay.
 *
 * Found by `data-ottili-controls`, not by `aria-controls`. The two used to be the same attribute,
 * which meant the wiring this module needs was also an ARIA relationship — and ARIA forbids
 * `aria-controls` alongside `aria-haspopup` pointing at a popup that may not exist yet. Machine
 * wiring and the accessibility tree are different vocabularies; conflating them made one of them
 * wrong. `aria-controls` is still honoured for a caller that renders its own trigger.
 */
function controllerFor(id: string): Element | null {
  return (
    document.querySelector(`[data-ottili-controls="${id}"]`) ??
    document.querySelector(`[aria-controls="${id}"]`)
  );
}

/**
 * Close an overlay and put focus back where it came from.
 *
 * If the trigger has since left the document, focus goes to the main landmark rather than to the
 * body. Focus on `<body>` is the state where the next Tab starts from the top of the page, and
 * someone who has just cancelled a dialog deep in a form has to walk back down to it.
 */
export function closeOverlay(id: string): void {
  if (typeof document === 'undefined') return;
  const overlay = document.getElementById(id);
  if (overlay !== null) {
    overlay.hidden = true;
    emitOverlayChange(id, false);
    const layer = overlay.closest('[data-ottili-layer]');
    if (layer !== null && layer !== overlay) (layer as HTMLElement).hidden = true;
  }
  const controller = controllerFor(id);
  if (controller !== null) controller.setAttribute('aria-expanded', 'false');
  const trigger = returnFocus.get(id);
  returnFocus.delete(id);
  if (trigger !== undefined && document.contains(trigger) && isElement(trigger)) {
    trigger.focus();
    return;
  }
  const main = document.getElementById('ottili-main');
  if (main !== null) main.focus();
}

/**
 * The chords that open a context menu.
 *
 * One definition, used by the delegated listener below *and* by the React trigger. Shift+F10 is
 * the chord every platform guarantees; `ContextMenu` is the dedicated key some keyboards carry,
 * and it is the one people who have it actually press. Stating the set twice is how the two
 * paths drift until the menu opens in a hydrated app and not on a server-rendered page.
 */
export function isContextMenuChord(event: {
  readonly key: string;
  readonly shiftKey: boolean;
}): boolean {
  return (event.shiftKey && event.key === 'F10') || event.key === 'ContextMenu';
}

export function openContextMenuAt(id: string, anchor: Element | null): void {
  openOverlay(id, anchor);
}

/**
 * The chord that opens a disclosure without activating its primary action.
 *
 * Defined here, next to `isContextMenuChord`, for the same reason that one is here: this is the
 * file a server-rendered page loads, so a chord that only exists in a React prop is a chord that
 * does not exist on the page the conformance run measures. `MenuButton` imports this rather than
 * restating it — two spellings of "open without activating" is two chances to drift.
 */
export function isDisclosureChord(event: Pick<KeyboardEvent, 'key' | 'altKey'>): boolean {
  return event.key === 'ArrowDown' && event.altKey;
}

/**
 * Open, or close, the dropdown a disclosure trigger controls.
 *
 * This is the delegated counterpart to a React trigger's own `onClick`, and it is here for the
 * reason the module header states: the markup is rendered by React, the behaviour is this file.
 *
 * It was missing, and the omission was invisible to every accessibility rule in the sweep. A
 * `MenuButton` opens itself from a React `onClick`, and a server-rendered page loads this module
 * and nothing else — no React, no hydration, so no `onClick`. The result was a row action menu
 * on every data grid that could not be opened at all, by pointer or by keyboard: `aria-expanded`
 * stayed `false` and the menu stayed `hidden`. Not a 2.1.1 edge case, a control that does nothing.
 *
 * `data-ottili-context-trigger` is skipped on purpose. Those triggers already have a branch of
 * their own above, and a context menu is opened by `openContextMenuAt` rather than toggled.
 */
function toggleControlledOverlay(trigger: Element, onlyOpen: boolean): boolean {
  if (trigger.hasAttribute('data-ottili-context-trigger')) return false;
  const id = trigger.getAttribute('data-ottili-controls') ?? trigger.getAttribute('aria-controls');
  if (id === null || id.length === 0) return false;
  const overlay = document.getElementById(id);
  if (overlay === null) return false;
  if (!overlay.hidden) {
    if (onlyOpen) return true;
    closeOverlay(id);
    return true;
  }
  // One disclosure at a time, the same single-open contract the outside-click close below and the
  // combobox already hold. Two open dropdowns means Escape and focus restore have to guess which
  // one the person meant.
  for (const other of Array.from(
    document.querySelectorAll<HTMLElement>('[data-ottili-layer="dropdown"]:not([hidden])'),
  )) {
    if (other.id !== id) closeOverlay(other.id);
  }
  openOverlay(id, trigger);
  return true;
}

// ---------------------------------------------------------------------------------- roving sets

function rovingItems(container: Element): readonly HTMLElement[] {
  // A toggle group (TASK-0020) has no item role on its buttons — `aria-pressed` is the state of
  // interest — but the generic `focusables` fallback would winnow them down to only the single
  // `tabindex="0"` stop, leaving a roving set with one member. The buttons are the set.
  if (container.getAttribute('data-ottili-behaviour') === 'toggle-group') {
    return Array.from(container.querySelectorAll<HTMLElement>('button[role="button"]'));
  }
  const explicit = container.querySelectorAll<HTMLElement>(
    '[role="tab"],[role="radio"],[role="menuitem"],[role="treeitem"],[role="option"]',
  );
  return explicit.length > 0 ? Array.from(explicit) : focusables(container);
}

/**
 * Move the tab stop.
 *
 * Disabled items keep their place in the sequence and can be landed on. Skipping them is the
 * common implementation and it hides the item from anyone who cannot see it greyed out — the
 * action then appears to not exist, rather than to be unavailable right now.
 */
function moveRoving(container: Element, from: HTMLElement, delta: number | 'first' | 'last'): void {
  const items = rovingItems(container);
  if (items.length === 0) return;
  const index = items.indexOf(from);
  const next =
    delta === 'first'
      ? 0
      : delta === 'last'
        ? items.length - 1
        : (index + delta + items.length) % items.length;
  const target = items[next];
  if (target === undefined) return;
  for (const item of items) item.tabIndex = item === target ? 0 : -1;
  target.focus();
}

const HORIZONTAL = new Set(['tablist', 'radiogroup', 'toolbar']);

function handleRoving(event: KeyboardEvent, container: Element, current: HTMLElement): boolean {
  const role = container.getAttribute('role') ?? '';
  const behaviour = container.getAttribute('data-ottili-behaviour') ?? '';
  const horizontal = HORIZONTAL.has(role) || behaviour === 'toggle-group';
  const forward = horizontal ? 'ArrowRight' : 'ArrowDown';
  const backward = horizontal ? 'ArrowLeft' : 'ArrowUp';
  switch (event.key) {
    case forward:
      moveRoving(container, current, 1);
      return true;
    case backward:
      moveRoving(container, current, -1);
      return true;
    case 'Home':
      moveRoving(container, current, 'first');
      return true;
    case 'End':
      moveRoving(container, current, 'last');
      return true;
    default:
      return false;
  }
}

/**
 * The calendar-grid keyboard contract (TASK-0012, ADR-0021).
 *
 * A `<div role="grid">` of day buttons laid out seven per week: the arrow keys move a roving
 * tab stop (Left/Right = one day, Up/Down = a week, Home/End = the current week) and Enter
 * commits the focused day — the same commit a click performs, so the single source of truth for
 * "day chosen" lives in the component's own click handler. It lives here rather than in the
 * component because the conformance run drives the shipped page's DOM, which has no React
 * `onKeyDown` after hydration.
 */
function handleCalendarKeydown(
  event: KeyboardEvent,
  grid: HTMLElement,
  current: HTMLElement,
): boolean {
  const days = Array.from(
    grid.querySelectorAll<HTMLElement>('[role="gridcell"] [data-ottili-day]'),
  );
  if (days.length === 0) return false;
  const index = days.indexOf(current);
  if (index === -1) return false;

  const move = (delta: number | 'home' | 'end'): void => {
    let next: number;
    if (delta === 'home') next = index - (index % 7);
    else if (delta === 'end') next = index - (index % 7) + 6;
    else next = Math.max(0, Math.min(days.length - 1, index + delta));
    const target = days[next];
    if (target === undefined) return;
    for (const day of days) day.tabIndex = day === target ? 0 : -1;
    target.focus();
  };

  switch (event.key) {
    case 'ArrowLeft':
      move(-1);
      return true;
    case 'ArrowRight':
      move(1);
      return true;
    case 'ArrowUp':
      move(-7);
      return true;
    case 'ArrowDown':
      move(7);
      return true;
    case 'Home':
      move('home');
      return true;
    case 'End':
      move('end');
      return true;
    case 'Enter':
    case ' ':
      event.preventDefault();
      current.click();
      return true;
    default:
      return false;
  }
}

// ------------------------------------------------------------------------------------- the trap

export function trapTab(event: KeyboardEvent, trap: Element): void {
  const items = focusables(trap);
  if (items.length === 0) {
    event.preventDefault();
    return;
  }
  const first = items[0] as HTMLElement;
  const last = items[items.length - 1] as HTMLElement;
  const active = document.activeElement;
  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

// ----------------------------------------------------------------------------------- the attach

/**
 * Attach every behaviour to a subtree.
 *
 * One delegated `keydown` listener rather than a listener per element: a grid with ten thousand
 * rows would otherwise install ten thousand listeners, and the ones on rows that scrolled out of
 * the virtual window would be the ones nobody removed.
 */
export function attach(root: ParentNode = document): () => void {
  const host = root as unknown as Element & { addEventListener: Element['addEventListener'] };

  for (const box of Array.from(
    root.querySelectorAll<HTMLInputElement>('[data-ottili-indeterminate="true"]'),
  )) {
    box.indeterminate = true;
  }

  const onKeyDown = (event: Event): void => {
    const keyEvent = event as KeyboardEvent;
    const target = keyEvent.target;
    if (!isElement(target)) return;

    const trap = target.closest('[data-ottili-behaviour="focus-trap"]');
    if (trap !== null) {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        closeOverlay(trap.id);
        return;
      }
      if (keyEvent.key === 'Tab') {
        trapTab(keyEvent, trap);
        return;
      }
    }

    const comboboxRoot = target.closest('[data-ottili-behaviour="combobox"]');
    if (comboboxRoot !== null && handleComboboxKeydown(keyEvent, comboboxRoot)) {
      keyEvent.preventDefault();
      return;
    }

    // The calendar grid (DatePicker/DateTimePicker popover, TASK-0012): arrows move the roving
    // tab stop, Enter commits the focused day through its own click handler.
    const calendarGrid = target.closest<HTMLElement>('[data-ottili-behaviour="calendar"]');
    if (calendarGrid !== null && handleCalendarKeydown(keyEvent, calendarGrid, target)) {
      keyEvent.preventDefault();
      return;
    }

    // The disclosure chord, for the same reason as the context-menu opener below it: a trigger
    // that only opens from a React prop is a trigger that does not open on a server-rendered page.
    // `Enter` and `Space` already produce a click, so the delegated click handler covers them.
    const disclosureTrigger = target.closest('[data-ottili-controls],[aria-controls]');
    if (disclosureTrigger !== null && isDisclosureChord(keyEvent)) {
      keyEvent.preventDefault();
      toggleControlledOverlay(disclosureTrigger, true);
      return;
    }

    // The context-menu opener, implemented here rather than only in a React handler.
    //
    // A server-rendered page loads this module and nothing else — no React, no hydration — so a
    // keyboard contract that lived in an `onKeyDown` prop would work in a hydrated application
    // and silently not exist on the page the conformance run measures. ADR-0021 says the
    // behaviour is implemented once, in this file; the React trigger delegates to it.
    const contextTrigger = target.closest('[data-ottili-context-trigger]');
    if (contextTrigger !== null && isContextMenuChord(keyEvent)) {
      const id = contextTrigger.getAttribute('data-ottili-context-trigger');
      if (id !== null) {
        keyEvent.preventDefault();
        openContextMenuAt(id, contextTrigger);
        return;
      }
    }

    const menu = target.closest('[role="menu"]');
    if (menu !== null) {
      if (keyEvent.key === 'Escape') {
        keyEvent.preventDefault();
        closeOverlay(menu.id);
        return;
      }
      if (handleRoving(keyEvent, menu, target)) {
        keyEvent.preventDefault();
        return;
      }
    }

    const roving = target.closest(
      '[data-ottili-behaviour="roving"],[data-ottili-behaviour="tabs"],[data-ottili-behaviour="toggle-group"],[role="tablist"],[role="radiogroup"]',
    );
    if (roving !== null && handleRoving(keyEvent, roving, target)) {
      keyEvent.preventDefault();
      return;
    }

    const tree = target.closest('[data-ottili-behaviour="tree"]');
    if (tree !== null && handleTree(keyEvent, tree, target)) {
      keyEvent.preventDefault();
      return;
    }

    if (keyEvent.key === 'Escape') {
      const tooltipFor = target.getAttribute('data-ottili-tooltip-for');
      if (tooltipFor !== null) setTooltipVisible(tooltipFor, false);
      // Escape closes an open dropdown-layer popover (the DatePicker/DateTimePicker calendar)
      // too, restoring focus to its trigger (ADR-0021's outside-click contract, keyboard side).
      const dropdown = target.closest<HTMLElement>('[data-ottili-layer="dropdown"]');
      if (dropdown !== null && !dropdown.hasAttribute('hidden')) closeOverlay(dropdown.id);
    }
  };

  const onClick = (event: Event): void => {
    const target = event.target;
    if (!isElement(target)) return;
    if (
      target.closest('[data-ottili-action="dismiss"]') !== null ||
      target.matches('[data-ottili-scrim="true"]')
    ) {
      const layer = target.closest('[data-ottili-layer]');
      const dialog = layer?.querySelector('[role="dialog"],[role="menu"]');
      if (dialog !== null && dialog !== undefined) closeOverlay(dialog.id);
      return;
    }

    // An outside click closes every open dropdown. A dropdown (menu or popover on a `dropdown`
    // layer) that stays up after the pointer has moved on is a menu that steals the next click;
    // the same single-open contract the combobox below already honours. Clicking *inside* a
    // menu (a menuitem) or on that menu's own controller keeps it open, so a row can be
    // activated without the pointer racing the roving focus.
    for (const dropdown of Array.from(
      host.querySelectorAll<HTMLElement>('[data-ottili-layer="dropdown"]:not([hidden])'),
    )) {
      const insideDropdown =
        dropdown.contains(target) ||
        (target.closest(`[data-ottili-controls="${dropdown.id}"]`) !== null);
      if (!insideDropdown) closeOverlay(dropdown.id);
    }

    // A click on a disclosure trigger toggles its dropdown. This sits after the outside-click
    // close above on purpose: that loop already exempts a trigger whose own dropdown is up, so by
    // the time this runs the only remaining question is open or close.
    const clickedTrigger = target.closest('[data-ottili-controls],[aria-controls]');
    if (clickedTrigger !== null && toggleControlledOverlay(clickedTrigger, false)) return;

    const switchControl = target.closest('[data-ottili-behaviour="switch"]');
    if (switchControl !== null) {
      const on = switchControl.getAttribute('aria-checked') === 'true';
      switchControl.setAttribute('aria-checked', on ? 'false' : 'true');
    }

    // The combobox. Clicking into an open box keeps it open; clicking an option commits it;
    // an outside click closes every open box so only one can ever be up.
    const comboRoot = target.closest('[data-ottili-behaviour="combobox"]');
    if (comboRoot !== null) {
      const option = target.closest('[role="option"]');
      if (option !== null) {
        comboCommit(comboRoot, option);
        return;
      }
      const input = comboInput(comboRoot);
      if (input !== null && (target === input || input.contains(target))) {
        comboOpen(comboRoot);
      }
      return;
    }
    for (const openBox of Array.from(
      host.querySelectorAll('[data-ottili-behaviour="combobox"][aria-expanded]'),
    )) {
      const input = comboInput(openBox);
      if (input !== null && input.getAttribute('aria-expanded') === 'true') comboClose(openBox);
    }
  };

  const onContextMenu = (event: Event): void => {
    const target = event.target;
    if (!isElement(target)) return;
    const trigger = target.closest('[data-ottili-context-trigger]');
    if (trigger === null) return;
    const id = trigger.getAttribute('data-ottili-context-trigger');
    if (id === null) return;
    event.preventDefault();
    openContextMenuAt(id, trigger);
  };

  const onInput = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const root = target.closest('[data-ottili-behaviour="combobox"]');
    if (root === null || target.getAttribute('role') !== 'combobox') return;
    comboOpen(root);
    comboFilter(root, target.value);
  };

  host.addEventListener('keydown', onKeyDown, true);
  host.addEventListener('click', onClick, true);
  host.addEventListener('input', onInput, true);
  host.addEventListener('contextmenu', onContextMenu, true);
  const stopIndicators = slideTabIndicators(root);
  return () => {
    host.removeEventListener('keydown', onKeyDown, true);
    host.removeEventListener('click', onClick, true);
    host.removeEventListener('input', onInput, true);
    host.removeEventListener('contextmenu', onContextMenu, true);
    stopIndicators();
  };
}

/**
 * The sliding tab indicator (DESIGN_BRIEF §6).
 *
 * Without this, each selected tab draws its own underline (CSS only, so a server-rendered page
 * still shows which tab is selected). With it, the tablist draws one indicator and moves it with
 * `transform` alone: the active tab's offset and width are written as two custom properties
 * through the CSSOM, and the stylesheet turns them into `translateX()` and `scaleX()` of a 1px bar.
 * A MutationObserver follows `aria-selected` and class changes; a ResizeObserver follows layout.
 */
function slideTabIndicators(root: ParentNode): () => void {
  if (typeof MutationObserver !== 'function') return () => undefined;
  const lists = new Set<HTMLElement>();
  const place = (list: HTMLElement): void => {
    const active = list.querySelector<HTMLElement>('[role="tab"][aria-selected="true"], [role="tab"].is-active');
    if (active === null) {
      list.removeAttribute('data-ottili-indicator');
      return;
    }
    const inset = 10;
    list.style.setProperty('--ottili-indicator-x', `${active.offsetLeft + inset}px`);
    list.style.setProperty('--ottili-indicator-w', `${Math.max(0, active.offsetWidth - 2 * inset)}`);
    list.setAttribute('data-ottili-indicator', 'sliding');
  };
  const scan = (): void => {
    for (const list of Array.from(root.querySelectorAll<HTMLElement>('[role="tablist"]'))) {
      lists.add(list);
      resize?.observe(list);
      place(list);
    }
  };
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver((entries) => {
    for (const entry of entries) place(entry.target as HTMLElement);
  }) : null;
  const mutations = new MutationObserver((records) => {
    let rescan = false;
    for (const record of records) {
      const list = (record.target as Element).closest?.('[role="tablist"]') as HTMLElement | null;
      if (list !== null && list !== undefined) place(list);
      else if (record.type === 'childList') rescan = true;
    }
    if (rescan) scan();
  });
  const observed = root instanceof Document ? root.documentElement : (root as Element);
  if (observed === null || typeof (observed as Node).nodeType !== 'number') return () => undefined;
  mutations.observe(observed, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'class'] });
  scan();
  return () => {
    mutations.disconnect();
    resize?.disconnect();
    for (const list of lists) {
      list.removeAttribute('data-ottili-indicator');
      list.style.removeProperty('--ottili-indicator-x');
      list.style.removeProperty('--ottili-indicator-w');
    }
  };
}

/**
 * The tree contract.
 *
 * Right expands a collapsed node and enters an expanded one; left collapses an expanded node and
 * leaves a collapsed one. Two keys, four behaviours — and getting the "leave" half wrong is what
 * makes a deep tree a place a keyboard user can enter and not get out of.
 */
function handleTree(event: KeyboardEvent, tree: Element, target: HTMLElement): boolean {
  const item = target.closest<HTMLElement>('[role="treeitem"]');
  if (item === null) return false;
  const expandable = item.hasAttribute('aria-expanded');
  const expanded = item.getAttribute('aria-expanded') === 'true';
  switch (event.key) {
    case 'ArrowRight':
      if (expandable && !expanded) {
        item.setAttribute('aria-expanded', 'true');
        return true;
      }
      moveRoving(tree, item, 1);
      return true;
    case 'ArrowLeft':
      if (expandable && expanded) {
        item.setAttribute('aria-expanded', 'false');
        return true;
      }
      moveRoving(tree, item, -1);
      return true;
    case 'ArrowDown':
      moveRoving(tree, item, 1);
      return true;
    case 'ArrowUp':
      moveRoving(tree, item, -1);
      return true;
    case 'Home':
      moveRoving(tree, item, 'first');
      return true;
    case 'End':
      moveRoving(tree, item, 'last');
      return true;
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------- combobox

/**
 * Parts of an ARIA 1.2 combobox the behaviour reads and writes.
 *
 * Everything is re-queried per call. The behaviour is stateless (ADR-0021): the only place it
 * remembers anything is the ARIA state on the DOM it already owns.
 */
function comboboxParts(root: Element): {
  readonly input: HTMLInputElement;
  readonly listbox: HTMLElement;
} | null {
  const input = root.querySelector<HTMLInputElement>('[role="combobox"]');
  const listbox = root.querySelector<HTMLElement>('[role="listbox"]');
  if (input === null || listbox === null) return null;
  return { input, listbox };
}

function comboInput(root: Element): HTMLInputElement | null {
  return comboboxParts(root)?.input ?? null;
}

/**
 * The options a user can currently reach: enabled and not filtered out.
 */
function comboOptions(listbox: Element): readonly HTMLElement[] {
  return Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]')).filter(
    (option) => !option.hidden && !option.hasAttribute('aria-disabled'),
  );
}

/**
 * The option currently named by the combobox input's `aria-activedescendant`.
 */
function comboActiveOption(input: HTMLInputElement): HTMLElement | null {
  const id = input.getAttribute('aria-activedescendant');
  return id === null ? null : document.getElementById(id);
}

/**
 * Move the highlight to the option `delta` away from the current one (wrapping), or to the
 * first / last visible option.
 *
 * The highlight reaches assistive tech through `aria-activedescendant` on the input and is
 * drawn with the `is-active` class for sighted users.
 */
function comboMove(root: Element, delta: number | 'first' | 'last'): void {
  const parts = comboboxParts(root);
  if (parts === null) return;
  const { input, listbox } = parts;
  const options = comboOptions(listbox);
  if (options.length === 0) return;
  const active = comboActiveOption(input);
  const index = active === null ? -1 : options.indexOf(active);
  const next =
    delta === 'first'
      ? 0
      : delta === 'last'
        ? options.length - 1
        : (index + delta + options.length) % options.length;
  const target = options[next];
  if (target === undefined) return;
  input.setAttribute('aria-activedescendant', target.id);
  for (const option of options) option.classList.toggle('is-active', option === target);
}

/**
 * Show only options whose text contains the query.
 *
 * Filtering hides options rather than removing them, so a re-keystroke can bring one back
 * without a re-render, and the listbox keeps a stable `aria-activedescendant` history.
 */
function comboFilter(root: Element, query: string): void {
  const parts = comboboxParts(root);
  if (parts === null) return;
  const { input, listbox } = parts;
  const needle = query.trim().toLowerCase();
  for (const option of Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'))) {
    option.hidden =
      needle.length > 0 && !(option.textContent ?? '').toLowerCase().includes(needle);
  }
  const visible = comboOptions(listbox);
  const active = comboActiveOption(input);
  if (visible.length === 0) {
    input.removeAttribute('aria-activedescendant');
    return;
  }
  if (active === null || !visible.includes(active)) comboMove(root, 'first');
}

/**
 * Open the listbox, re-apply the query filter and point the highlight at the first match.
 */
function comboOpen(root: Element): void {
  const parts = comboboxParts(root);
  if (parts === null) return;
  const { input, listbox } = parts;
  listbox.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  comboFilter(root, input.value);
  if (comboOptions(listbox).length > 0) comboMove(root, 'first');
}

/**
 * Close the listbox and drop the highlight reference.
 */
function comboClose(root: Element): void {
  const parts = comboboxParts(root);
  if (parts === null) return;
  const { input, listbox } = parts;
  listbox.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

/**
 * Commit the highlighted or clicked option: put its label in the input, mark it selected and
 * close the popup.
 */
function comboCommit(root: Element, option: Element): void {
  const parts = comboboxParts(root);
  if (parts === null) return;
  const { input, listbox } = parts;
  const label = option.getAttribute('data-ottili-option-label');
  if (label !== null) input.value = label;
  for (const sibling of Array.from(listbox.querySelectorAll<HTMLElement>('[role="option"]'))) {
    sibling.setAttribute('aria-selected', sibling === option ? 'true' : 'false');
  }
  comboClose(root);
  input.focus();
}

/**
 * The combobox keyboard contract: arrows open and move, Enter commits, Escape closes, Home/End
 * jump to the ends. Returns true when the key was consumed.
 */
function handleComboboxKeydown(event: KeyboardEvent, root: Element): boolean {
  const parts = comboboxParts(root);
  if (parts === null) return false;
  const { input, listbox } = parts;
  const open = !listbox.hidden;
  switch (event.key) {
    case 'ArrowDown':
    case 'ArrowUp':
      if (open) {
        comboMove(root, event.key === 'ArrowDown' ? 1 : -1);
      } else {
        comboOpen(root);
      }
      return true;
    case 'Enter':
      if (open) {
        const active = comboActiveOption(input);
        if (active !== null) comboCommit(root, active);
      }
      return open;
    case 'Escape':
      if (open) comboClose(root);
      return open;
    case 'Home':
      if (open) comboMove(root, 'first');
      return open;
    case 'End':
      if (open) comboMove(root, 'last');
      return open;
    default:
      return false;
  }
}
