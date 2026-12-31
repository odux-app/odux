import type { StepMutation } from "../harness/harness.ts";
import { hasStableId, type Removal } from "../results.ts";

/**
 * Removes each step's element in turn, as a release that drops a control
 * does. The right answer for its step is then nothing, and pointing at
 * whatever moved into its place is the false positive the engine exists to
 * prevent. Every step is removed, so no case is hand-picked.
 *
 * Each removal says whether a neighbour slid into the slot, since a
 * positional selector points at it there and rightly finds nothing
 * otherwise; a rate over both would hide each. The label rewrites run on
 * the same steps and are read beside these (src/tables/paired.ts).
 */
export const remove: StepMutation = {
  name: "remove",
  changes: (_fixture, steps) =>
    steps.map((captured) => ({
      step: captured.step,
      apply: async ({ page }): Promise<Removal> => {
        const { step, selectors } = captured;
        const slot = await page.evaluate(([s, path]) => window.dapBench.removeStep(s, path), [
          step,
          selectors["nth-child-path"],
        ] as const);
        return { type: "removal", step, slot, stableId: hasStableId(captured) };
      },
    })),
};
