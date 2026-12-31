import { mkdir, writeFile } from "node:fs/promises";
import type { AbstainReason } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { listFixtures } from "../fixtures.ts";
import type { ClassRow } from "./classes.ts";
import { checkFlagged, flaggedProblems } from "./flagged.ts";
import { runBenchmark } from "../harness/harness.ts";
import { unstatedBreaks, type KnownBreaks } from "./known-breaks.ts";
import { sum } from "./how.ts";
import { checkShownWhereGone, shownWhereGoneProblems } from "./gone.ts";
import { checkMisses, missProblems } from "./miss.ts";
import { mutations } from "../mutations/index.ts";
import {
  breakKey,
  byRoute,
  checkParity,
  findBreaks,
  listUnstated,
  notShown,
  parityProblems,
} from "./parity.ts";
import { buildReport, ciReport, type Report } from "./report.ts";
import { baselineNames, engines } from "./tally.ts";
import { shownRight, unchangedTable } from "./unchanged.ts";
import { checkWrongPages, wrongPageProblems } from "./wrong-page.ts";
import type { Baseline, ElementSummary, ResultRow, StepChange, Verdict } from "../results.ts";

const element = (step: string): ElementSummary => ({
  step,
  tag: "button",
  role: "button",
  name: step,
});

/**
 * The rows for one step: the engine's outcome, and each baseline's verdict,
 * by default right. Only what the parity check reads is filled in.
 */
function step(
  name: string,
  engine: { verdict: Verdict; reason?: AbstainReason },
  baselines: Partial<Record<Baseline, Verdict>> = {},
  mutation = "identity",
  change: StepChange | null = null,
): ResultRow[] {
  const at = { fixture: "invoices", mutation, change, step: name };
  const expected = element(name);
  const found = (verdict: Verdict) =>
    verdict === "right" ? expected : verdict === "wrong" ? element("other") : null;
  return [
    {
      ...at,
      engine: "fingerprint",
      expected,
      verdict: engine.verdict,
      tier: engine.verdict === "nothing" ? "abstain" : "exact",
      reason: engine.reason ?? null,
      followed: null,
      chosenBy: null,
      found: found(engine.verdict),
      closest: [],
    },
    ...baselineNames.map((baseline): ResultRow => {
      const verdict = baselines[baseline] ?? "right";
      return { ...at, engine: baseline, selector: "", expected, verdict, found: found(verdict) };
    }),
  ];
}

/**
 * Every place the report's tables disagree, with themselves or with each
 * other, one line each. None on a report that counts every look once.
 */
