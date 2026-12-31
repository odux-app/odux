import { captureFingerprint } from "@odux/engine-web";
import type { TargetingRule } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished } from "vitest";
import {
  appHome,
  button,
  drawn,
  flowOf,
  memory,
  nothing,
  openApp,
  openAppAt,
  playOn,
  reloadApp,
  routeTo,
  running,
  the,
  tooltipOn,
  welcome,
} from "../../test/guide.ts";
import { reported } from "../../test/step.ts";
import { endedKey } from "../progress/ended.ts";
import { mountHost } from "../ui/host.ts";
import { play } from "./player.ts";
import { key } from "../progress/progress.ts";

// Who a guide is for, on a page: the player holds each flow's rules against
// the page's address, what the app says of its user and the flows they have
// ended, and holds them again when any of those changes. The rules on their
// own are in targeting.test.ts.

/** A route rule for one of the app's addresses, below where the tests serve it. */
const onRoute = (pattern: string): TargetingRule => ({ type: "route", pattern: appHome + pattern });

const attribute = (
  name: string,
  operator: "equals" | "not_equals",
  value: string | number | boolean,
): TargetingRule => ({ type: "user_attribute", attribute: name, operator, value });

const after = (flowId: string): TargetingRule => ({
  type: "flow_completion",
  flowId,
  completed: true,
});

/** A flow of one step that points at nothing, so it shows wherever it starts. */
const hello = (id: string, targeting: readonly TargetingRule[] = []) =>
  flowOf(id, [{ ...welcome, id: `${id}-welcome` }], targeting);

describe("a flow with a route rule", () => {
  it.each([
    {
      case: "a path",
      pattern: "/invoices",
      on: "/invoices",
      off: "/customers",
    },
    {
      case: "every page under a path",
      pattern: "/settings/*",
      on: "/settings/team",
      off: "/invoices",
    },
    {
      // A WordPress admin names its pages in the query.
      case: "a query parameter that names the page, whatever else the query holds",
      pattern: "/admin.php?page=billing",
      on: "/admin.php?sort=asc&page=billing",
      off: "/admin.php?page=general",
    },
    {
      case: "a route in the hash, as an app that routes there has one path for every page",
      pattern: "/#/settings/billing",
      on: "/#/settings/billing",
      off: "/#/settings/general",
    },
  ])(
    "starts on a page its pattern matches, and on no other: $case",
    async ({ pattern, on, off }) => {
      const rule = onRoute(pattern);

      const elsewhere = playOn(await openAppAt(off), [hello("tour", [rule])]);
      expect(drawn(elsewhere.root)).toEqual([]);
      expect(elsewhere.player.at).toBeUndefined();
      expect(elsewhere.player.heldBack).toEqual([{ flow: "tour", index: 0, rule }]);

      const there = playOn(await openAppAt(on), [hello("tour", [rule])]);
      expect(drawn(there.root)).toEqual(["modal"]);
      expect(there.player.at).toEqual({ flow: "tour", step: "tour-welcome" });
      expect(there.player.heldBack).toEqual([]);
    },
  );

  it("starts when a single-page app gets to its page with no page load", async () => {
    const page = await openAppAt("/customers");
    const { root, player, seen } = playOn(page, [hello("tour", [onRoute("/invoices")])]);
    expect(drawn(root)).toEqual([]);

    routeTo(page, "/customers/new");
    await reported(page);
    expect(drawn(root)).toEqual([]);

    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "tour", step: "tour-welcome" });
    expect(seen).toEqual(["tour-welcome"]);
  });

  it("starts when the user goes back to its page", async () => {
    const page = await openAppAt("/invoices");
    page.window.history.pushState(null, "", `${appHome}/customers`);
    const { root } = playOn(page, [hello("tour", [onRoute("/invoices")])]);
    expect(drawn(root)).toEqual([]);

    page.window.history.back();

    await expect.poll(() => drawn(root)).toEqual(["modal"]);
  });

  it("starts when the route in the hash becomes its own", async () => {
    const page = await openAppAt("/#/settings/general");
    const { root } = playOn(page, [hello("tour", [onRoute("/#/settings/billing")])]);
    expect(drawn(root)).toEqual([]);

    page.window.location.hash = "#/settings/billing";

    await expect.poll(() => drawn(root)).toEqual(["modal"]);
  });

  // A tour that starts on the overview and goes on to the invoices: the
  // rule names where it starts, and its second step is on another page.
  it("says where the guide starts: one that has started plays on from page to page", async () => {
    // The author picked the second step's button on the invoices page.
    const onInvoices = tooltipOn(await openAppAt("/invoices"), "new");
    const page = await openAppAt("/");
    const tour = flowOf("tour", [welcome, onInvoices], [onRoute("/")]);
    const { root, player } = playOn(page, [tour]);
    expect(drawn(root)).toEqual(["modal"]);

    // Its second step is on another page, so it shows nothing until the user is there.
    button(root, "next").click();
    await reported(page);
    expect(drawn(root)).toEqual([]);
    expect(player.at).toEqual({ flow: "tour", step: "new" });

    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root)).toEqual(["tooltip"]);
    expect(player.heldBack).toEqual([]);
  });

  it("and carries on from its place after a page load, on a page the rule doesn't name", async () => {
    const store = memory();
    const first = await openAppAt("/");
    const tour = (page: typeof first) =>
      flowOf("tour", [welcome, tooltipOn(page, "new")], [onRoute("/")]);
    const started = playOn(first, [tour(first)], { store });
    button(started.root, "next").click();
    expect(store.kept()).toEqual({ at: { flow: "tour", step: "new" }, ended: [] });

    const next = await openAppAt("/invoices");
    const { root } = playOn(next, [tour(next)], { store });

    expect(drawn(root)).toEqual(["tooltip"]);
  });
});

