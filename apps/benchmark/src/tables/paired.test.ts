import type { Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { emptyHowCounts, flagged } from "./how.ts";
import { formatPairedTable, pairTable, type PairedGroup } from "./paired.ts";
import { engines, type Engine } from "./tally.ts";
import type {
  BenchmarkResults,
  OtherPage,
  RenamedSection,
  Relabel,
  Removal,
  Renumber,
  ResultRow,
  StepChange,
  Verdict,
} from "../results.ts";

/**
 * Every engine's row for one step under one change, each engine's verdict
 * by default the right answer: the element for a rewrite, nothing for a
 * removal. The engine's is flagged when `followed` is given. Only what the
 * table reads is filled in.
 */
function rows(
  fixture: string,
  change: Exclude<StepChange, OtherPage | RenamedSection | Renumber>,
  verdicts: Partial<Record<Engine, Verdict>> = {},
  step = change.step,
  followed: Followed | null = null,
): ResultRow[] {
  const at = { fixture, mutation: change.type === "relabel" ? "relabel" : "remove", change, step };
  const right = change.type === "removal" && step === change.step ? "nothing" : "right";
  return engines.map((engine): ResultRow => {
    const verdict = verdicts[engine] ?? right;
    const common = { ...at, expected: null, verdict, found: null };
    return engine === "fingerprint"
      ? { ...common, engine, tier: "exact", reason: null, followed, chosenBy: null, closest: [] }
      : { ...common, engine, selector: "" };
  });
}

const rewrite = (step: string, more: Partial<Relabel> = {}): Relabel => ({
  type: "relabel",
  step,
  from: "Save",
  to: "Save changes",
  kind: "adds_words",
  restyled: false,
  stableId: false,
  ...more,
});

const removal = (step: string, more: Partial<Removal> = {}): Removal => ({
  type: "removal",
  step,
  slot: "taken",
  stableId: false,
  ...more,
});

function results(...groups: ResultRow[][]): BenchmarkResults {
  return {
    seed: 1,
    without: [],
    engineHash: "",
    engineVersion: "0.0.0",
    commit: null,
    browser: "",
    cases: ["relabel"],
    virtualizedOnLoad: [],
    notApplicable: [],
    rows: groups.flat(),
  };
}

/** The group's changes and the engine's verdicts, as "changes: right / wrong / nothing". */
function read(groups: readonly PairedGroup[]): Record<string, string> {
  return Object.fromEntries(
    groups
      .filter(({ changes }) => changes > 0)
      .map(({ group, stableId, changes, tally }) => {
        const { right, wrong, nothing } = tally.fingerprint;
        return [
          `${group}${stableId ? ", id" : ""}`,
          `${changes}: ${right} / ${wrong} / ${nothing}`,
        ];
      }),
  );
}

describe("pairTable", () => {
  // Save → Save changes heals on one page and abstains on another; Customers
  // → Clients is a swap; the restyled Send is counted apart from both.
  it("counts each rewrite under its kind, and the restyled ones apart", () => {
    const table = pairTable(
      results(
        rows("invoices", rewrite("save")),
        rows("account-settings", rewrite("save"), { fingerprint: "nothing" }),
        rows("invoices", rewrite("customers", { kind: "swaps_words" }), { fingerprint: "wrong" }),
        rows("invoices", rewrite("send", { restyled: true }), {
          fingerprint: "nothing",
          "css-selector": "nothing",
        }),
      ),
    );
    expect(read(table.rewrites)).toEqual({
      adds_words: "2: 1 / 0 / 1",
      swaps_words: "1: 0 / 1 / 0",
      restyled: "1: 0 / 0 / 1",
    });
    expect(table.rewrites.find((g) => g.group === "restyled")?.tally["css-selector"]).toEqual({
      right: 0,
      wrong: 0,
      nothing: 1,
    });
  });

  it("splits every group by whether the step's element has a stable id", () => {
    const table = pairTable(
      results(
        rows("invoices", rewrite("save")),
        rows("invoices", rewrite("search", { stableId: true })),
      ),
    );
    expect(read(table.rewrites)).toEqual({
      adds_words: "1: 1 / 0 / 0",
      "adds_words, id": "1: 1 / 0 / 0",
    });
  });

  // A removal's right answer is nothing. Export's neighbour slid into its
  // slot; New invoice's slot stayed empty. The colour-mode button has no
  // label, so no rewrite pairs with its removal.
  it("pairs each removal with the rewrites of the same step, by whether its slot was taken", () => {
    const table = pairTable(
      results(
        rows("invoices", rewrite("export")),
        rows("invoices", rewrite("new-invoice")),
        rows("invoices", removal("export"), { fingerprint: "wrong" }),
        rows("invoices", removal("new-invoice", { slot: "empty" })),
        rows("invoices", removal("color-mode")),
      ),
    );
    expect(read(table.removals)).toEqual({
      slot_taken: "1: 0 / 1 / 0",
      slot_empty: "1: 0 / 0 / 1",
    });
    expect(read(table.unpaired)).toEqual({ slot_taken: "1: 0 / 0 / 1" });
    expect(table).toMatchObject({ fixtures: 1, steps: 2 });
  });

  it("leaves out the case pages, which are written to break", () => {
    const table = pairTable(results(rows("relabel", rewrite("save"), { fingerprint: "nothing" })));
    expect(read(table.rewrites)).toEqual({});
    expect(table).toMatchObject({ fixtures: 0, steps: 0 });
  });

  // After Export is removed, Import is looked for again: it's not the
  // removed step, so it counts with the other untouched steps.
  it("counts the steps a change didn't touch apart from the changed one", () => {
    const table = pairTable(
      results(
        rows("invoices", rewrite("export")),
        rows("invoices", removal("export")),
        rows("invoices", removal("export"), { fingerprint: "wrong" }, "import"),
      ),
    );
    expect(read(table.removals)).toEqual({ slot_taken: "1: 0 / 0 / 1" });
    expect(table.untouched.removal.fingerprint).toMatchObject({ right: 0, wrong: 1, nothing: 0 });
    expect(table.untouched.relabel.fingerprint).toMatchObject({ right: 0, wrong: 0, nothing: 0 });
  });

  // Save renamed Save changes shows only because the engine followed its
  // recorded selector, so its author is asked to confirm it. Removed, Save's
  // slot is taken by a nameless link the selector finds and capture never
  // saw: wrong, but flagged. Help's removal points at another link with no
  // flag, which is the silent kind.
  it("counts the engine's flagged right and wrong elements apart from its silent ones", () => {
    const followed: Followed = { selector: "css", failed: "name_mismatch" };
    const table = pairTable(
      results(
        rows("invoices", rewrite("save"), {}, "save", followed),
        rows("invoices", rewrite("help")),
        rows("invoices", removal("save"), { fingerprint: "wrong" }, "save", followed),
        rows("invoices", removal("help"), { fingerprint: "wrong" }),
      ),
    );
    const adds = table.rewrites.find((g) => g.group === "adds_words" && !g.stableId);
    expect(adds?.tally.fingerprint).toMatchObject({
      right: 2,
      wrong: 0,
      nothing: 0,
      by: { right: { score: 1, followed_css: 1 } },
    });
    const taken = table.removals.find((g) => g.group === "slot_taken" && !g.stableId);
    expect(taken?.tally.fingerprint).toMatchObject({
      right: 0,
      wrong: 2,
      nothing: 0,
      by: { wrong: { score: 1, followed_css: 1 } },
    });
    expect(flagged(taken?.tally.fingerprint.by.wrong ?? emptyHowCounts())).toBe(1);
    // A selector never says what it went on, so it has nothing to split.
    expect(taken?.tally["css-selector"]).toEqual({ right: 0, wrong: 0, nothing: 2 });
  });
});

it("prints the rewrites above the removals of the same steps, one line per group", () => {
  const lines = formatPairedTable(
    pairTable(
      results(
        rows("invoices", rewrite("save")),
        rows("invoices", removal("save"), { "nth-child-path": "wrong" }),
      ),
    ),
  );
  expect(lines[0]).toBe(
    "Label rewrites beside removals, on the same 1 steps of 1 fixtures. Each cell is " +
      "right / wrong / nothing on the changed step; a removal's right answer is nothing. " +
      "Flagged is right / wrong among the engine's, shown only by following a recorded " +
      "selector, for the author to confirm; the rest are silent.",
  );
  expect(lines[1]).toMatch(
    /fingerprint\s+flagged\s+css-selector\s+absolute-xpath\s+nth-child-path\s+playwright\s+selenium-ide\s+cypress$/,
  );
  const row = (label: string, id: string) =>
    lines.find((line) => line.trimStart().startsWith(label) && line.includes(` ${id} `));
  expect(row("Rewrite adding a word", "no")).toMatch(
    /Rewrite adding a word\s+no\s+1\s+1 \/ 0 \/ 0\s+0 \/ 0(\s+1 \/ 0 \/ 0){6}$/,
  );
  expect(row("Removal, a neighbour slid in", "no")).toMatch(
    // nth-child-path, the third baseline, takes the neighbour; the others find nothing.
    /no\s+1\s+0 \/ 0 \/ 1\s+0 \/ 0\s+0 \/ 0 \/ 1\s+0 \/ 0 \/ 1\s+0 \/ 1 \/ 0(\s+0 \/ 0 \/ 1){3}$/,
  );
});
