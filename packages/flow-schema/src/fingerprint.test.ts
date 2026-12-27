import { describe, expect, it } from "vitest";
import { Fingerprint } from "./index.ts";
import { platforms } from "./values.ts";

// Real captures from every platform live in fixtures/fingerprint and are
// checked by corpus.test.ts.

const issuePaths = (input: unknown) =>
  Fingerprint.safeParse(input).error?.issues.map((issue) => issue.path) ?? [];

describe("Fingerprint", () => {
  it.each(platforms)("says where it was made: %s", (platform) => {
    const made = { platform, signals: { role: "button", accessibleName: "Save" } };
    expect(Fingerprint.parse(made)).toEqual(made);
  });

  it("says nothing of where it was made on the web, as every fingerprint captured before platforms were named", () => {
    const made = { signals: { role: "button", accessibleName: "Save" } };
    expect(Fingerprint.parse(made)).toEqual(made);
  });

  it("rejects a platform odux has no capture for", () => {
    const paths = issuePaths({ platform: "flutter", signals: { role: "button" } });
    expect(paths).toEqual([["platform"]]);
    expect(issuePaths({ platform: "", signals: { role: "button" } })).toEqual([["platform"]]);
  });

  it("rejects empty values, which are not signals", () => {
    expect(issuePaths({ signals: { role: "" } })).toEqual([["signals", "role"]]);
    expect(issuePaths({ signals: { stableIds: [] } })).toEqual([["signals", "stableIds"]]);
    expect(issuePaths({ signals: { classTokens: [""] } })).toEqual([["signals", "classTokens", 0]]);
    expect(issuePaths({ signals: { recordedSelectors: { css: "" } } })).toEqual([
      ["signals", "recordedSelectors", "css"],
    ]);
    expect(issuePaths({ signals: { recordedSelectors: { xpath: "" } } })).toEqual([
      ["signals", "recordedSelectors", "xpath"],
    ]);
  });

  it("takes any of the three recorded selectors alone, since each is kept only if it found the element", () => {
    // An element inside an <svg> gets no XPath, and a fingerprint captured
    // before version 10 has none either.
    for (const recordedSelectors of [
      { css: "button.btn" },
      { positionalPath: "body > main:nth-child(1) > button:nth-child(2)" },
      { xpath: "/html/body/main/button[2]" },
    ]) {
      expect(issuePaths({ signals: { recordedSelectors } })).toEqual([]);
    }
  });

  it("takes the frames an element inside an iframe was recorded in, one selector for each", () => {
    // A support widget's Send, and a paragraph in a rich-text editor's
    // iframe inside an embedded form. An element in the page's own
    // document has none, so an empty list says nothing.
    const recorded = (frames: unknown) => ({
      signals: { recordedSelectors: { css: "button.btn.btn-primary", frames } },
    });
    const path = ["signals", "recordedSelectors", "frames"];
    expect(issuePaths(recorded(["iframe.support-widget"]))).toEqual([]);
    expect(issuePaths(recorded(["iframe.embedded-form", "iframe.tox-edit-area"]))).toEqual([]);
    expect(issuePaths(recorded([]))).toEqual([path]);
    expect(issuePaths(recorded([""]))).toEqual([[...path, 0]]);
    expect(issuePaths(recorded("iframe.support-widget"))).toEqual([path]);
  });

  it("rejects a row number that is not a place in a list, or counts in no way it names", () => {
    const row = (index: unknown) => ({ signals: { row: { depth: 0, index } } });
    const path = ["signals", "row", "index"];
    expect(issuePaths(row({ kind: "list_index", value: -1 }))).toEqual([[...path, "value"]]);
    expect(issuePaths(row({ kind: "aria_rowindex", value: 2.5 }))).toEqual([[...path, "value"]]);
    expect(issuePaths(row({ kind: "nth_child", value: 2 }))).toEqual([[...path, "kind"]]);
    expect(issuePaths({ signals: { row: { depth: 0, place: -1 } } })).toEqual([
      ["signals", "row", "place"],
    ]);
  });

  it("rejects a row key with no value, which names no record", () => {
    const row = { depth: 2, key: { attribute: "data-id", value: "" } };
    expect(issuePaths({ signals: { row } })).toEqual([["signals", "row", "key", "value"]]);
  });

  // What a row shows is a customer's data: Jenny Hess, New Member. A flow
  // holds its hash and never the text, so the schema takes nothing else.
  it("takes what a row shows only as a hash, never as its text", () => {
    const row = (content: unknown) => ({ signals: { row: { depth: 3, content } } });
    const path = ["signals", "row", "content"];
    expect(issuePaths(row("9c1f04ab"))).toEqual([]);
    expect(issuePaths(row("jenny hess new member"))).toEqual([path]);
    expect(issuePaths(row("9C1F04AB"))).toEqual([path]);
    expect(issuePaths(row("9c1f04a"))).toEqual([path]);
  });

  it("takes the rows of a step's twins only as hashes, and never an empty list", () => {
    const twinRows = (rows: unknown) => ({ signals: {}, twins: 1, twinRows: rows });
    expect(issuePaths(twinRows(["5d0a2c11", "00000000"]))).toEqual([]);
    expect(issuePaths(twinRows(["elliot fu"]))).toEqual([["twinRows", 0]]);
    expect(issuePaths(twinRows(["5d0a2c11", "4"]))).toEqual([["twinRows", 1]]);
    expect(issuePaths(twinRows([]))).toEqual([["twinRows"]]);
  });
});
