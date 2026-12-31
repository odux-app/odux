import type { BannerStep, ChecklistStep, Flow, Step, TargetingRule } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import {
  beaconOn,
  button,
  drawn,
  flowOf,
  memory,
  openApp,
  playOn,
  the,
  theTooltip,
  tooltipOn,
  welcome,
} from "../../test/guide.ts";
import type { Page } from "../../test/page.ts";
import { reported } from "../../test/step.ts";

// A player given its page's flows again, as the API has them now: an author
// published a flow, changed one or took one down while the page was open
// (`update` in player.ts). Each test plays some flows on a page of a small
// app, gives the player another list, and reads what is on screen and what
// is kept.

/**
 * A list as the API sends it the next time: flows that are the same letter
 * for letter, and none of them the object the player was given before.
 */
const sentAgain = <T>(flows: T): T => JSON.parse(JSON.stringify(flows)) as T;

/** A flow that plays alongside the others. */
const beside = (id: string, steps: readonly Step[]): Flow => ({
  ...flowOf(id, steps),
  schemaVersion: 3,
  plays: "alongside",
});

const banner = (id: string, body: string): BannerStep => ({ type: "banner", id, body });

/** A guide of two steps on the page's toolbar. */
const tourOf = (page: Page): Flow =>
  flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "export")]);

/** The same guide with its second step's words changed. */
const rewordedTourOf = (page: Page): Flow =>
  flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "export", { body: "Export as CSV." })]);

/** A checklist of these guides, by id and by what its line says. */
const checklistOf = (items: readonly (readonly [flowId: string, label: string])[]): Flow => {
  const list: ChecklistStep = {
    type: "checklist",
    id: "list",
    title: "Set up Pennywell",
    items: items.map(([flowId, label]) => ({ flowId, label })),
  };
  return { ...flowOf("setup", [list]), schemaVersion: 6, plays: "alongside" };
};

const forPlan = (plan: string): TargetingRule => ({
  type: "user_attribute",
  attribute: "plan",
  operator: "equals",
  value: plan,
});

/** The words of each banner on screen, in order. */
const banners = (root: ShadowRoot): (string | null)[] =>
  Array.from(root.querySelectorAll(".banner .body"), (body) => body.textContent);

/** The checklist's lines as drawn. */
const lines = (root: ShadowRoot): (string | null)[] =>
  Array.from(root.querySelectorAll(".line .label"), (label) => label.textContent);

