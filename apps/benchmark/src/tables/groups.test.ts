import { describe, expect, it } from "vitest";
import { formatGroupsTable, groupOf, groupsTable, totalsOf } from "./groups.ts";
import type {
  FingerprintResult,
  RecordChange,
  ResultRow,
  StepChange,
  Verdict,
} from "../results.ts";
import { engines } from "./tally.ts";

/**
 * Every engine's row for one look for one step: right unless `verdicts`
 * says otherwise, and the engine's row with what `ours` adds, such as a
 * followed selector.
 */
function look(
  mutation: string,
  change: StepChange | null,
  step: string,
  verdicts: Partial<Record<(typeof engines)[number], Verdict>> = {},
  ours: Partial<Pick<FingerprintResult, "followed" | "chosenBy">> = {},
): ResultRow[] {
  const expected = { step, tag: "button", role: "button", name: step };
  return engines.map((name): ResultRow => {
    const common = {
      fixture: "inbox",
      mutation,
      change,
      step,
      expected,
      verdict: verdicts[name] ?? "right",
      found: null,
    };
    return name === "fingerprint"
      ? {
          ...common,
          engine: name,
          tier: "exact",
          reason: null,
          followed: null,
          chosenBy: null,
          closest: [],
          ...ours,
        }
      : { ...common, engine: name, selector: "" };
  });
}

const record = (step: string, change: RecordChange["change"]): RecordChange => ({
  type: "record",
  step,
  change,
});
const relabelOpen: StepChange = {
  type: "relabel",
  step: "open",
  from: "Open",
  to: "Open email",
  kind: "adds_words",
  restyled: false,
  stableId: false,
};

/**
 * Shadcn's inbox, cut down. Row 3 is a step every selector finds on another
 * row before anything changes, as three rows of the virtualized inbox are.
 * Open is reworded, and the engine follows its recorded selector, flagged.
 * Approve's record is shown among another customer's, moved to the end of
 * the author's list, and the list virtualized with rows added above.
 */
const rows: ResultRow[] = [
  ...look("identity", null, "open"),
  ...look("identity", null, "row-3", {
    "css-selector": "wrong",
    "absolute-xpath": "wrong",
    "nth-child-path": "wrong",
  }),
  ...look(
    "relabel",
    relabelOpen,
    "open",
    { playwright: "nothing" },
    {
      followed: { selector: "css", failed: "name_mismatch" },
    },
  ),
  ...look("relabel", relabelOpen, "row-3", {
    "css-selector": "wrong",
    "absolute-xpath": "wrong",
    "nth-child-path": "wrong",
  }),
  ...look("change-record", record("approve", "another_customer"), "approve"),
  ...look(
    "change-record",
    record("approve", "moved_to_end"),
    "approve",
    {
      "css-selector": "wrong",
    },
    { chosenBy: "record" },
  ),
  ...look("new-rows", null, "approve"),
];

const results = {
  seed: 1,
  without: [],
  engineHash: "",
  engineVersion: "0.0.0",
  commit: null,
  browser: "",
  cases: [],
  virtualizedOnLoad: [],
  notApplicable: [],
  rows,
};

describe("groupOf", () => {
  it("puts a change by whose page has it", () => {
    const first = (mutation: string, change?: string) =>
      rows.find(
        (row) =>
          row.mutation === mutation &&
          (change === undefined || (row.change?.type === "record" && row.change.change === change)),
      );
    const groupOfFirst = (mutation: string, change?: string) => {
      const row = first(mutation, change);
      return row && groupOf(row);
    };
    expect(groupOfFirst("identity")).toBe("everyone");
    expect(groupOfFirst("relabel")).toBe("everyone");
    expect(groupOfFirst("change-record", "another_customer")).toBe("another_customer");
    expect(groupOfFirst("change-record", "moved_to_end")).toBe("own_records");
    expect(groupOfFirst("new-rows")).toBe("own_records");
  });
});

describe("groupsTable", () => {
  const table = groupsTable(results);
  const [everyone, anotherCustomer, ownRecords] = table.groups;

  it("counts each look once, in its group, and the steps wrong from the start apart", () => {
    expect(table.groups.map(({ group }) => group)).toEqual([
      "everyone",
      "another_customer",
      "own_records",
    ]);
    // Open and row 3 unchanged, and Open reworded. Row 3's look after the
    // rewording would count the selectors' miss again, so it is apart.
    expect(everyone?.total.onPage.looks).toBe(3);
    expect(table.wrongBeforeAnyChange.steps).toEqual(["inbox · row-3"]);
    expect(table.wrongBeforeAnyChange.after.onPage.looks).toBe(1);
    expect(table.wrongBeforeAnyChange.after.onPage.tally["css-selector"].wrong).toBe(1);
    expect(anotherCustomer?.total.onPage.looks).toBe(1);
    expect(ownRecords?.total.onPage.looks).toBe(2);
  });

  it("says how the engine found what it found, flagged apart", () => {
    expect(everyone?.total.onPage.tally.fingerprint.by.right.followed_css).toBe(1);
    expect(everyone?.total.onPage.tally.fingerprint.by.right.score).toBe(2);
    expect(ownRecords?.total.onPage.tally.fingerprint.by.right.record).toBe(1);
  });

  it("counts what each baseline finds and fails on beside the engine", () => {
    // The CSS selector finds Open twice and fails on row 3 unchanged, which
    // the engine finds on its score.
    expect(everyone?.total.against["css-selector"]).toMatchObject({
      theirsFinds: 2,
      theirsFails: 1,
      oursFinds: { score: 1 },
    });
    // Playwright fails on the reworded Open, which the engine finds only
    // by following the recorded CSS selector, flagged.
    expect(everyone?.total.against.playwright).toMatchObject({
      theirsFails: 1,
      oursFinds: { followed_css: 1 },
    });
  });

  it("splits each group by kind of change, in the order the mutations ran", () => {
    expect(everyone?.kinds.map(({ mutation, steps }) => `${mutation} ${steps}`)).toEqual([
      "identity all",
      "relabel changed",
    ]);
    expect(ownRecords?.kinds.map(({ mutation, change }) => `${mutation} ${change}`)).toEqual([
      "change-record moved_to_end",
      "new-rows null",
    ]);
  });

  it("prints the groups with their kinds, and the totals without", () => {
    const lines = formatGroupsTable(table);
    expect(lines.some((line) => line.includes("relabel · changed step"))).toBe(true);
    const totals = formatGroupsTable(totalsOf(table));
    expect(totals.some((line) => line.includes("relabel · changed step"))).toBe(false);
    expect(totals.some((line) => line.includes("Another customer's rows"))).toBe(true);
  });
});
