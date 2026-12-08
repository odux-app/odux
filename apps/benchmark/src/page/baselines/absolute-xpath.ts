import type { SelectorBaseline } from "./index.ts";
import { recordedSelectors } from "./recorded.ts";

/**
 * The element's path from the root of the page, one tag per level, such as
 * `/html/body/main/div/button[1]`. A level gets its position among siblings
 * only where a sibling has the same tag, so `main` has none and `button[1]`
 * does.
 *
 * It's the XPath engine-web records in the fingerprint, which says how it's
 * made, in its recorded-selectors.ts.
 */
export const absoluteXPath: SelectorBaseline = {
  name: "absolute-xpath",
  record: (element) => recordedSelectors(element).xpath,
  find(selector, within) {
    const { singleNodeValue } = within.evaluate(
      selector,
      within,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null,
    );
    // An element (1), told by its type: one inside an iframe is no
    // instance of this window's Element.
    return singleNodeValue?.nodeType === 1 ? (singleNodeValue as Element) : null;
  },
};