describe("a flow published while the page is open", () => {
  it("starts where no guide is playing", async () => {
    const page = await openApp();
    const { player, root, seen } = playOn(page, []);
    expect(player.at).toBeUndefined();

    player.update([flowOf("hello", [welcome])]);

    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
    expect(drawn(root)).toEqual(["modal"]);
    expect(seen).toEqual(["welcome"]);
  });

  it("waits its turn where a guide is playing, and that guide stays as it is drawn", async () => {
    const page = await openApp();
    const tour = tourOf(page);
    const { player, root, seen } = playOn(page, [tour]);
    await reported(page);
    const tooltip = theTooltip(root);

    player.update(sentAgain([tour, flowOf("hello", [welcome])]));
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "new" });
    // The very element: nothing took it off the page and drew it again.
    expect(theTooltip(root)).toBe(tooltip);
    expect(seen).toEqual(["new"]);
  });

  it("takes the turn ahead of a guide that hasn't started, where it comes before it in the list", async () => {
    const page = await openApp();
    const pro = flowOf("pro-tour", [welcome], [forPlan("pro")]);
    const { player } = playOn(page, [pro], { user: { plan: "free" } });
    expect(player.at).toBeUndefined();

    player.update([flowOf("hello", [welcome]), pro]);

    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
  });

  it("doesn't start on the page where a guide has just ended, as no other does", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [flowOf("hello", [welcome])]);
    button(root, "next").click();
    expect(player.at).toBeUndefined();

    player.update(sentAgain([flowOf("hello", [welcome]), flowOf("next-up", [welcome])]));

    expect(player.at).toBeUndefined();
    expect(drawn(root)).toEqual([]);
  });

  it("tells the caller of no guide where none was playing and it plays beside one", async () => {
    const page = await openApp();
    const { player, root, seen } = playOn(page, []);

    player.update([beside("news", [banner("news", "Card payments are here.")])]);
    await reported(page);

    expect(banners(root)).toEqual(["Card payments are here."]);
    // No guide went, so none is said to have.
    expect(seen).toEqual([]);
  });

  it("shows beside the guide that is playing, where it plays alongside", async () => {
    const page = await openApp();
    const tour = tourOf(page);
    const { player, root } = playOn(page, [tour]);
    await reported(page);
    const tooltip = theTooltip(root);

    player.update([tour, beside("news", [banner("news", "Card payments are here.")])]);
    await reported(page);

    expect(banners(root)).toEqual(["Card payments are here."]);
    expect(player.beside).toEqual([{ flow: "news", step: "news" }]);
    expect(theTooltip(root)).toBe(tooltip);
  });

  it("is held to its rules as any flow is, and says which rule keeps it back", async () => {
    const page = await openApp();
    const { player } = playOn(page, [], { user: { plan: "free" } });

    player.update([flowOf("pro-tour", [welcome], [forPlan("pro")])]);

    expect(player.at).toBeUndefined();
    expect(player.heldBack).toMatchObject([{ flow: "pro-tour", index: 0, rule: forPlan("pro") }]);

    player.identify({ plan: "pro" });

    expect(player.at).toEqual({ flow: "pro-tour", step: "welcome" });
  });

  it("is left out where this runtime can't play it, and the others are taken", async () => {
    const page = await openApp();
    const { player } = playOn(page, []);

    player.update([
      { ...flowOf("from-a-newer-odux", [welcome]), schemaVersion: 99 },
      "not a flow",
      null,
      flowOf("hello", [welcome]),
    ]);

    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
    expect(player.heldBack).toEqual([]);
  });
});

