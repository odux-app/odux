import { captureFingerprint } from "@odux/engine-web";
import type { Flow, TooltipStep } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { server, userEvent } from "vitest/browser";
import {
  app,
  beaconOn,
  button,
  drawn,
  flowOf,
  memory,
  nothing,
  openApp,
  playOn,
  running,
  the,
  theTooltip,
  tooltipOn,
  welcome,
  type Playing,
} from "../../test/guide.ts";
import { hostile } from "../../test/hostile.ts";
import { look, type Page } from "../../test/page.ts";
import { dialog, dialogCss, flush, nextFrame, reported, setDialog } from "../../test/step.ts";
import { addInline, served } from "../../test/strict.ts";
import { mountHost } from "../ui/host.ts";
import { play } from "./player.ts";
import { key, readKept, type Place, type Store } from "../progress/progress.ts";

// A guide played on a customer's page, 1024 by 768. Each test opens a page of
// a small app, makes a flow from its controls as an author's picks would,
// plays it, then does what a user does and reads which step is on screen.

/** The key that moves keyboard focus to the next control, in Safari too (beacon.test.ts). */
const toNext = server.browser === "webkit" ? "{Alt>}{Tab}{/Alt}" : "{Tab}";

describe("a flow of a tooltip, a modal and a beacon", () => {
  it("plays from its first step to its last, one step at a time, and then is gone", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), welcome, beaconOn(page, "invite")]);
    const { root, player, seen } = playOn(page, [flow]);

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(theTooltip(root).textContent).toContain("This is new.");
    expect(player.at).toEqual({ flow: "tour", step: "new" });

    button(root, "next").click();
    expect(drawn(root)).toEqual(["modal"]);
    expect(root.querySelector("dialog")?.textContent).toContain("Welcome to Pennywell");
    expect(player.at).toEqual({ flow: "tour", step: "welcome" });

    button(root, "next").click();
    expect(drawn(root)).toEqual(["beacon"]);
    button(root, "beacon").click();
    expect(drawn(root)).toEqual(["beacon", "hint"]);
    expect(root.querySelector(".hint")?.textContent).toContain("This is invite.");
    expect(player.at).toEqual({ flow: "tour", step: "invite" });

    button(root, "next").click();
    expect(drawn(root)).toEqual([]);
    expect(player.at).toBeUndefined();
    expect(seen).toEqual(["new", "welcome", "invite", undefined]);

    // Gone for good: the page going on changing brings nothing back.
    the(page, "new").replaceWith(the(page, "new").cloneNode(true));
    await reported(page);
    expect(drawn(root)).toEqual([]);
  });

  it("says Next on every step but the last, and Done there", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), welcome, beaconOn(page, "invite")]);
    const { root } = playOn(page, [flow]);

    expect(button(root, "next").textContent).toBe("Next");
    button(root, "next").click();
    expect(button(root, "next").textContent).toBe("Next");
    button(root, "next").click();
    button(root, "beacon").click();
    expect(button(root, "next").textContent).toBe("Done");
  });

  it("says what it is given in place of Next, Done and Close", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [welcome, tooltipOn(page, "new")]);
    const labels = { next: "Weiter", done: "Fertig", close: "Schließen" };
    const { root } = playOn(page, [flow], { labels });

    expect(button(root, "next").textContent).toBe("Weiter");
    expect(button(root, "close").getAttribute("aria-label")).toBe("Schließen");
    button(root, "next").click();
    expect(button(root, "next").textContent).toBe("Fertig");
    expect(button(root, "close").getAttribute("aria-label")).toBe("Schließen");
  });

  it("shows markup in a label as the words it is, and adds no element for it", async () => {
    const page = await openApp();
    const labels = { next: "<b>Next</b> <img src=x>", close: '"><i>Close</i>' };
    const { root } = playOn(page, [flowOf("tour", [tooltipOn(page, "new"), welcome])], { labels });

    expect(button(root, "next").textContent).toBe(labels.next);
    expect(button(root, "close").getAttribute("aria-label")).toBe(labels.close);
    expect(root.querySelector("b, img, i")).toBeNull();
  });

  it("keeps the tooltip beside its element with its buttons in it, the cross clear of its words", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "new", { title: "Invoices", placement: "bottom" });
    const { root } = playOn(page, [flowOf("tour", [step, welcome])]);

    const tooltip = theTooltip(root).getBoundingClientRect();
    const element = the(page, "new").getBoundingClientRect();
    expect(theTooltip(root).dataset.side).toBe("bottom");
    expect(tooltip.top - element.bottom).toBeGreaterThan(0);
    expect(tooltip.top - element.bottom).toBeLessThan(16);

    const cross = button(root, "close").getBoundingClientRect();
    const next = button(root, "next").getBoundingClientRect();
    const title = root.querySelector(".title");
    if (!title) throw new Error("The tooltip has no title.");
    const words = page.document.createRange();
    words.selectNodeContents(title);
    // Inside the box, the cross in its top corner and the button under its words.
    expect(cross.right).toBeLessThan(tooltip.right);
    expect(cross.top).toBeGreaterThan(tooltip.top);
    expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(cross.left);
    expect(next.bottom).toBeLessThan(tooltip.bottom);
    // Three steps of the spacing scale under its words.
    expect(
      next.top - (root.querySelector(".body")?.getBoundingClientRect().bottom ?? 0),
    ).toBeCloseTo(12, 1);
    // Large enough to press.
    expect([cross.width, cross.height]).toEqual([24, 24]);
    expect(next.height).toBe(28);
  });

  it("breaks a title longer than the tooltip is wide, such as an address, short of the cross", async () => {
    const page = await openApp();
    // No space to wrap at, so every line is as long as the tooltip lets it be.
    const title =
      "https://app.pennywell.example/settings/billing/invoices/reminders/overdue-notices";
    const { root } = playOn(page, [flowOf("tour", [tooltipOn(page, "new", { title }), welcome])]);

    const cross = button(root, "close").getBoundingClientRect();
    const words = page.document.createRange();
    words.selectNodeContents(root.querySelector(".title") ?? root);
    const lines = Array.from(words.getClientRects());
    expect(new Set(lines.map((line) => line.top)).size).toBeGreaterThan(1);
    for (const line of lines) expect(line.right).toBeLessThanOrEqual(cross.left);
  });

  it("puts the cross and the button at the other side on a right-to-left page", async () => {
    const page = await openApp();
    page.document.documentElement.dir = "rtl";
    const step = tooltipOn(page, "export", { title: "Invoices", placement: "bottom" });
    const { root } = playOn(page, [flowOf("tour", [step, welcome])]);

    const tooltip = theTooltip(root).getBoundingClientRect();
    const cross = button(root, "close").getBoundingClientRect();
    const next = button(root, "next").getBoundingClientRect();
    const title = root.querySelector(".title");
    if (!title) throw new Error("The tooltip has no title.");
    const words = page.document.createRange();
    words.selectNodeContents(title);
    // Where a line ends, the left: 8px inside the tooltip's 1px border.
    expect(cross.left - tooltip.left).toBeCloseTo(8 + 1, 1);
    expect(words.getBoundingClientRect().left).toBeGreaterThanOrEqual(cross.right);
    expect(next.left - tooltip.left).toBeLessThan(tooltip.right - next.right);
  });
});

