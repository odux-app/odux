import type { BannerStep, Flow, Step, TargetingRule } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import {
  appHome,
  beaconOn,
  drawn,
  flowOf,
  memory,
  nothing,
  openApp,
  openAppAt,
  playOn,
  routeTo,
  running,
  the,
  tooltipOn,
  welcome,
} from "../../test/guide.ts";
import type { Page } from "../../test/page.ts";
import { reported } from "../../test/step.ts";
import type { Place } from "../progress/progress.ts";

// Flows that play alongside the others: a hotspot, which is a beacon that
// stays on its element for days, and a banner. Each test opens a page of a
// small app, plays such flows beside a guide or without one, then does what
// a user does and reads what is on screen. A banner drawn on its own is in
// banner.test.ts, and a guide on its own in player.test.ts.

/** A flow that plays alongside the others. */
const beside = (
  id: string,
  steps: readonly Step[],
  targeting: readonly TargetingRule[] = [],
): Flow => ({
  ...flowOf(id, steps, targeting),
  schemaVersion: 3,
  plays: "alongside",
});

const banner = (id: string, more: Partial<BannerStep> = {}): BannerStep => ({
  type: "banner",
  id,
  body: `This is ${id}.`,
  ...more,
});

/** A hotspot on a control of the page: a beacon in a flow of its own, beside the others. */
const hotspot = (page: Page, on: string, targeting: readonly TargetingRule[] = []): Flow =>
  beside(`tip-${on}`, [beaconOn(page, on)], targeting);

/** A route rule for one of the app's addresses, below where the tests serve it. */
const onRoute = (pattern: string): TargetingRule => ({ type: "route", pattern: appHome + pattern });

/** A button of one of the things on screen, or a failed test. */
function press(root: ShadowRoot, of: string, name: "next" | "close"): void {
  const found = root.querySelector<HTMLButtonElement>(`${of} button.${name}`);
  if (!found) throw new Error(`Nothing on screen matches ${of} with a ${name} button.`);
  found.click();
}

/** Opens a hotspot's hint by its marker, as a click on the pulsing dot does. */
function openHint(root: ShadowRoot, at = 0): void {
  const marker = root.querySelectorAll<HTMLButtonElement>("button.beacon")[at];
  if (!marker) throw new Error(`No beacon ${String(at)} is on screen.`);
  marker.click();
}

/** The words of each banner on screen, in order. */
const banners = (root: ShadowRoot): (string | null)[] =>
  Array.from(root.querySelectorAll(".banner .body"), (body) => body.textContent);

const places = (...at: [flow: string, step: string][]): Place[] =>
  at.map(([flow, step]) => ({ flow, step }));

describe("a flow that plays alongside the others", () => {
  it("starts beside a guide that is playing, and the guide is where it was", async () => {
    const page = await openApp();
    const tour = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const { root, player, seen } = playOn(page, [tour, hotspot(page, "export")]);
    await reported(page);

    expect(drawn(root).sort()).toEqual(["beacon", "tooltip"]);
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(player.beside).toEqual(places(["tip-export", "export"]));
    // The guide's own step is all its caller hears as the step on screen.
    expect(seen).toEqual(["new"]);
  });

  it("holds no guide back: one starts while a hotspot given before it is up", async () => {
    const page = await openApp();
    const tour = flowOf("tour", [tooltipOn(page, "new")]);
    const { root, player } = playOn(page, [hotspot(page, "export"), tour]);
    await reported(page);

    expect(drawn(root).sort()).toEqual(["beacon", "tooltip"]);
    expect(player.at).toEqual({ flow: "tour", step: "new" });
  });

  it("plays with every other of its kind: two hotspots and a banner at once, and no guide", async () => {
    const page = await openApp();
    const flows = [
      hotspot(page, "export"),
      hotspot(page, "invite"),
      beside("news", [banner("news")]),
    ];
    const { root, player } = playOn(page, flows);
    await reported(page);

    expect(drawn(root).sort()).toEqual(["banners", "beacon", "beacon"]);
    expect(player.at).toBeUndefined();
    expect(player.beside).toEqual(
      places(["tip-export", "export"], ["tip-invite", "invite"], ["news", "news"]),
    );
  });

  it("moves on by its own button while the guide stays at its step, and the guide moves on while it stays", async () => {
    const page = await openApp();
    const tour = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const news = beside("news", [banner("first"), banner("second")]);
    const { root, player } = playOn(page, [tour, news]);
    await reported(page);

    press(root, ".banner", "next");
    expect(banners(root)).toEqual(["This is second."]);
    expect(player.at).toEqual({ flow: "tour", step: "new" });

    press(root, ".tooltip", "next");
    await reported(page);
    expect(player.at).toEqual({ flow: "tour", step: "invite" });
    expect(player.beside).toEqual(places(["news", "second"]));
  });

  it("shows one of its steps at a time, as a guide does", async () => {
    const page = await openApp();
    const { root } = playOn(page, [beside("news", [banner("first"), banner("second")])]);

    expect(banners(root)).toEqual(["This is first."]);
  });
});

