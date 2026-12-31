import { classTables, type ClassTable } from "./classes.ts";
import { findsTable, type FindsTable } from "./finds.ts";
import { findShownWhereGone, type ShownWhereGone } from "./gone.ts";
import { groupsTable, totalsOf, type GroupsTable, type GroupTotals } from "./groups.ts";
import {
  flaggedUnchanged,
  knownBreaks,
  knownMisses,
  knownProductBreaks,
  shownOnAnotherPage,
  shownWhereGone,
  type FixedBy,
} from "./known-breaks.ts";
import { findMisses, type Miss } from "./miss.ts";
import { pairTable, type PairedTable } from "./paired.ts";
import { byRoute, findBreaks, type ParityBreak } from "./parity.ts";
import { recordTable, type RecordTable } from "./records.ts";
import { findProductBreaks, type ProductBreak } from "./product-breaks.ts";
import type { BenchmarkResults } from "../results.ts";
import { routesTable, type RoutesTable } from "./routes.ts";
import { unchangedTable, type UnchangedTable } from "./unchanged.ts";
import { readFirstRuns, stillUntuned, untunedFixtures, type UntunedFixture } from "./untuned.ts";
import { virtualizedTable, type CapturedOn, type VirtualizedTable } from "./virtualized.ts";
import { findWrongPages, type WrongPage } from "./wrong-page.ts";
import { wrapTable, type WrapTable } from "./wraps.ts";

/**
 * A run's results as the tables the results page renders. The launch
 * stands on these numbers, so the report must not flatter the engine:
 *
 * - No rate is averaged across mutation classes, and none is stored. Every
 *   table holds counts, each beside the looks it is out of. We choose how
 *   many looks each mutation makes, so an average over them would be one we
 *   chose too.
 * - Nothing is counted as right only where the step's element is gone, and
 *   every element shown there is a wrong one, flagged or not.
 * - What the engine pays for on purpose is beside what it buys: the label
 *   rewrites beside the removals, and the abstains on unchanged pages
 *   beside the wrong elements after each change.
 * - Every figure says whose page has the change: the changes every end
 *   user sees, another customer's rows, or the author's own records
 *   (groups.ts).
 * - The case pages, which are written to break, are in no total, and are
 *   shown apart rather than dropped. So are the fixtures the engine was
 *   never tuned on (untuned.ts), which say how it does on a page it has
 *   never seen, and the version of a fixture run with no route stated,
 *   which is never added to the fixture (routes.ts).
 *
 * It is made from the results alone, and the checked-in first runs of the
 * untuned fixtures, so the same results give the same report byte for
 * byte, and `pnpm bench` prints its tables from it: what is printed, what
 * is written and what the page shows can't differ.
 */
export interface Report {
  /** What the run measured, as the results name it, and the commit that reproduces it. */
  readonly run: Pick<
    BenchmarkResults,
    | "seed"
    | "without"
    | "delivered"
    | "engineHash"
    | "engineVersion"
    | "commit"
    | "browser"
    | "products"
  >;
  /**
   * The fixtures, realistic apps, in the order they ran, but for those the
   * engine was never tuned on and those run with no route stated. Every
   * total is theirs.
   */
  readonly fixtures: readonly string[];
  /** The case pages, each written to reproduce one step the engine got wrong. */
  readonly cases: readonly string[];
  /**
   * The main goal's three counts by whose page has the change, the
   * figures the results page leads with (groups.ts).
   */
  readonly groups: GroupsTable;
  /** Every engine's verdicts for every mutation class and fixture (classes.ts). */
  readonly classes: readonly ClassTable[];
  /**
   * The main goal's first two counts beside each baseline: what it finds
   * that the engine finds too, and what it misses that the engine finds,
   * each by what the engine went on (finds.ts).
   */
  readonly finds: FindsTable;
  /** Label rewrites beside removals of the same steps (paired.ts). */
  readonly paired: PairedTable;
  /** A virtualized list at the top and scrolled, by how its steps were captured (virtualized.ts). */
  readonly virtualized: Readonly<Record<CapturedOn, VirtualizedTable>>;
  /** Each change to a step's record, counted apart, on the steps that had twins (records.ts). */
  readonly records: RecordTable;
  /**
   * The wrapped and moved steps, the steps that had twins counted apart, by
   * what decided each (wraps.ts).
   */
  readonly wraps: WrapTable;
  /**
   * Each step looked for on another project's page, fixture by fixture,
   * by what says which part of the path names the project (routes.ts).
   */
  readonly routes: RoutesTable;
  /**
   * The unchanged pages fixture by fixture, with every abstain and flag
   * there, beside the main goal's third count: each engine's wrong elements
   * by kind of change (unchanged.ts).
   */
  readonly unchanged: UnchangedTable;
  /**
   * The fixtures the engine was never tuned on that ran, each with its
   * looks by group now, and in its first run. One still untuned is in none
   * of the tables above. One tuned since is in them too.
   */
  readonly untuned: readonly UntunedReport[];
  /** Every step a baseline finds and the engine doesn't (parity.ts). */
  readonly parityBreaks: readonly ParityBreak[];
  /**
   * The same on each fixture's `-unstated` version, run with nothing
   * stated, which is kept apart from parity (known-breaks.ts's
   * unstatedBreaks).
   */
  readonly unstatedBreaks: readonly ParityBreak[];
  /** Every step the engine misses that no baseline finds either (miss.ts). */
  readonly misses: readonly Miss[];
  /** Every step the engine shows on another page of its app (wrong-page.ts). */
  readonly shownOnAnotherPage: readonly WrongPage[];
  /** Every step the engine shows after a change took its element away (gone.ts). */
  readonly shownWhereGone: readonly ShownWhereGone[];
  /**
   * Every step a real product shows on the right element and the engine
   * doesn't (product-breaks.ts). Left out of a run with no product.
   */
  readonly productBreaks?: readonly ProductBreak[];
  /**
   * The tickets that fix each look in the lists above, or that decided one
   * shown flagged on purpose, by its key, as the lists in known-breaks.ts
   * hold them. A look no list holds has none, and fails CI.
   */
  readonly tickets: Readonly<Record<string, FixedBy>>;
}

