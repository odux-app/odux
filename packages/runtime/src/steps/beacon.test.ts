import { captureFingerprint } from "@odux/engine-web";
import type { BeaconStep } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { commands, server, userEvent } from "vitest/browser";
import { hostile } from "../../test/hostile.ts";
import { html, look, open, type Page } from "../../test/page.ts";
import {
  dialog,
  dialogCss,
  flush,
  frameOf,
  nextFrame,
  rectIn,
  reported,
  setDialog,
  targetIn,
  viewportOf,
  type Rect,
} from "../../test/step.ts";
import { addInline, served } from "../../test/strict.ts";
import { showBeacon, type Beacon } from "./beacon.ts";
import { mountHost } from "../ui/host.ts";
import { gap } from "../ui/place.ts";

// A beacon step on a customer's page, 1024 by 768. Each test marks the
// step's element with data-target, captures its fingerprint as an author's
// pick would, shows the step, then does to the page what an app or its user
// does, and reads where the beacon and its hint are drawn.

/** The step's element: a button of an app's screen, placed where the test wants it. */
const button = (style: string) =>
  `<button data-target style="position: absolute; ${style}">Invite a teammate</button>`;

/** In the middle of the window, with room for a hint on every side. */
const inTheMiddle = button("left: 460px; top: 360px");

interface Shown {
  page: Page;
  target: Element;
  beacon: Beacon;
  /** The element odux added to the page, and its root, where the beacon is drawn. */
  host: HTMLElement;
  root: ShadowRoot;
}

/** Shows a beacon step for the page's marked element. Taken away when the test ends. */
function showOn(page: Page, step: Partial<BeaconStep> = {}): Shown {
  const target = targetIn(page.document);
  const host = mountHost(page.document);
  const beacon = showBeacon(host, {
    type: "beacon",
    id: "invite",
    title: "Working with others?",
    body: "Invite a teammate and they can send invoices too.",
    target: captureFingerprint(target),
    ...step,
  });
  onTestFinished(() => {
    beacon.remove();
  });
  return { page, target, beacon, host: host.element, root: host.root };
}

/** Opens a page with this body and shows a beacon step for its marked element. */
async function show(body: string, step: Partial<BeaconStep> = {}, css = flush): Promise<Shown> {
  return showOn(await open({ html: html(css, body) }), step);
}

/** The beacon in the root, or undefined while none is drawn. */
function drawnIn(root: ShadowRoot): HTMLButtonElement | undefined {
  return root.querySelector<HTMLButtonElement>("button.beacon") ?? undefined;
}

/** The beacon in the root, or a failed test. */
function theBeacon(root: ShadowRoot): HTMLButtonElement {
  const beacon = drawnIn(root);
  if (!beacon) throw new Error("No beacon is drawn.");
  return beacon;
}

/** The beacon's hint in the root, or undefined while it is closed. */
function hintIn(root: ShadowRoot): HTMLElement | undefined {
  return root.querySelector<HTMLElement>(".hint") ?? undefined;
}

/** The hint in the root, or a failed test. */
function theHint(root: ShadowRoot): HTMLElement {
  const hint = hintIn(root);
  if (!hint) throw new Error("No hint is drawn.");
  return hint;
}

const middleOf = (box: Rect) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });

/** The middle of a hint's arrow, or a failed test where it has none. */
function tipOf(hint: HTMLElement): { x: number; y: number } {
  const arrow = hint.querySelector<HTMLElement>(".arrow");
  if (!arrow || arrow.hidden) throw new Error("The hint has no arrow.");
  return middleOf(arrow.getBoundingClientRect());
}

/**
 * Expects the beacon's middle to be on a top corner of its element, to the
 * half pixel that drawing it at a whole one can cost. Returns where the two
 * are, for a test that expects more.
 */
function expectOnCorner({ page, target, root }: Shown, corner: "left" | "right" = "right") {
  const beacon: Rect = theBeacon(root).getBoundingClientRect();
  const element = rectIn(page, target);
  const middle = middleOf(beacon);
  expect(Math.abs(middle.x - element[corner])).toBeLessThanOrEqual(0.5);
  expect(Math.abs(middle.y - element.top)).toBeLessThanOrEqual(0.5);
  return { beacon, element };
}

