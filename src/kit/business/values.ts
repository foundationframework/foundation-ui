// The Ottili kit — Business: exact business numbers. Money is an integer in the currency's minor unit,
// a quantity is an integer in thousandths, a rate is an integer in basis points (1900 = 19 %).
// Nothing here goes through a binary fraction: text is read digit by digit, and a number is written
// from its decimal text. Input that is more precise than the field can store is refused, never rounded.
import { kitLocale } from '../config.js';
import type { Language } from './words.js';

export const QUANTITY_DIGITS = 3;
export const RATE_DIGITS = 2;

export type NumberProblem = 'not_a_number' | 'too_precise' | 'too_large';
export type Parsed =
  | { readonly ok: true; readonly value: number | null }
  | { readonly ok: false; readonly problem: NumberProblem };

/** The BCP-47 locale numbers and days are written in: the given language, or the one on screen. */
export const languageTag = (language?: Language): string => {
  const requested = (language ?? kitLocale()).trim().replace(/_/g, '-');
  if (requested === 'pseudo') return 'en-US';
  if (requested === 'en') return 'en-US';
  if (requested === 'de') return 'de-DE';
  try {
    return Intl.getCanonicalLocales(requested)[0] ?? 'en-US';
  } catch {
    // Invalid and pseudo-locales still need a deterministic, usable numeric format.
    return 'en-US';
  }
};
const decimalMark = (): ',' | '.' =>
  new Intl.NumberFormat(languageTag()).formatToParts(1.1).find((part) => part.type === 'decimal')?.value === ',' ? ',' : '.';

const formats = new Map<string, Intl.NumberFormat>();
function format(options: Intl.NumberFormatOptions, language?: Language): Intl.NumberFormat {
  const key = languageTag(language) + JSON.stringify(options);
  let found = formats.get(key);
  if (found === undefined) {
    found = new Intl.NumberFormat(languageTag(language), options);
    formats.set(key, found);
  }
  return found;
}

const digitsOf = new Map<string, number>();
/** How many decimals a currency has: 2 for EUR, 0 for JPY, 3 for KWD. An unknown code counts as 2. */
export function currencyDigits(currency: string): number {
  let digits = digitsOf.get(currency);
  if (digits === undefined) {
    try {
      digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
    } catch {
      digits = 2;
    }
    digitsOf.set(currency, digits);
  }
  return digits;
}

