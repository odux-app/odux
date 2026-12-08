import { describe, expect, it } from "vitest";
import { classTables, formatClassTables } from "../classes.ts";
import { findsTable, formatFindsTable } from "../finds.ts";
import { sum } from "../how.ts";
import { findMisses } from "../miss.ts";
import { formatPairedTable, pairTable } from "../paired.ts";
import { findBreaks } from "../parity.ts";
import { buildReport } from "../report.ts";
import type { BenchmarkResults, ElementSummary, ResultRow, Verdict } from "../results.ts";
import { baselineNames } from "../tally.ts";
import { formatUnchangedTable, unchangedTable } from "../unchanged.ts";
import { describe as say, findProductBreaks, productBreakProblems } from "./breaks.ts";

// A real product's rows in the tables: one more engine in a run that has
// them, and no trace in a run that doesn't, which is every run in CI.

const element = (step: string | null): ElementSummary => ({
  step,
  tag: "button",
  role: "button",
  name: step,
});

interface Theirs {
  readonly verdict: Verdict;
  /** Whether the product recorded that it couldn't show the step. */
  readonly reported?: boolean;
}

/**
 * Every engine's row for one look, the baselines all with the same
 * verdict, and Usertour's row when `usertour` is given.
 */
function look(
  mutation: string,
  step: string,
  verdicts: { engine: Verdict; baselines: Verdict; usertour?: Theirs; onPage?: boolean },
  fixture = "mui-dashboard",
): ResultRow[] {
  const at = { fixture, mutation, change: null, step };
  const expected = verdicts.onPage === false ? null : element(step);
  const found = (verdict: Verdict) =>
    verdict === "right" ? expected : verdict === "wrong" ? element(null) : null;
  const { engine, baselines, usertour } = verdicts;
  return [
    {
      ...at,
      engine: "fingerprint",
      expected,
      verdict: engine,
      found: found(engine),
      tier: engine === "nothing" ? "abstain" : "exact",
      reason: engine === "nothing" ? "ambiguous" : null,
      followed: null,
      chosenBy: null,
      closest: [],
    },
    ...baselineNames.map((name): ResultRow => ({
      ...at,
      engine: name,
      selector: "",
      expected,
      verdict: baselines,
      found: found(baselines),
    })),
    ...(usertour
      ? [
          {
            ...at,
            engine: "usertour" as const,
            selector: ".MuiButton-root",
            expected,
            verdict: usertour.verdict,
            found: found(usertour.verdict),
            among: usertour.verdict === "nothing" ? 0 : 1,
            reported: usertour.reported ?? false,
          },
        ]
      : []),
  ];
}

function results(groups: ResultRow[][], withProduct = true): BenchmarkResults {
  return {
    seed: 1,
    without: [],
    engineHash: "",
    engineVersion: "0.0.0",
    commit: null,
    browser: "",
    cases: [],
    virtualizedOnLoad: [],
    notApplicable: [],
    ...(withProduct ? { products: ["usertour"] } : {}),
    rows: groups.flat(),
  };
}

// MUI's dashboard after two new rows arrived above its grid's. Usertour's
// picker saved a row's page title by the row's place, `div:nth-of-type(3) >
// [data-field="pageTitle"]`, which now finds the title of a new row: a miss
// nobody is told of. For the row's checkbox it saved MUI's input, which is
// drawn with no opacity, so Usertour gives up on it and ends the session as
// `tooltip_target_missing`: a miss its author can see.
const arrived = results([
  look("identity", "row-page-title", {
    engine: "right",
    baselines: "right",
    usertour: { verdict: "right" },
  }),
  look("new-rows", "select-row", {
    engine: "right",
    baselines: "right",
    usertour: { verdict: "nothing", reported: true },
  }),
  look("new-rows", "row-page-title", {
    engine: "right",
    baselines: "right",
    usertour: { verdict: "wrong" },
  }),
  look("new-rows", "home", {
    engine: "right",
    baselines: "right",
    usertour: { verdict: "right" },
  }),
]);