describe("a flow changed while the page is open", () => {
  it("is drawn again with its new words, at the step its user is on", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [tourOf(page)]);
    await reported(page);
    button(root, "next").click();
    await reported(page);
    expect(theTooltip(root).textContent).toContain("This is export.");

    player.update([rewordedTourOf(page)]);
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(theTooltip(root).textContent).toContain("Export as CSV.");
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);
  });

  it("is drawn as it was at first where its author puts it back: a change rolled back", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [tourOf(page)]);
    await reported(page);
    button(root, "next").click();
    await reported(page);
    player.update([rewordedTourOf(page)]);
    await reported(page);
    expect(theTooltip(root).textContent).toContain("Export as CSV.");

    player.update([tourOf(page)]);
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(theTooltip(root).textContent).toContain("This is export.");
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);
  });

  it("is drawn again once: given a second time as it now is, it stays as it is drawn", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [tourOf(page)]);
    await reported(page);
    player.update([rewordedTourOf(page)]);
    await reported(page);
    const tooltip = theTooltip(root);

    player.update([rewordedTourOf(page)]);
    await reported(page);

    // The very element: the flow is compared with what it was last given as, not with the first.
    expect(theTooltip(root)).toBe(tooltip);
  });

  it("carries on from its first step where the step its user was on has left it", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [tourOf(page)]);
    await reported(page);
    button(root, "next").click();
    await reported(page);

    player.update([flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")])]);
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(theTooltip(root).textContent).toContain("This is new.");
  });

  it("keeps its place in the tab: the step it was at, under the flow's id", async () => {
    const page = await openApp();
    const store = memory();
    const { player, root } = playOn(page, [tourOf(page)], { store });
    await reported(page);
    button(root, "next").click();

    player.update([rewordedTourOf(page)]);

    expect(store.kept()).toMatchObject({ at: { flow: "tour", step: "export" } });
  });

  it("plays on for its user though its new rules are for another: a guide that started plays to its end", async () => {
    const page = await openApp();
    const { player } = playOn(page, [flowOf("hello", [welcome])], { user: { plan: "free" } });

    player.update([flowOf("hello", [welcome], [forPlan("pro")])]);

    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
  });

  it("is the only thing drawn again: a hotspot beside it stays as it is drawn", async () => {
    const page = await openApp();
    const tip = beside("tip", [beaconOn(page, "invite")]);
    const { player, root } = playOn(page, [tourOf(page), tip]);
    await reported(page);
    const marker = button(root, "beacon");

    player.update(sentAgain([rewordedTourOf(page), tip]));
    await reported(page);

    expect(button(root, "beacon")).toBe(marker);
    expect(player.beside).toEqual([{ flow: "tip", step: "invite" }]);
  });

  it("leaves the guide as drawn where it is a banner beside it that changed", async () => {
    const page = await openApp();
    const tour = tourOf(page);
    const { player, root } = playOn(page, [
      tour,
      beside("news", [banner("news", "Card payments are here.")]),
    ]);
    await reported(page);
    const tooltip = theTooltip(root);

    player.update(
      sentAgain([tour, beside("news", [banner("news", "Card payments, now in euros too.")])]),
    );
    await reported(page);

    expect(banners(root)).toEqual(["Card payments, now in euros too."]);
    expect(theTooltip(root)).toBe(tooltip);
  });

  it("takes keyboard focus back to its step where that step had it", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [tourOf(page)]);
    await reported(page);
    button(root, "next").focus();
    expect(root.activeElement).toBe(button(root, "next"));

    player.update([
      flowOf("tour", [tooltipOn(page, "new", { body: "Start here." }), tooltipOn(page, "export")]),
    ]);
    await reported(page);

    expect(theTooltip(root).textContent).toContain("Start here.");
    expect(root.activeElement).not.toBeNull();
    expect(theTooltip(root).contains(root.activeElement)).toBe(true);
  });

  it("leaves keyboard focus where its user has it, on the page", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [tourOf(page)]);
    await reported(page);
    the(page, "invite").focus();

    player.update([
      flowOf("tour", [tooltipOn(page, "new", { body: "Start here." }), tooltipOn(page, "export")]),
    ]);
    await reported(page);

    expect(page.document.activeElement).toBe(the(page, "invite"));
    expect(root.activeElement).toBeNull();
  });

  it("leaves keyboard focus in a banner that stays, where it is the guide that changed", async () => {
    const page = await openApp();
    const news = beside("news", [banner("news", "Card payments are here.")]);
    const { player, root } = playOn(page, [tourOf(page), news]);
    await reported(page);
    const close = root.querySelector<HTMLButtonElement>(".banner button.close");
    close?.focus();

    player.update(sentAgain([rewordedTourOf(page), news]));
    await reported(page);

    expect(root.activeElement).toBe(close);
  });

  // Both drawn again in one go: keyboard focus goes back to the one that had it, and to no other first.
  it("takes keyboard focus back to the banner that had it, where the guide was changed with it", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [
      tourOf(page),
      beside("news", [banner("news", "Card payments are here.")]),
    ]);
    await reported(page);
    root.querySelector<HTMLButtonElement>(".banner button.close")?.focus();
    const took: (EventTarget | null)[] = [];
    root.addEventListener("focusin", (event) => took.push(event.target));

    player.update([
      rewordedTourOf(page),
      beside("news", [banner("news", "Card payments, now in euros too.")]),
    ]);
    await reported(page);

    expect(root.activeElement?.closest(".banner")).not.toBeNull();
    expect(took).toHaveLength(1);
    expect((took[0] as Element).closest(".banner")).not.toBeNull();
  });

  it("takes keyboard focus back to the guide's step that had it, where a banner was changed with it", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [
      tourOf(page),
      beside("news", [banner("news", "Card payments are here.")]),
    ]);
    await reported(page);
    button(root, "next").focus();

    player.update([
      flowOf("tour", [tooltipOn(page, "new", { body: "Start here." }), tooltipOn(page, "export")]),
      beside("news", [banner("news", "Card payments, now in euros too.")]),
    ]);
    await reported(page);

    expect(banners(root)).toEqual(["Card payments, now in euros too."]);
    expect(theTooltip(root).contains(root.activeElement)).toBe(true);
  });

  it("moves to beside the guide where its author now has it play alongside, and the turn is free", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [
      flowOf("news", [banner("news", "Card payments are here.")]),
    ]);
    expect(player.at).toEqual({ flow: "news", step: "news" });

    player.update([
      beside("news", [banner("news", "Card payments are here.")]),
      flowOf("hello", [welcome]),
    ]);

    expect(player.beside).toEqual([{ flow: "news", step: "news" }]);
    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
    expect(banners(root)).toEqual(["Card payments are here."]);
  });
});

