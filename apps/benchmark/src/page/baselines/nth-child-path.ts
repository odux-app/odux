import type { SelectorBaseline } from "./index.ts";
import { recordedSelectors } from "./recorded.ts";

/**
 * The element's path from `body`, with every level's position among its
 * parent's children, such as
 * `body > main:nth-child(2) > div:nth-child(2) > button:nth-child(1)`.
 *
 * It's the positional path engine-web records in the fingerprint, which says
 * how it's made, in its recorded-selectors.ts.
 */
export const nthChildPath: SelectorBaseline = {
  name: "nth-child-path",
  record: (element) => recordedSelectors(element).positionalPath,
  find: (selector, within) => within.querySelector(selector),
};
