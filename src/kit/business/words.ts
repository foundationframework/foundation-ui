// The Ottili kit — Business: words a product declares in its object definitions.
// English and German remain required source catalogues; additional locale entries are optional
// until a product has reviewed translations for them. Missing entries fall back to English.
import { kitLocale, pseudo } from '../config.js';

/** True when the active UI language is German. */
export const german = (): boolean => kitLocale().toLowerCase().startsWith('de');

/** A BCP-47 locale tag. */
export type Language = string;

export interface Words {
  readonly en: string;
  readonly de: string;
  /** Optional reviewed translations keyed by language or BCP-47 locale. */
  readonly [locale: string]: string | undefined;
}

/**
 * Both required catalogue languages plus optional reviewed translations:
 * words('Quote', 'Angebot', { fr: 'Devis', ru: 'КП' }).
 */
export const words = (
  en: string,
  de: string,
  translations: Readonly<Record<string, string>> = {},
): Words => Object.freeze({ en, de, ...translations });

/** Return the closest available words for a BCP-47 locale, falling back to English. */
function wordFor(locale: string, catalogue: Words): string {
  const normalized = locale.trim().replace(/_/g, '-').toLowerCase();
  const exact = Object.entries(catalogue).find(([key, value]) => key.toLowerCase() === normalized && typeof value === 'string')?.[1];
  if (typeof exact === 'string') return exact;
  const [language, ...subtags] = normalized.split('-');
  const script = subtags.find((part) => part.length === 4);
  const region = subtags.find((part) => part.length === 2 || /^\d{3}$/.test(part));
  const chineseTraditional = language === 'zh' && (script === 'hant' || (script !== 'hans' && ['tw', 'hk', 'mo'].includes(region ?? '')));
  const chineseLocale = language === 'zh' ? (chineseTraditional ? 'zh-tw' : 'zh-cn') : language;
  const primary = Object.entries(catalogue).find(([key, value]) => key.toLowerCase() === chineseLocale && typeof value === 'string')?.[1];
  if (typeof primary === 'string') return primary;
  return catalogue.en;
}

/** The words in the configured language; unprovided locales fall back to English. */
export function say(catalogue: Words): string {
  const locale = kitLocale();
  if (locale === 'pseudo') return pseudo(catalogue.en);
  return wordFor(locale, catalogue);
}

/** The words in a given language: for a document whose reader is not the person at the screen. */
export const sayIn = (language: Language, catalogue: Words): string => wordFor(language, catalogue);

/** The words inside a sentence: English writes "Create quote", German keeps the capital of a noun. */
export function named(catalogue: Words): string {
  const text = say(catalogue);
  // "VAT rate" and "SKU" stay as they are.
  return german() || !/^\p{Lu}(?!\p{Lu})/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}
