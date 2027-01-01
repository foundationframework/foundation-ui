/**
 * The kit's ErrorBoundary: a child that throws while it renders must not take the tree down.
 * The boundary shows the failure in the kit's words with a retry, hands the error to `onError`,
 * and renders the subtree again when the person retries.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactElement } from 'react';
import { fireEvent, render } from '@testing-library/react';

import { ErrorBoundary, label } from '../src/kit/index.js';

let consoleErrors: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // React reports a caught render error on the console; the boundary is the one place that is
  // allowed to be noisy, so the tests keep it out of the output.
  consoleErrors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  consoleErrors.mockRestore();
});

function AlwaysFails(): ReactElement {
  throw new Error('boom');
}

/**
 * Throws while a flag is set. A flag rather than a render counter: React may render a throwing
 * component more than once before the boundary settles, and a counter would make the test depend
 * on how many attempts that took.
 */
let failNow = true;
function FailsWhileFlagged(): ReactElement {
  if (failNow) throw new Error('flagged');
  return createElement('p', null, 'recovered');
}

describe('ErrorBoundary', () => {
  it('children that render pass through untouched', () => {
    const { container } = render(createElement(ErrorBoundary, null, createElement('p', null, 'healthy')));
    expect(container.textContent).toContain('healthy');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('a child that throws shows the failure with a retry, and reports the error', () => {
    const seen: unknown[] = [];
    const { container } = render(
      createElement(ErrorBoundary, { onError: (error: unknown) => seen.push(error) }, createElement(AlwaysFails)),
    );
    const alert = container.querySelector('[role="alert"]');
    expect(alert).not.toBeNull();
    expect(alert?.textContent).toContain(label('failedTitle'));
    expect(alert?.textContent).toContain(label('failedBody'));
    expect(container.querySelector('button')?.textContent).toBe(label('retry'));
    // The raw error is reported for observability, never on screen.
    expect(seen).toHaveLength(1);
    expect((seen[0] as Error).message).toBe('boom');
    expect(container.textContent).not.toContain('boom');
  });

  it('the retry renders the subtree again', () => {
    failNow = true;
    const { container } = render(createElement(ErrorBoundary, null, createElement(FailsWhileFlagged)));
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    // The retry only helps when the cause is gone: with the flag still set, it fails again.
    fireEvent.click(container.querySelector('button')!);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    failNow = false;
    fireEvent.click(container.querySelector('button')!);
    expect(container.textContent).toContain('recovered');
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });
});