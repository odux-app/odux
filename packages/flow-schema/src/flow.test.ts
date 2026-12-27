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
    expect(schemaVersion).toBe(7);
    for (const version of [1, 2, 3, 4, 5, 6, 7]) {
      expect(Flow.safeParse({ ...minimalFlow, schemaVersion: version }).success).toBe(true);
    }
    expect(Flow.safeParse({ ...minimalFlow, schemaVersion: 8 }).success).toBe(false);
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

  it.each(["in_turn", "alongside", "on_request"])(
    "accepts a flow that plays %s, and one that doesn't say",
    (plays) => {
      expect(Flow.parse({ ...minimalFlow, plays })).toEqual({ ...minimalFlow, plays });
      expect(Flow.parse(minimalFlow)).toEqual(minimalFlow);
    },
  );

  it("rejects a way of sharing the screen the player doesn't have", () => {
    expect(Flow.safeParse({ ...minimalFlow, plays: "on_exit" }).success).toBe(false);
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

// A customer's app is dark, set in Inter, with corners that are nearly square.
// odux's own look, white with a violet button and round corners, reads there
// as somebody else's pop-up, so the flow carries the app's.
describe("a flow's own look", () => {
  const theme = {
    colors: { background: "#0f172a", ink: "#f8fafc", accent: "#16a34a", scrim: "#0f172a99" },
    font: "Inter",
    corners: { small: 2, medium: 4, large: 8 },
  };

  it("is kept as given", () => {
    expect(Flow.parse({ ...minimalFlow, theme })).toEqual({ ...minimalFlow, theme });
  });

  it.each([
    { case: "nothing", theme: {} },
    { case: "one colour", theme: { colors: { accent: "#16A34A" } } },
    { case: "a font alone", theme: { font: "IBM Plex Sans" } },
    {
      case: "a font whose name has a digit, a dot, a hyphen and an underscore",
      theme: { font: "Source Sans 3.0-Web_v2" },
    },
    { case: "square corners", theme: { corners: { small: 0, medium: 0, large: 0 } } },
    { case: "the roundest corners", theme: { corners: { large: 32 } } },
    { case: "a corner between two whole pixels", theme: { corners: { small: 2.5 } } },
    {
      case: "CSS of the author's own",
      theme: { css: ".tooltip { box-shadow: 0 8px 24px #0f172a59; }\n.title { margin: 0 0 4px; }" },
    },
    // Whether CSS can be read is the client's to say, rule by rule.
    { case: "CSS with a mistake in it", theme: { css: ".tooltip { box-shadow: }" } },
    { case: "CSS of 20,000 characters", theme: { css: "a{}".repeat(6666) + "\n\n" } },
  ])("accepts a theme that gives $case", ({ theme: part }) => {
    expect(Flow.parse({ ...minimalFlow, theme: part })).toEqual({ ...minimalFlow, theme: part });
  });

  it.each([
    { case: "a colour by its name", theme: { colors: { accent: "green" } } },
    { case: "a colour of three digits", theme: { colors: { accent: "#0a0" } } },
    { case: "a colour as a function", theme: { colors: { accent: "rgb(22, 163, 74)" } } },
    { case: "a colour that is a custom property", theme: { colors: { accent: "var(--brand)" } } },
    {
      case: "a colour with a file in it",
      theme: { colors: { background: "url(https://example.com/a.png)" } },
    },
    { case: "a colour with more after it", theme: { colors: { accent: "#16a34a; color: red" } } },
    { case: "a colour that is a number", theme: { colors: { accent: 0x16a34a } } },
    { case: "a list of fonts", theme: { font: "Inter, sans-serif" } },
    { case: "a font in quotes", theme: { font: '"Inter"' } },
    { case: "a font with a rule after it", theme: { font: "Inter; } * { display: none" } },
    { case: "a font with no name", theme: { font: "" } },
    { case: "a font name of 65 characters", theme: { font: "a".repeat(65) } },
    { case: "a corner below zero", theme: { corners: { small: -1 } } },
    { case: "a corner rounder than 32", theme: { corners: { large: 33 } } },
    { case: "a corner with its unit", theme: { corners: { medium: "4px" } } },
    { case: "colours that are a list", theme: { colors: ["#16a34a"] } },
    { case: "CSS of 20,001 characters", theme: { css: "a{}".repeat(6667) } },
    { case: "CSS as a list of rules", theme: { css: [".tooltip { color: red }"] } },
    { case: "a theme that is a name", theme: "dark" },
  ])("rejects $case", ({ theme: bad }) => {
    expect(Flow.safeParse({ ...minimalFlow, theme: bad }).success).toBe(false);
  });

  it("drops a colour, a corner and a setting it doesn't know", () => {
    const more = {
      colors: { ...theme.colors, link: "#16a34a" },
      font: theme.font,
      corners: { ...theme.corners, full: 0 },
      shadow: "none",
    };
    expect(Flow.parse({ ...minimalFlow, theme: more })).toEqual({ ...minimalFlow, theme });
  });
});

describe("the attributes a flow reads from what the screen shows", () => {
  // A sidebar's plan label, as capture leaves it for reading: no name, no
  // text and no route.
  const label = { signals: { role: "paragraph", classTokens: ["plan"] } };
  const reading = (shownAttributes: unknown) => ({ ...minimalFlow, shownAttributes });

  it("are kept as given, with the element as each platform captured it", () => {
    const shownAttributes = [
      { attribute: "plan", target: label },
      {
        attribute: "workspace",
        target: { signals: { role: "heading" } },
        alternates: [{ platform: "ios", signals: { role: "header" } }],
      },
    ];
    expect(Flow.parse(reading(shownAttributes)).shownAttributes).toEqual(shownAttributes);
  });

  it("are left out of a flow that reads none", () => {
    expect("shownAttributes" in Flow.parse(minimalFlow)).toBe(false);
  });

  it.each([
    ["no attributes at all, which is a flow that reads none and says so by leaving them out", []],
    ["an attribute with no name", [{ attribute: "", target: label }]],
    ["an attribute with no element to read it from", [{ attribute: "plan" }]],
    ["an element with no attribute to read it as", [{ target: label }]],
    ["an element that is no fingerprint", [{ attribute: "plan", target: "p.plan" }]],
    [
      "no other platform's capture, said as an empty list",
      [{ attribute: "plan", target: label, alternates: [] }],
    ],
    ["a single attribute in place of the list", { attribute: "plan", target: label }],
  ])("rejects %s", (_, shownAttributes) => {
    expect(Flow.safeParse(reading(shownAttributes)).success).toBe(false);
  });

  it("drops what it doesn't know of an attribute, such as a value written into the flow", () => {
    const flow = Flow.parse(reading([{ attribute: "plan", target: label, value: "Studio plan" }]));
    expect(flow.shownAttributes).toEqual([{ attribute: "plan", target: label }]);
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

  it("rejects step types outside tooltip, modal, beacon, banner, checklist and resource centre", () => {
    expect(Step.safeParse({ type: "survey", id: "s", body: "How was it?" }).success).toBe(false);
  });

  // The help button of an invoicing app: its guides, its set-up checklist and
  // two articles on the help site its customers already use.
  describe("a resource centre", () => {
    const guide = { type: "flow", flowId: "flow_first_invoice", label: "Send your first invoice" };
    const article = {
      type: "link",
      url: "https://help.example.com/articles/payment-terms",
      label: "How payment terms work",
    };
    const centre = { type: "resource_centre", id: "help", title: "Help", items: [guide, article] };

    it("holds a title and its items, each a flow to start or a page to open", () => {
      expect(Step.parse(centre)).toEqual(centre);
    });

    it("holds a line under its title, where it has one", () => {
      const withBody = { ...centre, body: "Guides and articles for your workspace." };
      expect(Step.parse(withBody)).toEqual(withBody);
    });

    it("holds one item, of either kind, and the same one twice", () => {
      expect(Step.safeParse({ ...centre, items: [guide] }).success).toBe(true);
      expect(Step.safeParse({ ...centre, items: [article] }).success).toBe(true);
      expect(Step.safeParse({ ...centre, items: [article, article] }).success).toBe(true);
    });

    it.each([
      "https://help.example.com",
      "https://help.example.com/",
      "https://help.example.com/articles/payment-terms?from=app#net-30",
      "https://hilfe.example.de/artikel/zahlungsziele",
    ])("holds a page at %s", (url) => {
      const items = [{ ...article, url }];
      expect(Step.parse({ ...centre, items })).toEqual({ ...centre, items });
    });

    it.each([
      { case: "that would run script", url: "javascript:alert(document.cookie)" },
      { case: "that holds script as data", url: "data:text/html,<script>alert(1)</script>" },
      { case: "over plain http", url: "http://help.example.com/articles/payment-terms" },
      { case: "with no scheme", url: "help.example.com/articles/payment-terms" },
      { case: "inside the app", url: "/help/payment-terms" },
      { case: "with no host", url: "https:///articles/payment-terms" },
      { case: "with a space in it", url: "https://help.example.com/payment terms" },
      { case: "with something before it", url: " https://help.example.com/" },
      { case: "for mail", url: "mailto:support@example.com" },
      { case: "that is empty", url: "" },
    ])("rejects a page at an address $case", ({ url }) => {
      expect(Step.safeParse({ ...centre, items: [{ ...article, url }] }).success).toBe(false);
    });

    it.each([
      { case: "no title, which is what its button says", change: { title: undefined } },
      { case: "an empty title", change: { title: "" } },
      { case: "an empty line under its title", change: { body: "" } },
      { case: "no items", change: { items: undefined } },
      { case: "an empty list of items", change: { items: [] } },
      { case: "an item that is a flow's id alone", change: { items: ["flow_first_invoice"] } },
      {
        case: "an item that doesn't say what kind it is",
        change: { items: [{ flowId: "flow_first_invoice", label: "Send your first invoice" }] },
      },
      {
        case: "an item of a kind it doesn't have",
        change: { items: [{ ...guide, type: "video" }] },
      },
      { case: "a flow item with no flow", change: { items: [{ ...guide, flowId: undefined }] } },
      { case: "a flow item with an empty flow id", change: { items: [{ ...guide, flowId: "" }] } },
      {
        case: "a flow item with nothing to say",
        change: { items: [{ ...guide, label: undefined }] },
      },
      { case: "a flow item with an empty label", change: { items: [{ ...guide, label: "" }] } },
      { case: "a page with no address", change: { items: [{ ...article, url: undefined }] } },
      { case: "a page with nothing to say", change: { items: [{ ...article, label: undefined }] } },
      { case: "a page with an empty label", change: { items: [{ ...article, label: "" }] } },
    ])("rejects one with $case", ({ change }) => {
      expect(Step.safeParse({ ...centre, ...change }).success).toBe(false);
    });

    it("drops an element, a way of moving on and an edge, which it has none of", () => {
      const more = { ...centre, target, advance: "target_click", edge: "bottom" };
      expect(Step.parse(more)).toEqual(centre);
    });

    it("drops what an item of its kind doesn't hold: an address on a flow, a flow on a page", () => {
      const items = [
        { ...guide, url: "https://help.example.com/" },
        { ...article, flowId: "flow_first_invoice" },
      ];
      expect(Step.parse({ ...centre, items })).toEqual(centre);
    });
  });

  // A list of guides for a new user to set up with, each ticked once done.
  describe("a checklist", () => {
    const checklist = {
      type: "checklist",
      id: "setup",
      title: "Set up your workspace",
      items: [
        { flowId: "flow_first_invoice", label: "Send your first invoice" },
        { flowId: "flow_add_customer", label: "Add a customer" },
      ],
    };

    it("holds a title and its items, each a flow's id and what the item says", () => {
      expect(Step.parse(checklist)).toEqual(checklist);
    });

    it("holds a line under its title, where it has one", () => {
      const withBody = { ...checklist, body: "Three things, about five minutes." };
      expect(Step.parse(withBody)).toEqual(withBody);
    });

    it("holds one item, and the same flow twice: what an item means is its flow's to say", () => {
      const [first] = checklist.items;
      expect(Step.safeParse({ ...checklist, items: [first] }).success).toBe(true);
      expect(Step.safeParse({ ...checklist, items: [first, first] }).success).toBe(true);
    });

    it.each([
      { case: "no title, which is what its button says", change: { title: undefined } },
      { case: "an empty title", change: { title: "" } },
      { case: "an empty line under its title", change: { body: "" } },
      { case: "no items", change: { items: undefined } },
      { case: "an empty list of items", change: { items: [] } },
      { case: "an item that is a flow's id alone", change: { items: ["flow_first_invoice"] } },
      { case: "an item with no flow", change: { items: [{ label: "Send your first invoice" }] } },
      {
        case: "an item with nothing to say",
        change: { items: [{ flowId: "flow_first_invoice" }] },
      },
      {
        case: "an item with an empty flow id",
        change: { items: [{ flowId: "", label: "Send your first invoice" }] },
      },
      {
        case: "an item with an empty label",
        change: { items: [{ flowId: "flow_first_invoice", label: "" }] },
      },
    ])("rejects one with $case", ({ change }) => {
      expect(Step.safeParse({ ...checklist, ...change }).success).toBe(false);
    });

    it("drops an element, a way of moving on and an edge, which it has none of", () => {
      const more = { ...checklist, target, advance: "target_click", edge: "bottom" };
      expect(Step.parse(more)).toEqual(checklist);
    });

    it("drops what an item doesn't hold, such as an address to open", () => {
      const [first] = checklist.items;
      const items = [{ ...first, url: "/invoices/new" }];
      expect(Step.parse({ ...checklist, items })).toEqual({ ...checklist, items: [first] });
    });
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

  // One guide on engines of more than one version: a step's element as each
  // version of a platform's capture rules recorded it, for a snippet a
  // customer pinned and for the current one.
  describe("an element captured by more than one version of a platform's rules", () => {
    const by = (captureVersion: number, platform?: string) => ({
      ...(platform === undefined ? {} : { platform }),
      captureVersion,
      signals: { role: "button", accessibleName: "Settings" },
    });

    it("is held beside the first one, in any order of versions", () => {
      const newerFirst = {
        type: "tooltip",
        id: "s",
        body: "Hi",
        target: by(31),
        alternates: [by(30)],
      };
      const olderFirst = { ...newerFirst, target: by(30), alternates: [by(31), by(29)] };
      expect(Step.parse(newerFirst)).toEqual(newerFirst);
      expect(Step.parse(olderFirst)).toEqual(olderFirst);
    });

    it("is held for each platform's versions beside the other platforms'", () => {
      const step = {
        type: "beacon",
        id: "s",
        body: "Hi",
        target: by(30),
        alternates: [by(2, "ios"), by(31), by(1, "ios"), by(4, "android")],
      };
      expect(Step.parse(step)).toEqual(step);
    });

    it("needs no newer schemaVersion: the flow is one a version 1 client is sent", () => {
      const flow = {
        schemaVersion: 1,
        id: "f",
        name: "Settings",
        targeting: [],
        steps: [{ type: "tooltip", id: "s", body: "Hi", target: by(30), alternates: [by(29)] }],
      };
      expect(Flow.parse(flow)).toEqual(flow);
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

  describe("a schedule", () => {
    it.each([
      {
        case: "a start and a stop",
        dates: { from: "2027-01-15T09:00:00Z", until: "2027-02-01T00:00:00Z" },
      },
      { case: "a start alone", dates: { from: "2027-01-15T09:00:00Z" } },
      { case: "a stop alone", dates: { until: "2027-02-01T00:00:00Z" } },
      { case: "neither, which holds always", dates: {} },
      {
        case: "a moment written in the author's own offset",
        dates: { from: "2027-01-15T09:00:00+01:00" },
      },
      { case: "a moment with parts of a second", dates: { until: "2027-02-01T00:00:00.500Z" } },
    ])("holds $case, as given", ({ dates }) => {
      const rule = { type: "schedule", ...dates };
      expect(TargetingRule.parse(rule)).toEqual(rule);
    });

    // A time with no offset is another moment for each user: nine in the
    // morning in Sydney is ten hours before nine in London.
    it.each([
      { case: "a day with no time", moment: "2027-01-15" },
      { case: "a time with no offset, which is each user's own", moment: "2027-01-15T09:00:00" },
      { case: "a time with no seconds", moment: "2027-01-15T09:00Z" },
      { case: "a date as people write it", moment: "15 Jan 2027" },
      { case: "a day the month doesn't have", moment: "2027-02-30T00:00:00Z" },
      { case: "an offset of a whole day", moment: "2027-01-15T09:00:00+24:00" },
      { case: "an offset of sixty minutes", moment: "2027-01-15T09:00:00+01:60" },
      { case: "a number of milliseconds", moment: 1800003600000 },
      { case: "nothing, said as empty text", moment: "" },
    ])("rejects $case for a start, and for a stop", ({ moment }) => {
      expect(TargetingRule.safeParse({ type: "schedule", from: moment }).success).toBe(false);
      expect(TargetingRule.safeParse({ type: "schedule", until: moment }).success).toBe(false);
    });

    it("drops what it doesn't know, such as a time zone's name", () => {
      const rule = { type: "schedule", from: "2027-01-15T09:00:00Z", zone: "Europe/London" };
      expect(TargetingRule.parse(rule)).toEqual({ type: "schedule", from: "2027-01-15T09:00:00Z" });
    });
  });
});