describe("a flow taken down while the page is open", () => {
  it("is taken off the page, and the caller is told no guide is on screen", async () => {
    const page = await openApp();
    const { player, root, seen } = playOn(page, [tourOf(page)]);
    await reported(page);

    player.update([]);

    expect(player.at).toBeUndefined();
    expect(drawn(root)).toEqual([]);
    expect(seen).toEqual(["new", undefined]);
  });

  it("isn't ended for its user: nothing is kept of it as completed or dismissed", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const { player } = playOn(page, [tourOf(page)], { store, ended });
    await reported(page);

    player.update([]);

    expect(ended.kept()).toBeUndefined();
    expect(store.kept()).toMatchObject({ ended: [] });
  });

  it("gives its turn to the next guide that is due, which the caller is told of alone", async () => {
    const page = await openApp();
    const hello = flowOf("hello", [welcome]);
    const { player, root, seen } = playOn(page, [tourOf(page), hello]);
    await reported(page);

    player.update(sentAgain([hello]));

    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
    expect(drawn(root)).toEqual(["modal"]);
    expect(seen).toEqual(["new", "welcome"]);
  });

  it("carries on from the step its user was on where it is published again", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [tourOf(page)]);
    await reported(page);
    button(root, "next").click();

    player.update([]);
    player.update([tourOf(page)]);
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(theTooltip(root).textContent).toContain("This is export.");
  });

  it("goes where it plays beside the guide, and the guide stays as it is drawn", async () => {
    const page = await openApp();
    const tour = tourOf(page);
    const { player, root } = playOn(page, [
      tour,
      beside("news", [banner("news", "Card payments are here.")]),
    ]);
    await reported(page);
    const tooltip = theTooltip(root);

    player.update(sentAgain([tour]));
    await reported(page);

    expect(banners(root)).toEqual([]);
    expect(player.beside).toEqual([]);
    expect(theTooltip(root)).toBe(tooltip);
  });

  it("goes where a later list has it in a form this runtime can't play", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, [flowOf("hello", [welcome])]);

    player.update([{ ...flowOf("hello", [welcome]), schemaVersion: 99 }]);

    expect(player.at).toBeUndefined();
    expect(drawn(root)).toEqual([]);
  });

  it("no longer holds anything back, nor is said to be held back", async () => {
    const page = await openApp();
    const { player } = playOn(page, [flowOf("pro-tour", [welcome], [forPlan("pro")])], {
      user: { plan: "free" },
    });
    expect(player.heldBack).toHaveLength(1);

    player.update([]);
    player.identify({ plan: "pro" });

    expect(player.heldBack).toEqual([]);
    expect(player.at).toBeUndefined();
  });
});