/**
 * The key that moves keyboard focus to the next control. Safari's Tab
 * passes over buttons and links unless the user asked their system for
 * otherwise, and Option with Tab is its key for every control.
 */
const toNext = server.browser === "webkit" ? "{Alt>}{Tab}{/Alt}" : "{Tab}";

describe("on its element", () => {
  it("sits on the top corner of its element where a line of its text ends", async () => {
    const shown = await show(inTheMiddle);

    const { beacon } = expectOnCorner(shown, "right");
    // A square large enough to click, with a smaller dot in its middle.
    expect([beacon.right - beacon.left, beacon.bottom - beacon.top]).toEqual([24, 24]);
    const dot = shown.root.querySelector(".dot")?.getBoundingClientRect();
    expect(dot?.width).toBe(16);
    expect(dot && middleOf(dot)).toEqual(middleOf(beacon));
  });

  it("sits on the other top corner on a right-to-left page", async () => {
    const page = await open({ html: html(flush, inTheMiddle) });
    page.document.documentElement.dir = "rtl";

    expectOnCorner(showOn(page), "left");
  });

  it.each([
    { corner: "top right", style: "right: 0; top: 0" },
    { corner: "top left, on a right-to-left page", style: "left: 0; top: 0", dir: "rtl" },
  ])("shows whole on an element in the window's $corner corner", async ({ style, dir }) => {
    const page = await open({ html: html(flush, button(style)) });
    if (dir) page.document.documentElement.dir = dir;
    const { root } = showOn(page);

    const beacon = theBeacon(root).getBoundingClientRect();
    const viewport = viewportOf(page);
    expect(beacon.left).toBeGreaterThanOrEqual(0);
    expect(beacon.top).toBeGreaterThanOrEqual(0);
    expect(beacon.right).toBeLessThanOrEqual(viewport.width);
  });

  it("is on an element inside an iframe, and still is after the iframe scrolls", async () => {
    // An editor or an embedded report: the element is measured in its own
    // frame, and the beacon is drawn in the page around it.
    const inner = `<body style='margin: 0; height: 2000px'><button data-target style='position: absolute; left: 120px; top: 90px'>Insert image</button></body>`;
    const page = await open({
      html: html(
        flush,
        `<iframe srcdoc="${inner}" style="position: absolute; left: 250px; top: 180px; width: 420px; height: 320px; border: 5px solid"></iframe>`,
      ),
    });
    const frame = page.document.querySelector("iframe");
    await expect.poll(() => frame?.contentDocument?.querySelector("[data-target]")).toBeTruthy();
    const shown = showOn(page);
    const before = expectOnCorner(shown).element;
    // The frame's corner, its border, then the element's place inside it.
    expect(before.top).toBeCloseTo(180 + 5 + 90, 1);

    frame?.contentWindow?.scrollTo(0, 40);
    await nextFrame(page);

    const after = expectOnCorner(shown).element;
    expect(after.top).toBeCloseTo(before.top - 40, 1);
  });

  it("never scrolls the page to an element that isn't on screen", async () => {
    // A beacon waits to be found: the user is not taken to it.
    const shown = await show(
      `<div style="height: 4000px">${button("left: 460px; top: 2400px")}</div>`,
    );

    expect(shown.page.window.scrollY).toBe(0);
    const { beacon } = expectOnCorner(shown);
    expect(beacon.top).toBeGreaterThan(viewportOf(shown.page).height);
  });
});

