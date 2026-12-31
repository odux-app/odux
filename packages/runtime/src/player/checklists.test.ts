import type { ChecklistStep, Flow, TargetingRule } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { server, userEvent } from "vitest/browser";
import {
  appHome,
  beaconOn,
  flowOf,
  memory,
  openApp,
  openAppAt,
  playOn,
  routeTo,
  theTooltip,
  tooltipOn,
  welcome,
} from "../../test/guide.ts";
import type { Page } from "../../test/page.ts";
import { reported } from "../../test/step.ts";
import { endedKey } from "../progress/ended.ts";

// A checklist among a page's flows: a list of the page's guides, each ticked
// once its user has done it. Each test opens a page of a small app, plays a
// checklist with the guides it lists, then does what a user does and reads
// what is on screen and what is kept. A checklist drawn on its own is in
// checklist.test.ts.

/** A checklist of these guides, by id and by what its line says, in a flow of its own. */
const checklistOf = (
  items: readonly (readonly [flowId: string, label: string])[],
  targeting: readonly TargetingRule[] = [],
  more: Partial<Flow> = {},
): Flow => {
  const list: ChecklistStep = {
    type: "checklist",
    id: "list",
    title: "Set up Pennywell",
    items: items.map(([flowId, label]) => ({ flowId, label })),
  };
  return {
    ...flowOf("setup", [list], targeting),
    schemaVersion: 6,
    plays: "alongside",
    ...more,
  };
};

/** A guide that starts only when its user asks for it. */
const onRequest = (flow: Flow): Flow => ({ ...flow, schemaVersion: 6, plays: "on_request" });

/** A guide of two steps that starts by itself, and one of one step that starts when asked for. */
const tourOf = (page: Page): Flow =>
  flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "export")]);
const inviteOf = (page: Page): Flow => onRequest(flowOf("invite", [tooltipOn(page, "invite")]));

/** The checklist of both. */
const both = checklistOf([
  ["tour", "Take the tour"],
  ["invite", "Invite a teammate"],
]);

/** A route rule for one of the app's addresses, below where the tests serve it. */
const onRoute = (pattern: string): TargetingRule => ({ type: "route", pattern: appHome + pattern });

/** The list's lines as drawn, each with whether it is ticked. */
const lines = (root: ShadowRoot): string[] =>
  Array.from(
    root.querySelectorAll(".line"),
    (line) => `${line.classList.contains("done") ? "[x]" : "[ ]"} ${line.textContent}`,
  );

/** What the checklist's button says of how far along it is, or undefined with no checklist on screen. */
const count = (root: ShadowRoot): string | undefined =>
  root.querySelector(".launcher .count")?.textContent ?? undefined;

/** The line that says this, or a failed test. */
function line(root: ShadowRoot, label: string): HTMLElement {
  const found = Array.from(root.querySelectorAll<HTMLElement>(".line")).find(
    (each) => each.textContent === label,
  );
  if (!found) throw new Error(`The list has no line "${label}".`);
  return found;
}

/** Picks a line of the list, as a click on it does. */
function pick(root: ShadowRoot, label: string): void {
  line(root, label).click();
}

/** A button of one of the things on screen, or a failed test. */
function press(root: ShadowRoot, of: string, name: "next" | "close"): void {
  const found = root.querySelector<HTMLButtonElement>(`${of} button.${name}`);
  if (!found) throw new Error(`Nothing on screen matches ${of} with a ${name} button.`);
  found.click();
}

/** The key that moves keyboard focus to the next control, which in Safari is Option with Tab. */
const toNext = server.browser === "webkit" ? "{Alt>}{Tab}{/Alt}" : "{Tab}";

