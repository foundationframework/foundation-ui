/**
 * The AppFrame offline banner: when the browser loses the network, the frame shows the kit's one
 * sentence above the page — why the requests below fail — and removes it when the connection is
 * back. While online, nothing of it is on screen.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createElement, type ReactElement, type ReactNode } from 'react';
import { act, render } from '@testing-library/react';

import { AppFrame, Link, RouterProvider, label, type FrameLabels } from '../src/kit/index.js';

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
    items: [{ id: 'home', to: '/home', icon: 'home', label: 'Home' }],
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

function Frame(): ReactElement {
  return createElement(RouterProvider, null, createElement(AppFrame, frameProps(createElement('p', null, 'The page'))));
}

beforeEach(() => {
  window.history.replaceState({}, '', '/');
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('AppFrame offline banner', () => {
  it('while the connection is there, no banner is on screen', () => {
    const { container } = render(createElement(Frame));
    expect(container.querySelector('.ok-offline')).toBeNull();
  });

  it('losing the connection shows the sentence above the page', () => {
    const { container } = render(createElement(Frame));
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    const banner = container.querySelector('.ok-offline');
    expect(banner).not.toBeNull();
    expect(banner?.closest('[role="status"]')).not.toBeNull();
    expect(banner?.textContent).toContain(label('offlineTitle'));
    expect(banner?.textContent).toContain(label('offlineBody'));
  });

  it('the connection coming back takes the sentence away', () => {
    const { container } = render(createElement(Frame));
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(container.querySelector('.ok-offline')).not.toBeNull();
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(container.querySelector('.ok-offline')).toBeNull();
  });
});