describe("closing one", () => {
  it("dismisses that flow alone: the guide and the others beside it stay", async () => {
    const page = await openApp();
    const ended = memory();
    const tour = flowOf("tour", [tooltipOn(page, "new")]);
    const flows = [tour, hotspot(page, "export"), beside("news", [banner("news")])];
    const { root, player, seen } = playOn(page, flows, { ended });
    await reported(page);

    press(root, ".banner", "close");

    expect(drawn(root).sort()).toEqual(["beacon", "tooltip"]);
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(player.beside).toEqual(places(["tip-export", "export"]));
    expect(ended.kept()).toEqual({ completed: [], dismissed: ["news"] });
    // The guide's caller hears nothing: its guide hasn't ended.
    expect(seen).toEqual(["new"]);
  });

  it("with the cross in a hotspot's hint takes its marker off the page, for good", async () => {
    const page = await openApp();
    const ended = memory();
    const { root, player } = playOn(page, [hotspot(page, "export")], { ended });
    await reported(page);

    openHint(root);
    expect(drawn(root)).toEqual(["beacon", "hint"]);
    press(root, ".hint", "close");

    expect(drawn(root)).toEqual([]);
    expect(player.beside).toEqual([]);
    expect(ended.kept()).toEqual({ completed: [], dismissed: ["tip-export"] });
  });

  it("with Done on its last step completes it, which another flow's rule can wait for", async () => {
    const page = await openApp();
    const ended = memory();
    const after: TargetingRule = { type: "flow_completion", flowId: "tip-export", completed: true };
    const flows = [hotspot(page, "export"), beside("thanks", [banner("thanks")], [after])];
    const { root, player } = playOn(page, flows, { ended });
    await reported(page);
    expect(player.heldBack).toEqual([{ flow: "thanks", index: 0, rule: after }]);

    openHint(root);
    press(root, ".hint", "next");

    expect(ended.kept()).toEqual({ completed: ["tip-export"], dismissed: [] });
    // Beside the guide nothing waits for another page: it starts where its rule first holds.
    expect(banners(root)).toEqual(["This is thanks."]);
    expect(player.heldBack).toEqual([]);
  });

  it("starts a flow that waited for it to be dismissed, on the same page", async () => {
    const page = await openApp();
    const closed: TargetingRule = { type: "flow_dismissal", flowId: "news", dismissed: true };
    const flows = [
      beside("news", [banner("news")]),
      beside("reminder", [banner("reminder")], [closed]),
    ];
    const { root } = playOn(page, flows);
    expect(banners(root)).toEqual(["This is news."]);

    press(root, ".banner", "close");

    expect(banners(root)).toEqual(["This is reminder."]);
  });

  it.each([
    { how: "dismissed", kept: '{"dismissed":["tip-export"]}' },
    { how: "completed", kept: '{"completed":["tip-export"]}' },
  ])(
    "means it never starts again once $how: not in another tab, and not on a later visit",
    async ({ kept }) => {
      const page = await openApp();
      const { root, player } = playOn(page, [hotspot(page, "export")], { ended: memory(kept) });
      await reported(page);

      expect(drawn(root)).toEqual([]);
      expect(player.beside).toEqual([]);
      expect(player.heldBack).toEqual([]);
    },
  );

  it("stays closed for its tab in a browser that keeps nothing", async () => {
    const store = memory();
    const first = await openApp();
    const before = playOn(first, [beside("news", [banner("news")])], { store, ended: null });
    press(before.root, ".banner", "close");
    expect(store.kept()).toEqual({ ended: ["news"] });

    const next = await openApp();
    const after = playOn(next, [beside("news", [banner("news")])], { store, ended: null });
    await reported(next);

    expect(drawn(after.root)).toEqual([]);
  });

  it("leaves the guide free to end on the same page, and a guide that ends leaves it up", async () => {
    const page = await openApp();
    const tour = flowOf("tour", [tooltipOn(page, "new")]);
    const { root, player, seen } = playOn(page, [tour, beside("news", [banner("news")])]);
    await reported(page);

    press(root, ".tooltip", "close");

    expect(drawn(root)).toEqual(["banners"]);
    expect(player.at).toBeUndefined();
    expect(player.beside).toEqual(places(["news", "news"]));
    expect(seen).toEqual(["new", undefined]);
  });
});