/** The decimal text of a scaled integer: (12345, 2) is "123.45". */
export function decimalText(value: number, digits: number): string {
  if (!Number.isSafeInteger(value)) throw new RangeError(`Not a whole number that can be stored exactly: ${value}`);
  const sign = value < 0 ? '-' : '';
  const text = String(Math.abs(value)).padStart(digits + 1, '0');
  return digits === 0 ? sign + text : `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

/** Splits typed text into its whole and decimal digits, or null when it is not a number. */
function readDigits(text: string): { readonly negative: boolean; readonly whole: string; readonly fraction: string } | null {
  let rest = text.replace(/[\s'’]/g, '').replace(/^\u2212/, '-');
  const negative = rest.startsWith('-');
  if (negative || rest.startsWith('+')) rest = rest.slice(1);
  if (!/^[\d.,]*\d[\d.,]*$/.test(rest)) return null;

  // With both marks in it, a number says itself which one is the decimal mark: the last one. Only
  // with one kind of mark does the language of the screen decide.
  const both = rest.includes(',') && rest.includes('.');
  const mark = both ? (rest.lastIndexOf(',') > rest.lastIndexOf('.') ? ',' : '.') : decimalMark();
  const other = mark === ',' ? '.' : ',';
  const marks = rest.split(mark).length - 1;
  const others = rest.split(other).length - 1;
  const grouped = (part: string, by: string): boolean => new RegExp(`^\\d{1,3}(\\${by}\\d{3})+$`).test(part);

  let whole = rest;
  let fraction = '';
  if (marks === 0 && others === 1 && !grouped(rest, other)) {
    // "12.5" typed on a German screen, or pasted from a file: the only mark cannot be a thousands mark.
    [whole = '', fraction = ''] = rest.split(other);
  } else {
    if (marks > 1) return null;
    if (marks === 1) [whole = '', fraction = ''] = rest.split(mark);
    if (others > 0) {
      if (fraction.includes(other) || !grouped(whole, other)) return null;
      whole = whole.split(other).join('');
    }
  }
  return { negative, whole: whole === '' ? '0' : whole, fraction };
}

/** Reads typed text as an integer with `digits` decimals. Empty text is "no value", not zero. */
export function parseScaled(text: string, digits: number): Parsed {
  if (text.trim() === '') return { ok: true, value: null };
  const read = readDigits(text);
  if (read === null) return { ok: false, problem: 'not_a_number' };
  const fraction = read.fraction.replace(/0+$/, '');
  if (fraction.length > digits) return { ok: false, problem: 'too_precise' };
  const value = Number(read.whole + fraction.padEnd(digits, '0'));
  if (!Number.isSafeInteger(value)) return { ok: false, problem: 'too_large' };
  return { ok: true, value: read.negative && value !== 0 ? -value : value };
}

/** The text an input starts with: no thousands marks, no trailing zeros beyond `keep` decimals. */
export function inputText(value: number | null | undefined, digits: number, keep = 0): string {
  if (value === null || value === undefined) return '';
  const [whole = '', fraction = ''] = decimalText(value, digits).split('.');
  const kept = fraction.replace(/0+$/, '').padEnd(Math.min(keep, digits), '0');
  return kept === '' ? whole : `${whole}${decimalMark()}${kept}`;
}

const exact = (value: number, digits: number): Intl.StringNumericLiteral =>
  decimalText(value, digits) as Intl.StringNumericLiteral;

export const parseMinor = (text: string, currency: string): Parsed => parseScaled(text, currencyDigits(currency));
export const parseQuantity = (text: string): Parsed => parseScaled(text, QUANTITY_DIGITS);
export const parseRate = (text: string): Parsed => parseScaled(text.replace(/%\s*$/, ''), RATE_DIGITS);

/** An amount in minor units, in any currency: 56049 EUR is "560,49 €". */
export function formatMinor(minor: number | null | undefined, currency: string, language?: Language): string {
  if (minor === null || minor === undefined) return '—';
  const digits = currencyDigits(currency);
  try {
    return format({ style: 'currency', currency }, language).format(exact(minor, digits));
  } catch {
    // Not a currency code the platform knows: the amount and the code as stored.
    return `${format({ minimumFractionDigits: digits, maximumFractionDigits: digits }, language).format(exact(minor, digits))} ${currency}`;
  }
}

/** The same amount where there is little room, as on the axis of a chart: whole units, and millions in words. */
export function formatMinorShort(minor: number, currency: string, language?: Language): string {
  const digits = currencyDigits(currency);
  const size = Math.abs(minor) / 10 ** digits;
  const short: Intl.NumberFormatOptions = size >= 1_000_000 ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: size < 10 ? digits : 0 };
  try {
    return format({ style: 'currency', currency, minimumFractionDigits: 0, ...short }, language).format(exact(minor, digits));
  } catch {
    return `${format(short, language).format(exact(minor, digits))} ${currency}`;
  }
}

/** A quantity in thousandths, with its unit when there is one: 2500 is "2,5". */
export function formatQuantity(milli: number | null | undefined, unit?: string | null, language?: Language): string {
  if (milli === null || milli === undefined) return '—';
  const text = format({ maximumFractionDigits: QUANTITY_DIGITS }, language).format(exact(milli, QUANTITY_DIGITS));
  return unit === undefined || unit === null || unit === '' ? text : `${text} ${unit}`;
}

/** A rate in basis points: 1900 is "19 %". */
export function formatRate(basisPoints: number | null | undefined, language?: Language): string {
  if (basisPoints === null || basisPoints === undefined) return '—';
  // The percent style multiplies by 100, so the value has two more decimals than the rate.
  return format({ style: 'percent', maximumFractionDigits: RATE_DIGITS }, language).format(exact(basisPoints, RATE_DIGITS + 2));
}

/** A plain number with separators, for counts. */
export const formatCount = (value: number | null | undefined): string =>
  value === null || value === undefined ? '—' : format({ maximumFractionDigits: 10 }).format(value);
