import type { Fingerprint, Signals } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import type { Candidate, CandidateProvider } from "../signals/candidate.ts";
import type { ResolveOutcome } from "./outcome.ts";
import { resolve } from "./resolve.ts";
import { defaultThresholds } from "./thresholds.ts";
import { tuningOf } from "./tuning.ts";
import { defaultWeights } from "../scoring/weights.ts";

// The weights and thresholds a flow delivers, read for the engine. Each case
// is something a flow fetched years after the engine was built can hold.

/** What a flow holds once it has crossed the network: JSON, read back. */
const delivered = (engine: unknown): unknown => JSON.parse(JSON.stringify(engine)) as unknown;

/** The same, from the text a server sent, for what `JSON.stringify` wouldn't write. */
const sent = (text: string): unknown => JSON.parse(text) as unknown;

const nothing = { weights: {}, thresholds: {} };

describe("what a flow delivers is read as the engine's options", () => {
  it("is nothing for a flow that delivers nothing, as every flow published before today", () => {
    expect(tuningOf(undefined)).toEqual(nothing);
  });

  it("is every weight and threshold the flow carries, as given", () => {
    const engine = {
      // Any amount, from zero: no weight has a top.
      weights: { highest: 100, high: 50, medium: 20, low: 10 },
      thresholds: { margin: 0.3, minimumEvidence: 70, minimumNameSimilarity: 0.4 },
    };
    expect(tuningOf(delivered(engine))).toEqual(engine);
  });

  it("is the engine's own defaults where those are what the flow carries", () => {
    const engine = delivered({ weights: defaultWeights, thresholds: defaultThresholds });
    expect(tuningOf(engine)).toEqual({ weights: defaultWeights, thresholds: defaultThresholds });
  });

  it.each([
    {
      case: "one weight",
      engine: { weights: { low: 0.5 } },
      read: { weights: { low: 0.5 }, thresholds: {} },
    },
    {
      case: "one threshold",
      engine: { thresholds: { minimumNameSimilarity: 0.4 } },
      read: { weights: {}, thresholds: { minimumNameSimilarity: 0.4 } },
    },
    { case: "empty lists", engine: { weights: {}, thresholds: {} }, read: nothing },
    { case: "an empty object", engine: {}, read: nothing },
  ])("is only what is there for a flow that carries $case", ({ engine, read }) => {
    expect(tuningOf(delivered(engine))).toEqual(read);
  });

  it.each([
    {
      case: "zero for a weight, which takes its signals out of the score",
      engine: { weights: { low: 0 } },
      read: { weights: { low: 0 }, thresholds: {} },
    },
    {
      case: "the whole score for a margin",
      engine: { thresholds: { margin: 1 } },
      read: { weights: {}, thresholds: { margin: 1 } },
    },
    {
      case: "zero for a threshold",
      engine: { thresholds: { minimumEvidence: 0 } },
      read: { weights: {}, thresholds: { minimumEvidence: 0 } },
    },
  ])("takes $case: the ends of a range are in it", ({ engine, read }) => {
    expect(tuningOf(delivered(engine))).toEqual(read);
  });
});

describe("a value this engine can't use is left out, and its own default stands", () => {
  it.each([
    {
      case: "a margin as text, as a form that didn't convert it sends",
      engine: { thresholds: { margin: "0.2" } },
    },
    { case: "a margin above 1", engine: { thresholds: { margin: 1.5 } } },
    { case: "a margin below zero", engine: { thresholds: { margin: -0.25 } } },
    {
      case: "a name similarity above 1, as a percentage is",
      engine: { thresholds: { minimumNameSimilarity: 50 } },
    },
    { case: "a floor of evidence below zero", engine: { thresholds: { minimumEvidence: -1 } } },
    { case: "a weight below zero", engine: { weights: { high: -4 } } },
    {
      case: "a weight that is null, as a cleared field is stored",
      engine: { weights: { high: null } },
    },
    { case: "a weight that is true", engine: { weights: { high: true } } },
    { case: "a weight in a list", engine: { weights: { high: [4] } } },
    { case: "weights as a list in the order of their classes", engine: { weights: [8, 4, 2, 1] } },
    { case: "thresholds as text", engine: { thresholds: "strict" } },
  ])("leaves out $case", ({ engine }) => {
    expect(tuningOf(delivered(engine))).toEqual(nothing);
  });

  it("leaves out a number too large for JSON, which is read as Infinity", () => {
    const engine = sent(
      '{ "weights": { "highest": 1e999 }, "thresholds": { "minimumEvidence": 1e999 } }',
    );
    expect(tuningOf(engine)).toEqual(nothing);
  });

  it("leaves out a weight for a class whose signals aren't scored, and a threshold it has never heard of", () => {
    // A later engine may read more than this one does.
    const engine = {
      weights: { high: 5, context_filter: 3, unscored: 3 },
      thresholds: { margin: 0.3, minimumLead: 2 },
    };
    expect(tuningOf(delivered(engine))).toEqual({
      weights: { high: 5 },
      thresholds: { margin: 0.3 },
    });
  });

  it("takes the values beside one it left out", () => {
    const engine = {
      weights: { highest: "8", high: 5 },
      thresholds: { margin: 2, minimumEvidence: 7 },
    };
    expect(tuningOf(delivered(engine))).toEqual({
      weights: { high: 5 },
      thresholds: { minimumEvidence: 7 },
    });
  });

  it.each([null, "strict", 3, true, [], [{ weights: { high: 5 } }]])(
    "reads %j in place of the weights and thresholds as nothing",
    (engine) => {
      expect(tuningOf(engine)).toEqual(nothing);
    },
  );
});