describe("a checklist among a page's flows", () => {
  it("shows beside a guide that is playing, with a line for each of its guides and none ticked", async () => {
    const page = await openApp();
    const { root, player, seen } = playOn(page, [both, tourOf(page), inviteOf(page)]);
    await reported(page);

    expect(lines(root)).toEqual(["[ ] Take the tour", "[ ] Invite a teammate"]);
    expect(count(root)).toBe("0/2");
    // The guide given after it started all the same, and is all its caller hears of.
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(player.beside).toEqual([{ flow: "setup", step: "list" }]);
    expect(seen).toEqual(["new"]);
  });

  it.each([
    { case: "says nothing of how it plays", plays: undefined },
    { case: "says it takes its turn", plays: "in_turn" as const },
    { case: "says it plays only when asked for", plays: "on_request" as const },
  ])("plays beside the others though its flow $case", async ({ plays }) => {
    const page = await openApp();
    const { plays: said, ...bare } = both;
    expect(said).toBe("alongside");
    const checklist: Flow = plays === undefined ? bare : { ...bare, plays };
    const { root, player } = playOn(page, [checklist, tourOf(page)]);
    await reported(page);

    expect(count(root)).toBe("0/1");
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(player.beside).toEqual([{ flow: "setup", step: "list" }]);
  });

  it("leaves out an item whose guide the page doesn't have: one it wasn't sent, and a flow that is no guide", async () => {
    const page = await openApp();
    const hotspot: Flow = {
      ...flowOf("tip", [beaconOn(page, "export")]),
      schemaVersion: 3,
      plays: "alongside",
    };
    const checklist = checklistOf([
      ["tour", "Take the tour"],
      ["billing", "Set up billing"],
      ["tip", "Read the tip"],
      ["setup", "Finish this list"],
    ]);
    const { root } = playOn(page, [checklist, tourOf(page), hotspot]);
    await reported(page);

    expect(lines(root)).toEqual(["[ ] Take the tour"]);
    expect(count(root)).toBe("0/1");
  });

  it("keeps a ticked item whose guide the page no longer has, as words that start nothing", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["billing"], dismissed: [] }));
    const checklist = checklistOf([
      ["tour", "Take the tour"],
      ["billing", "Set up billing"],
    ]);
    const { root } = playOn(page, [checklist, tourOf(page)], { ended });
    await reported(page);

    expect(lines(root)).toEqual(["[ ] Take the tour", "[x] Set up billing"]);
    expect(line(root, "Set up billing").localName).toBe("div");
    expect(line(root, "Take the tour").localName).toBe("button");
  });

  it("draws nothing while the page has none of its guides, and stays a flow of the page", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [checklistOf([["billing", "Set up billing"]])]);

    expect(root.childElementCount).toBe(0);
    expect(player.beside).toEqual([{ flow: "setup", step: "list" }]);
  });

  it("is never shown to a user outside its rules, and the player says which rule", async () => {
    const page = await openApp();
    const owners: TargetingRule = {
      type: "user_attribute",
      attribute: "role",
      operator: "equals",
      value: "owner",
    };
    const flows = [checklistOf([["invite", "Invite a teammate"]], [owners]), inviteOf(page)];
    const { root, player } = playOn(page, flows, { user: { role: "member" } });

    expect(count(root)).toBeUndefined();
    expect(root.childElementCount).toBe(0);
    expect(player.heldBack).toEqual([{ flow: "setup", index: 0, rule: owners }]);

    // The same page for an owner.
    player.identify({ role: "owner" });
    expect(count(root)).toBe("0/1");
    expect(player.heldBack).toEqual([]);
  });

  it("shows on the pages its rules name and on no other, and is back with its ticks", async () => {
    const page = await openAppAt("/invoices");
    const flows = [
      checklistOf([["invite", "Invite a teammate"]], [onRoute("/invoices")]),
      inviteOf(page),
    ];
    const { root } = playOn(page, flows);
    pick(root, "Invite a teammate");
    await reported(page);
    press(root, ".tooltip", "next");
    expect(lines(root)).toEqual(["[x] Invite a teammate"]);

    routeTo(page, "/customers");
    await expect.poll(() => count(root)).toBeUndefined();

    routeTo(page, "/invoices");
    await expect.poll(() => count(root)).toBe("1/1");
    expect(lines(root)).toEqual(["[x] Invite a teammate"]);
  });

  it("calls a ticked line's tick by the caller's word for it", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["invite"], dismissed: [] }));
    const { root } = playOn(page, [both, inviteOf(page)], {
      ended,
      labels: { completed: "Erledigt" },
    });

    expect(line(root, "Invite a teammate").querySelector("svg")?.getAttribute("aria-label")).toBe(
      "Erledigt",
    );
  });

  it("is drawn in its flow's own look", async () => {
    const page = await openApp();
    const theme = { colors: { background: "#0f172a", ink: "#f8fafc" } };
    const { root } = playOn(page, [{ ...both, theme }, inviteOf(page)]);

    const button = root.querySelector(".launcher");
    if (!button) throw new Error("No checklist is on screen.");
    expect(page.window.getComputedStyle(button).backgroundColor).toBe("rgb(15, 23, 42)");
    expect(page.window.getComputedStyle(button).color).toBe("rgb(248, 250, 252)");
  });

  it("is taken off the page when the player stops", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [both, inviteOf(page)]);
    expect(count(root)).toBe("0/1");

    player.stop();

    expect(root.childElementCount).toBe(0);
  });
});

