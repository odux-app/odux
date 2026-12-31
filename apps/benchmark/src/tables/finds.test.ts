import type { ChosenBy, Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { findsTable, formatFindsTable, type FindsRow } from "./finds.ts";
import { howShown, sum } from "./how.ts";
import type { EngineRow } from "./parity.ts";
import type { Baseline, BenchmarkResults, ElementSummary, ResultRow, Verdict } from "../results.ts";
import { baselineNames } from "./tally.ts";

const element = (step: string | null): ElementSummary => ({
  step,
  tag: "button",
  role: "button",
  name: step,
});

interface LookOptions {
  readonly fixture?: string;
  /** Each baseline's verdict, by default right. */
  readonly baselines?: Partial<Record<Baseline, Verdict>>;
  /** False when the change took the step's element off the page. */
  readonly onPage?: boolean;
  readonly followed?: Followed;
  readonly chosenBy?: ChosenBy;
}

/** Every engine's row for one look for one step. Only what the table reads is filled in. */
function look(
  mutation: string,
  step: string,
  engine: Verdict,
  options: LookOptions = {},
): ResultRow[] {
  const at = { fixture: options.fixture ?? "shadcn-tasks", mutation, change: null, step };
  const expected = options.onPage === false ? null : element(step);
  const found = (verdict: Verdict) =>
    verdict === "right" ? expected : verdict === "wrong" ? element(null) : null;
  return [
    {
      ...at,
      engine: "fingerprint",
      expected,
      verdict: engine,
      tier: engine === "nothing" ? "abstain" : "exact",
      reason: engine === "nothing" ? "ambiguous" : null,
      followed: options.followed ?? null,
      chosenBy: options.chosenBy ?? null,
      found: found(engine),
      closest: [],
    },
    ...baselineNames.map((baseline): ResultRow => {
      const verdict = options.baselines?.[baseline] ?? "right";
      return { ...at, engine: baseline, selector: "", expected, verdict, found: found(verdict) };
    }),
  ];
}

function results(groups: ResultRow[][], cases: string[] = []): BenchmarkResults {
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

const kind = (table: { kinds: readonly FindsRow[] }, name: string): FindsRow => {
  const found = table.kinds.find((row) => row.kind === name);
  if (!found) throw new Error(`No row for ${name}.`);
  return found;
};

describe("howShown", () => {
  const row = (followed: Followed | null, chosenBy: ChosenBy | null) => {
    const [engine] = look("identity", "row-menu", "right", {
      ...(followed ? { followed } : {}),
      ...(chosenBy ? { chosenBy } : {}),
    });
    return engine as EngineRow;
  };

  it("counts a step resolved past the floor, the margin and the name check as on its score", () => {
    expect(howShown(row(null, null))).toBe("score");
  });

  // Row 3's Open menu, the same on every row: told by its row's record, or
  // by the slot its recorded selector finds. Neither is flagged, and
  // neither is the engine's score.
  it("counts a step told from its twins by what told it", () => {
    expect(howShown(row(null, "record"))).toBe("record");
    expect(howShown(row(null, "position"))).toBe("place");
  });

  // Save renamed Save changes fails the name check, and the engine shows it
  // only because the CSS selector still finds it. Restyled too, the CSS
  // selector is lost and the nth-child path is the one followed.
  it("counts a flagged step by the selector the engine followed", () => {
    expect(howShown(row({ selector: "css", failed: "name_mismatch" }, null))).toBe("followed_css");
    expect(howShown(row({ selector: "positionalPath", failed: "name_mismatch" }, null))).toBe(
      "followed_positionalPath",
    );
    expect(howShown(row({ selector: "xpath", failed: "name_mismatch" }, null))).toBe(
      "followed_xpath",
    );
  });
});

describe("findsTable", () => {
  it("counts, beside each baseline, the looks it finds and the looks it fails, and the engine's share of each", () => {
    const table = findsTable(
      results([
        // Unchanged: everyone finds Add Task.
        look("identity", "add-task", "right"),
        // Rehashed: the CSS selector recorded by class finds nothing, the
        // positional baselines and the engine find View.
        look("rehash-classes", "view", "right", { baselines: { "css-selector": "nothing" } }),
        // Rehashed: the CSS selector points at another button, which is a
        // fail too, and the engine misses Status as well.
        look("rehash-classes", "status", "nothing", { baselines: { "css-selector": "wrong" } }),
      ]),
    );
    expect(kind(table, "rehash-classes")).toMatchObject({
      looks: 2,
      against: {
        "css-selector": { theirsFinds: 0, theirsFails: 2, oursFinds: { score: 1 } },
        "absolute-xpath": { theirsFinds: 2, theirsFails: 0, oursFinds: { score: 0 } },
      },
    });
    expect(sum(kind(table, "rehash-classes").against["absolute-xpath"].oursToo)).toBe(1);
    expect(table.total).toMatchObject({
      looks: 3,
      against: { "css-selector": { theirsFinds: 1, theirsFails: 2, oursFinds: { score: 1 } } },
    });
    expect(sum(table.total.found)).toBe(2);
  });

  // The CSS selector finds a renamed Save, and so does the engine, but only
  // by following that selector. A find that is the selector's own is
  // counted apart from one on the engine's score.
  it("says how the engine found what each baseline finds", () => {
    const flag: Followed = { selector: "css", failed: "name_mismatch" };
    const table = findsTable(
      results([
        look("relabel", "save", "right", { followed: flag }),
        look("relabel", "cancel", "right"),
        look("relabel", "row-menu", "right", { chosenBy: "record" }),
      ]),
    );
    expect(table.total.against["css-selector"].oursToo).toMatchObject({
      score: 1,
      record: 1,
      followed_css: 1,
    });
    expect(table.total.found).toEqual(table.total.against["css-selector"].oursToo);
  });

  // Save renamed Save changes in a redesign that swapped its classes too.
  // The CSS selector recorded by class finds nothing, and the engine shows
  // the button, but only by following the nth-child path, flagged. That
  // is a find the CSS selector misses, and it isn't one on the engine's own
  // score, so the second count says what each of its finds rested on too.
  it("says how the engine found what each baseline misses", () => {
    const flag: Followed = { selector: "positionalPath", failed: "name_mismatch" };
    const table = findsTable(
      results([
        look("relabel", "save", "right", {
          followed: flag,
          baselines: { "css-selector": "nothing" },
        }),
        look("rehash-classes", "view", "right", { baselines: { "css-selector": "nothing" } }),
      ]),
    );
    const { theirsFails, oursFinds, oursToo } = table.total.against["css-selector"];
    expect(theirsFails).toBe(2);
    expect(oursFinds).toMatchObject({ score: 1, followed_positionalPath: 1 });
    expect(sum(oursFinds)).toBe(2);
    expect(sum(oursToo)).toBe(0);
    expect(sum(table.total.against["nth-child-path"].oursFinds)).toBe(0);
  });

  // With Export removed nothing is the right answer, so the look is in
  // neither count: it says nothing about finding an element.
  it("leaves out a look where the step's element is gone", () => {
    const table = findsTable(
      results([
        look("remove", "export", "nothing", { onPage: false }),
        look("remove", "import", "right"),
      ]),
    );
    expect(table.total.looks).toBe(1);
  });

  it("leaves out case pages, which are written to break", () => {
    const table = findsTable(
      results(
        [
          look("identity", "add-task", "right"),
          look("identity", "row-menu", "nothing", { fixture: "row-menu" }),
        ],
        ["row-menu"],
      ),
    );
    expect(table.total.looks).toBe(1);
    expect(sum(table.total.found)).toBe(1);
  });

  it("lists the kinds of change in the order they ran", () => {
    const table = findsTable(
      results([
        look("identity", "add-task", "right"),
        look("relabel", "add-task", "right"),
        look("identity", "view", "right"),
      ]),
    );
    expect(table.kinds.map((row) => [row.kind, row.looks])).toEqual([
      ["identity", 2],
      ["relabel", 1],
    ]);
  });
});

describe("formatFindsTable", () => {
  it("prints the counts beside each baseline, then how the engine found the elements", () => {
    const flag: Followed = { selector: "positionalPath", failed: "name_mismatch" };
    const lines = formatFindsTable(
      findsTable(
        results([
          look("identity", "add-task", "right"),
          look("relabel", "save", "right", {
            followed: flag,
            baselines: { "css-selector": "nothing" },
          }),
          look("relabel", "status", "nothing", { baselines: { "css-selector": "wrong" } }),
        ]),
      ),
    );
    const squeezed = lines.map((line) => line.trim().replace(/ {2,}/g, " | "));
    expect(squeezed[0]).toMatch(/^Finds, on the fixtures: of the 3 looks .* shows it on 2\./);
    const line = (...cells: string[]) => cells.join(" | ");
    // Each baseline's two cells, and the CSS selector's apart, which loses
    // both relabel looks.
    const each = (css: string[], rest: string[]) =>
      baselineNames.flatMap((name) => (name === "css-selector" ? css : rest));
    expect(squeezed.slice(1, 6)).toEqual([
      line("fingerprint", ...baselineNames),
      line(...baselineNames.flatMap(() => ["finds", "fails"])),
      line("identity", "1 of 1", ...each(["1 of 1", "0 of 0"], ["1 of 1", "0 of 0"])),
      line("relabel", "1 of 2", ...each(["0 of 0", "1 of 2"], ["1 of 2", "0 of 0"])),
      line("Total", "2 of 3", ...each(["1 of 1", "1 of 2"], ["2 of 3", "0 of 0"])),
    ]);
    expect(squeezed.slice(7)).toEqual([
      "finds | score | record | place | flagged: css | nth-child | xpath",
      "identity | 1 | 1 | 0 | 0 | 0 | 0 | 0",
      "relabel | 1 | 0 | 0 | 0 | 0 | 1 | 0",
      "Total | 2 | 1 | 0 | 0 | 0 | 1 | 0",
      "Where css-selector finds | 1 | 1 | 0 | 0 | 0 | 0 | 0",
      "Where css-selector fails | 1 | 0 | 0 | 0 | 0 | 1 | 0",
      ...baselineNames
        .filter((name) => name !== "css-selector")
        .flatMap((name) => [
          `Where ${name} finds | 2 | 1 | 0 | 0 | 0 | 1 | 0`,
          `Where ${name} fails | 0 | 0 | 0 | 0 | 0 | 0 | 0`,
        ]),
    ]);
  });
});
