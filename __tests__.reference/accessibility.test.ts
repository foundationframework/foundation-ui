/**
 * Accessibility audit — SoT §14.17, §37.
 *
 * Ported from Foundation v1's testing/accessibility.ts unchanged (see that file's own
 * header). v1's own test rendered this audit against v1's actual component tree via React
 * Testing Library -- components foundation-2.1 has not ported, so that test could not be
 * ported. This file exercises the same six rules directly against hand-built DOM fixtures
 * instead, one per rule, rather than leaving the audit unverified.
 */
import { afterEach, describe, expect, it } from "vitest";

import { auditAccessibility } from '@ottili/foundation-ui/accessibility';

afterEach(() => {
  document.body.innerHTML = "";
});

// Attached to the document, not just created: the audit resolves a `label[for]` via
// `element.ownerDocument.querySelector`, which only finds elements actually in the document.
function root(html: string): HTMLElement {
  const element = document.createElement("div");
  element.innerHTML = html;
  document.body.appendChild(element);
  return element;
}

describe("interactive-element-has-name", () => {
  it("flags a button with no accessible name", () => {
    const violations = auditAccessibility(root(`<button><span aria-hidden="true">⟳</span></button>`));
    expect(violations.map((v) => v.rule)).toContain("interactive-element-has-name");
  });

  it("accepts a button named by aria-label", () => {
    const violations = auditAccessibility(root(`<button aria-label="Refresh">⟳</button>`));
    expect(violations.map((v) => v.rule)).not.toContain("interactive-element-has-name");
  });

  it("accepts an input named by an associated label", () => {
    const violations = auditAccessibility(root(`<label for="email">Email</label><input id="email" />`));
    expect(violations.map((v) => v.rule)).not.toContain("interactive-element-has-name");
  });

  it("does not flag a control inside an aria-hidden subtree", () => {
    // Being focusable there is the problem (checked separately); naming it is not.
    const violations = auditAccessibility(root(`<div aria-hidden="true"><button tabindex="-1"></button></div>`));
    expect(violations.map((v) => v.rule)).not.toContain("interactive-element-has-name");
  });
});

describe("no-positive-tabindex", () => {
  it("flags a positive tabindex", () => {
    const violations = auditAccessibility(root(`<button tabindex="3">Save</button>`));
    expect(violations.map((v) => v.rule)).toContain("no-positive-tabindex");
  });

  it("accepts tabindex 0 and -1", () => {
    const violations = auditAccessibility(root(`<button tabindex="0">Save</button><button tabindex="-1">Skip</button>`));
    expect(violations.map((v) => v.rule)).not.toContain("no-positive-tabindex");
  });
});

describe("no-focusable-inside-aria-hidden", () => {
  it("flags a focusable control hidden from assistive technology", () => {
    const violations = auditAccessibility(root(`<div aria-hidden="true"><button>Hidden</button></div>`));
    expect(violations.map((v) => v.rule)).toContain("no-focusable-inside-aria-hidden");
  });

  it("accepts a hidden control explicitly removed from the tab order", () => {
    const violations = auditAccessibility(root(`<div aria-hidden="true"><button tabindex="-1">Hidden</button></div>`));
    expect(violations.map((v) => v.rule)).not.toContain("no-focusable-inside-aria-hidden");
  });
});

describe("img-has-alt", () => {
  it("flags an image with no alt attribute at all", () => {
    const violations = auditAccessibility(root(`<img src="chart.png">`));
    expect(violations.map((v) => v.rule)).toContain("img-has-alt");
  });

  it("accepts alt=\"\" for a decorative image", () => {
    const violations = auditAccessibility(root(`<img src="deco.png" alt="">`));
    expect(violations.map((v) => v.rule)).not.toContain("img-has-alt");
  });
});

describe("no-skipped-heading-level", () => {
  it("flags a jump from h1 to h3", () => {
    const violations = auditAccessibility(root(`<h1>Title</h1><h3>Section</h3>`));
    expect(violations.map((v) => v.rule)).toContain("no-skipped-heading-level");
  });

  it("accepts a step from h1 to h2", () => {
    const violations = auditAccessibility(root(`<h1>Title</h1><h2>Section</h2>`));
    expect(violations.map((v) => v.rule)).not.toContain("no-skipped-heading-level");
  });
});

describe("table-has-name", () => {
  it("flags a table with no caption or label", () => {
    const violations = auditAccessibility(root(`<table><tr><td>1</td></tr></table>`));
    expect(violations.map((v) => v.rule)).toContain("table-has-name");
  });

  it("accepts a table with a caption", () => {
    const violations = auditAccessibility(root(`<table><caption>Invoices</caption><tr><td>1</td></tr></table>`));
    expect(violations.map((v) => v.rule)).not.toContain("table-has-name");
  });

  it("accepts a table with aria-label", () => {
    const violations = auditAccessibility(root(`<table aria-label="Invoices"><tr><td>1</td></tr></table>`));
    expect(violations.map((v) => v.rule)).not.toContain("table-has-name");
  });
});

describe("a clean surface", () => {
  it("reports nothing for well-formed markup", () => {
    const violations = auditAccessibility(
      root(`
        <h1>Invoices</h1>
        <table aria-label="Invoices"><tr><td>1</td></tr></table>
        <img src="logo.png" alt="Ottili">
        <button aria-label="Refresh">⟳</button>
      `),
    );
    expect(violations).toEqual([]);
  });
});
