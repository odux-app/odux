import { describe, expect, it } from "vitest";
import { listFixtures } from "./fixtures.ts";
import { runBenchmark } from "./harness.ts";
import { identity } from "./mutations/identity.ts";
import type { CapturedStep } from "./results.ts";
import { isLeftOut, without } from "./without.ts";

/** MUI's Select row on record 3's row, as capture version 3 records its row. */
const selectRow: CapturedStep = {
  step: "select-row",
  fingerprint: {
    captureVersion: 3,
    signals: {
      role: "checkbox",
      accessibleName: "Select row",
      recordedSelectors: { css: "div.even.MuiDataGrid-row:nth-child(3) > div > span > input" },
      row: {
        depth: 3,
        place: 2,
        index: { kind: "aria_rowindex", value: 4 },
        key: { attribute: "data-id", value: "3" },
      },
    },
    locale: "en",
  },
  selectors: {
    "css-selector": "a",
    "absolute-xpath": "b",
    "nth-child-path": "c",
    playwright: "d",
    "selenium-ide": "e",
    cypress: "f",
  },
};

describe("without", () => {
  it("leaves a whole signal out of the fingerprint, and nothing else", () => {
    const { signals } = without(selectRow, ["row"]).fingerprint;
    expect(Object.keys(signals)).toEqual(["role", "accessibleName", "recordedSelectors"]);
    expect(signals.recordedSelectors).toEqual(selectRow.fingerprint.signals.recordedSelectors);
    expect(without(selectRow, ["row"])).toMatchObject({
      step: "select-row",
      selectors: selectRow.selectors,
      fingerprint: { captureVersion: 3, locale: "en" },
    });
  });

  it("leaves out a row's record key alone, so a run measures the numbers without it", () => {
    expect(without(selectRow, ["row.key"]).fingerprint.signals.row).toEqual({
      depth: 3,
      place: 2,
      index: { kind: "aria_rowindex", value: 4 },
    });
  });

  // Without the rows of its twins, a step is told from them by its own
  // record alone, so a run measures what remembering them adds.
  it("leaves out the rows of a step's twins, and keeps the step's own row", () => {
    const twinned: CapturedStep = {
      ...selectRow,
      fingerprint: { ...selectRow.fingerprint, twins: 2, twinRows: ["a87ff679", "c81e728d"] },
    };
    const { fingerprint } = without(twinned, ["twinRows"]);
    expect(fingerprint).not.toHaveProperty("twinRows");
    expect(fingerprint).toMatchObject({
      twins: 2,
      signals: { row: selectRow.fingerprint.signals.row },
    });
    expect(twinned.fingerprint.twinRows).toEqual(["a87ff679", "c81e728d"]);
  });

  // Without the other rows of its list, a step with no twins takes any
  // other key for another record's, as it did before capture remembered
  // them, so a run measures what remembering them adds.
  it("leaves out the other rows of a step's list, and keeps the step's own row", () => {
    const listed: CapturedStep = {
      ...selectRow,
      fingerprint: { ...selectRow.fingerprint, listRows: ["a87ff679", "c81e728d"] },
    };
    const { fingerprint } = without(listed, ["listRows"]);
    expect(fingerprint).not.toHaveProperty("listRows");
    expect(fingerprint.signals.row).toEqual(selectRow.fingerprint.signals.row);
    expect(listed.fingerprint.listRows).toEqual(["a87ff679", "c81e728d"]);
  });

  it("changes nothing in the step it was given", () => {
    without(selectRow, ["row", "recordedSelectors"]);
    expect(selectRow.fingerprint.signals.row?.key).toEqual({ attribute: "data-id", value: "3" });
    expect(without(selectRow, [])).toBe(selectRow);
  });

  it("knows a signal's name, row.key, twinRows and listRows, and nothing else", () => {
    expect(["row", "row.key", "twinRows", "listRows", "recordedSelectors"].every(isLeftOut)).toBe(
      true,
    );
    expect(["row.index", "rows", ""].some(isLeftOut)).toBe(false);
  });
});

// The row-menu case page: More actions on every row ties on its score, so
// the engine tells row 3's by its record, or else by the place its recorded
// selector finds. Without the row and the selectors in the fingerprint it
// shows nothing, and the baselines, which keep theirs apart, still find it.
it("runs the engine without the part, and says so in the results", async () => {
  const fixtures = (await listFixtures()).filter(({ name }) => name === "row-menu");
  const run = (parts: Parameters<typeof without>[1]) =>
    runBenchmark({ fixtures, mutations: [identity], seed: 1, without: parts });
  const [full, ablated] = await Promise.all([run([]), run(["row", "recordedSelectors"])]);
  const verdicts = ({ rows }: typeof full) =>
    Object.fromEntries(rows.map(({ engine, verdict }) => [engine, verdict]));

  expect(full.without).toEqual([]);
  expect(verdicts(full)).toMatchObject({ fingerprint: "right", "css-selector": "right" });
  expect(ablated.without).toEqual(["row", "recordedSelectors"]);
  expect(verdicts(ablated)).toMatchObject({ fingerprint: "nothing", "css-selector": "right" });
});
