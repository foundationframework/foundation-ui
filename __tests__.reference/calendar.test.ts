/**
 * Calendar + minor-units maths for the composite form inputs (TASK-0012, Blueprint ch. 42/47,
 * SoT §47.3).
 *
 * Pure-logic tests for the module deliberately split from the components so it can be verified
 * without a DOM (the repo's established pattern, see breakpoints.test.ts). v1 had no separate
 * calendar/minor-units module — v1's DatePicker delegated to the native `type="date"` input and
 * its CurrencyInput kept the value as a caller-formatted string — so these are new hand-built
 * fixtures rather than a port, and the currency assertions pin the minor-units (cents) contract
 * that `@ottili/foundation-core/i18n` `formatMoney` consumes.
 */
import { describe, expect, it } from 'vitest';

import {
  calendarMonth,
  focusIsoDate,
  minorUnitsToText,
  parseIsoDate,
  parseMinorUnits,
  shiftMonth,
} from '@ottili/foundation-ui/calendar';

describe('parseIsoDate', () => {
  it('parses a well-formed yyyy-mm-dd into a local date tuple', () => {
    expect(parseIsoDate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
  });

  it('rejects a day that does not exist in the real calendar', () => {
    expect(parseIsoDate('2024-02-30')).toBeNull();
    expect(parseIsoDate('2023-02-29')).toBeNull();
    expect(parseIsoDate('2024-13-01')).toBeNull();
    expect(parseIsoDate('2024-00-01')).toBeNull();
  });

  it('rejects malformed and empty input', () => {
    expect(parseIsoDate('')).toBeNull();
    expect(parseIsoDate('2024-1-1')).toBeNull();
    expect(parseIsoDate('yesterday')).toBeNull();
    expect(parseIsoDate('2024-02-29T00:00')).toBeNull();
  });
});

describe('focusIsoDate', () => {
  it('defaults to today when there is no value', () => {
    expect(focusIsoDate(undefined, new Date(2026, 2, 14))).toBe('2026-03-14');
  });

  it('prefers the parsed value when one exists', () => {
    expect(focusIsoDate('2025-12-31', new Date(2026, 2, 14))).toBe('2025-12-31');
  });
});

describe('shiftMonth', () => {
  it('moves forward and backward across year boundaries', () => {
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 6, 0)).toEqual({ year: 2026, month: 6 });
  });
});

describe('calendarMonth', () => {
  it('renders a Monday-first rectangular grid', () => {
    // September 2026 starts on a Tuesday.
    const month = calendarMonth(2026, 9, { today: '2026-09-14', selected: '2026-09-20' });
    expect(month.days).toHaveLength(6);
    expect(month.days[0]).toHaveLength(7);
    // Every row has exactly seven cells.
    for (const row of month.days) expect(row).toHaveLength(7);
    expect(month.days[0]?.[0]?.date).toBe('2026-08-31'); // Monday first, padded from August.
    expect(month.days[2]?.[6]?.date).toBe('2026-09-20'); // the row that carries the 14th..20th
  });

  it('flags today and the selected date', () => {
    const month = calendarMonth(2026, 9, { today: '2026-09-14', selected: '2026-09-14' });
    const cells = month.days.flat();
    const fourteen = cells.find((cell) => cell.date === '2026-09-14');
    expect(fourteen?.today).toBe(true);
    expect(fourteen?.selected).toBe(true);
    expect(cells.some((cell) => cell.date === '2026-09-15' && cell.selected)).toBe(false);
  });

  it('marks out-of-range cells as outside', () => {
    const month = calendarMonth(2026, 9);
    const cells = month.days.flat();
    expect(cells.filter((cell) => cell.outside).length).toBeGreaterThan(0);
    expect(cells.every((cell) => !cell.outside || cell.day >= 1)).toBe(true);
  });
});

describe('minor-units (cents) round-trip — the formatMoney contract', () => {
  it('parses decimal text into integer minor units', () => {
    expect(parseMinorUnits('12.34', 2)).toEqual({ minorUnits: 1234, fractionDigits: 2 });
    expect(parseMinorUnits('-12.34', 2)).toEqual({ minorUnits: -1234, fractionDigits: 2 });
    expect(parseMinorUnits('12,34', 2)).toEqual({ minorUnits: 1234, fractionDigits: 2 });
  });

  it('ignores grouping separators and a currency symbol', () => {
    expect(parseMinorUnits('1.234,56', 2)).toEqual({ minorUnits: 123456, fractionDigits: 2 });
    expect(parseMinorUnits('€ 1.234,56', 2)).toEqual({ minorUnits: 123456, fractionDigits: 2 });
  });

  it('returns null when there is nothing numeric', () => {
    expect(parseMinorUnits('', 2)).toBeNull();
    expect(parseMinorUnits('€', 2)).toBeNull();
    expect(parseMinorUnits('--', 2)).toBeNull();
    expect(parseMinorUnits('-', 2)).toBeNull();
    expect(parseMinorUnits('.', 2)).toBeNull();
  });

  it('formats minor units back to decimal text with the requested separator', () => {
    expect(minorUnitsToText(1234, 2, '.')).toBe('12.34');
    expect(minorUnitsToText(123456, 2, ',')).toBe('1234,56');
    expect(minorUnitsToText(-1234, 2, '.')).toBe('-12.34');
    expect(minorUnitsToText(5, 2, '.')).toBe('0.05');
  });
});
