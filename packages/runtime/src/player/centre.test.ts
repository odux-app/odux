import { captureFingerprint } from "@odux/engine-web";
import type {
  BannerStep,
  ChecklistStep,
  Fingerprint,
  Flow,
  ResourceCentreStep,
  ResourceItem,
  ShownAttribute,
  TargetingRule,
} from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { server, userEvent } from "vitest/browser";
import {
  appHome,
  flowOf,
  memory,
  openApp,
  openAppAt,
  playOn,
  routeTo,
  the,
  theTooltip,
  tooltipOn,
  welcome,
} from "../../test/guide.ts";
import type { Page } from "../../test/page.ts";
import { reported } from "../../test/step.ts";

// A resource centre among a page's flows: the place where a user finds the
// page's guides, its checklists and the customer's help articles. Each test
// opens a page of a small app, plays a resource centre with the flows it
// lists, then does what a user does and reads what is on screen and what is
// kept. A resource centre drawn on its own is in resources.test.ts.

const terms = "https://help.pennywell.example/articles/payment-terms";

const guide = (flowId: string, label: string): ResourceItem => ({ type: "flow", flowId, label });
const article: ResourceItem = { type: "link", url: terms, label: "How payment terms work" };

/** A resource centre of these items, in a flow of its own. */
const centreOf = (
  items: readonly ResourceItem[],
  targeting: readonly TargetingRule[] = [],
  more: Partial<Flow> = {},
): Flow => {
  const centre: ResourceCentreStep = {
    type: "resource_centre",
    id: "centre",
    title: "Help",
    items: [...items],
  };
  return { ...flowOf("help", [centre], targeting), schemaVersion: 7, plays: "alongside", ...more };
};

/** A checklist of these guides, in a flow of its own. */
const checklistOf = (
  items: readonly (readonly [flowId: string, label: string])[],
  targeting: readonly TargetingRule[] = [],
): Flow => {
  const list: ChecklistStep = {
    type: "checklist",
    id: "list",
    title: "Set up Pennywell",
    items: items.map(([flowId, label]) => ({ flowId, label })),
  };
  return { ...flowOf("setup", [list], targeting), schemaVersion: 6, plays: "alongside" };
};

/** A guide that starts only when its user asks for it. */
const onRequest = (flow: Flow): Flow => ({ ...flow, schemaVersion: 6, plays: "on_request" });

/** A guide of two steps that starts by itself, and one of one step that starts when asked for. */
const tourOf = (page: Page, targeting: readonly TargetingRule[] = []): Flow =>
  flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "export")], targeting);
const inviteOf = (page: Page, targeting: readonly TargetingRule[] = []): Flow =>
  onRequest(flowOf("invite", [tooltipOn(page, "invite")], targeting));

/** The centre of both, and an article. */
const both = centreOf([
  guide("tour", "Take the tour"),
  guide("invite", "Invite a teammate"),
  article,
]);

/** A route rule for one of the app's addresses, below where the tests serve it. */
const onRoute = (pattern: string): TargetingRule => ({ type: "route", pattern: appHome + pattern });

const attribute = (name: string, value: string): TargetingRule => ({
  type: "user_attribute",
  attribute: name,
  operator: "equals",
  value,
});

/** The button of a launcher in the corner, by the words on it, or undefined where the corner has none. */
const launcher = (root: ShadowRoot, title: string): HTMLElement | undefined =>
  Array.from(root.querySelectorAll<HTMLElement>(".launcher")).find(
    (each) => each.querySelector(".name")?.textContent === title,
  );

/** What the resource centre's lines say, in order. */
const lines = (root: ShadowRoot): (string | null | undefined)[] =>
  Array.from(
    root.querySelectorAll(".resources .line"),
    (line) => line.querySelector(".label")?.textContent,
  );

/** The centre's line that says this, or a failed test. */
function line(root: ShadowRoot, label: string): HTMLElement {
  const found = Array.from(root.querySelectorAll<HTMLElement>(".resources .line")).find(
    (each) => each.querySelector(".label")?.textContent === label,
  );
  if (!found) throw new Error(`The resource centre has no line "${label}".`);
  return found;
}

/** Picks a line of the resource centre, as a click on it does. */
function pick(root: ShadowRoot, label: string): void {
  line(root, label).click();
}

/** Whether a launcher's panel is open, as its button says. */
const isOpen = (root: ShadowRoot, title: string): boolean =>
  launcher(root, title)?.getAttribute("aria-expanded") === "true";