describe("moving on by the step's button", () => {
  it("moves on when its button is pressed, and at nothing else the user does", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const { root, player, seen } = playOn(page, [flow]);
    const here = { flow: "tour", step: "new" };

    // A click on the step's own element, on another control, on the page and
    // on the tooltip's words; a key with focus on the page; the page changing.
    the(page, "new").click();
    the(page, "export").click();
    page.document.body.click();
    theTooltip(root).click();
    the(page, "export").focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("n");
    the(page, "heading").textContent = "All invoices";
    await reported(page);
    expect(player.at).toEqual(here);
    expect(seen).toEqual(["new"]);

    button(root, "next").click();
    expect(player.at).toEqual({ flow: "tour", step: "invite" });
    expect(theTooltip(root).textContent).toContain("This is invite.");
  });

  it("moves on once when the button is pressed twice", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [
      tooltipOn(page, "new"),
      tooltipOn(page, "export"),
      tooltipOn(page, "invite"),
    ]);
    const { root, player, seen } = playOn(page, [flow]);

    const next = button(root, "next");
    next.click();
    // The button has gone with its step, and a press still in flight lands on it.
    next.click();

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(seen).toEqual(["new", "export"]);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("is what a step does that doesn't say, and what one that says button does", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [
      tooltipOn(page, "new"),
      tooltipOn(page, "export", { advance: "button" }),
      beaconOn(page, "invite"),
    ]);
    const { root, player } = playOn(page, [flow]);

    button(root, "next").click();
    button(root, "next").click();
    expect(player.at?.step).toBe("invite");
    button(root, "beacon").click();
    expect(button(root, "next").textContent).toBe("Done");
  });

  it("a modal moves on by its button and not by a click on it or on the page behind it", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [flowOf("tour", [welcome, tooltipOn(page, "new")])]);

    root.querySelector<HTMLElement>(".sheet")?.click();
    root.querySelector<HTMLElement>("dialog")?.click();
    the(page, "new").click();
    expect(player.at?.step).toBe("welcome");

    button(root, "next").click();
    expect(player.at?.step).toBe("new");
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("a beacon moves on by the button in its hint, and opening and closing the hint moves nothing", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [beaconOn(page, "invite"), tooltipOn(page, "new")]);
    const { root, player } = playOn(page, [flow]);

    button(root, "beacon").click();
    button(root, "beacon").click();
    button(root, "beacon").click();
    the(page, "export").focus();
    await userEvent.keyboard("{Escape}");
    the(page, "invite").click();
    expect(player.at?.step).toBe("invite");
    expect(drawn(root)).toEqual(["beacon"]);

    button(root, "beacon").click();
    button(root, "next").click();
    expect(player.at?.step).toBe("new");
  });
});

describe("moving on by a click on the step's element", () => {
  /** A flow whose first step moves on when the user clicks New invoice. */
  const byClick = (page: Page, more: Partial<TooltipStep> = {}) =>
    flowOf("tour", [
      tooltipOn(page, "new", { advance: "target_click", ...more }),
      tooltipOn(page, "invite"),
    ]);

  it("moves on when the user clicks the element, and the page still gets the click", async () => {
    const page = await openApp();
    const { root, player } = playOn(page, [byClick(page)]);
    const got: boolean[] = [];
    the(page, "new").addEventListener("click", (event) => got.push(event.defaultPrevented));

    the(page, "new").click();

    expect(player.at).toEqual({ flow: "tour", step: "invite" });
    expect(theTooltip(root).textContent).toContain("This is invite.");
    expect(got).toEqual([false]);
  });

  it("has no button for moving on, and moves at nothing else the user does", async () => {
    const page = await openApp();
    const { root, player, seen } = playOn(page, [byClick(page)]);

    expect(root.querySelector("button.next")).toBeNull();
    expect(root.querySelector("button.close")).not.toBeNull();
    the(page, "export").click();
    the(page, "invoices").click();
    page.document.body.click();
    theTooltip(root).click();
    the(page, "new").focus();
    await userEvent.keyboard("n");
    await userEvent.keyboard("{Escape}");
    the(page, "new").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    the(page, "new").dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    the(page, "heading").textContent = "All invoices";
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(seen).toEqual(["new"]);
  });

  it("moves on at a click on something inside the element, as on a button's icon", async () => {
    const page = await openApp();
    const { player } = playOn(page, [byClick(page)]);

    the(page, "plus").click();

    expect(player.at?.step).toBe("invite");
  });

  it.each([
    { key: "Enter", keys: "{Enter}" },
    { key: "Space", keys: " " },
  ])("moves on when the element is pressed from the keyboard with $key", async ({ keys }) => {
    const page = await openApp();
    const { player } = playOn(page, [byClick(page)]);

    the(page, "new").focus();
    await userEvent.keyboard(keys);

    expect(player.at?.step).toBe("invite");
  });

  it("moves on one step at one click, where the next step is on the same element and moves on by a click too", async () => {
    // "Open the menu", then "close it again": the click that ends the first
    // step is not the second step's click.
    const page = await openApp();
    const flow = flowOf("tour", [
      tooltipOn(page, "new", { advance: "target_click" }),
      tooltipOn(page, "new", { id: "new-again", advance: "target_click" }),
      tooltipOn(page, "invite"),
    ]);
    const { player, seen } = playOn(page, [flow]);

    the(page, "plus").click();
    expect(player.at?.step).toBe("new-again");

    the(page, "new").click();
    expect(player.at?.step).toBe("invite");
    expect(seen).toEqual(["new", "new-again", "invite"]);
  });

  it("hears the click though the app's own handler stops it going further", async () => {
    const page = await openApp();
    const { player } = playOn(page, [byClick(page)]);
    the(page, "new").addEventListener("click", (event) => {
      event.stopImmediatePropagation();
      event.preventDefault();
    });

    the(page, "new").click();

    expect(player.at?.step).toBe("invite");
  });

  it("hears the click on the identical node a framework put in the element's place", async () => {
    const page = await openApp();
    const { player } = playOn(page, [byClick(page)]);
    const old = the(page, "new");
    const replacement = old.cloneNode(true) as HTMLElement;
    old.replaceWith(replacement);
    await reported(page);

    // The node the step first found is no longer the step's element.
    old.click();
    expect(player.at?.step).toBe("new");

    replacement.click();
    expect(player.at?.step).toBe("invite");
  });

  it("hears a click on an element inside an iframe, which the page's own document never hears", async () => {
    // An embedded editor or report: a click inside a frame is an event of the
    // frame's document, and stops there.
    const inner = `<body style='margin: 0'><button id='insert' style='position: absolute; left: 40px; top: 30px'>Insert image</button></body>`;
    const page = await openApp(
      `${app}<iframe srcdoc="${inner}" style="position: absolute; left: 500px; top: 420px; width: 300px; height: 200px"></iframe>`,
    );
    const frame = page.document.querySelector("iframe");
    await expect.poll(() => frame?.contentDocument?.getElementById("insert")).toBeTruthy();
    const insert = frame?.contentDocument?.getElementById("insert");
    if (!insert) throw new Error("The frame has no #insert.");
    const step: TooltipStep = {
      type: "tooltip",
      id: "insert",
      body: "Add a picture.",
      target: captureFingerprint(insert),
      advance: "target_click",
    };
    const { player } = playOn(page, [flowOf("tour", [step, tooltipOn(page, "invite")])]);
    expect(player.at?.step).toBe("insert");
    const heardByThePage = vi.fn();
    page.document.addEventListener("click", heardByThePage, true);

    insert.click();

    expect(heardByThePage).not.toHaveBeenCalled();
    expect(player.at?.step).toBe("invite");
  });

  it("hears a click on an element inside a component's shadow root", async () => {
    // A design system's web component: the page's document hears the click
    // as one on the component, not on the button inside it.
    const page = await openApp(
      `${app}<div id="widget" style="position: absolute; left: 500px; top: 420px"></div>`,
    );
    const inside = the(page, "widget").attachShadow({ mode: "open" });
    inside.innerHTML = `<button id="upload">Upload a logo</button><button id="remove">Remove</button>`;
    const upload = inside.getElementById("upload");
    if (!upload) throw new Error("The component has no #upload.");
    const step: TooltipStep = {
      type: "tooltip",
      id: "upload",
      body: "Your logo goes on every invoice.",
      target: captureFingerprint(upload),
      advance: "target_click",
    };
    const { player } = playOn(page, [flowOf("tour", [step, tooltipOn(page, "invite")])]);
    expect(player.at?.step).toBe("upload");

    // Its neighbour in the same component is another element.
    inside.getElementById("remove")?.click();
    expect(player.at?.step).toBe("upload");

    upload.click();
    expect(player.at?.step).toBe("invite");
  });

  it("a beacon moves on at a click on its element, with no button in its hint", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [
      beaconOn(page, "invite", { advance: "target_click" }),
      tooltipOn(page, "new"),
    ]);
    const { root, player } = playOn(page, [flow]);

    button(root, "beacon").click();
    expect(drawn(root)).toEqual(["beacon", "hint"]);
    expect(root.querySelector("button.next")).toBeNull();
    expect(player.at?.step).toBe("invite");

    the(page, "invite").click();
    expect(player.at?.step).toBe("new");
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("ends the guide when its last step's element is clicked", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [welcome, tooltipOn(page, "new", { advance: "target_click" })]);
    const { root, player, seen } = playOn(page, [flow]);
    button(root, "next").click();

    the(page, "new").click();

    expect(player.at).toBeUndefined();
    expect(drawn(root)).toEqual([]);
    expect(seen).toEqual(["welcome", "new", undefined]);
  });
});

