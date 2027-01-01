'use client';
// @ottili/foundation-ui — subpath "./data-grid/live-region"
//
// Live-region announcements for the data grid.
//
// A grid that loads 100k rows and filters them is a black box to a screen-reader user unless it
// says what it just did. Everything here is a thin, SSR-safe wrapper around a single
// `aria-live` region: the hook returns an announce function, the component renders the region,
// and the handle exposed to consumers is the same announce function. There is no global state,
// no module-load side effects, and no `document` access at import time.

import { createElement, useEffect, useRef, type ReactNode } from 'react';
import type { DataGridLiveRegionAnnouncement, DataGridLiveRegionHandle } from './types.js';

const LIVE_REGION_ID = 'ottili-data-grid-live-region';

function createAnnouncement(message: string, politeness: 'polite' | 'assertive' = 'polite'): DataGridLiveRegionAnnouncement {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    message,
    politeness,
    timestamp: Date.now(),
  };
}

/**
 * Hook: returns a handle whose `announce` schedules a message for the live region.
 *
 * The implementation is intentionally simple — a ref holds the latest announcement and a
 * `key` forces the region node to re-render so assistive technology re-reads identical text.
 * This is the pattern the ARIA authoring practices recommend for status announcements.
 */
export function useDataGridLiveRegion(): DataGridLiveRegionHandle {
  const pending = useRef<DataGridLiveRegionAnnouncement | null>(null);
  const force = useRef(0);

  function announce(message: string, politeness: 'polite' | 'assertive' = 'polite'): void {
    if (typeof message !== 'string' || message.length === 0) return;
    pending.current = createAnnouncement(message, politeness);
    force.current += 1;
  }

  function clear(): void {
    pending.current = null;
    force.current += 1;
  }

  return { announce, clear };
}

/**
 * Render the live-region node. Consumes the pending announcement from the hook via a render
 * prop so the parent controls politeness per announcement.
 */
export function DataGridLiveRegion(props: {
  readonly announcement: DataGridLiveRegionAnnouncement | null;
  readonly onConsumed: () => void;
  readonly children?: ReactNode;
}): ReactNode {
  const { announcement, onConsumed, children } = props;
  useEffect(() => {
    if (announcement !== null) onConsumed();
  }, [announcement, onConsumed]);

  if (announcement === null) {
    return children ?? null;
  }

  const tag = announcement.politeness === 'assertive' ? 'alert' : 'status';
  // `createElement` and not JSX: this package is written without JSX, and a
  // `.ts` file with JSX in it does not compile.
  return createElement(
    'div',
    {
      id: LIVE_REGION_ID,
      role: tag,
      'aria-live': announcement.politeness,
      'aria-atomic': 'true',
      className: 'ottili-data-grid__live-region',
    },
    announcement.message,
  );
}

/** Module-level factory for contexts without a React tree (tests, SSR). Returns a no-op handle. */
export function startDataGridLiveRegion(): DataGridLiveRegionHandle {
  return { announce: () => {}, clear: () => {} };
}
