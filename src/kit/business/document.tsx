// The Ottili kit — Business: a document as it leaves the house, a quote, an invoice, a reminder. The
// sheet is A4 paper, always light, in the language of its reader. The preview shows it to scale and
// prints nothing but the sheet. Every text and every number comes from the product: the sheet
// calculates nothing.
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';

import { Button, cx, Drawer, ErrorState, Skeleton } from '../components.js';
import { word } from './labels.js';
import type { Language } from './words.js';

type Maybe<T> = T | undefined;

export interface SheetFact {
  readonly label: string;
  readonly value: string;
  /** The amount to pay, the total. */
  readonly strong?: Maybe<boolean>;
}
export interface SheetColumn {
  readonly id: string;
  readonly header: string;
  readonly numeric?: Maybe<boolean>;
}
export interface SheetRow {
  readonly id: string;
  readonly cells: Readonly<Record<string, string>>;
  /** A second, quieter line under the first text: when it was delivered, an article number. */
  readonly note?: Maybe<string | null>;
}

export interface DocumentSheetProps {
  readonly language: Language;
  /** "Rechnung RE-2026-0012" */
  readonly title: string;
  readonly sender: { readonly name: string; readonly lines: readonly string[] };
  readonly recipient: readonly string[];
  /** Number, date, customer number: what identifies the document. */
  readonly facts: readonly SheetFact[];
  readonly intro?: Maybe<string | null>;
  /** The first column that is not numeric is the one that takes the space. */
  readonly columns?: Maybe<readonly SheetColumn[]>;
  readonly rows?: Maybe<readonly SheetRow[]>;
  readonly totals?: Maybe<readonly SheetFact[]>;
  /** Terms, thanks, notes: one paragraph each. */
  readonly closing?: Maybe<readonly string[]>;
  /** Blocks beside each other at the end: company, contact, bank. */
  readonly footer?: Maybe<readonly (readonly string[])[]>;
  /** Across the sheet, for a document that is not valid yet: "Entwurf". */
  readonly mark?: Maybe<string | null>;
}

const Lines = ({ lines }: { readonly lines: readonly string[] }): ReactElement => (
  <>{lines.map((line, index) => <span key={index}>{line}</span>)}</>
);

export function DocumentSheet({ language, title, sender, recipient, facts, intro, columns = [], rows = [], totals = [], closing = [], footer = [], mark }: DocumentSheetProps): ReactElement {
  const main = columns.find((column) => column.numeric !== true)?.id;
  const blocks = footer.filter((block) => block.length > 0);
  return (
    <article className="ok-paper" lang={language} aria-label={title}>
      {mark === undefined || mark === null ? null : <p className="ok-paper__mark">{mark}</p>}
      <header className="ok-paper__from">
        <strong>{sender.name}</strong>
        <Lines lines={sender.lines} />
      </header>
      <div className="ok-paper__top">
        <address className="ok-paper__to">
          <small>{[sender.name, ...sender.lines].filter(Boolean).join(' · ')}</small>
          <Lines lines={recipient} />
        </address>
        <dl className="ok-paper__facts">
          {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
      </div>
      <h1 className="ok-paper__title">{title}</h1>
      {intro ? <p className="ok-paper__text">{intro}</p> : null}
      {columns.length === 0 ? null : (
        <table className="ok-paper__lines">
          <thead>
            <tr>{columns.map((column) => <th key={column.id} scope="col" className={cx(column.numeric && 'is-numeric', column.id === main && 'is-main')}>{column.header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                {columns.map((column) => (
                  <td key={column.id} className={cx(column.numeric && 'is-numeric', column.id === main && 'is-main')}>
                    {row.cells[column.id] ?? ''}
                    {column.id === main && row.note ? <small>{row.note}</small> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {totals.length === 0 ? null : (
        <dl className="ok-paper__totals">
          {totals.map((total) => <div key={total.label} className={cx(total.strong && 'is-strong')}><dt>{total.label}</dt><dd>{total.value}</dd></div>)}
        </dl>
      )}
      {closing.map((text, index) => <p key={index} className="ok-paper__text">{text}</p>)}
      {blocks.length === 0 ? null : <footer className="ok-paper__foot">{blocks.map((block, index) => <div key={index}><Lines lines={block} /></div>)}</footer>}
    </article>
  );
}

/** A4 at 96 dots per inch, as the browser lays it out. */
const PAPER = 794;

/** The sheet as wide as there is room, never larger than paper; on a phone it can be read at full size. */
function Scaled({ children }: { readonly children: ReactNode }): ReactElement {
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(PAPER);
  const [actual, setActual] = useState(false);
  useLayoutEffect(() => {
    const node = frame.current;
    if (node === null) return undefined;
    const measure = (): void => setRoom(node.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const fit = Math.min(1, room / PAPER);
  return (
    <div className="ok-preview__stage">
      {fit > 0.75 ? null : (
        <div className="ok-preview__tools">
          <Button size="sm" aria-pressed={actual} onClick={() => setActual(!actual)}>{word(actual ? 'fitWidth' : 'actualSize')}</Button>
        </div>
      )}
      <div ref={frame} className="ok-preview__frame" tabIndex={actual ? 0 : undefined} role={actual ? 'group' : undefined}>
        <div style={{ zoom: actual ? 1 : fit }} className="ok-preview__zoom">{children}</div>
      </div>
    </div>
  );
}

export interface DocumentPreviewProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly subtitle?: Maybe<string>;
  /** The name a browser proposes when the document is saved as a file. */
  readonly fileName: string;
  /** A `DocumentSheet`; leave it out while it loads. */
  readonly children?: ReactNode;
  readonly error?: Maybe<string | null>;
  readonly onRetry?: Maybe<() => void>;
  /** What the person should know before it goes out. Never printed. */
  readonly notice?: Maybe<ReactNode>;
  readonly actions?: Maybe<ReactNode>;
}

/** The document in a drawer, with one button that prints it or saves it as a PDF. */
export function DocumentPreview({ open, onClose, title, subtitle, fileName, children, error, onRetry, notice, actions }: DocumentPreviewProps): ReactElement {
  const ready = children !== undefined && children !== null && !error;
  // The browser names the file after the page, also when it is printed from its own menu.
  useEffect(() => {
    if (!open || !ready) return undefined;
    const before = document.title;
    document.title = fileName;
    return () => { document.title = before; };
  }, [open, ready, fileName]);
  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="lg"
      title={title}
      subtitle={subtitle}
      footer={<>{actions}<Button variant="primary" disabled={!ready} onClick={() => window.print()}>{word('printStep')}</Button></>}
    >
      <div className="ok-preview">
        {ready && notice ? <div className="ok-preview__notice">{notice}</div> : null}
        {error ? <ErrorState message={error} onRetry={onRetry} /> : ready ? <Scaled>{children}</Scaled> : <Skeleton height={480} />}
      </div>
    </Drawer>
  );
}