describe("ending the guide", () => {
  /** Whether a guide plays on a page opened next in the same tab. */
  async function playsNext(flow: Flow, store: Store): Promise<boolean> {
    const next = await openApp();
    const again = playOn(next, [flow], { store });
    return again.player.at !== undefined || drawn(again.root).length > 0;
  }

  it("the cross on a tooltip ends it: no later step shows, here or on the next page", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const store = memory();
    const { root, player, seen } = playOn(page, [flow], { store });

    button(root, "close").click();

    expect(drawn(root)).toEqual([]);
    expect(player.at).toBeUndefined();
    expect(seen).toEqual(["new", undefined]);
    the(page, "invite").click();
    await reported(page);
    expect(drawn(root)).toEqual([]);
    expect(await playsNext(flow, store)).toBe(false);
  });

  it("Escape ends it while keyboard focus is in the tooltip, and the page doesn't hear that key", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const { root, player } = playOn(page, [flow]);
    const heard = vi.fn();
    page.document.addEventListener("keydown", heard);

    button(root, "next").focus();
    await userEvent.keyboard("{Escape}");

    expect(player.at).toBeUndefined();
    expect(drawn(root)).toEqual([]);
    expect(heard).not.toHaveBeenCalled();
  });

  it("Escape with keyboard focus on the page ends nothing, and the page hears it", async () => {
    const page = await openApp();
    const { player } = playOn(page, [flowOf("tour", [tooltipOn(page, "new")])]);
    const heard = vi.fn();
    page.document.addEventListener("keydown", heard);

    the(page, "export").focus();
    await userEvent.keyboard("{Escape}");

    expect(player.at?.step).toBe("new");
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      how: "its cross",
      close: (root: ShadowRoot) => {
        button(root, "close").click();
        return Promise.resolve();
      },
    },
    { how: "Escape", close: () => userEvent.keyboard("{Escape}") },
  ])("closing a modal with $how ends it, and gives the page back", async ({ close }) => {
    const page = await openApp();
    const flow = flowOf("tour", [welcome, tooltipOn(page, "new")]);
    const store = memory();
    const { root, player, seen } = playOn(page, [flow], { store });
    the(page, "export").focus();

    await close(root);

    expect(drawn(root)).toEqual([]);
    expect(player.at).toBeUndefined();
    expect(seen).toEqual(["welcome", undefined]);
    expect(await playsNext(flow, store)).toBe(false);
  });

  it("the cross in a beacon's hint ends it, and Escape there only hides the hint", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [beaconOn(page, "invite"), tooltipOn(page, "new")]);
    const { root, player } = playOn(page, [flow]);

    button(root, "beacon").click();
    the(page, "export").focus();
    await userEvent.keyboard("{Escape}");
    expect(drawn(root)).toEqual(["beacon"]);
    expect(player.at?.step).toBe("invite");

    button(root, "beacon").click();
    button(root, "close").click();
    expect(drawn(root)).toEqual([]);
    expect(player.at).toBeUndefined();
  });

  it("Done on the last step ends it the same way: it doesn't start again on the next page", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new")]);
    const store = memory();
    const { root, player } = playOn(page, [flow], { store });

    button(root, "next").click();

    expect(player.at).toBeUndefined();
    expect(store.kept()).toEqual({ ended: ["tour"] });
    expect(await playsNext(flow, store)).toBe(false);
  });
});

