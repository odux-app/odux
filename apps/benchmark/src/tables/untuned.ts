import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { GroupTotals } from "./groups.ts";
import type { Ticket } from "./known-breaks.ts";

/**
 * A fixture the engine was never tuned on (ODUX-117). Every engine rule
 * before it was measured on the other fixtures and changed until their
 * numbers were good, so its numbers say how the engine does on a page it
 * has never seen. Its first run was recorded as it came out. Once a rule
 * changes because of it, it counts as tuned, its rows join the other
 * fixtures' totals, and the results page says which ticket tuned it,
 * with its first run's numbers beside the ones since.
 * fixtures/README.md has how they were built.
 */
export interface UntunedFixture {
  readonly fixture: string;
  /** The first run, made before any engine change for it, with seed 1. */
  readonly firstRun: {
    /** The commit it ran at, which reproduces it. */
    readonly commit: string;
    /** The day it ran. */
    readonly date: string;
  };
  /** The ticket whose rule was changed because of it. Null while it is untuned. */
  readonly tunedBy: Ticket | null;
}

// The first two (ODUX-117).
const firstRun = { commit: "c1974c5a3c26166cc631e322ee692ab7c909f976", date: "2026-11-24" };

// The second two, before the launch (ODUX-215): a Vue app, and a page whose
// controls are web components. The commit holds the two fixtures and no
// run of them. It is on the branch of the pull request that added them,
// which GitHub keeps under the pull request once a squash merge leaves it
// off master: `git fetch origin pull/<its number>/head`.
const secondFirstRun = { commit: "495d6f13ce33fe16ad31874e754ad36bd82754d8", date: "2026-12-12" };

export const untunedFixtures: readonly UntunedFixture[] = [
  // The engine now reads a recorded selector from the row with the step's
  // record key, because its member name link showed nothing once the
  // member was edited and sorted to the end. Since ODUX-174 it counts no
  // remembered lookalike among a step's twins either, because its Delete
  // showed on the Space item around it once a release wrapped each row's
  // actions.
  { fixture: "antd-members", firstRun, tunedBy: "ODUX-173" },
  { fixture: "angular-material-users", firstRun, tunedBy: null },
  { fixture: "element-plus-deliveries", firstRun: secondFirstRun, tunedBy: null },
  // The engine now reads a web component with no role of its own as the
  // one control it draws, because each card's Settings and Preview were
  // taken for another card's once the cards moved.
  { fixture: "shoelace-articles", firstRun: secondFirstRun, tunedBy: "ODUX-229" },
];

/** The fixtures still untuned, which stay out of every total. */
export function stillUntuned(fixtures: readonly UntunedFixture[] = untunedFixtures): Set<string> {
  return new Set(fixtures.flatMap(({ fixture, tunedBy }) => (tunedBy === null ? [fixture] : [])));
}

/**
 * fixtures/untuned-first-runs.json: each untuned fixture's looks by whose
 * page has the change (groups.ts), counted from its first run's results,
 * as write-first-runs.ts wrote them. The engine of that run is gone from
 * master, so they are checked in. Counted again from those results with
 * the code of today, after the way the groups are counted changes:
 * check out the first run's commit, run `pnpm --filter @odux/benchmark
 * bench --out <file>` there, and run `pnpm --filter @odux/benchmark
 * first-runs --in <file>` here.
 */
export const firstRunsFile = fileURLToPath(
  new URL("../../fixtures/untuned-first-runs.json", import.meta.url),
);

export function readFirstRuns(): Readonly<Record<string, GroupTotals>> {
  const read: unknown = JSON.parse(readFileSync(firstRunsFile, "utf8"));
  if (typeof read !== "object" || read === null) {
    throw new Error(`${firstRunsFile} holds no fixtures.`);
  }
  // Its shape is checked against what groups.ts counts by untuned.test.ts.
  return read as Readonly<Record<string, GroupTotals>>;
}
