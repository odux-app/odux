import type { Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { formatRecordTable, recordTable, type RecordPart } from "./records.ts";
import type {
  BenchmarkResults,
  ElementSummary,
  RecordChange,
  RecordChangeName,
  ResultRow,
  Verdict,
} from "../results.ts";
import { engines, type Engine } from "./tally.ts";

const element = (step: string): ElementSummary => ({
  step,
  tag: "button",
  role: "checkbox",
  name: "Select row",
});

/**
 * Every engine's row for one step after one change to a record. Each
 * engine's verdict is by default the right answer: the element when it is
 * on the page, and nothing when its record is gone. The engine's is
 * flagged when `followed` is given.
 */
function rows(
  step: string,
  change: RecordChange,
  { onPage = true, fixture = "shadcn-tasks" } = {},
  verdicts: Partial<Record<Engine, Verdict>> = {},
  followed: Followed | null = null,
): ResultRow[] {
  const at = { fixture, mutation: "change-record", change, step };
  const expected = onPage ? element(step) : null;
  return engines.map((engine): ResultRow => {
    const verdict = verdicts[engine] ?? (onPage ? "right" : "nothing");
    const found = verdict === "right" ? expected : verdict === "wrong" ? element("other") : null;
    const common = { ...at, expected, verdict, found };
    return engine === "fingerprint"
      ? { ...common, engine, tier: "exact", reason: null, followed, chosenBy: null, closest: [] }
      : { ...common, engine, selector: "" };
  });
}

const changed = (step: string, change: RecordChangeName): RecordChange => ({
  type: "record",
  step,
  change,
});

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

/** Each change with looks, as "on page / gone: the engine's right / wrong / nothing". */
function read(part: RecordPart): Partial<Record<RecordChangeName | "total", string>> {
  return Object.fromEntries(
    [...part.changes, part.total]
      .filter(({ onPage, gone }) => onPage.looks + gone.looks > 0)
      .map(({ change, onPage, gone }) => {
        const ours = (looks: typeof onPage) => {
          const { right, wrong, nothing } = looks.tally.fingerprint;
          return `${right} / ${wrong} / ${nothing}`;
        };
        return [change, `${onPage.looks} / ${gone.looks}: ${ours(onPage)} · ${ours(gone)}`];
      }),
  );
}

describe("recordTable", () => {
  // Task 3's checkbox on shadcn's table, with its row removed, replaced by a
  // new task, and moved to the top. The row-menu step sits on the same row
  // and is looked for after each change too, which the class table counts.
  const tasks = results(
    [],
    rows("select-row", changed("select-row", "unchanged")),
    rows("select-row", changed("select-row", "removed"), { onPage: false }),
    rows(
      "select-row",
      changed("select-row", "replaced"),
      { onPage: false },
      {
        fingerprint: "wrong",
        "css-selector": "wrong",
      },
    ),
    rows("select-row", changed("select-row", "moved_to_top"), {}, { "css-selector": "wrong" }),
    rows("row-menu", changed("select-row", "removed"), { onPage: false }),
  );

  it("counts the changed step after each change, apart from every other step", () => {
    expect(read(recordTable(tasks).fixtures)).toEqual({
      unchanged: "1 / 0: 1 / 0 / 0 · 0 / 0 / 0",
      removed: "0 / 1: 0 / 0 / 0 · 0 / 0 / 1",
      replaced: "0 / 1: 0 / 0 / 0 · 0 / 1 / 0",
      moved_to_top: "1 / 0: 1 / 0 / 0 · 0 / 0 / 0",
      total: "2 / 2: 2 / 0 / 0 · 0 / 1 / 1",
    });
  });

  it("names how many steps and pages the changes ran on", () => {
    const { fixtures } = recordTable(tasks);
    expect([fixtures.pages, fixtures.steps]).toEqual([1, 1]);
  });

  it("keeps every change in order, with noughts for one no page had", () => {
    const { changes } = recordTable(tasks).fixtures;
    expect(changes.map(({ change }) => change).slice(0, 3)).toEqual([
      "unchanged",
      "removed",
      "replaced",
    ]);
    expect(changes.find(({ change }) => change === "reversed")?.onPage.looks).toBe(0);
  });

  // The row-menu case page is written to break, so it is counted apart and
  // in no total with the fixtures.
  it("counts the case pages apart from the fixtures", () => {
    const table = recordTable(
      results(
        ["row-menu"],
        rows("select-row", changed("select-row", "unchanged")),
        rows("row-menu", changed("row-menu", "unchanged"), { fixture: "row-menu" }),
        rows(
          "row-menu",
          changed("row-menu", "edited_and_moved_to_end"),
          { fixture: "row-menu" },
          {
            fingerprint: "nothing",
            "css-selector": "wrong",
            "absolute-xpath": "wrong",
            "nth-child-path": "wrong",
          },
        ),
      ),
    );
    expect(read(table.fixtures)).toEqual({
      unchanged: "1 / 0: 1 / 0 / 0 · 0 / 0 / 0",
      total: "1 / 0: 1 / 0 / 0 · 0 / 0 / 0",
    });
    expect(read(table.cases)).toEqual({
      unchanged: "1 / 0: 1 / 0 / 0 · 0 / 0 / 0",
      edited_and_moved_to_end: "1 / 0: 0 / 0 / 1 · 0 / 0 / 0",
      total: "2 / 0: 1 / 0 / 1 · 0 / 0 / 0",
    });
  });

  // A step whose record was replaced shows on the new record's control,
  // flagged: still a wrong element, but its author is told.
  it("splits the engine's wrong elements by whether it flagged them", () => {
    // Taken by the place its CSS selector finds, where the step's record
    // has left the list.
    const flagged: Followed = { selector: "css", failed: "ambiguous" };
    const table = recordTable(
      results(
        [],
        rows(
          "edit-user",
          changed("edit-user", "moved_to_end"),
          { fixture: "tailwind-users" },
          {
            fingerprint: "wrong",
            "css-selector": "wrong",
          },
          flagged,
        ),
        rows(
          "edit-user",
          changed("edit-user", "replaced"),
          { fixture: "tailwind-users", onPage: false },
          {
            fingerprint: "wrong",
          },
        ),
      ),
    );
    const lines = formatRecordTable(table);
    expect(lines).toContainEqual(
      "    fingerprint     right 0, 0 flagged · wrong with no flag 1 · wrong flagged 1 · " +
        "nothing 0, 0 with the element on the page",
    );
    expect(lines).toContainEqual(
      "    css-selector    right 0 · wrong 1 · nothing 1, 0 with the element on the page",
    );
  });

  it("says so where no step had twins", () => {
    const table = recordTable(results([], rows("select-row", changed("select-row", "unchanged"))));
    expect(formatRecordTable(table)).toContainEqual(
      "On the case pages, in no total with the fixtures: no step had twins or an icon alone.",
    );
  });
});
