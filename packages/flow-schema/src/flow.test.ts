import { describe, expect, it } from "vitest";
import { Flow, Step, TargetingRule } from "./index.ts";
import { schemaVersion } from "./values.ts";

// A full modal, tooltip and beacon flow lives in fixtures/flow and is checked
// by corpus.test.ts.

const minimalFlow = {
  schemaVersion: 1,
  id: "flow_welcome",
  name: "Welcome",
  targeting: [],
  steps: [{ type: "modal", id: "hello", body: "Welcome aboard." }],
};

describe("Flow", () => {
  it("accepts one modal shown everywhere", () => {
    expect(Flow.safeParse(minimalFlow).success).toBe(true);
  });

  it("accepts every version up to the newest this schema describes, and no newer one", () => {
    expect(schemaVersion).toBe(3);
    for (const version of [1, 2, 3]) {
      expect(Flow.safeParse({ ...minimalFlow, schemaVersion: version }).success).toBe(true);
    }
    expect(Flow.safeParse({ ...minimalFlow, schemaVersion: 4 }).success).toBe(false);
  });

  it.each([0, -1, 1.5, "1", null])(
    "rejects %j for a version: it is a whole number from 1",
    (version) => {
      expect(Flow.safeParse({ ...minimalFlow, schemaVersion: version }).success).toBe(false);
    },
  );

  it("rejects a flow that says no version", () => {
    const unversioned: Partial<typeof minimalFlow> = { ...minimalFlow };
    delete unversioned.schemaVersion;
    expect(Flow.safeParse(unversioned).success).toBe(false);
  });

  it.each(["in_turn", "alongside"])(
    "accepts a flow that plays %s, and one that doesn't say",
    (plays) => {
      expect(Flow.parse({ ...minimalFlow, plays })).toEqual({ ...minimalFlow, plays });
      expect(Flow.parse(minimalFlow)).toEqual(minimalFlow);
    },
  );

  it("rejects a way of sharing the screen the player doesn't have", () => {
    expect(Flow.safeParse({ ...minimalFlow, plays: "on_demand" }).success).toBe(false);
  });

  it("rejects a flow with no steps", () => {
    expect(Flow.safeParse({ ...minimalFlow, steps: [] }).success).toBe(false);
  });

  it("drops fields it doesn't know instead of rejecting the flow", () => {
    expect(Flow.parse({ ...minimalFlow, addedLater: true })).toEqual(minimalFlow);
  });
});

describe("the engine's weights and thresholds, delivered with a flow", () => {
  const engine = {
    weights: { highest: 8, high: 4, medium: 2, low: 1 },
    thresholds: { margin: 0.25, minimumEvidence: 6, minimumNameSimilarity: 0.5 },
  };

  it("accepts a flow that carries all of them, and hands them back as given", () => {
    expect(Flow.parse({ ...minimalFlow, engine })).toEqual({ ...minimalFlow, engine });
  });

  it.each([
    { case: "nothing", engine: {} },
    { case: "one weight", engine: { weights: { low: 0.5 } } },
    { case: "one threshold", engine: { thresholds: { minimumNameSimilarity: 0.4 } } },
    {
      case: "no weight at all for a class, which takes its signals out of the score",
      engine: { weights: { low: 0 } },
    },
    { case: "a margin that asks for the whole score", engine: { thresholds: { margin: 1 } } },
  ])(
    "accepts a flow that carries $case: what is left out is the client's own",
    ({ engine: part }) => {
      expect(Flow.parse({ ...minimalFlow, engine: part })).toEqual({
        ...minimalFlow,
        engine: part,
      });
    },
  );

  it.each([
    { case: "a weight below zero", engine: { weights: { high: -1 } } },
    { case: "a weight that is text", engine: { weights: { high: "4" } } },
    { case: "a margin below zero", engine: { thresholds: { margin: -0.1 } } },
    { case: "a margin above 1", engine: { thresholds: { margin: 1.5 } } },
    { case: "a floor of evidence below zero", engine: { thresholds: { minimumEvidence: -6 } } },
    { case: "a name similarity above 1", engine: { thresholds: { minimumNameSimilarity: 2 } } },
    { case: "a threshold that is no number", engine: { thresholds: { margin: null } } },
    { case: "weights that are a list", engine: { weights: [8, 4, 2, 1] } },
  ])("rejects $case", ({ engine: bad }) => {
    expect(Flow.safeParse({ ...minimalFlow, engine: bad }).success).toBe(false);
  });

  it("drops a weight for a class whose signals aren't scored, and a threshold it doesn't know", () => {
    const more = {
      weights: { ...engine.weights, context_filter: 3, unscored: 3 },
      thresholds: { ...engine.thresholds, minimumLead: 2 },
    };
    expect(Flow.parse({ ...minimalFlow, engine: more })).toEqual({ ...minimalFlow, engine });
  });
});

