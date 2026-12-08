import type { SelectorBaseline } from "./index.ts";
import { recordedSelectors } from "./recorded.ts";

/**
 * The selector a simple recorder saves: the element's id if no other element
 * has it, otherwise its tag and classes, such as `button.btn`, made unique
 * on the page with a position and parent parts:
 * `div.toolbar > button.btn:nth-child(2)`.
 *
 * It's the CSS selector engine-web records in the fingerprint, which says how
 * it's made, in its recorded-selectors.ts.
 */
export const cssSelector: SelectorBaseline = {
  name: "css-selector",
  record: (element) => recordedSelectors(element).css,
  find: (selector, within) => within.querySelector(selector),
};
