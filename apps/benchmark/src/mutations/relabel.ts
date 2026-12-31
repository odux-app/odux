import type { Fixture, Rewrite } from "../fixtures.ts";
import type { PlannedChange, StepMutation } from "../harness/harness.ts";
import { hasStableId, type CapturedStep, type Relabel } from "../results.ts";
import { rewriteKind } from "./rewrite-kind.ts";

/**
 * Rewords each step's label in turn, as a release does, from the rewrites
 * the page's page.ts declares: Save becomes Save changes, with its classes
 * and place unchanged, as do the step's lookalikes on other rows. A rewrite
 * that declares a restyle runs a second time with the element's classes
 * swapped too, as a redesign does.
 *
 * Without a stable id, the engine can't tell a renamed Save from another
 * button in Save's place, which is what the remove mutation measures. So
 * both run on the same steps, and are read side by side (src/tables/paired.ts).
 * Every fixture declares a rewrite or null for each step; a case page that
 * declares none has nothing to change.
 */
export const relabel: StepMutation = {
  name: "relabel",
  changes: (fixture, steps) => {
    const { relabel: rewrites } = fixture.declares;
    if (!rewrites) {
      if (fixture.kind === "app") {
        throw new Error(
          `${fixture.name} declares no relabel in its page.ts. Every fixture says how a release ` +
            "rewords each step's label, so the rewrites run on the steps removals do.",
        );
      }
      return [];
    }
    checkEveryStep(fixture, rewrites, steps);
    return steps.flatMap((captured) => {
      const rewrite = rewrites[captured.step];
      if (!rewrite) return [];
      const plain = rewordStep(captured, rewrite, false);
      return rewrite.restyle ? [plain, rewordStep(captured, rewrite, true)] : [plain];
    });
  },
};

export function rewordStep(
  captured: CapturedStep,
  rewrite: Rewrite,
  restyled: boolean,
): PlannedChange {
  const { step } = captured;
  const { from, to, restyle = [], lookalikes } = rewrite;
  const apply: PlannedChange["apply"] = async ({ page, fixture }): Promise<Relabel> => {
    // A page of web components says which attributes they are worded in.
    await page.evaluate(
      ([s, change, others, attributes]) =>
        window.dapBench.rewordLabel(s, change, others, attributes),
      [step, { from, to }, lookalikes, fixture.declares.labelAttributes ?? []] as const,
    );
    if (restyled) {
      await page.evaluate(([s, swaps, others]) => window.dapBench.swapClasses(s, swaps, others), [
        step,
        restyle,
        lookalikes,
      ] as const);
    }
    return {
      type: "relabel",
      step,
      from,
      to,
      kind: rewriteKind(from, to),
      restyled,
      stableId: hasStableId(captured),
    };
  };
  return { step, apply };
}

/** A page that declares rewrites names each of its steps, and no other. */
function checkEveryStep(
  fixture: Fixture,
  rewrites: Readonly<Record<string, Rewrite | null>>,
  steps: readonly CapturedStep[],
): void {
  const names = new Set(steps.map(({ step }) => step));
  const missing = [...names].filter((step) => !Object.hasOwn(rewrites, step));
  const unknown = Object.keys(rewrites).filter((step) => !names.has(step));
  if (missing.length > 0 || unknown.length > 0) {
    throw new Error(
      `${fixture.name}'s page.ts must declare a rewrite or null for each of its steps. ` +
        [
          missing.length > 0 ? `Missing: ${missing.join(", ")}.` : "",
          unknown.length > 0 ? `Not steps on the page: ${unknown.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
    );
  }
}
