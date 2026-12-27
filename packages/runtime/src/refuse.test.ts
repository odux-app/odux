import { readdirSync, readFileSync } from "node:fs";
import { Fingerprint, Flow } from "@odux/flow-schema";
import { schemaVersion } from "@odux/flow-schema/values";
import { describe, expect, it } from "vitest";
import { refusalOf } from "./refuse.ts";

// What an installed runtime does with a flow published after it was built.
// Each flow here is one a later odux could publish, held against the runtime
// as it is today. The schema itself is asked too, so that the check and the
// schema can't come to disagree: a flow the check refuses is one today's
// schema rejects, and a flow it plays is one the schema accepts, but for the
// engine's delivered weights and thresholds, which are the engine's to take
// or leave, a flow's own look, drawn as odux's wherever it can't be used,
// and a fingerprint made on a platform this runtime has never heard of,
// which it leaves alone. These run in Node, as the check needs no page and
// the fixtures are files.

const fixtures = new URL("../../flow-schema/fixtures/", import.meta.url);
const read = (path: string | URL): unknown => JSON.parse(readFileSync(path, "utf8"));

/** A button's fingerprint, with a number on its row as a virtualized grid writes one. */
const target = {
  signals: {
    role: "button",
    accessibleName: "Open invoice",
    row: { depth: 1, index: { kind: "aria_rowindex", value: 7 } },
  },
};

/** A flow with each kind of step and each kind of targeting rule. */
const flow = {
  schemaVersion,
  id: "flow_first_invoice",
  name: "Send your first invoice",
  targeting: [
    { type: "route", pattern: "/invoices/*" },
    { type: "user_attribute", attribute: "plan", operator: "equals", value: "trial" },
    { type: "flow_completion", flowId: "flow_welcome", completed: false },
    { type: "flow_dismissal", flowId: "flow_welcome", dismissed: false },
    { type: "schedule", from: "2027-03-01T09:00:00+01:00", until: "2027-03-15T00:00:00+01:00" },
  ],
  steps: [
    { type: "modal", id: "welcome", title: "Welcome", body: "Let's send your first invoice." },
    { type: "tooltip", id: "open", body: "Open it from here.", placement: "bottom", target },
    { type: "beacon", id: "invite", body: "Invite a teammate.", target },
    { type: "banner", id: "sent", body: "Your first invoice is on its way.", edge: "bottom" },
    {
      type: "checklist",
      id: "next",
      title: "What to do next",
      items: [{ flowId: "flow_add_customer", label: "Add a customer" }],
    },
  ],
};

/** The flow with one of its steps or rules changed. */
const withStep = (index: number, change: object) => ({
  ...flow,
  steps: flow.steps.map((step, at) => (at === index ? { ...step, ...change } : step)),
});
const withRule = (index: number, change: object) => ({
  ...flow,
  targeting: flow.targeting.map((rule, at) => (at === index ? { ...rule, ...change } : rule)),
});

const schemaAccepts = (value: unknown) => Flow.safeParse(value).success;

/** A label's fingerprint with a number on its row, counted a way this runtime may not know. */
const counted = (kind: string) => ({
  signals: { role: "paragraph", row: { depth: 1, index: { kind, value: 2 } } },
});

describe("a flow's schemaVersion", () => {
  const needing = (version: number) => ({ ...flow, targeting: [], schemaVersion: version });

  it("plays a flow that needs only an older version than the runtime's own", () => {
    // A flow published years ago still plays after the customer updates the snippet.
    expect(schemaVersion).toBeGreaterThan(1);
    expect(refusalOf(needing(1))).toBeUndefined();
    expect(schemaAccepts(needing(1))).toBe(true);
  });

  it("plays a flow at the runtime's own version, and refuses one that needs the next", () => {
    expect(refusalOf(needing(schemaVersion))).toBeUndefined();
    expect(refusalOf(needing(schemaVersion + 1))).toEqual({
      at: "schemaVersion",
      value: schemaVersion + 1,
    });
  });

  it.each([1.5, 0, -1, "1", null, undefined])(
    "refuses %j for a version: it is a whole number from 1",
    (version) => {
      const versioned = { ...flow, schemaVersion: version };
      expect(refusalOf(versioned)).toEqual({ at: "schemaVersion", value: version });
      expect(schemaAccepts(versioned)).toBe(false);
    },
  );
});

