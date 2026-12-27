import type { TargetingRule } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { failedRule, namesOf, type Audience, type User } from "./targeting.ts";

// A flow's rules, held against a page, a user and the flows they have
// completed or dismissed.
// The player's own tests hold them against a real page (audience.test.ts).

/** A user of an invoicing app, as the app passes them: on the Pro plan, with five seats, an admin. */
const dana: User = { name: "Dana Whitfield", plan: "pro", seats: 5, admin: true };

/** Someone on the invoices page who has completed the first guide and closed the tour of reports. */
const audience = (more: Partial<Audience> = {}): Audience => ({
  onRoute: (pattern) => pattern === "/invoices",
  user: dana,
  completed: ["first_invoice"],
  dismissed: ["reports_tour"],
  ...more,
});

const attribute = (
  name: string,
  operator: "equals" | "not_equals",
  value: string | number | boolean,
): TargetingRule => ({ type: "user_attribute", attribute: name, operator, value });

describe("a flow with no rules", () => {
  it("is for everyone, everywhere: nothing fails, whoever the user is", () => {
    expect(failedRule([], audience())).toBeUndefined();
    expect(failedRule([], audience({ user: undefined, completed: [] }))).toBeUndefined();
  });
});

describe("a flow dismissal rule", () => {
  const dismissed: TargetingRule = {
    type: "flow_dismissal",
    flowId: "reports_tour",
    dismissed: true,
  };
  const not: TargetingRule = { type: "flow_dismissal", flowId: "reports_tour", dismissed: false };

  it("holds once the user has dismissed the other flow, where the rule asks for that", () => {
    expect(failedRule([dismissed], audience())).toBeUndefined();
    expect(failedRule([dismissed], audience({ dismissed: [] }))).toEqual({
      index: 0,
      rule: dismissed,
    });
  });

  it("holds until they have, where the rule asks for that", () => {
    expect(failedRule([not], audience({ dismissed: [] }))).toBeUndefined();
    expect(failedRule([not], audience())).toEqual({ index: 0, rule: not });
  });

  it("reads what was dismissed and never what was completed: a completed flow was not dismissed", () => {
    const completedOnly = audience({ completed: ["reports_tour"], dismissed: [] });
    expect(failedRule([dismissed], completedOnly)).toEqual({ index: 0, rule: dismissed });
    expect(failedRule([not], completedOnly)).toBeUndefined();
  });

  it("is read apart from a completion rule: a dismissed flow was not completed", () => {
    const after: TargetingRule = {
      type: "flow_completion",
      flowId: "reports_tour",
      completed: true,
    };
    expect(failedRule([after], audience())).toEqual({ index: 0, rule: after });
  });
});

describe("a route rule", () => {
  it("holds on a page its pattern matches, and fails on any other", () => {
    const on: TargetingRule = { type: "route", pattern: "/invoices" };
    const off: TargetingRule = { type: "route", pattern: "/settings" };
    expect(failedRule([on], audience())).toBeUndefined();
    expect(failedRule([off], audience())).toEqual({ index: 0, rule: off });
  });
});

