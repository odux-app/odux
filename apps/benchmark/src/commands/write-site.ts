// `pnpm --filter @odux/benchmark site`: renders a run's report as the public
// results page, one HTML file and its stylesheet, static files any host
// serves (ODUX-62). The page counts nothing itself: every figure on it is in
// the report, which `pnpm bench` writes beside its results. It refuses a
// report the page can't publish, such as a run with UserGuiding or Pendo in
// it (site/page.ts). Beside them goes `_headers`, the response headers
// Cloudflare serves the page with, so the folder is the whole deploy
// (deploy-site.ts). Options:
//   --in <file>     the report to render (default results/latest.report.json)
//   --out <dir>     where to write the page (default dist/site)
//   --at-checkout   has the page name the commit this checkout is at, in
//                   place of the one the report was made at. For the deploy,
//                   whose report CI's test made of the same files: at an
//                   earlier commit, where no file the benchmark reads has
//                   changed since, or on a pull request's merge commit,
//                   which no checkout of master has. A reader who checks
//                   out the commit the page names gets the page's numbers.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { currentCommit } from "../harness/commit.ts";
import type { Report } from "../tables/report.ts";
import { renderPage } from "../site/page.ts";

const { values } = parseArgs({
  options: {
    in: { type: "string", default: "results/latest.report.json" },
    out: { type: "string", default: "dist/site" },
    "at-checkout": { type: "boolean", default: false },
  },
});
let report = JSON.parse(await readFile(values.in, "utf8")) as Report;
if (values["at-checkout"]) {
  const commit = currentCommit();
  if (commit === null) {
    console.error("git can't say which commit this checkout is at, so the page can't name it.");
    process.exit(1);
  }
  report = { ...report, run: { ...report.run, commit } };
}
const out = path.resolve(values.out);
await mkdir(out, { recursive: true });
await writeFile(path.join(out, "index.html"), renderPage(report));
for (const file of ["style.css", "_headers"]) {
  await copyFile(new URL(`../site/${file}`, import.meta.url), path.join(out, file));
}
console.log(`Results page in ${path.relative(process.cwd(), out)}/index.html`);