it("plays a flow with every kind of step and targeting rule it knows", () => {
  expect(schemaAccepts(flow)).toBe(true);
  expect(refusalOf(flow)).toBeUndefined();
});

it.each(["in_turn", "alongside"])("plays a flow that plays %s", (plays) => {
  expect(schemaAccepts({ ...flow, plays })).toBe(true);
  expect(refusalOf({ ...flow, plays })).toBeUndefined();
});

describe("the engine's weights and thresholds, delivered with a flow", () => {
  it("plays a flow that carries them, as the schema accepts it", () => {
    const engine = {
      weights: { highest: 8, high: 4, medium: 2, low: 1 },
      thresholds: { margin: 0.25, minimumEvidence: 6, minimumNameSimilarity: 0.5 },
    };
    expect(schemaAccepts({ ...flow, engine })).toBe(true);
    expect(refusalOf({ ...flow, engine })).toBeUndefined();
  });

  // The one place the check and the schema part ways. A value out of its
  // range is the engine's to leave out, keeping its own (tuningOf in
  // engine-core): a margin sent as text must not take a customer's guides
  // down, where an unknown kind of step has to.
  it.each([
    { case: "a margin above 1", engine: { thresholds: { margin: 1.5 } } },
    { case: "a threshold as text", engine: { thresholds: { minimumEvidence: "6" } } },
    { case: "a weight below zero", engine: { weights: { high: -4 } } },
    { case: "text in their place", engine: "strict" },
  ])(
    "plays a flow that delivers $case, which the schema rejects and the engine leaves out",
    ({ engine }) => {
      expect(schemaAccepts({ ...flow, engine })).toBe(false);
      expect(refusalOf({ ...flow, engine })).toBeUndefined();
    },
  );
});

// One guide on the web and in the mobile apps: a step holds its element as
// each platform's capture recorded it, and this runtime reads the web's.
describe("a step's element as other platforms captured it", () => {
  const onIos = { platform: "ios", signals: { role: "tab", accessibleName: "Invoices" } };
  /** A way of counting rows this runtime has never heard of, in a fingerprint. */
  const counted = (platform?: string) => ({
    ...(platform === undefined ? {} : { platform }),
    signals: { role: "row", row: { depth: 1, index: { kind: "tree_level", value: 2 } } },
  });

  it("plays a flow whose steps hold other platforms' fingerprints beside the web's", () => {
    const everywhere = withStep(1, { alternates: [onIos, { ...onIos, platform: "android" }] });
    expect(schemaAccepts(everywhere)).toBe(true);
    expect(refusalOf(everywhere)).toBeUndefined();
  });

  it("plays a flow with a step captured only on another platform, which is then not shown here", () => {
    expect(schemaAccepts(withStep(1, { target: onIos }))).toBe(true);
    expect(refusalOf(withStep(1, { target: onIos }))).toBeUndefined();
  });

  // The second place the check and the schema part ways. A platform added
  // after this runtime was built is another platform's, like any other.
  it.each([
    { case: "first", step: { target: { ...onIos, platform: "flutter" } } },
    { case: "beside the web's", step: { alternates: [{ ...onIos, platform: "flutter" }] } },
  ])(
    "plays a flow with a fingerprint made on a platform it has never heard of, $case",
    ({ step }) => {
      expect(schemaAccepts(withStep(1, step))).toBe(false);
      expect(refusalOf(withStep(1, step))).toBeUndefined();
    },
  );

  it("never reads another platform's fingerprint, whatever it holds", () => {
    for (const platform of ["ios", "android", "react_native", "flutter"]) {
      expect(refusalOf(withStep(1, { alternates: [counted(platform)] }))).toBeUndefined();
      expect(
        refusalOf(withStep(2, { target: counted(platform), alternates: [target] })),
      ).toBeUndefined();
      expect(refusalOf(withStep(2, { target: counted(platform) }))).toBeUndefined();
    }
  });

  it("reads the web's fingerprint where it is held beside another platform's, and says where", () => {
    const later = withStep(1, { target: onIos, alternates: [onIos, counted()] });
    expect(refusalOf(later)).toEqual({
      at: "steps[1].alternates[1].signals.row.index.kind",
      value: "tree_level",
    });
    expect(refusalOf(withStep(2, { target: onIos, alternates: [counted("web")] }))).toEqual({
      at: "steps[2].alternates[0].signals.row.index.kind",
      value: "tree_level",
    });
  });

  it("reads the first made on the web and no other: one after it is never played", () => {
    expect(refusalOf(withStep(1, { alternates: [counted()] }))).toBeUndefined();
    expect(
      refusalOf(withStep(1, { target: onIos, alternates: [target, counted()] })),
    ).toBeUndefined();
  });

  it.each([
    { case: "text", alternates: "ios" },
    { case: "a fingerprint and not a list", alternates: onIos },
    { case: "a list of what aren't fingerprints", alternates: [null, 7, "ios", []] },
  ])(
    "plays a flow whose step holds $case for the others: they are never read",
    ({ alternates }) => {
      expect(refusalOf(withStep(1, { alternates }))).toBeUndefined();
      expect(refusalOf(withStep(1, { target: onIos, alternates }))).toBeUndefined();
    },
  );
});

