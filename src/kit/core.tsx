// The Ottili kit — infrastructure of an interface: talking to a backend,
// routing, toasts, the theme and small hooks. No page markup lives here.
//
// The kit is product-neutral. A product configures it once (`configureKit`)
// with its language, its labels and what a lost session means; nothing in the
// kit knows which product it serves.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';

export { configureKit, kitLocale, label, type KitLabels } from './config.js';
export { ApiError, api, type RequestOptions } from './api.js';
import { label } from './config.js';
import { ApiError, api } from './api.js';
import { languageCookie } from './language.js';
import { motionMs } from './motion.js';

export interface Resource<T> {
  readonly data: T | null;
  readonly error: ApiError | Error | null;
  readonly loading: boolean;
  /** Ask again, keeping the old data on screen. */
  readonly reload: () => Promise<void>;
  /** Ask again from scratch (shows the loading state). */
  readonly refetch: () => Promise<void>;
  /** Replace the data locally (after a write that returned the new state). */
  readonly mutate: (next: T | ((current: T | null) => T)) => void;
}

/** How often to ask again, and whether to ask at all. */
export interface ResourceOptions {
  readonly interval?: number | null;
  /** `false` asks nothing (the same as a null path). */
  readonly enabled?: boolean;
}

/**
 * Data of the backend with its three states. A null path asks nothing.
 *
 *   useResource('/api/keys')                          // once
 *   useResource('/api/keys', { interval: 30_000 })    // and again every 30 s while visible
 *   useResource(`/api/x?p=${p}`, [project], { enabled: ready })   // again when `project` changes
 */
export function useResource<T>(path: string | null, depsOrOptions: readonly unknown[] | ResourceOptions = {}, maybeOptions: ResourceOptions = {}): Resource<T> {
  const deps = Array.isArray(depsOrOptions) ? depsOrOptions : [];
  const options: ResourceOptions = Array.isArray(depsOrOptions) ? maybeOptions : (depsOrOptions as ResourceOptions);
  const asked = options.enabled === false ? null : path;
  const [state, setState] = useState<{ data: T | null; error: ApiError | Error | null; loading: boolean }>({
    data: null,
    error: null,
    loading: asked !== null,
  });
  const ticket = useRef(0);
  const load = useCallback(
    async (quiet: boolean): Promise<void> => {
      const path = asked;
      if (path === null) {
        setState({ data: null, error: null, loading: false });
        return;
      }
      const mine = ++ticket.current;
      if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const data = await api<T>(path);
        if (mine === ticket.current) setState({ data, error: null, loading: false });
      } catch (error) {
        if (mine === ticket.current) setState((s) => ({ data: quiet ? s.data : null, error: error as Error, loading: false }));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [asked, ...deps],
  );
  useEffect(() => {
    void load(false);
  }, [load]);
  const interval = options.interval ?? null;
  useEffect(() => {
    if (interval === null) return undefined;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load(true);
    }, interval);
    return () => window.clearInterval(id);
  }, [interval, load]);
  const mutate = useCallback((next: T | ((current: T | null) => T)) => {
    setState((s) => ({ ...s, data: typeof next === 'function' ? (next as (c: T | null) => T)(s.data) : next }));
  }, []);
  return { ...state, reload: () => load(true), refetch: () => load(false), mutate };
}

// ------------------------------------------------------------------ routing

interface RouterValue {
  readonly path: string;
  readonly search: string;
  readonly go: (to: string, options?: { readonly replace?: boolean }) => void;
}

const RouterContext = createContext<RouterValue>({ path: '/', search: '', go: () => undefined });

// A page that holds unsaved work installs a guard; every in-app move asks it first and a `true`
// answer cancels the move, so the page can ask the person before losing their edits. One page
// guards at a time: the guard belongs to the page on screen, and unmounting lifts it.
type NavGuard = (to: string) => boolean;
let activeGuard: NavGuard | null = null;

/** Blocks in-app navigation while `when` holds; `block(to)` returning true cancels the move. */
export function useNavGuard(when: boolean, block: (to: string) => boolean): void {
  const latest = useRef(block);
  latest.current = block;
  useEffect(() => {
    if (!when) return undefined;
    const guard: NavGuard = (to) => latest.current(to);
    activeGuard = guard;
    return () => {
      if (activeGuard === guard) activeGuard = null;
    };
  }, [when]);
}

