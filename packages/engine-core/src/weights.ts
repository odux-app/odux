import type { WeightClass } from "@odux/flow-schema";

/**
 * The weight classes whose signals the scorer never reads. Context filters
 * (routePattern) decide which candidates are scored at all. Unscored signals
 * (recordedSelectors, row) are read only by the resolution rules that follow
 * a recorded selector.
 */
export type UnscoredWeightClass = "context_filter" | "unscored";

/** The weight classes that count towards a score. */
export type ScoredWeightClass = Exclude<WeightClass, UnscoredWeightClass>;

/** How much a full match on a signal of each class counts. */
export type Weights = Readonly<Record<ScoredWeightClass, number>>;

/**
 * Each class counts twice the one below it. So stable ids alone weigh as much
 * as role and accessible name together: when the test id points at one
 * element and the role and name at another, their scores land close together
 * and the margin check won't pick one on its score. The step then shows only
 * where the selector recorded at capture finds an element, flagged for the
 * author.
 *
 * Starting values. The M2 benchmark measures them on real mutations.
 */
export const defaultWeights: Weights = { highest: 8, high: 4, medium: 2, low: 1 };
