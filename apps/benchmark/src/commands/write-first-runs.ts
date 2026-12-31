// `pnpm --filter @odux/benchmark first-runs --in <file> [--fixture <name> …]`:
// counts each untuned fixture's looks by whose page has the change
// (groups.ts) from the results of its first run, and writes them to
// fixtures/untuned-first-runs.json, which the results page shows beside its
// numbers since (untuned.ts). The first run's engine is gone from master,
// so its results come from a run at its commit, which untuned.ts names:
//   git worktree add <dir> <commit>, pnpm install, and there
//   pnpm --filter @odux/benchmark bench --out <file>
// Only the untuned fixtures' rows are read, so a run on them alone will do.
//
// The fixtures were first run at different commits, two at a time, so one
// results file is the first run of some of them. `--fixture` names those,
// and every other fixture's record stays as the file has it. With none
// named, every untuned fixture is counted from the results. Results that
// record their commit must be from the commit untuned.ts names for each
// fixture counted, with nothing uncommitted.
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { groupsTable, totalsOf, type GroupTotals } from "../tables/groups.ts";
import type { BenchmarkResults } from "../results.ts";
import { firstRunsFile, readFirstRuns, untunedFixtures } from "../tables/untuned.ts";

const { values } = parseArgs({
  options: {
    in: { type: "string" },
    fixture: { type: "string", multiple: true, default: [] },
  },
});
if (values.in === undefined) throw new Error("--in takes the first run's results file.");
const known = untunedFixtures.map(({ fixture }) => fixture);
const unknown = values.fixture.filter((name) => !known.includes(name));
if (unknown.length > 0) {
  throw new Error(`--fixture takes ${known.join(", ")}, not "${unknown.join('", "')}".`);
}
const counted = new Set(values.fixture.length > 0 ? values.fixture : known);
const results = JSON.parse(await readFile(values.in, "utf8")) as BenchmarkResults;
const kept = counted.size < known.length ? readFirstRuns() : {};
const totals: Record<string, GroupTotals> = {};
for (const { fixture, firstRun } of untunedFixtures) {
  if (!counted.has(fixture)) {
    const before = kept[fixture];
    if (before === undefined) {
      throw new Error(
        `${firstRunsFile} has no first run of ${fixture} to keep. Count it first, from a run ` +
          `at ${firstRun.commit}.`,
      );
    }
    totals[fixture] = before;
    continue;
  }
  const { commit } = results;
  if (commit !== null && (commit.sha !== firstRun.commit || commit.uncommitted)) {
    throw new Error(
      `${values.in} was run at ${commit.sha}${commit.uncommitted ? " with uncommitted changes" : ""}, ` +
        `and ${fixture}'s first run was at ${firstRun.commit}.`,
    );
  }
  const rows = results.rows.filter((row) => row.fixture === fixture);
  if (rows.length === 0) throw new Error(`${values.in} has no rows for ${fixture}.`);
  totals[fixture] = totalsOf(groupsTable({ ...results, rows }));
}
await writeFile(firstRunsFile, `${JSON.stringify(totals, null, 2)}\n`);
console.log(`First runs of ${[...counted].join(" and ")} in ${firstRunsFile}`);