it("plays a banner that names no edge, which is the top", () => {
  const { edge, ...banner } = flow.steps[3] ?? {};
  const unplaced = { ...flow, steps: [...flow.steps.slice(0, 3), banner] };

  expect(edge).toBe("bottom");
  expect(schemaAccepts(unplaced)).toBe(true);
  expect(refusalOf(unplaced)).toBeUndefined();
});

it("plays a tooltip that names no side, which the renderer then chooses", () => {
  const { placement, ...tooltip } = flow.steps[1] ?? {};
  const unplaced = { ...flow, steps: [flow.steps[0], tooltip, flow.steps[2]] };

  expect(placement).toBe("bottom");
  expect(schemaAccepts(unplaced)).toBe(true);
  expect(refusalOf(unplaced)).toBeUndefined();
});

describe("a flow that holds something this runtime doesn't know is refused whole", () => {
  it.each([
    {
      case: "a flow that needs a newer schemaVersion",
      later: { ...flow, schemaVersion: schemaVersion + 1 },
      refusal: { at: "schemaVersion", value: schemaVersion + 1 },
    },
    {
      // A survey among steps this runtime knows: it plays none of them.
      case: "an unknown step type",
      later: {
        ...flow,
        steps: [...flow.steps, { type: "survey", id: "ask", body: "How was it?" }],
      },
      refusal: { at: "steps[5].type", value: "survey" },
    },
    {
      // A rule it can't judge: skipping it would show the flow to everyone.
      case: "an unknown targeting rule",
      later: {
        ...flow,
        targeting: [...flow.targeting, { type: "segment", segmentId: "power-users" }],
      },
      refusal: { at: "targeting[5].type", value: "segment" },
    },
    {
      // Played in its turn instead, it would hold the guides back for as long as it stays.
      case: "an unknown way of sharing the screen",
      later: { ...flow, plays: "on_demand" },
      refusal: { at: "plays", value: "on_demand" },
    },
    {
      case: "an unknown edge for a banner",
      later: withStep(3, { edge: "left" }),
      refusal: { at: "steps[3].edge", value: "left" },
    },
    {
      case: "an unknown placement",
      later: withStep(1, { placement: "top-start" }),
      refusal: { at: "steps[1].placement", value: "top-start" },
    },
    {
      // A step that would never move on, or would move on at the wrong moment.
      case: "an unknown way of moving on from a tooltip",
      later: withStep(1, { advance: "after_5_seconds" }),
      refusal: { at: "steps[1].advance", value: "after_5_seconds" },
    },
    {
      case: "an unknown way of moving on from a beacon",
      later: withStep(2, { advance: "target_hover" }),
      refusal: { at: "steps[2].advance", value: "target_hover" },
    },
    {
      case: "an unknown operator",
      later: withRule(1, { operator: "greater_than", value: 5 }),
      refusal: { at: "targeting[1].operator", value: "greater_than" },
    },
    {
      case: "an unknown way of counting rows, in a tooltip's fingerprint",
      later: withStep(1, {
        target: {
          signals: {
            ...target.signals,
            row: { depth: 1, index: { kind: "tree_level", value: 2 } },
          },
        },
      }),
      refusal: { at: "steps[1].target.signals.row.index.kind", value: "tree_level" },
    },
    {
      case: "an unknown way of counting rows, in a beacon's fingerprint",
      later: withStep(2, {
        target: {
          signals: {
            ...target.signals,
            row: { depth: 1, index: { kind: "tree_level", value: 2 } },
          },
        },
      }),
      refusal: { at: "steps[2].target.signals.row.index.kind", value: "tree_level" },
    },
  ])("$case", ({ later, refusal }) => {
    expect(refusalOf(later)).toEqual(refusal);
    // Today's schema rejects it too: only a later schema publishes such a flow.
    expect(schemaAccepts(later)).toBe(false);
  });

  it("names the first thing it doesn't know, in the flow's own order", () => {
    const later = {
      ...withStep(0, { type: "banner" }),
      targeting: [{ type: "segment" }],
    };
    expect(refusalOf(later)).toEqual({ at: "targeting[0].type", value: "segment" });
  });
});

