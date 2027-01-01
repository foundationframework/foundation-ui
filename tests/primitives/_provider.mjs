// PLT-W1-55 — deterministic render helper.
//
// The earlier harness patched `React.useContext` to fake the UI context. That is fragile: the
// patch lands on the `react` module object, and whether a named `import { useContext }` in
// `theme.ts` observes the mutation depends on whether `react` is CJS or ESM in this install —
// it flipped between runs as a concurrent `pnpm install` swapped the symlink, so the harness
// went from 16/16 to 9/16 with no change to a single line of component code.
//
// This helper replaces the patch with the real thing: a `UiProvider` carrying a real
// `UiContextValue` (resolved theme + the real Foundation EN catalogue through `createTranslator`),
// rendered through `react-dom/server`. The components under test call the real `useUi()`, read
// the real context, and the output is the same static markup a browser would paint. No React
// internals are touched, so the harness cannot drift with the install.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createElement } = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { resolveTheme, PLATFORM_TOKENS, DEFAULT_APPEARANCE } = await import('@ottili/foundation-design');
const { EN } = await import('@ottili/foundation-design/messages');
const { createTranslator } = await import('@ottili/foundation-core/i18n');
const { UiProvider } = await import('../../src/theme.js');

const value = Object.freeze({
  theme: resolveTheme(PLATFORM_TOKENS, 'ottili', DEFAULT_APPEARANCE),
  locale: 'en',
  translate: createTranslator(EN),
  localization: { locale: 'en', timezone: 'UTC', currency: 'EUR' },
});

/**
 * Render a primitive tree to static markup through a real `UiProvider`.
 *
 * `react-dom/server` is used because the primitives are presentational and produce identical
 * output server-side and client-side; the contract checks that output, not interactivity.
 */
export function render(el) {
  return renderToStaticMarkup(createElement(UiProvider, { value }, el));
}