/** A button of one of the things on screen, or a failed test. */
function press(root: ShadowRoot, of: string, name: "next" | "close"): void {
  const found = root.querySelector<HTMLButtonElement>(`${of} button.${name}`);
  if (!found) throw new Error(`Nothing on screen matches ${of} with a ${name} button.`);
  found.click();
}

/** The key that moves keyboard focus to the next control, which in Safari is Option with Tab. */
const toNext = server.browser === "webkit" ? "{Alt>}{Tab}{/Alt}" : "{Tab}";

describe("a resource centre among a page's flows", () => {
  it("shows beside a guide that is playing, with a line for each of its flows and each of its pages", async () => {
    const page = await openApp();
    const { root, player, seen } = playOn(page, [both, tourOf(page), inviteOf(page)]);
    await reported(page);

    expect(launcher(root, "Help")).toBeDefined();
    expect(lines(root)).toEqual(["Take the tour", "Invite a teammate", "How payment terms work"]);
    // The guide given after it started all the same, and is all its caller hears of.
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(player.beside).toEqual([{ flow: "help", step: "centre" }]);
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
    const centre: Flow = plays === undefined ? bare : { ...bare, plays };
    const { root, player } = playOn(page, [centre, tourOf(page)]);
    await reported(page);

    expect(lines(root)).toEqual(["Take the tour", "How payment terms work"]);
    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(player.beside).toEqual([{ flow: "help", step: "centre" }]);
  });

  it("leaves out a flow the page doesn't have, and never lists itself", async () => {
    const page = await openApp();
    const centre = centreOf([
      guide("billing", "Set up billing"),
      guide("help", "Help"),
      guide("invite", "Invite a teammate"),
    ]);
    const { root } = playOn(page, [centre, inviteOf(page)]);

    expect(lines(root)).toEqual(["Invite a teammate"]);
  });

  it("draws nothing while it has no line, and stays a flow of the page", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [centreOf([guide("billing", "Set up billing")])]);

    expect(root.childElementCount).toBe(0);
    expect(player.beside).toEqual([{ flow: "help", step: "centre" }]);
  });

  it("shows with its pages alone where the page has none of its flows", async () => {
    const page = await openApp();
    const { root } = playOn(page, [centreOf([guide("billing", "Set up billing"), article])]);

    expect(lines(root)).toEqual(["How payment terms work"]);
  });

  it("is never shown to a user outside its own rules, and the player says which rule", async () => {
    const page = await openApp();
    const owners = attribute("role", "owner");
    const flows = [centreOf([article], [owners])];
    const { root, player } = playOn(page, flows, { user: { role: "member" } });

    expect(launcher(root, "Help")).toBeUndefined();
    expect(player.heldBack).toEqual([{ flow: "help", index: 0, rule: owners }]);

    // The same page for an owner.
    player.identify({ role: "owner" });
    expect(launcher(root, "Help")).toBeDefined();
    expect(player.heldBack).toEqual([]);
  });

  it("shows on the pages its own rules name and on no other", async () => {
    const page = await openAppAt("/invoices");
    const { root } = playOn(page, [centreOf([article], [onRoute("/invoices")])]);
    expect(launcher(root, "Help")).toBeDefined();

    routeTo(page, "/customers");
    await expect.poll(() => launcher(root, "Help")).toBeUndefined();

    routeTo(page, "/invoices");
    await expect.poll(() => launcher(root, "Help")).toBeDefined();
  });

  it("is never ended: nothing its user does takes it off the page, and nothing is kept of it as ended", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const first = playOn(page, [both, inviteOf(page)], { ended, store });
    launcher(first.root, "Help")?.click();
    await userEvent.keyboard("{Escape}");
    launcher(first.root, "Help")?.click();
    pick(first.root, "Invite a teammate");
    await reported(page);
    press(first.root, ".tooltip", "next");

    expect(launcher(first.root, "Help")).toBeDefined();
    expect(ended.kept()).toEqual({ completed: ["invite"], dismissed: [] });
    expect(store.kept()).toMatchObject({ ended: ["invite"] });
    first.player.stop();

    const again = playOn(page, [both, inviteOf(page)], { ended, store: memory() });
    expect(lines(again.root)).toEqual(["Invite a teammate", "How payment terms work"]);
  });

  it("calls the arrow of a line that opens a page by the caller's words for it", async () => {
    const page = await openApp();
    const { root } = playOn(page, [both], { labels: { newTab: "Öffnet in neuem Tab" } });

    expect(
      line(root, "How payment terms work").querySelector("svg")?.getAttribute("aria-label"),
    ).toBe("Öffnet in neuem Tab");
  });

  it("is drawn in its flow's own look", async () => {
    const page = await openApp();
    const centre = centreOf([article], [], { theme: { colors: { background: "#0f172a" } } });
    const { root } = playOn(page, [centre]);

    const button = launcher(root, "Help") ?? page.document.body;
    expect(page.window.getComputedStyle(button).backgroundColor).toBe("rgb(15, 23, 42)");
  });

  it("is taken off the page when the player stops", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [both, inviteOf(page)]);
    expect(launcher(root, "Help")).toBeDefined();

    player.stop();

    expect(root.childElementCount).toBe(0);
  });
});

