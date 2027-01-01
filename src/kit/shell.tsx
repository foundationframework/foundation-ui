// The Ottili kit — the frame of an Ottili product: a header with the Ottili
// mark and the product's switchers, a search that opens the command palette
// (⌘K / Ctrl+K and "/"), notifications and the account; a navigation in
// collapsible groups on the left, a drawer on small screens.
//
// Product-neutral: the product hands in its navigation, its palette entries,
// its switchers and its words. Nothing here knows which product it frames.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';

import { Badge, Icon, IconButton, Kbd, Popover, cx } from './components.js';
import { below } from '../breakpoints.js';
import { IS_MAC, Link, label, useDebounced, useHotkey, useOnline, useRouter } from './core.js';
import { relative } from './format.js';
import { fuzzy, rank } from './search.js';

// ------------------------------------------------------------------ brand

export function Brand({ product, href = '/', markSrc, homeLabel }: { readonly product: string; readonly href?: string; readonly markSrc: string; readonly homeLabel: string }): ReactElement {
  return (
    <Link to={href} className="ok-brand" aria-label={homeLabel}>
      <img className="ok-brand__mark" src={markSrc} alt="" width="26" height="26" />
      <span className="ok-brand__name">Ottili</span>
      <span className="ok-brand__product ok-hide-sm">{product}</span>
    </Link>
  );
}

