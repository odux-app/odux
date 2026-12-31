import type { AbstainReason, ChosenBy, Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import type {
  Baseline,
  BenchmarkResults,
  ClosestCandidate,
  ElementSummary,
  Removal,
  ResultRow,
  StepChange,
  Verdict,
} from "../results.ts";
import {
  formatUnchangedTable,
  rate,
  shownRight,
  unchangedTable,
  type UnchangedRow,
  type UnchangedTable,
} from "./unchanged.ts";
import { baselineNames } from "./tally.ts";

const element = (step: string | null, name = step): ElementSummary => ({
  step,
  tag: "button",
  role: "button",
  name,
});

interface LookOptions {
  readonly mutation?: string;
  readonly change?: StepChange | null;
  /** Each baseline's verdict. By default the right answer: the element, or nothing when it is gone. */
  readonly baselines?: Partial<Record<Baseline, Verdict>>;
  /** False when the step's element isn't on the page. */
  readonly onPage?: boolean;
  readonly followed?: Followed;
  readonly chosenBy?: ChosenBy;
  readonly reason?: AbstainReason;
  readonly closest?: readonly ClosestCandidate[];
}

/** Every engine's row for one look for one step. Only what the table reads is filled in. */
function look(
  fixture: string,
  step: string,
  engine: Verdict,
  options: LookOptions = {},
): ResultRow[] {
  const at = {
    fixture,
    mutation: options.mutation ?? "identity",
    change: options.change ?? null,
    step,
  };
  const expected = options.onPage === false ? null : element(step);
  const found = (verdict: Verdict) =>
    verdict === "right" ? expected : verdict === "wrong" ? element(null, "Close") : null;
  return [
    {
      ...at,
      engine: "fingerprint",
      expected,
      verdict: engine,
      tier: engine === "nothing" ? "abstain" : "exact",
      reason: engine === "nothing" ? (options.reason ?? "ambiguous") : null,
      followed: options.followed ?? null,
      chosenBy: options.chosenBy ?? null,
      found: found(engine),
      closest: options.closest ?? [],
    },
    ...baselineNames.map((baseline): ResultRow => {
      const verdict = options.baselines?.[baseline] ?? (expected ? "right" : "nothing");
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

const fixture = (table: UnchangedTable, name: string): UnchangedRow => {
  const found = table.fixtures.find((row) => row.name === name);
  if (!found) throw new Error(`No row for ${name}.`);
  return found;
};

const css: Followed = { selector: "css", failed: "ambiguous" };

/**
 * Three steps of Semantic UI's inbox on the page nobody changed, each as
 * the engine once read it:
 *
 * - Search mail is a real text box, found on its score.
 * - Browse is an `<a>` with no `href`, so it has no role and no name. Its
 *   text and classes came to 5 points, under the evidence floor of 6, and
 *   before follow and flag (ODUX-73) the engine showed nothing: an abstain,
 *   and a guide that never shows. Spam beside it is the same kind of link.
 * - Approve is on every card, and all of them tie. Until twins were told
 *   by their record (ODUX-72) the engine followed the recorded CSS selector
 *   and flagged the step, so its author was asked to confirm a page nobody
 *   changed.
 */
const semanticInbox = [
  look("semantic-ui-inbox", "search-mail", "right"),
  look("semantic-ui-inbox", "browse", "nothing", {
    reason: "too_weak",
    closest: [
      { ...element("browse"), total: 1, evidence: 5 },
      { ...element("spam"), total: 0.8, evidence: 4 },
      { step: null, tag: "a", role: null, name: null, total: 0.6, evidence: 3 },
    ],
  }),
  look("semantic-ui-inbox", "approve", "right", { followed: css }),
];

describe("unchangedTable, on the pages nobody changed", () => {
  it("counts an abstain and a flag apart from a step found on the engine's score", () => {
    const row = fixture(unchangedTable(results([...semanticInbox])), "semantic-ui-inbox");
    expect(row).toMatchObject({
      steps: 3,
      shown: { score: 1, record: 0, place: 0, flagged: 1 },
      wrong: 0,
      abstained: 1,
    });
    expect(shownRight(row)).toBe(2);
    // Every selector finds all three, which is what makes the abstain a
    // parity break as well as a cost.
    expect(row.baselines["css-selector"]).toEqual({ right: 3, wrong: 0, nothing: 0 });
  });

  it("lists each abstain and each flag with what the engine reported", () => {
    const table = unchangedTable(results([...semanticInbox]));
    expect(table.abstains).toMatchObject([
      { fixture: "semantic-ui-inbox", step: "browse", reason: "too_weak" },
    ]);
    expect(table.flagged).toMatchObject([
      { fixture: "semantic-ui-inbox", step: "approve", followed: css },
    ]);
    expect(table.wrong).toEqual([]);
  });

  // Since ODUX-72 a step with twins shows with no flag: Open menu on a row of
  // shadcn's tasks table by its record's key, and a row nobody saw at
  // capture by the place the selector finds. The score told neither from
  // its twins, so neither counts as found on it.
  it("counts a step told from its twins by what decided, not as found on the score", () => {
    const table = unchangedTable(
      results([
        look("shadcn-tasks", "row-menu", "right", { chosenBy: "record" }),
        look("shadcn-tasks", "status-filter", "right"),
        look("tailwind-users", "delete-user", "right", { chosenBy: "position" }),
      ]),
    );
    expect(fixture(table, "shadcn-tasks").shown).toEqual({
      score: 1,
      record: 1,
      place: 0,
      flagged: 0,
    });
    expect(fixture(table, "tailwind-users").shown).toMatchObject({ place: 1 });
    expect(table.total.shown).toEqual({
      score: 1,
      record: 1,
      place: 1,
      flagged: 0,
    });
    expect(table.flagged).toEqual([]);
  });

  // shadcn's inbox, virtualized as it loads: email 60 was captured after
  // scrolling to it, and isn't drawn with the list at the top. Showing
  // nothing is right there, and each selector finds the row now in the
  // slot. So the step is no abstain and isn't among the steps, and the
  // selectors' wrong rows are counted with the wrong elements.
  it("leaves out a step whose row isn't on the page as it loads, and counts what was shown for it as wrong", () => {
    const table = unchangedTable(
      results([
        look("shadcn-inbox-virtualized", "email-3", "right"),
        look("shadcn-inbox-virtualized", "email-60", "nothing", {
          onPage: false,
          baselines: { "css-selector": "wrong", "absolute-xpath": "wrong" },
        }),
      ]),
    );
    expect(fixture(table, "shadcn-inbox-virtualized")).toMatchObject({
      steps: 1,
      abstained: 0,
      offPage: 1,
      baselines: { "css-selector": { right: 1, wrong: 0, nothing: 0 } },
    });
    expect(table.abstains).toEqual([]);
    expect(table.afterChanges.kinds).toMatchObject([
      {
        kind: "identity",
        looks: 2,
        tally: {
          fingerprint: { wrong: 0 },
          "css-selector": { wrong: 1 },
          "absolute-xpath": { wrong: 1 },
          "nth-child-path": { wrong: 0 },
        },
      },
    ]);
  });

  // The icon-buttons case page was written to reproduce three unlabelled
  // icon buttons that tied (ODUX-69). A case page is written to break, so it
  // stays out of the fixtures' rate, but nobody changed it either, so its
  // abstain is listed with the rest.
  it("adds up case pages apart from the total, and still lists their abstains", () => {
    const table = unchangedTable(
      results(
        [look("invoices", "export", "right"), look("icon-buttons", "notifications", "nothing")],
        ["icon-buttons"],
      ),
    );
    expect(table.fixtures.map(({ name }) => name)).toEqual(["invoices"]);
    expect(table.total).toMatchObject({ steps: 1, abstained: 0 });
    expect(table.cases).toMatchObject({ steps: 1, abstained: 1 });
    expect(table.abstains).toMatchObject([{ fixture: "icon-buttons", step: "notifications" }]);
    expect(table.afterChanges.total.looks).toBe(1);
  });

  // It hasn't happened on a fixture, and the parity check would fail on it,
  // but a report of unchanged pages that left it out would hide the worst
  // outcome of the three.
  it("lists a step shown on another element on an unchanged page", () => {
    const table = unchangedTable(results([look("invoices", "export", "wrong")]));
    expect(table.total).toMatchObject({ steps: 1, wrong: 1, abstained: 0 });
    expect(table.wrong).toMatchObject([{ fixture: "invoices", step: "export" }]);
    expect(table.abstains).toEqual([]);
  });
});

/**
 * Semantic UI's Browse, removed: its nth-child path now finds Spam, which
 * slid into its slot.
 */
const browseRemoved: Removal = { type: "removal", step: "browse", slot: "taken", stableId: false };

describe("unchangedTable, beside each engine's wrong elements", () => {
  // With Browse removed, the right answer for it is nothing. Each selector
  // shows the guide on Spam and tells nobody. Until a nameless lookalike
  // was remembered by its text (ODUX-68, agreed 12 Nov 2026) the engine
  // followed the selector there too, but flagged the step, so its author
  // was asked.
  const afterRemoval = { mutation: "remove", change: browseRemoved };
  const rows = [
    ...semanticInbox,
    look("semantic-ui-inbox", "browse", "wrong", {
      ...afterRemoval,
      onPage: false,
      followed: css,
      baselines: { "css-selector": "wrong", "absolute-xpath": "wrong", "nth-child-path": "wrong" },
    }),
    look("semantic-ui-inbox", "search-mail", "right", afterRemoval),
    look("semantic-ui-inbox", "approve", "right", { ...afterRemoval, followed: css }),
  ];

  it("counts every engine's wrong elements for each kind of change, the engine's split by flag", () => {
    const { afterChanges } = unchangedTable(results([...rows]));
    expect(afterChanges.kinds.map(({ kind }) => kind)).toEqual(["identity", "remove"]);
    expect(afterChanges.kinds[1]).toMatchObject({
      looks: 3,
      tally: {
        fingerprint: {
          right: 2,
          wrong: 1,
          nothing: 0,
          by: { right: { score: 1, followed_css: 1 }, wrong: { score: 0, followed_css: 1 } },
        },
        "css-selector": { right: 2, wrong: 1, nothing: 0 },
      },
    });
    expect(afterChanges.total).toMatchObject({
      looks: 6,
      tally: { fingerprint: { wrong: 1 }, "nth-child-path": { wrong: 1 } },
    });
  });

  it("prints the cost beside what it buys, with no rate across kinds of change", () => {
    const lines = formatUnchangedTable(unchangedTable(results([...rows])));
    expect(lines[0]).toContain(
      "of the 3 steps whose element is on the page, the engine shows 2 on it, 1 of them only " +
        "flagged for the author to confirm (33.3%), shows 0 on another element, and shows " +
        "nothing for 1, an abstain rate of 33.3%.",
    );
    const cells = (line: string | undefined) => line?.trim().split(/\s{2,}/);
    expect(cells(lines.find((line) => line.startsWith("  semantic-ui-inbox")))).toEqual([
      "semantic-ui-inbox",
      ...["3", "1", "0", "0", "1", "33.3%", "0", "1", "33.3%"],
      // Every baseline finds the three steps.
      ...baselineNames.map(() => "3 / 0 / 0"),
    ]);
    expect(lines).toContain(
      "  semantic-ui-inbox · browse: too_weak (abstain); closest: its own element 1.00 " +
        "(evidence 5.00), step spam 0.80 (evidence 4.00), <a> no role no name 0.60 (evidence 3.00)",
    );
    expect(lines).toContain(
      "  semantic-ui-inbox · approve: followed its recorded CSS selector, flagged, since its " +
        "best candidate was ambiguous",
    );
    expect(lines).toContain(
      "Shown on another element on unchanged pages, fixtures and case pages: none.",
    );
    expect(cells(lines.find((line) => line.startsWith("  remove")))).toEqual([
      "remove",
      "3",
      "1 (33.3%)",
      "0",
      "1",
      "1 (33.3%)",
      "1 (33.3%)",
      "1 (33.3%)",
      // The test tools' locators, given no verdict here, find nothing once Browse is gone.
      "0 (0.0%)",
      "0 (0.0%)",
      "0 (0.0%)",
    ]);
    expect(cells(lines.at(-1))).toEqual([
      ...["Total", "6", "1", "0", "1", "1", "1", "1"],
      ...["0", "0", "0"],
    ]);
  });

  it("names a wrong element, and how a flagged one was shown, in the lists", () => {
    const lines = formatUnchangedTable(
      unchangedTable(
        results([
          look("invoices", "export", "wrong"),
          look("invoices", "import", "wrong", {
            followed: { selector: "positionalPath", failed: "name_mismatch" },
          }),
        ]),
      ),
    );
    expect(lines).toContain('  invoices · export: <button> button "Close", with no flag');
    expect(lines).toContain(
      '  invoices · import: <button> button "Close", followed its recorded nth-child path, ' +
        "flagged, since its best candidate was name_mismatch",
    );
  });
});

describe("rate", () => {
  it("is a percentage to one decimal place, and a dash where there is nothing to take it of", () => {
    expect(rate(1, 3)).toBe("33.3%");
    expect(rate(0, 130)).toBe("0.0%");
    expect(rate(0, 0)).toBe("–");
  });
});
