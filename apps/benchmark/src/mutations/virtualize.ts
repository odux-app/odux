import type { PageMutation, StepMutation } from "../harness/harness.ts";
import type { Scroll } from "../results.ts";

// When a long list gets slow, a team virtualizes it: only the rows in view
// are on the page, plus a few either side. A step on a row out of view then
// has no element until the user scrolls to it, so each such step is read
// twice, under two mutations, and the results keep them apart: with the
// list at the top, where a user opens the page, and after scrolling to its
// row. How the list is virtualized is in src/page/virtualize.ts.
//
// A selector recorded on the whole list counts rows, and once the list is
// virtualized it counts only the rows on the page. On shadcn-inbox, the CSS
// selector for email 3 ends in `:nth-child(3)`. Scrolled to email 60, rows
// 52 to 68 are on the page, so it finds email 54: a wrong element, silent
// for a selector. The right answer there is nothing, which the engine
// gives: it follows a recorded selector where its score can't decide (rule
// 5), but not into a slot whose row is numbered as another (row.ts in
// engine-core), and email 54 is numbered 53 where email 3 was the third.
// With the list at the top, the selector for email 60 asks for a 60th row
// where there are 11, and finds nothing, which is right.
//
// The same list is also a fixture of its own, virtualized as it loads
// (shadcn-inbox-virtualized), for the steps an author captures after the
// team virtualized it. There this mutation has nothing to change, and
// virtualize-scrolled scrolls the list the app drew.

/**
 * Virtualizes the long list the page's page.ts declares, with the list left
 * at the top. Not applicable to a page that declares none, nor to one
 * virtualized as it loads, where the unchanged page is this.
 */
export const virtualize: PageMutation = {
  name: "virtualize",
  apply: async ({ page, fixture }) => {
    const { virtualize: declared } = fixture.declares;
    if (!declared || fixture.virtualizedOnLoad) return "not_applicable";
    await page.evaluate((list) => window.dapBench.virtualizeList(list), declared);
    return "applied";
  },
};

/**
 * Virtualizes the same list, then scrolls it until one step's row is in
 * view, once for each step on a row, each on a page of its own. Every step
 * is looked for after each scroll: a step on a row far from the one in view
 * has no element, as at the top.
 */
export const virtualizeScrolled: StepMutation = {
  name: "virtualize-scrolled",
  changes: (fixture, steps) => {
    const { virtualize: declared } = fixture.declares;
    if (!declared) return [];
    const captured = new Set(steps.map(({ step }) => step));
    const unknown = declared.steps.filter((step) => !captured.has(step));
    if (unknown.length > 0) {
      throw new Error(
        `${fixture.name}'s page.ts names steps on its list that aren't on the page: ` +
          `${unknown.join(", ")}.`,
      );
    }
    return declared.steps.map((step) => ({
      step,
      apply: async ({ page }): Promise<Scroll> => {
        await page.evaluate((list) => window.dapBench.virtualizeList(list), declared);
        const index = await page.evaluate((s) => window.dapBench.scrollToRow(s), step);
        return { type: "scroll", step, row: index + 1 };
      },
    }));
  },
};