/** The browser asks before a refresh or a closed tab while the page holds unsaved changes. */
export function useBeforeUnload(when: boolean): void {
  useEffect(() => {
    if (!when) return undefined;
    const on = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [when]);
}

/** `transitions` lets one page fade into the next where the browser can (and motion is not reduced). */
export function RouterProvider({ children, transitions = false }: { readonly children: ReactNode; readonly transitions?: boolean }): ReactElement {
  const [where, setWhere] = useState({ path: window.location.pathname, search: window.location.search });
  useEffect(() => {
    const on = (): void => setWhere({ path: window.location.pathname, search: window.location.search });
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);
  const go = useCallback((to: string, options: { readonly replace?: boolean } = {}) => {
    const url = new URL(to, window.location.origin);
    if (activeGuard !== null && activeGuard(url.pathname + url.search)) return;
    if (url.pathname + url.search !== window.location.pathname + window.location.search) {
      window.history[options.replace === true ? 'replaceState' : 'pushState']({}, '', url.pathname + url.search);
    }
    const render = (): void => {
      setWhere({ path: url.pathname, search: url.search });
      if (options.replace !== true) window.scrollTo({ top: 0 });
    };
    const page = document as Document & { startViewTransition?: (update: () => void) => unknown };
    // A replaced address (a filter, a tab) is the same page: only real navigation moves.
    if (transitions && options.replace !== true && typeof page.startViewTransition === 'function' && motionMs() > 0) {
      page.startViewTransition(() => flushSync(render));
    } else render();
  }, [transitions]);
  const value = useMemo(() => ({ ...where, go }), [where, go]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export const useRouter = (): RouterValue => useContext(RouterContext);

/** A query parameter and a setter that keeps the others. */
export function useQueryParam(name: string, fallback: string | null = null): [string | null, (next: string | null) => void] {
  const { search, path, go } = useRouter();
  const value = new URLSearchParams(search).get(name) ?? fallback;
  const set = useCallback(
    (next: string | null) => {
      const params = new URLSearchParams(window.location.search);
      if (next === null || next === '' || next === fallback) params.delete(name);
      else params.set(name, next);
      const query = params.toString();
      go(`${path}${query ? `?${query}` : ''}`, { replace: true });
    },
    [name, fallback, path, go],
  );
  return [value, set];
}

/** A link that navigates without a page load; a modified click stays the browser's. */
export function Link({ to, children, onNavigate, ...rest }: { readonly to: string; readonly children?: ReactNode; readonly onNavigate?: (() => void) | undefined } & AnchorHTMLAttributes<HTMLAnchorElement>): ReactElement {
  const { go } = useRouter();
  // An address of another site is not a page of this app: the browser opens it, in a new tab.
  if (/^https?:\/\//i.test(to)) return <a target="_blank" rel="noopener noreferrer" href={to} {...rest}>{children}</a>;
  return (
    <a
      href={to}
      onClick={(event) => {
        rest.onClick?.(event);
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        go(to);
        onNavigate?.();
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

// ------------------------------------------------------------------ toasts

export type Tone = 'success' | 'danger' | 'info' | 'warning';
interface Toast {
  readonly id: string;
  readonly message: string;
  readonly detail?: string | undefined;
  readonly tone: Tone;
  readonly leaving?: boolean;
  readonly action?: ToastAction | undefined;
}
/** One thing that can be done about a message ("Undo"). */
export interface ToastAction {
  readonly label: string;
  readonly onSelect: () => void;
}
type Push = (message: string, options?: { readonly tone?: Tone; readonly timeout?: number; readonly detail?: string | undefined; readonly action?: ToastAction | undefined }) => void;

const ToastContext = createContext<Push>(() => undefined);

let ToastIcon: (props: { readonly name: string; readonly size?: number }) => ReactElement | null = () => null;
/** The icon component is handed in by the component module, so this file stays free of drawings. */
export const registerIcon = (component: typeof ToastIcon): void => {
  ToastIcon = component;
};

export function ToastProvider({ children }: { readonly children: ReactNode }): ReactElement {
  const [toasts, setToasts] = useState<readonly Toast[]>([]);
  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)));
    window.setTimeout(() => setToasts((list) => list.filter((toast) => toast.id !== id)), 220);
  }, []);
  const push = useCallback<Push>(
    (message, options = {}) => {
      const id = Math.random().toString(36).slice(2);
      const tone = options.tone ?? 'success';
      setToasts((list) => [...list.slice(-3), { id, message, tone, detail: options.detail, action: options.action }]);
      const timeout = options.timeout ?? (tone === 'danger' ? 7000 : 4200);
      if (timeout > 0) window.setTimeout(() => dismiss(id), timeout);
    },
    [dismiss],
  );
  const icons: Record<Tone, string> = { success: 'check-circle', danger: 'x-circle', info: 'info', warning: 'alert' };
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="ok-toasts" role="status" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`ok-toast ok-toast--${toast.tone}${toast.leaving === true ? ' ok-toast--leaving' : ''}`}>
            <ToastIcon name={icons[toast.tone]} size={16} />
            <span className="ok-grow">
              {toast.message}
              {toast.detail !== undefined ? <span className="ok-toast__detail">{toast.detail}</span> : null}
            </span>
            {toast.action !== undefined ? (
              <button
                type="button"
                className="ok-toast__action"
                onClick={() => {
                  toast.action?.onSelect();
                  dismiss(toast.id);
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button type="button" className="ok-icon-btn ok-icon-btn--sm" aria-label={label('close')} onClick={() => dismiss(toast.id)}>
              <ToastIcon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = (): Push => useContext(ToastContext);

// ------------------------------------------------------------------ theme

export type Theme = 'light' | 'dark' | 'system';
const THEME_COOKIE = 'ottili_theme';

/** Put a theme on the document and remember it in a cookie, so the next first paint has it. */
export function applyTheme(theme: Theme): void {
  const value: Theme = theme === 'light' || theme === 'dark' ? theme : 'system';
  document.documentElement.setAttribute('data-theme', value);
  document.cookie = `${THEME_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
}

export function currentTheme(): Theme {
  const value = document.documentElement.getAttribute('data-theme');
  return value === 'light' || value === 'dark' ? value : 'system';
}

/** Is the page dark right now — by choice or by the system? */
export function useIsDark(): boolean {
  const read = (): boolean => {
    const value = document.documentElement.getAttribute('data-theme');
    if (value === 'dark') return true;
    if (value === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  };
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const update = (): void => setDark(read());
    media.addEventListener('change', update);
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      media.removeEventListener('change', update);
      observer.disconnect();
    };
  }, []);
  return dark;
}

/** Switch the language: the server reads the cookie and renders the page in it. */
export function switchLanguage(locale: string): void {
  document.cookie = languageCookie(locale, window.location.hostname);
  window.location.reload();
}

// ------------------------------------------------------------------ small hooks

/** A keyboard shortcut on the whole page. */
export function useHotkey(match: (event: KeyboardEvent) => boolean, handler: (event: KeyboardEvent) => void): void {
  const ref = useRef({ match, handler });
  ref.current = { match, handler };
  useEffect(() => {
    const on = (event: KeyboardEvent): void => {
      if (ref.current.match(event)) ref.current.handler(event);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
}

/** ⌘ on a Mac, Ctrl everywhere else. */
export const IS_MAC = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

/** A value that follows another one after a pause (search fields). */
export function useDebounced<T>(value: T, ms = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms);
    return () => window.clearTimeout(id);
  }, [value, ms]);
  return debounced;
}

/**
 * Whether the browser can currently reach the network. Every failed request says "this could not
 * be loaded"; this is the difference between one broken request and the connection being gone —
 * the shell says so once, above every page, and says it again when the connection is back.
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const up = (): void => setOnline(true);
    const down = (): void => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

/** Copy a text, and say so. */
export function useCopy(): (text: string, message?: string) => Promise<void> {
  const toast = useToast();
  return useCallback(
    async (text: string, message?: string) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        try {
          document.execCommand('copy');
        } finally {
          area.remove();
        }
      }
      toast(message ?? label('copied'), { tone: 'success', timeout: 2200 });
    },
    [toast],
  );
}

/** The document title follows the page. */
export function useTitle(title: string | null, product: string): void {
  useEffect(() => {
    document.title = title !== null && title !== '' ? `${title} · ${product}` : product;
  }, [title, product]);
}
