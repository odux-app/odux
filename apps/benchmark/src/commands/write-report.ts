// `pnpm --filter @odux/benchmark report`: reads a run's results and writes
// its report, the tables the results page renders (report.ts). `pnpm bench`
// writes the report of the run it makes. This writes one from results
// already on disk, with no browser, so anyone holding a results file can
// check the tables against it. Options:
//   --in <file>   the results to read (default results/latest.json)
//   --out <file>  where to write the report (default: beside the results,
//                 results/latest.report.json)
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { buildReport, reportFile } from "../tables/report.ts";
import type { BenchmarkResults } from "../results.ts";

const { values } = parseArgs({
  options: {
    in: { type: "string", default: "results/latest.json" },
    out: { type: "string" },
  },
});
const results = JSON.parse(await readFile(values.in, "utf8")) as BenchmarkResults;
const out = path.resolve(values.out ?? reportFile(values.in));
await writeFile(out, `${JSON.stringify(buildReport(results), null, 2)}\n`);
console.log(`Report in ${path.relative(process.cwd(), out)}`);
