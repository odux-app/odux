import { anotherProject } from "../mutations/another-project.ts";
import type { BenchmarkResults } from "../results.ts";
import {
  count,
  emptyTally,
  tallyCells,
  tallyHeader,
  type MutableTally,
  type Tally,
} from "./tally.ts";

/**
 * Each step looked for on another project's page, fixture by fixture, by
 * what says which part of the page's path names the project: the commonest
 * case routes have, a step captured on one project's page that has to show
 * on every other project's (ODUX-98).
 *
 * A fixture whose app's router states the route's template, as Next.js's
 * app router does, is read from it. One whose router leaves nothing to
 * read, as Angular's, states its route in `data-odux-route`, as its
 * developer would write it, and runs again with nothing stated, as for a
 * customer who installed the snippet and did nothing else. The two are
 * rows of their own, never added together, and there is no total: the mix
 * of apps is ours to choose. Untuned fixtures are here too, since this is
 * the one table that shows them under this change.
 *
 * Only the fixtures are counted, never case pages, which are written to
 * break.
 */
export interface RoutesTable {
  readonly rows: readonly RoutesRow[];
}

export interface RoutesRow {
  readonly fixture: string;
  /**
   * What says which part of the path names the project: the app's router
   * (`router`), the route its developer states (`stated`), or nothing, on
   * the `-unstated` version of a fixture that states it (`unstated`).
   */
  readonly route: RouteSource;
  /** How many times a step was looked for. */
  readonly looks: number;
  readonly tally: Tally;
}

export type RouteSource = "router" | "stated" | "unstated";

export function routesTable({
  cases,
  unstated = [],
  products = [],
  rows,
}: BenchmarkResults): RoutesTable {
  const stated = new Set(unstated.map((name) => name.replace(/-unstated$/, "")));
  const routeOf = (fixture: string): RouteSource => {
    if (unstated.includes(fixture)) return "unstated";
    return stated.has(fixture) ? "stated" : "router";
  };
  const fixtures = new Map<string, { looks: number; tally: MutableTally }>();
  for (const row of rows) {
    if (row.mutation !== anotherProject.name || cases.includes(row.fixture)) continue;
    const fixture = fixtures.get(row.fixture) ?? { looks: 0, tally: emptyTally(products) };
    if (row.engine === "fingerprint") fixture.looks += 1;
    count(fixture.tally, row);
    fixtures.set(row.fixture, fixture);
  }
  return {
    rows: Array.from(fixtures, ([fixture, { looks, tally }]) => ({
      fixture,
      route: routeOf(fixture),
      looks,
      tally,
    })),
  };
}

/** What says which part of the path names the project, in words. */
export const routeSourceLabels: Readonly<Record<RouteSource, string>> = {
  router: "read from its router",
  stated: "stated by its developer",
  unstated: "nothing stated",
};

/** The table as `pnpm bench` prints it, one line per fixture, with tally.ts's columns. */
export function formatRoutesTable({ rows }: RoutesTable): string[] {
  const [first] = rows;
  if (!first) return [];
  const line = (label: string, looks: string, cells: readonly string[]) =>
    `  ${label.padEnd(56)}${looks.padStart(5)}  ${cells.join("")}`.trimEnd();
  return [
    "Another project's page, fixture by fixture, by what says which part of the path names " +
      "the project: the app's router, the route its developer states in data-odux-route, or " +
      "nothing, for a customer who installed the snippet and did nothing else. No row is " +
      "added to another. Each cell is right / wrong / nothing; flagged is right / wrong " +
      "among the engine's. The baselines have no URL rule, so they stand in for a competitor's " +
      "guide whose author wrote one.",
    line("", "looks", tallyHeader(first.tally)),
    ...rows.map(({ fixture, route, looks, tally }) =>
      line(`${fixture}, ${routeSourceLabels[route]}`, String(looks), tallyCells(tally)),
    ),
  ];
}
