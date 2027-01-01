// The Ottili kit — Business: a field of a row as plain text. Lists, records, exports and screen
// readers all say the same thing because they all ask here.
import { word } from './labels.js';
import type { Field, Option, Row } from './registry.js';
import { formatCount, formatMinor, formatQuantity, formatRate, languageTag as tag } from './values.js';
import { say, type Language } from './words.js';

export interface Address {
  readonly line1?: string | null;
  readonly line2?: string | null;
  readonly postal_code?: string | null;
  readonly city?: string | null;
  readonly region?: string | null;
  readonly country_code?: string | null;
}

/** The value of a field of type `record`. */
export interface RecordLink {
  /** The id of the object in the registry. */
  readonly object: string;
  readonly id: string;
  readonly label?: string | null;
}

/** A calendar day (`2026-12-21`), which has no time zone and must not move by one. */
export function formatDay(day: string, language?: Language): string {
  const date = new Date(`${day.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat(tag(language), { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

/** A moment, in the reader's own time zone. */
export function formatMoment(moment: string): string {
  const date = new Date(moment);
  return Number.isNaN(date.getTime()) ? moment : new Intl.DateTimeFormat(tag(), { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** A moment as a date-time field of the browser wants it: `2026-12-22T14:30`, on the reader's clock. */
export function clockOf(moment: string): string {
  const date = new Date(moment);
  if (Number.isNaN(date.getTime())) return '';
  const two = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** And back: what the reader typed on that clock, as one moment for everybody. Empty stays empty. */
export function momentOf(clock: string): string | null {
  const date = new Date(clock);
  return clock === '' || Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function countryName(code: string, language?: Language): string {
  try {
    return new Intl.DisplayNames(tag(language), { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The lines of an address as they are written on a letter. */
export function addressLines(address: Address, language?: Language): string[] {
  const town = [address.postal_code, address.city].filter(Boolean).join(' ');
  return [address.line1, address.line2, town, address.region, address.country_code ? countryName(address.country_code, language) : null].filter(
    (line): line is string => typeof line === 'string' && line !== '',
  );
}

export const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);

export function currencyOf(field: Field, row: Row): string {
  if (field.type !== 'money') return '';
  if ('code' in field.currency) return field.currency.code;
  const code = row[field.currency.field];
  return typeof code === 'string' && code !== '' ? code : 'EUR';
}
export function unitOf(field: Field, row: Row): string | null {
  const unit = field.type === 'quantity' && field.unitField !== undefined ? row[field.unitField] : null;
  return typeof unit === 'string' ? unit : null;
}
export const optionOf = (field: Field, value: unknown): Option | undefined =>
  field.type === 'select' || field.type === 'status' ? field.options.find((option) => option.value === value) : undefined;

/** The value as text, or '' when there is none. */
export function fieldText(field: Field, row: Row): string {
  const value = row[field.id];
  if (field.type === 'reference') {
    const name = field.labelField === undefined ? undefined : row[field.labelField];
    return isEmpty(name) ? (isEmpty(value) ? '' : String(value)) : String(name);
  }
  if (isEmpty(value)) return '';
  switch (field.type) {
    case 'money':
      return formatMinor(Number(value), currencyOf(field, row));
    case 'quantity':
      return formatQuantity(Number(value), unitOf(field, row));
    case 'rate':
      return formatRate(Number(value));
    case 'number':
      return formatCount(Number(value));
    case 'date':
      return formatDay(String(value));
    case 'datetime':
      return formatMoment(String(value));
    case 'boolean':
      return word(value === true ? 'yes' : 'no');
    case 'tags':
      return Array.isArray(value) ? value.join(', ') : String(value);
    case 'address':
      return typeof value === 'object' ? addressLines(value as Address).join(', ') : String(value);
    case 'record': {
      const { id, label } = value as RecordLink;
      return isEmpty(label) ? id : String(label);
    }
    case 'select':
    case 'status': {
      // A state this version does not know is shown as it is, not hidden.
      const option = optionOf(field, value);
      return option === undefined ? String(value) : say(option.label);
    }
    default:
      return String(value);
  }
}

export const isNumeric = (field: Field): boolean => ['number', 'quantity', 'money', 'rate'].includes(field.type);