describe("picking an item", () => {
  it("starts its guide at its first step, and the caller hears of the step", async () => {
    const page = await openApp();
    const { root, player, seen } = playOn(page, [both, inviteOf(page)]);
    expect(player.at).toBeUndefined();

    pick(root, "Invite a teammate");
    await reported(page);

    expect(player.at).toEqual({ flow: "invite", step: "invite" });
    expect(theTooltip(root).textContent).toContain("This is invite.");
    expect(seen).toEqual(["invite"]);
  });

  it("starts a guide whose rules don't hold on this page", async () => {
    const page = await openAppAt("/invoices");
    const elsewhere = flowOf("customers", [tooltipOn(page, "customers")], [onRoute("/customers")]);
    const { root, player } = playOn(page, [
      checklistOf([["customers", "See your customers"]]),
      elsewhere,
    ]);
    await reported(page);
    expect(player.at).toBeUndefined();

    pick(root, "See your customers");
    await reported(page);

    expect(player.at).toEqual({ flow: "customers", step: "customers" });
  });

  it("starts again, from its first step, a guide its user dismissed", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [both, tourOf(page)]);
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);
    expect(player.at).toEqual({ flow: "tour", step: "export" });
    press(root, ".tooltip", "close");
    expect(player.at).toBeUndefined();

    pick(root, "Take the tour");
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "new" });
  });

  it("starts again a guide its user completed, and the item stays ticked whatever they do with it", async () => {
    const page = await openApp();
    const ended = memory();
    const { root, player } = playOn(page, [both, inviteOf(page)], { ended });
    pick(root, "Invite a teammate");
    await reported(page);
    press(root, ".tooltip", "next");
    expect(lines(root)).toEqual(["[x] Invite a teammate"]);

    pick(root, "Invite a teammate");
    await reported(page);
    expect(player.at).toEqual({ flow: "invite", step: "invite" });
    press(root, ".tooltip", "close");

    expect(player.at).toBeUndefined();
    expect(lines(root)).toEqual(["[x] Invite a teammate"]);
    expect(ended.kept()).toEqual({ completed: ["invite"], dismissed: [] });
  });

  it("takes the turn of a guide on screen, which is neither completed nor dismissed and starts again on another page", async () => {
    const page = await openAppAt("/invoices");
    const ended = memory();
    const { root, player } = playOn(page, [both, tourOf(page), inviteOf(page)], { ended });
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);
    expect(player.at).toEqual({ flow: "tour", step: "export" });

    pick(root, "Invite a teammate");
    await reported(page);
    expect(player.at).toEqual({ flow: "invite", step: "invite" });
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);
    expect(ended.kept()).toBeUndefined();

    // Once it is over nothing starts on the page it ended on, as after any guide.
    press(root, ".tooltip", "next");
    await reported(page);
    expect(player.at).toBeUndefined();
    expect(lines(root)).toEqual(["[ ] Take the tour", "[x] Invite a teammate"]);

    routeTo(page, "/customers");
    await expect.poll(() => player.at).toEqual({ flow: "tour", step: "new" });
  });

  it("does nothing for the guide that is on screen: it stays at its step", async () => {
    const page = await openApp();
    const { root, player, seen } = playOn(page, [both, tourOf(page)]);
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);

    pick(root, "Take the tour");
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(seen).toEqual(["new", "export"]);
  });

  it("moves keyboard focus to the guide's first step when picked with the keyboard", async () => {
    const page = await openApp();
    const { root } = playOn(page, [both, inviteOf(page)]);
    const button = root.querySelector<HTMLElement>(".launcher");
    button?.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(line(root, "Invite a teammate"));

    await userEvent.keyboard("{Enter}");
    await reported(page);

    expect(theTooltip(root).contains(root.activeElement)).toBe(true);
  });

  it("has keyboard focus back on its button when a guide picked with the keyboard opens with a modal and the modal is closed", async () => {
    const page = await openApp();
    const hello = onRequest(flowOf("hello", [welcome]));
    const { root } = playOn(page, [checklistOf([["hello", "Say hello"]]), hello]);
    const button = root.querySelector<HTMLElement>(".launcher");
    button?.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);
    await userEvent.keyboard("{Enter}");
    const modal = root.querySelector("dialog");
    expect(modal?.contains(root.activeElement)).toBe(true);

    // The browser hands focus back to what had it before the modal opened:
    // the button, and not the line, which is hidden with its list.
    await userEvent.keyboard("{Escape}");

    expect(root.querySelector("dialog")).toBeNull();
    expect(root.activeElement).toBe(button);
  });

  it("starts a guide that opens with a modal, which takes the page until it is closed", async () => {
    const page = await openApp();
    const hello = onRequest(flowOf("hello", [welcome, tooltipOn(page, "new")]));
    const { root, player } = playOn(page, [checklistOf([["hello", "Say hello"]]), hello]);

    pick(root, "Say hello");

    expect(player.at).toEqual({ flow: "hello", step: "welcome" });
    expect(root.querySelector("dialog")?.open).toBe(true);
  });

  it("does nothing once the player has stopped", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [both, inviteOf(page)]);
    const kept = line(root, "Invite a teammate");

    player.stop();
    kept.click();
    await reported(page);

    expect(player.at).toBeUndefined();
    expect(root.childElementCount).toBe(0);
  });
});

