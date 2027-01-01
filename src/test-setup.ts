// Force development React before any module imports it. The vitest `define` above
// rewrites the literal at build time, but a stale pre-bundle can still win; this
// is the runtime belt-and-suspenders belt.
process.env.NODE_ENV = 'test';

// jsdom has no matchMedia; the AppFrame drawer mode asks for it on every render. A window that
// is never narrow keeps the tests on the wide-screen path unless they stub it themselves.
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}
