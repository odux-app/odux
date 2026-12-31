import type { AbstainReason } from "@odux/engine-core";
import { knownMisses, type KnownMisses } from "./known-breaks.ts";
import { notShown, onceUnderIdentity, type NotShown } from "./parity.ts";
import type { ResultRow } from "../results.ts";

/**
 * The second of the three counts the engine is held to: where a
 * selector fails on an element that is still on the page, ours finds it
 * too. A step the engine doesn't show there is a miss, and a bug, though no
 * selector-based DAP shows that guide either.
 *
 * The parity check sees only the steps a baseline finds. This one sees the
 * rest: with two rows added above MUI's grid, every selector recorded for
 * record 3's checkbox finds record 1's, and the engine once showed nothing
 * for it. No baseline was right, so parity held, and the step was missed
 * all the same, until the record's key found it (ODUX-72).
 */
export interface Miss {
  /** The step and what was changed, as the list of known misses names it (see breakKey). */
  readonly key: string;
  /** What the engine did instead, named as the list in KnownMisses that holds it. */
  readonly outcome: keyof KnownMisses;
  /** Why it abstained, or null when it pointed at another element. */
  readonly reason: AbstainReason | null;
}

/**
 * Every step in the results that the engine misses while its element is on
 * the page and no baseline finds it either. One a baseline finds is a
 * parity break, and stays on that list, so no step is on both.
 *
 * As for the breaks, a step the change didn't touch that is missed just as
 * it is on the unchanged page is listed once, under identity.
 */
export function findMisses(rows: readonly ResultRow[]): Miss[] {
  const misses = notShown(rows).filter(({ rightBy }) => rightBy.length === 0);
  return onceUnderIdentity(misses, outcomeOf).map((miss): Miss => ({
    key: miss.key,
    outcome: outcomeOf(miss),
    reason: miss.engine.reason,
  }));
}

function outcomeOf({ engine }: NotShown): keyof KnownMisses {
  if (engine.verdict === "nothing") return "findsNothing";
  return engine.followed === null ? "pointsElsewhereSilently" : "pointsElsewhereFlagged";
}

/** How a run's misses compare with the list of known misses. */
export interface MissReport {
  readonly misses: readonly Miss[];
  /** Misses the list doesn't have. */
  readonly unlisted: readonly Miss[];
  /**
   * Misses the list has under another outcome. Most often a step the engine
   * showed nothing for now points at another element, which is worse.
   */
  readonly changed: readonly Miss[];
  /**
   * Listed misses the run doesn't have: the engine now finds the element, a
   * baseline does, which makes it a parity break, or the step is gone.
   */
  readonly gone: readonly string[];
}

const outcomes = ["findsNothing", "pointsElsewhereFlagged", "pointsElsewhereSilently"] as const;

export function checkMisses(rows: readonly ResultRow[], known = knownMisses): MissReport {
  const misses = findMisses(rows);
  const listed = (key: string) => outcomes.find((outcome) => Object.hasOwn(known[outcome], key));
  const found = new Set(misses.map(({ key }) => key));
  return {
    misses,
    unlisted: misses.filter(({ key }) => listed(key) === undefined),
    changed: misses.filter(({ key, outcome }) => (listed(key) ?? outcome) !== outcome),
    gone: outcomes
      .flatMap((outcome) => Object.keys(known[outcome]))
      .filter((key) => !found.has(key)),
  };
}

/**
 * What a report needs someone to do, one line each, or nothing when the run
 * misses exactly where the list says.
 */
export function missProblems({ unlisted, changed, gone }: MissReport): string[] {
  return [
    ...unlisted.map((miss) => `New miss, fix it or list it with its ticket: ${describe(miss)}`),
    ...changed.map((miss) => `Listed under another outcome, move it: ${describe(miss)}`),
    ...gone.map((key) => `No longer a miss, take it off the list: ${key}`),
  ];
}

const did: Readonly<Record<Exclude<keyof KnownMisses, "findsNothing">, string>> = {
  pointsElsewhereFlagged: "points at another element, flagged",
  pointsElsewhereSilently: "points at another element with no flag",
};

function describe({ key, outcome, reason }: Miss): string {
  const engine = outcome === "findsNothing" ? `finds nothing (${reason})` : did[outcome];
  return `${key}: the engine ${engine}, its element is on the page, and no baseline finds it`;
}