// A flow's dates are its rule's to hold (targeting.ts): a date this runtime
// can't read fails the rule, so the flow never starts, and that is said by
// `heldBack`, where its author looks for why a flow isn't showing. Refused
// whole, the flow would be missing from that list.
describe("a flow with a start and a stop date", () => {
  const scheduled = (dates: object) => ({ ...flow, targeting: [{ type: "schedule", ...dates }] });

  it.each([
    { case: "both dates", dates: { from: "2027-03-01T09:00:00Z", until: "2027-03-15T00:00:00Z" } },
    { case: "a start alone", dates: { from: "2027-03-01T09:00:00Z" } },
    { case: "a stop alone", dates: { until: "2027-03-15T00:00:00Z" } },
    { case: "neither", dates: {} },
  ])("plays with $case, as the schema accepts it", ({ dates }) => {
    expect(refusalOf(scheduled(dates))).toBeUndefined();
    expect(schemaAccepts(scheduled(dates))).toBe(true);
  });

  it.each([
    { case: "a day with no time", dates: { from: "2027-03-01" } },
    { case: "a number", dates: { until: 1_804_248_000_000 } },
    { case: "null", dates: { from: null } },
  ])("isn't refused for a date it can't read, which the schema refuses: $case", ({ dates }) => {
    expect(refusalOf(scheduled(dates))).toBeUndefined();
    expect(schemaAccepts(scheduled(dates))).toBe(false);
  });
});

