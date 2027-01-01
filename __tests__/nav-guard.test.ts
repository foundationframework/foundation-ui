/**
 * Navigation guard and beforeunload.
 *
 * A page that holds unsaved work installs a guard; every in-app move asks it first and a `true`
 * answer cancels the move, so the page can ask the person before losing their edits. Releasing
 * the guard lets navigation through again, and unmounting lifts it so a page that saved cannot
 * block anyone. The browser asks before a refresh or a closed tab while the guard is installed.
 */
import { describe, expect, it } from 'vitest';
import { createElement, type ReactElement } from 'react';
import { fireEvent, render } from '@testing-library/react';

import { Link, RouterProvider, useRouter, useBeforeUnload, useNavGuard } from '../src/kit/index.js';

interface Probe {
  readonly asked: string[];
}

function Guarded({ when, probe }: { readonly when: boolean; readonly probe: Probe }): ReactElement {
  useNavGuard(when, (to) => {
    probe.asked.push(to);
    return true;
  });
  const { go } = useRouter();
  return createElement('button', { type: 'button', onClick: () => go('/target') }, 'go');
}

describe('navigation guard', () => {
  it('a blocked move never reaches the router', () => {
    window.history.replaceState({}, '', '/');
    const probe: Probe = { asked: [] };
    render(createElement(RouterProvider, null, createElement(Guarded, { when: true, probe })));
    fireEvent.click(document.querySelector('button')!);
    expect(window.location.pathname).toBe('/');
    expect(probe.asked).toEqual(['/target']);
  });

  it('without the guard the same move goes through', () => {
    window.history.replaceState({}, '', '/');
    const probe: Probe = { asked: [] };
    render(createElement(RouterProvider, null, createElement(Guarded, { when: false, probe })));
    fireEvent.click(document.querySelector('button')!);
    expect(window.location.pathname).toBe('/target');
    expect(probe.asked).toEqual([]);
  });

  it('a link navigation is held by the guard too', () => {
    window.history.replaceState({}, '', '/');
    const probe: Probe = { asked: [] };
    render(
      createElement(
        RouterProvider,
        null,
        createElement(Link, { to: '/target' }, 'target'),
        createElement(Guarded, { when: true, probe }),
      ),
    );
    fireEvent.click(document.querySelector('a')!);
    expect(window.location.pathname).toBe('/');
    expect(probe.asked).toEqual(['/target']);
  });
});

function Dirty({ when }: { readonly when: boolean }): ReactElement {
  useBeforeUnload(when);
  return createElement('p', null, 'page');
}

describe('beforeunload', () => {
  it('the browser is asked before a refresh or a closed tab while the page is dirty', () => {
    const { unmount } = render(createElement(Dirty, { when: true }));
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    unmount();
  });

  it('a clean page never interrupts', () => {
    render(createElement(Dirty, { when: false }));
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});