describe("its rules", () => {
  it("keep it from starting until they hold, and then start it beside a guide in the middle of its steps", async () => {
    // The hotspot's element was picked on the invoices page, which is where its rule starts it.
    const page = await openAppAt("/invoices");
    const rule = onRoute("/invoices");
    const tip = hotspot(page, "export", [rule]);
    routeTo(page, "/");
    const tour = flowOf("tour", [welcome, { ...welcome, id: "more" }]);
    const { root, player } = playOn(page, [tour, tip]);
    await reported(page);
    expect(drawn(root)).toEqual(["modal"]);
    expect(player.heldBack).toEqual([{ flow: "tip-export", index: 0, rule }]);

    // The guide is playing, and the page's address is still read for the hotspot.
    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root).sort()).toEqual(["beacon", "modal"]);
    expect(player.heldBack).toEqual([]);
    expect(player.at).toEqual({ flow: "tour", step: "welcome" });
  });

  it("start it when the app says who its user is, and leave the guide's step as it is", async () => {
    const page = await openApp();
    const rule: TargetingRule = {
      type: "user_attribute",
      attribute: "plan",
      operator: "equals",
      value: "pro",
    };
    const tour = flowOf("tour", [welcome]);
    const { root, player } = playOn(page, [tour, beside("news", [banner("news")], [rule])]);
    const modal = root.querySelector("dialog.modal");
    expect(banners(root)).toEqual([]);

    player.identify({ plan: "pro" });

    expect(banners(root)).toEqual(["This is news."]);
    expect(root.querySelector("dialog.modal")).toBe(modal);
  });

  it("say where it shows, and not only where it starts: it goes where they stop holding, and is back where they hold again", async () => {
    const page = await openAppAt("/invoices");
    const rule = onRoute("/invoices");
    const ended = memory();
    const { root, player } = playOn(page, [beside("news", [banner("news")], [rule])], { ended });
    expect(banners(root)).toEqual(["This is news."]);

    // A banner for the invoices doesn't follow its user to the customers.
    routeTo(page, "/customers");
    await expect.poll(() => drawn(root)).toEqual([]);
    expect(player.beside).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "news", index: 0, rule }]);
    // Taken off the page, not ended.
    expect(ended.kept()).toBeUndefined();

    routeTo(page, "/invoices");
    await expect.poll(() => banners(root)).toEqual(["This is news."]);
    expect(player.heldBack).toEqual([]);
  });

  it("bring it back at the step it was taken off at, and not at its first", async () => {
    const page = await openAppAt("/invoices");
    const store = memory();
    const flows = [beside("news", [banner("first"), banner("second")], [onRoute("/invoices")])];
    const { root } = playOn(page, flows, { store });
    press(root, ".banner", "next");
    expect(banners(root)).toEqual(["This is second."]);

    routeTo(page, "/customers");
    await expect.poll(() => drawn(root)).toEqual([]);
    // Its place outlasts its time off the page, in the tab too: a page load there keeps it.
    expect(store.kept()).toEqual({
      beside: [{ flow: "news", step: "second" }],
      ended: [],
    });

    routeTo(page, "/invoices");
    await expect.poll(() => banners(root)).toEqual(["This is second."]);
  });

  it("take it off when the app says its user is another, as a banner for trial users goes when theirs upgrades", async () => {
    const page = await openApp();
    const rule: TargetingRule = {
      type: "user_attribute",
      attribute: "plan",
      operator: "equals",
      value: "trial",
    };
    const { root, player } = playOn(page, [beside("upgrade", [banner("upgrade")], [rule])], {
      user: { plan: "trial" },
    });
    expect(banners(root)).toEqual(["This is upgrade."]);

    player.identify({ plan: "pro" });

    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "upgrade", index: 0, rule }]);
  });

  it("starts a guide that waited for it the moment it is done with, on the same page: no guide ended there", async () => {
    const page = await openApp();
    const rule: TargetingRule = { type: "flow_completion", flowId: "news", completed: true };
    const flows = [flowOf("tour", [welcome], [rule]), beside("news", [banner("news")])];
    const { root, player } = playOn(page, flows);
    expect(drawn(root)).toEqual(["banners"]);

    press(root, ".banner", "next");

    // A guide waits for another page only where a guide has just ended.
    expect(drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "tour", step: welcome.id });
  });

  it("take it off when what they wait on has happened: a reminder goes when the guide it reminds of is completed", async () => {
    const page = await openApp();
    const rule: TargetingRule = { type: "flow_completion", flowId: "tour", completed: false };
    const flows = [flowOf("tour", [welcome]), beside("reminder", [banner("reminder")], [rule])];
    const { root } = playOn(page, flows);
    expect(banners(root)).toEqual(["This is reminder."]);

    press(root, "dialog.modal", "next");

    expect(drawn(root)).toEqual([]);
  });

  it("leave a button of a banner that was taken off with nothing to press", async () => {
    const page = await openAppAt("/invoices");
    const ended = memory();
    const { root, player } = playOn(
      page,
      [beside("news", [banner("news")], [onRoute("/invoices")])],
      {
        ended,
      },
    );
    const close = root.querySelector<HTMLButtonElement>(".banner button.close");
    routeTo(page, "/customers");
    await expect.poll(() => drawn(root)).toEqual([]);

    close?.click();

    expect(ended.kept()).toBeUndefined();
    expect(player.heldBack).toHaveLength(1);
  });

  it("are not asked on the page where a guide has just ended of a flow in turn, and are of one beside it", async () => {
    const page = await openAppAt("/");
    const tour = flowOf("tour", [welcome]);
    const second = flowOf("second", [{ ...welcome, id: "again" }]);
    const news = beside(
      "news",
      [banner("news")],
      [{ type: "flow_completion", flowId: "tour", completed: true }],
    );
    const { root, player } = playOn(page, [tour, second, news]);

    press(root, "dialog.modal", "next");

    // The second guide waits for another page. The banner doesn't.
    expect(drawn(root)).toEqual(["banners"]);
    expect(player.at).toBeUndefined();
  });
});

