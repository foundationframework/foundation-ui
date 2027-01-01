// The Ottili kit — Markdown, read into a tree. Plain TypeScript, no React.
//
// The tree holds text, never HTML: what the renderer makes of it are React
// elements, so markup typed into a document stays visible text. A link keeps its
// address only for http, https, mailto and addresses within the product.

export type Inline =
  | { readonly type: 'text'; readonly text: string }
  | { readonly type: 'code'; readonly text: string }
  | { readonly type: 'strong'; readonly children: readonly Inline[] }
  | { readonly type: 'em'; readonly children: readonly Inline[] }
  | { readonly type: 'link'; readonly href: string; readonly children: readonly Inline[] };

export type Block =
  | {
      readonly type: 'heading';
      readonly level: 1 | 2 | 3 | 4 | 5 | 6;
      readonly children: readonly Inline[];
    }
  | { readonly type: 'paragraph'; readonly children: readonly Inline[] }
  | {
      readonly type: 'list';
      readonly ordered: boolean;
      readonly start: number;
      readonly items: readonly (readonly Inline[])[];
    }
  | { readonly type: 'quote'; readonly children: readonly Block[] }
  | { readonly type: 'code'; readonly language: string; readonly text: string }
  | { readonly type: 'rule' };

/** Quotes and emphasis nest only this deep, so hostile input cannot exhaust the stack. */
const DEPTH = 6;

/** An address a link may carry, or null. */
export function safeHref(href: string): string | null {
  // A browser drops tabs and newlines inside an address and reads a backslash as a slash.
  if (/[\u0000-\u0020\u007f\\]/.test(href)) return null;
  if (/^(https?:\/\/|mailto:)/i.test(href) || href.startsWith('#')) return href;
  return href.startsWith('/') && !href.startsWith('//') ? href : null;
}

export function parseInline(source: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let text = '';
  const flush = (): void => {
    if (text !== '') out.push({ type: 'text', text });
    text = '';
  };
  // A closing mark that was looked for and not found is not looked for again: one pass stays linear.
  const missing = new Set<string>();
  const closing = (mark: string, from: number): number => {
    if (missing.has(mark)) return -1;
    const at = source.indexOf(mark, from);
    if (at === -1) missing.add(mark);
    return at;
  };
  let i = 0;
  while (i < source.length) {
    const ch = source[i]!;
    if (ch === '\\' && /[\\`*_[\]()#>~.!+-]/.test(source[i + 1] ?? '')) {
      text += source[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const end = closing('`', i + 1);
      if (end > i + 1) {
        flush();
        out.push({ type: 'code', text: source.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }
    if (
      (ch === '*' || ch === '_') &&
      depth < DEPTH &&
      !(ch === '_' && /[\p{L}\p{N}]/u.test(source[i - 1] ?? ''))
    ) {
      const mark = source[i + 1] === ch ? ch + ch : ch;
      const end = closing(mark, i + mark.length + 1);
      if (
        end !== -1 &&
        !/\s/.test(source[i + mark.length] ?? ' ') &&
        !/\s/.test(source[end - 1]!)
      ) {
        flush();
        out.push({
          type: mark.length === 2 ? 'strong' : 'em',
          children: parseInline(source.slice(i + mark.length, end), depth + 1),
        });
        i = end + mark.length;
        continue;
      }
    }
    if (ch === '[' && depth < DEPTH) {
      const middle = closing('](', i + 1);
      const end = middle === -1 ? -1 : closing(')', middle + 2);
      if (end !== -1 && !source.slice(i + 1, middle).includes('[')) {
        const href = safeHref(source.slice(middle + 2, end));
        if (href !== null) {
          flush();
          out.push({
            type: 'link',
            href,
            children: parseInline(source.slice(i + 1, middle), depth + 1),
          });
          i = end + 1;
          continue;
        }
      }
    }
    text += ch;
    i += 1;
  }
  flush();
  return out;
}

const HEADING = /^(#{1,6})[ \t]+(.*)$/;
const BULLET = /^[ \t]{0,3}[-*+][ \t]+(.*)$/;
const NUMBER = /^[ \t]{0,3}(\d{1,9})[.)][ \t]+(.*)$/;
const QUOTE = /^[ \t]{0,3}>[ \t]?(.*)$/;
const FENCE = /^[ \t]{0,3}```[ \t]*([\w+-]*)[ \t]*$/;
const RULE = /^[ \t]{0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;

const startsBlock = (line: string): boolean =>
  [HEADING, BULLET, NUMBER, QUOTE, FENCE, RULE].some((pattern) => pattern.test(line));

export function parseMarkdown(source: string, depth = 0): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    let match: RegExpExecArray | null;
    if (line.trim() === '') {
      i += 1;
    } else if ((match = FENCE.exec(line)) !== null) {
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !/^[ \t]{0,3}```[ \t]*$/.test(lines[i]!)) body.push(lines[i++]!);
      i += 1;
      out.push({ type: 'code', language: match[1]!, text: body.join('\n') });
    } else if ((match = HEADING.exec(line)) !== null) {
      out.push({
        type: 'heading',
        level: match[1]!.length as 1,
        children: parseInline(match[2]!.trim()),
      });
      i += 1;
    } else if (RULE.test(line)) {
      out.push({ type: 'rule' });
      i += 1;
    } else if (QUOTE.test(line) && depth < DEPTH) {
      const body: string[] = [];
      while (i < lines.length && (match = QUOTE.exec(lines[i]!)) !== null) {
        body.push(match[1]!);
        i += 1;
      }
      out.push({ type: 'quote', children: parseMarkdown(body.join('\n'), depth + 1) });
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const ordered = !BULLET.test(line);
      const pattern = ordered ? NUMBER : BULLET;
      const start = ordered ? Number(NUMBER.exec(line)![1]) : 1;
      const items: string[] = [];
      while (i < lines.length) {
        const item = pattern.exec(lines[i]!);
        if (item !== null) items.push(item[ordered ? 2 : 1]!);
        // An indented line continues the item above it.
        else if (items.length > 0 && /^[ \t]{2,}\S/.test(lines[i]!))
          items[items.length - 1] += ` ${lines[i]!.trim()}`;
        else break;
        i += 1;
      }
      out.push({ type: 'list', ordered, start, items: items.map((item) => parseInline(item)) });
    } else {
      const body = [line.trim()];
      i += 1;
      while (i < lines.length && lines[i]!.trim() !== '' && !startsBlock(lines[i]!))
        body.push(lines[i++]!.trim());
      out.push({ type: 'paragraph', children: parseInline(body.join(' ')) });
    }
  }
  return out;
}
