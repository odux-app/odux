import { captureFingerprint } from "@odux/engine-web";
import type { Fingerprint, Flow, ShownAttribute, TargetingRule } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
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
  routeTo,
  running,
  the,
  welcome,
} from "../../test/guide.ts";
import type { Page } from "../../test/page.ts";
import { reported } from "../../test/step.ts";
import type { PlayOptions } from "./player.ts";

// What the page shows of its user, read for a flow that says where
// (`shownAttributes`): an app whose developer passes odux no plan shows it in
// its sidebar, and a guide for one plan is held against the words there.

/**
 * An app whose sidebar shows the workspace and its plan under the
 * navigation, as many do, and a button named after the workspace.
 */
const sidebar = (plan: string | undefined, workspace = "Fernhill") => `
  <aside aria-label="Sidebar" style="position: absolute; left: 0; top: 0; width: 200px; padding: 16px">
    <nav aria-label="Main"><a id="invoices" href="#invoices">Invoices</a></nav>
    <div class="workspace">
      <p class="workspace-name" id="workspace">${workspace}</p>
      ${plan === undefined ? "" : `<p class="plan" id="plan">${plan}</p>`}
    </div>
  </aside>`;
const withPlan = (plan: string | undefined, workspace = "Fernhill") => `
  ${sidebar(plan, workspace)}
  <main style="position: absolute; left: 280px; top: 120px">
    <h1 id="heading">Overview</h1>
    <button id="settings">${workspace} settings</button>
  </main>`;

/**
 * The fingerprint of an element that is read, as the picker will make it of
 * what capture takes: without its name and its text, which are what is read,
 * and without its route, since a sidebar is on every page.
 */
function forItsText(element: Element): Fingerprint {
  const captured = captureFingerprint(element);
  const signals = { ...captured.signals };
  delete signals.accessibleName;
  delete signals.textNormalized;
  delete signals.routePattern;
  delete signals.routeTemplate;
  return { ...captured, signals };
}

/** An attribute read from a control of the author's page. */
const shownOn = (page: Page, id: string, attribute = id): ShownAttribute => ({
  attribute,
  target: forItsText(the(page, id)),
});

/** The plan, read where the author's sidebar shows it. Their own is the Pro plan. */
const plan = async (): Promise<ShownAttribute> =>
  shownOn(await openApp(withPlan("Pro plan")), "plan");

const attribute = (
  name: string,
  operator: "equals" | "not_equals",
  value: string | number | boolean,
): TargetingRule => ({ type: "user_attribute", attribute: name, operator, value });
const onPro = attribute("plan", "equals", "Pro plan");

/** A flow of one step that points at nothing, which reads these attributes from the page. */
const reading = (
  id: string,
  shownAttributes: readonly ShownAttribute[],
  targeting: readonly TargetingRule[],
  more: Partial<Flow> = {},
): Flow => ({
  ...flowOf(id, [{ ...welcome, id: `${id}-welcome` }], targeting),
  schemaVersion: 4,
  shownAttributes: [...shownAttributes],
  ...more,
});

/** What the engine said of each attribute's element, as the player's caller hears it. */
const told = (heard: string[]): Pick<PlayOptions, "onShown"> => ({
  onShown: (at, outcome) => {
    const said =
      outcome.status === "abstained"
        ? outcome.reason
        : `${outcome.tier}${outcome.followed ? ", flagged" : ""}`;
    heard.push(`${at.flow} ${at.attribute}: ${said}`);
  },
});

