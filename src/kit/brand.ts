// The Ottili kit — brand data every product shares: the mark of each Ottili product (its icon and
// its two colours) and the accents a company may choose for its own look (PB §25.2: themeable per
// company within guardrails — logo and accent). Plain data, no React: a server, a test or an
// appearance page reads it the same way.
//
// The colours live here, in the Foundation, and nowhere in a product: a product that shows the HQ
// tile or offers the accent picker takes them from this module. Every accent keeps white text at
// WCAG AA (4.5:1) on it — `tests/foundation/kit` measures each one.

/** The mark of an Ottili product: an icon of the kit's set on a gradient of two colours. */
export interface ProductMark {
  readonly icon: string;
  readonly from: string;
  readonly to: string;
}

export const PRODUCT_MARKS: Readonly<Record<string, ProductMark>> = Object.freeze({
  'ai-platform': { icon: 'sparkle', from: '#7c3aed', to: '#4f46e5' },
  hq: { icon: 'building', from: '#0f766e', to: '#0e9f6e' },
  ld3: { icon: 'document', from: '#ea580c', to: '#db2777' },
  alran: { icon: 'bot', from: '#1d4ed8', to: '#0ea5e9' },
  console: { icon: 'settings', from: '#3f3f46', to: '#18181b' },
});

/** The inline style of a product's mark (a tile, an avatar of the product). Unknown products get the neutral one. */
export function productMarkStyle(product: string): { readonly background: string; readonly color: string } {
  const mark = PRODUCT_MARKS[product];
  if (mark === undefined) return { background: 'var(--ottili-kit-bg-emphasis)', color: 'var(--ottili-kit-text-secondary)' };
  return { background: `linear-gradient(135deg, ${mark.from}, ${mark.to})`, color: '#ffffff' };
}

/** The icon of a product's mark. */
export const productMarkIcon = (product: string): string => PRODUCT_MARKS[product]?.icon ?? 'box';

/**
 * The accents a company may choose. `color` is what is stored as the company's accent
 * (`--ottili-color-accent`); `null` is the Ottili default (the product's own accent, see
 * `data-product` in kit-tokens.css). `swatch` is what the picker paints.
 */
export interface AccentChoice {
  readonly id: string;
  readonly color: string | null;
  readonly swatch: string;
}

export const ACCENT_CHOICES: readonly AccentChoice[] = Object.freeze([
  { id: 'violet', color: null, swatch: '#6d28d9' },
  { id: 'indigo', color: '#4f46e5', swatch: '#4f46e5' },
  { id: 'blue', color: '#1d4ed8', swatch: '#1d4ed8' },
  { id: 'teal', color: '#0f766e', swatch: '#0f766e' },
  { id: 'green', color: '#15803d', swatch: '#15803d' },
  { id: 'emerald', color: '#047857', swatch: '#047857' },
  { id: 'orange', color: '#c2410c', swatch: '#c2410c' },
  { id: 'rose', color: '#be123c', swatch: '#be123c' },
  { id: 'slate', color: '#334155', swatch: '#334155' },
]);
