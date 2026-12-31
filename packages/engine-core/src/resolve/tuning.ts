import type { ResolveOptions } from "./resolve.ts";
import type { Thresholds } from "./thresholds.ts";
import type { Weights } from "../scoring/weights.ts";

/** The weights and thresholds a flow delivered, as `resolve` takes them. */
export interface Tuning {
  readonly weights: NonNullable<ResolveOptions["weights"]>;
  readonly thresholds: NonNullable<ResolveOptions["thresholds"]>;
}

/** The most each weight may be: any amount, from zero. */
const weightTops: Readonly<Record<keyof Weights, number>> = {
  highest: Infinity,
  high: Infinity,
  medium: Infinity,
  low: Infinity,
};

/** The most each threshold may be. The margin and the name's closeness are shares, from 0 to 1. */
const thresholdTops: Readonly<Record<keyof Thresholds, number>> = {
  margin: 1,
  minimumEvidence: Infinity,
  minimumNameSimilarity: 1,
};

/** An object's own fields, or none for anything that isn't an object. */
function fieldsOf(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
  // The fields of an object, each still unknown.
  return value as Readonly<Record<string, unknown>>;
}

/** The values of `given` this engine can use: under a name it knows, a number from zero to its top. */
function usable<Name extends string>(
  given: unknown,
  tops: Readonly<Record<Name, number>>,
): Partial<Record<Name, number>> {
  const fields = fieldsOf(given);
  const taken: Partial<Record<Name, number>> = {};
  for (const name in tops) {
    const value = fields[name];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    if (value >= 0 && value <= tops[name]) taken[name] = value;
  }
  return taken;
}

/**
 * Reads the weights and thresholds delivered with a flow (`engine` on a
 * flow, EngineTuning in flow-schema), as the options `resolve` and `anchor`
 * take.
 *
 * The values an engine is built with are its defaults (weights.ts,
 * thresholds.ts). An engine pinned with an integrity hash, bundled from npm
 * or shipped inside a mobile app keeps those for years, so a tuning that
 * shows a broken step again would never reach it. Delivered with each flow,
 * it reaches every engine the next time the flow is fetched.
 *
 * The cost is that a bad value reaches every engine at once, and what comes
 * with a flow was published long after this engine was built, by a server
 * it can't check. So a value is taken only where this engine can use it: a
 * number, under a name it knows, from zero to the most that name allows.
 * Anything else is left out and the engine's own default stands for it, the
 * other values still taken: a margin of "0.2" as text, of 1.5, or of the
 * Infinity that JSON's 1e999 parses to never changes how an element is
 * found. A flow that delivers nothing gives two empty lists, which is the
 * engine as it was built.
 *
 * Nothing here says a value is a good one. A margin of 0 is in range and
 * would have the engine pick between lookalikes on any lead at all, so a
 * change to a delivered value is measured on the benchmark before it is
 * delivered, and the margin is never lowered to resolve more often.
 */
export function tuningOf(delivered: unknown): Tuning {
  const { weights, thresholds } = fieldsOf(delivered);
  return { weights: usable(weights, weightTops), thresholds: usable(thresholds, thresholdTops) };
}