function disagreements(report: Report): string[] {
  const found: string[] = [];
  const same = (what: string, a: number, b: number) => {
    if (a !== b) found.push(`${what}: ${a} and ${b}`);
  };
  const add = (numbers: readonly number[]) => numbers.reduce((all, n) => all + n, 0);

  for (const table of report.classes) {
    const halves = (row: ClassRow) =>
      [row.changed, row.others].flatMap((looks) => [looks.onPage, looks.gone]);
    for (const row of [...table.fixtures, table.total, ...table.cases, table.caseTotal]) {
      const at = `${table.mutation} · ${row.name}`;
      for (const looks of [row.changed, row.others]) {
        for (const { looks: n, tally } of [looks.onPage, looks.gone]) {
          for (const engine of engines) {
            const { right, wrong, nothing } = tally[engine];
            same(`${at} · ${engine}'s verdicts and the looks`, right + wrong + nothing, n);
          }
          const { by, right, wrong, nothing, oneClick } = tally.fingerprint;
          same(`${at} · what its right elements rested on`, sum(by.right), right);
          same(`${at} · what its wrong elements rested on`, sum(by.wrong), wrong);
          if (oneClick > nothing) found.push(`${at}: more one-click nothings than nothings`);
        }
        for (const engine of engines) {
          same(`${at} · ${engine} right with the element gone`, looks.gone.tally[engine].right, 0);
          const { reported, silent, notMeasured } = looks.misses[engine];
          const onPage = looks.onPage.tally[engine];
          same(
            `${at} · ${engine}'s misses`,
            reported + silent + notMeasured,
            onPage.wrong + onPage.nothing + looks.gone.tally[engine].wrong,
          );
        }
      }
    }
    for (const [name, rows, total] of [
      ["fixtures", table.fixtures, table.total],
      ["case pages", table.cases, table.caseTotal],
    ] as const) {
      same(
        `${table.mutation} · the ${name} and their total`,
        add(rows.flatMap(halves).map(({ looks }) => looks)),
        add(halves(total).map(({ looks }) => looks)),
      );
    }

    // Beside the tables that count the same looks another way.
    const all = halves(table.total);
    const onPage = [table.total.changed.onPage, table.total.others.onPage];
    const finds = report.finds.kinds.find(({ kind }) => kind === table.mutation);
    same(
      `${table.mutation} · looks with the element on the page, and the finds table's`,
      add(onPage.map(({ looks }) => looks)),
      finds?.looks ?? 0,
    );
    const wrong = report.unchanged.afterChanges.kinds.find(({ kind }) => kind === table.mutation);
    same(
      `${table.mutation} · looks, and the wrong-element table's`,
      add(all.map(({ looks }) => looks)),
      wrong?.looks ?? 0,
    );
    for (const engine of engines) {
      const right = add(onPage.map(({ tally }) => tally[engine].right));
      if (engine === "fingerprint") {
        same(
          `${table.mutation} · the engine's finds, and the finds table's`,
          right,
          finds ? sum(finds.found) : 0,
        );
      } else {
        same(
          `${table.mutation} · ${engine}'s finds, and the finds table's`,
          right,
          finds?.against[engine].theirsFinds ?? 0,
        );
      }
      same(
        `${table.mutation} · ${engine}'s wrong elements, and the wrong-element table's`,
        add(all.map(({ tally }) => tally[engine].wrong)),
        wrong?.tally[engine].wrong ?? 0,
      );
    }
  }

  const changedSteps = (mutation: string) => {
    const total = report.classes.find((table) => table.mutation === mutation)?.total.changed;
    return (total?.onPage.looks ?? 0) + (total?.gone.looks ?? 0);
  };
  const { rewrites, removals, unpaired } = report.paired;
  const changes = (groups: typeof rewrites) => add(groups.map((group) => group.changes));
  same(
    "the rewrites, and the relabel class's changed steps",
    changes(rewrites),
    changedSteps("relabel"),
  );
  same(
    "the removals, and the remove class's changed steps",
    changes(removals) + changes(unpaired),
    changedSteps("remove"),
  );
  same(
    "the steps on unchanged pages, and the identity class's",
    report.unchanged.total.steps,
    report.classes.find((table) => table.mutation === "identity")?.total.changed.onPage.looks ?? 0,
  );

  // The record table counts the change-record class's changed steps change
  // by change, on the fixtures and on the case pages apart.
  const recordClass = report.classes.find((table) => table.mutation === "change-record");
  for (const [name, part, row] of [
    ["fixtures", report.records.fixtures, recordClass?.total],
    ["case pages", report.records.cases, recordClass?.caseTotal],
  ] as const) {
    for (const half of ["onPage", "gone"] as const) {
      const at = `the record table on the ${name}, ${half}`;
      same(
        `${at}: its changes and its total`,
        add(part.changes.map((change) => change[half].looks)),
        part.total[half].looks,
      );
      same(
        `${at}, and the change-record class's`,
        part.total[half].looks,
        row?.changed[half].looks ?? 0,
      );
      for (const engine of engines) {
        for (const verdict of ["right", "wrong", "nothing"] as const) {
          same(
            `${at} · ${engine} ${verdict}, and the change-record class's`,
            part.total[half].tally[engine][verdict],
            row?.changed[half].tally[engine][verdict] ?? 0,
          );
        }
      }
    }
  }
  return found;
}

describe("disagreements", () => {
  const run = {
    seed: 1,
    without: [],
    engineHash: "",
    engineVersion: "0.0.0",
    commit: null,
    browser: "",
    cases: [],
    virtualizedOnLoad: [],
    notApplicable: [],
    rows: [
      ...step("save", { verdict: "right" }),
      ...step("help", { verdict: "nothing", reason: "ambiguous" }, { "css-selector": "wrong" }),
    ],
  };

  it("finds none in a report whose tables count the same rows", () => {
    expect(disagreements(buildReport(run))).toEqual([]);
  });

  // A finds table that left out a kind of change would publish a first
  // count with fewer looks in it than the class table beside it.
  it("names a count one table has and another doesn't", () => {
    const report = buildReport(run);
    const lost = { ...report, finds: { ...report.finds, kinds: [] } };
    expect(disagreements(lost)).toEqual([
      "identity · looks with the element on the page, and the finds table's: 2 and 0",
      "identity · the engine's finds, and the finds table's: 1 and 0",
      // The CSS selector is wrong on Help, and every other baseline finds both.
      ...baselineNames.map(
        (name) =>
          `identity · ${name}'s finds, and the finds table's: ${name === "css-selector" ? 1 : 2} and 0`,
      ),
    ]);
  });
});

