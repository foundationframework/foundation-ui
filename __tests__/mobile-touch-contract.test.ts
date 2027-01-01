/**
 * The kit's mobile touch contract, as text.
 *
 * jsdom computes no layout and honours no media queries, so the phone contract cannot be proved
 * by rendering. It is proved the way the repository proves its other cross-cutting rules —
 * console-guard reads sources as text — by reading `src/kit.css` and asserting the rules that
 * keep the kit usable on a phone:
 *
 *   - every control a finger drives reaches the 44px target (WCAG 2.5.5) under `pointer: coarse`,
 *     including the ones that keep their own fixed height outside the control tokens;
 *   - text fields are ≥16px under `pointer: coarse`, because iOS zooms the page on focus below
 *     that — the command palette input included;
 *   - the nav group chevron, which only appears on hover or focus-visible, is always visible on
 *     touch, so a foldable group reads as foldable before the first tap;
 *   - the toast stack keeps clear of the safe-area insets;
 *   - no `grid-template-columns` auto-fill floor can push a page wider than its container on a
 *     320px phone: floors are wrapped as `minmax(min(100%, Npx), 1fr)` (the kit-files.css pattern).
 *     Boards are exempt — they scroll on purpose (`grid-auto-columns`, not `grid-template-columns`).
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// `import.meta.url` is not a file URL under this package's vitest resolver, so the sources are
// located from the working directory the suite runs in (the package root, by repo convention).
function kitSource(name: string): string {
  for (const base of [process.cwd(), join(process.cwd(), '..')]) {
    const candidate = join(base, 'src', name);
    if (existsSync(candidate)) return readFileSync(candidate, 'utf8');
  }
  throw new Error(`${name} not found from ${process.cwd()}`);
}

const KIT_CSS = kitSource('kit.css');

/** The contents of every `@media (pointer: coarse) { … }` block, brace-matched. */
function coarseBlocks(css: string): string[] {
  const blocks: string[] = [];
  const marker = /@media \(pointer: coarse\)/g;
  let m: RegExpExecArray | null;
  while ((m = marker.exec(css)) !== null) {
    const open = css.indexOf('{', m.index);
    if (open === -1) continue;
    let depth = 0;
    let end = open;
    for (let i = open; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    blocks.push(css.slice(open + 1, end));
  }
  return blocks;
}

const coarse = coarseBlocks(KIT_CSS).join('\n');

describe('kit mobile touch contract (pointer: coarse)', () => {
  it('has coarse-pointer blocks at all', () => {
    expect(coarseBlocks(KIT_CSS).length).toBeGreaterThanOrEqual(2);
  });

  it('gives every fixed-size control a 44px touch target', () => {
    // Menu rows (company switcher, profile, notifications), combobox options, the header
    // company switcher and the header search button all keep their own sizes outside the
    // control tokens — the coarse block has to lift them.
    for (const selector of ['.ok-menu__item', '.ok-combo__option', '.ok-switch-btn', '.ok-search-btn']) {
      const rule = new RegExp(`${selector.replace('.', '\\.')}[^{]*\\{[^}]*min-height:\\s*44px`, 's');
      expect(coarse, `${selector} must reach min-height 44px on coarse pointers`).toMatch(rule);
    }
    // The header search button is 36px wide below 1024px — width as well as height.
    expect(coarse).toMatch(/\.ok-search-btn\s*\{\s*min-width:\s*44px/);
    // The avatar trigger is a 30px mark with 2px padding — 34px without this.
    expect(coarse).toMatch(/\.ok-avatar-btn\s*\{[^}]*min-width:\s*44px[^}]*min-height:\s*44px|\.ok-avatar-btn\s*\{[^}]*min-height:\s*44px[^}]*min-width:\s*44px/);
    // The pre-existing kit.css contract must not regress.
    for (const selector of ['.ok-input', '.ok-select', '.ok-textarea', '.ok-tab', '.ok-seg__btn']) {
      expect(coarse, `${selector} touched-size contract`).toMatch(new RegExp(`${selector.replace('.', '\\.')}[^{]*\\{[^}]*(min-height|height):\\s*44px`, 's'));
    }
  });

  it('grows the control tokens on coarse pointers — buttons and icon buttons are token-sized', () => {
    // `.ok-btn`, `.ok-icon-btn` and friends take their height from `--ottili-kit-control-h`;
    // the token file, not kit.css, is what lifts them to a finger's size.
    const tokens = kitSource('kit-tokens.css');
    const tokenCoarse = coarseBlocks(tokens).join('\n');
    expect(tokenCoarse).toMatch(/--ottili-kit-control-h:\s*44px/);
    expect(tokenCoarse).toMatch(/--ottili-kit-nav-h:\s*44px/);
  });

  it('keeps text fields at 16px or more so iOS does not zoom on focus', () => {
    expect(coarse).toMatch(/\.ok-input[^{]*\{[^}]*font-size:\s*16px/);
    // The command palette input is its own class — it used to keep 15px on touch devices.
    expect(coarse).toMatch(/\.ok-palette__input\s*\{[^}]*font-size:\s*16px/);
  });

  it('shows the nav group chevron on touch, where hover never happens', () => {
    // The base rule hides it (opacity: 0) until :hover / :focus-visible / collapsed. On a coarse
    // pointer the block must turn it on unconditionally.
    expect(KIT_CSS).toMatch(/\.ok-nav__chev\s*\{[^}]*opacity:\s*0/);
    expect(coarse).toMatch(/\.ok-nav__chev\s*\{\s*opacity:\s*1/);
  });

  it('keeps the toast stack off the safe-area insets', () => {
    expect(KIT_CSS).toMatch(/\.ok-toasts\s*\{[^}]*bottom:\s*calc\(16px \+ env\(safe-area-inset-bottom\)\)/);
  });

  it('never lets an auto-fill grid floor push a page wider than its container', () => {
    // A bare `minmax(Npx, 1fr)` floor is wider than a 320px phone's content box whenever
    // N > 288 — the page then scrolls sideways. The wrapped form `minmax(min(100%, Npx), 1fr)`
    // is identical wherever the container is wider than the floor, and shrinks below it.
    const bare: string[] = [];
    const gridDecl = /grid-template-columns:\s*[^;}]+/g;
    let m: RegExpExecArray | null;
    while ((m = gridDecl.exec(KIT_CSS)) !== null) {
      const decl = m[0];
      const floor = /minmax\(\s*(\d+)px\s*,\s*1fr\s*\)/.exec(decl);
      if (floor !== null) bare.push(`${floor[1]}px in: ${decl.slice(0, 80)}`);
    }
    expect(bare, `bare grid floors overflow a 320px phone: ${bare.join(' | ')}`).toEqual([]);
  });
});