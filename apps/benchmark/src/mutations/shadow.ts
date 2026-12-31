import type { MutationContext, PlannedChange, StepMutation } from "../harness/harness.ts";
import { shadowHows, type CapturedStep, type ShadowHow, type Wrap } from "../results.ts";
import type { TwinRow } from "../page/wrap.ts";
import { twinRows } from "./wrap.ts";

// Teams move parts of an app into web components: a design system rebuilt
// in Lit or Stencil, a widget shared between apps, a header a platform team
// ships to every product. What a component draws is in its shadow root,
// where `document.querySelector` and XPath don't reach, so every selector
// recorded before the move finds nothing there, and so do Selenium IDE's
// and Cypress's locators. Playwright's locators go into open shadow roots,
// and so does the engine's candidate walk, so both should still find the
// step (ODUX-55).
//
// The page looks as it did after each move (src/page/shadow.ts), so only
// its structure changes. A shadow host is one more level between a step
// and its row, as a wrapper is (wrap.ts), and the engine tells a step from
// its twins by its row, read a fixed number of levels up through shadow
// hosts. So a step that had twins at capture is moved on every row, as a
// template made a component is, and with its element alone, the host sits
// inside each row, between the step and its row.
//
// Closed shadow roots are left out: the snippet can't read them, so their
// elements are never candidates, a known limit. The virtualized version of a fixture is
// left out too, as wrap leaves it out, and every step on it runs on the
// fixture it is a version of.

/**
 * Moves each step's element, its nearest ancestor that can be moved, or it
 * with its siblings, into an open shadow root on a new element, one change
 * at a time, each on a page of its own. A step that had twins is moved on
 * every row. Any other step is moved alone, and its element and its
 * siblings are moved on each element like it too, as each link of a nav
 * made a component.
 */
export const shadowDom: StepMutation = {
  name: "shadow-dom",
  changes: (fixture, steps) => {
    if (fixture.virtualizedOnLoad) return [];
    const rows = twinRows(steps);
    return steps.flatMap((captured): PlannedChange[] => {
      const twins = captured.fingerprint.twins !== undefined;
      const plans: (readonly [ShadowHow, boolean])[] = twins
        ? shadowHows.map((how) => [how, true] as const)
        : [
            ...shadowHows.map((how) => [how, false] as const),
            ["element", true] as const,
            ["siblings", true] as const,
          ];
      return plans.map(([how, everyCopy]) => ({
        step: captured.step,
        apply: (context) => moveIt(context, captured, how, everyCopy, rows),
      }));
    });
  },
};

async function moveIt(
  { page }: MutationContext,
  { step, fingerprint }: CapturedStep,
  how: ShadowHow,
  everyCopy: boolean,
  rows: readonly TwinRow[],
): Promise<Wrap | "not_applicable"> {
  const made = await page.evaluate(([s, h, e, r]) => window.dapBench.moveIntoShadow(s, h, e, r), [
    step,
    how,
    everyCopy,
    rows,
  ] as const);
  if ("refused" in made) return "not_applicable";
  return {
    type: "wrap",
    step,
    how,
    everyCopy,
    twins: fingerprint.twins !== undefined,
    ...made,
    shadow: true,
  };
}
