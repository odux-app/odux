import type { Fixture, TextChange } from "../fixtures.ts";
import type { StepMutation } from "../harness/harness.ts";
import type { CapturedStep, RenamedSection } from "../results.ts";

/**
 * Renames each named section the steps sit in, one at a time, as a release
 * rewords a heading: the form named Profile becomes Your profile, the
 * dialog named Share this dashboard becomes Share dashboard, as the page's
 * page.ts declares. Every step's element is still on the page, so the right
 * answer for each is its own element.
 *
 * It counts what the section rule costs (src/scoring/section.ts in engine-core,
 * ODUX-67): a step whose named sections are all renamed sits in none of
 * them, so the engine doesn't take it on its score, and shows it flagged
 * where a recorded selector finds it. A selector reads no names, so each
 * baseline finds what it found on the unchanged page.
 *
 * Every fixture whose steps sit in a named section declares a rename for
 * each, so none is left out; a case page that declares none has nothing
 * to change.
 */
export const renameSection: StepMutation = {
  name: "rename-section",
  changes: (fixture, steps) => {
    const renames = fixture.declares.sections ?? [];
    if (fixture.kind === "app") checkEverySection(fixture, renames, steps);
    return renames.map((rename) => ({
      step: null,
      apply: async ({ page }): Promise<RenamedSection> => {
        await page.evaluate((change) => window.dapBench.renameSection(change), rename);
        return { type: "section", step: null, from: rename.from, to: rename.to };
      },
    }));
  },
};

/** A fixture declares a rename for each named section a step sits in, and for no other. */
function checkEverySection(
  fixture: Fixture,
  renames: readonly TextChange[],
  steps: readonly CapturedStep[],
): void {
  const named = new Set(
    steps.flatMap(({ fingerprint }) =>
      (fingerprint.signals.containerChain ?? []).flatMap(({ name }) => (name ? [name] : [])),
    ),
  );
  const declared = new Set(renames.map(({ from }) => from));
  const missing = [...named].filter((name) => !declared.has(name));
  const unknown = [...declared].filter((name) => !named.has(name));
  if (missing.length > 0 || unknown.length > 0) {
    throw new Error(
      `${fixture.name}'s page.ts must declare a rename in \`sections\` for each named section ` +
        "its steps sit in. " +
        [
          missing.length > 0 ? `Missing: ${missing.join(", ")}.` : "",
          unknown.length > 0 ? `No step sits in: ${unknown.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
    );
  }
}