/** The trigger of a switcher in the header: a mark, a name, a chevron. */
export function SwitcherButton({ mark, name, open, onClick, testId, label }: {
  readonly mark: ReactNode;
  readonly name: string;
  readonly open: boolean;
  readonly onClick: () => void;
  readonly testId?: string | undefined;
  readonly label: string;
}): ReactElement {
  return (
    <button type="button" className="ok-switch-btn" aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${name}`} onClick={onClick} data-testid={testId}>
      {mark}
      <span className="ok-switch-btn__label">{name}</span>
      <Icon name="chevrons-up-down" size={14} className="ok-switch-btn__chev" />
    </button>
  );
}

// ------------------------------------------------------------------ navigation

export interface NavItem {
  readonly id: string;
  readonly to: string;
  readonly icon: string;
  readonly label: string;
  /** Shown, but the person may not use it: a lock and a hint instead of a dead link. */
  readonly locked?: boolean | undefined;
  readonly lockedHint?: string | undefined;
  readonly external?: boolean | undefined;
  readonly badge?: ReactNode;
  /**
   * Pages that belong to this one. They stand under it while it or one of them is in view, so the menu
   * stays short without hiding where one can go from here.
   */
  readonly children?: readonly NavItem[] | undefined;
}

export interface NavGroup {
  readonly id: string;
  readonly title?: string | undefined;
  readonly items: readonly NavItem[];
}

const COLLAPSED_KEY = 'ottili_nav_collapsed';

function readCollapsed(): ReadonlySet<string> {
  try {
    return new Set(JSON.parse(window.localStorage.getItem(COLLAPSED_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function Sidebar({ groups, activeId, label, onNavigate, foot, collapseLabel, expandLabel }: {
  readonly groups: readonly NavGroup[];
  readonly activeId: string | null;
  readonly label: string;
  readonly onNavigate: () => void;
  readonly foot?: ReactNode;
  readonly collapseLabel: (group: string) => string;
  readonly expandLabel: (group: string) => string;
}): ReactElement {
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggle = (id: string): void => {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      } catch {
        // A browser without storage keeps the state for this visit only.
      }
      return next;
    });
  };
  return (
    <nav className="ok-sidebar" aria-label={label} id="ok-sidebar" tabIndex={-1}>
      <div className="ok-nav">
        {groups.map((group) => {
          // A group that holds the page in view is never folded away.
          const holds = (item: NavItem): boolean => item.id === activeId || (item.children ?? []).some((child) => child.id === activeId);
          const holdsActive = group.items.some(holds);
          const isCollapsed = group.title !== undefined && collapsed.has(group.id) && !holdsActive;
          return (
            <div key={group.id} className="ok-nav__group">
              {group.title !== undefined ? (
                <button
                  type="button"
                  className="ok-nav__title"
                  aria-expanded={!isCollapsed}
                  aria-label={isCollapsed ? expandLabel(group.title) : collapseLabel(group.title)}
                  onClick={() => toggle(group.id)}
                >
                  <span className="ok-grow">{group.title}</span>
                  <Icon name="chevron-down" size={13} className="ok-nav__chev" />
                </button>
              ) : null}
              <div className={cx('ok-nav__items', isCollapsed && 'ok-nav__items--collapsed')} hidden={isCollapsed}>
                {group.items.map((item) => {
                  if (item.external === true) {
                    return (
                      <a key={item.id} className="ok-nav__item" href={item.to} target="_blank" rel="noreferrer noopener" data-nav={item.id}>
                        <Icon name={item.icon} size={17} />
                        <span className="ok-grow ok-truncate">{item.label}</span>
                        <Icon name="external" size={13} className="ok-nav__ext" />
                      </a>
                    );
                  }
                  const entry = (of: NavItem, under: boolean): ReactElement => (
                    <Link
                      key={of.id}
                      to={of.to}
                      className={cx('ok-nav__item', under && 'ok-nav__item--sub', of.locked === true && 'ok-nav__item--locked')}
                      aria-current={activeId === of.id ? 'page' : undefined}
                      onNavigate={onNavigate}
                      data-nav={of.id}
                      title={of.locked === true ? of.lockedHint : undefined}
                    >
                      {under ? null : <Icon name={of.icon} size={17} />}
                      <span className="ok-grow ok-truncate">{of.label}</span>
                      {of.badge !== undefined && of.badge !== null ? <span className="ok-nav__badge">{of.badge}</span> : null}
                      {of.locked === true ? <Icon name="lock" size={13} className="ok-nav__ext" /> : null}
                    </Link>
                  );
                  const open = item.children !== undefined && item.children.length > 0 && holds(item);
                  return open ? (
                    <div key={item.id} className="ok-nav__branch">
                      {entry(item, false)}
                      <div className="ok-nav__sub">{item.children?.map((child) => entry(child, true))}</div>
                    </div>
                  ) : (
                    entry(item, false)
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {foot !== undefined ? <div className="ok-sidebar__foot">{foot}</div> : null}
    </nav>
  );
}

// ------------------------------------------------------------------ notifications

export interface NotificationEntry {
  readonly id: string;
  readonly text: string;
  readonly createdAt: string;
  readonly unread: boolean;
  readonly icon?: string | undefined;
  readonly href?: string | null | undefined;
}

export function NotificationsMenu({ items, loading, failed, onOpenItem, onMarkAll, labels }: {
  readonly items: readonly NotificationEntry[];
  readonly loading: boolean;
  readonly failed: ReactNode | null;
  readonly onOpenItem: (item: NotificationEntry) => void;
  readonly onMarkAll: (() => void) | null;
  readonly labels: { readonly title: string; readonly empty: string; readonly emptyBody: string; readonly markAll: string; readonly unread: (count: number) => string; readonly newCount: (count: number) => string };
}): ReactElement {
  const unread = items.filter((item) => item.unread).length;
  return (
    <Popover
      align="end"
      className="ok-notif"
      label={labels.title}
      width={380}
      trigger={({ open, toggle }) => (
        <IconButton icon="bell" label={unread > 0 ? labels.unread(unread) : labels.title} aria-expanded={open} onClick={toggle} badge={unread > 0 ? (unread > 9 ? '9+' : unread) : undefined} data-testid="notifications" />
      )}
    >
      {({ close }) => (
        <>
          <div className="ok-notif__head">
            <strong>{labels.title}</strong>
            <span className="ok-grow" />
            {unread > 0 ? <Badge tone="accent" size="sm">{labels.newCount(unread)}</Badge> : null}
            {unread > 0 && onMarkAll !== null ? (
              <button type="button" className="ok-link-btn" onClick={onMarkAll}>
                {labels.markAll}
              </button>
            ) : null}
          </div>
          <div className="ok-notif__list">
            {failed !== null ? <div className="ok-notif__note">{failed}</div> : null}
            {failed === null && items.length === 0 && !loading ? (
              <div className="ok-empty ok-empty--compact">
                <span className="ok-empty__icon">
                  <Icon name="bell" size={18} />
                </span>
                <p className="ok-empty__title">{labels.empty}</p>
                <p className="ok-empty__body">{labels.emptyBody}</p>
              </div>
            ) : null}
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                className="ok-notif__item"
                onClick={() => {
                  onOpenItem(item);
                  if (item.href !== undefined && item.href !== null) close();
                }}
              >
                <span className={item.unread ? 'ok-notif__unread' : 'ok-notif__read'} aria-hidden="true" />
                <span className="ok-notif__icon" aria-hidden="true">
                  <Icon name={item.icon ?? 'bell'} size={14} />
                </span>
                <span className="ok-grow" style={{ minWidth: 0 }}>
                  <span className={cx('ok-notif__text', item.unread && 'ok-notif__text--unread')}>{item.text}</span>
                  <span className="ok-small ok-muted">{relative(item.createdAt)}</span>
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Popover>
  );
}

// ------------------------------------------------------------------ command palette

export interface PaletteEntry {
  readonly group: string;
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly sub?: string | undefined;
  /** More words that find it (the English name in a German interface, synonyms). */
  readonly keywords?: string | undefined;
  readonly run: () => void;
}

export interface PaletteLabels {
  readonly title: string;
  readonly placeholder: string;
  readonly results: string;
  readonly none: (query: string) => string;
  readonly searching: string;
  readonly navigate: string;
  readonly open: string;
  readonly close: string;
  readonly group: (id: string) => string;
  /** Where the search looks, e.g. "Searching in Acme GmbH". */
  readonly scope?: string | undefined;
}

function Highlight({ text, hits }: { readonly text: string; readonly hits: readonly number[] }): ReactElement {
  if (hits.length === 0) return <>{text}</>;
  const set = new Set(hits);
  return (
    <>
      {[...text].map((char, i) =>
        set.has(i) ? (
          <mark key={i} className="ok-hl">
            {char}
          </mark>
        ) : (
          char
        ),
      )}
    </>
  );
}

type Scored = PaletteEntry & { readonly hits: readonly number[]; readonly score: number };

export function CommandPalette({ open, onClose, entries, remote, labels }: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly entries: readonly PaletteEntry[];
  /** Records found by the backend for a query (members, keys…), already grouped. */
  readonly remote?: ((query: string, signal: AbortSignal) => Promise<readonly PaletteEntry[]>) | undefined;
  readonly labels: PaletteLabels;
}): ReactElement | null {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [found, setFound] = useState<{ query: string; entries: readonly PaletteEntry[] }>({ query: '', entries: [] });
  const [searching, setSearching] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const debounced = useDebounced(query, 220);

  // Cleared when the palette closes, not when it opens: clearing on open would
  // run after the first paint and swallow what a quick typist entered.
  useEffect(() => {
    if (!open) {
      setQuery('');
      setIndex(0);
      setFound({ query: '', entries: [] });
    }
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  useEffect(() => {
    const q = debounced.trim();
    if (!open || remote === undefined || q.length < 2) {
      setSearching(false);
      return undefined;
    }
    const controller = new AbortController();
    setSearching(true);
    remote(q, controller.signal).then(
      (result) => {
        setFound({ query: q, entries: result });
        setSearching(false);
      },
      () => {
        if (!controller.signal.aborted) setSearching(false);
      },
    );
    return () => controller.abort();
  }, [debounced, open, remote]);

  const results = useMemo<readonly Scored[]>(() => {
    const q = query.trim();
    if (q === '') return entries.filter((entry) => entry.group === 'pages' || entry.group === 'actions').map((entry) => ({ ...entry, hits: [], score: 0 }));
    const needle = q.toLowerCase();
    const remote = found.query.toLowerCase() === needle || needle.startsWith(found.query.toLowerCase()) ? found.entries.map((entry) => ({ ...entry, keywords: `${entry.keywords ?? ''} ${q}` })) : [];
    return rank([...entries, ...remote], q, 50) as readonly Scored[];
  }, [entries, query, found]);

  useEffect(() => {
    setIndex(0);
  }, [query]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const run = useCallback(
    (entry: PaletteEntry) => {
      onClose();
      entry.run();
    },
    [onClose],
  );

  if (!open) return null;
  const onKey = (event: React.KeyboardEvent): void => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setIndex((i) => Math.min(results.length - 1, i + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setIndex((i) => Math.max(0, i - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const entry = results[index];
      if (entry !== undefined) run(entry);
    }
  };
  let lastGroup: string | null = null;
  const activeEntry = results[index];
  return (
    <div className="ok-palette-root" data-testid="command-palette">
      <div className="ok-backdrop" onClick={onClose} />
      <div className="ok-palette" role="dialog" aria-modal="true" aria-label={labels.title} onKeyDown={onKey}>
        <div className="ok-palette__input-row">
          <Icon name="search" size={18} />
          <input
            // Focused as it mounts: a person typing right after ⌘K keeps every letter.
            autoFocus
            className="ok-palette__input"
            placeholder={labels.placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="ok-palette-list"
            aria-activedescendant={activeEntry !== undefined ? `pal-${activeEntry.id}` : undefined}
            aria-autocomplete="list"
          />
          {searching ? <span className="ok-spinner" aria-label={labels.searching} /> : null}
          <Kbd>Esc</Kbd>
        </div>
        {labels.scope !== undefined ? (
          <div className="ok-palette__scope">
            <Icon name="building" size={13} />
            {labels.scope}
          </div>
        ) : null}
        <div className="ok-palette__list" id="ok-palette-list" role="listbox" ref={list} aria-label={labels.results}>
          {results.length === 0 ? <p className="ok-palette__none">{searching ? labels.searching : labels.none(query)}</p> : null}
          {results.map((entry, i) => {
            const header =
              entry.group !== lastGroup ? (
                <div className="ok-palette__group" role="presentation">
                  {labels.group(entry.group)}
                </div>
              ) : null;
            lastGroup = entry.group;
            return (
              <Fragment key={`${entry.group}-${entry.id}`}>
                {header}
                <div id={`pal-${entry.id}`} role="option" aria-selected={i === index} className="ok-palette__item" onMouseMove={() => setIndex(i)} onClick={() => run(entry)}>
                  <span className="ok-palette__icon">
                    <Icon name={entry.icon} size={15} />
                  </span>
                  <span className="ok-palette__text">
                    <span className="ok-palette__title">
                      <Highlight text={entry.title} hits={entry.hits} />
                    </span>
                    {entry.sub !== undefined ? <span className="ok-palette__sub">{entry.sub}</span> : null}
                  </span>
                  {i === index ? <Icon name="arrow-right" size={14} /> : null}
                </div>
              </Fragment>
            );
          })}
        </div>
        <div className="ok-palette__foot">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            {labels.navigate}
          </span>
          <span>
            <Kbd>↵</Kbd>
            {labels.open}
          </span>
          <span>
            <Kbd>Esc</Kbd>
            {labels.close}
          </span>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the frame

export interface FrameLabels {
  readonly skip: string;
  readonly menu: string;
  readonly search: string;
  readonly searchPlaceholder: string;
  readonly navigation: string;
  readonly collapse: (group: string) => string;
  readonly expand: (group: string) => string;
}

/**
 * The navigation at the thumb on phones: the three to five places a person
 * goes most. Hidden from tablet width up, where the sidebar is.
 */
export function TabBar({ items, activeId, label }: {
  readonly items: readonly NavItem[];
  readonly activeId: string | null;
  readonly label: string;
}): ReactElement {
  return (
    <nav className="ok-tabbar" aria-label={label}>
      {items.map((item) => (
        <Link key={item.id} to={item.to} className="ok-tabbar__item" aria-current={item.id === activeId ? 'page' : undefined}>
          <Icon name={item.icon} size={20} />
          <span className="ok-tabbar__label">{item.label}</span>
          {item.badge === undefined ? null : <span className="ok-tabbar__badge">{item.badge}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function AppFrame({ brand, switchers, actions, groups, activeId, sidebarFoot, palette, labels, children, flush, tabs }: {
  readonly brand: ReactNode;
  /** Switchers after the brand (company, project…), separated by slashes. */
  readonly switchers: readonly ReactNode[];
  /** Buttons on the right, before nothing: notifications, help, the account. */
  readonly actions: ReactNode;
  readonly groups: readonly NavGroup[];
  readonly activeId: string | null;
  readonly sidebarFoot?: ReactNode;
  readonly palette: (state: { readonly open: boolean; readonly close: () => void }) => ReactNode;
  readonly labels: FrameLabels;
  readonly children: ReactNode;
  readonly flush?: boolean | undefined;
  /** A bottom navigation for phones; `label` names it. */
  readonly tabs?: { readonly label: string; readonly items: readonly NavItem[] } | undefined;
}): ReactElement {
  const { path } = useRouter();
  const [navOpen, setNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  useEffect(() => {
    setNavOpen(false);
  }, [path]);
  // A new page starts with the focus at its top: the main landmark takes it, so a keyboard or
  // screen-reader user hears and tabs from the new page instead of losing their place on a control
  // that is gone. The first render keeps the focus where the browser put it — comparing against
  // the remembered path also makes the effect idempotent under StrictMode's double invocation.
  // `preventScroll`: the router already scrolls a pushed page to the top, and a restored one (back)
  // keeps its place.
  const seenPath = useRef(path);
  useEffect(() => {
    if (seenPath.current === path) return;
    seenPath.current = path;
    document.getElementById('ok-main')?.focus({ preventScroll: true });
  }, [path]);
  const online = useOnline();
  // The menu on a phone or tablet is a drawer like any other overlay in the kit: the focus rides
  // into it, Tab stays inside, Escape closes it, the page behind stops scrolling, and the focus
  // returns to the button that opened it. On a wide screen the sidebar is part of the page and
  // none of this applies — a window that grows past the breakpoint simply closes the state.
  const [drawerMode, setDrawerMode] = useState(() => window.matchMedia(below('lg')).matches);
  useEffect(() => {
    const media = window.matchMedia(below('lg'));
    const onChange = (event: MediaQueryListEvent): void => {
      setDrawerMode(event.matches);
      if (!event.matches) setNavOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  useEffect(() => {
    if (!navOpen || !drawerMode) return undefined;
    const previous = document.activeElement as HTMLElement | null;
    const node = document.getElementById('ok-sidebar');
    node?.focus();
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setNavOpen(false);
        return;
      }
      if (event.key !== 'Tab' || node === null) return;
      const items = [...node.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')].filter((el) => el.offsetParent !== null);
      const head = items[0];
      const tail = items[items.length - 1];
      if (head === undefined || tail === undefined) return;
      if (event.shiftKey && (document.activeElement === node || document.activeElement === head)) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && document.activeElement === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (previous !== null && typeof previous.focus === 'function') previous.focus();
    };
  }, [navOpen, drawerMode]);
  useHotkey(
    (event) => (event.key === 'k' || event.key === 'K') && (event.metaKey || event.ctrlKey),
    (event) => {
      event.preventDefault();
      setPaletteOpen((value) => !value);
    },
  );
  useHotkey(
    (event) => {
      const active = document.activeElement as HTMLElement | null;
      return event.key === '/' && !event.metaKey && !event.ctrlKey && !['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName ?? '') && active?.isContentEditable !== true;
    },
    (event) => {
      event.preventDefault();
      setPaletteOpen(true);
    },
  );
  const close = useCallback(() => setPaletteOpen(false), []);
  return (
    <div className="ok-app" data-nav-open={navOpen ? 'true' : 'false'} data-tabs={tabs === undefined ? undefined : 'true'}>
      <a href="#ok-main" className="ok-skip-link">
        {labels.skip}
      </a>
      <header className="ok-header">
        <div className="ok-header__left">
          <IconButton icon={navOpen ? 'close' : 'menu'} label={labels.menu} className="ok-menu-toggle" aria-expanded={navOpen} aria-controls="ok-sidebar" onClick={() => setNavOpen((v) => !v)} />
          {brand}
          {switchers.map((switcher, i) => (
            <Fragment key={i}>
              <span className="ok-crumb-sep" aria-hidden="true">
                /
              </span>
              {switcher}
            </Fragment>
          ))}
        </div>
        <div className="ok-header__right">
          <button type="button" className="ok-search-btn" onClick={() => setPaletteOpen(true)} aria-label={labels.search} data-testid="search-button">
            <Icon name="search" size={15} />
            <span className="ok-search-btn__label">{labels.searchPlaceholder}</span>
            <Kbd>{IS_MAC ? '⌘' : 'Ctrl'} K</Kbd>
          </button>
          {actions}
        </div>
      </header>
      <div className="ok-body">
        <Sidebar groups={groups} activeId={activeId} label={labels.navigation} onNavigate={() => setNavOpen(false)} foot={sidebarFoot} collapseLabel={labels.collapse} expandLabel={labels.expand} />
        <div className="ok-scrim" onClick={() => setNavOpen(false)} />
        <main className="ok-main" id="ok-main" tabIndex={-1}>
          {online ? null : (
            // One sentence above every page: the connection is gone. The requests below would each
            // say "this could not be loaded"; this says why, once, and it goes away on its own.
            <div className="ok-offline-slot" role="status">
              <div className="ok-offline">
                <Icon name="wifi-off" size={15} />
                <span>
                  <strong>{label('offlineTitle')}</strong> — {label('offlineBody')}
                </span>
              </div>
            </div>
          )}
          {flush === true ? (
            children
          ) : (
            <div className="ok-page" key={path}>
              {children}
            </div>
          )}
        </main>
      </div>
      {tabs === undefined ? null : <TabBar items={tabs.items} activeId={activeId} label={tabs.label} />}
      {palette({ open: paletteOpen, close })}
    </div>
  );
}
