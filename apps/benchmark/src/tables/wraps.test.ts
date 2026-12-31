import type { Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import type {
  BenchmarkResults,
  ElementSummary,
  ResultRow,
  Verdict,
  Wrap,
  WrapHow,
} from "../results.ts";
import { engines, type Engine } from "./tally.ts";
import { formatWrapTable, wrapTable, type WrapPart } from "./wraps.ts";

const element = (step: string): ElementSummary => ({
  step,
  tag: "button",
  role: "button",
  name: "Edit user",
});

const wrapped = (step: string, how: WrapHow, { everyCopy = false, twins = false } = {}): Wrap => ({
  type: "wrap",
  step,
  how,
  everyCopy,
  twins,
  depth: how === "ancestor" ? 1 : 0,
  wrappers: everyCopy ? 10 : 1,
  around: "button.btn",
  box: false,
});

/**
 * Every engine's row for one step after one change. Each engine is right
 * unless `verdicts` says otherwise; the engine's right element was chosen by
 * `chosenBy`, or by its score, and is flagged when `followed` is given.
 */
function rows(
  step: string,
  change: Wrap,
  {
    fixture = "tailwind-users",
    mutation = "wrap",
    verdicts = {},
    chosenBy = null,
    followed = null,
  }: {
    fixture?: string;
    mutation?: string;
    verdicts?: Partial<Record<Engine, Verdict>>;
    chosenBy?: "record" | "position" | null;
    followed?: Followed | null;
  } = {},
): ResultRow[] {
  const expected = element(step);
  return engines.map((engine): ResultRow => {
    const verdict = verdicts[engine] ?? "right";
    const found = verdict === "right" ? expected : verdict === "wrong" ? element("other") : null;
    const common = { fixture, mutation, change, step, expected, verdict, found };
    return engine === "fingerprint"
      ? { ...common, engine, tier: "exact", reason: null, followed, chosenBy, closest: [] }
      : { ...common, engine, selector: "" };
  });
}

function results(cases: string[], ...groups: ResultRow[][]): BenchmarkResults {
  return {
    seed: 1,
    without: [],
    engineHash: "",
    engineVersion: "0.0.0",
    commit: null,
    browser: "",
    cases,
    virtualizedOnLoad: [],
    notApplicable: [],
    rows: groups.flat(),
  };
}

/** Each row as "mutation, twins, how, every: looks, score / record / place, playwright's r / w / n". */
function read({ rows: made }: WrapPart): string[] {
  return made.map(({ mutation, twins, how, everyCopy, looks, tally }) => {
    const { by } = tally.fingerprint;
    const { right, wrong, nothing } = tally.playwright;
    return (
      `${mutation}, ${twins ? "twins" : "no twins"}, ${how}${everyCopy ? ", every" : ""}: ` +
      `${looks}, ${by.right.score} / ${by.right.record} / ${by.right.place}, ` +
      `${right} / ${wrong} / ${nothing}`
    );
  });
}

describe("wrapTable", () => {
  it("counts the steps that had twins apart from the rest, by what decided each", () => {
    // Edit user, wrapped on every row, is told from its twins by its
    // record on the author's list and by its place on another customer's.
    // Save, with no twin, is found by its score however it is wrapped.
    const table = wrapTable(
      results(
        [],
        rows("save", wrapped("save", "element")),
        rows("save", wrapped("save", "element", { everyCopy: true })),
        rows("edit-user", wrapped("edit-user", "element", { everyCopy: true, twins: true }), {
          chosenBy: "record",
        }),
        rows("edit-user", wrapped("edit-user", "element", { everyCopy: true, twins: true }), {
          chosenBy: "position",
          verdicts: { playwright: "nothing" },
        }),
      ),
    );
    expect(read(table.fixtures)).toEqual([
      "wrap, no twins, element: 1, 1 / 0 / 0, 1 / 0 / 0",
      "wrap, no twins, element, every: 1, 1 / 0 / 0, 1 / 0 / 0",
      "wrap, twins, element, every: 2, 0 / 1 / 1, 1 / 0 / 1",
    ]);
    expect(read(table.cases)).toEqual([]);
  });

  it("counts only the changed step, and the case pages apart from the fixtures", () => {
    // Every other step on the page is looked for again after the change,
    // and is in the class tables, not here.
    const change = wrapped("save", "ancestor");
    const table = wrapTable(
      results(
        ["wrapped-case"],
        rows("save", change),
        rows("cancel", change),
        rows("save", change, { fixture: "wrapped-case" }),
      ),
    );
    expect(read(table.fixtures)).toEqual(["wrap, no twins, ancestor: 1, 1 / 0 / 0, 1 / 0 / 0"]);
    expect(read(table.cases)).toEqual(["wrap, no twins, ancestor: 1, 1 / 0 / 0, 1 / 0 / 0"]);
  });

  it("puts wrap-relabel after wrap, and leaves out every other mutation", () => {
    const relabelled: Wrap = {
      ...wrapped("settings", "element"),
      relabel: { from: "Settings", to: "Account settings" },
    };
    const table = wrapTable(
      results(
        [],
        rows("settings", relabelled, {
          mutation: "wrap-relabel",
          verdicts: { fingerprint: "nothing" },
        }),
        rows("save", wrapped("save", "moved")),
        rows("save", wrapped("save", "element"), { mutation: "remove" }),
      ),
    );
    expect(read(table.fixtures)).toEqual([
      "wrap, no twins, moved: 1, 1 / 0 / 0, 1 / 0 / 0",
      "wrap-relabel, no twins, element: 1, 0 / 0 / 0, 1 / 0 / 0",
    ]);
  });

  it("puts shadow-dom after wrap-relabel, its rows named by the shadow root", () => {
    // A shadow host is one more level between a step and its row, as a
    // wrapper is (ODUX-55), so its looks are counted the same way, apart.
    const inShadow: Wrap = {
      ...wrapped("edit-user", "element", { everyCopy: true, twins: true }),
      shadow: true,
    };
    const table = wrapTable(
      results(
        [],
        rows("edit-user", inShadow, {
          mutation: "shadow-dom",
          chosenBy: "record",
          verdicts: { "css-selector": "nothing" },
        }),
        rows("save", wrapped("save", "element")),
      ),
    );
    expect(read(table.fixtures)).toEqual([
      "wrap, no twins, element: 1, 1 / 0 / 0, 1 / 0 / 0",
      "shadow-dom, twins, element, every: 1, 0 / 1 / 0, 1 / 0 / 0",
    ]);
    expect(
      formatWrapTable(table).some((line) =>
        line.includes("shadow-dom, twins: in a shadow root, each like it"),
      ),
    ).toBe(true);
  });

  it("prints the engine's wrong elements, flagged and with no flag", () => {
    const table = wrapTable(
      results(
        [],
        rows("save", wrapped("save", "siblings"), {
          verdicts: { fingerprint: "wrong" },
          followed: { selector: "css", failed: "ambiguous" },
        }),
        rows("cancel", wrapped("cancel", "siblings"), { verdicts: { fingerprint: "wrong" } }),
      ),
    );
    const lines = formatWrapTable(table);
    expect(lines).toContain(
      "On the fixtures: 2 looks. Of the engine's wrong elements, 1 flagged and 1 with no flag.",
    );
    expect(lines).toContain(
      "On the case pages, in no total with the fixtures: nothing was wrapped.",
    );
  });
});