describe("what ticks an item", () => {
  it("is its guide completed from the checklist: the item is ticked at once, and for good in the browser", async () => {
    const page = await openApp();
    const ended = memory();
    const { root } = playOn(page, [both, inviteOf(page)], { ended });
    pick(root, "Invite a teammate");
    await reported(page);

    press(root, ".tooltip", "next");

    expect(lines(root)).toEqual(["[x] Invite a teammate"]);
    expect(count(root)).toBe("1/1");
    expect(ended.kept()).toEqual({ completed: ["invite"], dismissed: [] });
  });

  it("is its guide completed when it started by itself", async () => {
    const page = await openApp();
    const { root } = playOn(page, [both, tourOf(page), inviteOf(page)]);
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);
    expect(lines(root)).toEqual(["[ ] Take the tour", "[ ] Invite a teammate"]);

    press(root, ".tooltip", "next");

    expect(lines(root)).toEqual(["[x] Take the tour", "[ ] Invite a teammate"]);
    expect(count(root)).toBe("1/2");
  });

  it("is never its guide dismissed: a guide closed half way is still to do", async () => {
    const page = await openApp();
    const ended = memory();
    const { root } = playOn(page, [both, tourOf(page)], { ended });
    await reported(page);

    press(root, ".tooltip", "close");

    expect(lines(root)).toEqual(["[ ] Take the tour"]);
    expect(ended.kept()).toEqual({ completed: [], dismissed: ["tour"] });
  });

  it("is a guide dismissed and then done to its end from the checklist: it is completed, and no longer dismissed", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const { root, player } = playOn(page, [both, tourOf(page)], { ended, store });
    await reported(page);
    press(root, ".tooltip", "close");

    pick(root, "Take the tour");
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);
    press(root, ".tooltip", "next");

    expect(lines(root)).toEqual(["[x] Take the tour"]);
    expect(ended.kept()).toEqual({ completed: ["tour"], dismissed: [] });
    // In the tab's own store it is ended once.
    expect(store.kept()).toEqual({ beside: [{ flow: "setup", step: "list" }], ended: ["tour"] });
    expect(player.at).toBeUndefined();
  });

  it("tells another flow's rule the same: a guide done from the checklist is completed, and not dismissed", async () => {
    const page = await openApp();
    const whenClosed: TargetingRule = { type: "flow_dismissal", flowId: "tour", dismissed: true };
    const nudge: Flow = {
      ...flowOf(
        "nudge",
        [{ type: "banner", id: "nudge", body: "The tour is in your checklist." }],
        [whenClosed],
      ),
      schemaVersion: 3,
      plays: "alongside",
    };
    const { root } = playOn(page, [both, tourOf(page), nudge]);
    await reported(page);
    press(root, ".tooltip", "close");
    expect(root.querySelector(".banner")).not.toBeNull();

    pick(root, "Take the tour");
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);
    press(root, ".tooltip", "next");

    expect(root.querySelector(".banner")).toBeNull();
  });

  it("survives a page load: a user back on the page finds the item ticked", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const flows = [both, inviteOf(page)];
    const first = playOn(page, flows, { ended, store });
    pick(first.root, "Invite a teammate");
    await reported(page);
    press(first.root, ".tooltip", "next");
    first.player.stop();

    // A new tab has a store of its own, and the browser's is the same.
    const again = playOn(page, flows, { ended, store: memory() });

    expect(lines(again.root)).toEqual(["[x] Invite a teammate"]);
    expect(count(again.root)).toBe("1/1");
  });

  it("survives a move to another page of the app", async () => {
    const page = await openAppAt("/invoices");
    const { root } = playOn(page, [both, inviteOf(page)]);
    pick(root, "Invite a teammate");
    await reported(page);
    press(root, ".tooltip", "next");

    routeTo(page, "/customers");
    await reported(page);

    expect(lines(root)).toEqual(["[x] Invite a teammate"]);
  });

  it("is a guide completed in another tab, once the list is next opened", async () => {
    const page = await openApp();
    const ended = memory();
    const { root } = playOn(page, [both, tourOf(page), inviteOf(page)], { ended });
    await reported(page);
    expect(count(root)).toBe("0/2");

    ended.setItem(endedKey, JSON.stringify({ completed: ["invite"], dismissed: [] }));
    root.querySelector<HTMLButtonElement>(".launcher")?.click();

    expect(count(root)).toBe("1/2");
    expect(lines(root)).toEqual(["[ ] Take the tour", "[x] Invite a teammate"]);
  });

  it("is a guide completed in another tab, once the page's address changes with no guide on screen", async () => {
    const page = await openAppAt("/invoices");
    const ended = memory();
    const elsewhere = flowOf("customers", [tooltipOn(page, "customers")], [onRoute("/nowhere")]);
    const { root } = playOn(page, [both, elsewhere, inviteOf(page)], { ended });
    expect(count(root)).toBe("0/1");

    ended.setItem(endedKey, JSON.stringify({ completed: ["invite"], dismissed: [] }));
    routeTo(page, "/customers");

    await expect.poll(() => count(root)).toBe("1/1");
  });

  it("is kept where the browser keeps nothing: ticked for as long as the page is open", async () => {
    const page = await openApp();
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error("The quota has been exceeded.");
      },
    };
    const { root } = playOn(page, [both, inviteOf(page)], { ended: refusing });
    pick(root, "Invite a teammate");
    await reported(page);

    press(root, ".tooltip", "next");

    expect(lines(root)).toEqual(["[x] Invite a teammate"]);
  });
});