describe("across pages", () => {
  it("carries on at its own step after a page load, beside the guide at the guide's", async () => {
    const store = memory();
    const first = await openAppAt("/invoices");
    const flows = (page: Page) => [
      flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]),
      beside("news", [banner("first"), banner("second")], [onRoute("/invoices")]),
    ];
    const before = playOn(first, flows(first), { store });
    await reported(first);
    press(before.root, ".banner", "next");
    press(before.root, ".tooltip", "next");
    expect(store.kept()).toEqual({
      at: { flow: "tour", step: "invite" },
      beside: [{ flow: "news", step: "second" }],
      ended: [],
    });

    const next = await openAppAt("/invoices");
    const after = playOn(next, flows(next), { store });
    await reported(next);

    expect(banners(after.root)).toEqual(["This is second."]);
    expect(after.player.at).toEqual({ flow: "tour", step: "invite" });
    expect(after.player.beside).toEqual(places(["news", "second"]));
  });

  it("keeps its place when the guide beside it ends, and carries on at its step after a page load", async () => {
    const store = memory();
    const first = await openApp();
    const flows = [flowOf("tour", [welcome]), beside("news", [banner("first"), banner("second")])];
    const before = playOn(first, flows, { store });
    press(before.root, ".banner", "next");

    press(before.root, "dialog.modal", "close");

    expect(store.kept()).toEqual({
      beside: [{ flow: "news", step: "second" }],
      ended: ["tour"],
    });
    const next = await openApp();
    const after = playOn(next, flows, { store });
    expect(drawn(after.root)).toEqual(["banners"]);
    expect(banners(after.root)).toEqual(["This is second."]);
  });

  it("stays off a page its rule doesn't name, where a guide in the middle of its steps carries on, and is back at its step on its own page", async () => {
    const store = memory(
      JSON.stringify({
        at: { flow: "tour", step: "more" },
        beside: [{ flow: "news", step: "second" }],
        ended: [],
      }),
    );
    const page = await openAppAt("/customers");
    const flows = [
      flowOf("tour", [welcome, { ...welcome, id: "more" }], [onRoute("/invoices")]),
      beside("news", [banner("first"), banner("second")], [onRoute("/invoices")]),
    ];
    const { root, player } = playOn(page, flows, { store });

    expect(drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "tour", step: "more" });
    expect(player.beside).toEqual([]);

    routeTo(page, "/invoices");
    await expect.poll(() => banners(root)).toEqual(["This is second."]);
  });

  it("keeps no list of places in the tab while nothing plays beside the guide, and none once the last has ended", async () => {
    const page = await openApp();
    const store = memory();
    const tour = flowOf("tour", [tooltipOn(page, "new")]);
    const { root } = playOn(page, [tour, beside("news", [banner("news")])], { store });
    expect(store.kept()).toEqual({
      at: { flow: "tour", step: "new" },
      beside: [{ flow: "news", step: "news" }],
      ended: [],
    });

    press(root, ".banner", "close");

    expect(store.kept()).toEqual({ at: { flow: "tour", step: "new" }, ended: ["news"] });
  });

  it("starts from its first step where the step kept for it has left the flow", async () => {
    const store = memory(JSON.stringify({ beside: [{ flow: "news", step: "gone" }], ended: [] }));
    const page = await openApp();
    const { root } = playOn(page, [beside("news", [banner("first"), banner("second")])], { store });

    expect(banners(root)).toEqual(["This is first."]);
  });

  it("leaves alone a place kept for a flow it is no longer given, and one for a flow that now takes its turn", async () => {
    const store = memory(
      JSON.stringify({
        beside: [
          { flow: "gone", step: "x" },
          { flow: "tour", step: "invite" },
        ],
        ended: [],
      }),
    );
    const page = await openApp();
    const tour = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const { player } = playOn(page, [tour], { store });
    await reported(page);

    // The guide starts as a guide does, from its first step.
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(player.beside).toEqual([]);
  });

  it("isn't carried on with where another tab ended it since", async () => {
    const store = memory(JSON.stringify({ beside: [{ flow: "news", step: "news" }], ended: [] }));
    const page = await openApp();
    const { root } = playOn(page, [beside("news", [banner("news")])], {
      store,
      ended: memory('{"dismissed":["news"]}'),
    });

    expect(drawn(root)).toEqual([]);
  });
});

