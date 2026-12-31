import type { RecordedSelectorName } from "@odux/engine-core";
import type { EngineRow } from "./parity.ts";

/**
 * What the engine went on when it showed a step on an element, right or
 * wrong, from the outcome it reports. An element isn't worth the same
 * however it was come by: after a rewrite the CSS selector still finds Save
 * changes, and so does the engine, but only by following that same
 * selector, flagged. It is no better than the selector there, and its
 * author has a step to confirm.
 *
 * - `score`: its own score, past the evidence floor, the margin and the
 *   name check.
 * - `record`, `place`: a step with twins, told from them by its record,
 *   or by the place its recorded selector finds. Neither is flagged.
 * - `followed_*`: only by following that recorded selector, flagged for the
 *   author to confirm. A twin taken by its place where the step's record
 *   has left the author's list is counted here too, as `followed_css`.
 */
export type How =
  "score" | "record" | "place" | "followed_css" | "followed_positionalPath" | "followed_xpath";

export type HowCounts = Readonly<Record<How, number>>;

export const hows: readonly How[] = [
  "score",
  "record",
  "place",
  "followed_css",
  "followed_positionalPath",
  "followed_xpath",
];

/** The ways that flag the step for its author to confirm. Nobody is told of the rest. */
const flaggedHows: readonly How[] = ["followed_css", "followed_positionalPath", "followed_xpath"];

const followedBy: Readonly<Record<RecordedSelectorName, How>> = {
  css: "followed_css",
  positionalPath: "followed_positionalPath",
  xpath: "followed_xpath",
};

const chosenBy: Readonly<Record<NonNullable<EngineRow["chosenBy"]>, How>> = {
  record: "record",
  position: "place",
};

/** What the engine went on, on a look where it showed the step on an element. */
export function howShown({ followed, chosenBy: by }: EngineRow): How {
  if (followed !== null) return followedBy[followed.selector];
  return by === null ? "score" : chosenBy[by];
}

export function emptyHowCounts(): Record<How, number> {
  return {
    score: 0,
    record: 0,
    place: 0,
    followed_css: 0,
    followed_positionalPath: 0,
    followed_xpath: 0,
  };
}

/** How many looks a set of counts adds up to. */
export function sum(counts: HowCounts): number {
  return hows.reduce((all, how) => all + counts[how], 0);
}

/** How many of them the engine flagged for the author to confirm. */
export function flagged(counts: HowCounts): number {
  return flaggedHows.reduce((all, how) => all + counts[how], 0);
}