describe("the same flows given again", () => {
  it("change nothing on screen: every step is the element it was", async () => {
    const page = await openApp();
    const flows = [
      tourOf(page),
      beside("tip", [beaconOn(page, "invite")]),
      beside("news", [banner("news", "Card payments are here.")]),
    ];
    const { player, root, seen } = playOn(page, flows);
    await reported(page);
    const before = Array.from(root.children);

    player.update(sentAgain(flows));
    player.update(sentAgain(flows));
    await reported(page);

    expect(Array.from(root.children)).toEqual(before);
    expect(Array.from(root.children).every((element, at) => element === before[at])).toBe(true);
    expect(seen).toEqual(["new"]);
  });

  it("leave a checklist's open list open", async () => {
    const page = await openApp();
    const flows = [checklistOf([["tour", "Take the tour"]]), tourOf(page)];
    const { player, root } = playOn(page, flows);
    await reported(page);
    root.querySelector<HTMLButtonElement>(".launcher")?.click();
    expect(root.querySelector(".launcher")?.getAttribute("aria-expanded")).toBe("true");

    player.update(sentAgain(flows));

    expect(root.querySelector(".launcher")?.getAttribute("aria-expanded")).toBe("true");
    expect(lines(root)).toEqual(["Take the tour"]);
  });

  it("in another order change nothing on screen, and the order is the new one for what starts next", async () => {
    const page = await openApp();
    const first = flowOf("first", [welcome], [forPlan("pro")]);
    const second = flowOf("second", [welcome], [forPlan("pro")]);
    const { player } = playOn(page, [first, second], { user: { plan: "free" } });

    player.update(sentAgain([second, first]));
    player.identify({ plan: "pro" });

    expect(player.at).toEqual({ flow: "second", step: "welcome" });
  });
});

describe("a checklist while the page is open", () => {
  it("loses the line of a guide that was taken down, and counts without it", async () => {
    const page = await openApp();
    const list = checklistOf([
      ["tour", "Take the tour"],
      ["hello", "Say hello"],
    ]);
    const hello = { ...flowOf("hello", [welcome]), schemaVersion: 6, plays: "on_request" as const };
    const { player, root } = playOn(page, [list, tourOf(page), hello]);
    await reported(page);
    root.querySelector<HTMLButtonElement>(".launcher")?.click();
    expect(lines(root)).toEqual(["Take the tour", "Say hello"]);

    player.update(sentAgain([list, tourOf(page)]));

    expect(lines(root)).toEqual(["Take the tour"]);
    expect(root.querySelector(".launcher .count")?.textContent).toBe("0/1");
  });

  it("gains the line of a guide that was published, which a pick then starts", async () => {
    const page = await openApp();
    const list = checklistOf([
      ["tour", "Take the tour"],
      ["hello", "Say hello"],
    ]);
    const hello = { ...flowOf("hello", [welcome]), schemaVersion: 6, plays: "on_request" as const };
    const { player, root } = playOn(page, [list]);
    root.querySelector<HTMLButtonElement>(".launcher")?.click();
    expect(lines(root)).toEqual([]);

    player.update(sentAgain([list, hello]));
    root.querySelector<HTMLButtonElement>(".launcher")?.click();
    expect(lines(root)).toEqual(["Say hello"]);
    root.querySelector<HTMLButtonElement>("button.line")?.click();

    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
  });

  it("goes on with a guide its user picked from it, though that guide was changed since", async () => {
    const page = await openApp();
    const list = checklistOf([["hello", "Say hello"]]);
    const hello = { ...flowOf("hello", [welcome]), schemaVersion: 6, plays: "on_request" as const };
    const store = memory();
    const { player, root } = playOn(page, [list, hello], { store });
    root.querySelector<HTMLButtonElement>(".launcher")?.click();
    root.querySelector<HTMLButtonElement>("button.line")?.click();
    expect(player.at).toEqual({ flow: "hello", step: "welcome" });

    player.update(sentAgain([list, { ...hello, steps: [{ ...welcome, body: "Hello again." }] }]));

    // Asked for, so it plays on though nothing starts it by itself.
    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
    expect(root.textContent).toContain("Hello again.");
    expect(store.kept()).toMatchObject({ asked: "hello" });
  });
});

describe("a player that was stopped", () => {
  it("takes no flows and draws nothing", async () => {
    const page = await openApp();
    const { player, root } = playOn(page, []);
    player.stop();

    player.update([flowOf("hello", [welcome])]);

    expect(player.at).toBeUndefined();
    expect(drawn(root)).toEqual([]);
  });
});
