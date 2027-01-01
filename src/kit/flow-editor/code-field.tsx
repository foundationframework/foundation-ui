// The code field: line numbers, colouring, Tab indents. The text is a plain textarea on top of its
// coloured copy, so selection, undo and screen readers work as in any text field.
import { useMemo, useRef, type KeyboardEvent, type ReactElement, type UIEvent } from 'react';

const WORDS =
  'await|break|case|catch|class|const|continue|default|delete|do|else|false|finally|for|function|if|in|instanceof|let|new|null|of|return|switch|this|throw|true|try|typeof|undefined|var|void|while';
const TOKEN = new RegExp(
  `(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|$))|("(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\\\\\n]|\\\\.)*'?|\`(?:[^\`\\\\]|\\\\.)*\`?)|\\b(${WORDS})\\b|\\b(\\d+(?:\\.\\d+)?)\\b`,
  'g',
);
const KINDS = ['comment', 'string', 'keyword', 'number'] as const;

/** The pieces of a source text and what each one is. */
export function highlight(source: string): readonly { readonly text: string; readonly kind?: string }[] {
  const out: { text: string; kind?: string }[] = [];
  let last = 0;
  for (const match of source.matchAll(TOKEN)) {
    if (match.index > last) out.push({ text: source.slice(last, match.index) });
    out.push({ text: match[0], kind: KINDS[match.slice(1).findIndex((group) => group !== undefined)] as string });
    last = match.index + match[0].length;
  }
  if (last < source.length) out.push({ text: source.slice(last) });
  return out;
}

export function CodeField({
  id,
  value,
  disabled,
  describedBy,
  onValue,
}: {
  readonly id: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly describedBy?: string | undefined;
  readonly onValue: (value: string) => void;
}): ReactElement {
  const painted = useRef<HTMLPreElement>(null);
  const numbers = useRef<HTMLDivElement>(null);
  const escaped = useRef(false);
  const pieces = useMemo(() => highlight(value), [value]);
  const lines = value.split('\n').length;

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Escape') {
      escaped.current = true;
      return;
    }
    const area = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = area;
    // Escape, then Tab, leaves the field: the keyboard is never trapped.
    if (event.key === 'Tab' && !event.shiftKey && !escaped.current && !disabled) {
      event.preventDefault();
      onValue(`${value.slice(0, start)}  ${value.slice(end)}`);
      requestAnimationFrame(() => area.setSelectionRange(start + 2, start + 2));
    } else if (event.key === 'Enter' && !disabled) {
      const line = value.slice(value.lastIndexOf('\n', start - 1) + 1, start);
      const indent = (/^\s*/.exec(line)?.[0] ?? '') + (/[{([]\s*$/.test(line) ? '  ' : '');
      if (indent === '') return;
      event.preventDefault();
      onValue(`${value.slice(0, start)}\n${indent}${value.slice(end)}`);
      requestAnimationFrame(() => area.setSelectionRange(start + 1 + indent.length, start + 1 + indent.length));
    }
    escaped.current = false;
  };
  const follow = (event: UIEvent<HTMLTextAreaElement>): void => {
    const { scrollTop, scrollLeft } = event.currentTarget;
    if (painted.current) {
      painted.current.scrollTop = scrollTop;
      painted.current.scrollLeft = scrollLeft;
    }
    if (numbers.current) numbers.current.scrollTop = scrollTop;
  };

  return (
    <div className="ok-fe-code" style={{ height: `${Math.min(22, Math.max(8, lines + 1)) * 20 + 16}px` }}>
      <div className="ok-fe-code__lines" ref={numbers} aria-hidden="true">
        {Array.from({ length: lines }, (_, index) => (
          <span key={index}>{index + 1}</span>
        ))}
      </div>
      <div className="ok-fe-code__area">
        <pre ref={painted} aria-hidden="true">
          {pieces.map((piece, index) => (
            <span key={index} data-token={piece.kind}>
              {piece.text}
            </span>
          ))}
          {'\n'}
        </pre>
        <textarea
          id={id}
          value={value}
          disabled={disabled}
          aria-describedby={describedBy}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          onChange={(event) => onValue(event.target.value)}
          onKeyDown={onKey}
          onScroll={follow}
        />
      </div>
    </div>
  );
}