describe("which flows it lists", () => {
  it("lists a flow only for a user its rules are for, and as soon as the app says they are one", async () => {
    const page = await openApp();
    const flows = [both, inviteOf(page, [attribute("role", "owner")])];
    const { root, player } = playOn(page, flows, { user: { role: "member" } });
    expect(lines(root)).toEqual(["How payment terms work"]);

    player.identify({ role: "owner" });

    expect(lines(root)).toEqual(["Invite a teammate", "How payment terms work"]);

    player.identify({ role: "member" });

    expect(lines(root)).toEqual(["How payment terms work"]);
  });

  it("lists nothing of a flow nobody has said the user of: the rule doesn't hold", async () => {
    const page = await openApp();
    const { root } = playOn(page, [both, inviteOf(page, [attribute("role", "owner")])]);

    expect(lines(root)).toEqual(["How payment terms work"]);
  });

  it("lists a flow whose rule on the page's route doesn't hold here: its user is asking for it here", async () => {
    const page = await openAppAt("/customers");
    const { root, player } = playOn(page, [both, tourOf(page, [onRoute("/invoices")])]);
    await reported(page);

    // It doesn't start by itself here, and is a line all the same.
    expect(player.at).toBeUndefined();
    expect(lines(root)).toEqual(["Take the tour", "How payment terms work"]);
  });

  it("holds a flow's other rules where it has a rule on the route too", async () => {
    const page = await openAppAt("/customers");
    const rules = [onRoute("/invoices"), attribute("role", "owner")];
    const { root, player } = playOn(page, [both, tourOf(page, rules)], {
      user: { role: "member" },
    });
    expect(lines(root)).toEqual(["How payment terms work"]);

    player.identify({ role: "owner" });

    expect(lines(root)).toEqual(["Take the tour", "How payment terms work"]);
  });

  it("lists a guide its user completed and one they dismissed: this is where they find them again", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["tour"], dismissed: ["invite"] }));
    const { root, player } = playOn(page, [both, tourOf(page), inviteOf(page)], { ended });
    await reported(page);

    expect(player.at).toBeUndefined();
    expect(lines(root)).toEqual(["Take the tour", "Invite a teammate", "How payment terms work"]);
  });

  it("leaves out a flow that is for users who have completed another, until they have", async () => {
    const page = await openApp();
    const afterTour: TargetingRule = { type: "flow_completion", flowId: "tour", completed: true };
    const flows = [both, tourOf(page), inviteOf(page, [afterTour])];
    const { root } = playOn(page, flows);
    await reported(page);
    expect(lines(root)).toEqual(["Take the tour", "How payment terms work"]);

    press(root, ".tooltip", "next");
    await reported(page);
    press(root, ".tooltip", "next");

    expect(lines(root)).toEqual(["Take the tour", "Invite a teammate", "How payment terms work"]);
  });

  it("leaves out a flow outside its dates, and lists it between them, by the caller's clock", async () => {
    const page = await openApp();
    const launch: TargetingRule = {
      type: "schedule",
      from: "2026-06-01T09:00:00Z",
      until: "2026-06-08T09:00:00Z",
    };
    const flows = [both, { ...inviteOf(page, [launch]), schemaVersion: 6 }];
    let now = Date.parse("2026-05-31T12:00:00Z");
    const { root } = playOn(page, flows, { now: () => now });
    expect(lines(root)).toEqual(["How payment terms work"]);

    // Read again as the list is opened.
    now = Date.parse("2026-06-02T12:00:00Z");
    launcher(root, "Help")?.click();
    expect(lines(root)).toEqual(["Invite a teammate", "How payment terms work"]);

    launcher(root, "Help")?.click();
    now = Date.parse("2026-06-09T12:00:00Z");
    launcher(root, "Help")?.click();
    expect(lines(root)).toEqual(["How payment terms work"]);
  });

  /**
   * An app whose developer passes odux no plan shows it in its sidebar, and
   * a guide for the Pro plan reads it there.
   */
  describe("by what the page shows of its user", () => {
    const withPlan = (plan: string) => `
      <aside aria-label="Sidebar" style="position: absolute; left: 0; top: 0; width: 200px; padding: 16px">
        <div class="workspace">
          <p class="workspace-name">Fernhill</p>
          <p class="plan" id="plan">${plan}</p>
        </div>
      </aside>
      <main style="position: absolute; left: 280px; top: 120px">
        <h1 id="heading">Overview</h1>
      </main>`;

    /** The fingerprint of an element that is read: without its name and its text, which are what is read. */
    function forItsText(element: Element): Fingerprint {
      const captured = captureFingerprint(element);
      const signals = { ...captured.signals };
      delete signals.accessibleName;
      delete signals.textNormalized;
      delete signals.routePattern;
      delete signals.routeTemplate;
      return { ...captured, signals };
    }

    /** A guide for workspaces on the Pro plan, which reads the plan where the author's sidebar shows it. */
    async function proGuide(): Promise<Flow> {
      const authors = await openApp(withPlan("Pro plan"));
      const shown: ShownAttribute = { attribute: "plan", target: forItsText(the(authors, "plan")) };
      return {
        ...flowOf("pro", [{ ...welcome, id: "pro-welcome" }], [attribute("plan", "Pro plan")]),
        schemaVersion: 6,
        plays: "on_request",
        shownAttributes: [shown],
      };
    }
    const centre = centreOf([guide("pro", "What the Pro plan adds"), article]);

    it("lists a flow for the plan the page shows", async () => {
      const pro = await proGuide();

      const { root } = playOn(await openApp(withPlan("Pro plan")), [centre, pro]);

      await expect
        .poll(() => lines(root))
        .toEqual(["What the Pro plan adds", "How payment terms work"]);
    });

    it("doesn't list it on a page that shows another plan, once the plan there is read", async () => {
      const pro = await proGuide();
      const read: string[] = [];

      const { root } = playOn(await openApp(withPlan("Free plan")), [centre, pro], {
        onShown: (at) => read.push(at.attribute),
      });

      await expect.poll(() => read).toEqual(["plan"]);
      expect(lines(root)).toEqual(["How payment terms work"]);
    });

    it("goes on reading the page for a flow its user has ended, which nothing else would: it is still a line", async () => {
      const pro = await proGuide();
      const ended = memory(JSON.stringify({ completed: ["pro"], dismissed: [] }));

      const { root } = playOn(await openApp(withPlan("Pro plan")), [centre, pro], { ended });

      await expect
        .poll(() => lines(root))
        .toEqual(["What the Pro plan adds", "How payment terms work"]);
    });

    it("drops the line when the page comes to show another plan", async () => {
      const pro = await proGuide();
      const page = await openApp(withPlan("Pro plan"));
      const { root } = playOn(page, [centre, pro]);
      await expect.poll(() => lines(root)).toHaveLength(2);

      the(page, "plan").textContent = "Free plan";

      await expect.poll(() => lines(root)).toEqual(["How payment terms work"]);
    });
  });

  it("gains the line of a flow published while the page is open, and loses the line of one taken down", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [both]);
    expect(lines(root)).toEqual(["How payment terms work"]);

    player.update([both, inviteOf(page)]);

    expect(lines(root)).toEqual(["Invite a teammate", "How payment terms work"]);

    player.update([both]);

    expect(lines(root)).toEqual(["How payment terms work"]);
  });
});

