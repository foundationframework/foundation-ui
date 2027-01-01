/**
 * Accessibility audit — SoT §14.17, §37.
 *
 * A focused, dependency-free audit any Ottili app can run over its own rendered markup.
 *
 * **It is narrower than axe and does not replace it.** axe checks roughly a hundred rules;
 * this checks six. What it covers is the six that actually recur in a component library and
 * in the pages built from one — an unnamed interactive element, a positive tabindex, a
 * focusable element hidden from assistive technology, a missing alt, a skipped heading
 * level, and an unnamed table.
 *
 * It lives in the package rather than in one app's test folder so every product runs the
 * same audit. A copied assertion drifts; an imported one cannot.
 *
 * Import from the testing subpath, which no runtime bundle pulls in:
 *
 *   import { auditAccessibility } from "@ottili/foundation-ui/accessibility";
 *
 * Ported from Foundation v1 (packages/foundation/ui/src/testing/accessibility.ts) -- a real
 * gap, zero dependencies, no v2 equivalent found anywhere. v1's own test
 * (__tests__/accessibility.test.tsx) rendered this audit against v1's actual component tree
 * (Accordion, etc.), which foundation-2.1 has not ported -- that test could not be ported
 * verbatim. This package's own test instead exercises the same six rules directly against
 * hand-built DOM fixtures, honestly rewritten rather than left unverified.
 *
 * One line changed from v1: `CSS.escape` is used through a local fallback (`cssEscape` below)
 * rather than the bare global, because jsdom (this package's own test environment) does not
 * expose `CSS.escape` the way a real browser does. A real browser still gets the spec-correct
 * implementation; only an environment without one falls back to the minimal escape below.
 */

/** `CSS.escape` when the environment has it; a minimal fallback (enough for a DOM id) otherwise. */
function cssEscape(value: string): string {
  const globalCss = (globalThis as { CSS?: { escape?: (value: string) => string } }).CSS;
  if (globalCss?.escape) return globalCss.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`);
}

export interface A11yViolation {
  rule: string;
  element: string;
  detail: string;
}

const INTERACTIVE = 'a[href], button, input, select, textarea, [role="button"], [role="menuitem"], [role="tab"], [role="option"], [role="switch"], [role="separator"][tabindex], [tabindex]';

/** A short, identifiable description of an element for a failure message. */
function describeElement(element: Element): string {
  const id = element.id ? `#${element.id}` : "";
  const cls = element.className && typeof element.className === "string" ? `.${element.className.split(" ")[0]}` : "";
  return `${element.tagName.toLowerCase()}${id}${cls}`;
}

/**
 * The accessible name, computed the way a screen reader would for the cases this library
 * produces: aria-label, then aria-labelledby, then an associated <label>, then text content.
 *
 * Not a full accname implementation — it does not walk `aria-owns` or resolve `title` on
 * every element type. It is enough to catch a control with no name at all, which is the
 * failure that matters.
 */
function accessibleName(element: Element, root: Element): string {
  const ariaLabel = element.getAttribute("aria-label");
  if (ariaLabel?.trim()) return ariaLabel.trim();

  const labelledBy = element.getAttribute("aria-labelledby");
  if (labelledBy) {
    const text = labelledBy
      .split(/\s+/)
      .map((id) => root.ownerDocument.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    if (text) return text;
  }

  if (element.id) {
    const label = root.ownerDocument.querySelector(`label[for="${cssEscape(element.id)}"]`);
    if (label?.textContent?.trim()) return label.textContent.trim();
  }

  const wrappingLabel = element.closest("label");
  if (wrappingLabel) return visibleText(wrappingLabel);

  return visibleText(element);
}

/**
 * Text content excluding `aria-hidden` subtrees.
 *
 * `textContent` alone would count the glyph inside an icon button — `<span aria-hidden>⟳</span>`
 * — as a name, which is exactly the case this audit exists to catch. A screen reader skips
 * hidden subtrees, so the audit has to as well.
 */
function visibleText(element: Element): string {
  let text = "";
  for (const node of element.childNodes) {
    if (node.nodeType === 3) {
      text += node.textContent ?? "";
      continue;
    }
    if (node.nodeType !== 1) continue;
    const child = node as Element;
    if (child.getAttribute("aria-hidden") === "true") continue;
    text += visibleText(child);
  }
  return text.trim();
}

export function auditAccessibility(root: Element): A11yViolation[] {
  const violations: A11yViolation[] = [];

  for (const element of root.querySelectorAll(INTERACTIVE)) {
    // A control inside an aria-hidden subtree is already excluded from the tree; naming it
    // is not the problem there, being focusable is (checked separately below).
    if (element.closest('[aria-hidden="true"]')) continue;
    if (element.getAttribute("type") === "hidden") continue;

    if (!accessibleName(element, root)) {
      violations.push({
        rule: "interactive-element-has-name",
        element: describeElement(element),
        detail: "An interactive element with no accessible name is unusable with a screen reader.",
      });
    }
  }

  for (const element of root.querySelectorAll("[tabindex]")) {
    const value = Number(element.getAttribute("tabindex"));
    if (value > 0) {
      violations.push({
        rule: "no-positive-tabindex",
        element: describeElement(element),
        // A positive tabindex jumps ahead of everything else on the page, including the
        // skip links, and the resulting order is impossible to reason about.
        detail: `tabindex=${value} overrides the document order for the whole page.`,
      });
    }
  }

  for (const hidden of root.querySelectorAll('[aria-hidden="true"]')) {
    const focusable = hidden.matches(INTERACTIVE) ? hidden : hidden.querySelector(INTERACTIVE);
    if (focusable && focusable.getAttribute("tabindex") !== "-1") {
      violations.push({
        rule: "no-focusable-inside-aria-hidden",
        element: describeElement(focusable),
        // Reachable by Tab but absent from the accessibility tree: the user lands on
        // something that announces nothing.
        detail: "Focusable, but hidden from assistive technology.",
      });
    }
  }

  for (const image of root.querySelectorAll("img")) {
    if (!image.hasAttribute("alt")) {
      violations.push({
        rule: "img-has-alt",
        element: describeElement(image),
        detail: 'Every <img> needs alt — use alt="" when it is decorative.',
      });
    }
  }

  const headings = [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((heading) =>
    Number(heading.tagName[1]),
  );
  for (let index = 1; index < headings.length; index += 1) {
    if (headings[index]! - headings[index - 1]! > 1) {
      violations.push({
        rule: "no-skipped-heading-level",
        element: `h${headings[index]}`,
        detail: `Jumped from h${headings[index - 1]} to h${headings[index]}; screen-reader users navigate by level.`,
      });
    }
  }

  for (const table of root.querySelectorAll("table")) {
    const hasCaption = table.querySelector("caption") !== null;
    const hasLabel = table.hasAttribute("aria-label") || table.hasAttribute("aria-labelledby");
    if (!hasCaption && !hasLabel) {
      violations.push({
        rule: "table-has-name",
        element: describeElement(table),
        detail: "A table with no caption or label gives no context when reached out of order.",
      });
    }
  }

  return violations;
}
