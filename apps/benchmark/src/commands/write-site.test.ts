import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { currentCommit } from "../harness/commit.ts";
import { buildReport } from "../tables/report.ts";
import type { BenchmarkResults } from "../results.ts";
import { renderPage } from "../site/page.ts";

// `pnpm --filter @odux/benchmark site`, run as the deploy runs it, on a
// report written to a folder of its own.

const script = fileURLToPath(new URL("write-site.ts", import.meta.url));

/** The commit a run of CI made its report at: no commit of this repo. */
const madeAt = { sha: "c0ffee".padEnd(40, "0"), date: "2026-11-24T20:12:55Z", uncommitted: false };

const run: BenchmarkResults = {
  seed: 1,
  without: [],
  engineHash: "abc123def4567890",
  engineVersion: "0.0.0",
  commit: madeAt,
  browser: "Chromium 1",
  cases: [],
  virtualizedOnLoad: [],
  notApplicable: [],
  rows: [],
};
const report = buildReport(run, [], {});

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "dap-write-site-"));
  await writeFile(path.join(dir, "report.json"), JSON.stringify(report));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Writes the page from the report, and gives the page back. */
async function write(options: string[] = [], env: NodeJS.ProcessEnv = process.env) {
  const out = path.join(dir, "site");
  const from = ["--in", path.join(dir, "report.json"), "--out", out];
  await promisify(execFile)(process.execPath, [script, ...from, ...options], { env });
  return readFile(path.join(out, "index.html"), "utf8");
}

describe("the commit the results page names", () => {
  it("is the one its report was made at", async () => {
    expect(await write()).toBe(renderPage(report));
  });

  // The deploy's report is the one CI's test made of the same files, at an
  // earlier commit or on a pull request's merge commit, which a reader can't
  // check out from master. The page tells them to check out the deployed
  // commit, and every figure stays as the report has it.
  it("is the one checked out, where the deploy asks for that", async () => {
    const head = (await promisify(execFile)("git", ["rev-parse", "HEAD"])).stdout.trim();
    const page = await write(["--at-checkout"]);
    expect(page).toContain(`git checkout ${head}`);
    expect(page).not.toContain(madeAt.sha);
    const commit = currentCommit();
    expect(page).toBe(renderPage({ ...report, run: { ...report.run, commit } }));
  });

  it("writes no page where git can't say which commit is checked out", async () => {
    const nowhere = { ...process.env, GIT_DIR: path.join(dir, "no-repo") };
    await expect(write(["--at-checkout"], nowhere)).rejects.toThrow(/git can't say which commit/);
    await expect(readFile(path.join(dir, "site", "index.html"))).rejects.toThrow(/ENOENT/);
  });
});