describe("findBreaks", () => {
  it("finds a step the engine abstains on and every baseline finds, as on every row's More actions", () => {
    const rows = step("row-menu", { verdict: "nothing", reason: "ambiguous" });
    expect(findBreaks(rows)).toEqual([
      {
        key: "invoices · identity · row-menu",
        engine: "nothing",
        reason: "ambiguous",
        rightBy: baselineNames,
      },
    ]);
  });

  it("finds a step the engine points at another element for, which is worse", () => {
    const rows = step("save", { verdict: "wrong" });
    expect(findBreaks(rows)).toMatchObject([{ engine: "wrong", reason: null }]);
  });

  // After a rehash, the CSS selector loses a step it recorded by class, and
  // the positional baselines still find it. One baseline is enough: a DAP
  // that records positions shows the guide.
  it("finds a step only some baselines find", () => {
    const rows = step(
      "color-mode",
      { verdict: "nothing", reason: "ambiguous" },
      { "css-selector": "nothing" },
      "rehash-classes",
    );
    expect(findBreaks(rows)).toMatchObject([
      {
        key: "invoices · rehash-classes · color-mode",
        rightBy: baselineNames.filter((name) => name !== "css-selector"),
      },
    ]);
  });

  // With Export removed, the positional selectors slide onto Import and the
  // engine rightly finds nothing. So do Selenium IDE's and Cypress's, which
  // name Export's place in the toolbar, and Playwright's, which names its
  // label, finds nothing. No baseline is right, so nothing breaks.
  it("finds nothing where no baseline finds the right element", () => {
    const rows = step(
      "export",
      { verdict: "nothing", reason: "name_mismatch" },
      {
        "css-selector": "nothing",
        "absolute-xpath": "wrong",
        "nth-child-path": "wrong",
        playwright: "nothing",
        "selenium-ide": "wrong",
        cypress: "wrong",
      },
      "export removed",
    );
    expect(findBreaks(rows)).toEqual([]);
  });

  it("finds nothing where the engine finds the right element", () => {
    expect(findBreaks(step("export", { verdict: "right" }))).toEqual([]);
  });

  it("names the change a step was read under, for a mutation that changes one step at a time", () => {
    const rewrite: StepChange = {
      type: "relabel",
      step: "save",
      from: "Save",
      to: "Save changes",
      kind: "adds_words",
      restyled: true,
      stableId: false,
    };
    const rows = step(
      "save",
      { verdict: "nothing", reason: "name_mismatch" },
      {},
      "relabel",
      rewrite,
    );
    expect(findBreaks(rows)).toMatchObject([
      { key: "invoices · relabel (save: Save → Save changes, restyled) · save" },
    ]);
  });

  describe("on a step the change didn't touch", () => {
    const exportRemoved: StepChange = {
      type: "removal",
      step: "export",
      slot: "taken",
      stableId: false,
    };
    const afterRemoval = (verdict: Verdict) =>
      step("row-menu", { verdict, reason: "ambiguous" }, {}, "remove", exportRemoved);

    // Every row's More actions ties on the unchanged page, and still ties
    // once Export is gone: one break, listed once, under identity.
    it("leaves out a break the unchanged page has too", () => {
      const rows = [
        ...step("row-menu", { verdict: "nothing", reason: "ambiguous" }),
        ...afterRemoval("nothing"),
      ];
      expect(findBreaks(rows).map(({ key }) => key)).toEqual(["invoices · identity · row-menu"]);
    });

    it("finds a break the change caused", () => {
      const rows = [...step("row-menu", { verdict: "right" }), ...afterRemoval("nothing")];
      expect(findBreaks(rows).map(({ key }) => key)).toEqual([
        "invoices · remove (export) · row-menu",
      ]);
    });

    // It found nothing on the unchanged page, and points at another element
    // after the change, which is worse.
    it("finds a break that got worse after the change", () => {
      const rows = [
        ...step("row-menu", { verdict: "nothing", reason: "ambiguous" }),
        ...afterRemoval("wrong"),
      ];
      expect(findBreaks(rows).map(({ key }) => key)).toEqual([
        "invoices · identity · row-menu",
        "invoices · remove (export) · row-menu",
      ]);
    });
  });
});