describe("a hotspot", () => {
  it("hides while its element is off the page and comes back with it, and the engine's word on it is told by its own place", async () => {
    const page = await openApp();
    const heard: Place[] = [];
    const { root } = playOn(page, [hotspot(page, "export")], {
      onOutcome: (at) => heard.push(at),
    });
    await expect.poll(() => drawn(root)).toEqual(["beacon"]);
    const gone = the(page, "export");
    const home = gone.parentElement;

    gone.remove();
    await expect.poll(() => drawn(root)).toEqual([]);
    home?.append(gone);
    await expect.poll(() => drawn(root)).toEqual(["beacon"]);

    expect(heard.length).toBeGreaterThan(0);
    expect(new Set(heard.map(({ flow, step }) => `${flow} ${step}`))).toEqual(
      new Set(["tip-export export"]),
    );
  });

  it("is looked for again under the user's name when the app says who they are, as a guide's step is", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [hotspot(page, "export")]);
    await expect.poll(() => drawn(root)).toEqual(["beacon"]);
    const marker = root.querySelector("button.beacon");

    player.identify({ name: "Dana Whitfield" });
    await expect.poll(() => drawn(root)).toEqual(["beacon"]);

    expect(root.querySelector("button.beacon")).not.toBe(marker);
  });
});