describe("picking a guide", () => {
  it("starts it at its first step, closes the list, and the caller hears of the step", async () => {
    const page = await openApp();
    const { root, player, seen } = playOn(page, [both, inviteOf(page)]);
    launcher(root, "Help")?.click();

    pick(root, "Invite a teammate");
    await reported(page);

    expect(player.at).toEqual({ flow: "invite", step: "invite" });
    expect(theTooltip(root).textContent).toContain("This is invite.");
    expect(isOpen(root, "Help")).toBe(false);
    expect(seen).toEqual(["invite"]);
  });

  it("starts a guide whose rule on the route doesn't hold on this page", async () => {
    const page = await openAppAt("/customers");
    const { root, player } = playOn(page, [both, tourOf(page, [onRoute("/invoices")])]);
    await reported(page);
    expect(player.at).toBeUndefined();

    pick(root, "Take the tour");
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "new" });
  });

  it.each(["completed", "dismissed"] as const)(
    "starts again, from its first step, a guide its user %s",
    async (how) => {
      const page = await openApp();
      const ended = memory(JSON.stringify({ completed: [], dismissed: [], [how]: ["tour"] }));
      const { root, player } = playOn(page, [both, tourOf(page)], { ended });
      await reported(page);
      expect(player.at).toBeUndefined();

      pick(root, "Take the tour");
      await reported(page);

      expect(player.at).toEqual({ flow: "tour", step: "new" });
    },
  );

  it("takes the turn of a guide on screen, which is neither completed nor dismissed", async () => {
    const page = await openApp();
    const ended = memory();
    const { root, player } = playOn(page, [both, tourOf(page), inviteOf(page)], { ended });
    await reported(page);
    expect(player.at).toEqual({ flow: "tour", step: "new" });

    pick(root, "Invite a teammate");
    await reported(page);

    expect(player.at).toEqual({ flow: "invite", step: "invite" });
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);
    expect(ended.kept()).toBeUndefined();
  });

  it("carries on after a page load at the step it was at, though its user ended it before", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["tour"], dismissed: [] }));
    const store = memory();
    const flows = [both, tourOf(page)];
    const first = playOn(page, flows, { ended, store });
    pick(first.root, "Take the tour");
    await reported(page);
    press(first.root, ".tooltip", "next");
    await reported(page);
    expect(store.kept()).toEqual({
      at: { flow: "tour", step: "export" },
      asked: "tour",
      beside: [{ flow: "help", step: "centre" }],
      ended: [],
    });
    first.player.stop();

    const again = playOn(page, flows, { ended, store });
    await reported(page);

    expect(again.player.at).toEqual({ flow: "tour", step: "export" });
  });

  it("moves keyboard focus to the guide's first step when picked with the keyboard", async () => {
    const page = await openApp();
    const { root } = playOn(page, [
      centreOf([guide("invite", "Invite a teammate")]),
      inviteOf(page),
    ]);
    launcher(root, "Help")?.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(line(root, "Invite a teammate"));

    await userEvent.keyboard("{Enter}");
    await reported(page);

    expect(theTooltip(root).contains(root.activeElement)).toBe(true);
  });

  it("leaves keyboard focus where its user has it when picked with the pointer", async () => {
    const page = await openApp();
    const { root } = playOn(page, [both, inviteOf(page)]);
    the(page, "new").focus();
    launcher(root, "Help")?.click();

    pick(root, "Invite a teammate");
    await reported(page);

    expect(page.document.activeElement).toBe(the(page, "new"));
  });

  it("does nothing once the player has stopped", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [both, inviteOf(page)]);
    const picked = line(root, "Invite a teammate");

    player.stop();
    picked.click();
    await reported(page);

    expect(player.at).toBeUndefined();
    expect(root.childElementCount).toBe(0);
  });
});