describe("checkParity", () => {
  const rows = [
    ...step("row-menu", { verdict: "nothing", reason: "ambiguous" }),
    ...step("save", { verdict: "wrong" }),
    ...step("export", { verdict: "right" }),
    ...step("status", { verdict: "nothing", reason: "too_weak" }),
  ];

  it("passes when the run breaks exactly where the list says", () => {
    const known: KnownBreaks = {
      findsNothing: {
        "invoices · identity · row-menu": ["ODUX-72"],
        "invoices · identity · status": ["ODUX-68"],
      },
      pointsElsewhere: { "invoices · identity · save": ["ODUX-73"] },
    };
    expect(parityProblems(checkParity(rows, known))).toEqual([]);
  });

  it("fails on a break the list doesn't have", () => {
    const known: KnownBreaks = {
      findsNothing: { "invoices · identity · row-menu": ["ODUX-72"] },
      pointsElsewhere: { "invoices · identity · save": ["ODUX-73"] },
    };
    expect(parityProblems(checkParity(rows, known))).toEqual([
      "New break, fix it or list it with its ticket: invoices · identity · status: " +
        `the engine finds nothing (too_weak), and ${baselineNames.join(", ")} found the right one`,
    ]);
  });

  // The engine used to find nothing for Save, and now points at another
  // element. Still a break, and a worse one, so it doesn't pass as known.
  it("fails on a break listed under the other outcome", () => {
    const known: KnownBreaks = {
      findsNothing: {
        "invoices · identity · row-menu": ["ODUX-72"],
        "invoices · identity · status": ["ODUX-68"],
        "invoices · identity · save": ["ODUX-73"],
      },
      pointsElsewhere: {},
    };
    expect(parityProblems(checkParity(rows, known))).toEqual([
      "Listed under the other outcome, move it: invoices · identity · save: " +
        `the engine points at another element, and ${baselineNames.join(", ")} found the right one`,
    ]);
  });

  // Export resolves now, so its entry would hide a regression if it stayed.
  // So would an entry naming a step that doesn't exist.
  it("fails on a listed break that no longer breaks, so the list only shrinks", () => {
    const known: KnownBreaks = {
      findsNothing: {
        "invoices · identity · row-menu": ["ODUX-72"],
        "invoices · identity · status": ["ODUX-68"],
        "invoices · identity · export": ["ODUX-45"],
        "invoices · identity · no-such-step": ["ODUX-45"],
      },
      pointsElsewhere: { "invoices · identity · save": ["ODUX-73"] },
    };
    expect(parityProblems(checkParity(rows, known))).toEqual([
      "No longer breaks, take it off the list: invoices · identity · export",
      "No longer breaks, take it off the list: invoices · identity · no-such-step",
    ]);
  });

  // The users admin, run with its developer's data-odux-route taken out, as
  // users-unstated: on another workspace's page the engine finds nothing,
  // since capture never guesses that the workspace's name is a parameter.
  // Those breaks are kept apart from parity (agreed 26 Nov 2026, ODUX-98).
  describe("on a fixture's -unstated version", () => {
    const filter = step(
      "filter",
      { verdict: "nothing", reason: "no_candidates" },
      {},
      "another-project",
    );
    const results = {
      unstated: ["users-unstated"],
      rows: [
        ...rows,
        ...filter.map((row) => ({ ...row, fixture: "users", verdict: "right" as const })),
        ...filter.map((row) => ({ ...row, fixture: "users-unstated" })),
      ],
    };
    const key = "users-unstated · another-project · filter";

    it("keeps its breaks off the parity list", () => {
      const { stated, unstated } = byRoute(results);
      expect(findBreaks(stated).map(({ key }) => key)).toEqual([
        "invoices · identity · row-menu",
        "invoices · identity · save",
        "invoices · identity · status",
      ]);
      expect(findBreaks(unstated).map(({ key }) => key)).toEqual([key]);
    });

    it("holds them to a list of their own, which only shrinks", () => {
      const { unstated } = byRoute(results);
      const listed = { findsNothing: { [key]: "data-odux-route" }, pointsElsewhere: {} };
      expect(parityProblems(checkParity(unstated, listed), listUnstated)).toEqual([]);
      expect(
        parityProblems(
          checkParity(unstated, { findsNothing: {}, pointsElsewhere: {} }),
          listUnstated,
        ),
      ).toEqual([
        `New break, fix it or list it in unstatedBreaks: ${key}: ` +
          `the engine finds nothing (no_candidates), and ${baselineNames.join(", ")} found the right one`,
      ]);
      expect(parityProblems(checkParity([], listed), listUnstated)).toEqual([
        `No longer breaks, take it off the list: ${key}`,
      ]);
    });
  });
});