describe("as the page moves", () => {
  it("is on its element in the next frame after the page scrolls", async () => {
    const shown = await show(
      `<div style="height: 3000px">${button("left: 460px; top: 500px")}</div>`,
    );
    const before = expectOnCorner(shown).beacon;

    shown.page.window.scrollTo(0, 260);
    await nextFrame(shown.page);

    expect(shown.page.window.scrollY).toBe(260);
    expect(expectOnCorner(shown).beacon.top).toBe(before.top - 260);
  });

  it("is on its element in the next frame after a scrolling container scrolls", async () => {
    // A list that scrolls inside the page, as a table's body or a side panel does.
    const list = `
      <div id="list" style="position: absolute; left: 200px; top: 150px; width: 500px; height: 400px; overflow: auto">
        <div style="height: 2000px; position: relative">${button("left: 180px; top: 120px")}</div>
      </div>`;
    const shown = await show(list);
    const before = expectOnCorner(shown).beacon;

    const scroller = shown.page.document.querySelector("#list");
    if (!scroller) throw new Error("The page has no list.");
    scroller.scrollTop = 70;
    await nextFrame(shown.page);

    expect(expectOnCorner(shown).beacon.top).toBe(before.top - 70);
  });

  it("is on its element in the next frame after the window is resized", async () => {
    // A button kept at the right of its toolbar, which moves as the window narrows.
    const shown = await show(button("right: 300px; top: 360px"));
    const before = expectOnCorner(shown).beacon;

    frameOf(shown.page).width = "800";
    await nextFrame(shown.page);

    expect(expectOnCorner(shown).beacon.left).toBe(before.left - 224);
  });

  it("is on its element in the next frame after a banner opens above it", async () => {
    // Nothing scrolls and nothing is resized: the page's own content moves down.
    const shown = await show(
      `<main style="padding: 200px 300px"><button data-target>Invite a teammate</button></main>`,
    );
    const before = expectOnCorner(shown).beacon;

    const banner = shown.page.document.createElement("div");
    banner.style.height = "48px";
    shown.page.document.body.prepend(banner);
    await nextFrame(shown.page);

    expect(expectOnCorner(shown).beacon.top).toBe(before.top + 48);
  });

  it("is on its element where the page made its body the box fixed elements are placed in", async () => {
    // A transform on <body>, as a page transition leaves behind, moves
    // everything fixed with it: the host is no longer at the window's corner.
    const css = `body { margin: 40px 60px; min-height: 3000px; transform: translate(0); }`;
    const shown = await show(
      `<main style="padding: 300px 400px"><button data-target>Invite a teammate</button></main>`,
      {},
      css,
    );
    expectOnCorner(shown);

    shown.page.window.scrollTo(0, 150);
    await nextFrame(shown.page);

    expectOnCorner(shown);
  });

  it("goes with its element when the user scrolls it out of the window", async () => {
    // It leaves with its element rather than wait at the edge, marking nothing.
    const shown = await show(
      `<div style="height: 4000px">${button("left: 460px; top: 300px")}</div>`,
    );
    expectOnCorner(shown);

    shown.page.window.scrollTo(0, 1500);
    await nextFrame(shown.page);

    expect(theBeacon(shown.root).getBoundingClientRect().bottom).toBeLessThan(0);
  });

  it("stays on the part of its element that shows, as the rest scrolls out", async () => {
    // A tall card, half of it above the window: its beacon is on the half that shows.
    const shown = await show(
      `<div style="height: 4000px"><section data-target style="position: absolute; left: 300px; top: 100px; width: 400px; height: 600px">Your team</section></div>`,
    );

    shown.page.window.scrollTo(0, 400);
    await nextFrame(shown.page);

    const beacon = theBeacon(shown.root).getBoundingClientRect();
    expect(beacon.top).toBe(0);
    expect(rectIn(shown.page, shown.target).top).toBe(-300);
  });
});

