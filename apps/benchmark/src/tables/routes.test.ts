import { describe, expect, it } from "vitest";
import { buildReport } from "./report.ts";
import type { BenchmarkResults, ElementSummary, ResultRow, Verdict } from "../results.ts";
import { formatRoutesTable, routesTable } from "./routes.ts";
import { engines } from "./tally.ts";

const element = (step: string): ElementSummary => ({ step, tag: "a", role: "link", name: step });

/**
 * Every engine's row for one step under one mutation, each right by
 * default, the engine's `nothing` where given. Only what the tables read is
 * filled in.
 */
function rows(fixture: string, step: string, mutation: string, ours: Verdict = "right") {
  const expected = element(step);
  return engines.map((engine): ResultRow => {
    const verdict = engine === "fingerprint" ? ours : "right";
    const common = { fixture, mutation, change: null, step, expected, verdict };
    const found = verdict === "right" ? expected : null;
    return engine === "fingerprint"
      ? {
          ...common,
          engine,
          found,
          tier: "exact",
          reason: null,
          followed: null,
          chosenBy: null,
          closest: [],
        }
      : { ...common, engine, found, selector: "" };
  });
}

// shadcn-tasks reads its route from Next.js's app router. The users admin
// states its route, and runs again with nothing stated. project-slug is a
// case page.
const results: BenchmarkResults = {
  seed: 1,
  without: [],
  engineHash: "",
  engineVersion: "0.0.0",
  commit: null,
  browser: "",
  cases: ["project-slug"],
  virtualizedOnLoad: [],
  unstated: ["users-unstated"],
  notApplicable: [],
  rows: [
    ...["identity", "another-project"].flatMap((mutation) => [
      ...rows("shadcn-tasks", "add-task", mutation),
      ...rows("shadcn-tasks", "filter", mutation),
      ...rows("users", "filter", mutation),
      ...rows("project-slug", "save", mutation),
    ]),
    ...rows("users-unstated", "filter", "identity"),
    ...rows("users-unstated", "filter", "another-project", "nothing"),
  ],
};

describe("routesTable", () => {
  it("gives each fixture a row of its own, by what says which part of the path names the project", () => {
    expect(
      routesTable(results).rows.map(({ fixture, route, looks, tally }) => ({
        fixture,
        route,
        looks,
        ours: `${tally.fingerprint.right} / ${tally.fingerprint.wrong} / ${tally.fingerprint.nothing}`,
        css: tally["css-selector"].right,
      })),
    ).toEqual([
      { fixture: "shadcn-tasks", route: "router", looks: 2, ours: "2 / 0 / 0", css: 2 },
      { fixture: "users", route: "stated", looks: 1, ours: "1 / 0 / 0", css: 1 },
      { fixture: "users-unstated", route: "unstated", looks: 1, ours: "0 / 0 / 1", css: 1 },
    ]);
  });

  it("prints one line a fixture, and no total", () => {
    const lines = formatRoutesTable(routesTable(results));
    expect(lines.slice(2).map((line) => line.trim().split(/\s{2,}/)[0])).toEqual([
      "shadcn-tasks, read from its router",
      "users, stated by its developer",
      "users-unstated, nothing stated",
    ]);
  });
});

describe("the report", () => {
  const report = buildReport(results, []);

  it("adds the version with nothing stated to no total", () => {
    expect(report.fixtures).toEqual(["shadcn-tasks", "users"]);
    const another = report.classes.find(({ mutation }) => mutation === "another-project");
    expect(another?.fixtures.map(({ name }) => name)).toEqual(["shadcn-tasks", "users"]);
    expect(another?.total.changed.onPage.looks).toBe(3);
  });

  it("lists its breaks apart from parity", () => {
    expect(report.parityBreaks).toEqual([]);
    expect(report.unstatedBreaks.map(({ key }) => key)).toEqual([
      "users-unstated · another-project · filter",
    ]);
  });

  it("shows it beside its fixture under another-project", () => {
    expect(report.routes.rows.map(({ fixture }) => fixture)).toEqual([
      "shadcn-tasks",
      "users",
      "users-unstated",
    ]);
  });
});
