import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { classTables } from "./classes.ts";
import { findsTable } from "./finds.ts";
import { groupsTable, totalsOf } from "./groups.ts";
import { pairTable } from "./paired.ts";
import { buildReport, ciReport, reportFile } from "./report.ts";
import type {
  BenchmarkResults,
  OtherPage,
  Removal,
  ResultRow,
  StepChange,
  Verdict,
} from "../results.ts";
import { baselineNames, engines } from "./tally.ts";
import { unchangedTable } from "./unchanged.ts";
import type { UntunedFixture } from "./untuned.ts";
import { virtualizedTable } from "./virtualized.ts";

/**
 * Every engine's row for one look for one step, each with the same verdict
 * but the engine's own. Only what the report reads is filled in.
 */
function look(
  fixture: string,
  mutation: string,
  step: string,
  engine: Verdict,
  change: StepChange | null = null,
): ResultRow[] {
  const gone = change?.type === "removal" && change.step === step;
  const expected = gone ? null : { step, tag: "button", role: "button", name: step };
  return engines.map((name): ResultRow => {
    const verdict = name === "fingerprint" ? engine : gone ? "nothing" : "right";
    const common = { fixture, mutation, change, step, expected, verdict, found: null };
    return name === "fingerprint"
      ? {
          ...common,
          engine: name,
          tier: engine === "nothing" ? "abstain" : "exact",
          reason: engine === "nothing" ? "no_candidates" : null,
          followed: null,
          chosenBy: null,
          closest: [],
        }
      : { ...common, engine: name, selector: "" };
  });
}

const saveRemoved: Removal = { type: "removal", step: "save", slot: "empty", stableId: false };
const photoOpen: OtherPage = { type: "page", step: null, page: "#/photo/3" };

/**
 * A small run: the invoices fixture unchanged and with Save removed, and
 * the hash-overlay case page as the engine showed it before ODUX-127: its
 * step showed nothing while a photo was open under #/photo/3, where every
 * selector found it.
 */
const commit = { sha: "f00d", date: "2026-11-24T20:12:55Z", uncommitted: false };

const run: BenchmarkResults = {
  seed: 7,
  without: [],
  engineHash: "abc123",
  engineVersion: "0.0.0",
  commit,
  browser: "Chromium 1",
  cases: ["hash-overlay"],
  virtualizedOnLoad: [],
  notApplicable: [
    { fixture: "invoices", mutation: "another-page" },
    { fixture: "account-settings", mutation: "another-page" },
  ],
  rows: [
    look("invoices", "identity", "save", "right"),
    look("invoices", "remove", "save", "nothing", saveRemoved),
    look("invoices", "remove", "cancel", "right", saveRemoved),
    look("hash-overlay", "identity", "upload-photo", "right"),
    look("hash-overlay", "another-page", "upload-photo", "nothing", photoOpen),
  ].flat(),
};