describe("a flow with a user attribute rule", () => {
  it("waits until the app says who the user is, and starts for a user it is for", async () => {
    const page = await openApp();
    const rule = attribute("plan", "equals", "pro");
    const { root, player } = playOn(page, [hello("tour", [rule])]);
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule, missing: true }]);

    player.identify({ name: "Dana Whitfield", plan: "pro" });

    expect(drawn(root)).toEqual(["modal"]);
    expect(player.heldBack).toEqual([]);
  });

  it("doesn't start for another user, and starts when the app says the user has become one of its own", async () => {
    const page = await openApp();
    const rule = attribute("plan", "equals", "pro");
    const { root, player } = playOn(page, [hello("tour", [rule])]);

    player.identify({ name: "Kofi Mensah", plan: "free" });
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule }]);

    // The user upgrades, and the app says so.
    player.identify({ name: "Kofi Mensah", plan: "pro" });
    expect(drawn(root)).toEqual(["modal"]);
  });

  it.each([
    { operator: "equals", value: "pro", plays: true },
    { operator: "equals", value: "enterprise", plays: false },
    { operator: "not_equals", value: "enterprise", plays: true },
    { operator: "not_equals", value: "pro", plays: false },
  ] as const)(
    "$operator $value, for a user the app said is on the Pro plan before the guide was played: plays is $plays",
    async ({ operator, value, plays }) => {
      const page = await openApp();
      const { root } = playOn(page, [hello("tour", [attribute("plan", operator, value)])], {
        user: { plan: "pro" },
      });
      expect(drawn(root)).toEqual(plays ? ["modal"] : []);
    },
  );

  it.each(["equals", "not_equals"] as const)(
    "%s on an attribute the app never passed: the flow doesn't start, and the rule is named as missing it",
    async (operator) => {
      const page = await openApp();
      const rule = attribute("tier", operator, "enterprise");
      const { root, player } = playOn(page, [hello("tour", [rule])]);

      player.identify({ name: "Dana Whitfield", plan: "pro" });

      expect(drawn(root)).toEqual([]);
      expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule, missing: true }]);
    },
  );

  it("is not held again once the guide has started: it plays on for whoever the app says is there", async () => {
    const page = await openApp();
    const tour = flowOf(
      "tour",
      [welcome, tooltipOn(page, "new")],
      [attribute("plan", "equals", "pro")],
    );
    const { root, player } = playOn(page, [tour], { user: { plan: "pro" } });
    expect(drawn(root)).toEqual(["modal"]);

    player.identify({ plan: "free" });
    expect(drawn(root)).toEqual(["modal"]);
    button(root, "next").click();
    expect(drawn(root)).toEqual(["tooltip"]);
  });
});