describe("nothing of a guide is left running", () => {
  it("once the user has ended it: no observer, no timer and no frame, and no click is heard", async () => {
    const page = await openApp();
    const left = running(page);
    const flow = flowOf("tour", [
      tooltipOn(page, "new", { advance: "target_click" }),
      tooltipOn(page, "invite"),
    ]);
    const { root, player, seen } = playOn(page, [flow]);
    expect(left().observers).toBeGreaterThan(0);
    expect(left().frames).toBeGreaterThan(0);
    // The page changes just before, so the engine has work queued when the guide ends.
    the(page, "toolbar").append(page.document.createElement("button"));
    await Promise.resolve();

    button(root, "close").click();

    expect(left()).toEqual(nothing);
    the(page, "new").click();
    the(page, "new").replaceWith(the(page, "new").cloneNode(true));
    await new Promise((done) => setTimeout(done, 100));
    expect(left()).toEqual(nothing);
    expect(player.at).toBeUndefined();
    expect(seen).toEqual(["new", undefined]);
  });

  it("once it has played to its end", async () => {
    const page = await openApp();
    const left = running(page);
    const flow = flowOf("tour", [tooltipOn(page, "new"), welcome, beaconOn(page, "invite")]);
    const { root } = playOn(page, [flow]);

    button(root, "next").click();
    button(root, "next").click();
    button(root, "beacon").click();
    button(root, "next").click();

    expect(left()).toEqual(nothing);
  });

  /** Each way a step ends: what the user, or the player's caller, does. */
  const routes: {
    route: string;
    advance?: "target_click";
    end: (playing: Playing) => void | Promise<void>;
  }[] = [
    {
      route: "its button",
      end: ({ root }: Playing) => {
        button(root, "next").click();
      },
    },
    {
      route: "a click on its element",
      advance: "target_click",
      end: ({ page }: Playing) => {
        the(page, "new").click();
      },
    },
    {
      route: "its cross",
      end: ({ root }: Playing) => {
        button(root, "close").click();
      },
    },
    {
      route: "Escape",
      end: async ({ root }: Playing) => {
        root.querySelector<HTMLElement>(".tooltip")?.focus();
        await userEvent.keyboard("{Escape}");
      },
    },
    {
      route: "the player being stopped",
      end: ({ player }: Playing) => {
        player.stop();
      },
    },
  ];

  it.each(routes)("once a step has ended by $route", async ({ end, advance }) => {
    const page = await openApp();
    const left = running(page);
    const playing = playOn(page, [flowOf("tour", [tooltipOn(page, "new", { advance })])]);
    expect(drawn(playing.root)).toEqual(["tooltip"]);
    expect(left().observers).toBeGreaterThan(0);

    await end(playing);

    expect(drawn(playing.root)).toEqual([]);
    expect(left()).toEqual(nothing);
    // And nothing starts again when the page changes.
    the(page, "new").replaceWith(the(page, "new").cloneNode(true));
    await new Promise((done) => setTimeout(done, 100));
    expect(left()).toEqual(nothing);
  });

  it("once the player is stopped after a step's wait has run out: nothing more is told of it", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "invite");
    const panel = the(page, "invite").parentElement;
    const invite = the(page, "invite");
    invite.remove();
    const left = running(page);
    const timedOut: Place[] = [];
    const { root, player } = playOn(page, [flowOf("tour", [step])], {
      wait: 40,
      onTimedOut: (at) => timedOut.push(at),
    });
    await expect.poll(() => timedOut).toHaveLength(1);
    // Its wait is over, and it is still watching the page for its element.
    expect(left()).toMatchObject({ timers: 0 });
    expect(left().observers).toBeGreaterThan(0);

    player.stop();

    expect(left()).toEqual(nothing);
    panel?.append(invite);
    await reported(page);
    expect(drawn(root)).toEqual([]);
    expect(timedOut).toHaveLength(1);
    expect(left()).toEqual(nothing);
  });

  it("once the player is stopped while a step waits for an element that hasn't come", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "invite");
    the(page, "invite").remove();
    const left = running(page);
    const { root, player } = playOn(page, [flowOf("tour", [step])]);
    // Waiting: watching the page, with the step's wait running.
    expect(drawn(root)).toEqual([]);
    expect(left().observers).toBeGreaterThan(0);
    expect(left().timers).toBe(1);

    player.stop();
    player.stop();

    expect(left()).toEqual(nothing);
    expect(player.at).toBeUndefined();
  });
});

describe("one step at a time", () => {
  it("only the step on screen is anchored: moving on stops one anchoring and starts one", async () => {
    const page = await openApp();
    const left = running(page);
    const flow = flowOf("tour", [
      tooltipOn(page, "new"),
      tooltipOn(page, "export"),
      welcome,
      tooltipOn(page, "invite"),
    ]);
    const { root } = playOn(page, [flow]);
    const one = left();
    expect(one.observers).toBe(1);

    button(root, "next").click();
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);
    expect(left()).toEqual(one);

    // A modal points at nothing, and anchors nothing.
    button(root, "next").click();
    expect(left()).toEqual(nothing);

    button(root, "next").click();
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);
    expect(left()).toEqual(one);
  });

  it("draws one step, never the one before with it", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [
      tooltipOn(page, "new"),
      beaconOn(page, "export"),
      tooltipOn(page, "invite"),
    ]);
    const { root } = playOn(page, [flow]);

    button(root, "next").click();
    await reported(page);
    expect(drawn(root)).toEqual(["beacon"]);

    button(root, "beacon").click();
    button(root, "next").click();
    await reported(page);
    expect(drawn(root)).toEqual(["tooltip"]);
    expect(theTooltip(root).textContent).toContain("This is invite.");
  });
});