describe("buildReport", () => {
  it("names the run, and the fixtures apart from the case pages", () => {
    const report = buildReport(run);
    expect(report.run).toEqual({
      seed: 7,
      without: [],
      engineHash: "abc123",
      engineVersion: "0.0.0",
      commit,
      browser: "Chromium 1",
    });
    // Account settings is a fixture though no mutation in this run changed it.
    expect(report.fixtures).toEqual(["invoices", "account-settings"]);
    expect(report.cases).toEqual(["hash-overlay"]);
  });

  it("says what the run delivered to the engine, and nothing of it for a run of the engine by its own", () => {
    const delivered = { weights: { low: 0.5 }, thresholds: { minimumEvidence: 7 } };
    expect(buildReport({ ...run, delivered }).run.delivered).toEqual(delivered);
    expect("delivered" in buildReport(run).run).toBe(false);
  });

  // `pnpm bench` prints these tables and the page renders them. Each is
  // made once, by the function that already made it, so the report can't
  // count a look another way than the table CI checks.
  it("holds each table as its own module makes it from the same results", () => {
    const report = buildReport(run);
    expect(report.groups).toEqual(groupsTable(run));
    expect(report.classes).toEqual(classTables(run));
    expect(report.finds).toEqual(findsTable(run));
    expect(report.paired).toEqual(pairTable(run));
    expect(report.unchanged).toEqual(unchangedTable(run));
    expect(report.virtualized).toEqual({
      whole_list: virtualizedTable(run, "whole_list"),
      virtualized_list: virtualizedTable(run, "virtualized_list"),
    });
  });

  // The case page's break is in no fixture's total, and it is in the
  // report all the same: a report that dropped the pages written to break
  // would flatter the engine.
  it("lists the steps the engine gets wrong, case pages included", () => {
    const report = buildReport(run);
    expect(report.parityBreaks).toEqual([
      {
        key: "hash-overlay · another-page (#/photo/3) · upload-photo",
        engine: "nothing",
        reason: "no_candidates",
        rightBy: baselineNames,
      },
    ]);
    expect(report.misses).toEqual([]);
    expect(report.shownOnAnotherPage).toEqual([]);
    expect(report.shownWhereGone).toEqual([]);
    expect(report.finds.total.looks).toBe(2);
  });

  // A fixture the engine was never tuned on says how it does on a page it
  // has never seen, so it stays out of the totals the engine was tuned on
  // until a rule is changed because of it. Then it joins them, and the page
  // still shows its first run beside its numbers since (ODUX-117).
  it("keeps an untuned fixture out of every table, and shows it with its first run", () => {
    const withUntuned: BenchmarkResults = {
      ...run,
      rows: [
        ...run.rows,
        look("never-seen", "identity", "save", "right"),
        look("never-seen", "remove", "save", "wrong", saveRemoved),
      ].flat(),
    };
    const untuned: UntunedFixture[] = [
      { fixture: "never-seen", firstRun: { commit: "c0ffee", date: "2026-11-24" }, tunedBy: null },
      {
        fixture: "invoices",
        firstRun: { commit: "c0ffee", date: "2026-11-24" },
        tunedBy: "ODUX-1",
      },
    ];
    const first = totalsOf(groupsTable({ ...withUntuned, rows: [] }));
    const report = buildReport(withUntuned, untuned, { "never-seen": first });
    expect(report.fixtures).toEqual(["invoices", "account-settings"]);
    expect(report.classes).toEqual(classTables(run));
    expect(report.groups).toEqual(groupsTable(run));
    const [neverSeen, invoices] = report.untuned;
    expect(neverSeen).toMatchObject({ fixture: "never-seen", tunedBy: null, first });
    // Its own looks: Save unchanged, and a wrong element once it is removed.
    const everyone = neverSeen?.now.groups.find(({ group }) => group === "everyone");
    expect(everyone?.total.onPage.looks).toBe(1);
    expect(everyone?.total.gone.tally.fingerprint.wrong).toBe(1);
    // Tuned since, it is in the tables too, and has no first run checked in.
    expect(invoices).toMatchObject({ fixture: "invoices", tunedBy: "ODUX-1", first: null });
  });

  // Each listed look on the page names what fixes it, or what decided it,
  // from the same lists CI checks.
  it("names the tickets of each listed look, from the lists in known-breaks.ts", () => {
    const tabs: OtherPage = { type: "page", step: null, page: "settings?tab=billing" };
    const [engine, ...baselines] = look(
      "shared-url-tabs",
      "another-page",
      "save-changes",
      "wrong",
      tabs,
    );
    if (engine?.engine !== "fingerprint") throw new Error("The engine's row comes first.");
    const shown = {
      ...run,
      cases: ["shared-url-tabs"],
      rows: [
        {
          ...engine,
          expected: null,
          followed: { selector: "css", failed: "section_mismatch" },
        } satisfies ResultRow,
        ...baselines.map(
          (row) => ({ ...row, expected: null, verdict: "wrong" }) satisfies ResultRow,
        ),
      ],
    } satisfies BenchmarkResults;
    const key = "shared-url-tabs · another-page (settings?tab=billing) · save-changes";
    const report = buildReport(shown);
    expect(report.shownOnAnotherPage).toEqual([{ key, flagged: true }]);
    expect(report.tickets).toEqual({ [key]: ["ODUX-67"] });
  });

  // The results hold nothing that changes from one run to the next, and
  // neither does the report, so a reader who runs the benchmark can compare
  // their report with the published one byte for byte.
  it("makes the same report from the same results, byte for byte", () => {
    const copy = JSON.parse(JSON.stringify(run)) as BenchmarkResults;
    expect(JSON.stringify(buildReport(copy))).toBe(JSON.stringify(buildReport(run)));
  });
});

describe("reportFile", () => {
  it("puts a run's report beside its results, under the results' name", () => {
    expect(reportFile("results/latest.json")).toBe("results/latest.report.json");
    expect(reportFile("/tmp/before-seed2.json")).toBe("/tmp/before-seed2.report.json");
    expect(reportFile("results/run")).toBe("results/run.report.json");
  });
});

describe("ciReport", () => {
  // Turborepo puts back only the files a task says it writes. A report kept
  // anywhere else would be missing from every run that replays the test, and
  // each deploy of the results page would run the benchmark again.
  it("is the file apps/benchmark/turbo.json says the tests write", () => {
    const app = fileURLToPath(new URL("../..", import.meta.url));
    const kept = path.relative(app, fileURLToPath(ciReport));
    expect(kept).toBe("results/ci.report.json");
    expect(readFileSync(path.join(app, "turbo.json"), "utf8")).toContain(`"outputs": ["${kept}"]`);
  });
});
