// The Ottili kit — layout primitives. The frame (`AppFrame`) is the shell; these are what a page is
// made of inside it: stacks and rows with a spacing from the scale, a responsive grid, a split view,
// and the four page layouts the products repeat — list/detail, record, settings and dashboard.
//
// A layout knows spacing and arrangement, nothing about data. The gaps are the scale's steps
// (`--ottili-kit-space-*`), so a product never writes a pixel to place a thing.
import { useEffect, useRef, type CSSProperties, type ReactElement, type ReactNode } from 'react';

import { Link } from './core.js';
import { Icon, cx, keepInView } from './components.js';

type Maybe<T> = T | undefined;

/** A step of the spacing scale (see `kit-tokens.css`). */
export type Space = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

const gap = (step: Space): string => `var(--ottili-kit-space-${step})`;

/** Children one under the other. */
export function Stack({ space = 6, children, className, as: Tag = 'div' }: {
  readonly space?: Space;
  readonly children: ReactNode;
  readonly className?: Maybe<string>;
  readonly as?: 'div' | 'section' | 'ul' | 'ol';
}): ReactElement {
  return (
    <Tag className={cx('ok-stack', className)} style={{ gap: gap(space) }}>
      {children}
    </Tag>
  );
}

/** Children side by side, wrapping when there is no room. */
export function Inline({ space = 4, children, align = 'center', justify, nowrap, className }: {
  readonly space?: Space;
  readonly children: ReactNode;
  readonly align?: 'start' | 'center' | 'end' | 'baseline';
  readonly justify?: Maybe<'start' | 'between' | 'end'>;
  readonly nowrap?: Maybe<boolean>;
  readonly className?: Maybe<string>;
}): ReactElement {
  const style: CSSProperties = {
    gap: gap(space),
    alignItems: align === 'start' ? 'flex-start' : align === 'end' ? 'flex-end' : align,
    ...(justify !== undefined ? { justifyContent: justify === 'between' ? 'space-between' : justify === 'end' ? 'flex-end' : 'flex-start' } : {}),
    ...(nowrap === true ? { flexWrap: 'nowrap' } : {}),
  };
  return (
    <div className={cx('ok-row', className)} style={style}>
      {children}
    </div>
  );
}

/**
 * A responsive grid. `min` is the narrowest a cell may be; the grid fits as many columns as the
 * width allows (`auto-fill`), so a dashboard of KPIs is four wide on a desktop and one on a phone
 * without a media query in the product.
 */
