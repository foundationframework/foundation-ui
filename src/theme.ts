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

import { createElement, createContext, useContext, useLayoutEffect, type ReactElement, type ReactNode, type RefObject } from 'react';
import {
  DEFAULT_APPEARANCE,
  THEME_KNOBS,
  accentProperties,
  appearanceForSet,
  cssVariables,
  resolveTheme,
  themeKnobAttributes,
  PLATFORM_TOKENS,
  type Appearance,
  type ResolvedTheme,
  type ThemeKnobs,
} from '@ottili/foundation-design';
import { EN, type Locale } from '@ottili/foundation-design/messages';
import { createTranslator, type Localization } from '@ottili/foundation-core/i18n';

export const MODULE_ID = 'ottili.foundation.ui/theme' as const;

export interface UiContextValue {
  readonly theme: ResolvedTheme;
  readonly locale: Locale;
  readonly translate: (key: string, values?: Readonly<Record<string, string | number>>) => string;
  /**
   * The company's resolved localization (locale, timezone, currency), used by the composite
   * form inputs (TASK-0012) so there is exactly one formatter — `@ottili/foundation-core/i18n`.
   * Optional so an existing consumer that only provides a locale keeps working; when absent the
   * inputs fall back to `locale: 'en', timezone: 'UTC', currency: 'USD'`.
   */
  readonly localization?: Localization;
}

/**
 * The FALLBACK translate conforms to the UiContextValue contract — bare interpolation values —
 * and reconciles it with `createTranslator`'s `TranslateOptions` bag, so the palette's
 * `{query}`/`{count}` strings interpolate even with no UiProvider on the page (ch. 57).
 */
function fallbackTranslate(
  key: string,
  values?: Readonly<Record<string, string | number>>,
): string {
  return createTranslator(EN)(key, values === undefined ? undefined : { values });
}

const FALLBACK: UiContextValue = {
  theme: resolveTheme(PLATFORM_TOKENS, 'ottili', DEFAULT_APPEARANCE),
  locale: 'en',
  translate: fallbackTranslate,
  localization: { locale: 'en', timezone: 'UTC', currency: 'USD' },
};

export const UiContext = createContext<UiContextValue>(FALLBACK);

export function useUi(): UiContextValue {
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
const HeadingLevelContext = createContext<number>(2);

export function useHeadingLevel(): number {
  return useContext(HeadingLevelContext);
}

/** Render children one heading level deeper. */
export function HeadingLevel(props: { readonly children?: ReactNode }): ReactElement {
  const level = useHeadingLevel();
  return createElement(
    HeadingLevelContext.Provider,
    { value: Math.min(6, level + 1) },
    props.children,
  );
}

/** Start a subtree at an explicit level. The lab and a product page shell use this, not components. */
export function HeadingLevelRoot(props: {
  readonly level: number;
  readonly children?: ReactNode;
}): ReactElement {
  return createElement(
    HeadingLevelContext.Provider,
    { value: Math.min(6, Math.max(1, props.level)) },
    props.children,
  );
}

export interface UiProviderProps {
  readonly value: UiContextValue;
  readonly children?: ReactNode;
}

export function UiProvider(props: UiProviderProps): ReactElement {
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
export function themeCss(resolved: ResolvedTheme): string {
  const selector = `[data-ottili-theme="${resolved.themeId}"][data-ottili-mode="${resolved.appearance.mode}"][data-ottili-density="${resolved.appearance.density}"][data-ottili-contrast="${resolved.appearance.contrast}"]`;
  const declarations = Object.entries(cssVariables(resolved))
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${declarations}\n}`;
}

export function themeStyleElement(themes: readonly ResolvedTheme[]): ReactElement {
  return createElement('style', {
    'data-ottili-tokens': 'true',
    dangerouslySetInnerHTML: { __html: themes.map(themeCss).join('\n') },
  });
}

/** The attributes a container needs for the scoped custom properties to apply. */
export function themeAttributes(
  themeId: string,
  appearance: Appearance,
): Readonly<Record<string, string>> {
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
export function ThemeProvider(props: { readonly children?: ReactNode }): ReactElement {
  return createElement(UiProvider, { value: FALLBACK }, props.children);
}

/** Every attribute a theme set or knob may write; cleared before a new set is applied. */
const KNOB_ATTRIBUTES: readonly string[] = Object.freeze([
  'data-ottili-set',
  ...THEME_KNOBS.flatMap((k) => (k.attribute === null ? [] : [k.attribute])),
]);

/**
 * Apply a theme set and its knobs to an element: `<html>` for a whole product, or any container
 * for a scoped preview. Attributes do the closed choices (the stylesheet resolves them without
 * JavaScript); the accent is computed from the token graph, contrast-corrected, and written with
 * `style.setProperty`, which a strict CSP allows where an inline style attribute is refused.
 * Mode and contrast are written too when the set pins them (Ottili Dark, High Contrast).
 *
 * Returns a function that removes everything it wrote.
 */
export function applyThemeKnobs(
  element: HTMLElement,
  setId: string,
  knobs: ThemeKnobs,
  appearance: Appearance = DEFAULT_APPEARANCE,
): () => void {
  for (const name of KNOB_ATTRIBUTES) element.removeAttribute(name);
  for (const name of Array.from(element.style)) {
    if (name.startsWith('--ottili-color-')) element.style.removeProperty(name);
  }
  const effective = appearanceForSet(setId, appearance, knobs);
  const attributes = { ...themeKnobAttributes(setId, knobs), 'data-ottili-mode': effective.mode, 'data-ottili-contrast': effective.contrast };
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  const properties = accentProperties(setId, knobs.accent, effective);
  for (const [name, value] of Object.entries(properties)) element.style.setProperty(name, value);
  return () => {
    for (const name of Object.keys(attributes)) element.removeAttribute(name);
    for (const name of Object.keys(properties)) element.style.removeProperty(name);
  };
}

/** `applyThemeKnobs` as a layout effect, so the first paint already has the theme. */
export function useThemeKnobs(
  ref: RefObject<HTMLElement | null>,
  setId: string,
  knobs: ThemeKnobs,
  appearance: Appearance = DEFAULT_APPEARANCE,
): void {
  useLayoutEffect(() => {
    if (ref.current === null) return undefined;
    return applyThemeKnobs(ref.current, setId, knobs, appearance);
  }, [ref, setId, knobs, appearance]);
}