describe("a flow with a flow completion rule", () => {
  it("waits until the user completes the other flow, and starts on the page after", async () => {
    const page = await openAppAt("/");
    const rule = after("first");
    const { root, player, seen } = playOn(page, [hello("first"), hello("next", [rule])]);
    expect(player.at).toEqual({ flow: "first", step: "first-welcome" });
    expect(player.heldBack).toEqual([{ flow: "next", index: 0, rule }]);

    button(root, "next").click();
    // Completed, and nothing held back: it waits for the next page all the same.
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([]);

    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "next", step: "next-welcome" });
    expect(seen).toEqual(["first-welcome", undefined, "next-welcome"]);
  });

  it("goes on waiting where the user ended the other flow with its cross: ended is not completed", async () => {
    const page = await openAppAt("/");
    const rule = after("first");
    const ended = memory();
    const { root, player } = playOn(page, [hello("first"), hello("next", [rule])], { ended });

    button(root, "close").click();
    routeTo(page, "/invoices");
    await reported(page);

    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "next", index: 0, rule }]);
    expect(ended.kept()).toEqual({ completed: [], dismissed: ["first"] });
  });

  it("holds after a reload, and in the browser's own storage: the flow starts on the page that loads", async () => {
    // The player's own stores, which every test of this run shares.
    const clear = () => {
      window.sessionStorage.removeItem(key);
      window.localStorage.removeItem(endedKey);
    };
    clear();
    onTestFinished(clear);
    const flows = [hello("first"), hello("next", [after("first")])];

    const page = await openAppAt("/");
    const before = play(mountHost(page.document), flows);
    onTestFinished(() => {
      before.stop();
    });
    expect(before.at).toEqual({ flow: "first", step: "first-welcome" });
    const root = page.document.querySelector("odux-root")?.shadowRoot;
    root?.querySelector<HTMLButtonElement>("button.next")?.click();
    expect(before.at).toBeUndefined();
    expect(window.localStorage.getItem(endedKey)).toBe('{"completed":["first"],"dismissed":[]}');

    const loaded = await reloadApp(page);
    const afterwards = play(mountHost(loaded.document), flows);
    onTestFinished(() => {
      afterwards.stop();
    });

    expect(afterwards.at).toEqual({ flow: "next", step: "next-welcome" });
  });

  it("holds in another tab of the same browser, where the other flow was completed", async () => {
    const ended = memory('{"completed":["first"]}');
    const page = await openApp();
    const { root } = playOn(page, [hello("next", [after("first")])], { ended });
    expect(drawn(root)).toEqual(["modal"]);
  });

  it("holds until the page is left in a browser that keeps nothing", async () => {
    const store = memory();
    const page = await openAppAt("/");
    const flows = [hello("first"), hello("next", [after("first")])];
    const { root } = playOn(page, flows, { store, ended: null });
    button(root, "next").click();

    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root)).toEqual(["modal"]);

    // The next page of the same tab knows the first has ended, and not that it was completed.
    const next = await openAppAt("/customers");
    const later = playOn(next, [hello("first"), hello("third", [after("first")])], {
      store,
      ended: null,
    });
    await reported(next);
    expect(drawn(later.root)).toEqual([]);
  });

  it("can ask that the other flow isn't completed: a reminder that shows until the user has done it", async () => {
    const rule: TargetingRule = { type: "flow_completion", flowId: "first", completed: false };
    const reminder = hello("reminder", [rule]);

    const fresh = playOn(await openApp(), [reminder]);
    expect(drawn(fresh.root)).toEqual(["modal"]);

    const done = playOn(await openApp(), [reminder], {
      ended: memory('{"completed":["first"]}'),
    });
    expect(drawn(done.root)).toEqual([]);
    expect(done.player.heldBack).toEqual([{ flow: "reminder", index: 0, rule }]);
  });
});