export function Grid({ min = 220, space = 6, children, className, columns }: {
  readonly min?: number;
  readonly space?: Space;
  readonly children: ReactNode;
  readonly className?: Maybe<string>;
  /** A fixed number of columns from tablet width up (one column below). */
  readonly columns?: Maybe<2 | 3 | 4>;
}): ReactElement {
  const style: CSSProperties = columns !== undefined ? { gap: gap(space) } : { gap: gap(space), gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, 100%), 1fr))` };
  return (
    <div className={cx('ok-grid', columns !== undefined && `ok-grid--${columns}`, className)} style={style}>
      {children}
    </div>
  );
}

/**
 * A list's controls on one line that wraps: search and filters at the start,
 * actions (`end`) at the end.
 */
export function Toolbar({ children, end, label: text }: { readonly children?: ReactNode; readonly end?: ReactNode; readonly label: string }): ReactElement {
  return (
    <div className="ok-toolbar" role="group" aria-label={text}>
      {children}
      {end === undefined ? null : <div className="ok-toolbar__end">{end}</div>}
    </div>
  );
}

/** Two panes: a main one and a side one (a list and its detail, a form and its preview). */
export function SplitView({ main, side, sideWidth = 360, sideFirst, className }: {
  readonly main: ReactNode;
  readonly side: ReactNode;
  readonly sideWidth?: number;
  readonly sideFirst?: Maybe<boolean>;
  readonly className?: Maybe<string>;
}): ReactElement {
  return (
    <div className={cx('ok-split', sideFirst === true && 'ok-split--side-first', className)} style={{ '--ottili-kit-split-side': `${sideWidth}px` } as CSSProperties}>
      <div className="ok-split__main">{main}</div>
      <aside className="ok-split__side">{side}</aside>
    </div>
  );
}

/** A titled part of a page without the frame of a card. */
export function Section({ title, subtitle, actions, children, id }: {
  readonly title: ReactNode;
  readonly subtitle?: Maybe<ReactNode>;
  readonly actions?: Maybe<ReactNode>;
  readonly children: ReactNode;
  readonly id?: Maybe<string>;
}): ReactElement {
  return (
    <section className="ok-section" id={id} aria-label={typeof title === 'string' ? title : undefined}>
      <div className="ok-section__head">
        <div className="ok-grow">
          <h2 className="ok-section-title">{title}</h2>
          {subtitle !== undefined ? <p className="ok-section-sub">{subtitle}</p> : null}
        </div>
        {actions !== undefined ? <div className="ok-row">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

/**
 * The record layout (PB §25.3): a header, the key facts, the body, and a side with the timeline,
 * related records and attachments. Every record screen of every product has this shape, so a person
 * who learnt one record learnt them all.
 */
export function RecordLayout({ header, facts, wide, children, side, panel }: {
  readonly header: ReactNode;
  /** Usually a `KeyValues`. */
  readonly facts?: Maybe<ReactNode>;
  /** What needs the whole width, above the body and the side: the lines of a document. */
  readonly wide?: Maybe<ReactNode>;
  readonly children: ReactNode;
  /** Timeline, related records, attachments. */
  readonly side?: Maybe<ReactNode>;
  /** Set when the header has tabs: what stands below them is the panel of the chosen one. */
  readonly panel?: Maybe<{ readonly id: string; readonly labelledBy: string }>;
}): ReactElement {
  const body = (
    <>
      {wide !== undefined ? <div className="ok-stack">{wide}</div> : null}
      {side !== undefined ? <SplitView main={<div className="ok-stack">{children}</div>} side={<div className="ok-stack">{side}</div>} /> : <div className="ok-stack">{children}</div>}
    </>
  );
  return (
    <div className="ok-record">
      <div className="ok-record__header">{header}</div>
      {facts !== undefined ? <div className="ok-record__facts">{facts}</div> : null}
      {panel === undefined ? body : <div className="ok-record" role="tabpanel" id={panel.id} aria-labelledby={panel.labelledBy}>{body}</div>}
    </div>
  );
}

export interface SettingsSection {
  readonly id: string;
  readonly label: ReactNode;
  readonly icon?: Maybe<string>;
  /** Where the section lives (`/settings/profile`). */
  readonly to: string;
  readonly group?: Maybe<string>;
  readonly locked?: Maybe<boolean>;
}

/**
 * Settings: the sections on the side, the chosen one beside them; on a tablet the sections become a
 * row on top. The same frame the Console and the AI Platform settings use (`ok-settings`).
 */
export function SettingsLayout({ sections, active, children, label: text }: {
  readonly sections: readonly SettingsSection[];
  readonly active: string;
  readonly children: ReactNode;
  readonly label: string;
}): ReactElement {
  const groups = [...new Set(sections.map((section) => section.group ?? ''))];
  const nav = useRef<HTMLElement | null>(null);
  useEffect(() => keepInView(nav.current, '[aria-current="page"]'), [active, sections.length]);
  return (
    <div className="ok-settings">
      <nav ref={nav} className="ok-settings__nav" aria-label={text}>
        {groups.map((group) => [
          group !== '' ? (
            <p key={`g-${group}`} className="ok-settings__nav-title">
              {group}
            </p>
          ) : null,
          ...sections
            .filter((section) => (section.group ?? '') === group)
            .map((section) => (
              <Link key={section.id} to={section.to} aria-current={section.id === active ? 'page' : undefined}>
                {section.icon !== undefined ? <Icon name={section.icon} size={15} /> : null}
                <span className="ok-grow ok-truncate">{section.label}</span>
                {section.locked === true ? <Icon name="lock" size={12} /> : null}
              </Link>
            )),
        ])}
      </nav>
      <div className="ok-settings__section">{children}</div>
    </div>
  );
}

/** List and detail: the list fills the page; a chosen item opens beside it (or over it, on a tablet). */
export function ListDetail({ list, detail }: { readonly list: ReactNode; readonly detail?: Maybe<ReactNode | null> }): ReactElement {
  return (
    <div className={cx('ok-list-detail', detail !== undefined && detail !== null && 'ok-list-detail--open')}>
      <div className="ok-list-detail__list">{list}</div>
      {detail !== undefined && detail !== null ? <div className="ok-list-detail__detail">{detail}</div> : null}
    </div>
  );
}
