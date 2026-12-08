import { flaggedUnchanged, type FixedBy } from "./known-breaks.ts";
import { identity } from "./mutations/identity.ts";
import { breakKey } from "./parity.ts";
import type { ResultRow } from "./results.ts";

/**
 * Steps the engine shows on an unchanged page only by following a recorded
 * selector, flagged for the author, against the list of them in known-breaks.ts.
 *
 * On a changed page, the flag is the point: a relabel the score can't vouch
 * for, shown as competitors show it, and put to the author. On an unchanged
 * page, the author is asked about something nobody changed, so each such
 * step is a bug until better evidence resolves it on its score. The list
 * holds them with the tickets that will, and only shrinks.
 */
export interface FlaggedReport {
  /** Every step flagged under the identity mutation, as `fixture · identity · step`. */
  readonly flagged: readonly string[];
  /** Flagged steps the list doesn't have. */
  readonly unlisted: readonly string[];
  /**
   * Listed steps the run doesn't flag: the engine now resolves them on its
   * score, or doesn't show them, which the parity check catches, or the
   * step is gone.
   */
  readonly gone: readonly string[];
}

export function checkFlagged(
  rows: readonly ResultRow[],
  known: Readonly<Record<string, FixedBy>> = flaggedUnchanged,
): FlaggedReport {
  const flagged = rows
    .filter(
      (row) =>
        row.engine === "fingerprint" && row.mutation === identity.name && row.followed !== null,
    )
    .map(breakKey);
  const found = new Set(flagged);
  return {
    flagged,
    unlisted: flagged.filter((key) => !Object.hasOwn(known, key)),
    gone: Object.keys(known).filter((key) => !found.has(key)),
  };
}

/** What a report needs someone to do, one line each, or nothing when it matches the list. */
export function flaggedProblems({ unlisted, gone }: FlaggedReport): string[] {
  return [
    ...unlisted.map(
      (key) => `Newly flagged on an unchanged page, fix it or list it with its ticket: ${key}`,
    ),
    ...gone.map((key) => `No longer flagged on an unchanged page, take it off the list: ${key}`),
  ];
}
