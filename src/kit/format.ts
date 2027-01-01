// The Ottili kit — how numbers, money and time read on the screen, in the configured language.
//
// Money is micro-USD in the code (1 USD = 1,000,000). On the screen an amount
// gets as many decimals as it needs to be honest and no more: $12.40, $0.68,
// $0.0042 — never a sub-cent spend shown as $0.00.
import { kitLocale } from './config.js';

/** The BCP 47 tag of the configured language. */
const tag = (): string => (kitLocale() === 'de' ? 'de-DE' : 'en-US');
const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();

const nf = (options: Intl.NumberFormatOptions): Intl.NumberFormat => {
  const key = tag() + JSON.stringify(options);
  let format = numberFormats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(tag(), options);
    numberFormats.set(key, format);
  }
  return format;
};

const dtf = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => {
  const key = tag() + JSON.stringify(options);
  let format = dateFormats.get(key);
  if (format === undefined) {
    format = new Intl.DateTimeFormat(tag(), options);
    dateFormats.set(key, format);
  }
  return format;
};

type Numberish = number | string | null | undefined;
type Dateish = string | number | Date | null | undefined;

export const MICRO = 1_000_000;
export const dollars = (micro: Numberish): number => Number(micro ?? 0) / MICRO;

/** An amount of money in micro-USD. */
export function money(micro: Numberish, { precise = false, compact = false } = {}): string {
  if (micro === null || micro === undefined || Number.isNaN(Number(micro))) return '—';
  const value = dollars(micro);
  const abs = Math.abs(value);
  const usd = { style: 'currency', currency: 'USD' } as const;
  if (compact && abs >= 10_000) return nf({ ...usd, notation: 'compact', maximumFractionDigits: 1 }).format(value);
  if (value === 0) return nf({ ...usd, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(0);
  if (abs < 0.01) return nf({ ...usd, maximumSignificantDigits: 3 }).format(value);
  if (precise && abs < 1) return nf({ ...usd, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value);
  return nf({ ...usd, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

/** A price per one million tokens. */
export const pricePerMillion = (micro: Numberish): string =>
  nf({ style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(dollars(micro));

/** A whole number with separators. */
export const num = (value: Numberish): string =>
  value === null || value === undefined || Number.isNaN(Number(value)) ? '—' : nf({ maximumFractionDigits: 0 }).format(Number(value));

/** A large count, compact above ten thousand: 12.4K, 3.4M. */
export function compact(value: Numberish): string {
  if (value === null || value === undefined) return '—';
  const n = Number(value);
  if (Math.abs(n) < 10_000) return num(n);
  return nf({ notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** A share (0..1) as a percentage. */
export function percent(share: Numberish, digits = 1): string {
  if (share === null || share === undefined || Number.isNaN(Number(share))) return '—';
  return nf({ style: 'percent', minimumFractionDigits: 0, maximumFractionDigits: digits }).format(Number(share));
}

/** A duration in milliseconds: 840 ms, 1.4 s, 2 min 5 s. */
export function duration(ms: Numberish): string {
  if (ms === null || ms === undefined || Number.isNaN(Number(ms))) return '—';
  const value = Number(ms);
  if (value < 1000) return `${nf({ maximumFractionDigits: 0 }).format(value)} ms`;
  if (value < 60_000) return `${nf({ maximumFractionDigits: value < 10_000 ? 2 : 1 }).format(value / 1000)} s`;
  const minutes = Math.floor(value / 60_000);
  const seconds = Math.round((value % 60_000) / 1000);
  return `${minutes} min ${seconds} s`;
}

const toDate = (value: Dateish): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** A day: 6 Nov 2026 / 6. Nov. 2026. */
export const date = (value: Dateish): string => {
  const d = toDate(value);
  return d ? dtf({ day: 'numeric', month: 'short', year: 'numeric' }).format(d) : '—';
};
/** A day and a time. */
export const dateTime = (value: Dateish): string => {
  const d = toDate(value);
  return d ? dtf({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d) : '—';
};
/** A time with seconds, for logs. */
export const timeStamp = (value: Dateish): string => {
  const d = toDate(value);
  return d ? dtf({ month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d) : '—';
};
/** A day of a chart axis. */
export const shortDay = (value: Dateish): string => {
  const d = toDate(value);
  return d ? dtf({ day: 'numeric', month: 'short' }).format(d) : '';
};

/** How long ago, or how far ahead: 3 minutes ago, in 2 days. */
export function relative(value: Dateish, now = Date.now()): string {
  const d = toDate(value);
  if (d === null) return '—';
  const rtf = new Intl.RelativeTimeFormat(tag(), { numeric: 'auto' });
  const seconds = Math.round((d.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return rtf.format(0, 'second');
  if (abs < 2700) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 79_200) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 2_160_000) return rtf.format(Math.round(seconds / 86_400), 'day');
  if (abs < 26_000_000) return rtf.format(Math.round(seconds / 2_592_000), 'month');
  return rtf.format(Math.round(seconds / 31_536_000), 'year');
}

/**
 * Dollars typed by a person, as micro-USD; null when it is not an amount.
 *
 * Integer arithmetic on the digits, never a float: "12.10" is 12_100_000, exactly, and an amount
 * with more than six decimals is refused rather than rounded — what was typed is what is stored.
 */
export function parseDollars(text: string): number | null {
  const cleaned = String(text ?? '').trim().replace(/\s/g, '').replace(/^\$|\$$/g, '');
  if (cleaned === '') return null;
  const normalized = kitLocale() === 'de' ? cleaned.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.') : cleaned.replace(/,(?=\d{3}(\D|$))/g, '');
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(normalized);
  if (match === null) return null;
  const whole = Number(match[1]);
  const fraction = (match[2] ?? '').padEnd(6, '0');
  return whole * MICRO + Number(fraction);
}

/** Initials of a name (or of an address or id when there is no name). */
export function initials(text: string | null | undefined): string {
  const base = String(text ?? '').split('@')[0] ?? '';
  const words = base.replace(/[_.-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return (words[0] ?? '?').slice(0, 2).toUpperCase();
  return `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`.toUpperCase();
}

/** A stable hue (0..359) for an id, so one person keeps one avatar colour. */
export function hueOf(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return hash % 360;
}

/** The time zones this browser knows (IANA identifiers). */
export function timeZones(): readonly string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  const zones = intl.supportedValuesOf?.('timeZone') ?? [];
  return zones.length > 0 ? zones : ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York'];
}

/** A time zone as a person reads it: "Berlin (Europe) · UTC+01:00". */
export function timeZoneLabel(zone: string): string {
  const [region, ...rest] = zone.split('/');
  const city = (rest.length > 0 ? rest.join(' / ') : zone).replace(/_/g, ' ');
  let offset = '';
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date());
    offset = parts.find((part) => part.type === 'timeZoneName')?.value.replace('GMT', 'UTC') ?? '';
    if (offset === 'UTC') offset = 'UTC±00:00';
  } catch {
    offset = '';
  }
  return `${city}${rest.length > 0 ? ` (${region})` : ''}${offset ? ` · ${offset}` : ''}`;
}
