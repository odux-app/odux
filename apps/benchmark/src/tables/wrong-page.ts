import { shownOnAnotherPage } from "./known-breaks.ts";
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
 * Steps the engine shows on another page of their app, against the list of
 * them in known-breaks.ts.
 *
 * The another-page mutation opens an app's other pages, where none of the
 * steps' elements is. The right answer there is nothing, and whatever the
 * engine points at is the wrong element, in an app nobody changed. The
 * route pattern is what keeps a step to its page, so each such look is a
 * page the route failed to rule out. The list holds them with the tickets
 * that fix them, and only shrinks.
 */
export type WrongPage = Shown;

/** Every step in the results that the engine shows on a page its element isn't on. */
export function findWrongPages(rows: readonly ResultRow[]): WrongPage[] {
  return rows.flatMap((row) =>
    row.engine === "fingerprint" &&
    row.mutation === anotherPage.name &&
    row.expected === null &&
    row.verdict === "wrong"
      ? [{ key: breakKey(row), flagged: row.followed !== null }]
      : [],
  );
}

export function checkWrongPages(
  rows: readonly ResultRow[],
  known: ShownList = shownOnAnotherPage,
): ShownReport {
  return compareShown(findWrongPages(rows), known);
}

/**
 * What a report needs someone to do, one line each, or nothing when the run
 * shows steps on another page exactly where the list says.
 */
export function wrongPageProblems(report: ShownReport): string[] {
  return shownProblems(report, "on another page");
}
