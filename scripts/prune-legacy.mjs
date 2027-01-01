#!/usr/bin/env node
/**
 * Remove pre-v1 declarations that Ottili Standard provably overrides.
 *
 *   node packages/foundation-ui/scripts/prune-legacy.mjs --dry   report what would go
 *   node packages/foundation-ui/scripts/prune-legacy.mjs         rewrite src/styles.css
 *
 * `foundation.components.standard` is a later cascade layer than `foundation.components.legacy`,
 * so for normal (non-!important) declarations a standard rule wins over a legacy rule whenever
 * both match the same element. A legacy declaration is therefore dead when the standard layer has
 * a rule with the *same selector* that sets the *same property* (or a shorthand that resets it),
 * either unconditionally or inside the same at-rule context. Only those are removed:
 *
 *   - `!important` declarations are kept: an important declaration in an earlier layer beats a
 *     normal one in a later layer, so overriding it is not proof.
 *   - A rule with a selector list is pruned per declaration only when every selector in the list
 *     is overridden for that property.
 *   - The shell section (`ottili:shell:begin/end`) is left alone; tests read it as the shell's
 *     structural contract.
 *   - Class hooks never disappear: if a rule loses every declaration it is removed, but the
 *     standard rule with the same selector still exists by construction.
 *
 * The proof that nothing visible changed is computed style, not this reasoning:
 * `tooling/foundation-gallery/computed-styles.mjs` dumps every element's computed style in every
 * gallery story and appearance before and after; the two dumps must be identical.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const STYLES = join(HERE, '..', 'src', 'styles.css');
const css = readFileSync(STYLES, 'utf8');

/** Parse a block of CSS into nodes with source offsets. Handles comments, strings, nesting. */
function parse(text, start, end) {
  const nodes = [];
  let i = start;
  let preludeStart = i;
  while (i < end) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      i = close + 2;
      if (text.slice(preludeStart, i).trim().startsWith('/*')) preludeStart = i;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < end && text[j] !== ch) j += text[j] === '\\' ? 2 : 1;
      i = j + 1;
      continue;
    }
    if (ch === ';' && text.slice(preludeStart, i).trim().startsWith('@')) {
      // @import / @layer statement
      i += 1;
      preludeStart = i;
      continue;
    }
    if (ch === '{') {
      const prelude = text.slice(preludeStart, i).replace(/\/\*[\s\S]*?\*\//g, '').trim();
      // find the matching brace
      let depth = 1;
      let j = i + 1;
      while (j < end && depth > 0) {
        const c = text[j];
        if (c === '/' && text[j + 1] === '*') { j = text.indexOf('*/', j + 2) + 2; continue; }
        if (c === '"' || c === "'") { let k = j + 1; while (k < end && text[k] !== c) k += text[k] === '\\' ? 2 : 1; j = k + 1; continue; }
        if (c === '{') depth += 1;
        else if (c === '}') depth -= 1;
        j += 1;
      }
      const bodyStart = i + 1;
      const bodyEnd = j - 1;
      const node = { prelude, start: preludeStart, bodyStart, bodyEnd, end: j };
      if (prelude.startsWith('@') && !/^@(font-face|page)\b/.test(prelude)) {
        node.children = /^@keyframes|^@-webkit-keyframes/.test(prelude) ? [] : parse(text, bodyStart, bodyEnd);
        node.atrule = true;
      }
      nodes.push(node);
      i = j;
      preludeStart = i;
      continue;
    }
    i += 1;
  }
  return nodes;
}

/** Split on commas that are not inside parentheses or brackets. */
function splitTop(text, sep) {
  const out = [];
  let depth = 0;
  let cur = '';
  let quote = null;
  for (const ch of text) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === sep && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim() !== '') out.push(cur);
  return out;
}

