import { describe, expect, it } from "vitest";
import { groupsTable, totalsOf } from "./groups.ts";
import type { BenchmarkResults } from "../results.ts";
import { readFirstRuns, stillUntuned, untunedFixtures } from "./untuned.ts";

/** Every key in a value, nested ones as `a.b.c`, so two shapes can be compared. */
function keysOf(value: unknown, at = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [at];
  return Object.entries(value).flatMap(([key, inner]) => keysOf(inner, at ? `${at}.${key}` : key));
}

describe("the untuned fixtures' first runs", () => {
  const firstRuns = readFirstRuns();

  it("has the first run of every untuned fixture", () => {
    expect(Object.keys(firstRuns).sort()).toEqual(
      untunedFixtures.map(({ fixture }) => fixture).sort(),
    );
  });

  // Counted with the code of the day they were written, so a change to
  // what groups.ts counts needs them counted again (untuned.ts says how).
  it("holds what groups.ts counts today, key for key", () => {
    const empty: BenchmarkResults = {
      seed: 1,
      without: [],
      engineHash: "",
      engineVersion: "0.0.0",
      commit: null,
      browser: "",
      cases: [],
      virtualizedOnLoad: [],
      notApplicable: [],
      rows: [],
    };
    const today = keysOf(totalsOf(groupsTable(empty)));
    for (const [fixture, totals] of Object.entries(firstRuns)) {
      expect(keysOf(totals), fixture).toEqual(today);
    }
  });

  it("keeps a fixture out of the totals until a ticket tunes it", () => {
    // shoelace-articles is tuned by ODUX-229, which reads a web component
    // as the control it draws because of it.
    expect([...stillUntuned()]).toEqual(["angular-material-users", "element-plus-deliveries"]);
  });
});