describe("a flow with a rule on an attribute it reads from the page", () => {
  it("starts for a user whose page shows the rule's value, though the app said nothing of them", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Pro plan", "Okapi Works"));

    const { root, player } = playOn(page, [reading("tour", [shown], [onPro])]);

    expect(drawn(root)).toEqual(["modal"]);
    expect(player.heldBack).toEqual([]);
  });

  it("doesn't start for a user whose page shows another, and names the rule as one the user fails", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Free plan"));

    const { root, player } = playOn(page, [reading("tour", [shown], [onPro])]);

    expect(drawn(root)).toEqual([]);
    // Not missing: the page showed a plan, and it is another.
    expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule: onPro }]);
  });

  it.each([
    { operator: "equals", value: "Pro plan", plays: true },
    { operator: "equals", value: "Enterprise plan", plays: false },
    { operator: "not_equals", value: "Enterprise plan", plays: true },
    { operator: "not_equals", value: "Pro plan", plays: false },
    // As an attribute the app passes is compared: by its case.
    { operator: "equals", value: "pro plan", plays: false },
    { operator: "not_equals", value: "pro plan", plays: true },
  ] as const)(
    "$operator $value, on a page that shows Pro plan: plays is $plays",
    async ({ operator, value, plays }) => {
      const shown = await plan();
      const page = await openApp(withPlan("Pro plan"));

      const { root } = playOn(page, [
        reading("tour", [shown], [attribute("plan", operator, value)]),
      ]);

      expect(drawn(root)).toEqual(plays ? ["modal"] : []);
    },
  );

  it("reads the words as the page writes them: whitespace made one space, and the ends trimmed", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("\n      Pro\n      plan\n    "));

    const { root } = playOn(page, [reading("tour", [shown], [onPro])]);

    expect(drawn(root)).toEqual(["modal"]);
  });

  it.each([
    { shows: "5", value: 5 },
    { shows: "true", value: true },
  ])(
    "is always text: a page that shows $shows is not held to equal the $value of another type",
    async ({ shows, value }) => {
      const seats = shownOn(await openApp(withPlan("12")), "plan", "seats");
      const page = await openApp(withPlan(shows));

      const number = playOn(page, [
        reading("tour", [seats], [attribute("seats", "equals", value)]),
      ]);
      expect(drawn(number.root)).toEqual([]);
      number.player.stop();

      const text = playOn(page, [reading("tour", [seats], [attribute("seats", "equals", shows)])]);
      expect(drawn(text.root)).toEqual(["modal"]);
    },
  );

  it.each(["equals", "not_equals"] as const)(
    "%s, on a page that doesn't show the attribute: the flow doesn't start, and the rule is named as missing it",
    async (operator) => {
      const shown = await plan();
      const rule = attribute("plan", operator, "Enterprise plan");
      // The sidebar, with the workspace's name and no plan under it.
      const page = await openApp(withPlan(undefined));

      const { root, player } = playOn(page, [reading("tour", [shown], [rule])]);

      expect(drawn(root)).toEqual([]);
      expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule, missing: true }]);
    },
  );

  it.each(["equals", "not_equals"] as const)(
    "%s, where the label is there and shows nothing yet: no value, and the flow doesn't start",
    async (operator) => {
      const shown = await plan();
      const rule = attribute("plan", operator, "Enterprise plan");
      const page = await openApp(withPlan("   "));

      const { root, player } = playOn(page, [reading("tour", [shown], [rule])]);

      expect(drawn(root)).toEqual([]);
      expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule, missing: true }]);
    },
  );

  it("starts once the app has drawn the label, on a page that had none when the guide was played", async () => {
    const shown = await plan();
    const page = await openApp(withPlan(undefined));
    const { root } = playOn(page, [reading("tour", [shown], [onPro])]);
    expect(drawn(root)).toEqual([]);

    // The app's shell renders once its user's data has loaded.
    the(page, "workspace").insertAdjacentHTML("afterend", `<p class="plan" id="plan">Pro plan</p>`);

    await expect.poll(() => drawn(root)).toEqual(["modal"]);
  });

  it("starts when the page writes another plan into the label, as it does for a workspace switched with no page load", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Free plan"));
    const { root, player } = playOn(page, [reading("tour", [shown], [onPro])]);
    expect(drawn(root)).toEqual([]);

    the(page, "plan").textContent = "Pro plan";

    await expect.poll(() => drawn(root)).toEqual(["modal"]);
    expect(player.heldBack).toEqual([]);
  });

  it("starts when a framework writes the label's text in place, node by node", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Free plan"));
    const { root } = playOn(page, [reading("tour", [shown], [onPro])]);
    const written = the(page, "plan").firstChild;
    if (!written) throw new Error("The label has no text.");

    // React changes a text node's data, and leaves the node where it is.
    written.nodeValue = "Pro plan";

    await expect.poll(() => drawn(root)).toEqual(["modal"]);
  });

  it("is read on every page of the app: a flow for the settings starts there for a user on its plan", async () => {
    const shown = await plan();
    const page = await openAppAt("/customers");
    page.document.body.insertAdjacentHTML("afterbegin", sidebar("Pro plan"));
    const onSettings: TargetingRule = { type: "route", pattern: `${appHome}/settings` };
    const { root } = playOn(page, [reading("tour", [shown], [onSettings, onPro])]);
    expect(drawn(root)).toEqual([]);

    routeTo(page, "/settings");

    await expect.poll(() => drawn(root)).toEqual(["modal"]);
  });

  it("is not held again once the guide has started: it plays on though the page then shows another plan", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Pro plan"));
    const { root } = playOn(page, [reading("tour", [shown], [onPro])]);
    expect(drawn(root)).toEqual(["modal"]);

    the(page, "plan").textContent = "Free plan";
    await reported(page);

    expect(drawn(root)).toEqual(["modal"]);
  });

  it("beside the guide, is on the page only while the page shows its plan, and is back when it does again", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Pro plan"));
    const banner = reading("banner", [shown], [onPro], {
      plays: "alongside",
      steps: [{ type: "banner", id: "news", body: "Card payments are coming." }],
    });
    const { root, player } = playOn(page, [banner]);
    expect(root.querySelectorAll(".banner")).toHaveLength(1);

    the(page, "plan").textContent = "Free plan";
    await expect.poll(() => root.querySelectorAll(".banner")).toHaveLength(0);
    expect(player.heldBack).toEqual([{ flow: "banner", index: 0, rule: onPro }]);

    the(page, "plan").remove();
    await expect
      .poll(() => player.heldBack)
      .toEqual([{ flow: "banner", index: 0, rule: onPro, missing: true }]);
    expect(root.querySelectorAll(".banner")).toHaveLength(0);

    the(page, "workspace").insertAdjacentHTML("afterend", `<p class="plan" id="plan">Pro plan</p>`);
    await expect.poll(() => root.querySelectorAll(".banner")).toHaveLength(1);
  });
});