describe("an element its user can't see", () => {
  it("covered by a dialog opened with a class: the beacon goes with its hint, and both are back once the dialog closes", async () => {
    const shown = await show(inTheMiddle + dialog, {}, flush + dialogCss);
    theBeacon(shown.root).click();
    expect(hintIn(shown.root)).toBeDefined();

    setDialog(shown.page, true);
    await nextFrame(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();
    expect(hintIn(shown.root)).toBeUndefined();

    setDialog(shown.page, false);
    await nextFrame(shown.page);
    expectOnCorner(shown);
    expect(hintIn(shown.root)).toBeDefined();
  });

  it("is never hidden by its own beacon, which lies over all of a small element", async () => {
    // A status dot, 10 by 10: the beacon is 24 across, on its corner.
    const shown = await show(
      `<span data-target role="img" aria-label="Offline" style="position: absolute; left: 460px; top: 360px; width: 10px; height: 10px; background: red"></span>`,
    );
    const { left, top } = shown.target.getBoundingClientRect();
    for (const [x, y] of [
      [5, 5],
      [2.5, 2.5],
      [7.5, 2.5],
      [2.5, 7.5],
      [7.5, 7.5],
    ] as const) {
      expect(shown.page.document.elementFromPoint(left + x, top + y)).toBe(shown.host);
    }

    for (let frame = 0; frame < 4; frame++) {
      await nextFrame(shown.page);
      expectOnCorner(shown);
    }
  });

  it("scrolled out of its list: the beacon goes, and the list isn't scrolled back to it", async () => {
    // Scrolled 100, the element is above the list's edge and still where
    // the window would show it.
    const shown = await show(
      `<div id="list" style="position: absolute; left: 200px; top: 300px; width: 500px; height: 200px; overflow: auto">
         <div style="height: 2000px; position: relative">${button("left: 180px; top: 20px")}</div>
       </div>`,
    );
    const scroller = shown.page.document.querySelector("#list");
    if (!scroller) throw new Error("The page has no list.");
    expectOnCorner(shown);

    scroller.scrollTop = 100;
    await reported(shown.page);

    expect(shown.target.getBoundingClientRect().top).toBeGreaterThan(0);
    expect(drawnIn(shown.root)).toBeUndefined();
    expect(scroller.scrollTop).toBe(100);
  });
});

describe("following what the engine reports", () => {
  const toolbar = `<div role="toolbar" aria-label="Team" style="position: absolute; left: 300px; top: 300px; display: flex; gap: 12px"><button data-target>Invite a teammate</button></div>`;

  it("is hidden while the engine abstains, with its hint, and nothing runs while it is", async () => {
    const shown = await show(toolbar);
    theBeacon(shown.root).click();
    expect(hintIn(shown.root)).toBeDefined();

    // The step's element goes, and the engine is sure of no other.
    shown.target.remove();
    await nextFrame(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();
    expect(hintIn(shown.root)).toBeUndefined();

    await reported(shown.page);
    const frames = vi.spyOn(shown.page.window, "requestAnimationFrame");
    await new Promise((done) => setTimeout(done, 100));
    expect(frames).not.toHaveBeenCalled();
    expect(drawnIn(shown.root)).toBeUndefined();
  });

  it("shows again when the engine is sure of its element once more, open as the user left it", async () => {
    const shown = await show(toolbar);
    theBeacon(shown.root).click();
    const bar = shown.target.parentElement;
    shown.target.remove();
    await reported(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();

    const back = shown.target.cloneNode(true) as Element;
    bar?.append(back);
    await reported(shown.page);

    expectOnCorner({ ...shown, target: back });
    expect(theBeacon(shown.root).getAttribute("aria-expanded")).toBe("true");
    expect(hintIn(shown.root)).toBeDefined();
  });

  it("moves to the identical node a framework puts in its element's place", async () => {
    const shown = await show(toolbar);
    const before = expectOnCorner(shown).element;

    // The toolbar re-renders with a new button before it and a new node for the step's.
    const exported = shown.page.document.createElement("button");
    exported.textContent = "Export";
    const replacement = shown.target.cloneNode(true) as Element;
    shown.target.replaceWith(exported, replacement);
    await reported(shown.page);

    const after = expectOnCorner({ ...shown, target: replacement }).element;
    expect(after.left).toBeGreaterThan(before.left);
  });

  it("is hidden while its element is, and shows when it does", async () => {
    // A panel closed with display: none keeps its elements in the page.
    const shown = await show(`<section id="panel">${toolbar}</section>`);
    const panel = shown.page.document.querySelector<HTMLElement>("#panel");

    panel?.style.setProperty("display", "none");
    await nextFrame(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();

    panel?.style.removeProperty("display");
    await reported(shown.page);
    expectOnCorner(shown);
  });

  it("draws nothing for a step whose element isn't on the page, then shows it when it arrives", async () => {
    // A step for a button the page renders once its data has loaded.
    const page = await open({ html: html(flush, toolbar) });
    const target = targetIn(page.document);
    const bar = target.parentElement;
    const fingerprint = captureFingerprint(target);
    target.remove();
    const host = mountHost(page.document);
    const beacon = showBeacon(host, {
      type: "beacon",
      id: "invite",
      body: "Invite a teammate and they can send invoices too.",
      target: fingerprint,
    });
    onTestFinished(() => {
      beacon.remove();
    });
    expect(drawnIn(host.root)).toBeUndefined();

    bar?.append(target);
    await reported(page);

    expectOnCorner({ page, target, beacon, host: host.element, root: host.root });
  });
});

describe("opened", () => {
  it("takes a click where it is drawn, over its element", async () => {
    const shown = await show(inTheMiddle);
    const middle = middleOf(theBeacon(shown.root).getBoundingClientRect());

    expect(shown.page.document.elementFromPoint(middle.x, middle.y)).toBe(shown.host);
    expect(shown.root.elementFromPoint(middle.x, middle.y)).toBe(theBeacon(shown.root));
  });

  it("reveals the step's title and body beside it on a click, as text, and hides them on the next", async () => {
    const shown = await show(inTheMiddle);
    const beacon = theBeacon(shown.root);
    expect(hintIn(shown.root)).toBeUndefined();

    beacon.click();

    const hint = theHint(shown.root);
    expect(hint.querySelector(".title")?.textContent).toBe("Working with others?");
    expect(hint.querySelector(".body")?.textContent).toBe(
      "Invite a teammate and they can send invoices too.",
    );
    // Above the beacon, the gap of a tooltip away, its arrow on the beacon.
    const box = hint.getBoundingClientRect();
    const marked = beacon.getBoundingClientRect();
    expect(hint.dataset.side).toBe("top");
    expect(Math.abs(marked.top - box.bottom - gap)).toBeLessThan(1);
    expect(tipOf(hint).x).toBeGreaterThanOrEqual(marked.left);
    expect(tipOf(hint).x).toBeLessThanOrEqual(marked.right);
    // Clear of the element it is about.
    expect(box.bottom).toBeLessThanOrEqual(rectIn(shown.page, shown.target).top);

    beacon.click();
    expect(hintIn(shown.root)).toBeUndefined();
  });

  it("reveals its content under its element, not over it, where there is no room above", async () => {
    // A button of the page's header, against the top of the window.
    const shown = await show(button("left: 460px; top: 6px"));
    const beacon = theBeacon(shown.root);
    beacon.click();

    const hint = theHint(shown.root);
    const box = hint.getBoundingClientRect();
    const element = rectIn(shown.page, shown.target);
    const marked = beacon.getBoundingClientRect();
    expect(hint.dataset.side).toBe("bottom");
    expect(Math.abs(box.top - element.bottom - gap)).toBeLessThan(1);
    // Its arrow under the beacon, on the edge of the element.
    expect(tipOf(hint).x).toBeGreaterThanOrEqual(marked.left);
    expect(tipOf(hint).x).toBeLessThanOrEqual(marked.right);
  });

  it("hides its content when the user presses anywhere else on the page, and the page still gets the press", async () => {
    const shown = await show(`${inTheMiddle}<a id="help" href="#help">Help</a>`);
    const beacon = theBeacon(shown.root);
    const help = shown.page.document.querySelector("#help");
    const heard = vi.fn();
    help?.addEventListener("pointerdown", heard);
    const press = (on: Element | null | undefined) =>
      on?.dispatchEvent(
        new shown.page.window.PointerEvent("pointerdown", { bubbles: true, composed: true }),
      );

    beacon.click();
    // On the hint itself, as to select its words: it stays.
    press(theHint(shown.root).querySelector(".body"));
    expect(hintIn(shown.root)).toBeDefined();

    press(help);
    expect(hintIn(shown.root)).toBeUndefined();
    expect(beacon.getAttribute("aria-expanded")).toBe("false");
    expect(heard).toHaveBeenCalledTimes(1);

    // A press on the beacon is its own click to answer, not a press elsewhere.
    beacon.click();
    press(beacon);
    expect(hintIn(shown.root)).toBeDefined();
  });

  it("hides its content on Escape wherever keyboard focus is, and the page still gets the key", async () => {
    // Safari leaves focus where it was when a button is clicked.
    const shown = await show(`${inTheMiddle}<input id="search" aria-label="Search">`);
    const search = shown.page.document.querySelector<HTMLElement>("#search");
    const heard = vi.fn();
    search?.addEventListener("keydown", heard);
    theBeacon(shown.root).click();
    search?.focus();
    // Any other key is the page's alone.
    await userEvent.keyboard("a");
    expect(hintIn(shown.root)).toBeDefined();
    const unheard = vi.spyOn(shown.page.document, "removeEventListener");

    await userEvent.keyboard("{Escape}");

    expect(hintIn(shown.root)).toBeUndefined();
    expect(heard).toHaveBeenCalledTimes(2);
    // Closed, it listens for no key and no press of the page.
    expect(unheard).toHaveBeenCalledWith("keydown", expect.any(Function), true);
    expect(unheard).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
  });

  it("is reached with the keyboard after the page's own controls, with the design system's focus ring", async () => {
    const shown = await show(inTheMiddle);
    (shown.target as HTMLElement).focus();

    await userEvent.keyboard(toNext);

    const beacon = theBeacon(shown.root);
    expect(shown.root.activeElement).toBe(beacon);
    const ring = shown.page.window.getComputedStyle(beacon);
    expect(ring.outlineStyle).toBe("solid");
    expect(ring.outlineWidth).toBe("2px");
    expect(ring.outlineColor).toBe("rgb(124, 77, 255)");
    expect(ring.outlineOffset).toBe("2px");
  });

  it.each([
    { key: "Enter", keys: "{Enter}" },
    { key: "Space", keys: " " },
  ])(
    "reveals its content from the keyboard with $key, and hides it with Escape",
    async ({ keys }) => {
      const shown = await show(inTheMiddle);
      (shown.target as HTMLElement).focus();
      await userEvent.keyboard(toNext);
      const beacon = theBeacon(shown.root);

      await userEvent.keyboard(keys);
      expect(hintIn(shown.root)).toBeDefined();
      expect(beacon.getAttribute("aria-expanded")).toBe("true");

      await userEvent.keyboard("{Escape}");
      expect(hintIn(shown.root)).toBeUndefined();
      expect(beacon.getAttribute("aria-expanded")).toBe("false");
      // Still on the beacon, to open it again or move on.
      expect(shown.root.activeElement).toBe(beacon);

      await userEvent.keyboard(keys);
      expect(hintIn(shown.root)).toBeDefined();
    },
  );

  it("tells a screen reader its name, whether it is open, and what it opens", async () => {
    const shown = await show(inTheMiddle);
    const beacon = theBeacon(shown.root);

    expect(beacon.getAttribute("aria-label")).toBe("Working with others?");
    expect(beacon.getAttribute("aria-expanded")).toBe("false");

    beacon.click();
    expect(beacon.getAttribute("aria-expanded")).toBe("true");
    const hint = theHint(shown.root);
    expect(beacon.getAttribute("aria-controls")).toBe(hint.id);
    expect(hint.getAttribute("role")).toBe("note");
    // The hint is what follows the beacon, for a reader that goes on from
    // it, whatever else the host has drawn since.
    expect(beacon.nextElementSibling).toBe(hint);
    beacon.click();
    shown.root.append(shown.page.document.createElement("div"));
    beacon.click();
    expect(beacon.nextElementSibling).toBe(theHint(shown.root));
  });

  it("is named by its body where the step has no title", async () => {
    const page = await open({ html: html(flush, inTheMiddle) });
    const { root } = showOn(page, { title: undefined, body: "Invite a teammate." });

    expect(theBeacon(root).getAttribute("aria-label")).toBe("Invite a teammate.");
  });

  it("shows markup in a step's words as the words they are, and adds no element for it", async () => {
    const markup = `<img src="x" onerror="window.injected = true"> <b>Free</b> seats`;
    const shown = await show(inTheMiddle, { title: markup, body: markup });
    theBeacon(shown.root).click();

    const hint = theHint(shown.root);
    expect(hint.querySelector(".title")?.textContent).toBe(markup);
    expect(hint.querySelector(".body")?.textContent).toBe(markup);
    expect(shown.root.querySelector("img, b")).toBeNull();
    expect(theBeacon(shown.root).getAttribute("aria-label")).toBe(markup);
    expect("injected" in shown.page.window).toBe(false);
  });

  it("keeps its hint inside the window for an element in the window's corner, its arrow still on the beacon", async () => {
    // The beacon is against the window's edge, so its hint is too: the
    // arrow has to reach the beacon from inside the hint's rounded corner.
    const shown = await show(button("right: 0; bottom: 0"));
    const beacon = theBeacon(shown.root);
    beacon.click();

    const hint = theHint(shown.root);
    const box = hint.getBoundingClientRect();
    const viewport = viewportOf(shown.page);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(viewport.width);
    expect(box.bottom).toBeLessThanOrEqual(viewport.height);
    const marked = beacon.getBoundingClientRect();
    expect(tipOf(hint).x).toBeGreaterThanOrEqual(marked.left);
    expect(tipOf(hint).x).toBeLessThanOrEqual(marked.right);
    expect(box.bottom).toBeLessThanOrEqual(marked.top);
  });

  it("keeps its hint beside it in the next frame after the page scrolls", async () => {
    const shown = await show(
      `<div style="height: 3000px">${button("left: 460px; top: 500px")}</div>`,
    );
    theBeacon(shown.root).click();
    const before = theHint(shown.root).getBoundingClientRect().top;

    shown.page.window.scrollTo(0, 260);
    await nextFrame(shown.page);

    expect(theHint(shown.root).getBoundingClientRect().top).toBe(before - 260);
    expectOnCorner(shown);
  });
});

describe("its pulse", () => {
  const pulseOf = ({ page, root }: Shown) => {
    const pulse = root.querySelector<HTMLElement>(".pulse");
    if (!pulse) throw new Error("The beacon has no pulse.");
    return {
      animation: page.window.getComputedStyle(pulse).animationName,
      running: pulse.getAnimations().length,
    };
  };

  it("pulses, over and over, until it is opened, and not again once closed", async () => {
    const shown = await show(inTheMiddle);
    const pulse = shown.root.querySelector(".pulse");
    expect(pulseOf(shown)).toEqual({ animation: "odux-pulse", running: 1 });
    expect(pulse && shown.page.window.getComputedStyle(pulse).animationIterationCount).toBe(
      "infinite",
    );

    theBeacon(shown.root).click();
    expect(pulseOf(shown)).toEqual({ animation: "none", running: 0 });

    theBeacon(shown.root).click();
    expect(pulseOf(shown)).toEqual({ animation: "none", running: 0 });
  });

  it("doesn't pulse for a user who asked their system for less motion", async () => {
    await commands.reduceMotion(true);
    onTestFinished(async () => {
      await commands.reduceMotion(false);
      // Left as it was found, for the tests after this one.
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);
    });
    const shown = await show(inTheMiddle);

    expect(shown.page.window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
    expect(pulseOf(shown)).toEqual({ animation: "none", running: 0 });
    // A ring that stays still marks it instead.
    const pulse = shown.root.querySelector(".pulse");
    expect(pulse && Number(shown.page.window.getComputedStyle(pulse).opacity)).toBeGreaterThan(0);
    expectOnCorner(shown);
  });
});

describe("taken away", () => {
  it("leaves nothing drawn and nothing running, however often it is asked", async () => {
    const shown = await show(inTheMiddle);
    theBeacon(shown.root).click();
    expect(hintIn(shown.root)).toBeDefined();

    const unheard = vi.spyOn(shown.page.document, "removeEventListener");
    shown.beacon.remove();
    shown.beacon.remove();

    expect(drawnIn(shown.root)).toBeUndefined();
    expect(hintIn(shown.root)).toBeUndefined();
    // It no longer listens for a press or a key on the page.
    expect(unheard).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(unheard).toHaveBeenCalledWith("keydown", expect.any(Function), true);
    const frames = vi.spyOn(shown.page.window, "requestAnimationFrame");
    // A change that the anchoring, were it still watching, would ask a frame for.
    shown.target.replaceWith(shown.target.cloneNode(true));
    await new Promise((done) => setTimeout(done, 100));
    expect(frames).not.toHaveBeenCalled();
    expect(drawnIn(shown.root)).toBeUndefined();
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("shows on its element, pulses and opens, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const target = page.document.querySelector("#text");
    if (!target) throw new Error("The page has no text.");
    const beacon = test.showBeacon({
      type: "beacon",
      id: "text",
      title: "A customer's page",
      body: "Drawn, moved and animated with nothing the policy refuses.",
      target: captureFingerprint(target),
    });
    onTestFinished(() => {
      beacon.remove();
    });
    // On the top of its element, a paragraph as wide as the page, and whole
    // inside the window at the end of it.
    const onItsElement = () => {
      const box = theBeacon(test.host.root).getBoundingClientRect();
      expect(Math.abs(middleOf(box).y - rectIn(page, target).top)).toBeLessThanOrEqual(0.5);
      expect(box.right).toBeLessThanOrEqual(viewportOf(page).width);
      expect(box.right).toBeGreaterThan(viewportOf(page).width - 24);
      return box;
    };
    const before = onItsElement();
    expect(test.host.root.querySelector(".pulse")?.getAnimations()).toHaveLength(1);

    page.document.body.prepend(page.document.createElement("hr"));
    await nextFrame(page);
    expect(onItsElement().top).toBeGreaterThan(before.top);

    theBeacon(test.host.root).click();
    expect(theHint(test.host.root).getBoundingClientRect().width).toBeGreaterThan(0);

    // All the browser has to report is what this test adds now.
    const { added } = await addInline(page, test);
    const others = test.refused.filter(({ on }) => on === null || !added.includes(on));
    expect(others.map(({ what }) => what)).toEqual([]);
  });
});

describe("the page's CSS doesn't change how it looks", () => {
  /**
   * A customer's page: the kinds of element an app's screen is made of, one
   * of them a custom element. The step's element stays visible under CSS
   * that hides the page around it.
   */
  const content = `
    <main>
      <h1>Your team</h1>
      <div id="note">2 seats are free.</div>
      <p>Ada <x-badge>Owner</x-badge></p>
      <button data-target style="visibility: visible">Invite a teammate</button>
    </main>`;

  /** How something drawn looks: every computed property and its size, but not where it is. */
  const lookOf = (part: Element, moving: readonly string[] = []) => {
    const { transform, "drawn at": at, ...rest } = look(part);
    const { offsetWidth, offsetHeight } = part as HTMLElement;
    return {
      ...Object.fromEntries(Object.entries(rest).filter(([name]) => !moving.includes(name))),
      at: at !== undefined,
      size: [offsetWidth, offsetHeight],
      moved: transform !== "none",
    };
  };

  /**
   * How a beacon and its open hint look on a page with this CSS, and each
   * of their parts. The pulse is read while it pulses, without what its
   * animation changes from one moment to the next. And how the page's own
   * content looks.
   */
  async function appearance(css: string) {
    const shown = await show(content, {}, css);
    const beacon = theBeacon(shown.root);
    const closed = [
      lookOf(beacon),
      ...Array.from(beacon.children, (part) =>
        lookOf(part, part.className === "pulse" ? ["opacity", "scale", "translate", "rotate"] : []),
      ),
    ];
    const pulsing = shown.root.querySelector(".pulse")?.getAnimations().length;
    beacon.click();
    const hint = theHint(shown.root);
    return {
      beacon: {
        closed,
        pulsing,
        open: [beacon, ...Array.from(beacon.children)].map((part) => lookOf(part)),
      },
      hint: [hint, ...Array.from(hint.children)].map((part) => lookOf(part)),
      page: Array.from(shown.page.document.querySelectorAll("main, main *"), look),
    };
  }

  const cases = [
    ...hostile,
    {
      case: "rules for odux's own element and for every button, and custom properties by odux's own names",
      css: `:root { --odux-accent: rgb(255, 0, 0); --odux-font-sans: fantasy; }
        odux-root {
          --odux-accent: rgb(255, 0, 0) !important;
          --odux-bg: rgb(255, 0, 0) !important;
          --odux-radius-full: 0 !important;
          font-size: 40px !important;
          display: none !important;
        }
        button { margin: 3px; width: 200px !important; animation: none !important; }
        @keyframes odux-pulse { from { opacity: 1; } to { opacity: 1; } }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.beacon).toEqual(plain.beacon);
    expect(styled.hint).toEqual(plain.hint);
  });

  it("is drawn from the design system's tokens: its accent, on the page's ground colour", async () => {
    const shown = await show(inTheMiddle);
    const styles = (name: string) => {
      const part = shown.root.querySelector(`.${name}`);
      if (!part) throw new Error(`The beacon has no ${name}.`);
      return shown.page.window.getComputedStyle(part);
    };

    expect(styles("dot").backgroundColor).toBe("rgb(124, 77, 255)");
    expect(styles("dot").borderTopColor).toBe("rgb(255, 255, 255)");
    expect(styles("dot").borderTopLeftRadius).toBe("999px");
    expect(styles("pulse").backgroundColor).toBe("rgb(124, 77, 255)");
    expect(styles("beacon").backgroundColor).toBe("rgba(0, 0, 0, 0)");
  });
});
