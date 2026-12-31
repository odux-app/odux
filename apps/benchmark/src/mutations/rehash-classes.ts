import type { PageMutation } from "../harness/harness.ts";

/**
 * Gives every CSS-module and emotion class on the page a new hash, with its
 * stylesheets renamed to match, as the next build does. See
 * src/page/rehash-classes.ts. Not applicable to a page with no such class.
 */
export const rehashClasses: PageMutation = {
  name: "rehash-classes",
  apply: async ({ page, seed }) =>
    (await page.evaluate((s) => window.dapBench.rehashClasses(s), seed))
      ? "applied"
      : "not_applicable",
};