describe("what the page shows, beside what the app passes", () => {
  it("stands in for the app's value of the same name: a rule written against the page's words isn't held against the app's", async () => {
    // The app passes `enterprise`, and its sidebar reads "Enterprise plan".
    // An upgrade offer for everyone not on "Enterprise plan" would go to
    // every Enterprise user if the app's word were the one compared.
    const shown = await plan();
    const offer = attribute("plan", "not_equals", "Enterprise plan");
    const page = await openApp(withPlan("Enterprise plan"));

    const { root, player } = playOn(page, [reading("offer", [shown], [offer])], {
      user: { name: "Kofi Mensah", plan: "enterprise" },
    });

    expect(drawn(root)).toEqual([]);
    expect(player.heldBack).toEqual([{ flow: "offer", index: 0, rule: offer }]);
  });

  it.each(["equals", "not_equals"] as const)(
    "is not made up for by the app's value where the page doesn't show it: %s doesn't hold",
    async (operator) => {
      const shown = await plan();
      const rule = attribute("plan", operator, operator === "equals" ? "pro" : "Enterprise plan");
      const page = await openApp(withPlan(undefined));

      const { root, player } = playOn(page, [reading("tour", [shown], [rule])], {
        user: { plan: "pro" },
      });

      expect(drawn(root)).toEqual([]);
      expect(player.heldBack).toEqual([{ flow: "tour", index: 0, rule, missing: true }]);
    },
  );

  it("leaves the app's other attributes to the flow's rules: its plan from the page, its role from the app", async () => {
    const shown = await plan();
    const admin = attribute("admin", "equals", true);
    const page = await openApp(withPlan("Pro plan"));
    const { root, player } = playOn(page, [reading("tour", [shown], [onPro, admin])]);
    expect(player.heldBack).toEqual([{ flow: "tour", index: 1, rule: admin, missing: true }]);

    player.identify({ admin: true, plan: "free" });

    expect(drawn(root)).toEqual(["modal"]);
  });

  it("is one flow's: a flow that reads none is held against what the app passes, on the same page", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Pro plan"));
    const appsWord = attribute("plan", "equals", "pro");
    const byApp = flowOf("by-app", [{ ...welcome, id: "by-app-welcome" }], [appsWord]);

    const { player } = playOn(page, [reading("by-page", [shown], [appsWord]), byApp], {
      user: { plan: "pro" },
    });

    expect(player.at).toEqual({ flow: "by-app", step: "by-app-welcome" });
    expect(player.heldBack).toEqual([{ flow: "by-page", index: 0, rule: appsWord }]);
  });

  it("reads the first where a flow names an attribute twice", async () => {
    const authors = await openApp(withPlan("Pro plan"));
    const twice = [shownOn(authors, "plan"), shownOn(authors, "workspace", "plan")];
    const page = await openApp(withPlan("Pro plan", "Okapi Works"));

    const first = playOn(page, [reading("tour", twice, [onPro])]);
    expect(drawn(first.root)).toEqual(["modal"]);
    first.player.stop();

    const second = playOn(page, [
      reading("tour", twice, [attribute("plan", "equals", "Okapi Works")]),
    ]);
    expect(drawn(second.root)).toEqual([]);
  });

  it("reads by the fingerprint made on the web, and has no value where a flow holds only another platform's", async () => {
    const { attribute: name, target } = await plan();
    const ios: Fingerprint = { ...target, platform: "ios" };
    const page = await openApp(withPlan("Pro plan"));

    const beside = playOn(page, [
      reading("tour", [{ attribute: name, target: ios, alternates: [target] }], [onPro]),
    ]);
    expect(drawn(beside.root)).toEqual(["modal"]);
    beside.player.stop();

    // The same label, said to be an iPhone app's: never looked for here.
    const only = playOn(page, [reading("tour", [{ attribute: name, target: ios }], [onPro])]);
    expect(drawn(only.root)).toEqual([]);
    expect(only.player.heldBack).toEqual([{ flow: "tour", index: 0, rule: onPro, missing: true }]);
  });
});

