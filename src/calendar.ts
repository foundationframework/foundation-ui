// @ottili/foundation-ui — internal module `./calendar`
//
// Pure calendar and minor-units (currency) maths for the composite form inputs (TASK-0012,
// Blueprint ch. 42/47, SoT §47.3). Deliberately separate from the components so it is
// unit-testable without a DOM.
//
// Currency input round-trips through integer minor units (cents) to match
// `@ottili/foundation-core/i18n` `formatMoney`'s contract — a monetary amount that has been
// through a float is an amount that has been through a rounding decision nobody made
// deliberately. No component here ever formats a float dollar amount.

export interface CalendarDay {
  /** ISO date `yyyy-mm-dd` for this cell. */
  readonly date: string;
  /** Day-of-month to display. */
  readonly day: number;
  readonly outside: boolean;
  readonly today: boolean;
  readonly selected: boolean;
}

export interface CalendarMonth {
  readonly year: number;
  readonly month: number;
  readonly title: string;
  readonly days: readonly (readonly CalendarDay[])[];
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function isoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/**
 * A `yyyy-mm-dd` string split into a local date tuple, or `null` when unparseable.
 */
export function parseIsoDate(value: string): { readonly year: number; readonly month: number; readonly day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(year, month - 1, day);
  if (probe.getFullYear() !== year || probe.getMonth() !== month - 1 || probe.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

/** The default focus day: today's date when no value is set, otherwise the value. */
export function focusIsoDate(value: string | undefined, today: Date): string {
  const parsed = value === undefined ? null : parseIsoDate(value);
  if (parsed !== null) return isoDate(parsed.year, parsed.month, parsed.day);
  return isoDate(today.getFullYear(), today.getMonth() + 1, today.getDate());
}

/**
 * Build the calendar grid for one month.
 *
 * Days are laid out Monday-first into an array of seven-cell rows, padded with `outside` days
 * from the adjacent months so the grid stays a neat rectangle (ch. 56: a ragged grid shifts the
 * columns as you move between months).
 */
export function calendarMonth(
  year: number,
  month: number,
  opts: { readonly selected?: string | undefined; readonly today?: string | undefined } = {},
): CalendarMonth {
  const first = new Date(year, month - 1, 1);
  const lastOfMonth = new Date(year, month, 0).getDate();
  // 0 = Sunday, so Monday-first start => (first.getDay() + 6) % 7.
  const lead = (first.getDay() + 6) % 7;
  const prev = new Date(year, month - 1, 0).getDate();

  const cells: CalendarDay[] = [];
  for (let index = 0; index < 42; index += 1) {
    const offset = index - lead;
    if (offset < 0) {
      cells.push({
        date: month === 1 ? isoDate(year - 1, 12, prev + offset + 1) : isoDate(year, month - 1, prev + offset + 1),
        day: prev + offset + 1,
        outside: true,
        today: false,
        selected: false,
      });
    } else if (offset >= lastOfMonth) {
      const day = offset - lastOfMonth + 1;
      cells.push({
        date: month === 12 ? isoDate(year + 1, 1, day) : isoDate(year, month + 1, day),
        day,
        outside: true,
        today: false,
        selected: false,
      });
    } else {
      const day = offset + 1;
      const date = isoDate(year, month, day);
      cells.push({
        date,
        day,
        outside: false,
        today: opts.today === date,
        selected: opts.selected === date,
      });
    }
  }

  const rows: CalendarDay[][] = [];
  for (let index = 0; index < cells.length; index += 7) rows.push(cells.slice(index, index + 7));
  return { year, month, title: `${monthName(year, month)} ${year}`, days: rows };
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** The English month name for a `1..12` month — replaced by the catalogue/host UI in a product. */
export function monthName(year: number, month: number): string {
  return MONTH_NAMES[(month - 1) % 12] ?? String(month);
}

/** The month `year`/`month` (1-based) moved by `delta` months, returning a clamped `yyyy-mm`. */
export function shiftMonth(year: number, month: number, delta: number): { readonly year: number; readonly month: number } {
  const total = month - 1 + delta;
  const shiftedYear = year + Math.floor(total / 12);
  const shiftedMonth = ((total % 12) + 12) % 12 + 1;
  return { year: shiftedYear, month: shiftedMonth };
}

export interface MinorUnitsParse {
  readonly minorUnits: number;
  readonly fractionDigits: number;
}

/**
 * Parse a typed money string into integer minor units (cents).
 *
 * Accepts digits with an optional leading sign and a locale decimal separator (`.` or `,`),
 * ignoring grouping separators and the currency symbol. The result is an integer number of
 * minor units — never a float — so it round-trips through `formatMoney`'s contract.
 * Returns `null` when there is nothing numeric to parse (e.g. an empty or symbol-only string).
 */
export function parseMinorUnits(text: string, fractionDigits: number): MinorUnitsParse | null {
  const cleaned = text.replace(/[^0-9,.\-]/g, '');
  if (cleaned.trim() === '' || cleaned === '-' || cleaned === '.' || cleaned === ',') return null;

  let negative = false;
  let body = cleaned;
  if (body.startsWith('-')) {
    negative = true;
    body = body.slice(1);
  }

  // Normalise to a single `.` decimal separator, taking the LAST of any `.`/`,` as the decimal
  // point (a German `1.234,56` uses `.` as the group separator and `,` as the point).
  const pointIndex = Math.max(body.lastIndexOf('.'), body.lastIndexOf(','));
  let whole = pointIndex === -1 ? body : body.slice(0, pointIndex);
  let fraction = pointIndex === -1 ? '' : body.slice(pointIndex + 1);
  whole = whole.replace(/[.,]/g, '');
  if (fraction.includes('.') || fraction.includes(',')) return null;

  if (whole === '') whole = '0';
  const wholeValue = Number(whole);
  if (!Number.isSafeInteger(wholeValue)) return null;

  fraction = fraction.slice(0, fractionDigits).padEnd(fractionDigits, '0');
  const fractionValue = fraction === '' ? 0 : Number(fraction);
  if (!Number.isSafeInteger(fractionValue)) return null;

  const minor = wholeValue * 10 ** fractionDigits + fractionValue;
  return { minorUnits: negative ? -minor : minor, fractionDigits };
}

/** Format an integer minor-units value as decimal text without a currency symbol (e.g. `1234,56`). */
export function minorUnitsToText(minorUnits: number, fractionDigits: number, decimalSeparator: '.' | ','): string {
  const sign = minorUnits < 0 ? '-' : '';
  const abs = Math.abs(minorUnits);
  const whole = Math.floor(abs / 10 ** fractionDigits);
  const fraction = abs % 10 ** fractionDigits;
  return `${sign}${String(whole)}${fractionDigits === 0 ? '' : `${decimalSeparator}${fraction.toString().padStart(fractionDigits, '0')}`}`;
}
