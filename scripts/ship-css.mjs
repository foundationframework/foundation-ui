#!/usr/bin/env node
/**
 * Make the shipped stylesheet small without changing a single rule.
 *
 *   node packages/foundation-ui/scripts/ship-css.mjs           rewrite src/styles.min.css
 *   node packages/foundation-ui/scripts/ship-css.mjs --check   exit 1 if src/styles.min.css is stale
 *   node packages/foundation-ui/scripts/ship-css.mjs --report  print raw and gzip sizes only
 *
 * `src/styles.css` is written for readers: about a third of it is comments that explain why a
 * rule exists. Products download the `./styles.css` subpath, which needs none of that. The
 * subpath points at `dist/styles.min.css`, the output of this script. It is committed as
 * `src/styles.min.css` rather than produced in a post-build step, because the workspace build
 * (`tooling/workspace/build-all.mjs`, used by pack:all and every release) copies `src/` assets
 * without running package scripts, and a post-build step would silently not happen there.
 * This removes comments and collapses whitespace. Nothing else changes: no rule
 * is merged, reordered or rewritten, strings and `url()` are copied byte for byte, and whitespace
 * is only removed next to `{`, `}` and `;`, where CSS never treats it as significant. (A space
 * before `:` or inside a selector is a descendant combinator and is kept.)
 *
 * The budget in DESIGN_BRIEF §10 (48 KiB gzip for v1, 40 KiB target) is measured on this file.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIN = join(HERE, '..', 'src', 'styles.min.css');
const DIST_MIN = join(HERE, '..', 'dist', 'styles.min.css');
const SRC = join(HERE, '..', 'src', 'styles.css');

export function shipCss(css) {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? css.length : end + 2;
      if (out !== '' && !/[{};\s]$/.test(out)) out += ' ';
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch) j += css[j] === '\\' ? 2 : 1;
      out += css.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (/\s/.test(ch)) {
      while (i < css.length && /\s/.test(css[i])) i += 1;
      // Drop whitespace next to a brace or semicolon, or after a removed comment; keep it elsewhere.
      if (!/[{};]$/.test(out) && !/^[{};]/.test(css[i] ?? '') && !out.endsWith(' ') && out !== '') out += ' ';
      continue;
    }
    if ((ch === '{' || ch === '}' || ch === ';') && out.endsWith(' ')) out = out.slice(0, -1);
    // A declaration list's last semicolon is optional.
    if (ch === '}' && out.endsWith(';')) out = out.slice(0, -1);
    out += ch;
    i += 1;
  }
  return `${out.trim()}\n`;
}

const gz = (s) => gzipSync(s, { level: 9 }).length;
const main = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
const source = main ? readFileSync(SRC, 'utf8') : '';
const shipped = main ? shipCss(source) : '';
if (!main) {
  // imported for shipCss(); nothing to write
} else if (process.argv.includes('--report')) {
  console.log(`styles.css: source ${source.length} B (${gz(source)} B gzip), shipped ${shipped.length} B (${gz(shipped)} B gzip)`);
} else if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(MIN, 'utf8');
  } catch {
    // missing counts as stale
  }
  if (current !== shipped) {
    console.error('ship-css: src/styles.min.css is stale; run node packages/foundation-ui/scripts/ship-css.mjs');
    process.exit(1);
  }
  console.log('ship-css: styles.min.css up to date');
} else {
  writeFileSync(MIN, shipped);
  if (existsSync(dirname(DIST_MIN))) writeFileSync(DIST_MIN, shipped);
  console.log(`ok   styles.min.css: ${shipped.length} B, ${gz(shipped)} B gzip (source ${gz(source)} B gzip)`);
}
