import { describe, expect, it } from "vitest";
import { Flow, Step, TargetingRule } from "./index.ts";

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

  it("rejects a newer schema version, so old clients refuse flows they can't interpret", () => {
    expect(Flow.safeParse({ ...minimalFlow, schemaVersion: 2 }).success).toBe(false);
  });

  it("rejects a flow with no steps", () => {
    expect(Flow.safeParse({ ...minimalFlow, steps: [] }).success).toBe(false);
  });

  it("drops fields it doesn't know instead of rejecting the flow", () => {
    expect(Flow.parse({ ...minimalFlow, addedLater: true })).toEqual(minimalFlow);
  });
});

describe("Step", () => {
  const target = { signals: { role: "button", accessibleName: "Pay now" } };

  it("rejects step types outside tooltip, modal and beacon", () => {
    expect(Step.safeParse({ type: "checklist", id: "c", body: "Do things" }).success).toBe(false);
  });

  it("rejects a tooltip or beacon without a target element", () => {
    expect(Step.safeParse({ type: "tooltip", id: "t", body: "Hi" }).success).toBe(false);
    expect(Step.safeParse({ type: "beacon", id: "b", body: "Hi" }).success).toBe(false);
    expect(Step.safeParse({ type: "tooltip", id: "t", body: "Hi", target }).success).toBe(true);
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
});
