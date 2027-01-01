/**
 * Upload family pure logic — the status→catalogue-key map (SoT §25.2; ch. 42/56).
 *
 * Every status the upload list can show must resolve to a catalogue key through the same
 * `translate()` path the rest of the package uses, rather than a hard-coded word. The map is
 * pure data, so it is unit-tested here in a node environment; the component surface (dropzone
 * button, list rows, FeatureState wiring) is exercised in the browser suite per the repo rule
 * that a jsdom render is not proof a component works.
 */
 // @vitest-environment node
import { describe, expect, it } from 'vitest';

import { UPLOAD_STATUS_LABEL } from '@ottili/foundation-ui/upload';

const ALL_STATUSES = ['queued', 'uploading', 'paused', 'failed', 'done', 'canceled'] as const;
type Status = (typeof ALL_STATUSES)[number];

describe('UPLOAD_STATUS_LABEL', () => {
  it('covers every upload status exactly once', () => {
    expect(Object.keys(UPLOAD_STATUS_LABEL).sort()).toEqual([...ALL_STATUSES].sort());
  });

  it('maps every status to a catalogue key (no English words)', () => {
    for (const status of ALL_STATUSES as readonly Status[]) {
      const key = UPLOAD_STATUS_LABEL[status];
      expect(key).toMatch(/^foundation\.upload\./);
      expect(key).not.toMatch(/\s/);
    }
  });

  it('distinguishes the six lifecycle states (no aliasing of distinct rows)', () => {
    const values = new Set(Object.values(UPLOAD_STATUS_LABEL));
    expect(values.size).toBe(ALL_STATUSES.length);
  });
});
