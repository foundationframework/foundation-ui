// The Ottili kit — what changed between two texts: by line, and by word inside a
// changed line. Plain TypeScript, no React.

export type DiffKind = 'same' | 'add' | 'del';

export interface DiffPart {
  readonly kind: DiffKind;
  readonly text: string;
}

export interface DiffLine {
  readonly kind: DiffKind;
  readonly text: string;
  /** On a line that was rewritten: which words differ from its counterpart. */
  readonly words?: readonly DiffPart[] | undefined;
}

/** Unchanged lines hidden between two changes. */
export interface DiffFold {
  readonly kind: 'fold';
  readonly lines: readonly DiffLine[];
}

/** The most comparisons one call makes (about 8 MB of table); beyond it, the middle is replaced whole. */
const BUDGET = 4_000_000;

/** The longest common subsequence of two token lists, as an edit script. */
function script(a: readonly string[], b: readonly string[]): DiffPart[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  )
    tail += 1;
  const left = a.slice(head, a.length - tail);
  const right = b.slice(head, b.length - tail);
  const same = (text: string): DiffPart => ({ kind: 'same', text });
  const middle: DiffPart[] = [];
  if (left.length * right.length > BUDGET) {
    for (const text of left) middle.push({ kind: 'del', text });
    for (const text of right) middle.push({ kind: 'add', text });
  } else {
    const width = right.length + 1;
    const table = new Uint32Array((left.length + 1) * width);
    for (let i = left.length - 1; i >= 0; i -= 1) {
      for (let j = right.length - 1; j >= 0; j -= 1) {
        table[i * width + j] =
          left[i] === right[j]
            ? table[(i + 1) * width + j + 1]! + 1
            : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < left.length || j < right.length) {
      if (i < left.length && j < right.length && left[i] === right[j]) {
        middle.push(same(left[i]!));
        i += 1;
        j += 1;
      } else if (
        i < left.length &&
        (j >= right.length || table[(i + 1) * width + j]! >= table[i * width + j + 1]!)
      ) {
        middle.push({ kind: 'del', text: left[i]! });
        i += 1;
      } else {
        middle.push({ kind: 'add', text: right[j]! });
        j += 1;
      }
    }
  }
  return [...a.slice(0, head).map(same), ...middle, ...a.slice(a.length - tail).map(same)];
}

const words = (line: string): string[] =>
  line.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]+/gu) ?? [];

const join = (parts: readonly DiffPart[]): DiffPart[] => {
  const out: DiffPart[] = [];
  for (const part of parts) {
    const last = out[out.length - 1];
    if (last !== undefined && last.kind === part.kind)
      out[out.length - 1] = { kind: part.kind, text: last.text + part.text };
    else out.push(part);
  }
  return out;
};

/** Line by line; removed and added lines that pair up also say which words changed. */
export function diffLines(before: string, after: string): DiffLine[] {
  const split = (text: string): string[] =>
    text === '' ? [] : text.replace(/\r\n?/g, '\n').split('\n');
  const lines: DiffLine[] = script(split(before), split(after));
  let at = 0;
  while (at < lines.length) {
    if (lines[at]!.kind === 'same') {
      at += 1;
      continue;
    }
    let end = at;
    while (end < lines.length && lines[end]!.kind !== 'same') end += 1;
    const removed: number[] = [];
    const added: number[] = [];
    for (let i = at; i < end; i += 1) (lines[i]!.kind === 'del' ? removed : added).push(i);
    for (let k = 0; k < Math.min(removed.length, added.length); k += 1) {
      const old = lines[removed[k]!]!;
      const now = lines[added[k]!]!;
      const parts = script(words(old.text), words(now.text));
      // Two lines that share no word are a replacement, not an edit: marking every word says nothing.
      if (!parts.some((part) => part.kind === 'same' && part.text.trim() !== '')) continue;
      lines[removed[k]!] = { ...old, words: join(parts.filter((part) => part.kind !== 'add')) };
      lines[added[k]!] = { ...now, words: join(parts.filter((part) => part.kind !== 'del')) };
    }
    at = end;
  }
  return lines;
}

/** Keep `context` unchanged lines around each change and fold the rest. */
export function foldDiff(lines: readonly DiffLine[], context = 3): (DiffLine | DiffFold)[] {
  const keep = lines.map((line) => line.kind !== 'same');
  lines.forEach((line, i) => {
    if (line.kind === 'same') return;
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j += 1)
      keep[j] = true;
  });
  const out: (DiffLine | DiffFold)[] = [];
  let hidden: DiffLine[] = [];
  const flush = (): void => {
    // Folding one line saves nothing: the fold is as tall as the line.
    if (hidden.length === 1) out.push(hidden[0]!);
    else if (hidden.length > 1) out.push({ kind: 'fold', lines: hidden });
    hidden = [];
  };
  lines.forEach((line, i) => {
    if (!keep[i]) return void hidden.push(line);
    flush();
    out.push(line);
  });
  flush();
  return out;
}