describe("a guide that plays only when asked for", () => {
  it("never starts by itself though its rules all hold, and holds back no guide behind it", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [inviteOf(page), tourOf(page)]);
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "new" });
    press(root, ".tooltip", "next");
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);
    expect(player.at).toBeUndefined();
    expect(root.childElementCount).toBe(0);
  });

  it("is held back by no rule: the player says nothing of one that doesn't hold", async () => {
    const page = await openAppAt("/invoices");
    const flow = onRequest(
      flowOf("customers", [tooltipOn(page, "customers")], [onRoute("/customers")]),
    );
    const { player } = playOn(page, [flow]);

    expect(player.heldBack).toEqual([]);
    routeTo(page, "/customers");
    await reported(page);
    expect(player.at).toBeUndefined();
  });

  it("carries on after a page load at the step it was at, though its user ended it before", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const flows = [both, tourOf(page)];
    const first = playOn(page, flows, { ended, store });
    await reported(page);
    press(first.root, ".tooltip", "close");
    pick(first.root, "Take the tour");
    await reported(page);
    press(first.root, ".tooltip", "next");
    await reported(page);
    expect(store.kept()).toEqual({
      at: { flow: "tour", step: "export" },
      asked: "tour",
      beside: [{ flow: "setup", step: "list" }],
      ended: ["tour"],
    });
    first.player.stop();

    const again = playOn(page, flows, { ended, store });
    await reported(page);

    expect(again.player.at).toEqual({ flow: "tour", step: "export" });
    expect(theTooltip(again.root).textContent).toContain("This is export.");
  });

  it("is not carried on with where it wasn't asked for: a guide ended in another tab since stays ended", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const flows = [both, tourOf(page)];
    const first = playOn(page, flows, { ended, store });
    await reported(page);
    press(first.root, ".tooltip", "next");
    await reported(page);
    first.player.stop();
    ended.setItem(endedKey, JSON.stringify({ completed: [], dismissed: ["tour"] }));

    const again = playOn(page, flows, { ended, store });
    await reported(page);

    expect(again.player.at).toBeUndefined();
  });

  it.each([
    { case: "another guide's id", asked: "invite" },
    { case: "no id at all", asked: { flow: "tour" } },
  ])("isn't carried on with where what the tab kept as asked for is $case", async ({ asked }) => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: [], dismissed: ["tour"] }));
    const store = memory(
      JSON.stringify({ at: { flow: "tour", step: "export" }, asked, ended: [] }),
    );

    const { player } = playOn(page, [both, tourOf(page), inviteOf(page)], { ended, store });
    await reported(page);

    expect(player.at).toBeUndefined();
  });

  it("forgets what the tab kept as asked for where it carries on with another guide", async () => {
    const page = await openApp();
    const store = memory(
      JSON.stringify({ at: { flow: "tour", step: "export" }, asked: "invite", ended: [] }),
    );

    const { player } = playOn(page, [both, tourOf(page), inviteOf(page)], { store });
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(store.kept()).toEqual({
      at: { flow: "tour", step: "export" },
      beside: [{ flow: "setup", step: "list" }],
      ended: [],
    });
  });

  it("is asked for until it ends, and no longer: what the tab keeps of it goes with it", async () => {
    const page = await openApp();
    const store = memory();
    const { root } = playOn(page, [both, inviteOf(page)], { store });
    pick(root, "Invite a teammate");
    await reported(page);
    expect(store.kept()).toMatchObject({ asked: "invite", at: { flow: "invite", step: "invite" } });

    press(root, ".tooltip", "next");

    expect(store.kept()).toEqual({ beside: [{ flow: "setup", step: "list" }], ended: ["invite"] });
  });

  it("stays asked for when a hotspot beside it is closed while it plays", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const hotspot: Flow = {
      ...flowOf("tip", [beaconOn(page, "invite")]),
      schemaVersion: 3,
      plays: "alongside",
    };
    const flows = [both, tourOf(page), hotspot];
    const first = playOn(page, flows, { ended, store });
    await reported(page);
    press(first.root, ".tooltip", "close");
    pick(first.root, "Take the tour");
    await reported(page);

    first.root.querySelector<HTMLButtonElement>("button.beacon")?.click();
    press(first.root, ".hint", "close");

    expect(store.kept()).toMatchObject({ asked: "tour", at: { flow: "tour", step: "new" } });
    first.player.stop();
    const again = playOn(page, flows, { ended, store });
    await reported(page);
    expect(again.player.at).toEqual({ flow: "tour", step: "new" });
  });

  it("is forgotten as asked for when a guide that started by itself takes the turn after it", async () => {
    const page = await openAppAt("/invoices");
    const store = memory();
    const { root, player } = playOn(page, [both, tourOf(page), inviteOf(page)], { store });
    await reported(page);
    pick(root, "Invite a teammate");
    await reported(page);
    press(root, ".tooltip", "next");

    routeTo(page, "/customers");
    await expect.poll(() => player.at).toEqual({ flow: "tour", step: "new" });

    expect(store.kept()).toEqual({
      at: { flow: "tour", step: "new" },
      beside: [{ flow: "setup", step: "list" }],
      ended: ["invite"],
    });
  });
});

