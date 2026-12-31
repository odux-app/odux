import type { AbstainReason, Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import type { KnownMisses } from "./known-breaks.ts";
import { checkMisses, findMisses, missProblems } from "./miss.ts";
import { findBreaks } from "./parity.ts";
import type { Baseline, ElementSummary, ResultRow, StepChange, Verdict } from "../results.ts";
import { baselineNames } from "./tally.ts";

const element = (step: string | null): ElementSummary => ({
  step,
  tag: "input",
  role: "checkbox",
  name: "Select row",
});

interface LookOptions {
  readonly fixture?: string;
  readonly mutation?: string;
  readonly change?: StepChange | null;
  /** Each baseline's verdict, by default another element: the row in the step's old slot. */
  readonly baselines?: Partial<Record<Baseline, Verdict>>;
  /** False when the change took the step's element off the page. */
  readonly onPage?: boolean;
  readonly reason?: AbstainReason;
  /** Set when the engine showed an element flagged. */
  readonly followed?: Followed | undefined;
}

/**
 * Every engine's row for one look for one step. Only what the miss check
 * reads is filled in.
 */
function look(step: string, engine: Verdict, options: LookOptions = {}): ResultRow[] {
  const at = {
    fixture: options.fixture ?? "mui-dashboard",
    mutation: options.mutation ?? "new-rows",
    change: options.change ?? null,
    step,
  };
  const expected = options.onPage === false ? null : element(step);
  const found = (verdict: Verdict) =>
    verdict === "right" ? expected : verdict === "wrong" ? element(null) : null;
  return [
    {
      ...at,
      engine: "fingerprint",
      expected,
      verdict: engine,
      tier: engine === "nothing" ? "abstain" : "healed",
      reason: engine === "nothing" ? (options.reason ?? "ambiguous") : null,
      followed: options.followed ?? null,
      chosenBy: null,
      found: found(engine),
      closest: [],
    },
    ...baselineNames.map((baseline): ResultRow => {
      const verdict = options.baselines?.[baseline] ?? "wrong";
      return { ...at, engine: baseline, selector: "", expected, verdict, found: found(verdict) };
    }),
  ];
}

const selectRow = "mui-dashboard · new-rows · select-row";

describe("findMisses", () => {
  // Two rows are added above MUI's grid, and record 3's row moves down two
  // slots. Every recorded selector still points at the third row, which now
  // holds record 1, so each baseline shows the guide on the wrong checkbox.
  // The engine wouldn't follow a selector into another record's row, and
  // showed nothing, until the record's key found the row (ODUX-72). No
  // baseline was right, so the parity check never saw it.
  it("finds a step the engine shows nothing for while its element is on the page and no baseline finds it", () => {
    const rows = look("select-row", "nothing");
    expect(findMisses(rows)).toEqual([
      { key: selectRow, outcome: "findsNothing", reason: "ambiguous" },
    ]);
    expect(findBreaks(rows)).toEqual([]);
  });

  // The step's record is replaced by a new one in its slot, and the engine
  // takes the new record's control by its place, flagged, as the record
  // changes ODUX-129 brings into the benchmark do.
  it("finds a step the engine points at another element for, flagged, which is worse than nothing", () => {
    const rows = look("select-row", "wrong", {
      followed: { selector: "css", failed: "ambiguous" },
    });
    expect(findMisses(rows)).toMatchObject([{ outcome: "pointsElsewhereFlagged", reason: null }]);
  });

  it("finds a step the engine points at another element for with no flag, the worst of the three", () => {
    const rows = look("select-row", "wrong");
    expect(findMisses(rows)).toMatchObject([{ outcome: "pointsElsewhereSilently" }]);
  });

  // After a rehash the CSS selector loses the colour-mode button, and the
  // positional baselines still find it. A DAP that records positions shows
  // the guide, so it breaks parity, and is on that list only.
  it("leaves a step a baseline finds to the parity list", () => {
    const rows = look("color-mode", "nothing", {
      mutation: "rehash-classes",
      baselines: { "absolute-xpath": "right", "nth-child-path": "right" },
    });
    expect(findMisses(rows)).toEqual([]);
    expect(findBreaks(rows)).toMatchObject([
      { key: "mui-dashboard · rehash-classes · color-mode" },
    ]);
  });

  // With Export removed, nothing is the right answer. The engine showing
  // nothing is right, and showing Import in its slot is a wrong element,
  // which the paired table counts. Neither is a miss: there is no element
  // left to find.
  it("never finds a step whose element is gone, whatever the engine shows", () => {
    const removed: StepChange = { type: "removal", step: "export", slot: "taken", stableId: false };
    const gone = { fixture: "invoices", mutation: "remove", change: removed, onPage: false };
    expect(findMisses(look("export", "nothing", gone))).toEqual([]);
    expect(findMisses(look("export", "wrong", gone))).toEqual([]);
  });

  it("finds nothing where the engine finds the element, with every baseline wrong", () => {
    expect(findMisses(look("select-row", "right"))).toEqual([]);
  });

  describe("on a step the change didn't touch", () => {
    // shadcn-inbox virtualized as it loads: email 10 is captured after
    // scrolling to it, in the ninth slot on the page, and with the list at
    // the top that slot holds email 9. So every baseline is wrong for it on
    // the unchanged page, and after every change to another step.
    const inbox = { fixture: "shadcn-inbox-virtualized" };
    const unchanged = (engine: Verdict) =>
      look("email-10", engine, { ...inbox, mutation: "identity" });
    const sentRemoved: StepChange = {
      type: "removal",
      step: "sent",
      slot: "taken",
      stableId: false,
    };
    const afterRemoval = (engine: Verdict, followed?: Followed) =>
      look("email-10", engine, { ...inbox, mutation: "remove", change: sentRemoved, followed });
    const keys = (rows: ResultRow[]) => findMisses(rows).map(({ key }) => key);

    it("lists a miss the unchanged page has too once, under identity", () => {
      expect(keys([...unchanged("nothing"), ...afterRemoval("nothing")])).toEqual([
        "shadcn-inbox-virtualized · identity · email-10",
      ]);
    });

    it("finds a miss the change caused", () => {
      expect(keys([...unchanged("right"), ...afterRemoval("nothing")])).toEqual([
        "shadcn-inbox-virtualized · remove (sent) · email-10",
      ]);
    });

    it("finds a miss that got worse after the change", () => {
      const flag: Followed = { selector: "css", failed: "ambiguous" };
      expect(keys([...unchanged("nothing"), ...afterRemoval("wrong", flag)])).toEqual([
        "shadcn-inbox-virtualized · identity · email-10",
        "shadcn-inbox-virtualized · remove (sent) · email-10",
      ]);
    });
  });
});

describe("checkMisses", () => {
  const titleCell = "mui-dashboard · new-rows · page-title-cell";
  const rows = [
    ...look("select-row", "nothing"),
    ...look("page-title-cell", "wrong", { followed: { selector: "css", failed: "ambiguous" } }),
    ...look("select-all", "right"),
  ];
  const none: KnownMisses = {
    findsNothing: {},
    pointsElsewhereFlagged: {},
    pointsElsewhereSilently: {},
  };

  it("passes when the run misses exactly where the list says", () => {
    const known: KnownMisses = {
      ...none,
      findsNothing: { [selectRow]: ["ODUX-72"] },
      pointsElsewhereFlagged: { [titleCell]: ["ODUX-131"] },
    };
    expect(missProblems(checkMisses(rows, known))).toEqual([]);
  });

  it("fails on a miss the list doesn't have", () => {
    const known: KnownMisses = { ...none, pointsElsewhereFlagged: { [titleCell]: ["ODUX-131"] } };
    expect(missProblems(checkMisses(rows, known))).toEqual([
      `New miss, fix it or list it with its ticket: ${selectRow}: the engine finds nothing ` +
        "(ambiguous), its element is on the page, and no baseline finds it",
    ]);
  });

  // The engine showed nothing for the cell, and now follows a selector onto
  // another record's. Still a miss, and a worse one, so it doesn't pass as
  // known.
  it("fails on a miss listed under another outcome", () => {
    const known: KnownMisses = {
      ...none,
      findsNothing: { [selectRow]: ["ODUX-72"], [titleCell]: ["ODUX-131"] },
    };
    expect(missProblems(checkMisses(rows, known))).toEqual([
      `Listed under another outcome, move it: ${titleCell}: the engine points at another ` +
        "element, flagged, its element is on the page, and no baseline finds it",
    ]);
  });

  // Select all is found now, so its entry would hide a regression if it
  // stayed. So would an entry naming a step that doesn't exist.
  it("fails on a listed miss that is no longer one, so the list only shrinks", () => {
    const known: KnownMisses = {
      findsNothing: {
        [selectRow]: ["ODUX-72"],
        "mui-dashboard · new-rows · select-all": ["ODUX-72"],
      },
      pointsElsewhereFlagged: { [titleCell]: ["ODUX-131"] },
      pointsElsewhereSilently: { "mui-dashboard · new-rows · no-such-step": ["ODUX-72"] },
    };
    expect(missProblems(checkMisses(rows, known))).toEqual([
      "No longer a miss, take it off the list: mui-dashboard · new-rows · select-all",
      "No longer a miss, take it off the list: mui-dashboard · new-rows · no-such-step",
    ]);
  });
});