/** An untuned fixture, with what its first run and this one counted (groups.ts). */
export interface UntunedReport extends UntunedFixture {
  readonly now: GroupTotals;
  /** Null where the checked-in first runs don't have it yet. */
  readonly first: GroupTotals | null;
}

export function buildReport(
  results: BenchmarkResults,
  untuned: readonly UntunedFixture[] = untunedFixtures,
  firstRuns: Readonly<Record<string, GroupTotals>> = readFirstRuns(),
): Report {
  const { seed, without, delivered, engineHash, engineVersion, commit, browser, cases, products } =
    results;
  const { rows } = results;
  // In no total: the fixtures still untuned, and each run with no route
  // stated, whose looks are its fixture's but under another-project.
  const apart = new Set([...stillUntuned(untuned), ...(results.unstated ?? [])]);
  const tuned: BenchmarkResults = {
    ...results,
    notApplicable: results.notApplicable.filter(({ fixture }) => !apart.has(fixture)),
    rows: rows.filter(({ fixture }) => !apart.has(fixture)),
  };
  const ran = new Set([...rows, ...results.notApplicable].map(({ fixture }) => fixture));
  const byStatedRoute = byRoute(results);
  const lists = {
    parityBreaks: findBreaks(byStatedRoute.stated),
    unstatedBreaks: findBreaks(byStatedRoute.unstated),
    misses: findMisses(rows),
    shownOnAnotherPage: findWrongPages(rows),
    shownWhereGone: findShownWhereGone(rows),
    ...(products ? { productBreaks: findProductBreaks(rows) } : {}),
  };
  return {
    run: {
      seed,
      without,
      ...(delivered ? { delivered } : {}),
      engineHash,
      engineVersion,
      commit,
      browser,
      ...(products ? { products } : {}),
    },
    fixtures: [...ran].filter((fixture) => !cases.includes(fixture) && !apart.has(fixture)),
    cases,
    groups: groupsTable(tuned),
    classes: classTables(tuned),
    finds: findsTable(tuned),
    paired: pairTable(tuned),
    virtualized: {
      whole_list: virtualizedTable(tuned, "whole_list"),
      virtualized_list: virtualizedTable(tuned, "virtualized_list"),
    },
    records: recordTable(tuned),
    wraps: wrapTable(tuned),
    routes: routesTable(results),
    unchanged: unchangedTable(tuned),
    untuned: untuned
      .filter(({ fixture }) => ran.has(fixture))
      .map((fixture) => ({
        ...fixture,
        now: totalsOf(
          groupsTable({ ...results, rows: rows.filter((row) => row.fixture === fixture.fixture) }),
        ),
        first: firstRuns[fixture.fixture] ?? null,
      })),
    ...lists,
    tickets: ticketsFor([
      ...lists.parityBreaks,
      ...lists.misses,
      ...lists.shownOnAnotherPage,
      ...lists.shownWhereGone,
      ...(lists.productBreaks ?? []),
    ]),
  };
}

/** Each listed look's tickets, from every list in known-breaks.ts that holds it. */
function ticketsFor(listed: readonly { readonly key: string }[]): Record<string, FixedBy> {
  const lists = [
    knownBreaks.findsNothing,
    knownBreaks.pointsElsewhere,
    knownMisses.findsNothing,
    knownMisses.pointsElsewhereFlagged,
    knownMisses.pointsElsewhereSilently,
    flaggedUnchanged,
    shownOnAnotherPage.unflagged,
    shownOnAnotherPage.flagged,
    shownWhereGone.unflagged,
    shownWhereGone.flagged,
    ...Object.values(knownProductBreaks),
  ];
  const tickets: Record<string, FixedBy> = {};
  for (const { key } of listed) {
    const found = lists.flatMap((list) => (Object.hasOwn(list, key) ? (list[key] ?? []) : []));
    const [first, ...rest] = [...new Set(found)];
    if (first) tickets[key] = [first, ...rest];
  }
  return tickets;
}

/**
 * Where the benchmark's own test keeps the report of its full run
 * (parity.test.ts), which the results page is deployed from.
 */
export const ciReport = new URL("../../results/ci.report.json", import.meta.url);

/** Where a run's report is written: beside its results, as `latest.report.json` for `latest.json`. */
export function reportFile(resultsFile: string): string {
  return resultsFile.replace(/(\.json)?$/, ".report.json");
}
