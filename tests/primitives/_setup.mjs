// PLT-W1-55 test setup.
//
// The host's react-dom is version-mismatched (react 19.3.1 vs react-dom 19.3.0) and refuses
// to render, which also breaks the pre-existing tests/foundation/foundation-ui-reconcile.test.mjs
// identically -- a host-wide defect, not one this job introduced (see docs/gaps/PLT-W1-55.md
// G-006). This harness therefore does not use react-dom at all: it walks the element tree the
// primitives produce through ./serialize.mjs.
//
// To render components that read the UI context (Icon, Alert, Tag, Spinner, EmptyState) without
// a real UiProvider, we patch React.useContext to return a fallback whose translate reads the
// real Foundation EN catalogue. HeadingLevelContext defaults to a number and is left untouched.
// This is test support only -- the components are the real ones from src/, called with real props.
//
// This file lives inside the foundation-ui package so createRequire(import.meta.url) resolves
// `react` from the same hoisted symlink the component modules use. The catalogue is read through
// the package's published `./messages` ESM subpath (CJS require of that subpath is broken in
// this environment because node checks the symlink target's exports map).
import { createRequire } from 'node:module';
const React = createRequire(import.meta.url)('react');
const { EN } = await import('@ottili/foundation-design/messages');

const FALLBACK = Object.freeze({
  theme: undefined,
  locale: 'en',
  translate: (key, values) => {
    let text = EN[key];
    if (text === undefined) return key;
    if (values && typeof values === 'object') {
      for (const [k, v] of Object.entries(values)) text = text.replace(`{${k}}`, String(v));
    }
    return text;
  },
  localization: { locale: 'en', timezone: 'UTC', currency: 'EUR' },
});

const realUseContext = React.useContext;
React.useContext = function patchedUseContext(context) {
  if (context && typeof context === 'object' && context.$$typeof === Symbol.for('react.context')) {
    const def = context._currentValue ?? context;
    if (def && typeof def.translate === 'function') return FALLBACK;
  }
  return realUseContext.call(this, context);
};