// A checklist's button says its title, and each of its lines names a flow and
// says what it is for. One that holds none of these as text would be a button
// that says nothing, or a line that starts nothing, on a customer's page.
describe("a flow with a checklist", () => {
  const item = { flowId: "flow_add_customer", label: "Add a customer" };
  const listed = (change: object) => withStep(4, change);

  it.each([
    { case: "a line under its title", change: { body: "Two things, about a minute." } },
    { case: "several items, two of them for the same flow", change: { items: [item, item] } },
  ])("plays with $case, as the schema accepts it", ({ change }) => {
    expect(refusalOf(listed(change))).toBeUndefined();
    expect(schemaAccepts(listed(change))).toBe(true);
  });

  it.each([
    { case: "no title", change: { title: undefined }, at: "title", value: undefined },
    { case: "an empty title", change: { title: "" }, at: "title", value: "" },
    { case: "a title that is no text", change: { title: 3 }, at: "title", value: 3 },
    { case: "no items", change: { items: undefined }, at: "items", value: undefined },
    { case: "items that are no list", change: { items: item }, at: "items", value: item },
    {
      case: "an item that is a flow's id alone",
      change: { items: [item, "flow_add_customer"] },
      at: "items[1]",
      value: "flow_add_customer",
    },
    { case: "an item that is nothing", change: { items: [null] }, at: "items[0]", value: null },
    {
      case: "an item with no flow",
      change: { items: [{ label: "Add a customer" }] },
      at: "items[0].flowId",
      value: undefined,
    },
    {
      case: "an item with an empty flow id",
      change: { items: [{ ...item, flowId: "" }] },
      at: "items[0].flowId",
      value: "",
    },
    {
      case: "an item with nothing to say",
      change: { items: [item, { flowId: "flow_add_customer" }] },
      at: "items[1].label",
      value: undefined,
    },
    {
      case: "an item whose words are no text",
      change: { items: [{ ...item, label: ["Add", "a customer"] }] },
      at: "items[0].label",
      value: ["Add", "a customer"],
    },
  ])("is refused whole for $case, which the schema refuses too", ({ change, at, value }) => {
    expect(refusalOf(listed(change))).toEqual({ at: `steps[4].${at}`, value });
    expect(schemaAccepts(listed(change))).toBe(false);
  });

  it("isn't refused for an empty list, which the schema refuses: it has nothing to draw", () => {
    expect(refusalOf(listed({ items: [] }))).toBeUndefined();
    expect(schemaAccepts(listed({ items: [] }))).toBe(false);
  });

  it("isn't refused for an item whose flow isn't on the page: the line is left out", () => {
    const elsewhere = listed({ items: [{ flowId: "flow_never_published", label: "Do it" }] });
    expect(refusalOf(elsewhere)).toBeUndefined();
    expect(schemaAccepts(elsewhere)).toBe(true);
  });
});

describe("a field this runtime doesn't know is ignored, and the flow plays", () => {
  it.each([
    { case: "on the flow", later: { ...flow, addedLater: { anything: ["at", "all"] } } },
    { case: "on a step", later: withStep(0, { dismissible: false }) },
    { case: "on a targeting rule", later: withRule(0, { caseSensitive: true }) },
    {
      case: "in a fingerprint, and in its signals",
      later: withStep(1, {
        target: { ...target, capturedBy: "picker", signals: { ...target.signals, shape: "pill" } },
      }),
    },
    {
      case: "beside the number on a row",
      later: withStep(1, {
        target: {
          signals: {
            ...target.signals,
            row: { depth: 1, index: { kind: "list_index", value: 3, of: 40 } },
          },
        },
      }),
    },
  ])("$case", ({ later }) => {
    expect(refusalOf(later)).toBeUndefined();
    expect(schemaAccepts(later)).toBe(true);
  });

  it.each([
    // Only a tooltip has a placement, and only a user attribute rule an operator.
    { case: "a placement on a modal", later: withStep(0, { placement: "centre" }) },
    { case: "a placement on a beacon", later: withStep(2, { placement: "top-start" }) },
    // And only a banner an edge.
    { case: "an edge on a tooltip", later: withStep(1, { edge: "left" }) },
    { case: "an edge on a modal", later: withStep(0, { edge: "left" }) },
    // A modal has no element to click, and always moves on by its button.
    { case: "a way of moving on from a modal", later: withStep(0, { advance: "target_hover" }) },
    { case: "an operator on a route rule", later: withRule(0, { operator: "matches" }) },
    {
      case: "a target on a modal",
      later: withStep(0, {
        target: { signals: { row: { depth: 1, index: { kind: "tree_level", value: 1 } } } },
      }),
    },
  ])("a value it would not know, in a field that step or rule doesn't have: $case", ({ later }) => {
    expect(refusalOf(later)).toBeUndefined();
    expect(schemaAccepts(later)).toBe(true);
  });
});

