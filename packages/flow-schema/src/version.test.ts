import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Flow, versionNeededBy, type Step, type TargetingRule } from "./index.ts";
import { schemaVersion } from "./values.ts";

// Which schemaVersion a flow is stored with: the lowest that has all it
// holds, so that an installed client years old still gets every flow it can
// play.

const fixtures = new URL("../fixtures/flow/", import.meta.url);
const stored = readdirSync(fixtures).map((file) => ({
  file,
  flow: Flow.parse(JSON.parse(readFileSync(new URL(file, fixtures), "utf8"))),
}));

const modal: Step = { type: "modal", id: "hello", body: "Welcome aboard." };
const banner: Step = { type: "banner", id: "news", body: "Invoices now export to CSV." };
const withRules = (targeting: TargetingRule[]) => ({ targeting, steps: [modal] });

describe("the version a flow needs", () => {
  it("is 1 for a flow with no rules, and for one with the rules every client knows", () => {
    expect(versionNeededBy(withRules([]))).toBe(1);
    expect(
      versionNeededBy(
        withRules([
          { type: "route", pattern: "/invoices/*" },
          { type: "user_attribute", attribute: "plan", operator: "equals", value: "trial" },
          { type: "flow_completion", flowId: "flow_welcome", completed: true },
        ]),
      ),
    ).toBe(1);
  });

  it.each([true, false])(
    "is 2 for a flow with a rule on whether another flow was dismissed (%j), wherever the rule is",
    (dismissed) => {
      const rule: TargetingRule = { type: "flow_dismissal", flowId: "flow_welcome", dismissed };
      expect(versionNeededBy(withRules([rule]))).toBe(2);
      expect(versionNeededBy(withRules([{ type: "route", pattern: "/" }, rule]))).toBe(2);
    },
  );

  it("is 3 for a flow that plays alongside the others, whatever it holds", () => {
    expect(versionNeededBy({ targeting: [], plays: "alongside", steps: [modal] })).toBe(3);
  });

  it("is 1 for a flow that says it plays in its turn, as every client plays a flow that doesn't say", () => {
    expect(versionNeededBy({ targeting: [], plays: "in_turn", steps: [modal] })).toBe(1);
  });

  it("is 3 for a flow with a banner step, wherever the step is", () => {
    expect(versionNeededBy({ targeting: [], steps: [banner] })).toBe(3);
    expect(versionNeededBy({ targeting: [], steps: [modal, banner] })).toBe(3);
  });

  it("is 1 for a flow that carries the engine's weights and thresholds: a client that doesn't know them keeps its own", () => {
    const tuned: Flow = {
      schemaVersion: 1,
      id: "flow_welcome",
      name: "Welcome",
      targeting: [],
      engine: { weights: { low: 0.5 }, thresholds: { minimumNameSimilarity: 0.4 } },
      steps: [modal],
    };
    expect(versionNeededBy(tuned)).toBe(1);
  });

  it("is 4 for a flow that reads an attribute of its user from the screen, whatever else it holds", () => {
    // The plan's name in a sidebar. An older client would hold the flow's
    // rule against what the app passes as `plan`, and that is another word.
    const shownAttributes = [{ attribute: "plan", target: { signals: { role: "paragraph" } } }];
    expect(versionNeededBy({ targeting: [], shownAttributes, steps: [modal] })).toBe(4);
    const rule: TargetingRule = {
      type: "user_attribute",
      attribute: "plan",
      operator: "not_equals",
      value: "Enterprise plan",
    };
    expect(versionNeededBy({ targeting: [rule], shownAttributes, steps: [modal] })).toBe(4);
    expect(
      versionNeededBy({ targeting: [], plays: "alongside", shownAttributes, steps: [banner] }),
    ).toBe(4);
  });

  it.each([
    { case: "a start", dates: { from: "2027-01-15T09:00:00Z" } },
    { case: "a stop", dates: { until: "2027-02-01T00:00:00Z" } },
    { case: "both", dates: { from: "2027-01-15T09:00:00Z", until: "2027-02-01T00:00:00Z" } },
    { case: "neither, which holds always", dates: {} },
  ])("is 5 for a flow with a schedule rule that has $case, wherever the rule is", ({ dates }) => {
    const rule: TargetingRule = { type: "schedule", ...dates };
    expect(versionNeededBy(withRules([rule]))).toBe(5);
    expect(versionNeededBy(withRules([{ type: "route", pattern: "/" }, rule]))).toBe(5);
  });

  it("is 6 for a flow with a checklist, whatever else it holds and whatever it says of playing", () => {
    const checklist: Step = {
      type: "checklist",
      id: "setup",
      title: "Set up your workspace",
      items: [{ flowId: "flow_first_invoice", label: "Send your first invoice" }],
    };
    expect(versionNeededBy({ targeting: [], steps: [checklist] })).toBe(6);
    expect(versionNeededBy({ targeting: [], plays: "alongside", steps: [checklist] })).toBe(6);
    expect(versionNeededBy({ targeting: [], steps: [modal, checklist] })).toBe(6);
  });

  it("is 6 for a flow that plays only when its user asks for it, whatever it holds", () => {
    expect(versionNeededBy({ targeting: [], plays: "on_request", steps: [modal] })).toBe(6);
    expect(
      versionNeededBy({
        targeting: [{ type: "route", pattern: "/customers" }],
        plays: "on_request",
        steps: [modal],
      }),
    ).toBe(6);
  });

  it("is 7 for a flow with a resource centre, whatever else it holds and whatever it says of playing", () => {
    const centre: Step = {
      type: "resource_centre",
      id: "help",
      title: "Help",
      items: [{ type: "link", url: "https://help.example.com/", label: "All help articles" }],
    };
    expect(versionNeededBy({ targeting: [], steps: [centre] })).toBe(7);
    expect(versionNeededBy({ targeting: [], plays: "alongside", steps: [centre] })).toBe(7);
    expect(versionNeededBy({ targeting: [], plays: "on_request", steps: [modal, centre] })).toBe(7);
  });

  it("is the highest of what its parts need", () => {
    const rule: TargetingRule = { type: "flow_dismissal", flowId: "flow_welcome", dismissed: true };
    expect(versionNeededBy({ targeting: [rule], steps: [modal, banner] })).toBe(3);
  });

  it.each(stored)("is the one the fixture $file is stored with", ({ flow }) => {
    expect(flow.schemaVersion).toBe(versionNeededBy(flow));
  });

  it("is the newest for some fixture: a version no flow needs was raised for nothing, or this hasn't been told what it added", () => {
    expect(Math.max(...stored.map(({ flow }) => versionNeededBy(flow)))).toBe(schemaVersion);
  });
});
