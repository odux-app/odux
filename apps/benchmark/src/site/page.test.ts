import { describe, expect, it } from "vitest";
import { buildReport } from "../tables/report.ts";
import type { BenchmarkResults, Product, ResultRow, Verdict } from "../results.ts";
import { engines } from "../tables/tally.ts";
import { renderPage } from "./page.ts";

/** Every engine's row for one look, each right but the engine's own. */
function look(fixture: string, mutation: string, step: string, engine: Verdict): ResultRow[] {
  const expected = { step, tag: "button", role: "button", name: step };
  return engines.map((name): ResultRow => {
    const common = { fixture, mutation, change: null, step, expected, found: null };
    return name === "fingerprint"
      ? {
          ...common,
          engine: name,
          verdict: engine,
          tier: engine === "nothing" ? "abstain" : "exact",
          reason: engine === "nothing" ? "no_candidates" : null,
          followed: null,
          chosenBy: null,
          closest: [],
        }
      : { ...common, engine: name, verdict: "right", selector: "" };
  });
}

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
  rows: [
    look("invoices", "identity", "save", "right"),
    look("invoices", "relabel", "save", "nothing"),
  ].flat(),
};

const page = (results: BenchmarkResults) => renderPage(buildReport(results, [], {}));

describe("the results page", () => {
  it("is one document with no script, its style in the stylesheet beside it", () => {
    const html = page(run);
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).not.toMatch(/<script|\son[a-z]+=|<style|\sstyle=/i);
    expect(html).toMatch(/<link rel="stylesheet" href="style.css" ?\/?>/);
  });

  it("names the commit and the command that reproduces its numbers", () => {
    const html = page(run);
    expect(html).toContain(`git checkout ${"c0ffee".padEnd(40, "0")}\npnpm install\npnpm bench`);
    expect(html).not.toContain("changes the commit doesn't have");
    expect(page({ ...run, seed: 2 })).toContain("pnpm --filter @odux/benchmark bench --seed 2");
  });

  // The page has no script, so the tag on this link is the only way a reader
  // of the benchmark is ever counted: as a visit to the landing page that
  // came from here (ODUX-226).
  it("links to the landing page in its header, tagged as coming from here, and to no other site", () => {
    const html = page(run);
    const header = html.slice(html.indexOf("<header>"), html.indexOf("</header>"));
    expect(header).toContain(
      '<a href="https://odux.app/?utm_source=results-page">odux</a> is the product tour tool this engine is built for.',
    );
    const sites = [...html.matchAll(/href="(https?:[^"]*)"/g)].map(([, href]) => href);
    expect(sites).toEqual(["https://odux.app/?utm_source=results-page"]);
  });

  it("says when the run had changes no checkout has", () => {
    const html = page({ ...run, commit: { ...commit, uncommitted: true } });
    expect(html).toContain("changes the commit doesn't have");
  });

  it("leads with the changes every end user sees", () => {
    const html = page(run);
    const at = (id: string) => html.indexOf(`id="${id}"`);
    expect(at("everyone")).toBeGreaterThan(0);
    expect(at("everyone")).toBeLessThan(at("another_customer"));
    expect(at("another_customer")).toBeLessThan(at("own_records"));
  });

  it("shows Usertour in its own section only where the run ran it", () => {
    expect(page(run)).not.toContain('id="usertour"');
    const withUsertour = page({ ...run, products: ["usertour"] });
    expect(withUsertour).toContain('id="usertour"');
    expect(withUsertour.indexOf('id="usertour"')).toBeGreaterThan(
      withUsertour.indexOf('id="own_records"'),
    );
  });

  // Three are untuned since ODUX-215's two, where the sentence was written
  // for one or two.
  it("names every fixture still untuned in one sentence, each in a section of its own", () => {
    const firstRun = { commit: "c0ffee".padEnd(40, "0"), date: "2026-12-12" };
    const untuned = ["users", "deliveries", "articles"].map((fixture) => ({
      fixture,
      firstRun,
      tunedBy: null,
    }));
    const rows = [
      ...run.rows,
      ...untuned.flatMap(({ fixture }) => look(fixture, "identity", "save", "right")),
    ];
    const html = renderPage(buildReport({ ...run, rows }, untuned, {}));
    expect(html.replace(/\s+/g, " ")).toContain(
      "<code>users</code>, <code>deliveries</code> and <code>articles</code>, which the engine " +
        "was never tuned on, are shown apart, in none.",
    );
    for (const { fixture } of untuned) expect(html).toContain(`<h3><code>${fixture}</code></h3>`);
    expect(html.match(/Still untuned/g)).toHaveLength(3);
  });

  it("refuses a run whose numbers aren't the engine's or can't be published", () => {
    expect(() => page({ ...run, without: ["text"] })).toThrow(/left text out/);
    // Nor one that measured a tuning: its numbers aren't the engine's as built.
    const delivered = { weights: {}, thresholds: { minimumEvidence: 7 } };
    expect(() => page({ ...run, delivered })).toThrow(/delivered weights and thresholds/);
    // A report is read from disk, so its products are whatever the run held.
    const private_ = JSON.parse('["usertour", "pendo"]') as Product[];
    expect(() => page({ ...run, products: private_ })).toThrow(/pendo's results stay internal/);
  });
});