describe("what it can't read is refused, and never thrown on", () => {
  it.each([
    { case: "nothing", value: undefined, at: "" },
    { case: "null", value: null, at: "" },
    { case: "a list", value: [flow], at: "" },
    {
      case: "text, as a page of HTML served where the flow should be",
      value: "<!doctype html>",
      at: "",
    },
    { case: "no schemaVersion", value: { ...flow, schemaVersion: undefined }, at: "schemaVersion" },
    {
      case: "a schemaVersion that is text",
      value: { ...flow, schemaVersion: "1" },
      at: "schemaVersion",
    },
    {
      case: "a schemaVersion that is no whole number",
      value: { ...flow, schemaVersion: 1.5 },
      at: "schemaVersion",
    },
    {
      case: "a schemaVersion before the first",
      value: { ...flow, schemaVersion: 0 },
      at: "schemaVersion",
    },
    {
      case: "steps that are no list",
      value: { ...flow, steps: { 0: flow.steps[0] } },
      at: "steps",
    },
    { case: "no targeting", value: { ...flow, targeting: undefined }, at: "targeting" },
    { case: "a step that is no object", value: { ...flow, steps: [null] }, at: "steps[0]" },
    {
      case: "a rule that is no object",
      value: { ...flow, targeting: ["everyone"] },
      at: "targeting[0]",
    },
    { case: "a step with no type", value: withStep(0, { type: undefined }), at: "steps[0].type" },
  ])("$case", ({ value, at }) => {
    expect(refusalOf(value)?.at).toBe(at);
    expect(schemaAccepts(value)).toBe(false);
  });
});

describe("the attributes a flow reads from the page", () => {
  /** A sidebar's plan label, as capture leaves it for reading. */
  const label = { signals: { role: "paragraph", classTokens: ["plan"] } };
  const reading = (shownAttributes: unknown) => ({ ...flow, shownAttributes });

  it("plays a flow that reads some, as the schema accepts it", () => {
    const later = reading([
      { attribute: "plan", target: label },
      { attribute: "company", target: target, alternates: [{ platform: "ios", ...label }] },
    ]);
    expect(refusalOf(later)).toBeUndefined();
    expect(schemaAccepts(later)).toBe(true);
  });

  // Played without them, the flow's rule on the plan would be held against
  // what the app passes as `plan`, and the flow shown to other users.
  it.each([
    { case: "that are no list", shown: { plan: label }, at: "shownAttributes" },
    { case: "that are text", shown: "plan", at: "shownAttributes" },
    { case: "said as null", shown: null, at: "shownAttributes" },
    { case: "one of which is no object", shown: ["plan"], at: "shownAttributes[0]" },
    {
      case: "one of which is a list",
      shown: [{ attribute: "plan", target: label }, [label]],
      at: "shownAttributes[1]",
    },
    {
      case: "one of which has no name",
      shown: [{ target: label }],
      at: "shownAttributes[0].attribute",
    },
    {
      case: "one of which has an empty name",
      shown: [{ attribute: "", target: label }],
      at: "shownAttributes[0].attribute",
    },
    {
      case: "one of which is named by a number",
      shown: [{ attribute: 7, target: label }],
      at: "shownAttributes[0].attribute",
    },
  ])("refuses a flow whose attributes are ones it can't read: $case", ({ shown, at }) => {
    expect(refusalOf(reading(shown))?.at).toBe(at);
    expect(schemaAccepts(reading(shown))).toBe(false);
  });

  it.each([
    {
      case: "in the fingerprint it is read by",
      shown: [{ attribute: "plan", target: counted("tree_level") }],
      at: "shownAttributes[0].target.signals.row.index.kind",
    },
    {
      case: "in the web's fingerprint, held beside another platform's",
      shown: [
        { attribute: "company", target: label },
        {
          attribute: "plan",
          target: { platform: "android", ...label },
          alternates: [counted("tree_level")],
        },
      ],
      at: "shownAttributes[1].alternates[0].signals.row.index.kind",
    },
  ])("refuses an unknown way of counting rows $case", ({ shown, at }) => {
    expect(refusalOf(reading(shown))).toEqual({ at, value: "tree_level" });
    expect(schemaAccepts(reading(shown))).toBe(false);
  });

  it("never reads another platform's fingerprint, whatever it holds", () => {
    const later = reading([
      {
        attribute: "plan",
        target: label,
        alternates: [{ platform: "ios", ...counted("tree_level") }],
      },
    ]);
    expect(refusalOf(later)).toBeUndefined();
  });

  it("plays a flow with an attribute captured only on another platform, which then has no value here", () => {
    const later = reading([{ attribute: "plan", target: { platform: "ios", ...label } }]);
    expect(refusalOf(later)).toBeUndefined();
    expect(schemaAccepts(later)).toBe(true);
  });

  it("names a step it doesn't know before an attribute it can't read, in the order it reads a flow", () => {
    const later = { ...withStep(0, { type: "carousel" }), shownAttributes: "plan" };
    expect(refusalOf(later)).toEqual({ at: "steps[0].type", value: "carousel" });
  });
});

