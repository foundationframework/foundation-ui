/**
 * AppFrame navigation focus.
 *
 * The frame moves the focus to the main landmark when the route changes, so a keyboard or
 * screen-reader user lands on the new page instead of losing their place on a control that is
 * gone. The first render must not steal the focus; a route change through the router (a link
 * click) and one through the browser history (popstate) both move it; a query-only change is
 * the same page and does not.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createElement, type ReactElement, type ReactNode } from 'react';
import { act, fireEvent, render } from '@testing-library/react';

import { AppFrame, Link, RouterProvider, useRouter, type FrameLabels } from '../src/kit/index.js';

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

/** A button that changes only the query of the current address, the way a filter or a tab does. */
function QueryButton(): ReactElement {
  const { go } = useRouter();
  return createElement('button', { type: 'button', 'data-testid': 'query', onClick: () => go('/?x=1', { replace: true }) }, 'query');
}

beforeEach(() => {
  window.history.replaceState({}, '', '/');
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('AppFrame navigation focus', () => {
  it('the first render keeps the focus where the browser put it', () => {
    render(createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page')))));
    expect(document.activeElement).toBe(document.body);
  });

  it('a link navigation moves the focus to the main landmark', () => {
    const { container } = render(createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page')))));
    const link = container.querySelector<HTMLAnchorElement>('a[data-nav="team"]');
    expect(link).not.toBeNull();
    fireEvent.click(link!);
    expect(window.location.pathname).toBe('/team');
    expect(document.activeElement).toBe(document.getElementById('ok-main'));
  });

  it('a history navigation (popstate) moves the focus to the main landmark too', () => {
    render(createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page')))));
    act(() => {
      window.history.pushState({}, '', '/team');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(document.activeElement).toBe(document.getElementById('ok-main'));
  });

  it('a query-only change is the same page: the focus stays where it is', () => {
    const { container } = render(
      createElement(RouterProvider, null, createElement(QueryButton), createElement(AppFrame, frameProps(createElement('p', null, 'The page')))),
    );
    fireEvent.click(container.querySelector('button[data-testid="query"]')!);
    expect(window.location.pathname).toBe('/');
    expect(window.location.search).toBe('?x=1');
    expect(document.activeElement).toBe(document.body);
  });
});