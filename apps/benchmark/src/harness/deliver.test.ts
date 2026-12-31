import { defaultThresholds, defaultWeights } from "@odux/engine-core";
import { describe, expect, it } from "vitest";
import { deliveredFrom } from "./deliver.ts";

// What `--deliver` reads from its file: the weights and thresholds a run has
// the engine resolve by, and the files it refuses.

const read = (given: unknown) => deliveredFrom(JSON.stringify(given), "tuning.json");

describe("the file a run delivers weights and thresholds from", () => {
  it("is read as the engine reads what a flow delivers", () => {
    const given = { weights: { low: 0.5 }, thresholds: { minimumEvidence: 7 } };
    expect(read(given)).toEqual(given);
  });

  it("holds the engine's own defaults where a run measures that delivering them changes nothing", () => {
    expect(read({ weights: defaultWeights, thresholds: defaultThresholds })).toEqual({
      weights: defaultWeights,
      thresholds: defaultThresholds,
    });
  });

  it("may hold only weights, only thresholds, or neither", () => {
    expect(read({ weights: { high: 5 } })).toEqual({ weights: { high: 5 }, thresholds: {} });
    expect(read({ thresholds: { margin: 0.3 } })).toEqual({
      weights: {},
      thresholds: { margin: 0.3 },
    });
    expect(read({})).toEqual({ weights: {}, thresholds: {} });
  });

  it.each([
    {
      case: "a threshold as text",
      given: { thresholds: { margin: "0.3" } },
      named: "thresholds.margin",
    },
    { case: "a margin above 1", given: { thresholds: { margin: 30 } }, named: "thresholds.margin" },
    {
      case: "a threshold the engine doesn't have",
      given: { thresholds: { minimumLead: 2 } },
      named: "thresholds.minimumLead",
    },
    { case: "a weight below zero", given: { weights: { low: -1 } }, named: "weights.low" },
    {
      case: "a weight for a class that isn't scored",
      given: { weights: { unscored: 1 } },
      named: "weights.unscored",
    },
    { case: "weights as a list", given: { weights: [8, 4, 2, 1] }, named: "weights" },
    { case: "a part the engine doesn't have", given: { margin: 0.3 }, named: "margin" },
    { case: "a list", given: [{ thresholds: { margin: 0.3 } }], named: "the whole of it" },
    { case: "a number", given: 0.3, named: "the whole of it" },
  ])(
    "is refused where it holds $case: the engine would keep its own, and the run would measure nothing",
    ({ given, named }) => {
      expect(() => read(given)).toThrow(`take nothing for ${named} in tuning.json`);
    },
  );

  it("names every value the engine wouldn't take, beside the ones it would", () => {
    const given = { weights: { high: 5, low: -1 }, thresholds: { margin: 2, minimumEvidence: 7 } };
    expect(() => read(given)).toThrow("take nothing for weights.low, thresholds.margin in");
  });

  it("is refused where it isn't JSON", () => {
    expect(() => deliveredFrom("margin: 0.3", "tuning.yaml")).toThrow(
      "--deliver takes a JSON file, and tuning.yaml isn't one.",
    );
  });
});
