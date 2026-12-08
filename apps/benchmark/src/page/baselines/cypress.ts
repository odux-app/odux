import uniqueSelector from "@cypress/unique-selector";
import type { SelectorBaseline } from "./index.ts";
import { ownCopy } from "./own-copy.ts";

/**
 * Cypress's own default order, `DEFAULT_SELECTOR_PRIORITIES` in its
 * packages/driver/src/cypress/element_selector.ts, which it passes to
 * @cypress/unique-selector as `selectorTypes`.
 */
const selectorTypes = [
  "data-cy",
  "data-test",
  "data-testid",
  "data-qa",
  "name",
  "id",
  "class",
  "tag",
  "attributes",
  "nth-child",
];

/**
 * The selector Cypress's Selector Playground writes for an element in this
 * document, such as `[data-testid="invoice-search"]` or `.toolbar > :nth-child(2)`.
 * Undefined where the library throws or makes none: it gives `*` for none.
 */
export function cypressSelector(element: Element): string | undefined {
  try {
    const selector = uniqueSelector.default(element, { selectorTypes });
    return selector === "*" ? undefined : selector;
  } catch {
    return undefined;
  }
}

/**
 * Cypress, through @cypress/unique-selector 2.2.0. `cy.get(selector)` may
 * match several elements, but a click on several fails the test, so a
 * selector finds the step only when it matches one.
 */
export const cypress: SelectorBaseline = {
  name: "cypress",
  testTool: true,
  record: (element) => ownCopy(element.ownerDocument).cypressSelector(element),
  find: (selector, within) => {
    const matches = within.querySelectorAll(selector);
    return matches.length === 1 ? (matches[0] ?? null) : null;
  },
};