describe("a step on a control named after what the page shows", () => {
  /** The step its author made on the button named after their workspace, Fernhill. */
  async function settingsStep() {
    const authors = await openApp(withPlan("Pro plan", "Fernhill"));
    return {
      shown: shownOn(authors, "workspace", "company"),
      step: {
        type: "tooltip" as const,
        id: "settings",
        body: "Your workspace's settings are here.",
        target: captureFingerprint(the(authors, "settings"), { user: { company: "Fernhill" } }),
      },
    };
  }
  const tiers = (outcomes: string[]): Pick<PlayOptions, "onOutcome"> => ({
    onOutcome: (_, outcome) => {
      outcomes.push(outcome.status === "resolved" ? outcome.tier : outcome.reason);
    },
  });
  const tour = (shown: ShownAttribute, step: Flow["steps"][number]): Flow => ({
    ...flowOf("tour", [step]),
    schemaVersion: 4,
    shownAttributes: [shown],
  });

  it("is looked for under the viewer's own, read from their page: found as captured, though the app said nothing", async () => {
    const { shown, step } = await settingsStep();
    const page = await openApp(withPlan("Pro plan", "Okapi Works"));
    const outcomes: string[] = [];

    const { root } = playOn(page, [tour(shown, step)], tiers(outcomes));

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(outcomes).toEqual(["exact"]);
  });

  it("is looked for under the viewer's own when they pick its guide from a checklist, having ended it before", async () => {
    const { shown, step } = await settingsStep();
    const page = await openApp(withPlan("Pro plan", "Okapi Works"));
    const outcomes: string[] = [];
    const checklist: Flow = {
      ...flowOf("setup", [
        {
          type: "checklist",
          id: "list",
          title: "Set up",
          items: [{ flowId: "tour", label: "Find your settings" }],
        },
      ]),
      schemaVersion: 6,
    };
    // A flow that has ended reads nothing of the page, until it is asked for.
    const ended = memory(JSON.stringify({ completed: ["tour"], dismissed: [] }));
    const { root } = playOn(page, [checklist, tour(shown, step)], { ...tiers(outcomes), ended });
    expect(root.querySelector(".tooltip")).toBeNull();
    expect(outcomes).toEqual([]);

    root.querySelector<HTMLElement>("button.line")?.click();
    await reported(page);

    expect(root.querySelector(".tooltip")).not.toBeNull();
    expect(outcomes.at(-1)).toBe("exact");
  });

  it("is looked for again when the page shows another workspace, and not when it writes the same again", async () => {
    const { shown, step } = await settingsStep();
    const page = await openApp(withPlan("Pro plan", "Okapi Works"));
    const outcomes: string[] = [];
    const { root } = playOn(page, [tour(shown, step)], tiers(outcomes));
    const tooltip = root.querySelector(".tooltip");

    the(page, "workspace").textContent = "Okapi Works";
    await reported(page);
    expect(root.querySelector(".tooltip")).toBe(tooltip);
    expect(outcomes).toEqual(["exact"]);

    // The user switches workspace: the sidebar and the button are written again.
    the(page, "workspace").textContent = "Larkfield";
    the(page, "settings").textContent = "Larkfield settings";
    await expect.poll(() => outcomes.at(-1)).toBe("exact");
    expect(root.querySelector(".tooltip")).not.toBe(tooltip);
    expect(drawn(root)).toEqual(["tooltip"]);
  });
});