describe("finishing a checklist", () => {
  it("has no button for it until every line is ticked, and then one that completes its flow", async () => {
    const page = await openApp();
    const ended = memory();
    const { root, player } = playOn(page, [both, tourOf(page), inviteOf(page)], { ended });
    await reported(page);
    press(root, ".tooltip", "next");
    await reported(page);
    press(root, ".tooltip", "next");
    expect(root.querySelector(".checklist .next")).toBeNull();

    pick(root, "Invite a teammate");
    await reported(page);
    press(root, ".tooltip", "next");
    expect(count(root)).toBe("2/2");
    expect(root.querySelector(".checklist .next")?.textContent).toBe("Done");

    press(root, ".checklist", "next");

    expect(root.childElementCount).toBe(0);
    expect(player.beside).toEqual([]);
    expect(ended.kept()).toEqual({ completed: ["tour", "invite", "setup"], dismissed: [] });
  });

  it("is gone for good once finished: it isn't shown after a page load", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["invite", "setup"], dismissed: [] }));
    const { root, player } = playOn(page, [both, inviteOf(page)], { ended });

    expect(root.childElementCount).toBe(0);
    expect(player.beside).toEqual([]);
  });

  it("is dismissed by its cross at any time, for good, and its guides are as they were", async () => {
    const page = await openApp();
    const ended = memory();
    const { root, player } = playOn(page, [both, tourOf(page), inviteOf(page)], { ended });
    await reported(page);

    press(root, ".checklist", "close");

    expect(count(root)).toBeUndefined();
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(ended.kept()).toEqual({ completed: [], dismissed: ["setup"] });
  });

  it("calls its buttons by the caller's words", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["invite"], dismissed: [] }));
    const { root } = playOn(page, [both, inviteOf(page)], {
      ended,
      labels: { done: "Fertig", close: "Schließen" },
    });

    expect(root.querySelector(".checklist .next")?.textContent).toBe("Fertig");
    expect(root.querySelector(".checklist .close")?.getAttribute("aria-label")).toBe("Schließen");
  });

  it("moves on to the step after it where its flow has one, as any step does", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["invite"], dismissed: [] }));
    const thanks = { type: "banner" as const, id: "thanks", body: "You are all set." };
    const checklist = checklistOf([["invite", "Invite a teammate"]]);
    const flow: Flow = { ...checklist, steps: [...checklist.steps, thanks] };
    const { root, player } = playOn(page, [flow, inviteOf(page)], { ended });
    expect(root.querySelector(".checklist .next")?.textContent).toBe("Next");

    press(root, ".checklist", "next");

    expect(count(root)).toBeUndefined();
    expect(root.querySelector(".banner .body")?.textContent).toBe("You are all set.");
    expect(player.beside).toEqual([{ flow: "setup", step: "thanks" }]);
  });
});