describe("a flow with a flow dismissal rule", () => {
  const afterClosing = (flowId: string): TargetingRule => ({
    type: "flow_dismissal",
    flowId,
    dismissed: true,
  });

  it("waits until the user dismisses the other flow, and starts on the page after", async () => {
    const page = await openAppAt("/");
    const rule = afterClosing("tour");
    const { root, player, seen } = playOn(page, [hello("tour"), hello("reminder", [rule])]);
    expect(player.heldBack).toEqual([{ flow: "reminder", index: 0, rule }]);

    button(root, "close").click();
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([]);

    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "reminder", step: "reminder-welcome" });
    expect(seen).toEqual(["tour-welcome", undefined, "reminder-welcome"]);
  });

  it("goes on waiting where the user completed the other flow: completed is not dismissed", async () => {
    const page = await openAppAt("/");
    const rule = afterClosing("tour");
    const { root, player } = playOn(page, [hello("tour"), hello("reminder", [rule])]);

    button(root, "next").click();
    routeTo(page, "/invoices");
    await reported(page);

    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "reminder", index: 0, rule }]);
  });

  it("holds in another tab of the same browser, and on a later visit", async () => {
    const ended = memory('{"dismissed":["tour"]}');
    const { root } = playOn(await openApp(), [hello("reminder", [afterClosing("tour")])], {
      ended,
    });
    expect(drawn(root)).toEqual(["modal"]);
  });

  it("can ask that the other flow wasn't dismissed: a tip for those who didn't close the tour", async () => {
    const rule: TargetingRule = { type: "flow_dismissal", flowId: "tour", dismissed: false };
    const tip = hello("tip", [rule]);

    const fresh = playOn(await openApp(), [tip]);
    expect(drawn(fresh.root)).toEqual(["modal"]);

    const closed = playOn(await openApp(), [tip], { ended: memory('{"dismissed":["tour"]}') });
    expect(drawn(closed.root)).toEqual([]);
    expect(closed.player.heldBack).toEqual([{ flow: "tip", index: 0, rule }]);
  });
});

describe("a guide its user has ended", () => {
  it.each([
    {
      how: "dismissed with its cross",
      press: "close",
      kept: { completed: [], dismissed: ["tour"] },
    },
    { how: "completed", press: "next", kept: { completed: ["tour"], dismissed: [] } },
  ] as const)(
    "$how never starts for them again: not in another tab, and not on a later visit",
    async ({ press, kept }) => {
      const ended = memory();
      const first = playOn(await openApp(), [hello("tour")], { ended });
      expect(drawn(first.root)).toEqual(["modal"]);
      button(first.root, press).click();
      expect(ended.kept()).toEqual(kept);

      // Another tab, or the same browser tomorrow: a place of its own, and the same record.
      const page = await openApp();
      const later = playOn(page, [hello("tour")], { ended });
      await reported(page);

      expect(drawn(later.root)).toEqual([]);
      expect(later.player.at).toBeUndefined();
      // It isn't waiting on a rule: it is over.
      expect(later.player.heldBack).toEqual([]);
    },
  );

  it("isn't held back by a rule of its own that fails: it is over, and nothing is waiting", async () => {
    const ended = memory('{"dismissed":["tour"]}');
    const page = await openAppAt("/invoices");
    const { root, player } = playOn(page, [hello("tour", [onRoute("/settings/*")])], { ended });
    await reported(page);

    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([]);
  });

  it("leaves the next guide to start, on a later visit as on the next page", async () => {
    const ended = memory('{"dismissed":["tour"]}');
    const { root, player } = playOn(await openApp(), [hello("tour"), hello("second")], { ended });

    expect(drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "second", step: "second-welcome" });
  });

  it("isn't carried on with in a tab that was in the middle of it when another tab ended it", async () => {
    // This tab's place is at the tour's welcome. Another tab has closed the tour since.
    const store = memory(JSON.stringify({ at: { flow: "tour", step: "tour-welcome" }, ended: [] }));
    const ended = memory('{"dismissed":["tour"]}');
    const page = await openApp();
    const { root, player } = playOn(page, [hello("tour")], { store, ended });
    await reported(page);

    expect(drawn(root)).toEqual([]);
    expect(player.at).toBeUndefined();
  });

  it("is known to its tab alone in a browser that keeps nothing: there it doesn't start again, and in another tab it does", async () => {
    const store = memory();
    const first = playOn(await openApp(), [hello("tour")], { store, ended: null });
    button(first.root, "close").click();

    const sameTab = await openApp();
    const again = playOn(sameTab, [hello("tour")], { store, ended: null });
    await reported(sameTab);
    expect(drawn(again.root)).toEqual([]);

    const otherTab = playOn(await openApp(), [hello("tour")], { store: memory(), ended: null });
    expect(drawn(otherTab.root)).toEqual(["modal"]);
  });

  it("is known for the page where the browser refuses the write, and to the tab after that", async () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      },
    };
    const page = await openAppAt("/");
    const rule: TargetingRule = { type: "flow_dismissal", flowId: "tour", dismissed: true };
    const { root, player } = playOn(page, [hello("tour"), hello("reminder", [rule])], {
      ended: full,
    });
    button(root, "close").click();

    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "reminder", step: "reminder-welcome" });
  });
});

