// `pnpm bench`: runs every mutation on every fixture and case page, writes
// the results as JSON and, beside them, the report made from them, the
// tables the results page renders (report.ts). It prints the report's
// tables: every mutation class fixture by fixture, the label rewrites
// beside the removals, the virtualized lists at the top and scrolled, each
// change to a step's record, the wrapped and moved steps with those that
// had twins apart, each step on another project's page by what says which
// part of the path names the project (routes.ts), how much of what each baseline finds and misses the
// engine finds, the unchanged pages fixture by fixture with the abstain
// rate beside each engine's wrong elements, the three groups by whose page
// has the change, and the fixtures the engine was never tuned on, whose
// rows are in no table while they are untuned (untuned.ts). Then how many
// steps break parity, how many the engine misses that no baseline finds
// either, how many show on an unchanged page only flagged for the author,
// how many show on another page of their app, and how many show on another
// element after a change took theirs away. The package script installs
// Playwright's Chromium first, if it isn't yet, so a fresh clone needs only
// `pnpm install` and `pnpm bench`, and `pnpm --filter @odux/benchmark site`
// renders the report as the results page (write-site.ts). Options:
//   --seed <n>        seeds the mutations' randomness (default 1)
//   --out <file>      where to write the results (default results/latest.json).
//                     The report goes beside it, as results/latest.report.json
//   --without <part>  leaves a part out of every captured fingerprint, to
//                     measure the engine without it: a signal's name, such as
//                     row, row.key, twinRows or listRows. Repeat it for
//                     several (without.ts)
//   --with <product>  also runs a real product on every look, as one more
//                     engine in every table: usertour, which must be running
//                     and set up on this machine (products/usertour/README.md)
//   --jobs <n>        how many of a product's looks run at once (default 8)
//   --deliver <file>  has the engine resolve by the weights and thresholds in
//                     a JSON file, taken as it takes the ones a flow delivers
//                     (its `engine`), to measure a tuning before it reaches
//                     every installed client (deliver.ts)
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { formatClassTables } from "../tables/classes.ts";
import { deliveredFrom } from "../harness/deliver.ts";
import { formatFindsTable } from "../tables/finds.ts";
import { formatGroupsTable } from "../tables/groups.ts";
import { checkShownWhereGone, shownWhereGoneProblems } from "../tables/gone.ts";
import { checkFlagged, flaggedProblems } from "../tables/flagged.ts";
import { listFixtures } from "../fixtures.ts";
import { runBenchmark } from "../harness/harness.ts";
import { checkMisses, missProblems } from "../tables/miss.ts";
import { mutations } from "../mutations/index.ts";
import { formatPairedTable } from "../tables/paired.ts";
import { byRoute, checkParity, listUnstated, parityProblems } from "../tables/parity.ts";
import { unstatedBreaks } from "../tables/known-breaks.ts";
import { describe, findProductBreaks, productBreakProblems } from "../tables/product-breaks.ts";
import { runWith } from "../products/run.ts";
import { usertour } from "../products/usertour.ts";
import { formatRecordTable } from "../tables/records.ts";
import { buildReport, reportFile } from "../tables/report.ts";
import { formatRoutesTable } from "../tables/routes.ts";
import { formatUnchangedTable } from "../tables/unchanged.ts";
import { isLeftOut, leftOut } from "../harness/without.ts";
import { formatVirtualizedTable } from "../tables/virtualized.ts";
import { formatWrapTable } from "../tables/wraps.ts";
import { checkWrongPages, wrongPageProblems } from "../tables/wrong-page.ts";

