import { afterEach, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { ThemeProvider } from '@ottili/foundation-ui/theme';
import {
  Alert, Avatar, Badge, Box, Cluster, Divider, Grid, Heading,
  Icon, IconButton, Inline, Kbd, Link, Spinner, Stack, Tag, Text,
  VisuallyHidden,
} from '@ottili/foundation-ui/primitives';
// EmptyState lives in feedback.ts (it has never been a primitive); the assertion is unchanged.
import { EmptyState } from '@ottili/foundation-ui/feedback';

const R = (e: React.ReactNode) => render(createElement(ThemeProvider, { children: e }));
afterEach(() => { document.body.innerHTML = ''; });

describe('primitives render with accessible names', () => {
  it('IconButton has an aria-label and a hidden glyph', () => {
    const c = R(createElement(IconButton, { labelKey: 'foundation.action.close', icon: 'cross' }));
    const btn = c.container.querySelector('button')!;
    expect(btn.getAttribute('aria-label')).toBe('Close');
    expect(btn.querySelector('.ottili-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('Link renders an anchor with a min target size', () => {
    const c = R(createElement(Link, { href: '/x', labelKey: 'foundation.action.close' }));
    const a = c.container.querySelector('a')!;
    expect(a.getAttribute('href')).toBe('/x');
    expect((a.style.minHeight || '')).toBe('24px');
  });

  it('Heading uses the heading-level context', () => {
    const c = R(createElement(Heading, { children: 'Title' }));
    expect(c.container.querySelector('h2')).toBeTruthy();
  });

  it('Badge maps intent to a tone class', () => {
    const c = R(createElement(Badge, { intent: 'danger', children: 'x' }));
    expect(c.container.querySelector('.ottili-badge--danger')).toBeTruthy();
  });

  it('Avatar announces its name and shows initials', () => {
    const c = R(createElement(Avatar, { name: 'Ada Lovelace' }));
    const a = c.container.querySelector('.ottili-avatar')!;
    expect(a.querySelector('.ottili-visually-hidden')?.textContent).toBe('Ada Lovelace');
    expect(a.querySelector('[aria-hidden="true"]')?.textContent).toBe('AL');
  });

  it('Spinner is a live region when labelled', () => {
    const c = R(createElement(Spinner, { labelKey: 'foundation.state.loading.title' }));
    const s = c.container.querySelector('.ottili-spinner')!;
    expect(s.getAttribute('role')).toBe('status');
  });

  it('Alert is a live region with the right role', () => {
    const c = R(createElement(Alert, { titleKey: 'foundation.state.empty.title' }));
    const a = c.container.querySelector('.ottili-alert')!;
    expect(a.getAttribute('role')).toBe('status');
    expect(a.getAttribute('aria-live')).toBe('polite');
  });

  it('Tag renders a label and a removable dismiss', () => {
    const c = R(createElement(Tag, { children: 'foo', removable: true, removeLabelKey: 'foundation.action.close' }));
    expect(c.container.querySelector('.ottili-tag__label')?.textContent).toBe('foo');
    expect(c.container.querySelector('.ottili-tag__remove')?.getAttribute('aria-label')).toBe('Close');
  });

  it('Divider exposes a separator role', () => {
    const c = R(createElement(Divider, {}));
    expect(c.container.querySelector('hr')?.getAttribute('role')).toBe('separator');
  });

  it('Cluster wraps items as a unit', () => {
    const c = R(createElement(Cluster, { children: createElement('a', { href: '#' }, 'a') }));
    expect(c.container.querySelector('.ottili-cluster')).toBeTruthy();
  });

  it('Kbd renders a keyboard shortcut', () => {
    const c = R(createElement(Kbd, { children: 'Ctrl+S' }));
    expect(c.container.querySelector('kbd')?.textContent).toBe('Ctrl+S');
  });

  it('VisuallyHidden keeps content in the accessibility tree', () => {
    const c = R(createElement(VisuallyHidden, { children: 'label' }));
    const s = c.container.querySelector('.ottili-visually-hidden')!;
    expect(s.textContent).toBe('label');
  });

  it('Icon has an accessible name', () => {
    const c = R(createElement(Icon, { name: 'check', labelKey: 'foundation.action.close' }));
    const s = c.container.querySelector('.ottili-icon')!;
    expect(s.getAttribute('aria-label')).toBe('Close');
  });

  it('EmptyState is a landmark region', () => {
    const c = R(createElement(EmptyState, { titleKey: 'foundation.state.empty.title' }));
    expect(c.container.querySelector('[role="region"]')).toBeTruthy();
  });
});
