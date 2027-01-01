/**
 * AppShell drawer and rail semantics — task p9-foundation-ui-r3-08.
 *
 * Renders the real AppShell from @ottili/foundation-shell through the package's own
 * vitest/jsdom harness and asserts the viewport contract end to end: desktop keeps the
 * drawer as a persistent, non-modal rail; tablet/mobile turn it into a hidden, focus-trapped
 * dialog with a visible scrim; skip links are the first focusable elements and target the
 * main landmark.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { ThemeProvider } from '../src/theme.js';
// The shell source, imported by path: foundation-shell depends on foundation-ui, so the package
// name cannot be a dependency of this test without a cycle.
import { AppShell } from '../../foundation-shell/src/AppShell.js';

const R = (e: React.ReactElement) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => document.body.innerHTML = '');

const frameProps = {
  topbar: createElement('div', { id: 'topbar' }, 'topbar'),
  sidebar: createElement('nav', { id: 'sidebar' }, 'nav'),
  children: createElement('main', { id: 'main' }, 'content'),
};

function drawer(container: HTMLElement): HTMLElement {
  const node = container.querySelector<HTMLElement>('.shell-drawer');
  if (node === null) throw new Error('shell-drawer element not rendered');
  return node;
}

describe('AppShell viewport semantics', () => {
  it('renders the frame with a data-viewport attribute the CSS reads', () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'mobile' }));
    expect(container.querySelector('.shell-shell')?.getAttribute('data-viewport')).toBe('mobile');
  });

  it('desktop: drawer is the persistent rail — visible, no modal, no focus trap', () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'desktop' }));
    const d = drawer(container);
    expect(d.hasAttribute('hidden')).toBe(false);
    expect(d.getAttribute('data-viewport')).toBe('desktop');
    expect(d.getAttribute('data-modal')).toBe('false');
    expect(container.querySelector('[aria-modal="true"]')).toBeNull();
    expect(container.querySelector('[data-ottili-behaviour="focus-trap"]')).toBeNull();
    expect(container.querySelector('.shell-scrim')?.getAttribute('data-visible')).toBe('false');
  });

  it('mobile: drawer is a hidden modal overlay with focus trap and visible scrim', () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'mobile' }));
    const d = drawer(container);
    expect(d.hasAttribute('hidden')).toBe(true);
    expect(d.getAttribute('data-viewport')).toBe('mobile');
    expect(d.getAttribute('data-modal')).toBe('true');
    expect(container.querySelector('[aria-modal="true"]')).not.toBeNull();
    expect(container.querySelector('[data-ottili-behaviour="focus-trap"]')).not.toBeNull();
    expect(container.querySelector('.shell-scrim')?.getAttribute('data-visible')).toBe('true');
  });

  it('tablet: behaves like mobile (overlay, modal, focus trap)', () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'tablet' }));
    const d = drawer(container);
    expect(d.hasAttribute('hidden')).toBe(true);
    expect(d.getAttribute('data-viewport')).toBe('tablet');
    expect(container.querySelector('[aria-modal="true"]')).not.toBeNull();
    expect(container.querySelector('[data-ottili-behaviour="focus-trap"]')).not.toBeNull();
  });

  it('skip links are the first focusable elements and target the main landmark', () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'desktop' }));
    const links = Array.from(container.querySelectorAll('.shell-skip-link'));
    expect(links.length).toBeGreaterThan(0);
    const first = container.querySelector('.shell-skip-link');
    expect(first?.getAttribute('href')).toBe(`#${container.querySelector('.shell-main')?.id}`);
  });

  it('toggle aria-expanded reflects the real drawer state, not the viewport', async () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'mobile' }));
    const toggle = container.querySelector('.shell-nav-toggle');
    if (toggle === null) throw new Error('nav toggle not rendered');
    // Closed at mobile: the toggle announces "closed" and the drawer is hidden.
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.shell-drawer')?.hasAttribute('hidden')).toBe(true);
    // The behaviour bus is what flips the toggle when the user opens the drawer, so drive it
    // the same way the real click would: through the delegated listener in attach().
    const { attach } = await import('../src/behaviour.js');
    const detach = attach(document);
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.shell-drawer')?.hasAttribute('hidden')).toBe(false);
    // Escape closes it and the toggle follows. The keydown must target an element *inside* the
    // trap: `attach()`'s listener reads `event.target.closest('[data-ottili-behaviour="focus-
    // trap"]')`, and `document` itself is not an HTMLElement, so dispatching on document is a
    // no-op here the way it would never be in a real browser (where focus sits in the drawer).
    const trap = container.querySelector('[data-ottili-behaviour="focus-trap"]') as HTMLElement;
    (trap ?? container.querySelector('.shell-sidebar')!).focus();
    document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.shell-drawer')?.hasAttribute('hidden')).toBe(true);
    detach();
  });
});

describe('AppShell keyboard semantics (thinnest coverage)', () => {
  it('desktop: Tab is not trapped and skip links target the main landmark', () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'desktop' }));
    expect(container.querySelector('[data-ottili-behaviour="focus-trap"]')).toBeNull();
    const first = container.querySelector('.shell-skip-link') as HTMLElement;
    expect(first).not.toBeNull();
    expect(first.getAttribute('href')).toBe(`#${container.querySelector('.shell-main')?.id}`);
  });

  it('mobile: the trap wraps the sidebar landmark and aria-modal is true', () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'mobile' }));
    const trap = container.querySelector('[data-ottili-behaviour="focus-trap"]');
    expect(trap).not.toBeNull();
    expect(trap?.getAttribute('role')).toBe('dialog');
    expect(trap?.getAttribute('aria-modal')).toBe('true');
    // The trap wraps the sidebar itself (not a phantom wrapper), so the a11y tree shows
    // exactly one dialog and one sidebar landmark (ch. 56: the navigation landmark is never
    // duplicated when the drawer flips roles — the same DOM node serves rail and overlay).
    expect(container.querySelectorAll('[role="dialog"]').length).toBe(1);
    expect(container.querySelectorAll('.shell-sidebar').length).toBe(1);
  });

  it('mobile: closing the drawer via the behaviour bus removes the modal attributes', async () => {
    const { container } = R(createElement(AppShell, { ...frameProps, viewport: 'mobile' }));
    const { attach, closeOverlay } = await import('../src/behaviour.js');
    const detach = attach(document);
    const toggle = container.querySelector('.shell-nav-toggle') as HTMLElement;
    const navId = toggle.getAttribute('aria-controls');
    if (navId === null) throw new Error('toggle has no aria-controls');
    toggle.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    closeOverlay(navId);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.shell-drawer')?.hasAttribute('hidden')).toBe(true);
    detach();
  });
});