describe("Step", () => {
  const target = { signals: { role: "button", accessibleName: "Pay now" } };

  it.each(["top", "bottom"])(
    "accepts a banner along the %s of the window, and one that doesn't say",
    (edge) => {
      const banner = { type: "banner", id: "b", body: "Invoices now export to CSV." };
      expect(Step.parse({ ...banner, edge })).toEqual({ ...banner, edge });
      expect(Step.parse({ ...banner, title: "New" })).toEqual({ ...banner, title: "New" });
    },
  );

  it("rejects a banner along a side of the window, and one with nothing to say", () => {
    const banner = { type: "banner", id: "b", body: "Invoices now export to CSV." };
    expect(Step.safeParse({ ...banner, edge: "left" }).success).toBe(false);
    expect(Step.safeParse({ ...banner, body: "" }).success).toBe(false);
  });

  it("drops an element and a way of moving on from a banner, which has neither", () => {
    const banner = { type: "banner", id: "b", body: "Invoices now export to CSV." };
    expect(Step.parse({ ...banner, target, advance: "target_click" })).toEqual(banner);
  });

  it("rejects step types outside tooltip, modal, beacon and banner", () => {
    expect(Step.safeParse({ type: "checklist", id: "c", body: "Do things" }).success).toBe(false);
  });

  it("rejects a tooltip or beacon without a target element", () => {
    expect(Step.safeParse({ type: "tooltip", id: "t", body: "Hi" }).success).toBe(false);
    expect(Step.safeParse({ type: "beacon", id: "b", body: "Hi" }).success).toBe(false);
    expect(Step.safeParse({ type: "tooltip", id: "t", body: "Hi", target }).success).toBe(true);
  });

  // One guide on the web and in the mobile apps: a step's element as each
  // platform's capture recorded it.
  describe("an element captured on more than one platform", () => {
    const onIos = { platform: "ios", signals: { role: "tab", accessibleName: "Invoices" } };
    const onAndroid = { platform: "android", signals: { role: "tab", accessibleName: "Invoices" } };

    it.each(["tooltip", "beacon"])("is held by a %s beside the first one captured", (type) => {
      const step = { type, id: "s", body: "Hi", target, alternates: [onIos, onAndroid] };
      expect(Step.parse(step)).toEqual(step);
    });

    it("may be captured first on a platform that isn't the web", () => {
      const step = { type: "tooltip", id: "s", body: "Hi", target: onIos, alternates: [target] };
      expect(Step.parse(step)).toEqual(step);
    });

    it("is left out for a step captured on one platform, and never an empty list", () => {
      const step = { type: "tooltip", id: "s", body: "Hi", target };
      expect(Step.parse(step)).toEqual(step);
      expect(Step.safeParse({ ...step, alternates: [] }).success).toBe(false);
    });

    it("still needs the first one: a step with only others is rejected", () => {
      const step = { type: "tooltip", id: "s", body: "Hi", alternates: [onIos] };
      expect(Step.safeParse(step).success).toBe(false);
    });

    it("is rejected where one of them isn't a fingerprint", () => {
      const step = { type: "tooltip", id: "s", body: "Hi", target };
      expect(Step.safeParse({ ...step, alternates: [{ platform: "ios" }] }).success).toBe(false);
      expect(Step.safeParse({ ...step, alternates: onIos }).success).toBe(false);
    });

    it.each(["modal", "banner"])("is dropped from a %s, which has no element", (type) => {
      const step = { type, id: "s", body: "Hi" };
      expect(Step.parse({ ...step, alternates: [onIos] })).toEqual(step);
    });
  });

  it("rejects a step with nothing to say", () => {
    expect(Step.safeParse({ type: "modal", id: "m", body: "" }).success).toBe(false);
  });

  it("accepts a modal without a target", () => {
    expect(Step.safeParse({ type: "modal", id: "m", body: "Hi" }).success).toBe(true);
  });

  it("rejects a placement the renderer doesn't support", () => {
    const tooltip = { type: "tooltip", id: "t", body: "Hi", target };
    expect(Step.safeParse({ ...tooltip, placement: "top" }).success).toBe(true);
    expect(Step.safeParse({ ...tooltip, placement: "top-start" }).success).toBe(false);
  });

  it.each(["tooltip", "beacon"])(
    "accepts a %s that moves on by its button or by a click on its element, and one that doesn't say",
    (type) => {
      const step = { type, id: "s", body: "Hi", target };
      expect(Step.safeParse(step).success).toBe(true);
      expect(Step.parse({ ...step, advance: "button" })).toEqual({ ...step, advance: "button" });
      expect(Step.parse({ ...step, advance: "target_click" })).toEqual({
        ...step,
        advance: "target_click",
      });
    },
  );

  it("rejects a way of moving on the player doesn't have", () => {
    const tooltip = { type: "tooltip", id: "t", body: "Hi", target };
    expect(Step.safeParse({ ...tooltip, advance: "after_5_seconds" }).success).toBe(false);
  });

  it("drops a way of moving on from a modal, which has no element and always has its button", () => {
    const modal = { type: "modal", id: "m", body: "Hi" };
    expect(Step.parse({ ...modal, advance: "target_click" })).toEqual(modal);
  });
});

describe("TargetingRule", () => {
  it.each(["trial", 3, true])("compares user attributes against %j", (value) => {
    const rule = { type: "user_attribute", attribute: "plan", operator: "equals", value };
    expect(TargetingRule.safeParse(rule).success).toBe(true);
  });

  it("rejects operators beyond basic equality", () => {
    const rule = { type: "user_attribute", attribute: "seats", operator: "greater_than", value: 5 };
    expect(TargetingRule.safeParse(rule).success).toBe(false);
  });

  it.each([true, false])(
    "asks whether another flow was dismissed (%j), apart from whether it was completed",
    (dismissed) => {
      const rule = { type: "flow_dismissal", flowId: "flow_welcome", dismissed };
      expect(TargetingRule.parse(rule)).toEqual(rule);
      // Neither rule reads the other's answer.
      expect(
        TargetingRule.safeParse({ type: "flow_dismissal", flowId: "f", completed: true }).success,
      ).toBe(false);
      expect(
        TargetingRule.safeParse({ type: "flow_completion", flowId: "f", dismissed }).success,
      ).toBe(false);
    },
  );

  it("rejects a rule on a dismissed flow that names no flow", () => {
    expect(
      TargetingRule.safeParse({ type: "flow_dismissal", flowId: "", dismissed: true }).success,
    ).toBe(false);
  });
});
