import type { PageMutation } from "../harness/harness.ts";
import type { Renumber } from "../results.ts";
import { seededRandom } from "../page/random.ts";

/**
 * A release that adds a component near the top of the page, which takes
 * a number from the framework as it renders: React's `useId` called in a
 * new menu, or one more Angular Material field. Every id the framework
 * numbered after it moves on, and so does every attribute that refers to
 * one. See src/page/renumber-ids.ts. Not applicable to a page with no such
 * id.
 *
 * A recorder that saved `#radix-_r_5_` then finds nothing, or the element
 * that now has that id. Capture leaves such ids out of the ones the engine
 * scores (ODUX-100 and the tickets before it), though the CSS selector it
 * records may be made of one, and this is the change that shows what
 * leaving them out buys.
 *
 * Every id moves by the same amount, from 1 to 6, drawn from the seed: a
 * component calls `useId` once to three times (Radix's dialog calls it for
 * its content, title and description), and a release adds one or two.
 */
export const renumberIds: PageMutation = {
  name: "renumber-ids",
  apply: async ({ page, seed }) => {
    const by = amount(seed);
    const ids = await page.evaluate((b) => window.dapBench.renumberIds(b), by);
    return ids === 0 ? "not_applicable" : { type: "renumber", step: null, by, ids };
  },
};

/** How far every id moves on under the seed. */
export function amount(seed: number): Renumber["by"] {
  return 1 + Math.floor(seededRandom(seed)() * 6);
}
