import type { MutationContext, PlannedChange, StepMutation } from "../harness/harness.ts";
import { wrapHows, type CapturedStep, type Wrap, type WrapHow } from "../results.ts";
import type { TwinRow } from "../page/wrap.ts";
import { rewordStep } from "./relabel.ts";

// A redesign or a component-library upgrade wraps elements in new ones and
// moves them between parents, and changes no control: a toolbar's buttons go
// into a new button group, a form gets a wrapper for its new layout, a
// tooltip trigger goes round an icon button, each row's cell gets a flex
// container. An absolute XPath or an nth-child path breaks at the first level
// that changed, and a CSS selector that names a parent with `>` breaks too.
// The engine scores no position, so it should find the step all the same.
//
// The page looks as it did after each wrapper (src/page/wrap.ts), so only its
// structure changes. A move changes where the element is drawn, inside its
// parent, never to another part of the page.
//
// A template draws a control on every row, so a change to it changes every
// row. A step that had twins at capture is changed on every copy: each row's
// Select row checkbox is wrapped, never only the step's. The engine tells
// twins apart by their rows, and a
// wrapper between a control and its row is the case ODUX-51 fixed: the row
// the engine reads at the depth capture recorded is then the cell, not the
// row. A step with no twins is changed alone, and where elements like it sit
// beside it, as a nav's links do, it is changed with each of them too.
//
// The virtualized version of a fixture is left out. Its list is drawn by
// TanStack Virtual as the page loads, with the rows kept in their parent,
// since a change that wrapped them and virtualized them couldn't say which
// broke a step (src/page/virtualize.ts). Every step on it runs on the
// fixture it is a version of.

/**
 * Wraps each step's element, an ancestor of it, or it with its siblings, in
 * a new element, or moves it into a new parent among its siblings, one
 * change at a time, each on a page of its own.
 */
export const wrap: StepMutation = {
  name: "wrap",
  changes: (fixture, steps) => {
    if (fixture.virtualizedOnLoad) return [];
    const rows = twinRows(steps);
    return steps.flatMap((captured) => {
      const twins = captured.fingerprint.twins !== undefined;
      const plans: (readonly [WrapHow, boolean])[] = twins
        ? wrapHows.map((how) => [how, true] as const)
        : [
            ...wrapHows.map((how) => [how, false] as const),
            ["element", true] as const,
            ["siblings", true] as const,
          ];
      return plans.map(([how, everyCopy]) => ({
        step: captured.step,
        apply: (context) => wrapIt(context, captured, how, everyCopy, rows),
      }));
    });
  },
};

/**
 * Rewords each step's label and wraps its element in the same release, as a
 * redesign does both: the recorded selectors then break as well, and the
 * engine has only its fingerprint. Its own mutation, so its looks are never
 * added to the wrap mutation's or the relabel mutation's.
 *
 * The rewrites are relabel's, as each page's page.ts declares them, without
 * the restyled run: a restyle is a third change in the same release. A
 * rewrite that names lookalikes rewords a template, so every element like
 * the step's is wrapped too, as is every twin of a step that had some.
 */
export const wrapRelabel: StepMutation = {
  name: "wrap-relabel",
  changes: (fixture, steps) => {
    const { relabel: rewrites } = fixture.declares;
    if (!rewrites || fixture.virtualizedOnLoad) return [];
    const rows = twinRows(steps);
    return steps.flatMap((captured): PlannedChange[] => {
      const rewrite = rewrites[captured.step];
      if (!rewrite) return [];
      const reworded = rewordStep(captured, rewrite, false);
      const everyCopy =
        captured.fingerprint.twins !== undefined || rewrite.lookalikes !== undefined;
      return [
        {
          step: captured.step,
          apply: async (context) => {
            const change = await reworded.apply(context);
            if (change === "not_applicable" || change.type !== "relabel") return "not_applicable";
            const made = await wrapIt(context, captured, "element", everyCopy, rows);
            if (made === "not_applicable") return made;
            return { ...made, relabel: { from: change.from, to: change.to } };
          },
        },
      ];
    });
  },
};

async function wrapIt(
  { page, seed }: MutationContext,
  { step, fingerprint }: CapturedStep,
  how: WrapHow,
  everyCopy: boolean,
  rows: readonly TwinRow[],
): Promise<Wrap | "not_applicable"> {
  const made = await page.evaluate(([s, h, e, n, r]) => window.dapBench.wrapStep(s, h, e, n, r), [
    step,
    how,
    everyCopy,
    changeSeed(seed, `${step} ${how} ${everyCopy}`),
    rows,
  ] as const);
  if ("refused" in made) return "not_applicable";
  return { type: "wrap", step, how, everyCopy, twins: fingerprint.twins !== undefined, ...made };
}

/**
 * The row of each step that had twins at capture, which a change to one
 * step alone must leave as it was (wrapStep in src/page/wrap.ts).
 */
export function twinRows(steps: readonly CapturedStep[]): TwinRow[] {
  return steps.flatMap(({ step, fingerprint }) => {
    const row = fingerprint.signals.row;
    return fingerprint.twins !== undefined && row ? [{ step, depth: row.depth }] : [];
  });
}

/**
 * The run's seed mixed with what names the change, so each change's
 * randomness is its own: adding a step to a page changes no other step's
 * wrapper.
 */
export function changeSeed(seed: number, name: string): number {
  let hash = 0x811c9dc5 ^ seed;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}