describe("picking a checklist", () => {
  const setup = checklistOf([["invite", "Invite a teammate"]]);
  const centre = centreOf([guide("setup", "Set up Pennywell"), article]);

  it("opens the list of one that is on the page, and closes its own", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [centre, setup, inviteOf(page)]);
    launcher(root, "Help")?.click();
    expect(isOpen(root, "Set up Pennywell")).toBe(false);

    pick(root, "Set up Pennywell");

    expect(isOpen(root, "Set up Pennywell")).toBe(true);
    expect(isOpen(root, "Help")).toBe(false);
    expect(root.querySelectorAll(".checklist")).toHaveLength(1);
    // Nothing was asked for that wasn't there: it is on the page by its own rules.
    expect(player.beside).toEqual([
      { flow: "help", step: "centre" },
      { flow: "setup", step: "list" },
    ]);
  });

  it("puts back one its user closed, with its list open, for as long as the tab is", async () => {
    const page = await openApp();
    const ended = memory();
    const store = memory();
    const flows = [centre, setup, inviteOf(page)];
    const first = playOn(page, flows, { ended, store });
    launcher(first.root, "Set up Pennywell")?.click();
    press(first.root, ".checklist", "close");
    expect(launcher(first.root, "Set up Pennywell")).toBeUndefined();

    pick(first.root, "Set up Pennywell");

    expect(isOpen(first.root, "Set up Pennywell")).toBe(true);
    expect(store.kept()).toEqual({
      askedBeside: ["setup"],
      beside: [
        { flow: "help", step: "centre" },
        { flow: "setup", step: "list" },
      ],
      ended: ["setup"],
    });
    // Still dismissed, for whatever asks: only this tab has it back.
    expect(ended.kept()).toEqual({ completed: [], dismissed: ["setup"] });
    first.player.stop();

    // The next page of the same tab has it, closed as on every page.
    const next = playOn(page, flows, { ended, store });
    expect(launcher(next.root, "Set up Pennywell")).toBeDefined();
    expect(isOpen(next.root, "Set up Pennywell")).toBe(false);
    next.player.stop();

    // Another tab doesn't.
    const other = playOn(page, flows, { ended, store: memory() });
    expect(launcher(other.root, "Set up Pennywell")).toBeUndefined();
    expect(launcher(other.root, "Help")).toBeDefined();
  });

  it("is gone again once its user closes it again, and is no longer asked for", async () => {
    const page = await openApp();
    const store = memory();
    const flows = [centre, setup, inviteOf(page)];
    const { root } = playOn(page, flows, { store });
    launcher(root, "Set up Pennywell")?.click();
    press(root, ".checklist", "close");
    pick(root, "Set up Pennywell");

    press(root, ".checklist", "close");

    expect(launcher(root, "Set up Pennywell")).toBeUndefined();
    expect(store.kept()).toEqual({
      beside: [{ flow: "help", step: "centre" }],
      ended: ["setup"],
    });
    // And is still a line, for the next time.
    expect(lines(root)).toEqual(["Set up Pennywell", "How payment terms work"]);
  });

  it("puts one on a page its own rules keep it from, where it stays as its user goes on to others", async () => {
    const page = await openAppAt("/customers");
    const onInvoices = checklistOf([["invite", "Invite a teammate"]], [onRoute("/invoices")]);
    const { root, player } = playOn(page, [centre, onInvoices, inviteOf(page)]);
    expect(launcher(root, "Set up Pennywell")).toBeUndefined();

    pick(root, "Set up Pennywell");

    expect(isOpen(root, "Set up Pennywell")).toBe(true);
    // Held back by no rule: its user asked for it.
    expect(player.heldBack).toEqual([]);

    routeTo(page, "/settings");
    await reported(page);

    expect(launcher(root, "Set up Pennywell")).toBeDefined();
  });

  it("puts back one its user finished, with every line ticked and the button that finishes it", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: ["invite", "setup"], dismissed: [] }));
    const { root } = playOn(page, [centre, setup, inviteOf(page)], { ended });
    expect(launcher(root, "Set up Pennywell")).toBeUndefined();

    pick(root, "Set up Pennywell");

    expect(root.querySelector(".launcher .count")?.textContent).toBe("1/1");
    press(root, ".checklist", "next");
    expect(launcher(root, "Set up Pennywell")).toBeUndefined();
    expect(ended.kept()).toEqual({ completed: ["invite", "setup"], dismissed: [] });
  });

  it("moves keyboard focus to the checklist's button when picked with the keyboard, with its list open", async () => {
    const page = await openApp();
    const { root } = playOn(page, [centre, setup, inviteOf(page)]);
    launcher(root, "Help")?.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(line(root, "Set up Pennywell"));

    await userEvent.keyboard("{Enter}");

    expect(root.activeElement).toBe(launcher(root, "Set up Pennywell"));
    expect(isOpen(root, "Set up Pennywell")).toBe(true);
    // And on into its lines.
    await userEvent.keyboard(toNext);
    expect(root.activeElement?.textContent).toBe("Invite a teammate");
  });

  it("moves keyboard focus to the button of a checklist it puts back, when picked with the keyboard", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: [], dismissed: ["setup"] }));
    const { root } = playOn(page, [centre, setup, inviteOf(page)], { ended });
    launcher(root, "Help")?.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);

    await userEvent.keyboard("{Enter}");

    expect(root.activeElement).toBe(launcher(root, "Set up Pennywell"));
    expect(isOpen(root, "Set up Pennywell")).toBe(true);
  });

  it("moves keyboard focus to a banner it puts back, when picked with the keyboard", async () => {
    const page = await openApp();
    const news: BannerStep = { type: "banner", id: "news", body: "Card payments are here." };
    const banner: Flow = { ...flowOf("news", [news]), schemaVersion: 3, plays: "alongside" };
    const ended = memory(JSON.stringify({ completed: [], dismissed: ["news"] }));
    const { root } = playOn(page, [centreOf([guide("news", "What's new")]), banner], { ended });
    launcher(root, "Help")?.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);

    await userEvent.keyboard("{Enter}");

    expect(root.querySelector(".banner")?.contains(root.activeElement)).toBe(true);
  });

  it("leaves keyboard focus where its user has it when picked with the pointer", async () => {
    const page = await openApp();
    const { root } = playOn(page, [centre, setup, inviteOf(page)]);
    the(page, "new").focus();
    launcher(root, "Help")?.click();

    pick(root, "Set up Pennywell");

    expect(page.document.activeElement).toBe(the(page, "new"));
    expect(isOpen(root, "Set up Pennywell")).toBe(true);
  });

  it("puts any flow that plays beside the guide back on the page, as a banner its user closed", async () => {
    const page = await openApp();
    const news: BannerStep = { type: "banner", id: "news", body: "Card payments are here." };
    const banner: Flow = { ...flowOf("news", [news]), schemaVersion: 3, plays: "alongside" };
    const store = memory();
    const { root } = playOn(page, [centreOf([guide("news", "What's new")]), banner], { store });
    press(root, ".banner", "close");
    expect(root.querySelector(".banner")).toBeNull();

    pick(root, "What's new");

    expect(root.querySelector(".banner .body")?.textContent).toBe("Card payments are here.");
    expect(store.kept()).toMatchObject({ askedBeside: ["news"] });
  });

  /** A flow of two bars beside the guide, and a resource centre that lists it. */
  const twoBars = (targeting: readonly TargetingRule[] = []): Flow[] => {
    const steps: BannerStep[] = [
      { type: "banner", id: "one", body: "Card payments are here." },
      { type: "banner", id: "two", body: "Turn them on in your settings." },
    ];
    const banner: Flow = {
      ...flowOf("news", steps, targeting),
      schemaVersion: 3,
      plays: "alongside",
    };
    return [centreOf([guide("news", "What's new")]), banner];
  };
  /** What a tab keeps that was at the flow's second bar. */
  const atTheSecond = () =>
    memory(JSON.stringify({ beside: [{ flow: "news", step: "two" }], ended: [] }));

  it("starts from its first step a flow beside the guide that its user ended, in another tab, while this one was at a later step", async () => {
    const page = await openApp();
    const ended = memory(JSON.stringify({ completed: [], dismissed: ["news"] }));
    const { root } = playOn(page, twoBars(), { store: atTheSecond(), ended });
    expect(root.querySelector(".banner")).toBeNull();

    pick(root, "What's new");

    expect(root.querySelector(".banner .body")?.textContent).toBe("Card payments are here.");
  });

  it("carries on at the step the tab kept for a flow beside the guide that its user hasn't ended: one its own rules keep from this page", async () => {
    const page = await openAppAt("/customers");
    const { root } = playOn(page, twoBars([onRoute("/invoices")]), { store: atTheSecond() });
    expect(root.querySelector(".banner")).toBeNull();

    pick(root, "What's new");

    expect(root.querySelector(".banner .body")?.textContent).toBe("Turn them on in your settings.");
  });

  it("stays on the page, put back, while a guide picked from it plays and once that guide is done", async () => {
    const page = await openApp();
    const store = memory();
    const { root } = playOn(page, [centre, setup, inviteOf(page)], { store });
    launcher(root, "Set up Pennywell")?.click();
    press(root, ".checklist", "close");
    pick(root, "Set up Pennywell");

    root.querySelector<HTMLElement>(".checklist button.line")?.click();
    await reported(page);

    expect(theTooltip(root).textContent).toContain("This is invite.");
    expect(launcher(root, "Set up Pennywell")).toBeDefined();
    expect(store.kept()).toMatchObject({ asked: "invite", askedBeside: ["setup"] });

    press(root, ".tooltip", "next");

    expect(root.querySelector(".tooltip")).toBeNull();
    expect(root.querySelector(".launcher .count")?.textContent).toBe("1/1");
    expect(store.kept()).toMatchObject({ askedBeside: ["setup"] });
  });
});
