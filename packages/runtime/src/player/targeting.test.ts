import type { TargetingRule } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { failedRule, namesOf, nextMoment, type Audience, type User } from "./targeting.ts";

// A flow's rules, held against a page, a user and the flows they have
// completed or dismissed.
// The player's own tests hold them against a real page (audience.test.ts).

/** A user of an invoicing app, as the app passes them: on the Pro plan, with five seats, an admin. */
const dana: User = { name: "Dana Whitfield", plan: "pro", seats: 5, admin: true };

/**
 * Someone on the invoices page who has completed the first guide and closed
 * the tour of reports, at noon in London on 5 March 2027.
 */
const audience = (more: Partial<Audience> = {}): Audience => ({
  onRoute: (pattern) => pattern === "/invoices",
  user: dana,
  completed: ["first_invoice"],
  dismissed: ["reports_tour"],
  now: Date.parse("2027-03-05T12:00:00Z"),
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

// A guide for a sale: live from nine in the morning in Paris on 1 March 2027,
// and down at midnight there as 15 March begins. The audience's own time is
// noon in London on 5 March.
describe("a schedule rule", () => {
  const starts = "2027-03-01T09:00:00+01:00";
  const stops = "2027-03-15T00:00:00+01:00";
  const sale: TargetingRule = { type: "schedule", from: starts, until: stops };
  const at = (moment: string): Audience => audience({ now: Date.parse(moment) });

  it("fails before its start date, and says the date is still to come", () => {
    expect(failedRule([sale], at("2027-02-28T23:00:00Z"))).toEqual({
      index: 0,
      rule: sale,
      when: "before",
    });
  });

  it("holds between its dates", () => {
    expect(failedRule([sale], audience())).toBeUndefined();
  });

  it("fails after its stop date, and says the date has passed", () => {
    expect(failedRule([sale], at("2027-03-20T12:00:00Z"))).toEqual({
      index: 0,
      rule: sale,
      when: "after",
    });
  });

  it("holds from the very moment it starts, and no longer at the moment it stops", () => {
    // Nine in Paris is eight in London.
    expect(failedRule([sale], at("2027-03-01T07:59:59.999Z"))?.when).toBe("before");
    expect(failedRule([sale], at("2027-03-01T08:00:00Z"))).toBeUndefined();
    expect(failedRule([sale], at("2027-03-14T22:59:59.999Z"))).toBeUndefined();
    expect(failedRule([sale], at("2027-03-14T23:00:00Z"))?.when).toBe("after");
  });

  it("with a start date alone holds from then on, however long after", () => {
    const launch: TargetingRule = { type: "schedule", from: starts };
    expect(failedRule([launch], at("2027-02-01T00:00:00Z"))?.when).toBe("before");
    expect(failedRule([launch], audience())).toBeUndefined();
    expect(failedRule([launch], at("2037-01-01T00:00:00Z"))).toBeUndefined();
  });

  it("with a stop date alone holds until then, from however long before", () => {
    const untilTheMove: TargetingRule = { type: "schedule", until: stops };
    expect(failedRule([untilTheMove], at("2017-01-01T00:00:00Z"))).toBeUndefined();
    expect(failedRule([untilTheMove], audience())).toBeUndefined();
    expect(failedRule([untilTheMove], at("2027-03-15T00:00:00Z"))?.when).toBe("after");
  });

  it("with neither date holds always", () => {
    expect(failedRule([{ type: "schedule" }], audience())).toBeUndefined();
  });

  it("is one moment for every user: the time zone of the device changes nothing", () => {
    // The same moment written in two offsets holds from the same time on.
    const inParis: TargetingRule = { type: "schedule", from: "2027-03-01T09:00:00+01:00" };
    const inSydney: TargetingRule = { type: "schedule", from: "2027-03-01T19:00:00+11:00" };
    for (const rule of [inParis, inSydney]) {
      expect(failedRule([rule], at("2027-03-01T07:59:59Z"))?.when).toBe("before");
      expect(failedRule([rule], at("2027-03-01T08:00:00Z"))).toBeUndefined();
    }
  });

  // A flow the API checked has none of these. One that reached the runtime
  // another way is not read loosely: a browser takes "2027-03-01" for
  // midnight in UTC and "2027-03-01T09:00:00" for nine on the device's own
  // clock, so the sale would start at a different moment for each user.
  it.each([
    { case: "a day with no time", moment: "2027-03-01" },
    { case: "a time with no offset, which is each device's own", moment: "2027-03-01T09:00:00" },
    { case: "a time with no seconds", moment: "2027-03-01T09:00Z" },
    { case: "a date as people write it", moment: "1 March 2027" },
    // One browser reads these as the day or the hour after, and another as no date.
    { case: "a day its month doesn't have", moment: "2027-02-31T09:00:00Z" },
    { case: "29 February in a year that has none", moment: "2027-02-29T09:00:00Z" },
    { case: "a thirteenth month", moment: "2027-13-01T09:00:00Z" },
    { case: "a twenty-fifth hour", moment: "2027-03-01T24:00:00Z" },
    { case: "a sixtieth minute", moment: "2027-03-01T09:60:00Z" },
    { case: "a sixtieth second", moment: "2027-03-01T09:00:60Z" },
    { case: "an offset of a whole day", moment: "2027-03-01T09:00:00+24:00" },
    { case: "an offset of sixty minutes", moment: "2027-03-01T09:00:00+01:60" },
    { case: "an offset with no minutes", moment: "2027-03-01T09:00:00+01" },
    { case: "a space where the T goes", moment: "2027-03-01 09:00:00Z" },
    { case: "text after the moment", moment: "2027-03-01T09:00:00Z, or so" },
    { case: "a number of milliseconds", moment: 1_803_888_000_000 },
    { case: "nothing, said as null", moment: null },
    { case: "empty text", moment: "" },
  ])("fails with a moment it can't read, however early or late it is: $case", ({ moment }) => {
    const unreadable = moment as unknown as string;
    const start: TargetingRule = { type: "schedule", from: unreadable };
    const stop: TargetingRule = { type: "schedule", until: unreadable };
    for (const now of ["2017-01-01T00:00:00Z", "2037-01-01T00:00:00Z"]) {
      expect(failedRule([start], at(now))).toEqual({ index: 0, rule: start, when: "before" });
      expect(failedRule([stop], at(now))).toEqual({ index: 0, rule: stop, when: "after" });
    }
  });

  it.each([
    { written: "2027-03-01T08:00:00.250Z", is: "2027-03-01T08:00:00.250Z" },
    { written: "2027-03-01T08:00:00.5Z", is: "2027-03-01T08:00:00.500Z" },
    // Finer than a millisecond: what is past the third digit is dropped.
    { written: "2027-03-01T08:00:00.2509999Z", is: "2027-03-01T08:00:00.250Z" },
    { written: "2027-03-01T09:00:00.250+01:00", is: "2027-03-01T08:00:00.250Z" },
    // West of UTC the same clock time is later.
    { written: "2027-03-01T09:00:00-05:00", is: "2027-03-01T14:00:00.000Z" },
    { written: "2027-03-01T09:00:00+05:45", is: "2027-03-01T03:15:00.000Z" },
    { written: "2027-03-01T00:30:00+01:00", is: "2027-02-28T23:30:00.000Z" },
    { written: "2028-02-29T12:00:00Z", is: "2028-02-29T12:00:00.000Z" },
  ])("reads $written as $is, to the millisecond", ({ written, is }) => {
    const rule: TargetingRule = { type: "schedule", from: written };
    const moment = Date.parse(is);
    expect(failedRule([rule], audience({ now: moment - 1 }))?.when).toBe("before");
    expect(failedRule([rule], audience({ now: moment }))).toBeUndefined();
    expect(nextMoment([rule], moment - 1)).toBe(moment);
  });

  describe("the next moment a flow's rules change with the time", () => {
    const noon = Date.parse("2027-03-05T12:00:00Z");
    const onInvoices: TargetingRule = { type: "route", pattern: "/invoices" };

    it("is its start date before it, its stop date between the two, and none after", () => {
      expect(nextMoment([sale], Date.parse("2027-02-01T00:00:00Z"))).toBe(Date.parse(starts));
      expect(nextMoment([sale], noon)).toBe(Date.parse(stops));
      expect(nextMoment([sale], Date.parse("2027-04-01T00:00:00Z"))).toBeUndefined();
    });

    it("is not the moment it is now: a date that has just come isn't waited for again", () => {
      expect(nextMoment([sale], Date.parse(starts))).toBe(Date.parse(stops));
      expect(nextMoment([sale], Date.parse(stops))).toBeUndefined();
    });

    it("is none for a flow with no schedule, and for a schedule with no dates", () => {
      expect(nextMoment([], noon)).toBeUndefined();
      expect(nextMoment([onInvoices, attribute("plan", "equals", "pro")], noon)).toBeUndefined();
      expect(nextMoment([{ type: "schedule" }], noon)).toBeUndefined();
    });

    it("is the nearest of several rules' dates, wherever the rules are", () => {
      const later: TargetingRule = { type: "schedule", from: "2027-03-10T00:00:00Z" };
      expect(nextMoment([onInvoices, sale, later], noon)).toBe(Date.parse("2027-03-10T00:00:00Z"));
      expect(nextMoment([later, onInvoices, sale], noon)).toBe(Date.parse("2027-03-10T00:00:00Z"));
    });

    it("is never a date that can't be read", () => {
      const unreadable: TargetingRule = { type: "schedule", from: "2027-03-10", until: stops };
      expect(nextMoment([unreadable], noon)).toBe(Date.parse(stops));
      expect(nextMoment([{ type: "schedule", from: "soon" }], noon)).toBeUndefined();
    });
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
