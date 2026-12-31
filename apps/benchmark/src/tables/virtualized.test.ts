import type { Followed } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import type { BenchmarkResults, ElementSummary, ResultRow, Scroll, Verdict } from "../results.ts";
import { engines, type Engine } from "./tally.ts";
import {
  formatVirtualizedTable,
  virtualizedTable,
  type VirtualizedGroupName,
  type VirtualizedTable,
} from "./virtualized.ts";

const element = (step: string): ElementSummary => ({ step, tag: "a", role: "link", name: step });

/**
 * Every engine's row for one step on one page of a virtualized list: with
 * the list at the top when `scroll` is null. Each engine's verdict is by
 * default the right answer: the element when the step's row is on the
 * page, and nothing when it isn't. The engine's is flagged when `followed`
 * is given. Only what the table reads is filled in.
 */
function rows(
  step: string,
  scroll: Scroll | null,
  { onPage = true, fixture = "shadcn-inbox" } = {},
  verdicts: Partial<Record<Engine, Verdict>> = {},
  followed: Followed | null = null,
): ResultRow[] {
  const mutation = scroll ? "virtualize-scrolled" : "virtualize";
  const at = { fixture, mutation, change: scroll, step };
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

const scrolledTo = (step: string, row: number): Scroll => ({ type: "scroll", step, row });

function results(cases: string[], ...groups: ResultRow[][]): BenchmarkResults {
  return {
    seed: 1,
    without: [],
    engineHash: "",
    engineVersion: "0.0.0",
    commit: null,
    browser: "",
    cases,
    virtualizedOnLoad: ["shadcn-inbox-virtualized"],
    notApplicable: [],
    rows: groups.flat(),
  };
}

/** Each group's looks and the engine's verdicts, as "looks: right / wrong / nothing". */
function read(table: VirtualizedTable): Partial<Record<VirtualizedGroupName, string>> {
  return Object.fromEntries(
    table.groups
      .filter(({ looks }) => looks > 0)
      .map(({ group, looks, tally: { fingerprint } }) => [
        group,
        `${looks}: ${fingerprint.right} / ${fingerprint.wrong} / ${fingerprint.nothing}`,
      ]),
  );
}

describe("virtualizedTable", () => {
  // shadcn-inbox at the top: email 3 is in view, email 60 isn't on the page,
  // and the search field isn't on the list. Then scrolled to each email.
  const inbox = results(
    [],
    rows("email-3", null),
    rows("email-60", null, { onPage: false }),
    rows("search", null),
    rows("email-3", scrolledTo("email-3", 3)),
    rows("email-60", scrolledTo("email-3", 3), { onPage: false }),
    rows("search", scrolledTo("email-3", 3)),
    rows("email-60", scrolledTo("email-60", 60)),
    rows("email-3", scrolledTo("email-60", 60), { onPage: false }, { "css-selector": "wrong" }),
    rows("search", scrolledTo("email-60", 60)),
  );

  it("counts the list at the top apart from the list scrolled, by whether the step's row is on the page", () => {
    expect(read(virtualizedTable(inbox, "whole_list"))).toEqual({
      top_on_page: "1: 1 / 0 / 0",
      top_off_page: "1: 0 / 0 / 1",
      scrolled_to: "2: 2 / 0 / 0",
      scrolled_away_off_page: "2: 0 / 0 / 2",
      off_list: "3: 3 / 0 / 0",
    });
  });

  it("takes the steps on rows from the ones the list was scrolled to", () => {
    expect(virtualizedTable(inbox, "whole_list")).toMatchObject({ fixtures: 1, steps: 2 });
  });

  // Scrolled to email 60, email 3's row is gone, and the selector recorded
  // for it finds another email in its slot: a false positive, silent.
  it("counts a baseline that finds an element where the step's row is off the page as wrong", () => {
    const away = virtualizedTable(inbox, "whole_list").groups.find(
      ({ group }) => group === "scrolled_away_off_page",
    );
    expect(away?.tally["css-selector"]).toMatchObject({ right: 0, wrong: 1, nothing: 1 });
  });

  it("counts the engine's flagged wrong rows apart from its silent ones", () => {
    const table = virtualizedTable(
      results(
        [],
        rows("email-3", scrolledTo("email-3", 3)),
        rows("email-60", scrolledTo("email-60", 60)),
        rows(
          "email-3",
          scrolledTo("email-60", 60),
          { onPage: false },
          { fingerprint: "wrong" },
          { selector: "css", failed: "too_weak" },
        ),
      ),
      "whole_list",
    );
    const away = table.groups.find(({ group }) => group === "scrolled_away_off_page");
    expect(away?.tally.fingerprint).toMatchObject({
      wrong: 1,
      by: { wrong: { score: 0, followed_css: 1 } },
    });
  });

  // The inbox virtualized as it loads: the unchanged page is the list at
  // the top, and its steps were captured on the list, not before it.
  describe("captured on the virtualized list", () => {
    const onLoad = { fixture: "shadcn-inbox-virtualized" };
    const loaded = results(
      [],
      ...inbox.rows.map((row) => [row]),
      rows("email-3", null, onLoad).map((row) => ({ ...row, mutation: "identity" })),
      rows("email-60", null, { ...onLoad, onPage: false }).map((row) => ({
        ...row,
        mutation: "identity",
      })),
      rows("email-60", scrolledTo("email-60", 60), onLoad),
      rows("email-3", scrolledTo("email-3", 3), onLoad),
    );

    it("counts the unchanged page as the list at the top, and only the fixture virtualized on load", () => {
      expect(read(virtualizedTable(loaded, "virtualized_list"))).toEqual({
        top_on_page: "1: 1 / 0 / 0",
        top_off_page: "1: 0 / 0 / 1",
        scrolled_to: "2: 2 / 0 / 0",
      });
    });

    it("leaves the fixture virtualized on load out of the list captured whole", () => {
      expect(read(virtualizedTable(loaded, "whole_list"))).toEqual(
        read(virtualizedTable(inbox, "whole_list")),
      );
    });
  });

  it("leaves out the case pages, which are written to break, and every other mutation", () => {
    const table = virtualizedTable(
      results(
        ["long-list"],
        rows("email-60", scrolledTo("email-60", 60), { fixture: "long-list" }),
        rows("email-3", null).map((row) => ({ ...row, mutation: "identity" })),
      ),
      "whole_list",
    );
    expect(table).toMatchObject({ fixtures: 0, steps: 0 });
    expect(read(table)).toEqual({});
  });
});

it("prints one line per group, the list at the top above the list scrolled", () => {
  const lines = formatVirtualizedTable(
    virtualizedTable(
      results(
        [],
        rows("email-60", null, { onPage: false }),
        rows("email-60", scrolledTo("email-60", 60)),
      ),
      "whole_list",
    ),
  );
  expect(lines[0]).toMatch(
    /^Virtualized lists, captured on the whole list before it was virtualized: 1 steps on the rows of 1 fixtures' lists/,
  );
  expect(lines[1]).toMatch(
    /looks\s+fingerprint\s+flagged\s+css-selector\s+absolute-xpath\s+nth-child-path\s+playwright\s+selenium-ide\s+cypress$/,
  );
  expect(lines.slice(2).map((line) => line.trim().split(/\s{2,}/)[0])).toEqual([
    "At the top, row on the page",
    "At the top, row off the page",
    "Scrolled to its row",
    "Scrolled to another, row on the page",
    "Scrolled to another, row off the page",
    "Steps not on the list",
  ]);
  expect(lines[3]).toMatch(
    /At the top, row off the page\s+1\s+0 \/ 0 \/ 1\s+0 \/ 0(\s+0 \/ 0 \/ 1){6}$/,
  );
});