describe("a flow with two rules", () => {
  it("doesn't show where one of them fails, whichever, and shows once both hold", async () => {
    const page = await openAppAt("/customers");
    const route = onRoute("/invoices");
    const admin = attribute("admin", "equals", true);
    const { root, player } = playOn(page, [hello("tour", [route, admin])]);
    expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule: route }]);

    // The user's own, on a page that isn't the flow's.
    player.identify({ admin: true });
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule: route }]);

    // On the flow's page, for a user it isn't for.
    player.identify({ admin: false });
    routeTo(page, "/invoices");
    await reported(page);
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "tour", index: 1, rule: admin }]);

    player.identify({ admin: true });
    expect(drawn(root)).toEqual(["modal"]);
  });
});

describe("which flow starts", () => {
  it("is the first whose rules hold: a later flow plays while an earlier one waits for its page", async () => {
    const page = await openAppAt("/invoices");
    const rule = onRoute("/settings/*");
    const { root, player } = playOn(page, [hello("settings", [rule]), hello("invoices")]);

    expect(drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "invoices", step: "invoices-welcome" });
    expect(player.heldBack).toEqual([{ flow: "settings", index: 0, rule }]);
  });

  it("is none on the page where another has just ended, and the next whose rules hold on the page after", async () => {
    const page = await openAppAt("/invoices");
    const { root, player } = playOn(page, [hello("first"), hello("second")]);
    button(root, "next").click();
    expect(drawn(root)).toEqual([]);

    // Nothing the app says of its user starts one on this page either.
    player.identify({ plan: "pro" });
    the(page, "heading").replaceWith(the(page, "heading").cloneNode(true));
    await reported(page);
    expect(drawn(root)).toEqual([]);

    routeTo(page, "/customers");
    await expect.poll(() => drawn(root)).toEqual(["modal"]);
    expect(player.at).toEqual({ flow: "second", step: "second-welcome" });
  });

  it("never one that has ended in this tab, whatever its rules say", async () => {
    const page = await openAppAt("/invoices");
    const { root, player } = playOn(page, [hello("tour", [onRoute("/invoices")])]);
    button(root, "close").click();

    // Off its page, it isn't held back by its rule: it has ended.
    routeTo(page, "/customers");
    await reported(page);
    expect(player.heldBack).toEqual([]);

    routeTo(page, "/invoices");
    await reported(page);
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([]);
  });
});

describe("what a waiting flow leaves running", () => {
  it("one observer of the page while it waits, the step's own once it plays, and nothing once it has ended", async () => {
    const page = await openAppAt("/customers");
    const left = running(page);
    const { root } = playOn(page, [hello("tour", [onRoute("/invoices")])]);
    expect(left()).toEqual({ observers: 1, timers: 0, frames: 0 });

    routeTo(page, "/invoices");
    await expect.poll(() => drawn(root)).toEqual(["modal"]);
    // A modal points at nothing, so nothing watches the page for it.
    expect(left()).toEqual(nothing);

    button(root, "next").click();
    expect(left()).toEqual(nothing);
    routeTo(page, "/customers");
    await reported(page);
    expect(left()).toEqual(nothing);
  });

  it("the one observer again while a second flow waits for the page after the first ended", async () => {
    const page = await openAppAt("/invoices");
    const left = running(page);
    const { root } = playOn(page, [hello("first"), hello("second")]);
    expect(left()).toEqual(nothing);

    button(root, "next").click();

    expect(left()).toEqual({ observers: 1, timers: 0, frames: 0 });
  });

  it("nothing once the player is stopped while a flow waits, and nothing starts afterwards", async () => {
    const page = await openAppAt("/customers");
    const left = running(page);
    const { root, player } = playOn(page, [hello("tour", [onRoute("/invoices")])]);

    player.stop();

    expect(left()).toEqual(nothing);
    routeTo(page, "/invoices");
    player.identify({ plan: "pro" });
    await reported(page);
    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([]);
    expect(left()).toEqual(nothing);
  });
});