describe("a banner as a step of a guide", () => {
  it("takes the guide's turn like any step: one at a time, Next moves on, and Done on the last completes the guide", async () => {
    const page = await openApp();
    const ended = memory();
    const tour = flowOf("tour", [banner("first"), tooltipOn(page, "new"), banner("last")]);
    const { root, player, seen } = playOn(page, [tour, flowOf("second", [welcome])], { ended });
    expect(banners(root)).toEqual(["This is first."]);
    expect(root.querySelector(".banner button.next")?.textContent).toBe("Next");
    // The second guide waits its turn.
    expect(drawn(root)).toEqual(["banners"]);

    press(root, ".banner", "next");
    await reported(page);
    expect(drawn(root)).toEqual(["tooltip"]);
    press(root, ".tooltip", "next");
    expect(root.querySelector(".banner button.next")?.textContent).toBe("Done");
    press(root, ".banner", "next");

    expect(drawn(root)).toEqual([]);
    expect(seen).toEqual(["first", "new", "last", undefined]);
    expect(player.beside).toEqual([]);
    expect(ended.kept()).toEqual({ completed: ["tour"], dismissed: [] });
  });

  it("takes keyboard focus when it is reached with a button of the step before, and not when the guide starts on it", async () => {
    const page = await openApp();
    const { root } = playOn(page, [flowOf("tour", [banner("first"), banner("second")])]);
    expect(root.activeElement).toBeNull();

    const next = root.querySelector<HTMLButtonElement>(".banner button.next");
    next?.focus();
    next?.click();

    expect(root.activeElement).toBe(root.querySelector(".banner"));
    expect(banners(root)).toEqual(["This is second."]);
  });

  it("ends its guide with its cross, and with Escape while keyboard focus is in it", async () => {
    const page = await openApp();
    const ended = memory();
    const { root } = playOn(page, [flowOf("tour", [banner("first"), banner("second")])], { ended });

    root
      .querySelector(".banner button.next")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
      );

    expect(drawn(root)).toEqual([]);
    expect(ended.kept()).toEqual({ completed: [], dismissed: ["tour"] });
  });
});

describe("what is left running", () => {
  it("is nothing once every flow has ended, the guide and the ones beside it", async () => {
    const page = await openApp();
    const left = running(page);
    const tour = flowOf("tour", [tooltipOn(page, "new")]);
    const { root } = playOn(page, [
      tour,
      hotspot(page, "export"),
      beside("news", [banner("news")]),
    ]);
    await reported(page);
    expect(left().observers).toBeGreaterThan(0);

    press(root, ".banner", "close");
    press(root, ".tooltip", "close");
    openHint(root);
    press(root, ".hint", "close");

    expect(drawn(root)).toEqual([]);
    expect(left()).toEqual(nothing);
  });

  it("is nothing once the player is stopped, and nothing is drawn", async () => {
    const page = await openAppAt("/");
    const left = running(page);
    const tour = flowOf("tour", [tooltipOn(page, "new")]);
    const waiting = beside("later", [banner("later")], [onRoute("/settings")]);
    const flows = [tour, hotspot(page, "export"), beside("news", [banner("news")]), waiting];
    const { root, player } = playOn(page, flows);
    await reported(page);

    player.stop();

    expect(drawn(root)).toEqual([]);
    expect(player.at).toBeUndefined();
    expect(player.beside).toEqual([]);
    expect(player.heldBack).toEqual([]);
    expect(left()).toEqual(nothing);
    // And nothing starts when the page's address changes after that.
    routeTo(page, "/settings");
    await reported(page);
    expect(drawn(root)).toEqual([]);
  });

  it("is no watch on the page's address once no flow could still start: a banner that plays reads nothing of the page", async () => {
    const page = await openAppAt("/");
    const left = running(page);
    playOn(page, [beside("news", [banner("news")])]);

    expect(left()).toEqual(nothing);
  });

  it("is one watch on the page's address for a flow beside the guide with a rule on its page, while it waits, while it shows, and not once it has ended", async () => {
    const page = await openAppAt("/");
    const left = running(page);
    const waiting = beside("later", [banner("later")], [onRoute("/settings")]);
    const { root } = playOn(page, [flowOf("tour", [welcome]), waiting]);
    expect(left().observers).toBe(1);

    routeTo(page, "/settings");
    await expect.poll(() => banners(root)).toEqual(["This is later."]);
    // Still read: the banner goes when its user leaves the settings.
    expect(left().observers).toBe(1);

    press(root, ".banner", "close");
    expect(left().observers).toBe(0);
  });
});

describe("a runtime that plays no flow it doesn't know", () => {
  it("refuses a flow that shares the screen in a way it has never heard of, and plays the rest", async () => {
    const page = await openApp();
    const later = { ...beside("launcher", [banner("launcher")]), plays: "on_demand" };
    const { root, player } = playOn(page, [later, beside("news", [banner("news")])]);

    expect(banners(root)).toEqual(["This is news."]);
    expect(player.beside).toEqual(places(["news", "news"]));
  });
});