const { values } = parseArgs({
  options: {
    seed: { type: "string", default: "1" },
    out: { type: "string", default: "results/latest.json" },
    without: { type: "string", multiple: true, default: [] },
    with: { type: "string", multiple: true, default: [] },
    jobs: { type: "string", default: "8" },
    deliver: { type: "string" },
  },
});
const unknownProduct = values.with.find((name) => name !== "usertour");
if (unknownProduct !== undefined) {
  throw new Error(`--with takes usertour, not "${unknownProduct}".`);
}
const jobs = Number(values.jobs);
if (!Number.isSafeInteger(jobs) || jobs < 1) {
  throw new Error(`--jobs takes a whole number above 0, not "${values.jobs}".`);
}
const unknown = values.without.filter((part) => !isLeftOut(part));
if (unknown.length > 0) {
  throw new Error(`--without takes ${leftOut.join(", ")}, not "${unknown.join('", "')}".`);
}
const without = values.without.filter(isLeftOut);
const seed = Number(values.seed);
if (!Number.isSafeInteger(seed)) {
  throw new Error(`--seed takes a whole number, not "${values.seed}".`);
}

const tuning =
  values.deliver === undefined
    ? undefined
    : deliveredFrom(await readFile(path.resolve(values.deliver), "utf8"), values.deliver);

const fixtures = await listFixtures();
const ours = await runBenchmark({
  fixtures,
  mutations,
  seed,
  without,
  ...(tuning ? { tuning } : {}),
});
// Each product looks for every step on the same pages, and its rows go
// beside the engine's and the baselines' as one more engine's.
let results = ours;
if (values.with.length > 0) {
  const product = await usertour();
  const progress = (done: number, all: number) => {
    if (done % 200 === 0 || done === all) console.error(`${product.name}: ${done} of ${all} looks`);
  };
  const theirs = await runWith(product, { fixtures, mutations, seed, jobs, progress });
  results = {
    ...ours,
    products: [product.name],
    withoutUrlRule: theirs.withoutUrlRule,
    rows: [...ours.rows, ...theirs.rows],
  };
}
const out = path.resolve(values.out);
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, `${JSON.stringify(results, null, 2)}\n`);
const report = buildReport(results);
const reportOut = reportFile(out);
await writeFile(reportOut, `${JSON.stringify(report, null, 2)}\n`);

const { commit } = results;
console.log(
  `Seed ${seed} · engine ${results.engineVersion}, bundle ${results.engineHash.slice(0, 12)} · ` +
    `${results.browser} · ${
      commit === null
        ? "no commit recorded"
        : `commit ${commit.sha.slice(0, 12)}${commit.uncommitted ? " with uncommitted changes" : ""}`
    }`,
);
if (without.length > 0) {
  console.log(
    `Without ${without.join(", ")} in any captured fingerprint: the engine as it would be without ` +
      "them, so the lists in src/tables/known-breaks.ts, which are the full engine's, needn't match.",
  );
}
if (tuning) {
  console.log(
    `By delivered weights and thresholds, ${JSON.stringify(tuning)}: the engine as it would be ` +
      "with them, so the lists in src/tables/known-breaks.ts, which are the engine's by its own, needn't match.",
  );
}
for (const line of formatClassTables(report.classes)) console.log(line);
for (const line of formatPairedTable(report.paired)) console.log(line);
for (const captured of ["whole_list", "virtualized_list"] as const) {
  for (const line of formatVirtualizedTable(report.virtualized[captured])) console.log(line);
}
for (const line of formatRecordTable(report.records)) console.log(line);
for (const line of formatWrapTable(report.wraps)) console.log(line);
for (const line of formatRoutesTable(report.routes)) console.log(line);
for (const line of formatFindsTable(report.finds)) console.log(line);
for (const line of formatUnchangedTable(report.unchanged)) console.log(line);
for (const line of formatGroupsTable(report.groups)) console.log(line);
for (const { fixture, firstRun, tunedBy, now } of report.untuned) {
  console.log(
    `${fixture}, a fixture the engine was never tuned on, first run at ${firstRun.commit.slice(0, 7)}, ` +
      (tunedBy === null
        ? "still untuned, so in none of the tables above:"
        : `tuned by ${tunedBy} since, so in the tables above too:`),
  );
  for (const line of formatGroupsTable(now).slice(1)) console.log(line);
}

const { stated, unstated } = byRoute(results);
const parity = checkParity(stated);
const problems = parityProblems(parity);
console.log(
  `Parity: ${parity.breaks.length} steps where a baseline finds the right element and the ` +
    `engine doesn't, ${problems.length === 0 ? "each listed" : "not as listed"} in src/tables/known-breaks.ts`,
);
for (const problem of problems) console.log(`  ${problem}`);