const normSelector = (s) => s.replace(/\s+/g, ' ').replace(/"/g, "'").replace(/\s*([>+~])\s*/g, ' $1 ').trim();

function declarations(body) {
  return splitTop(body.replace(/\/\*[\s\S]*?\*\//g, ''), ';')
    .map((d) => d.trim())
    .filter((d) => d.includes(':'))
    .map((d) => {
      const at = d.indexOf(':');
      const prop = d.slice(0, at).trim().toLowerCase();
      const value = d.slice(at + 1).trim();
      return { prop, important: /!\s*important\s*$/i.test(value), raw: d };
    });
}

/** Does a standard declaration of `std` reset the legacy property `leg`? */
const SHORTHANDS = {
  padding: /^padding-/,
  margin: /^margin-/,
  border: /^border-(width|style|color|top|right|bottom|left|block|inline)(-|$)/,
  'border-color': /^border-(top|right|bottom|left|block|inline)(-start|-end)?-color$/,
  'border-width': /^border-(top|right|bottom|left|block|inline)(-start|-end)?-width$/,
  'border-style': /^border-(top|right|bottom|left|block|inline)(-start|-end)?-style$/,
  'border-radius': /^border-(start|end)-(start|end)-radius$|^border-(top|bottom)-(left|right)-radius$/,
  background: /^background-/,
  font: /^font-(family|size|weight|style|variant|stretch)$|^line-height$/,
  inset: /^inset-|^(top|right|bottom|left)$/,
  outline: /^outline-(width|style|color)$/,
  overflow: /^overflow-(x|y|inline|block)$/,
  transition: /^transition-/,
  animation: /^animation-/,
  flex: /^flex-(grow|shrink|basis)$/,
  'flex-flow': /^flex-(direction|wrap)$/,
  gap: /^(row|column)-gap$/,
  'grid-template': /^grid-template-(rows|columns|areas)$/,
  'list-style': /^list-style-/,
  'text-decoration': /^text-decoration-/,
  'place-items': /^(align|justify)-items$/,
  'place-content': /^(align|justify)-content$/,
  'padding-inline': /^padding-inline-(start|end)$/,
  'padding-block': /^padding-block-(start|end)$/,
  'margin-inline': /^margin-inline-(start|end)$/,
  'margin-block': /^margin-block-(start|end)$/,
  'inset-inline': /^inset-inline-(start|end)$/,
  'inset-block': /^inset-block-(start|end)$/,
  'border-inline': /^border-inline-(width|style|color)$/,
  'border-block': /^border-block-(width|style|color)$/,
};
const covers = (std, leg) => std === leg || (SHORTHANDS[std]?.test(leg) ?? false);

const legacyStart = css.indexOf('@layer foundation.components.legacy {');
const standardStart = css.indexOf('@layer foundation.components.standard {');
const legacyBodyStart = css.indexOf('{', legacyStart) + 1;
const legacyNodes = parse(css, legacyBodyStart, standardStart);
const standardBodyStart = css.indexOf('{', standardStart) + 1;
const standardEnd = css.indexOf('@layer foundation.utilities');
const standardNodes = parse(css, standardBodyStart, standardEnd);

/** context key -> selector -> Set(prop) for standard non-important declarations. */
const std = new Map();
function indexStandard(nodes, context) {
  for (const node of nodes) {
    if (node.atrule) { indexStandard(node.children ?? [], context ? `${context}|${node.prelude}` : node.prelude); continue; }
    const props = declarations(css.slice(node.bodyStart, node.bodyEnd)).filter((d) => !d.important).map((d) => d.prop);
    for (const sel of splitTop(node.prelude, ',')) {
      const key = `${context}::${normSelector(sel)}`;
      if (!std.has(key)) std.set(key, new Set());
      for (const p of props) std.get(key).add(p);
    }
  }
}
indexStandard(standardNodes, '');

const overridden = (context, selector, prop) => {
  for (const ctx of context === '' ? [''] : ['', context]) {
    const set = std.get(`${ctx}::${normSelector(selector)}`);
    if (set && [...set].some((s) => covers(s, prop))) return true;
  }
  return false;
};

const shellStart = css.indexOf('/* ottili:shell:begin');
const shellEnd = css.indexOf('/* ottili:shell:end */');
const edits = []; // { start, end, replacement }
let removedDecls = 0;
let removedRules = 0;
function prune(nodes, context) {
  for (const node of nodes) {
    if (node.start >= shellStart && node.end <= shellEnd) continue;
    if (node.atrule) { prune(node.children ?? [], context ? `${context}|${node.prelude}` : node.prelude); continue; }
    if (node.prelude.startsWith('@')) continue;
    const selectors = splitTop(node.prelude, ',');
    const decls = declarations(css.slice(node.bodyStart, node.bodyEnd));
    if (decls.length === 0) continue;
    // A property declared twice in one rule (a fallback pair) is kept whole.
    const counts = decls.reduce((m, d) => m.set(d.prop, (m.get(d.prop) ?? 0) + 1), new Map());
    const keep = decls.filter((d) => d.important || counts.get(d.prop) > 1 || !selectors.every((s) => overridden(context, s, d.prop)));
    if (keep.length === decls.length) continue;
    removedDecls += decls.length - keep.length;
    if (keep.length === 0) {
      removedRules += 1;
      edits.push({ start: node.start, end: node.end, replacement: '' });
    } else {
      const indent = '  ';
      edits.push({ start: node.bodyStart, end: node.bodyEnd, replacement: `\n${keep.map((d) => `${indent}${d.raw};`).join('\n')}\n` });
    }
  }
}
prune(legacyNodes, '');

let next = css;
for (const edit of edits.sort((a, b) => b.start - a.start)) {
  next = next.slice(0, edit.start) + edit.replacement + next.slice(edit.end);
}
// Drop at-rule blocks the pruning emptied, and the blank lines it left.
for (let pass = 0; pass < 3; pass += 1) next = next.replace(/\n[ \t]*@(media|container|supports)[^{]*\{\s*\}/g, '');
next = next.replace(/\n{3,}/g, '\n\n');

console.log(`legacy declarations removed: ${removedDecls}, rules removed: ${removedRules}, bytes ${css.length} -> ${next.length}`);
if (!process.argv.includes('--dry')) writeFileSync(STYLES, next);
