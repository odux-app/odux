import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildReport } from "../tables/report.ts";
import type { BenchmarkResults } from "../results.ts";
import { whyNotDeployable } from "./deployable.ts";
import { renderPage } from "./page.ts";

const commit = { sha: "c0ffee".padEnd(40, "0"), date: "2026-11-24T20:12:55Z", uncommitted: false };

const run: BenchmarkResults = {
  seed: 1,
  without: [],
  engineHash: "abc123def4567890",
  engineVersion: "0.0.0",
  commit,
  browser: "Chromium 1",
  cases: [],
  virtualizedOnLoad: [],
  notApplicable: [],
  rows: [],
};

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "dap-site-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Writes the page for `results` into the folder, as `pnpm ... site` does. */
async function write(results: BenchmarkResults, files = ["index.html", "_headers"]) {
  const page = renderPage(buildReport(results, [], {}));
  for (const file of files) await writeFile(path.join(dir, file), file === "_headers" ? "" : page);
}

describe("what the deploy refuses", () => {
  it("deploys a page made from a run on a commit, with its headers", async () => {
    await write(run);
    expect(await whyNotDeployable(dir)).toBeNull();
  });

  it("refuses a folder with no page in it", async () => {
    expect(await whyNotDeployable(dir)).toMatch(/no .*index\.html/);
  });

  it("refuses a page made from a run with uncommitted changes, whose banner says so", async () => {
    await write({ ...run, commit: { ...commit, uncommitted: true } });
    expect(await whyNotDeployable(dir)).toMatch(/uncommitted changes/);
  });

  it("refuses a page written before its headers were, which would go live with no policy", async () => {
    await write(run, ["index.html"]);
    expect(await whyNotDeployable(dir)).toMatch(/no .*_headers.*Content-Security-Policy/);
  });
});
