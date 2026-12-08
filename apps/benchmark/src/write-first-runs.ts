// `pnpm --filter @odux/benchmark first-runs --in <file>`: counts each
// untuned fixture's looks by whose page has the change (groups.ts) from the
// results of its first run, and writes them to
// fixtures/untuned-first-runs.json, which the results page shows beside its
// numbers since (untuned.ts). The first run's engine is gone from master,
// so its results come from a run at its commit, which untuned.ts names:
//   git worktree add <dir> <commit>, pnpm install, and there
//   pnpm --filter @odux/benchmark bench --out <file>
// Only the untuned fixtures' rows are read, so a run on them alone will do.
import { readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { groupsTable, totalsOf, type GroupTotals } from "./groups.ts";
import type { BenchmarkResults } from "./results.ts";
import { firstRunsFile, untunedFixtures } from "./untuned.ts";

const { values } = parseArgs({ options: { in: { type: "string" } } });
if (values.in === undefined) throw new Error("--in takes the first run's results file.");
const results = JSON.parse(await readFile(values.in, "utf8")) as BenchmarkResults;
const totals: Record<string, GroupTotals> = {};
for (const { fixture } of untunedFixtures) {
  const rows = results.rows.filter((row) => row.fixture === fixture);
  if (rows.length === 0) throw new Error(`${values.in} has no rows for ${fixture}.`);
  totals[fixture] = totalsOf(groupsTable({ ...results, rows }));
}
await writeFile(firstRunsFile, `${JSON.stringify(totals, null, 2)}\n`);
console.log(`First runs of ${Object.keys(totals).join(" and ")} in ${firstRunsFile}`);
