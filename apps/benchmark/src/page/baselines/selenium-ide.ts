import LocatorBuilders from "selenium-ide/locator-builders";
import type { SelectorBaseline } from "./index.ts";
import { ownCopy } from "./own-copy.ts";

/** Selenium IDE's recorder for this document, with its builders in their default order. */
const builders = new LocatorBuilders(window);

/**
 * The locator Selenium IDE 4.1 plays for the element: the first of its
 * builders, in their default order, whose locator finds the element, such
 * as `id=status`, `linkText=Customers` or `css=.toolbar > button:nth-of-type(1)`.
 * It is the loop in its recorder's buildAll, which records every builder's
 * locator that finds the element, and playback looks up the first one only
 * (src/page/baselines/README.md). Undefined where no builder makes one.
 *
 * buildAll first climbs to the nearest ancestor its recorder counts as
 * visible, because it records what the author clicks. On 21 Nov 2026, 22
 * of the fixtures' 132 steps failed its check as the harness loaded them:
 * below the fold, behind Bootstrap's open dialog, or MUI's transparent
 * checkbox inputs, where it would record the box around the step's element.
 * So the loop runs on the element itself: the one deviation from how
 * Selenium IDE runs.
 */
export function seleniumLocator(element: Element): string | undefined {
  for (const name of LocatorBuilders.order) {
    try {
      const built = builders.buildWith(name, element);
      if (!built) continue;
      const locator = String(built);
      if (builders.findElement(locator) === element) return locator;
    } catch {
      // As buildAll does: a builder that throws makes no locator.
    }
  }
  return undefined;
}

/** The locator's first match in this document, by Selenium IDE's own lookup. */
export function seleniumFind(locator: string): Element | null {
  return builders.findElement(locator);
}

/**
 * Selenium IDE 4.1.0-beta.3, from vendor/selenium-ide. It records several
 * locators and plays the first, taking its first match. The others are
 * kept as fallbacks it never tries: the loop that tried them is commented
 * out in `elementIsLocated`, in @seleniumhq/side-runtime's webdriver.js.
 */
export const seleniumIde: SelectorBaseline = {
  name: "selenium-ide",
  testTool: true,
  record: (element) => ownCopy(element.ownerDocument).seleniumLocator(element),
  find: (locator, within) => ownCopy(within).seleniumFind(locator),
};
