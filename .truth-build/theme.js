'use client';
// The directive is first because a directive prologue has to be. Every module in this package
// renders React with context or hooks, or touches the document, so a bundler that splits
// server from client has to place all of it on the client side. Without it, a framework that
// renders server components first fails on `createContext` rather than on anything a reader
// of this file would recognise.
// @ottili/foundation-ui — subpath "./theme"
//
// The bridge from a resolved theme to a document.
//
// One `<style>` element carries every custom property, and every component reads properties
// rather than values. That is what makes a theme switch a single node update instead of a
// re-render of the tree, and it is also what makes the terminal renderer possible: a component
// that had baked `#4f46e5` into a style object would have nothing to give `foundation-tui`.
import { createElement, createContext, useContext } from 'react';
import { DEFAULT_APPEARANCE, cssVariables, resolveTheme, PLATFORM_TOKENS, } from '@ottili/foundation-design';
import { EN } from '@ottili/foundation-design/messages';
import { createTranslator } from '@ottili/foundation-core/i18n';
export const MODULE_ID = 'ottili.foundation.ui/theme';
/**
 * The FALLBACK translate conforms to the UiContextValue contract — bare interpolation values —
 * and reconciles it with `createTranslator`'s `TranslateOptions` bag, so the palette's
 * `{query}`/`{count}` strings interpolate even with no UiProvider on the page (ch. 57).
 */
function fallbackTranslate(key, values) {
    return createTranslator(EN)(key, values === undefined ? undefined : { values });
}
const FALLBACK = {
    theme: resolveTheme(PLATFORM_TOKENS, 'ottili', DEFAULT_APPEARANCE),
    locale: 'en',
    translate: fallbackTranslate,
    localization: { locale: 'en', timezone: 'UTC', currency: 'USD' },
};
export const UiContext = createContext(FALLBACK);
export function useUi() {
    return useContext(UiContext);
}
/**
 * The heading level the next heading inside this subtree should use.
 *
 * A component cannot know where on a page it was placed, so it cannot know whether its title is
 * an `h2` or an `h5`. Baking a level in produces the level jump every accessibility run finds:
 * a card whose title is always `h3` is wrong on a page whose first heading is `h1` and wrong
 * again inside a dialog. The level travels down the tree instead, and a component that opens a
 * new section pushes it — which is the only place that knows a section was opened.
 */
const HeadingLevelContext = createContext(2);
export function useHeadingLevel() {
    return useContext(HeadingLevelContext);
}
/** Render children one heading level deeper. */
export function HeadingLevel(props) {
    const level = useHeadingLevel();
    return createElement(HeadingLevelContext.Provider, { value: Math.min(6, level + 1) }, props.children);
}
/** Start a subtree at an explicit level. The lab and a product page shell use this, not components. */
export function HeadingLevelRoot(props) {
    return createElement(HeadingLevelContext.Provider, { value: Math.min(6, Math.max(1, props.level)) }, props.children);
}
export function UiProvider(props) {
    return createElement(UiContext.Provider, { value: props.value }, props.children);
}
/**
 * The custom-property block for one resolved theme.
 *
 * Scoped to `[data-ottili-theme="…"][data-ottili-mode="…"]` rather than `:root`, so a preview
 * pane can render a different tenant's palette inside the same document. Without the scope,
 * previewing a customization would mean rendering it in an iframe or repainting the whole page —
 * and the second option makes "preview" indistinguishable from "publish" to anyone watching.
 */
export function themeCss(resolved) {
    const selector = `[data-ottili-theme="${resolved.themeId}"][data-ottili-mode="${resolved.appearance.mode}"][data-ottili-density="${resolved.appearance.density}"][data-ottili-contrast="${resolved.appearance.contrast}"]`;
    const declarations = Object.entries(cssVariables(resolved))
        .map(([name, value]) => `  ${name}: ${value};`)
        .join('\n');
    return `${selector} {\n${declarations}\n}`;
}
export function themeStyleElement(themes) {
    return createElement('style', {
        'data-ottili-tokens': 'true',
        dangerouslySetInnerHTML: { __html: themes.map(themeCss).join('\n') },
    });
}
/** The attributes a container needs for the scoped custom properties to apply. */
export function themeAttributes(themeId, appearance) {
    return Object.freeze({
        'data-ottili-theme': themeId,
        'data-ottili-mode': appearance.mode,
        'data-ottili-density': appearance.density,
        'data-ottili-contrast': appearance.contrast,
        'data-ottili-motion': appearance.reducedMotion ? 'reduced' : 'full',
        dir: appearance.direction,
    });
}
/**
 * Default theme provider.
 *
 * `UiProvider` is the typed entry — it carries a resolved `UiContextValue`, which is what a
 * product that knows its tenant's locale/theme passes. `ThemeProvider` is the untyped default
 * for surfaces that just need *a* context: the lab, the conformance smoke test, and any caller
 * that renders a component in isolation. It supplies the package's own `FALLBACK` value, so a
 * component renders with English copy and the default palette rather than throwing.
 *
 * Named `ThemeProvider` because that is what consumers of this package reach for first; keeping
 * it distinct from `UiProvider` means a product that wants to inject its own value still can,
 * and a test that only needs a shell does not have to construct one.
 */
export function ThemeProvider(props) {
    return createElement(UiProvider, { value: FALLBACK }, props.children);
}