describe("across pages", () => {
  it("carries on at the same step on the next page loaded in the tab", async () => {
    const first = await openApp();
    const flow = flowOf("tour", [welcome, tooltipOn(first, "new"), tooltipOn(first, "invite")]);
    const store = memory();
    const before = playOn(first, [flow], { store });
    button(before.root, "next").click();
    button(before.root, "next").click();
    expect(store.kept()).toEqual({ at: { flow: "tour", step: "invite" }, ended: [] });

    // The page goes, with everything the snippet held in memory.
    before.player.stop();
    const second = await openApp();
    const after = playOn(second, [flow], { store });

    expect(after.player.at).toEqual({ flow: "tour", step: "invite" });
    expect(drawn(after.root)).toEqual(["tooltip"]);
    expect(theTooltip(after.root).textContent).toContain("This is invite.");
    expect(after.seen).toEqual(["invite"]);
  });

  it("keeps its place in the tab's own storage unless told otherwise", async () => {
    const first = await openApp();
    first.window.sessionStorage.removeItem(key);
    onTestFinished(() => {
      first.window.sessionStorage.removeItem(key);
    });
    const flow = flowOf("tour", [welcome, tooltipOn(first, "new")]);
    const host = mountHost(first.document);
    const before = play(host, [flow]);
    button(host.root, "next").click();
    before.stop();

    expect(JSON.parse(first.window.sessionStorage.getItem(key) ?? "null")).toEqual({
      at: { flow: "tour", step: "new" },
      ended: [],
    });
    const second = await openApp();
    const again = mountHost(second.document);
    const after = play(again, [flow]);
    onTestFinished(() => {
      after.stop();
    });
    expect(after.at).toEqual({ flow: "tour", step: "new" });
    expect(drawn(again.root)).toEqual(["tooltip"]);
  });

  it("has written its place down before the page hears the click that moved it on, as a link that loads a page needs", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [
      tooltipOn(page, "invoices", { advance: "target_click" }),
      tooltipOn(page, "new"),
    ]);
    const store = memory();
    playOn(page, [flow], { store });
    const atTheClick: unknown[] = [];
    the(page, "invoices").addEventListener("click", () => atTheClick.push(store.kept()));

    the(page, "invoices").click();

    expect(atTheClick).toEqual([{ at: { flow: "tour", step: "new" }, ended: [] }]);
  });

  it("shows the next step when its element arrives with no page load, as a router's change of page brings it", async () => {
    const page = await openApp();
    const onTheNextPage = tooltipOn(page, "invite");
    const panel = the(page, "invite").parentElement;
    the(page, "invite").remove();
    const flow = flowOf("tour", [
      tooltipOn(page, "invoices", { advance: "target_click" }),
      onTheNextPage,
    ]);
    const { root, player } = playOn(page, [flow]);

    the(page, "invoices").click();
    await reported(page);
    expect(player.at?.step).toBe("invite");
    expect(drawn(root)).toEqual([]);

    // The router draws the page the link leads to.
    const arrived = page.document.createElement("button");
    arrived.id = "invite";
    arrived.textContent = "Invite a teammate";
    panel?.append(arrived);
    await reported(page);

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(theTooltip(root).textContent).toContain("This is invite.");
  });

  it("starts from the top when the step it was on has left the flow", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const store = memory(JSON.stringify({ at: { flow: "tour", step: "removed" }, ended: [] }));

    const { player } = playOn(page, [flow], { store });

    expect(player.at).toEqual({ flow: "tour", step: "new" });
  });

  it("plays what it is given where the place kept is in a flow no longer played", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new")]);
    const store = memory(JSON.stringify({ at: { flow: "taken-down", step: "s" }, ended: ["old"] }));

    const { player } = playOn(page, [flow], { store });

    expect(player.at).toEqual({ flow: "tour", step: "new" });
    expect(store.kept()).toEqual({ at: { flow: "tour", step: "new" }, ended: ["old"] });
  });

  it.each([
    { held: "not JSON at all" },
    { held: JSON.stringify("a string") },
    { held: JSON.stringify({ at: { flow: 3 }, ended: "tour" }) },
    { held: JSON.stringify({ at: "tour", ended: [3, null] }) },
  ])("plays from the first step where the store holds $held", async ({ held }) => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);

    const { player } = playOn(page, [flow], { store: memory(held) });

    expect(player.at).toEqual({ flow: "tour", step: "new" });
  });

  it("plays on within the page where the store refuses every read and write", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const refusing: Store = {
      getItem: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      },
    };

    const { root, player } = playOn(page, [flow], { store: refusing });
    button(root, "next").click();

    expect(player.at).toEqual({ flow: "tour", step: "invite" });
  });

  it("plays on within the page where the browser refuses the tab's storage, as in a sandboxed frame", async () => {
    const page = await openApp();
    Object.defineProperty(page.window, "sessionStorage", {
      get: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const host = mountHost(page.document);

    const player = play(host, [flow]);
    onTestFinished(() => {
      player.stop();
    });
    button(host.root, "next").click();

    expect(player.at).toEqual({ flow: "tour", step: "invite" });
  });

  it.each([
    { held: "not JSON at all", kept: { beside: [], ended: [] } },
    { held: "null", kept: { beside: [], ended: [] } },
    { held: JSON.stringify("a string"), kept: { beside: [], ended: [] } },
    { held: JSON.stringify([1, 2]), kept: { beside: [], ended: [] } },
    {
      held: JSON.stringify({ at: { flow: "tour", step: 7 }, ended: [3, "first", null, "second"] }),
      kept: { beside: [], ended: ["first", "second"] },
    },
    {
      held: JSON.stringify({ at: { flow: "tour", step: "new", more: 1 }, ended: "tour" }),
      kept: { at: { flow: "tour", step: "new" }, beside: [], ended: [] },
    },
    {
      // The places of the flows beside the guide: each a flow and a step, and nothing else.
      held: JSON.stringify({
        beside: [{ flow: "tip", step: "export", more: 1 }, { flow: "news" }, "tip", null],
        ended: [],
      }),
      kept: { beside: [{ flow: "tip", step: "export" }], ended: [] },
    },
    { held: JSON.stringify({ beside: "tip", ended: [] }), kept: { beside: [], ended: [] } },
    {
      // The flows asked for beside the guide: each an id, and nothing else.
      held: JSON.stringify({ askedBeside: ["setup", 3, null, { flow: "news" }], ended: [] }),
      kept: { askedBeside: ["setup"], beside: [], ended: [] },
    },
    { held: JSON.stringify({ askedBeside: "setup", ended: [] }), kept: { beside: [], ended: [] } },
  ])("reads $held from the store as $kept", ({ held, kept }) => {
    // No flow asked for beside the guide, where the store names none.
    expect(readKept(memory(held))).toEqual({ askedBeside: [], ...kept });
  });

  it("plays on within the page with nowhere to keep its place, and starts again on the next", async () => {
    const first = await openApp();
    const flow = flowOf("tour", [tooltipOn(first, "new"), tooltipOn(first, "invite")]);
    const before = playOn(first, [flow], { store: null });
    button(before.root, "next").click();
    expect(before.player.at?.step).toBe("invite");
    before.player.stop();

    const after = playOn(await openApp(), [flow], { store: null });

    expect(after.player.at?.step).toBe("new");
  });
});

describe("which flow plays", () => {
  it("plays the first of two, and the second waits: not where the first ended, but on the next page", async () => {
    const page = await openApp();
    const first = flowOf("first", [tooltipOn(page, "new")]);
    const second = flowOf("second", [tooltipOn(page, "invite")]);
    const store = memory();
    const { root, player, seen } = playOn(page, [first, second], { store });
    expect(player.at).toEqual({ flow: "first", step: "new" });
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);

    button(root, "next").click();
    await reported(page);
    expect(player.at).toBeUndefined();
    expect(drawn(root)).toEqual([]);
    expect(seen).toEqual(["new", undefined]);

    const next = playOn(await openApp(), [first, second], { store });
    expect(next.player.at).toEqual({ flow: "second", step: "invite" });

    // Both have ended now, and neither starts again.
    button(next.root, "next").click();
    expect(store.kept()).toEqual({ ended: ["first", "second"] });
    const last = playOn(await openApp(), [first, second], { store });
    expect(last.player.at).toBeUndefined();
    expect(drawn(last.root)).toEqual([]);
  });

  it("carries on the flow the user is in the middle of, ahead of one before it in the list", async () => {
    const page = await openApp();
    const first = flowOf("first", [tooltipOn(page, "new")]);
    const second = flowOf("second", [tooltipOn(page, "export"), tooltipOn(page, "invite")]);
    const store = memory(JSON.stringify({ at: { flow: "second", step: "invite" }, ended: [] }));

    const { player } = playOn(page, [first, second], { store });

    expect(player.at).toEqual({ flow: "second", step: "invite" });
  });

  it("leaves out whole a flow that holds something this runtime doesn't know, and plays the next", async () => {
    const page = await openApp();
    const later = {
      ...flowOf("later", [tooltipOn(page, "new")]),
      steps: [tooltipOn(page, "new"), { type: "survey", id: "ask", body: "How was it?" }],
    };
    const known = flowOf("known", [tooltipOn(page, "invite")]);

    const { root, player } = playOn(page, [later, known]);

    expect(player.at).toEqual({ flow: "known", step: "invite" });
    expect(root.querySelectorAll(".tooltip")).toHaveLength(1);
  });

  it("plays nothing and starts nothing where there is no flow to play", async () => {
    const page = await openApp();
    const left = running(page);

    const none = playOn(page, []);
    const refused = playOn(page, [{ schemaVersion: 99 }, "not a flow", null]);

    expect(none.player.at).toBeUndefined();
    expect(refused.player.at).toBeUndefined();
    expect(drawn(none.root)).toEqual([]);
    expect(none.seen).toEqual([]);
    expect(left()).toEqual(nothing);
  });
});