describe("the engine resolves by what a flow delivers", () => {
  const candidate = (handle: string, signals: Signals): Candidate<string> => ({ handle, signals });
  const page = (...candidates: Candidate<string>[]): CandidateProvider<string> => ({
    candidates: () => candidates,
  });
  const verdict = (outcome: ResolveOutcome<string>): string =>
    `${outcome.tier} ${outcome.status === "resolved" ? outcome.match.candidate.handle : outcome.reason}`;

  /** A Save button with no stable id, as resolve.test.ts has it. */
  const save: Fingerprint = {
    signals: {
      role: "button",
      accessibleName: "Save",
      containerChain: [{ role: "form", name: "Billing details" }, { role: "main" }],
      textNormalized: "save",
      classTokens: ["btn", "btn-primary"],
    },
    locale: "en-US",
  };
  /** The page after a release renamed it: by words, "save changes" is 1/3 like "save". */
  const renamed = page(
    candidate("save", {
      ...save.signals,
      accessibleName: "Save changes",
      textNormalized: "save changes",
    }),
  );

  it("abstains on Save renamed Save changes by its own thresholds, and shows it by a delivered one that asks less of the name", () => {
    expect(verdict(resolve(save, renamed))).toBe("low name_mismatch");
    expect(verdict(resolve(save, renamed, tuningOf(undefined)))).toBe("low name_mismatch");

    const tuned = tuningOf(delivered({ thresholds: { minimumNameSimilarity: 0.3 } }));

    expect(verdict(resolve(save, renamed, tuned))).toBe("healed save");
  });

  it("gives the same outcome by its defaults delivered as by its defaults built in", () => {
    const defaults = tuningOf(
      delivered({ weights: defaultWeights, thresholds: defaultThresholds }),
    );

    expect(resolve(save, renamed, defaults)).toEqual(resolve(save, renamed));
    const unchanged = page(candidate("save", save.signals));
    expect(resolve(save, unchanged, defaults)).toEqual(resolve(save, unchanged));
  });

  it("is as it was built where the delivered value is one it can't use", () => {
    const unusable = tuningOf(delivered({ thresholds: { minimumNameSimilarity: "0.3" } }));

    expect(verdict(resolve(save, renamed, unusable))).toBe("low name_mismatch");
  });

  it("abstains on a match that clears its own floor of evidence, by a delivered floor above it", () => {
    const unchanged = page(candidate("save", save.signals));
    expect(verdict(resolve(save, unchanged))).toBe("exact save");

    const stricter = tuningOf(delivered({ thresholds: { minimumEvidence: 100 } }));

    expect(verdict(resolve(save, unchanged, stricter))).toBe("low too_weak");
  });

  it("scores by a delivered weight: with nothing for class names, a button that only changed its classes is as it was captured", () => {
    const restyled = page(
      candidate("save", { ...save.signals, classTokens: ["button", "button--primary"] }),
    );
    expect(verdict(resolve(save, restyled))).toBe("healed save");

    const unweighted = tuningOf(delivered({ weights: { low: 0 } }));

    expect(verdict(resolve(save, restyled, unweighted))).toBe("exact save");
  });
});