describe("what the caller hears of an attribute's element", () => {
  it("each thing the engine says of it, for each flow that reads it, and never its text", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Pro plan"));
    const heard: string[] = [];
    const spoken: unknown[] = [];

    playOn(page, [reading("tour", [shown], [onPro]), reading("offer", [shown], [onPro])], {
      ...told(heard),
      onChange: (at) => spoken.push(at),
    });
    expect(heard).toEqual(["tour plan: exact", "offer plan: exact"]);

    the(page, "plan").remove();
    await expect.poll(() => heard.length).toBe(4);
    expect(heard.slice(2)).toEqual(["tour plan: too_weak", "offer plan: too_weak"]);
    expect(JSON.stringify(spoken)).not.toContain("Pro plan");
  });

  it("nothing more of a flow that has ended, and still of the one that waits", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Pro plan"));
    const heard: string[] = [];
    const later = attribute("plan", "equals", "Team plan");
    const { root } = playOn(
      page,
      [reading("tour", [shown], [onPro]), reading("offer", [shown], [later])],
      told(heard),
    );
    button(root, "next").click();
    heard.length = 0;

    the(page, "plan").remove();

    await expect.poll(() => heard).toEqual(["offer plan: too_weak"]);
  });
});

describe("what reading the page leaves running, and where it keeps what it read", () => {
  it("two observers of its own for a label on the page, one for a label that isn't, and nothing once its flow has ended", async () => {
    const shown = await plan();
    const there = await openApp(withPlan("Free plan"));
    const left = running(there);
    const waiting = playOn(there, [reading("tour", [shown], [onPro])]);
    // The engine's, of the page, and one of the label's own text, beside the
    // one that reads the page's address for any flow that waits.
    expect(left()).toEqual({ observers: 3, timers: 0, frames: 0 });

    the(there, "plan").remove();
    await reported(there);
    expect(left()).toEqual({ observers: 2, timers: 0, frames: 0 });

    the(there, "workspace").insertAdjacentHTML(
      "afterend",
      `<p class="plan" id="plan">Pro plan</p>`,
    );
    await expect.poll(() => drawn(waiting.root)).toEqual(["modal"]);
    // The guide plays, and no flow waits for an address.
    expect(left()).toEqual({ observers: 2, timers: 0, frames: 0 });

    button(waiting.root, "next").click();
    expect(left()).toEqual(nothing);
  });

  it("the same for two flows that read the same label as for one: they share a look", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Free plan"));
    const left = running(page);

    playOn(page, [reading("tour", [shown], [onPro]), reading("offer", [shown], [onPro])]);

    expect(left()).toEqual({ observers: 3, timers: 0, frames: 0 });
  });

  it("a look of its own for a flow that looks by other weights", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Free plan"));
    const left = running(page);
    const tuned = reading("offer", [shown], [onPro], { engine: { weights: { low: 0.5 } } });

    playOn(page, [reading("tour", [shown], [onPro]), tuned]);

    expect(left()).toEqual({ observers: 5, timers: 0, frames: 0 });
  });

  it(
    "looks again for a label that isn't there on a hundredth of the main thread: a slow look isn't followed by another within a second",
    { timeout: 40_000 },
    async () => {
      const shown = await plan();
      const page = await openApp(withPlan(undefined));
      // Counts each look at the whole page, and makes one of them slow, as a
      // long page is on a slow phone.
      let looks = 0;
      let slow = false;
      const walk = page.document.createTreeWalker.bind(page.document);
      vi.spyOn(page.document, "createTreeWalker").mockImplementation((...args) => {
        if (args[0] === page.document) {
          looks += 1;
          const until = performance.now() + (slow ? 30 : 0);
          slow = false;
          while (performance.now() < until) {
            // Busy, as the main thread is while it walks.
          }
        }
        return walk(...args);
      });
      onTestFinished(() => {
        vi.restoreAllMocks();
      });
      playOn(page, [reading("tour", [shown], [onPro])]);
      expect(looks).toBe(1);

      slow = true;
      the(page, "heading").after(page.document.createElement("p"));
      await reported(page);
      expect(looks).toBe(2);

      // A step's share has 100 ms saved up and would look again at once. A
      // hundredth has 10 ms, and repays the 20 ms it overdrew in 2 seconds.
      the(page, "heading").after(page.document.createElement("p"));
      await new Promise((done) => setTimeout(done, 1000));
      expect(looks).toBe(2);
      await expect.poll(() => looks, { timeout: 30_000, interval: 250 }).toBe(3);
    },
  );

  it("nothing once the player is stopped, and nothing starts afterwards", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Free plan"));
    const left = running(page);
    const { root, player } = playOn(page, [reading("tour", [shown], [onPro])]);

    player.stop();
    player.stop();

    expect(left()).toEqual(nothing);
    the(page, "plan").textContent = "Pro plan";
    await reported(page);
    expect(drawn(root)).toEqual([]);
    expect(left()).toEqual(nothing);
  });

  it("nothing of its own for a flow that reads nothing: the one observer of the page's address, as before", async () => {
    const page = await openApp(withPlan("Pro plan"));
    const left = running(page);

    playOn(page, [flowOf("tour", [welcome], [attribute("plan", "equals", "pro")])]);

    expect(left()).toEqual({ observers: 1, timers: 0, frames: 0 });
  });

  it("in the page alone: what it read is in neither store the player keeps", async () => {
    const shown = await plan();
    const page = await openApp(withPlan("Pro plan"));
    const [store, ended] = [memory(), memory()];

    const { root } = playOn(page, [reading("tour", [shown], [onPro])], { store, ended });
    expect(drawn(root)).toEqual(["modal"]);
    button(root, "next").click();

    const kept = JSON.stringify([store.kept(), ended.kept()]);
    expect(kept).toContain("tour");
    expect(kept).not.toContain("Pro plan");
    for (const storage of [page.window.localStorage, page.window.sessionStorage]) {
      expect(JSON.stringify({ ...storage })).not.toContain("Pro plan");
    }
  });
});