describe("the fixtures of flows and fingerprints already stored", () => {
  const flows = readdirSync(new URL("flow/", fixtures));
  const fingerprints = readdirSync(new URL("fingerprint/", fixtures));

  it("has fixtures to read", () => {
    expect(flows.length).toBeGreaterThan(0);
    expect(fingerprints.length).toBeGreaterThan(0);
  });

  it.each(flows)("plays the flow %s, which the schema accepts", (file) => {
    const stored = read(new URL(`flow/${file}`, fixtures));
    expect(schemaAccepts(stored)).toBe(true);
    expect(refusalOf(stored)).toBeUndefined();
  });

  it.each(fingerprints)("plays a flow whose step points at the fingerprint %s", (file) => {
    const stored = read(new URL(`fingerprint/${file}`, fixtures));
    expect(Fingerprint.safeParse(stored).success).toBe(true);
    for (const index of [1, 2]) {
      expect(refusalOf(withStep(index, { target: stored }))).toBeUndefined();
    }
  });
});

describe("a flow's own look", () => {
  it("plays a flow that carries one, as the schema accepts it", () => {
    const theme = {
      colors: { background: "#0f172a", ink: "#f8fafc", accent: "#16a34a" },
      font: "Inter",
      corners: { small: 2, medium: 4, large: 8 },
    };
    expect(schemaAccepts({ ...flow, theme })).toBe(true);
    expect(refusalOf({ ...flow, theme })).toBeUndefined();
  });

  // Where the check and the schema part ways, as they do on what a flow
  // delivers for the engine. A value that can't be used is drawn as odux's
  // own (lookOf in theme.ts): a colour sent by its name must not take a
  // customer's guides down, where an unknown kind of step has to.
  it.each([
    { case: "a colour by its name", theme: { colors: { accent: "green" } } },
    { case: "a corner rounder than 32", theme: { corners: { large: 64 } } },
    { case: "a corner as text", theme: { corners: { small: "2px" } } },
    { case: "a list of fonts", theme: { font: "Inter, sans-serif" } },
    { case: "a name in its place", theme: "dark" },
  ])(
    "plays a flow whose look has $case, which the schema rejects and the runtime draws as its own",
    ({ theme }) => {
      expect(schemaAccepts({ ...flow, theme })).toBe(false);
      expect(refusalOf({ ...flow, theme })).toBeUndefined();
    },
  );
});

