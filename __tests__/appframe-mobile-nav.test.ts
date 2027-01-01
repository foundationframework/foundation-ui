/**
 * AppFrame mobile navigation drawer.
 *
 * On a phone or tablet the sidebar is a drawer: opening it with the menu button moves the focus
 * into it, the page behind stops scrolling, Tab stays inside, Escape closes it and the focus
 * returns to the button that opened it. On a wide screen the sidebar is part of the page and
 * opening the menu state must not trap anything or lock the scroll.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactElement, type ReactNode } from 'react';
import { fireEvent, render } from '@testing-library/react';

import { AppFrame, Link, RouterProvider, type FrameLabels } from '../src/kit/index.js';

const labels: FrameLabels = {
  skip: 'Skip to content',
  menu: 'Menu',
  search: 'Search',
  searchPlaceholder: 'Search…',
  navigation: 'Navigation',
  collapse: (group) => `Collapse ${group}`,
  expand: (group) => `Expand ${group}`,
};

const groups = [
  {
    id: 'main',
    title: 'Main',
    items: [
      { id: 'home', to: '/home', icon: 'home', label: 'Home' },
      { id: 'team', to: '/team', icon: 'users', label: 'Team' },
    ],
  },
];

function frameProps(children: ReactNode): Record<string, unknown> {
  return {
    brand: createElement(Link, { to: '/home' }, 'Brand'),
    switchers: [],
    actions: null,
    groups,
    activeId: 'home',
    palette: () => null,
    labels,
    children,
  };
}

/** Pretend the window is `matches` the drawer breakpoint (any max-width query). */
function mockMatchMedia(matches: boolean): void {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes('max-width') && matches,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  window.history.replaceState({}, '', '/');
  // jsdom does not lay elements out; the trap filters on offsetParent, so give every element one.
  Object.defineProperty(HTMLElement.prototype, 'offsetParent', { configurable: true, get() { return document.body; } });
});
// No manual body cleanup here: focusing the menu button opens its tooltip in a portal, and
// clearing the body under React's back would break the automatic unmount that follows.

describe('AppFrame mobile navigation drawer', () => {
  it('opening the menu on a phone moves the focus into the drawer and locks the page scroll', () => {
    mockMatchMedia(true);
    const { container } = render(createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page')))));
    fireEvent.click(container.querySelector('.ok-menu-toggle')!);
    expect(container.querySelector('.ok-app')!.getAttribute('data-nav-open')).toBe('true');
    expect(document.activeElement).toBe(document.getElementById('ok-sidebar'));
    expect(document.body.style.overflow).toBe('hidden');
  });

  it('Escape closes the drawer, releases the scroll and returns the focus to the menu button', () => {
    mockMatchMedia(true);
    const { container } = render(createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page')))));
    const toggle = container.querySelector<HTMLButtonElement>('.ok-menu-toggle')!;
    toggle.focus(); // a real click moves the focus onto the button; jsdom needs the nudge
    fireEvent.click(toggle);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(container.querySelector('.ok-app')!.getAttribute('data-nav-open')).toBe('false');
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(toggle);
  });

  it('Tab wraps from the last control of the drawer to the first', () => {
    mockMatchMedia(true);
    const { container } = render(createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page')))));
    fireEvent.click(container.querySelector('.ok-menu-toggle')!);
    const items = [...document.querySelectorAll<HTMLElement>('#ok-sidebar a[href], #ok-sidebar button:not([disabled])')];
    const head = items[0]!;
    const tail = items[items.length - 1]!;
    tail.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(head);
  });

  it('on a wide screen the menu state traps nothing: no focus move, no scroll lock', () => {
    mockMatchMedia(false);
    const { container } = render(createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page')))));
    const toggle = container.querySelector<HTMLButtonElement>('.ok-menu-toggle')!;
    toggle.focus();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(toggle);
    expect(document.body.style.overflow).not.toBe('hidden');
  });
});