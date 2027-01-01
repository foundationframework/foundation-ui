#!/usr/bin/env node
/**
 * Regenerate the token floor in `src/styles.css` from `@ottili/foundation-design`.
 *
 *   node packages/foundation-ui/scripts/token-floor.mjs          rewrite the block
 *   node packages/foundation-ui/scripts/token-floor.mjs --check  exit 1 if the block is stale
 *
 * The floor is the default resolved appearance of the `ottili` theme written out as custom
 * properties, with every other appearance layered on top and declaring only what differs. It is
 * the same object `cssVariables(resolveTheme(PLATFORM_TOKENS, 'ottili', …))` returns, which is what
 * `tests/foundation/shell-stylesheet.test.mjs` asserts. Before this script existed the block was
 * edited by hand and the test caught the drift; now the test catches a forgotten regeneration.
 *
 * Reads the BUILT design package (`packages/foundation-design/dist`), so build it first.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const STYLES = join(HERE, '..', 'src', 'styles.css');
const design = await import(join(HERE, '..', '..', 'foundation-design', 'dist', 'index.js'));
const { DEFAULT_APPEARANCE, PLATFORM_TOKENS, THEME_SETS, cssVariables, resolveTheme, resolveSeeded, themeSet } = design;

const BEGIN = '/* ottili:token-floor:begin';
const END = '/* ottili:token-floor:end */';

const resolved = (overrides) =>
  cssVariables(resolveTheme(PLATFORM_TOKENS, 'ottili', { ...DEFAULT_APPEARANCE, ...overrides }));

const base = resolved({});
const diff = (overrides) => {
  const target = resolved(overrides);
  return Object.keys(base)
    .filter((name) => base[name] !== target[name])
    .map((name) => [name, target[name]]);
};
const block = (selector, entries, indent = '') =>
  `${indent}${selector} {\n${entries.map(([n, v]) => `${indent}  ${n}: ${v};`).join('\n')}\n${indent}}\n`;

const dark = diff({ mode: 'dark' });
const darkHigh = diff({ mode: 'dark', contrast: 'high' });
const floor = [
  `${BEGIN} — generated from @ottili/foundation-design, do not hand-edit.\n   Regenerate with: node packages/foundation-ui/scripts/token-floor.mjs\n   tests/foundation/shell-stylesheet.test.mjs recomputes this block and fails on any drift. */\n`,
  block(':root', Object.entries(base)),
  '\n',
  block(':root[data-theme="dark"],\n[data-ottili-mode="dark"]', dark),
  '\n',
  block('[data-ottili-contrast="high"]', diff({ contrast: 'high' })),
  '\n',
  block('[data-ottili-mode="dark"][data-ottili-contrast="high"]', darkHigh),
  '\n',
  '@media (prefers-color-scheme: dark) {\n',
  block(':root:not([data-ottili-mode]):not([data-ottili-contrast]):not([data-theme="light"])', dark, '  '),
  '\n',
  block(':root:not([data-ottili-mode])[data-ottili-contrast="high"]:not([data-theme="light"])', darkHigh, '  '),
  '\n}\n',
  block('[data-ottili-density="compact"]', diff({ density: 'compact' })),
  '\n',
  block('[data-ottili-density="spacious"]', diff({ density: 'spacious' })),
  '\n',
  block('[data-ottili-motion="reduced"]', diff({ reducedMotion: true })),
  END,
].join('');

/*
 * Theme sets (theme-sets.ts): each set that re-seeds a ramp gets the colours that differ from
 * Ottili Standard, light and dark. Selectors keep specificity at one attribute (`:where()`), so
 * the knob rules that follow in v1-tokens still win over a set, and high contrast is never
 * overridden by a set. The dark blocks carry every token either mode changes, so a document that
 * relies on prefers-color-scheme gets no light value leaking into dark.
 */
const SETS_BEGIN = '/* ottili:theme-sets:begin';
const SETS_END = '/* ottili:theme-sets:end */';
const seeded = (seeds, overrides) =>
  cssVariables(resolveSeeded('ottili-standard', { ...DEFAULT_APPEARANCE, ...overrides }, seeds).resolved);
const colourOnly = (name) => name.startsWith('--ottili-color-') || name.startsWith('--ottili-elevation-');
const baseDark = resolved({ mode: 'dark' });
const changed = (seeds, filter) => {
  const light = seeded(seeds, {});
  const dark = seeded(seeds, { mode: 'dark' });
  const keys = Object.keys(base).filter(
    (n) => colourOnly(n) && filter(n) && (light[n] !== base[n] || dark[n] !== baseDark[n]),
  );
  return {
    light: keys.filter((n) => light[n] !== base[n]).map((n) => [n, light[n]]),
    dark: keys.map((n) => [n, dark[n]]),
  };
};
const scoped = (selector, { light, dark }) =>
  [
    block(`${selector}:where(:not([data-ottili-mode="dark"]):not([data-ottili-contrast="high"]))`, light),
    block(`${selector}:where([data-ottili-mode="dark"]:not([data-ottili-contrast="high"]))`, dark),
    '@media (prefers-color-scheme: dark) {\n',
    block(`${selector}:where(:not([data-ottili-mode]):not([data-ottili-contrast]))`, dark, '  '),
    '}\n',
  ].join('');
const sets = [
  `${SETS_BEGIN} — generated from THEME_SETS in @ottili/foundation-design, do not hand-edit. */\n`,
  ...THEME_SETS.filter((s) => s.seeds.length > 0).map((s) => scoped(`[data-ottili-set="${s.id}"]`, changed(s.seeds, () => true))),
  // The beige canvas tint is the Paper neutral applied to the canvas surfaces only.
  scoped(
    '[data-ottili-canvas="beige"]',
    changed(
      themeSet('ottili-paper').seeds.filter((s) => s.ramp === 'neutral'),
      (n) => /^--ottili-color-surface-(canvas|zone|sidebar|band|sunken|hover)$/.test(n),
    ),
  ),
  SETS_END,
].join('');

const css = readFileSync(STYLES, 'utf8');
const start = css.indexOf(BEGIN);
const end = css.indexOf(END);
if (start === -1 || end === -1) {
  console.error('token-floor: markers not found in styles.css');
  process.exit(1);
}
let next = css.slice(0, start) + floor + css.slice(end + END.length);
{
  const from = next.indexOf(SETS_BEGIN);
  const to = next.indexOf(SETS_END);
  if (from === -1 || to === -1) {
    const at = next.indexOf(END) + END.length;
    next = `${next.slice(0, at)}\n\n${sets}${next.slice(at)}`;
  } else {
    next = next.slice(0, from) + sets + next.slice(to + SETS_END.length);
  }
}
if (process.argv.includes('--check')) {
  if (next !== css) {
    console.error('token-floor: styles.css is stale; run node packages/foundation-ui/scripts/token-floor.mjs');
    process.exit(1);
  }
  console.log('token-floor: up to date');
} else {
  writeFileSync(STYLES, next);
  console.log(`token-floor: ${Object.keys(base).length} properties, dark ${dark.length}, regenerated`);
}