describe("keyboard focus", () => {
  it("goes to the next step when the user pressed the button of the step before it", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [
      tooltipOn(page, "new"),
      tooltipOn(page, "invite", { title: "Your team" }),
    ]);
    const { root } = playOn(page, [flow]);

    button(root, "next").focus();
    await userEvent.keyboard("{Enter}");

    const tooltip = theTooltip(root);
    expect(tooltip.textContent).toContain("Your team");
    expect(root.activeElement).toBe(tooltip);
    // Where focus went shows, as it came there by the keyboard.
    const ring = page.window.getComputedStyle(tooltip);
    expect([ring.outlineStyle, ring.outlineWidth, ring.outlineOffset]).toEqual([
      "solid",
      "2px",
      "2px",
    ]);
    expect(ring.outlineColor).toBe("rgb(124, 77, 255)");
    // It takes focus from script, and is no stop of its own for the Tab key.
    expect(tooltip.tabIndex).toBe(-1);
    // A screen reader hears a dialog, by its title and then its body.
    expect(tooltip.getAttribute("role")).toBe("dialog");
    const named = (attribute: string) =>
      root.getElementById(tooltip.getAttribute(attribute) ?? "")?.textContent;
    expect(named("aria-labelledby")).toBe("Your team");
    expect(named("aria-describedby")).toBe("This is invite.");
  });

  it("names a tooltip with no title by its body", async () => {
    const page = await openApp();
    const { root } = playOn(page, [flowOf("tour", [tooltipOn(page, "new")])]);

    const tooltip = theTooltip(root);
    expect(root.getElementById(tooltip.getAttribute("aria-labelledby") ?? "")?.textContent).toBe(
      "This is new.",
    );
    expect(tooltip.hasAttribute("aria-describedby")).toBe(false);
  });

  it("reaches the button that moves on and then the cross, with the design system's focus ring", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), tooltipOn(page, "invite")]);
    const { root } = playOn(page, [flow]);
    button(root, "next").focus();
    await userEvent.keyboard("{Enter}");
    expect(root.activeElement).toBe(theTooltip(root));

    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(button(root, "next"));
    const ring = page.window.getComputedStyle(button(root, "next"));
    expect([ring.outlineStyle, ring.outlineWidth, ring.outlineOffset]).toEqual([
      "solid",
      "2px",
      "2px",
    ]);
    expect(ring.outlineColor).toBe("rgb(124, 77, 255)");

    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(button(root, "close"));
    const onCross = page.window.getComputedStyle(button(root, "close"));
    expect([onCross.outlineStyle, onCross.outlineWidth, onCross.outlineOffset]).toEqual([
      "solid",
      "2px",
      "2px",
    ]);
    expect(onCross.outlineColor).toBe("rgb(124, 77, 255)");
  });

  it("goes to a beacon's marker when the step before it was left by its button", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [tooltipOn(page, "new"), beaconOn(page, "invite")]);
    const { root } = playOn(page, [flow]);

    button(root, "next").focus();
    await userEvent.keyboard("{Enter}");

    expect(root.activeElement).toBe(button(root, "beacon"));
  });

  it("goes from a modal to the step after it", async () => {
    const page = await openApp();
    const { root } = playOn(page, [flowOf("tour", [welcome, tooltipOn(page, "new")])]);
    expect(root.activeElement).toBe(root.querySelector("dialog"));

    button(root, "next").click();

    expect(root.activeElement).toBe(theTooltip(root));
  });

  it("waits for a step whose element isn't there yet, and goes to it when it shows", async () => {
    const page = await openApp();
    const late = tooltipOn(page, "invite");
    const panel = the(page, "invite").parentElement;
    const invite = the(page, "invite");
    invite.remove();
    const { root } = playOn(page, [flowOf("tour", [tooltipOn(page, "new"), late])]);
    button(root, "next").focus();
    await userEvent.keyboard("{Enter}");
    expect(drawn(root)).toEqual([]);

    panel?.append(invite);
    await reported(page);

    expect(root.activeElement).toBe(theTooltip(root));
  });

  it("stays on the page when the guide moved on by a click on the page", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [
      tooltipOn(page, "new", { advance: "target_click" }),
      tooltipOn(page, "invite"),
    ]);
    const { root } = playOn(page, [flow]);

    the(page, "new").focus();
    the(page, "new").click();

    expect(theTooltip(root).textContent).toContain("This is invite.");
    expect(root.activeElement).toBeNull();
    expect(page.document.activeElement).toBe(the(page, "new"));
  });

  it.each([
    { kind: "tooltip", step: tooltipOn },
    { kind: "beacon", step: beaconOn },
  ])("is left alone by a $kind that shows as the page loads", async ({ kind, step }) => {
    const page = await openApp();
    the(page, "export").focus();

    const { root } = playOn(page, [flowOf("tour", [step(page, "new")])]);

    expect(drawn(root)).toEqual([kind]);
    expect(root.activeElement).toBeNull();
    expect(page.document.activeElement).toBe(the(page, "export"));
  });
});

