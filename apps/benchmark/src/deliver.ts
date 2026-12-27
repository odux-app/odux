import { tuningOf, type Tuning } from "@odux/engine-core";

/**
 * The weights and thresholds a run delivers to the engine, from the text of
 * the file `--deliver` names: what a flow would carry as its `engine`,
 * `{ "weights": { "low": 0.5 }, "thresholds": { "minimumEvidence": 7 } }`.
 *
 * It is how a tuning is measured before it is delivered. A delivered value
 * reaches every installed client at once, so it is run on every fixture
 * and mutation first, and its report read against the engine's own: what
 * it shows that was missed, and what it points at that it shouldn't. A
 * file that holds the engine's own defaults gives the engine's own report.
 *
 * The engine reads them as it reads a flow's (`tuningOf`), which leaves
 * out a value it can't use and keeps its own. A run that did that silently
 * would measure the engine as built and say it measured the file, so a file
 * with anything the engine wouldn't take is refused here, by name.
 */
export function deliveredFrom(text: string, file: string): Tuning {
  let given: unknown;
  try {
    given = JSON.parse(text);
  } catch {
    throw new Error(`--deliver takes a JSON file, and ${file} isn't one.`);
  }
  const taken = tuningOf(given);
  const left = leftOut(given, taken);
  if (left.length > 0) {
    throw new Error(
      `--deliver: the engine would take nothing for ${left.join(", ")} in ${file}, and keep its ` +
        "own. It takes weights for highest, high, medium and low, from zero, and the " +
        "thresholds margin and minimumNameSimilarity, from 0 to 1, and minimumEvidence, from zero.",
    );
  }
  return taken;
}

/** Everything in the file that the engine didn't take, by where it is: `thresholds.margin`. */
function leftOut(given: unknown, taken: Tuning): string[] {
  if (typeof given !== "object" || given === null || Array.isArray(given))
    return ["the whole of it"];
  // An object's fields, each still unknown.
  return Object.entries(given as Readonly<Record<string, unknown>>).flatMap(([part, values]) => {
    if (part !== "weights" && part !== "thresholds") return [part];
    if (typeof values !== "object" || values === null || Array.isArray(values)) return [part];
    return Object.keys(values)
      .filter((name) => !(name in taken[part]))
      .map((name) => `${part}.${name}`);
  });
}
