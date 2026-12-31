import type { Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { checkFlagged, flaggedProblems } from "./flagged.ts";
import type { ResultRow } from "../results.ts";

/**
 * The engine's row for one step, flagged when `followed` is given. Only what
 * the check reads is filled in.
 */
function engineRow(step: string, mutation: string, followed: Followed | null): ResultRow {
  return {
    fixture: "shadcn-tasks",
    mutation,
    change: null,
    engine: "fingerprint",
    step,
    expected: null,
    verdict: "right",
    tier: "exact",
    reason: null,
    followed,
    chosenBy: null,
    found: null,
    closest: [],
  };
}

const flag: Followed = { selector: "css", failed: "ambiguous" };

describe("checkFlagged", () => {
  // Open menu, on every row, tied on every signal on the unchanged page, so
  // the engine followed the recorded selector and asked the author, until
  // twins were told by their record (ODUX-72). The Status filter resolves on
  // its score. After a rehash, View is flagged too, but a flag after a
  // change is the point, so it isn't listed.
  const rows = [
    engineRow("row-menu", "identity", flag),
    engineRow("status-filter", "identity", null),
    engineRow("view", "rehash-classes", flag),
  ];

  it("finds only the steps flagged on an unchanged page", () => {
    expect(checkFlagged(rows, {}).flagged).toEqual(["shadcn-tasks · identity · row-menu"]);
  });

  it("passes when every step flagged on an unchanged page is listed", () => {
    const known = { "shadcn-tasks · identity · row-menu": ["ODUX-72"] } as const;
    expect(flaggedProblems(checkFlagged(rows, known))).toEqual([]);
  });

  it("fails on a newly flagged step, and on a listed one no longer flagged, so the list only shrinks", () => {
    const known = { "shadcn-tasks · identity · status-filter": ["ODUX-67"] } as const;
    expect(flaggedProblems(checkFlagged(rows, known))).toEqual([
      "Newly flagged on an unchanged page, fix it or list it with its ticket: " +
        "shadcn-tasks · identity · row-menu",
      "No longer flagged on an unchanged page, take it off the list: " +
        "shadcn-tasks · identity · status-filter",
    ]);
  });
});
