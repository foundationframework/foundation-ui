// The Ottili kit — showing and writing text: Markdown, its editor, and what
// changed between two versions.
import { Fragment, useMemo, useState, type ReactElement, type ReactNode } from 'react';

import { Button, Segmented, Textarea, cx } from './components.js';
import { label } from './core.js';
import { diffLines, foldDiff, type DiffLine } from './diff.js';
import { parseMarkdown, type Block, type Inline } from './markdown.js';

function inline(nodes: readonly Inline[]): ReactNode {
  return nodes.map((node, i) => {
    if (node.type === 'text') return <Fragment key={i}>{node.text}</Fragment>;
    if (node.type === 'code') return <code key={i}>{node.text}</code>;
    if (node.type === 'strong') return <strong key={i}>{inline(node.children)}</strong>;
    if (node.type === 'em') return <em key={i}>{inline(node.children)}</em>;
    const external = /^https?:/i.test(node.href);
    return (
      <a
        key={i}
        href={node.href}
        {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
      >
        {inline(node.children)}
      </a>
    );
  });
}

function blocks(nodes: readonly Block[], shift: number): ReactNode {
  return nodes.map((node, i) => {
    if (node.type === 'heading') {
      const Tag = `h${Math.min(6, node.level + shift)}` as 'h2';
      return (
        <Tag key={i} data-level={node.level}>
          {inline(node.children)}
        </Tag>
      );
    }
    if (node.type === 'paragraph') return <p key={i}>{inline(node.children)}</p>;
    if (node.type === 'quote')
      return <blockquote key={i}>{blocks(node.children, shift)}</blockquote>;
    if (node.type === 'rule') return <hr key={i} />;
    if (node.type === 'code') {
      return (
        <pre key={i} tabIndex={0}>
          <code data-language={node.language === '' ? undefined : node.language}>{node.text}</code>
        </pre>
      );
    }
    const Tag = node.ordered ? 'ol' : 'ul';
    return (
      <Tag key={i} {...(node.ordered && node.start !== 1 ? { start: node.start } : {})}>
        {node.items.map((item, k) => (
          <li key={k}>{inline(item)}</li>
        ))}
      </Tag>
    );
  });
}

/**
 * Markdown as elements. No HTML is ever injected.
 *
 * `headingLevel` is the level a `#` takes on the page (2 by default: the page
 * already has its `h1`).
 */
export function Markdown({
  source,
  headingLevel = 2,
  className,
}: {
  readonly source: string;
  readonly headingLevel?: 1 | 2 | 3 | 4;
  readonly className?: string | undefined;
}): ReactElement {
  return (
    <div className={cx('ok-md', className)}>{blocks(parseMarkdown(source), headingLevel - 1)}</div>
  );
}

/** Write Markdown beside its preview; below tablet width one of the two shows at a time. */
export function MarkdownEditor({
  value,
  onChange,
  label: text,
  id,
  rows = 14,
  disabled,
  placeholder,
}: {
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly label: string;
  readonly id?: string | undefined;
  readonly rows?: number;
  readonly disabled?: boolean | undefined;
  readonly placeholder?: string | undefined;
}): ReactElement {
  const [view, setView] = useState('write');
  return (
    <div className="ok-md-editor" data-view={view}>
      <div className="ok-md-editor__switch">
        <Segmented
          size="sm"
          label={text}
          value={view}
          onChange={setView}
          options={[
            { value: 'write', label: label('write') },
            { value: 'preview', label: label('preview') },
          ]}
        />
      </div>
      <div className="ok-md-editor__panes">
        <Textarea
          id={id}
          className="ok-md-editor__input"
          mono
          rows={rows}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={text}
          onChange={(event) => onChange(event.target.value)}
        />
        <div
          className="ok-md-editor__preview"
          role="region"
          aria-label={label('preview')}
          tabIndex={0}
        >
          <Markdown source={value} headingLevel={3} />
        </div>
      </div>
    </div>
  );
}

function DiffRow({ line }: { readonly line: DiffLine }): ReactElement {
  const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : '';
  return (
    <div className="ok-diff__row" data-kind={line.kind}>
      {/* The sign carries the meaning for eyes, the word for screen readers: colour is never alone. */}
      <span className="ok-diff__sign" aria-hidden="true">
        {sign}
      </span>
      <span className="ok-diff__text">
        {line.kind === 'same' ? null : (
          <span className="ok-visually-hidden">
            {label(line.kind === 'add' ? 'diffAdded' : 'diffRemoved')}:{' '}
          </span>
        )}
        {line.words === undefined
          ? line.text
          : line.words.map((part, i) =>
              part.kind === 'same' ? (
                <Fragment key={i}>{part.text}</Fragment>
              ) : part.kind === 'add' ? (
                <ins key={i}>{part.text}</ins>
              ) : (
                <del key={i}>{part.text}</del>
              ),
            )}
      </span>
    </div>
  );
}

/** What changed between two texts, with the unchanged stretches folded away. */
export function DiffView({
  before,
  after,
  label: text,
  context = 3,
}: {
  readonly before: string;
  readonly after: string;
  readonly label: string;
  /** Unchanged lines kept around each change. */
  readonly context?: number;
}): ReactElement {
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const lines = useMemo(() => diffLines(before, after), [before, after]);
  if (!lines.some((line) => line.kind !== 'same'))
    return <p className="ok-diff__none">{label('diffNone')}</p>;
  return (
    <div className="ok-diff" role="region" aria-label={text} tabIndex={0}>
      {foldDiff(lines, context).map((entry, i) => {
        if (entry.kind !== 'fold') return <DiffRow key={i} line={entry} />;
        if (open.has(i))
          return (
            <Fragment key={i}>
              {entry.lines.map((line, k) => (
                <DiffRow key={k} line={line} />
              ))}
            </Fragment>
          );
        return (
          <div key={i} className="ok-diff__fold">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setOpen((now) => new Set([...now, i]))}
            >
              {label('diffFolded', { count: entry.lines.length })}
            </Button>
          </div>
        );
      })}
    </div>
  );
}