describe("a run with a real product", () => {
  it("counts the product's verdicts in the class tables, and its misses by whether it recorded them", () => {
    const [, after] = classTables(arrived);
    expect(after?.total.changed.onPage).toMatchObject({
      looks: 3,
      tally: { usertour: { right: 1, wrong: 1, nothing: 1, reported: 1 } },
    });
    expect(after?.total.changed.misses.usertour).toEqual({
      reported: 1,
      silent: 1,
      notMeasured: 0,
    });
    const printed = formatClassTables(classTables(arrived)).join("\n");
    expect(printed).toContain("usertour");
    expect(printed).toContain("usertour 1 reported and 1 silent");
  });

  // A product showing nothing once the step's element is gone is right, and
  // its record of it is no miss, so it isn't counted as one it reported.
  it("counts no miss where the product shows nothing for an element that is gone", () => {
    const [table] = classTables(
      results([
        look("remove", "row-page-title", {
          engine: "nothing",
          baselines: "nothing",
          usertour: { verdict: "nothing", reported: true },
          onPage: false,
        }),
      ]),
    );
    expect(table?.total.changed.misses.usertour).toEqual({
      reported: 0,
      silent: 0,
      notMeasured: 0,
    });
  });

  it("gives the product a column in the unchanged-page table and its wrong elements beside the engines'", () => {
    const table = unchangedTable(arrived);
    expect(table.total.baselines.usertour).toEqual({ right: 1, wrong: 0, nothing: 0 });
    const [, after] = table.afterChanges.kinds;
    expect(after?.tally.usertour).toMatchObject({ wrong: 1 });
    expect(formatUnchangedTable(table).join("\n")).toContain("usertour");
  });

  it("counts the engine's finds beside the product: where it finds, and where it fails", () => {
    const { total } = findsTable(arrived);
    const against = total.against.usertour;
    expect(against).toMatchObject({ theirsFinds: 2, theirsFails: 2 });
    expect(against && sum(against.oursToo)).toBe(2);
    expect(against && sum(against.oursFinds)).toBe(2);
    expect(formatFindsTable(findsTable(arrived)).join("\n")).toContain("Where usertour fails");
  });

  it("gives the product a column in the paired table", () => {
    expect(formatPairedTable(pairTable(arrived))[1]).toContain("usertour");
  });

  it("puts the products and their breaks in the report", () => {
    const report = buildReport(arrived);
    expect(report.run.products).toEqual(["usertour"]);
    expect(report.productBreaks).toEqual([]);
  });
});

describe("a run with no product", () => {
  const plain = results(
    [
      look("identity", "row-page-title", { engine: "right", baselines: "right" }),
      look("new-rows", "row-page-title", { engine: "right", baselines: "nothing" }),
    ],
    false,
  );

  it("has no column, count or report entry for one", () => {
    const printed = [
      ...formatClassTables(classTables(plain)),
      ...formatUnchangedTable(unchangedTable(plain)),
      ...formatFindsTable(findsTable(plain)),
      ...formatPairedTable(pairTable(plain)),
    ].join("\n");
    expect(printed).not.toContain("usertour");
    expect(findsTable(plain).total.against.usertour).toBeUndefined();
    expect(unchangedTable(plain).total.baselines.usertour).toBeUndefined();
    const report = buildReport(plain);
    expect(report.run.products).toBeUndefined();
    expect(report.productBreaks).toBeUndefined();
    expect(JSON.stringify(report)).not.toContain("usertour");
  });

  it("refuses a product's rows in a run that doesn't name the product", () => {
    const unnamed = results(
      [
        look("identity", "row-page-title", {
          engine: "right",
          baselines: "right",
          usertour: { verdict: "right" },
        }),
      ],
      false,
    );
    expect(() => classTables(unnamed)).toThrow("usertour");
  });
});

describe("findProductBreaks", () => {
  // The step Usertour shows and the engine doesn't, with every baseline
  // failing too: only a run with the product finds it.
  const onlyTheirs = look("new-rows", "row-page-title", {
    engine: "nothing",
    baselines: "nothing",
    usertour: { verdict: "right" },
  });

  it("finds a step the product shows on the right element and the engine doesn't", () => {
    const breaks = findProductBreaks(onlyTheirs);
    expect(breaks).toMatchObject([
      {
        key: "mui-dashboard · new-rows · row-page-title",
        product: "usertour",
        engine: "nothing",
        reason: "ambiguous",
        alsoBy: [],
        fixedBy: null,
      },
    ]);
    expect(productBreakProblems(breaks, ["usertour"])).toEqual([
      `New break against usertour, fix it or list it with its ticket: ${say(breaks[0] ?? fail())}`,
    ]);
  });

  // The baselines' lists are every run's, CI's included, and a run in CI
  // has no product: the product's rows must not move a step on or off them.
  it("leaves the parity breaks to the baselines, and the step stays a miss", () => {
    expect(findBreaks(onlyTheirs)).toEqual([]);
    expect(findMisses(onlyTheirs).map(({ key }) => key)).toEqual([
      "mui-dashboard · new-rows · row-page-title",
    ]);
  });

  it("finds none where the engine shows the element too, or where the element is gone", () => {
    expect(
      findProductBreaks([
        ...look("identity", "row-page-title", {
          engine: "right",
          baselines: "right",
          usertour: { verdict: "right" },
        }),
        ...look("remove", "home", {
          engine: "nothing",
          baselines: "nothing",
          usertour: { verdict: "wrong" },
          onPage: false,
        }),
      ]),
    ).toEqual([]);
  });
});

function fail(): never {
  throw new Error("No break was found.");
}
