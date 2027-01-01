'use client';
// @ottili/foundation-ui — internal module `./primitives/utility` (re-exported via `./primitives`)
//
// Three cross-cutting primitives: VisuallyHidden, Portal, FocusRing.
//
// Ported from the v1 letters `VisuallyHidden.tsx`, `Portal.tsx` and `FocusRing.tsx` under
//   ottili-platform/packages/foundation/ui/src/primitives/  (SoT §47.1)
//
// What changed from v1:
//   - `FocusRing` no longer clones its child. v1 attached `onFocus`/`onBlur` and flipped a
//     `useState`; this port draws the ring with `:focus-within` on the wrapper and a
//     `data-visible` hint for documentation/testing only, so there is no component state and no
//     cloning that could clobber the child's own handlers (the ADR-0021 rule: behaviour is the
//     behaviour module's job, not a prop-tap on a child).
//   - `VisuallyHidden` no longer accepts arbitrary HTML attributes. It is the skos-visible-text
//     pattern and nothing else; a caller that needed focusability uses the app's skip link.
//   - `Portal` is client-only now. It renders children into `document.body` (or a caller-supplied
//     container) and renders nothing during SSR — matching v2's rule that portal-bound content
//     cannot be server-rendered into the app tree. Consumers whose output must be identical
//     across SSR and hydration keep portal content in a client-only mount, exactly as this
//     package's overlays do (they render inline, not teleported).
//
// These are presentational only: ARIA + `data-ottili-*` attributes, no state.
//
import { createElement, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { classNames as cx } from '../classnames.js';

export interface VisuallyHiddenProps {
  readonly className?: string;
  readonly children?: ReactNode;
}

/**
 * Content kept in the accessibility tree but out of the layout.
 *
 * A visually hidden label, description or live announcement is announced exactly once by a
 * screen reader and invisible to a sighted user. The element is never dropped — it carries the
 * accessible name of a control that cannot show a visible label (a heading, an icon button).
 */
export function VisuallyHidden(props: VisuallyHiddenProps): ReactElement {
  return createElement(
    'span',
    { className: cx('ottili-visually-hidden', props.className) },
    props.children,
  );
}

export interface PortalProps {
  /** The subtree to teleport. */
  readonly children: ReactNode;
  /** Where to render; defaults to `document.body`. */
  readonly container?: HTMLElement;
}

/**
 * Render children into a container outside the React tree (default `document.body`).
 *
 * Lets a floating element escape a `overflow`/`clip`/`transform` ancestor that would otherwise
 * trap it. No portal is rendered during SSR: there is no `document.body` to carry it, and the
 * caller's own tree is unchanged.
 */
export function Portal(props: PortalProps): ReactElement | null {
  if (typeof document === 'undefined') return null;
  return createPortal(props.children, props.container ?? document.body);
}

export interface FocusRingProps {
  /** If truthy a string becomes a text node; an element is wrapped as-is. */
  readonly children: ReactNode;
  /** Force the ring on, for documentation and browser-conformance snapshots. */
  readonly visible?: boolean;
  readonly className?: string;
}

/**
 * Draw the token focus ring around a composite that `:focus-visible` alone cannot reach.
 *
 * A single CSS rule owns the ring for the whole system (styles.css); this element marks the
 * boundary that rule applies to. The ring tracks `:focus-within`, so no per-component
 * `onFocus`/`onBlur` state is needed and a child's own handlers are never touched.
 */
export function FocusRing(props: FocusRingProps): ReactElement {
  return createElement(
    'span',
    {
      className: cx(
        'ottili-focus-ring',
        props.visible === true && 'ottili-focus-ring--visible',
        props.className,
      ),
      'data-ottili-focus-ring': 'true',
      'data-visible': props.visible === true ? 'true' : undefined,
    },
    props.children,
  );
}

export interface FocusScopeProps {
  readonly children?: ReactNode;
  readonly className?: string;
  /** When true the scope traps Tab inside it and restores focus to the element that opened it. */
  readonly trap?: boolean;
  /** When true the scope is removed from the tab order itself; it only receives focus via the trap. */
  readonly hidden?: boolean;
}

/**
 * A focus scope.
 *
 * A scope is a region of the page that owns the tab order while it is active. It is not a
 * focus trap by itself — `trap` opts into the trap, which is the behaviour `./behaviour`
 * implements and which Dialog/Sheet/Menu all use. The component renders the hook vocabulary so
 * the behaviour module can find the boundary; it never touches focus itself (ADR-0021).
 */
export function FocusScope(props: FocusScopeProps): ReactElement {
  return createElement(
    'div',
    {
      className: cx('ottili-focus-scope', props.className),
      'data-ottili-behaviour': props.trap === true ? 'focus-trap' : undefined,
      'data-ottili-focus-scope': 'true',
      tabIndex: props.hidden === true ? -1 : undefined,
    },
    props.children,
  );
}

export interface KbdProps {
  readonly children?: ReactNode;
  readonly className?: string;
}

/**
 * A keyboard shortcut.
 *
 * Renders its child in a `<kbd>` so a screen reader announces it as a key rather than as text.
 * The content is caller data — a key name, a chord — never Foundation copy.
 */
export function Kbd(props: KbdProps): ReactElement {
  return createElement('kbd', { className: cx('ottili-kbd', props.className) }, props.children);
}

/**
 * The hook that implements a focus trap.
 *
 * Returns the handler to attach to the container's `onKeyDown`. It is a hook rather than a
 * directive because it needs the live list of focusable children, which only exists after
 * mount. When the scope contains no focusable element the trap is a no-op: a dialog whose
 * body is a single read-only line still moves focus into the dialog and back out on close, but
 * Tab does not leave the document body, which is what a trap is for.
 */
export function useFocusTrap(): (event: React.KeyboardEvent<HTMLDivElement>) => void {
  return (event) => {
    if (event.key !== 'Tab') return;
    const scope = event.currentTarget;
    const focusable = scope.querySelectorAll<HTMLElement>(
      'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (first === undefined || last === undefined) return;
    const active = document.activeElement as HTMLElement | null;
    if (event.shiftKey) {
      if (active === first) {
        event.preventDefault();
        last.focus();
      }
    } else if (active === last) {
      event.preventDefault();
      first.focus();
    }
  };
}