describe("every place the schema allows only named values", () => {
  // Where flow.schema.json holds an enum, a literal or a number with a top of
  // its own, as a flow's schemaVersion has, and every reference that leads to
  // one. A change to the schema that adds a place, or a new way to reach one,
  // fails here until refusalOf reads it and this list says so.
  const schema = read(new URL("../../flow-schema/flow.schema.json", import.meta.url));
  const defs = (schema as { $defs: Record<string, unknown> }).$defs;

  const places: string[] = [];
  const references = new Map<string, string[]>();
  const walk = (node: unknown, def: string, path: string): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item, def, path);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    // Every whole number has a top, the largest JavaScript holds exactly: that one names nothing.
    const topped = "maximum" in node && node.maximum !== Number.MAX_SAFE_INTEGER;
    if ("enum" in node || "const" in node || topped) places.push(`${def}${path}`);
    if ("$ref" in node && typeof node.$ref === "string") {
      const to = node.$ref.replace("#/$defs/", "");
      references.set(to, [...(references.get(to) ?? []), `${def}${path}`]);
    }
    for (const [key, value] of Object.entries(node)) {
      const named = key === "properties" || key === "items" || key === "oneOf" || key === "anyOf";
      walk(value, def, named ? path : `${path}.${key}`);
    }
  };
  for (const [name, def] of Object.entries(defs)) walk(def, name, "");

  /** The definitions that hold a named value, or lead to one. */
  const leading = new Set(places.map((place) => place.split(".")[0] ?? place));
  for (let before = -1; before !== leading.size;) {
    before = leading.size;
    for (const [to, from] of references) {
      if (leading.has(to)) for (const place of from) leading.add(place.split(".")[0] ?? place);
    }
  }
  const ways = Array.from(references)
    .filter(([to]) => leading.has(to))
    .flatMap(([to, from]) => from.map((place) => `${place} -> ${to}`));

  /**
   * What refusalOf never refuses a flow for, on purpose:
   * - The engine's delivered thresholds that are a share, from 0 to 1. A
   *   top there names nothing, and a value past it is the engine's to leave
   *   out. A client that doesn't know the field ignores all of it.
   * - The platform a fingerprint was made on. One made on another platform,
   *   or on one this runtime has never heard of, is left alone, and a step
   *   that has no other isn't shown (platform.ts): a new platform must not
   *   take down the guides of the ones before it.
   * - How round a theme's corners are, from 0 to 32. A top there names
   *   nothing, and a corner past it is drawn as odux's own (theme.ts). A
   *   client that doesn't know the field ignores all of it.
   */
  const unread = [
    "EngineThresholds.margin",
    "EngineThresholds.minimumNameSimilarity",
    "Platform",
    "ThemeCorners.large",
    "ThemeCorners.medium",
    "ThemeCorners.small",
  ];
  const unfollowed = [
    "EngineTuning.thresholds -> EngineThresholds",
    "Fingerprint.platform -> Platform",
    "Flow.engine -> EngineTuning",
    "Flow.theme -> Theme",
    "Theme.corners -> ThemeCorners",
  ];

  it("is one refusalOf leaves alone, where it is a delivered threshold's range, a fingerprint's platform or a corner's roundness", () => {
    expect(places.filter((place) => unread.includes(place)).sort()).toEqual(unread);
    expect(ways.filter((way) => unfollowed.includes(way)).sort()).toEqual(unfollowed);
  });

  it("is one refusalOf reads", () => {
    expect(places.filter((place) => !unread.includes(place)).sort()).toEqual([
      "Advance",
      "BannerEdge",
      "BannerStep.type",
      "BeaconStep.type",
      "ChecklistStep.type",
      "Flow.schemaVersion",
      "FlowCompletionRule.type",
      "FlowDismissalRule.type",
      "ModalStep.type",
      "Placement",
      "Plays",
      "RouteRule.type",
      "RowIndex.kind",
      "ScheduleRule.type",
      "TooltipStep.type",
      "UserAttributeRule.operator",
      "UserAttributeRule.type",
    ]);
  });

  it("is reached only the ways refusalOf follows", () => {
    expect(ways.filter((way) => !unfollowed.includes(way)).sort()).toEqual([
      "BannerStep.edge -> BannerEdge",
      "BeaconStep.advance -> Advance",
      "BeaconStep.alternates -> Fingerprint",
      "BeaconStep.target -> Fingerprint",
      "Fingerprint.signals -> Signals",
      "Flow.plays -> Plays",
      "Flow.shownAttributes -> ShownAttribute",
      "Flow.steps -> Step",
      "Flow.targeting -> TargetingRule",
      "Row.index -> RowIndex",
      "ShownAttribute.alternates -> Fingerprint",
      "ShownAttribute.target -> Fingerprint",
      "Signals.row -> Row",
      "Step -> BannerStep",
      "Step -> BeaconStep",
      "Step -> ChecklistStep",
      "Step -> ModalStep",
      "Step -> TooltipStep",
      "TargetingRule -> FlowCompletionRule",
      "TargetingRule -> FlowDismissalRule",
      "TargetingRule -> RouteRule",
      "TargetingRule -> ScheduleRule",
      "TargetingRule -> UserAttributeRule",
      "TooltipStep.advance -> Advance",
      "TooltipStep.alternates -> Fingerprint",
      "TooltipStep.placement -> Placement",
      "TooltipStep.target -> Fingerprint",
    ]);
  });
});