describe("a step whose element isn't there", () => {
  /** Lets this long pass, on the clock the engine's own wait runs on. */
  const after = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

  it("and never comes: nothing shows, the caller is told once, and the guide waits at that step", async () => {
    const page = await openApp();
    const missing = tooltipOn(page, "invite");
    the(page, "invite").remove();
    const timedOut: Place[] = [];
    const store = memory();
    // A step after it whose element is on the page, and a second guide.
    const flows = [
      flowOf("tour", [missing, tooltipOn(page, "export")]),
      flowOf("news", [tooltipOn(page, "new")]),
    ];
    const { root, player, seen } = playOn(page, flows, {
      store,
      wait: 40,
      onTimedOut: (at) => timedOut.push(at),
    });
    expect(timedOut).toEqual([]);

    await expect.poll(() => timedOut).toEqual([{ flow: "tour", step: "invite" }]);
    // The page goes on changing, and the engine looks again each time. A
    // button of the step's name comes and goes in another part of the page:
    // not the step's, and near enough that the engine has something new to
    // say of the step each time, with its wait still over.
    for (const turn of [1, 2, 3]) {
      const namesake = page.document.createElement("button");
      namesake.textContent = "Invite a teammate";
      namesake.dataset.turn = String(turn);
      the(page, "toolbar").append(namesake);
      await reported(page);
      expect(drawn(root)).toEqual([]);
      namesake.remove();
      await reported(page);
    }

    // Told once. Not skipped to the step after it, not ended, and no other guide started.
    expect(timedOut).toEqual([{ flow: "tour", step: "invite" }]);
    expect(drawn(root)).toEqual([]);
    expect(player.at).toEqual({ flow: "tour", step: "invite" });
    expect(seen).toEqual(["invite"]);
    expect(store.kept()).toEqual({ at: { flow: "tour", step: "invite" }, ended: [] });
  });

  it("and comes after its wait has run out: it shows then, and the caller was told once", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "invite");
    const panel = the(page, "invite").parentElement;
    const invite = the(page, "invite");
    invite.remove();
    const timedOut: Place[] = [];
    const { root, player } = playOn(page, [flowOf("tour", [step])], {
      wait: 40,
      onTimedOut: (at) => timedOut.push(at),
    });
    await expect.poll(() => timedOut).toHaveLength(1);
    expect(drawn(root)).toEqual([]);

    panel?.append(invite);
    await reported(page);

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(player.at).toEqual({ flow: "tour", step: "invite" });
    expect(timedOut).toHaveLength(1);
  });

  it("and comes and goes, as a button on a carousel's slide does: it shows and hides with it, and no wait runs out while it keeps coming back", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "invite");
    const panel = the(page, "invite").parentElement;
    const invite = the(page, "invite");
    const timedOut: Place[] = [];
    const wait = 1000;
    const { root } = playOn(page, [flowOf("tour", [step])], {
      wait,
      onTimedOut: (at) => timedOut.push(at),
    });
    expect(drawn(root)).toEqual(["tooltip"]);

    // Gone for a sixth of its wait, eight times over: longer in all than
    // the wait, and never that long at once.
    for (let turn = 0; turn < 8; turn++) {
      invite.remove();
      await reported(page);
      expect(drawn(root)).toEqual([]);
      await after(wait / 6);

      panel?.append(invite);
      await reported(page);
      expect(drawn(root)).toEqual(["tooltip"]);
    }
    expect(timedOut).toEqual([]);

    // Gone for good: this wait does run out, and the caller is told of it.
    invite.remove();
    await expect.poll(() => timedOut, { timeout: wait * 4 }).toHaveLength(1);
    expect(drawn(root)).toEqual([]);

    // Each wait that runs out is told of, once: back, and gone again.
    panel?.append(invite);
    await reported(page);
    expect(drawn(root)).toEqual(["tooltip"]);
    invite.remove();
    await expect.poll(() => timedOut, { timeout: wait * 4 }).toHaveLength(2);
  });

  it("in a list that draws only the rows on screen: the player scrolls nothing, and the step shows once the user scrolls to its row", async () => {
    // Two hundred settings, of which the list draws the six in view. One of
    // them, far down, has the button the step points at.
    const page = await openApp(
      `<main style="position: absolute; left: 280px; top: 120px">
        <div id="list" role="list" aria-label="Settings" style="position: relative; width: 320px; height: 240px; overflow: auto">
          <div id="rows" style="position: relative; height: 8000px"></div>
        </div>
      </main>`,
    );
    const list = the(page, "list");
    const rows = the(page, "rows");
    const height = 40;
    const draw = () => {
      const first = Math.floor(list.scrollTop / height);
      rows.replaceChildren(
        ...Array.from({ length: 6 }, (_, place) => {
          const number = first + place + 1;
          const row = page.document.createElement("div");
          row.setAttribute("role", "listitem");
          row.style.cssText = `position: absolute; top: ${String((number - 1) * height)}px; height: ${String(height)}px`;
          row.textContent = `Setting ${String(number)}`;
          if (number === 121) {
            const reset = page.document.createElement("button");
            reset.id = "reset";
            reset.textContent = "Reset the weekly digest";
            row.append(reset);
          }
          return row;
        }),
      );
    };
    list.addEventListener("scroll", draw);
    const scrollTo = async (row: number) => {
      list.scrollTop = (row - 1) * height;
      // The list draws on its scroll event, which comes with the next frame.
      await nextFrame(page);
      await nextFrame(page);
    };
    draw();

    // The author picked the button with the list scrolled to its row.
    await scrollTo(120);
    const step = tooltipOn(page, "reset");
    await scrollTo(1);
    expect(page.document.getElementById("reset")).toBeNull();

    const timedOut: Place[] = [];
    const { root } = playOn(page, [flowOf("tour", [step])], {
      wait: 40,
      onTimedOut: (at) => timedOut.push(at),
    });
    await expect.poll(() => timedOut).toHaveLength(1);

    // Nothing shows, and the list is where its user left it.
    expect(drawn(root)).toEqual([]);
    expect(list.scrollTop).toBe(0);
    expect(page.window.scrollY).toBe(0);
    expect(page.document.getElementById("reset")).toBeNull();

    await scrollTo(120);
    await reported(page);

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(root.querySelector(".tooltip")?.textContent).toContain("This is reset.");
    expect(timedOut).toHaveLength(1);
  });
});

describe("a step whose element stays hidden", () => {
  // Its element is on the page and the engine finds it, and its user can't
  // see it. The player does for it what it does for an element that isn't
  // there: it waits, and tells its caller once the wait has run out.
  const after = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));
  /** The app's page with a dialog a class opens over all of it. */
  const openAppWithDialog = () => openApp(app + dialog, flush + dialogCss);

  it("under a dialog that never closes: nothing shows, the caller is told once and why, and the guide waits at that step", async () => {
    const page = await openAppWithDialog();
    const flows = [
      flowOf("tour", [tooltipOn(page, "invite"), tooltipOn(page, "export")]),
      flowOf("news", [tooltipOn(page, "new")]),
    ];
    setDialog(page, true);
    const hidden: [Place, string][] = [];
    const timedOut: Place[] = [];
    const store = memory();
    const { root, player, seen } = playOn(page, flows, {
      store,
      wait: 40,
      onHidden: (at, why) => hidden.push([at, why]),
      onTimedOut: (at) => timedOut.push(at),
    });
    expect(hidden).toEqual([]);

    await expect.poll(() => hidden).toEqual([[{ flow: "tour", step: "invite" }, "covered"]]);
    await after(200);

    // Told once, and as hidden: its element is there, so no wait for one ran out.
    expect(hidden).toHaveLength(1);
    expect(timedOut).toEqual([]);
    // Not skipped to the step after it, not ended, and no other guide started.
    expect(drawn(root)).toEqual([]);
    expect(player.at).toEqual({ flow: "tour", step: "invite" });
    expect(seen).toEqual(["invite"]);
    expect(store.kept()).toEqual({ at: { flow: "tour", step: "invite" }, ended: [] });
  });

  it("under a dialog that closes after its wait has run out: it shows then, and the caller was told once", async () => {
    const page = await openAppWithDialog();
    const step = tooltipOn(page, "invite");
    setDialog(page, true);
    const hidden: string[] = [];
    const { root, player } = playOn(page, [flowOf("tour", [step])], {
      wait: 40,
      onHidden: (_, why) => hidden.push(why),
    });
    await expect.poll(() => hidden).toEqual(["covered"]);
    expect(drawn(root)).toEqual([]);

    setDialog(page, false);
    await nextFrame(page);

    expect(drawn(root)).toEqual(["tooltip"]);
    expect(player.at).toEqual({ flow: "tour", step: "invite" });
    expect(hidden).toEqual(["covered"]);
  });

  it("under a menu that opens and closes: it hides and shows with it, and no wait runs out while it keeps coming back", async () => {
    const page = await openAppWithDialog();
    const hidden: string[] = [];
    const wait = 1000;
    const { root } = playOn(page, [flowOf("tour", [tooltipOn(page, "invite")])], {
      wait,
      onHidden: (_, why) => hidden.push(why),
    });
    expect(drawn(root)).toEqual(["tooltip"]);

    // Covered for a sixth of its wait, eight times over: longer in all than
    // the wait, and never that long at once.
    for (let turn = 0; turn < 8; turn++) {
      setDialog(page, true);
      await nextFrame(page);
      expect(drawn(root)).toEqual([]);
      await after(wait / 6);

      setDialog(page, false);
      await nextFrame(page);
      expect(drawn(root)).toEqual(["tooltip"]);
    }
    expect(hidden).toEqual([]);

    // Covered for good: this wait does run out, and the caller is told of it.
    setDialog(page, true);
    await expect.poll(() => hidden, { timeout: 3 * wait }).toEqual(["covered"]);
  });

  it("in a section that is collapsed: the caller is told it is clipped, and the step shows once the section opens", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "invite");
    const section = the(page, "invite").parentElement;
    if (!section) throw new Error("The button is in no section.");
    section.style.cssText += "; height: 0; overflow: hidden";
    const hidden: string[] = [];
    const { root } = playOn(page, [flowOf("tour", [step])], {
      wait: 40,
      onHidden: (_, why) => hidden.push(why),
    });

    await expect.poll(() => hidden).toEqual(["clipped"]);
    expect(drawn(root)).toEqual([]);

    section.style.height = "auto";
    await nextFrame(page);
    expect(drawn(root)).toEqual(["tooltip"]);
  });

  it("a beacon's element under a dialog: its caller is told the same", async () => {
    const page = await openAppWithDialog();
    const step = beaconOn(page, "invite");
    setDialog(page, true);
    const hidden: [Place, string][] = [];
    const { root } = playOn(page, [flowOf("tour", [step])], {
      wait: 40,
      onHidden: (at, why) => hidden.push([at, why]),
    });

    await expect.poll(() => hidden).toEqual([[{ flow: "tour", step: "invite" }, "covered"]]);
    expect(drawn(root)).toEqual([]);

    setDialog(page, false);
    await nextFrame(page);
    expect(drawn(root)).toEqual(["beacon"]);
  });

  it("is never scrolled to under the dialog, and is once the dialog closes", async () => {
    // The button is half out of the window's bottom edge, on a page that scrolls.
    const page = await openApp(
      `<div style="height: 3000px"><button id="invite" style="position: absolute; left: 400px; top: 748px; height: 40px">Invite a teammate</button></div>${dialog}`,
      flush + dialogCss,
    );
    const step = tooltipOn(page, "invite");
    setDialog(page, true);
    const { root } = playOn(page, [flowOf("tour", [step])], { wait: 40 });

    await after(150);
    expect(drawn(root)).toEqual([]);
    expect(page.window.scrollY).toBe(0);

    setDialog(page, false);
    await nextFrame(page);
    expect(drawn(root)).toEqual(["tooltip"]);
    expect(page.window.scrollY).toBeGreaterThan(0);
  });

  it("stopped while its element is hidden: nothing more is told of it, and nothing is left running", async () => {
    const page = await openAppWithDialog();
    const step = tooltipOn(page, "invite");
    setDialog(page, true);
    const left = running(page);
    const hidden: string[] = [];
    const { player } = playOn(page, [flowOf("tour", [step])], {
      wait: 80,
      onHidden: (_, why) => hidden.push(why),
    });
    await nextFrame(page);
    // The wait is counted in the step's own frames: no timer runs for it.
    expect(left()).toMatchObject({ timers: 0 });
    expect(left().frames).toBeGreaterThan(0);

    player.stop();

    expect(left()).toEqual(nothing);
    await after(250);
    expect(hidden).toEqual([]);
    expect(left()).toEqual(nothing);
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("plays a flow with its buttons, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const target = page.document.querySelector("#text");
    if (!target) throw new Error("The page has no text.");
    const flow = flowOf("tour", [
      { type: "tooltip", id: "text", body: "A step.", target: captureFingerprint(target) },
      welcome,
      { type: "beacon", id: "mark", body: "A hint.", target: captureFingerprint(target) },
    ]);
    const player = test.play([flow], { store: null });
    onTestFinished(() => {
      player.stop();
    });
    const { root } = test.host;

    expect(drawn(root)).toEqual(["tooltip"]);
    button(root, "next").click();
    expect(drawn(root)).toEqual(["modal"]);
    button(root, "next").click();
    button(root, "beacon").click();
    expect(drawn(root)).toEqual(["beacon", "hint"]);
    await nextFrame(page);
    button(root, "next").click();
    expect(player.at).toBeUndefined();

    // All the browser has to report is what this test adds now.
    const { added } = await addInline(page, test);
    const others = test.refused.filter(({ on }) => on === null || !added.includes(on));
    expect(others.map(({ what }) => what)).toEqual([]);
  });
});