const unstatedParity = checkParity(unstated, unstatedBreaks);
const unstatedLines = parityProblems(unstatedParity, listUnstated);
console.log(
  `No route stated: ${unstatedParity.breaks.length} steps where a baseline finds the right ` +
    "element and the engine doesn't, on a fixture run with its developer's data-odux-route " +
    `taken out, ${unstatedLines.length === 0 ? "each listed" : "not as listed"} in ` +
    "src/tables/known-breaks.ts's unstatedBreaks, apart from parity",
);
for (const problem of unstatedLines) console.log(`  ${problem}`);

const misses = checkMisses(results.rows);
const missLines = missProblems(misses);
console.log(
  `Misses: ${misses.misses.length} steps the engine doesn't show while their element is on the ` +
    `page and no baseline finds it either, ${missLines.length === 0 ? "each listed" : "not as listed"} ` +
    "in src/tables/known-breaks.ts",
);
for (const problem of missLines) console.log(`  ${problem}`);

const flagged = checkFlagged(results.rows);
const flagProblems = flaggedProblems(flagged);
console.log(
  `Flagged: ${flagged.flagged.length} steps shown on an unchanged page only by following a ` +
    `recorded selector, ${flagProblems.length === 0 ? "each listed" : "not as listed"} in ` +
    "src/tables/known-breaks.ts",
);
for (const problem of flagProblems) console.log(`  ${problem}`);

const wrongPages = checkWrongPages(results.rows);
const wrongPageLines = wrongPageProblems(wrongPages);
const unflagged = wrongPages.shown.filter((shown) => !shown.flagged).length;
console.log(
  `Another page: ${wrongPages.shown.length} steps shown on a page of their app that their ` +
    `element isn't on, ${unflagged} of them with no flag, ` +
    `${wrongPageLines.length === 0 ? "each listed" : "not as listed"} in src/tables/known-breaks.ts`,
);
for (const problem of wrongPageLines) console.log(`  ${problem}`);

const whereGone = checkShownWhereGone(results.rows);
const whereGoneLines = shownWhereGoneProblems(whereGone);
const silent = whereGone.shown.filter((shown) => !shown.flagged).length;
console.log(
  `Element gone: ${whereGone.shown.length} steps shown on another element after a change took ` +
    `theirs away, ${silent} of them with no flag, ` +
    `${whereGoneLines.length === 0 ? "each listed" : "not as listed"} in src/tables/known-breaks.ts`,
);
for (const problem of whereGoneLines) console.log(`  ${problem}`);
if (results.products) {
  const breaks = findProductBreaks(results.rows);
  const breakLines = productBreakProblems(breaks, results.products);
  console.log(
    `Products (${results.products.join(", ")}): ${breaks.length} steps a product shows on the ` +
      `right element and the engine doesn't, ` +
      `${breakLines.length === 0 ? "each with its ticket" : "not all with a ticket"} in ` +
      "src/tables/known-breaks.ts",
  );
  for (const found of breaks) console.log(`  ${describe(found)}`);
  for (const problem of breakLines) console.log(`  ${problem}`);
  const noRule = { right: 0, wrong: 0, nothing: 0, gone: 0, wrongGone: 0 };
  for (const row of results.withoutUrlRule ?? []) {
    if (row.expected === null) {
      noRule.gone += 1;
      if (row.verdict === "wrong") noRule.wrongGone += 1;
    } else noRule[row.verdict] += 1;
  }
  console.log(
    "The products' looks on another URL of the app are by the guide with its author's URL " +
      "rule. By the guide with no rule, as the builder leaves it: with the step's element on " +
      `the page, ${noRule.right} right / ${noRule.wrong} wrong / ${noRule.nothing} nothing; with ` +
      `it gone, a wrong element on ${noRule.wrongGone} of ${noRule.gone}.`,
  );
}
console.log(
  `Results in ${path.relative(process.cwd(), out)}, and their report in ` +
    path.relative(process.cwd(), reportOut),
);
