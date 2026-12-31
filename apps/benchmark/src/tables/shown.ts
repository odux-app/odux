import type { FixedBy } from "./known-breaks.ts";

/**
 * A look where the engine showed an element and the right answer was
 * nothing, as a list in known-breaks.ts names it, and whether the engine
 * was flagged for the author to confirm.
 *
 * Two lists hold such looks: the steps shown on another page of their app
 * (wrong-page.ts), and the steps shown where their element is gone
 * (gone.ts). Each keeps the looks with no flag apart from the flagged
 * ones, since without a flag nothing tells the author, which is the worse
 * of the two.
 */
export interface Shown {
  /** The step and what was changed, as the list names it (see breakKey). */
  readonly key: string;
  /** Whether the engine showed it only by following a recorded selector, flagged for the author. */
  readonly flagged: boolean;
}

/** A list of looks where the engine shows an element that isn't the step's, by outcome. */
export interface ShownList {
  /**
   * Shown with no flag, so nothing tells the author. One that moves here
   * from `flagged` fails the check, so it can't get worse unnoticed.
   */
  readonly unflagged: Readonly<Record<string, FixedBy>>;
  /** Shown only flagged for the author to confirm. */
  readonly flagged: Readonly<Record<string, FixedBy>>;
}

/** How a run's looks compare with the list of them. */
export interface ShownReport {
  readonly shown: readonly Shown[];
  /** Looks the list doesn't have. */
  readonly unlisted: readonly Shown[];
  /**
   * Looks the list has under the other outcome. Most often one the engine
   * showed flagged now shows with no flag, which is worse.
   */
  readonly changed: readonly Shown[];
  /** Listed looks the run no longer has, or that are gone. */
  readonly gone: readonly string[];
}

export function compareShown(shown: readonly Shown[], known: ShownList): ShownReport {
  const listed = (key: string): boolean | undefined =>
    Object.hasOwn(known.flagged, key)
      ? true
      : Object.hasOwn(known.unflagged, key)
        ? false
        : undefined;
  const found = new Set(shown.map(({ key }) => key));
  return {
    shown,
    unlisted: shown.filter(({ key }) => listed(key) === undefined),
    changed: shown.filter(({ key, flagged }) => (listed(key) ?? flagged) !== flagged),
    gone: [...Object.keys(known.unflagged), ...Object.keys(known.flagged)].filter(
      (key) => !found.has(key),
    ),
  };
}

/**
 * What a report needs someone to do, one line each, or nothing when the
 * run shows elements exactly where the list says. `where` names the looks,
 * as "on another page".
 */
export function shownProblems({ unlisted, changed, gone }: ShownReport, where: string): string[] {
  const describe = ({ key, flagged }: Shown) =>
    `${key}: the engine shows it ${flagged ? "flagged" : "with no flag"}`;
  return [
    ...unlisted.map(
      (shown) => `Newly shown ${where}, fix it or list it with its ticket: ${describe(shown)}`,
    ),
    ...changed.map((shown) => `Listed under the other outcome, move it: ${describe(shown)}`),
    ...gone.map((key) => `No longer shown ${where}, take it off the list: ${key}`),
  ];
}