describe("the page's CSS doesn't change how its buttons look", () => {
  /**
   * A customer's page: the kinds of element an app's screen is made of, one
   * of them a custom element. The step's element stays visible under CSS
   * that hides the page around it.
   */
  const content = `
    <main>
      <h1>Invoices</h1>
      <div id="note">3 invoices are overdue.</div>
      <p>INV-001 <x-badge>Paid</x-badge></p>
      <button id="new" style="visibility: visible">New invoice</button>
    </main>`;

  /** How the buttons of a tooltip and of a modal look on a page with this CSS, and the page's own content. */
  async function appearance(css: string) {
    const page = await openApp(content, css);
    const flow = flowOf("tour", [tooltipOn(page, "new", { title: "Invoices" }), welcome]);
    const { root } = playOn(page, [flow]);
    const size = (element: HTMLElement) => {
      const { transform, "drawn at": at, ...rest } = look(element);
      return {
        ...rest,
        at: at !== undefined,
        moved: transform !== "none",
        size: [element.offsetWidth, element.offsetHeight],
      };
    };
    const inTooltip = [button(root, "next"), button(root, "close")].map(size);
    // What a button is drawn from and no test here can see drawn: its colour under a pointer.
    const read = page.window.getComputedStyle(button(root, "next"));
    const tokens = ["--odux-accent-hover", "--odux-on-accent", "--odux-radius-md"].map((name) =>
      read.getPropertyValue(name).trim(),
    );
    button(root, "next").click();
    const inModal = [button(root, "next"), button(root, "close")].map(size);
    return {
      buttons: [...inTooltip, ...inModal],
      tokens,
      page: Array.from(page.document.querySelectorAll("main, main *"), look),
    };
  }

  const cases = [
    ...hostile,
    {
      case: "custom properties by odux's own names, on the page and on odux's own element",
      css: `:root { --odux-accent: rgb(255, 0, 0); --odux-on-accent: rgb(255, 0, 0); }
        odux-root {
          --odux-accent: rgb(255, 0, 0) !important;
          --odux-accent-hover: rgb(255, 0, 0) !important;
          --odux-on-accent: rgb(0, 0, 0) !important;
          --odux-radius-md: 0 !important;
          --odux-radius-sm: 0 !important;
        }
        button { margin: 3px; }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.buttons).toEqual(plain.buttons);
    expect(styled.tokens).toEqual(plain.tokens);
    expect(plain.tokens).toEqual(["#6a3df0", "#ffffff", "10px"]);
  });

  it("draws them from the design system's tokens", async () => {
    const page = await openApp();
    const { root } = playOn(page, [flowOf("tour", [tooltipOn(page, "new"), welcome])]);
    const next = page.window.getComputedStyle(button(root, "next"));
    const cross = page.window.getComputedStyle(button(root, "close"));

    // The one filled button of the step: accent, with the text that goes on it.
    expect(next.backgroundColor).toBe("rgb(124, 77, 255)");
    expect(next.color).toBe("rgb(255, 255, 255)");
    expect(next.borderTopLeftRadius).toBe("10px");
    expect([next.fontSize, next.lineHeight, next.fontWeight]).toEqual(["14px", "20px", "500"]);
    expect(cross.color).toBe("rgb(75, 85, 99)");
    expect(cross.borderTopLeftRadius).toBe("6px");

    button(root, "next").click();
    const inModal = page.window.getComputedStyle(button(root, "next"));
    expect([inModal.fontSize, inModal.lineHeight]).toEqual(["16px", "24px"]);
    expect(button(root, "next").offsetHeight).toBe(40);
  });
});