describe("a user attribute rule", () => {
  it.each([
    { case: "text the app passed", rule: attribute("plan", "equals", "pro") },
    { case: "a number", rule: attribute("seats", "equals", 5) },
    { case: "true or false", rule: attribute("admin", "equals", true) },
  ])("equals holds for $case with the same value", ({ rule }) => {
    expect(failedRule([rule], audience())).toBeUndefined();
  });

  it.each([
    { case: "another plan", rule: attribute("plan", "equals", "enterprise") },
    // An author who typed Pro where the app passes pro gets no guide, and is
    // told which rule: a guess at what they meant could show it to anyone.
    { case: "the same word in another case", rule: attribute("plan", "equals", "Pro") },
    {
      case: 'the text "5" where the app passed the number 5',
      rule: attribute("seats", "equals", "5"),
    },
    {
      case: 'the text "true" where the app passed true',
      rule: attribute("admin", "equals", "true"),
    },
    { case: "the number 1 where the app passed true", rule: attribute("admin", "equals", 1) },
  ])("equals fails for $case", ({ rule }) => {
    expect(failedRule([rule], audience())).toEqual({ index: 0, rule });
  });

  it("not_equals holds for any other value the app passed, and fails for the same one", () => {
    expect(failedRule([attribute("plan", "not_equals", "enterprise")], audience())).toBeUndefined();
    expect(failedRule([attribute("seats", "not_equals", "5")], audience())).toBeUndefined();
    const same = attribute("plan", "not_equals", "pro");
    expect(failedRule([same], audience())).toEqual({ index: 0, rule: same });
  });

  // An upgrade offer for everyone not on Enterprise, in an app that passes
  // `tier` and never `plan`: were the rule to hold, every Enterprise user
  // would see it.
  it.each(["equals", "not_equals"] as const)(
    "fails for an attribute the app never passed, with %s, and says it is missing",
    (operator) => {
      const rule = attribute("tier", operator, "enterprise");
      expect(failedRule([rule], audience())).toEqual({ index: 0, rule, missing: true });
    },
  );

  it.each(["equals", "not_equals"] as const)(
    "fails while the app hasn't said who the user is, with %s",
    (operator) => {
      const rule = attribute("plan", operator, "pro");
      expect(failedRule([rule], audience({ user: undefined }))).toEqual({
        index: 0,
        rule,
        missing: true,
      });
    },
  );

  it("reads no attribute the app didn't pass: not a name every object has, nor a number that isn't one", () => {
    const inherited = attribute("constructor", "not_equals", "pro");
    expect(failedRule([inherited], audience())).toMatchObject({ missing: true });
    const none = attribute("seats", "not_equals", 5);
    expect(failedRule([none], audience({ user: { seats: Number.NaN } }))).toMatchObject({
      missing: true,
    });
  });
});

describe("a flow completion rule", () => {
  it("holds once the other flow is completed, where the rule asks for that", () => {
    const after: TargetingRule = {
      type: "flow_completion",
      flowId: "first_invoice",
      completed: true,
    };
    expect(failedRule([after], audience())).toBeUndefined();
    expect(failedRule([after], audience({ completed: [] }))).toEqual({ index: 0, rule: after });
  });

  it("holds until the other flow is completed, where the rule asks for that", () => {
    const until: TargetingRule = {
      type: "flow_completion",
      flowId: "first_invoice",
      completed: false,
    };
    expect(failedRule([until], audience({ completed: [] }))).toBeUndefined();
    expect(failedRule([until], audience())).toEqual({ index: 0, rule: until });
  });
});

describe("a flow with several rules", () => {
  const onInvoices: TargetingRule = { type: "route", pattern: "/invoices" };
  const forAdmins = attribute("admin", "equals", true);
  const afterFirst: TargetingRule = {
    type: "flow_completion",
    flowId: "first_invoice",
    completed: true,
  };

  it("is for a user every rule holds for", () => {
    expect(failedRule([onInvoices, forAdmins, afterFirst], audience())).toBeUndefined();
  });

  it("isn't where one rule fails, and names that rule", () => {
    const member = audience({ user: { ...dana, admin: false } });
    expect(failedRule([onInvoices, forAdmins, afterFirst], member)).toEqual({
      index: 1,
      rule: forAdmins,
    });
  });

  it("names the first of two that fail", () => {
    const elsewhere = audience({ onRoute: () => false, completed: [] });
    expect(failedRule([forAdmins, onInvoices, afterFirst], elsewhere)).toEqual({
      index: 1,
      rule: onInvoices,
    });
  });
});

describe("what the engine is told of the user", () => {
  it("is the attributes that are text, which a label may be made of", () => {
    expect(namesOf(dana)).toEqual({ name: "Dana Whitfield", plan: "pro" });
  });

  it("is nothing where the app passed no text, or hasn't said who the user is", () => {
    expect(namesOf({ seats: 5, admin: true })).toBeUndefined();
    expect(namesOf({})).toBeUndefined();
    expect(namesOf(undefined)).toBeUndefined();
  });
});
