// The Ottili kit — the board: cards in columns. Cards are dragged with a mouse; with a keyboard or
// a finger the card's own menu moves it. Every move is announced.
import {
  useState,
  type DragEvent as ReactDragEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import {
  IconButton,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Popover,
  Skeleton,
  cx,
} from './components.js';
import { label, Link } from './core.js';
import { useFlip } from './motion.js';

export interface BoardColumn {
  readonly id: string;
  readonly title: string;
  readonly tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info' | undefined;
  /** More cards than this is marked (work in progress). */
  readonly limit?: number | undefined;
  /** What stands behind the title instead of the number of cards here: "50+" while there are more. */
  readonly count?: string | undefined;
  /** A second line in the head: the sum of the column. */
  readonly note?: ReactNode;
  /** Below the cards: "Load more". */
  readonly foot?: ReactNode;
  readonly loading?: boolean | undefined;
  /** Keeps its cards but takes no new ones. */
  readonly closed?: boolean | undefined;
}

/** Where a card was put: the column, and the place among the cards already there. */
export interface BoardMove {
  readonly key: string;
  readonly column: string;
  readonly index: number;
}

/**
 * The product holds the cards and applies a move (see `moveItem`). Without `onMove` the board is
 * only read.
 */
export function Board<Card>({
  columns,
  cards,
  cardKey,
  cardTitle,
  columnOf,
  renderCard,
  onMove,
  onOpen,
  cardHref,
  movable,
  ranked = true,
  loading,
  label: text,
  emptyColumn,
}: {
  readonly columns: readonly BoardColumn[];
  readonly cards: readonly Card[];
  readonly cardKey: (card: Card) => string;
  /** The card's name, for its menu and the announcements. */
  readonly cardTitle: (card: Card) => string;
  readonly columnOf: (card: Card) => string;
  readonly renderCard: (card: Card) => ReactNode;
  readonly onMove?: ((move: BoardMove) => void) | undefined;
  readonly onOpen?: ((card: Card) => void) | undefined;
  /** Where the card leads. Then it is a real link, which also opens in a new tab. */
  readonly cardHref?: ((card: Card) => string) | undefined;
  /** Cards that stay where they are, for example while their last move is still being saved. */
  readonly movable?: ((card: Card) => boolean) | undefined;
  /** `false`: a column has no order of its own, so a card is only put into a column, not to a place in it. */
  readonly ranked?: boolean | undefined;
  readonly loading?: boolean | undefined;
  readonly label: string;
  readonly emptyColumn?: ReactNode;
}): ReactElement {
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<{ column: string; index: number } | null>(null);
  const [said, setSaid] = useState('');
  const ref = useFlip<HTMLDivElement>();

  const move = (card: Card, column: BoardColumn, index: number): void => {
    if (column.closed === true || (!ranked && columnOf(card) === column.id)) return;
    onMove?.({ key: cardKey(card), column: column.id, index });
    setSaid(ranked ? label('movedTo', { name: cardTitle(card), column: column.title, position: index + 1 }) : label('movedInto', { name: cardTitle(card), column: column.title }));
  };

  /** The place under the pointer, counted without the dragged card. */
  const placeAt = (event: ReactDragEvent<HTMLElement>): number => {
    const others = [...event.currentTarget.querySelectorAll<HTMLElement>('[data-card]')].filter(
      (el) => el.dataset['card'] !== dragged,
    );
    const found = others.findIndex((el) => {
      const rect = el.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2;
    });
    return found === -1 ? others.length : found;
  };

  const stop = (): void => {
    setDragged(null);
    setOver(null);
  };

  return (
    <div className="ok-board" role="group" aria-label={text} ref={ref}>
      {columns.map((column, at) => {
        const own = cards.filter((card) => columnOf(card) === column.id);
        const rest = own.filter((card) => cardKey(card) !== dragged);
        const marker =
          ranked && over !== null && over.column === column.id
            ? rest[over.index] !== undefined
              ? cardKey(rest[over.index] as Card)
              : null
            : undefined;
        const full = column.limit !== undefined && own.length > column.limit;
        return (
          <section
            key={column.id}
            className={cx(
              'ok-board__column',
              over?.column === column.id && 'ok-board__column--over',
            )}
            aria-label={`${column.title} (${own.length})`}
          >
            <header className="ok-board__head">
              <span
                className={cx(
                  'ok-board__dot',
                  column.tone !== undefined && `ok-board__dot--${column.tone}`,
                )}
                aria-hidden="true"
              />
              <h3 className="ok-board__title">{column.title}</h3>
              <span className={cx('ok-board__count', full && 'ok-board__count--full')}>
                {column.count ?? own.length}
                {column.limit !== undefined ? ` / ${column.limit}` : ''}
              </span>
            </header>
            {column.note === undefined || column.note === null ? null : <p className="ok-board__note">{column.note}</p>}
            <ul
              className="ok-board__cards"
              onDragOver={(event) => {
                if (dragged === null || column.closed === true) return;
                event.preventDefault();
                const index = placeAt(event);
                if (over?.column !== column.id || over.index !== index)
                  setOver({ column: column.id, index });
              }}
              onDrop={(event) => {
                event.preventDefault();
                const card = cards.find((item) => cardKey(item) === dragged);
                if (card !== undefined) move(card, column, placeAt(event));
                stop();
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                  setOver(null);
              }}
            >
              {loading === true || (column.loading === true && own.length === 0) ? (
                <li>
                  <Skeleton height={72} />
                </li>
              ) : null}
              {own.map((card) => {
                const key = cardKey(card);
                const index = own.indexOf(card);
                const moves = onMove !== undefined && (movable?.(card) ?? true);
                return (
                  <li
                    key={key}
                    data-flip={key}
                    data-card={key}
                    className={cx(
                      'ok-board__card',
                      dragged === key && 'ok-board__card--dragged',
                      marker === key && 'ok-board__card--before',
                    )}
                    draggable={moves}
                    aria-busy={onMove !== undefined && !moves ? true : undefined}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', cardTitle(card));
                      setDragged(key);
                    }}
                    onDragEnd={stop}
                  >
                    {cardHref !== undefined ? (
                      <Link className="ok-board__open" to={cardHref(card)} draggable={false}>
                        {renderCard(card)}
                      </Link>
                    ) : onOpen !== undefined ? (
                      <button type="button" className="ok-board__open" onClick={() => onOpen(card)}>
                        {renderCard(card)}
                      </button>
                    ) : (
                      <div className="ok-board__body">{renderCard(card)}</div>
                    )}
                    {moves ? (
                      <span className="ok-board__menu">
                        <Popover
                          align="end"
                          label={label('moveCard', { name: cardTitle(card) })}
                          trigger={({ toggle, open }) => (
                            <IconButton
                              icon="more"
                              size="sm"
                              label={label('moveCard', { name: cardTitle(card) })}
                              aria-expanded={open}
                              onClick={toggle}
                            />
                          )}
                        >
                          {({ close }) => (
                            <div role="menu">
                              {ranked ? (<><MenuItem
                                disabled={index === 0}
                                onSelect={() => {
                                  move(card, column, index - 1);
                                  close();
                                }}
                              >
                                {label('moveUp')}
                              </MenuItem>
                              <MenuItem
                                disabled={index === own.length - 1}
                                onSelect={() => {
                                  move(card, column, index + 1);
                                  close();
                                }}
                              >
                                {label('moveDown')}
                              </MenuItem>
                              <MenuSeparator /></>) : null}
                              <MenuLabel>{label('moveTo')}</MenuLabel>
                              {columns.map((target, targetAt) =>
                                targetAt === at || target.closed === true ? null : (
                                  <MenuItem
                                    key={target.id}
                                    onSelect={() => {
                                      move(
                                        card,
                                        target,
                                        cards.filter((item) => columnOf(item) === target.id).length,
                                      );
                                      close();
                                    }}
                                  >
                                    {target.title}
                                  </MenuItem>
                                ),
                              )}
                            </div>
                          )}
                        </Popover>
                      </span>
                    ) : null}
                  </li>
                );
              })}
              {over?.column === column.id && marker === null ? (
                <li className="ok-board__end" aria-hidden="true" />
              ) : null}
              {own.length === 0 && loading !== true && column.loading !== true ? (
                <li className="ok-board__empty">{emptyColumn ?? label('boardEmpty')}</li>
              ) : null}
            </ul>
            {column.foot === undefined || column.foot === null ? null : <div className="ok-board__foot">{column.foot}</div>}
          </section>
        );
      })}
      <span className="ok-visually-hidden" role="status">
        {said}
      </span>
    </div>
  );
}
