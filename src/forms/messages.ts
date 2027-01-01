'use client';
// @ottili/foundation-ui — subpath "./forms/messages"
//
// The form message catalogue and the translator factory that feeds the form engine.
//
// German copy is first, English second, and the two share one key set. A message that depends
// on how the reader is addressed comes in three flavours: neutral, formal (Sie) and informal
// (du). The company's formality preference decides which flavour the engine picks; a message
// with no pronoun is shared by both. `createTranslator` from `@ottili/foundation-core/i18n`
// returns the key itself on a missing entry, so a gap is visible rather than silent.

import { CATALOGUES, type Locale } from '@ottili/foundation-design/messages';
import { createTranslator, type TranslateOptions } from '@ottili/foundation-core/i18n';

export type { Locale };

/** How the form engine addresses the reader. */
export type Formality = 'neutral' | 'formal' | 'informal';

export interface FormTranslator {
  (key: string, values?: Readonly<Record<string, string | number>>): string;
  readonly locale: Locale;
  readonly formality: Formality;
}

/**
 * The catalogue this package ships. It is the Foundation catalogue plus the form keys — the
 * form keys live in `@ottili/foundation-design/messages` so that the i18n literal ratchet in
 * `tooling/design/i18n-gate.mjs` sees them as part of one catalogue and fails on a gap.
 */
export const FORM_CATALOGUES = CATALOGUES;

/**
 * Build a translator for one locale and one formality.
 *
 * The flavour suffix is stripped before the lookup: `foundation.form.field_required_formal` and
 * `foundation.form.field_required_informal` both resolve the shared
 * `foundation.form.field_required` when the requested flavour has no dedicated entry. This keeps
 * the catalogue readable — a shared message is one key, not three — while still letting a
 * formal page address the reader as `Sie`.
 */
export function createFormTranslator(locale: Locale, formality: Formality = 'neutral'): FormTranslator {
  const catalogue = FORM_CATALOGUES[locale] ?? FORM_CATALOGUES.en;
  const base = createTranslator(catalogue);
  const suffix = formality === 'neutral' ? '' : `_${formality}`;
  const fn = (key: string, values?: Readonly<Record<string, string | number>>) => {
    const candidate = suffix === '' ? key : `${key}${suffix}`;
    const template = candidate in catalogue ? catalogue[candidate] : catalogue[key];
    if (template === undefined) return base(key, { values });
    return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
      values && Object.prototype.hasOwnProperty.call(values, name)
        ? String(values[name])
        : `{${name}}`,
    );
  };
  return Object.assign(fn, { locale, formality }) as FormTranslator;
}

export const FALLBACK_FORM_TRANSLATOR = createFormTranslator('en', 'neutral');

/** The default translate options bag the engine passes through. */
export type { TranslateOptions };