describe("a step on a control named after the user", () => {
  /** An app whose header has the account menu, named after whoever is signed in. */
  const withAccount = (name: string) => `
    <header style="position: absolute; right: 16px; top: 16px">
      <button id="account" aria-haspopup="menu">${name}</button>
    </header>
    <main style="position: absolute; left: 280px; top: 120px">
      <h1 id="heading">Team</h1>
      <table><tbody>
        <tr><td>Dana Whitfield</td><td><button>Remove</button></td></tr>
        <tr><td>Kofi Mensah</td><td><button>Remove</button></td></tr>
      </tbody></table>
    </main>`;

  /** The step its author, Dana Whitfield, made on her own account menu. */
  async function accountStep() {
    const authors = await openApp(withAccount("Dana Whitfield"));
    return {
      type: "tooltip" as const,
      id: "account",
      body: "Your profile and your sign-out are here.",
      target: captureFingerprint(the(authors, "account"), { user: { name: "Dana Whitfield" } }),
    };
  }

  /** What the engine said of the step: found as captured, found though it changed, or not. */
  const told = (outcomes: string[]) => ({
    onOutcome: (_: unknown, outcome: { status: string; tier: string; followed?: unknown }) => {
      outcomes.push(outcome.followed ? `${outcome.tier}, flagged` : outcome.tier);
    },
  });

  it("is looked for under the viewer's own name, where the app said who they are: found as captured, with no flag", async () => {
    const step = await accountStep();
    const page = await openApp(withAccount("Kofi Mensah"));
    const outcomes: string[] = [];
    const { root } = playOn(page, [flowOf("tour", [step])], {
      user: { name: "Kofi Mensah", seats: 3 },
      ...told(outcomes),
    });

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(outcomes).toEqual(["exact"]);
  });

  it("is looked for again when the app says who the viewer is after the step showed", async () => {
    const step = await accountStep();
    const page = await openApp(withAccount("Kofi Mensah"));
    const outcomes: string[] = [];
    const { root, player, seen } = playOn(page, [flowOf("tour", [step])], told(outcomes));
    // Under its author's name, the engine finds it as a control whose name changed.
    expect(outcomes).toEqual(["healed"]);

    player.identify({ name: "Kofi Mensah" });

    expect(outcomes).toEqual(["healed", "exact"]);
    expect(drawn(root)).toEqual(["tooltip"]);
    // The same step, so nobody is told the step changed.
    expect(seen).toEqual(["account"]);
  });

  it("is left as it is drawn where what the app says changes no name: a number, or the same name again", async () => {
    const step = await accountStep();
    const page = await openApp(withAccount("Kofi Mensah"));
    const outcomes: string[] = [];
    const { root, player } = playOn(page, [flowOf("tour", [step])], {
      user: { name: "Kofi Mensah" },
      ...told(outcomes),
    });
    const tooltip = root.querySelector(".tooltip");

    player.identify({ name: "Kofi Mensah", seats: 4 });
    player.identify({ name: "Kofi Mensah", seats: 5, admin: true });

    expect(root.querySelector(".tooltip")).toBe(tooltip);
    expect(outcomes).toEqual(["exact"]);
  });

  it("keeps keyboard focus in the step when it is drawn again", async () => {
    const step = await accountStep();
    const page = await openApp(withAccount("Kofi Mensah"));
    const { root, player } = playOn(page, [flowOf("tour", [step])]);
    button(root, "next").focus();
    expect(root.activeElement).not.toBeNull();

    player.identify({ name: "Kofi Mensah" });

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(root.activeElement).not.toBeNull();
  });
});