// The check that fails CI: every fixture and case page under every
// mutation, with the seed `pnpm bench` runs by default. It loads each page
// to capture it, then once per mutation, and once per change under the
// mutations that change one step at a time. The wrappers added 1,065
// loads (ODUX-51): on an M-series Mac the run went from 99 seconds to 208,
// and on CI's runner from 255 seconds to 639, past the ten minutes it had
// (23 Nov 2026). So it got twenty. Shadow DOM's 354 moves (ODUX-55) took
// the Mac from 204 seconds to 274, about 890 on CI's runner, which took
// 661 before them. CI's runner varies on its own: on 24 Nov 2026 it took
// 657 seconds for PR 112 and 964 for PR 113, where the Mac took 277 for
// both, 3.5 times as long. The two fixtures the engine was never tuned on
// (ODUX-117) took the Mac from 279 seconds to 315, about 1,100 at that
// rate, so it gets thirty minutes. Another project's page (ODUX-98) added a
// second: on 26 Nov 2026 the Mac took 320 seconds on master and 321 with
// it, about 1,120 on CI's runner. Renumbering the ids a framework
// generates (ODUX-164) loads eight pages once more: on 1 Dec 2026 the Mac
// took 332 seconds on master and 333 with it, about 1,170 on CI's runner.
// Two more fixtures the engine was never tuned on (ODUX-215) add 3,598
// looks: on 12 Dec 2026 the Mac took 329 seconds on master and 383 with
// them, about 1,350 on CI's runner at that rate, which leaves a quarter of
// its thirty minutes. The next fixtures need a longer limit there. On 29
// Dec 2026 the fixtures began to run side by side, one for every two cores:
// the Mac went from 387 seconds to 104, with the same report, and a runner
// with two cores still takes them one by one. In our private repo CI replays
// the run of whoever changed a file this reads (scripts/bench-result.ts).
// The same run checks the steps the engine misses that no baseline finds
// either (miss.ts), the steps flagged on unchanged pages (flagged.ts), the
// steps shown on another page of their app (wrong-page.ts) and the steps
// shown after a change took their element away (gone.ts), rather than
// loading every page again.
//
// It also holds the report of unchanged pages (unchanged.ts) to the same
// rows the checks read. The report is what a reader sees and the lists are
// what CI fails on, so an abstain or a flag that one had and the other
// didn't would let the published rate say less than CI knows.
//
// And it holds the report's tables to each other (report.ts). Each is made
// from the same rows by its own module, so a look one table counted and
// another didn't shows up as two numbers that should agree and don't.
//
// Last, it keeps the report (ciReport), which is the one `pnpm bench` writes
// for the same files: every fixture, every mutation, seed 1. The results
// page is deployed from it (.github/workflows/deploy-benchmark.yml), so the
// benchmark isn't run a second time for the page. Turborepo keeps the file
// with this test's result (turbo.json), so a run that replays the test has
// it too.
it(
  "breaks parity, misses steps, flags steps on unchanged pages, shows steps on another page and shows steps whose element is gone only where src/tables/known-breaks.ts says",
  { timeout: 1_800_000 },
  async () => {
    const results = await runBenchmark({ fixtures: await listFixtures(), mutations, seed: 1 });
    const { rows } = results;
    const { stated, unstated } = byRoute(results);
    expect([
      ...parityProblems(checkParity(stated)),
      ...parityProblems(checkParity(unstated, unstatedBreaks), listUnstated),
      ...missProblems(checkMisses(rows)),
      ...flaggedProblems(checkFlagged(rows)),
      ...wrongPageProblems(checkWrongPages(rows)),
      ...shownWhereGoneProblems(checkShownWhereGone(rows)),
    ]).toEqual([]);

    const unchanged = unchangedTable(results);
    const keys = (steps: typeof unchanged.abstains) => steps.map(breakKey).sort();
    expect(keys(unchanged.flagged)).toEqual([...checkFlagged(rows).flagged].sort());
    expect(keys([...unchanged.abstains, ...unchanged.wrong])).toEqual(
      notShown(rows)
        .filter(({ engine }) => engine.mutation === "identity")
        .map(({ key }) => key)
        .sort(),
    );
    for (const counts of [...unchanged.fixtures, unchanged.total, unchanged.cases]) {
      expect(shownRight(counts) + counts.wrong + counts.abstained, counts.name).toBe(counts.steps);
    }

    const report = buildReport(results);
    expect(disagreements(report)).toEqual([]);

    await mkdir(new URL(".", ciReport), { recursive: true });
    await writeFile(ciReport, `${JSON.stringify(report, null, 2)}\n`);
  },
);
