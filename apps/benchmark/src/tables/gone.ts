import { shownWhereGone } from "./known-breaks.ts";
import { anotherPage } from "../mutations/another-page.ts";
import { breakKey } from "./parity.ts";
import type { ResultRow } from "../results.ts";
import {
  compareShown,
  shownProblems,
  type Shown,
  type ShownList,
  type ShownReport,
} from "./shown.ts";

/**
 * Steps the engine shows on another element after a change took the
 * step's own element away, against the list of them in known-breaks.ts:
 * the main goal's third count, wrong less often than each baseline and
 * never silently.
 *
 * The right answer there is nothing, so whatever the engine points at is
 * the wrong element. A removal leaves a lookalike in the step's slot, and
 * a record replaced by a new one in its place leaves the new record's
 * button where the step's was. No baseline can be right on such a look,
 * so the parity check doesn't see it, and the check for misses looks only
 * where the step's element is on the page. This one sees the rest, and
 * the list only shrinks.
 *
 * Another page of the app is left out: wrong-page.ts holds those.
 */
export type ShownWhereGone = Shown;

/** Every step in the results that the engine shows after a change took its element away. */
export function findShownWhereGone(rows: readonly ResultRow[]): ShownWhereGone[] {
  return rows.flatMap((row) =>
    row.engine === "fingerprint" &&
    row.mutation !== anotherPage.name &&
    row.expected === null &&
    row.verdict === "wrong"
      ? [{ key: breakKey(row), flagged: row.followed !== null }]
      : [],
  );
}

export function checkShownWhereGone(
  rows: readonly ResultRow[],
  known: ShownList = shownWhereGone,
): ShownReport {
  return compareShown(findShownWhereGone(rows), known);
}

/**
 * What a report needs someone to do, one line each, or nothing when the
 * run shows steps whose element is gone exactly where the list says.
 */
export function shownWhereGoneProblems(report: ShownReport): string[] {
  return shownProblems(report, "where its element is gone");
}
