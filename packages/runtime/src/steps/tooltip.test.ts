import { captureFingerprint } from "@odux/engine-web";
import type { Placement, TooltipStep } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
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
import { mountHost } from "../ui/host.ts";
import { edge, gap } from "../ui/place.ts";
import { showTooltip, type Tooltip, type TooltipOptions } from "./tooltip.ts";

// A tooltip step on a customer's page, 1024 by 768. Each test marks the
// step's element with data-target, captures its fingerprint as an author's
// pick would, shows the step, then does to the page what an app or its user
// does, and reads where the tooltip is drawn.

/** The step's element: a button of an app's toolbar, placed where the test wants it. */
const button = (style: string) =>
  `<button data-target style="position: absolute; ${style}">New invoice</button>`;

/** In the middle of the window, with room for a tooltip on every side. */
const inTheMiddle = button("left: 460px; top: 360px");

interface Shown {
  page: Page;
  /** The step's element. */
  target: Element;
  tooltip: Tooltip;
  /** The host's root, where the tooltip is drawn. */
  root: ShadowRoot;
}

/** Shows a tooltip step for the page's marked element. Taken away when the test ends. */
function showOn(page: Page, step: Partial<TooltipStep> = {}, options?: TooltipOptions): Shown {
  const target = targetIn(page.document);
  const host = mountHost(page.document);
  const tooltip = showTooltip(
    host,
    {
      type: "tooltip",
      id: "new-invoice",
      body: "Start a new invoice from here.",
      target: captureFingerprint(target),
      ...step,
    },
    options,
  );
  onTestFinished(() => {
    tooltip.remove();
  });
  return { page, target, tooltip, root: host.root };
}

/** Opens a page with this body and shows a tooltip step for its marked element. */
async function show(body: string, step: Partial<TooltipStep> = {}, css = flush): Promise<Shown> {
  return showOn(await open({ html: html(css, body) }), step);
}

/** The tooltip in the root, or undefined while none is drawn. */
function drawnIn(root: ShadowRoot): HTMLElement | undefined {
  return root.querySelector<HTMLElement>(".tooltip") ?? undefined;
}

/** The tooltip in the root, or a failed test. */
function theTooltip(root: ShadowRoot): HTMLElement {
  const tooltip = drawnIn(root);
  if (!tooltip) throw new Error("No tooltip is drawn.");
  return tooltip;
}

/**
 * Expects the tooltip to sit beside its element on this side: the gap
 * between them, and its arrow on the edge that faces the element, pointing
 * at a part of it. A tooltip is drawn at a whole pixel and its size isn't
 * one, so the gap may be under a pixel off. Returns where the two are, for a
 * test that expects more.
 */
function expectBeside({ page, target, root }: Shown, side: Placement) {
  const drawn = theTooltip(root);
  const tooltip = drawn.getBoundingClientRect();
  const element = rectIn(page, target);
  expect(drawn.dataset.side).toBe(side);
  const between = {
    top: element.top - tooltip.bottom,
    bottom: tooltip.top - element.bottom,
    left: element.left - tooltip.right,
    right: tooltip.left - element.right,
  };
  expect(Math.abs(between[side] - gap)).toBeLessThan(1);

  const arrow = drawn.querySelector<HTMLElement>(".arrow");
  if (!arrow || arrow.hidden) throw new Error("The tooltip has no arrow.");
  const tip = arrow.getBoundingClientRect();
  const middle = { x: (tip.left + tip.right) / 2, y: (tip.top + tip.bottom) / 2 };
  // Its square is centred on the middle of the tooltip's border, one pixel wide.
  const facing = {
    top: tooltip.bottom,
    bottom: tooltip.top,
    left: tooltip.right,
    right: tooltip.left,
  };
  const upright = side === "top" || side === "bottom";
  expect(Math.abs((upright ? middle.y : middle.x) - facing[side])).toBeLessThanOrEqual(1);
  if (upright) {
    expect(middle.x).toBeGreaterThanOrEqual(element.left);
    expect(middle.x).toBeLessThanOrEqual(element.right);
  } else {
    expect(middle.y).toBeGreaterThanOrEqual(element.top);
    expect(middle.y).toBeLessThanOrEqual(element.bottom);
  }
  return { tooltip, element, arrow: middle };
}

/**
 * Expects all of the tooltip to be in the viewport, clear of its edges, to
 * the half pixel that drawing it at a whole one can cost.
 */
function expectInside(page: Page, tooltip: Rect): void {
  const viewport = viewportOf(page);
  expect(tooltip.left).toBeGreaterThanOrEqual(edge - 0.5);
  expect(tooltip.top).toBeGreaterThanOrEqual(edge - 0.5);
  expect(tooltip.right).toBeLessThanOrEqual(viewport.width - edge + 0.5);
  expect(tooltip.bottom).toBeLessThanOrEqual(viewport.height - edge + 0.5);
}

describe("beside its element", () => {
  it.each(["top", "right", "bottom", "left"] as const)(
    "on the %s where the step asks for it and there is room",
    async (placement) => {
      const shown = await show(inTheMiddle, { placement });

      const { tooltip, element, arrow } = expectBeside(shown, placement);

      // Centred on its element, with the arrow at the middle of both.
      const centre =
        placement === "top" || placement === "bottom"
          ? [(tooltip.left + tooltip.right) / 2, (element.left + element.right) / 2, arrow.x]
          : [(tooltip.top + tooltip.bottom) / 2, (element.top + element.bottom) / 2, arrow.y];
      expect(Math.abs((centre[0] ?? 0) - (centre[1] ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((centre[2] ?? 0) - (centre[1] ?? 0))).toBeLessThanOrEqual(1);
      expectInside(shown.page, tooltip);
    },
  );

  it("below, where the step names no side and there is room", async () => {
    const shown = await show(inTheMiddle);

    expectBeside(shown, "bottom");
  });

  it("above, where the step names no side and its element is at the foot of the window", async () => {
    const shown = await show(button("left: 460px; bottom: 12px"));

    expectBeside(shown, "top");
  });

  it("shows the step's title above its body, both as text", async () => {
    const shown = await show(inTheMiddle, {
      title: "Invoices",
      body: "Everything you have billed.",
    });

    const parts = Array.from(theTooltip(shown.root).children, (part) => [
      part.className,
      part.textContent,
    ]);
    expect(parts).toEqual([
      ["title", "Invoices"],
      ["body", "Everything you have billed."],
      ["arrow", ""],
    ]);
  });

  it("shows markup in a step's words as the words they are, and adds no element for it", async () => {
    // A flow is data from a server. Whatever it holds, it puts no markup of
    // its own into a customer's page.
    const markup = `<img src="x" onerror="window.injected = true"><b>Bold</b>`;
    const shown = await show(inTheMiddle, { title: markup, body: markup });

    const tooltip = theTooltip(shown.root);
    expect(tooltip.querySelector(".title")?.textContent).toBe(markup);
    expect(tooltip.querySelector(".body")?.textContent).toBe(markup);
    expect(tooltip.querySelectorAll("img, b")).toHaveLength(0);
    expect("injected" in shown.page.window).toBe(false);
  });
});

describe("at the window's edge", () => {
  const edges = [
    { at: "top", asks: "top", goes: "bottom", style: "left: 460px; top: 6px" },
    { at: "bottom", asks: "bottom", goes: "top", style: "left: 460px; bottom: 6px" },
    { at: "left", asks: "left", goes: "right", style: "left: 6px; top: 360px" },
    { at: "right", asks: "right", goes: "left", style: "right: 6px; top: 360px" },
  ] as const;

  it.each(edges)(
    "flips to the $goes of an element at the $at edge, though the step asks for the $asks",
    async ({ asks, goes, style }) => {
      const shown = await show(button(style), { placement: asks });

      const { tooltip } = expectBeside(shown, goes);
      expectInside(shown.page, tooltip);
    },
  );

  it("stays inside the window beside an element in its corner, its arrow still on the element", async () => {
    // A button at the right end of a toolbar: a tooltip centred under it
    // would hang out of the window.
    const shown = await show(button("right: 4px; top: 200px"), { placement: "bottom" });

    const { tooltip, element } = expectBeside(shown, "bottom");
    expectInside(shown.page, tooltip);
    // Moved off centre to stay in: its middle is left of its element's.
    expect((tooltip.left + tooltip.right) / 2).toBeLessThan((element.left + element.right) / 2);
  });

  it("goes out of the window with an element that is leaving it sideways, its arrow still on the element", async () => {
    // A sliver of the element is left in the window, as on a page scrolled
    // sideways. The tooltip isn't held back at the edge, pointing at nothing.
    const leaving = `<button data-target style="position: fixed; left: 1018px; top: 300px">New invoice</button>`;
    const shown = await show(leaving, { placement: "bottom" });

    const { tooltip } = expectBeside(shown, "bottom");
    expect(tooltip.right).toBeGreaterThan(viewportOf(shown.page).width);
  });

  it("goes beside a sidebar as tall as the window, level with the part of it that shows", async () => {
    // Above and below a sidebar there is no room, whichever the step asks for.
    const sidebar = `<nav data-target aria-label="Main" style="position: absolute; left: 0; top: -400px; width: 200px; height: 1600px">Invoices</nav>`;
    const shown = await show(sidebar, { placement: "top" });

    const { tooltip } = expectBeside(shown, "right");
    expectInside(shown.page, tooltip);
    const middle = (tooltip.top + tooltip.bottom) / 2;
    expect(Math.abs(middle - viewportOf(shown.page).height / 2)).toBeLessThanOrEqual(1);
  });

  it("stays inside the window over a panel that fills it, with no arrow", async () => {
    // No side of the panel has room, so the tooltip covers part of it.
    const panel = `<main data-target style="position: absolute; inset: 0">Your invoices</main>`;
    const shown = await show(panel, { placement: "bottom" });

    const tooltip = theTooltip(shown.root);
    expectInside(shown.page, tooltip.getBoundingClientRect());
    expect(tooltip.querySelector<HTMLElement>(".arrow")?.hidden).toBe(true);
  });

  it("is no wider than a phone's window, less the space at its edges", async () => {
    const page = await open({ html: html(flush, button("left: 100px; top: 200px")) });
    frameOf(page).width = "300";
    const shown = showOn(page, {
      body: "When the lines look right, send it. Your customer gets it by email, with a link to pay.",
    });

    const { tooltip } = expectBeside(shown, "bottom");
    expect(viewportOf(page).width).toBe(300);
    expect(tooltip.right - tooltip.left).toBeCloseTo(300 - 2 * edge, 1);
    expectInside(page, tooltip);
  });

  it("breaks a word longer than its widest, such as an address, rather than let it out", async () => {
    const address = `https://app.example/invoices/${"0123456789".repeat(8)}`;
    const shown = await show(inTheMiddle, { body: address });

    const tooltip = theTooltip(shown.root);
    const { tooltip: box } = expectBeside(shown, "bottom");
    expect(box.right - box.left).toBeCloseTo(320, 1);
    expect(tooltip.scrollWidth).toBeLessThanOrEqual(tooltip.clientWidth);
  });
});

describe("as the page moves", () => {
  it("is beside its element in the next frame after the page scrolls", async () => {
    const shown = await show(
      `<div style="height: 3000px">${button("left: 460px; top: 500px")}</div>`,
    );
    expectBeside(shown, "bottom");

    shown.page.window.scrollTo(0, 260);
    await nextFrame(shown.page);

    expect(shown.page.window.scrollY).toBe(260);
    expectBeside(shown, "bottom");
  });

  it("is beside its element in the next frame after a scrolling container scrolls", async () => {
    // A list that scrolls inside the page, as a table's body or a side panel does.
    const list = `
      <div id="list" style="position: absolute; left: 200px; top: 150px; width: 500px; height: 400px; overflow: auto">
        <div style="height: 2000px; position: relative">${button("left: 180px; top: 120px")}</div>
      </div>`;
    const shown = await show(list);
    const before = expectBeside(shown, "bottom").element;

    const scroller = shown.page.document.querySelector("#list");
    if (!scroller) throw new Error("The list is missing.");
    scroller.scrollTop = 70;
    await nextFrame(shown.page);

    const after = expectBeside(shown, "bottom").element;
    expect(after.top).toBeCloseTo(before.top - 70, 1);
  });

  it("is beside its element in the next frame after the window is resized", async () => {
    // A button kept at the right of its toolbar, which moves as the window narrows.
    const shown = await show(button("right: 300px; top: 360px"));
    const before = expectBeside(shown, "bottom").element;

    frameOf(shown.page).width = "800";
    await nextFrame(shown.page);

    const after = expectBeside(shown, "bottom").element;
    expect(after.left).toBeCloseTo(before.left - 224, 1);
  });

  it("is beside its element in the next frame after a banner opens above it", async () => {
    // Nothing scrolls and nothing is resized: the page's own content moves down.
    const shown = await show(
      `<header id="top"></header><main style="padding: 200px 400px"><button data-target>New invoice</button></main>`,
    );
    const before = expectBeside(shown, "bottom").element;

    const banner = shown.page.document.createElement("div");
    banner.textContent = "Your trial ends in 3 days.";
    banner.style.setProperty("height", "64px");
    shown.page.document.querySelector("#top")?.append(banner);
    await nextFrame(shown.page);

    const after = expectBeside(shown, "bottom").element;
    expect(after.top).toBeCloseTo(before.top + 64, 1);
  });

  it("is beside its element in every frame of a panel sliding in", async () => {
    // A CSS animation moves the element and tells no script: no scroll, no
    // resize and no change to the page's elements.
    const css = `${flush}
      @keyframes slide { from { transform: translateX(0); } to { transform: translateX(300px); } }
      .sliding { animation: slide 2s linear forwards; }`;
    const shown = await show(
      `<aside id="panel" style="position: absolute; left: 100px; top: 200px; width: 300px; height: 300px"><button data-target>New invoice</button></aside>`,
      {},
      css,
    );
    const before = expectBeside(shown, "bottom").element;

    shown.page.document.querySelector("#panel")?.classList.add("sliding");
    const seen: number[] = [];
    for (let frame = 0; frame < 6; frame++) {
      await nextFrame(shown.page);
      seen.push(expectBeside(shown, "bottom").element.left);
    }

    expect(seen.at(-1)).toBeGreaterThan(before.left);
    expect(new Set(seen).size).toBeGreaterThan(1);
  });

  it("is beside its element where the page made its body the box fixed elements are placed in", async () => {
    // A transform on <body>, as a page transition leaves behind, moves
    // everything fixed with it: the host is no longer at the window's corner.
    const css = `body { margin: 40px 60px; min-height: 3000px; transform: translate(0); }`;
    const shown = await show(
      `<main style="padding: 300px 400px"><button data-target>New invoice</button></main>`,
      {},
      css,
    );
    expectBeside(shown, "bottom");

    shown.page.window.scrollTo(0, 150);
    await nextFrame(shown.page);

    expectBeside(shown, "bottom");
  });

  it("is beside an element inside an iframe, and still is after the iframe scrolls", async () => {
    // An editor or an embedded report: the element is measured in its own
    // frame, and the tooltip is drawn in the page around it.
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
    const { tooltip, element: before } = expectBeside(shown, "bottom");
    // The frame's corner, its border, then the element's place inside it.
    expect(before.left).toBeCloseTo(250 + 5 + 120, 1);
    const middle = (tooltip.left + tooltip.right) / 2;
    expect(Math.abs(middle - (before.left + before.right) / 2)).toBeLessThanOrEqual(1);

    frame?.contentWindow?.scrollTo(0, 40);
    await nextFrame(page);

    const after = expectBeside(shown, "bottom").element;
    expect(after.top).toBeCloseTo(before.top - 40, 1);
  });

  it("is beside its element on a right-to-left page", async () => {
    const page = await open({ html: html(flush, inTheMiddle) });
    page.document.documentElement.dir = "rtl";
    const shown = showOn(page, { placement: "left" });

    expectBeside(shown, "left");
    expect(shown.page.window.getComputedStyle(theTooltip(shown.root)).direction).toBe("rtl");
  });
});

describe("an element that isn't on screen", () => {
  const tall = (style: string) => `<div style="height: 4000px">${button(style)}</div>`;

  it("is scrolled into view, to where its tooltip has room on the side the step asks for", async () => {
    const shown = await show(tall("left: 460px; top: 2400px"), { placement: "bottom" });

    expect(shown.page.window.scrollY).toBeGreaterThan(0);
    const { tooltip, element } = expectBeside(shown, "bottom");
    expectInside(shown.page, tooltip);
    expect(element.top).toBeGreaterThan(0);
    expect(element.bottom).toBeLessThan(viewportOf(shown.page).height);
  });

  it("is scrolled into view inside a scrolling container", async () => {
    const list = `
      <div id="list" style="position: absolute; left: 200px; top: 150px; width: 500px; height: 400px; overflow: auto">
        <div style="height: 2000px; position: relative">${button("left: 180px; top: 1500px")}</div>
      </div>`;
    const shown = await show(list);

    expect(shown.page.document.querySelector("#list")?.scrollTop).toBeGreaterThan(0);
    expect(shown.page.window.scrollY).toBe(0);
    const { element } = expectBeside(shown, "bottom");
    expect(element.top).toBeGreaterThan(150);
    expect(element.bottom).toBeLessThan(550);
  });

  it("leaves the page where it is when all of its element already shows", async () => {
    const page = await open({ html: html(flush, tall("left: 460px; top: 900px")) });
    page.window.scrollTo(0, 700);
    const shown = showOn(page);

    expect(page.window.scrollY).toBe(700);
    expectBeside(shown, "bottom");
  });

  it("goes with its element when the user scrolls it out of the window", async () => {
    // It leaves with its element rather than wait at the edge, pointing at nothing.
    const shown = await show(tall("left: 460px; top: 300px"), { placement: "bottom" });
    expectBeside(shown, "bottom");

    shown.page.window.scrollTo(0, 1500);
    await nextFrame(shown.page);

    const { tooltip } = expectBeside(shown, "bottom");
    expect(tooltip.bottom).toBeLessThan(0);
  });

  it("isn't scrolled back when its element is replaced after the user scrolled away", async () => {
    // The step has been seen. A re-render of its element is no reason to
    // pull the user back to it.
    const shown = await show(tall("left: 460px; top: 300px"));
    shown.page.window.scrollTo(0, 1500);
    await nextFrame(shown.page);

    const replacement = shown.target.cloneNode(true);
    shown.target.replaceWith(replacement);
    await reported(shown.page);

    expect(shown.page.window.scrollY).toBe(1500);
    expectBeside({ ...shown, target: replacement as Element }, "bottom");
  });
});

describe("an element its user can't see", () => {
  // The engine still finds the element: it is on the page, and has a box.

  it("covered by a dialog opened with a class: the tooltip goes, and is back beside its element once the dialog closes", async () => {
    const shown = await show(inTheMiddle + dialog, {}, flush + dialogCss);
    expectBeside(shown, "bottom");

    setDialog(shown.page, true);
    await nextFrame(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();

    setDialog(shown.page, false);
    await nextFrame(shown.page);
    expectBeside(shown, "bottom");
  });

  it("covered in part, by a menu over its far end: the tooltip stays", async () => {
    const shown = await show(button("left: 400px; top: 360px; width: 200px; height: 40px"));
    const menu = shown.page.document.createElement("div");
    menu.textContent = "Menu";
    menu.setAttribute(
      "style",
      "position: absolute; left: 480px; top: 340px; width: 300px; height: 200px; background: white",
    );
    shown.page.document.body.append(menu);
    await reported(shown.page);

    expect(drawnIn(shown.root)).toBeDefined();
  });

  // A list in the middle of the window, 200 high, with the step's element
  // near its top: scrolled 100, the element is above the list's edge and
  // still where the window would show it.
  const list = `
    <div id="list" style="position: absolute; left: 200px; top: 300px; width: 500px; height: 200px; overflow: auto">
      <div style="height: 2000px; position: relative">${button("left: 180px; top: 20px")}</div>
    </div>`;
  const listOf = (page: Page): Element => {
    const scroller = page.document.querySelector("#list");
    if (!scroller) throw new Error("The page has no list.");
    return scroller;
  };

  it("scrolled out of its list by its user: the tooltip goes, and is back once the list is scrolled to it", async () => {
    const shown = await show(list);
    const scroller = listOf(shown.page);
    expectBeside(shown, "bottom");

    scroller.scrollTop = 100;
    await nextFrame(shown.page);
    const { top, bottom } = shown.target.getBoundingClientRect();
    expect(top).toBeGreaterThan(0);
    expect(bottom).toBeLessThan(300);
    expect(drawnIn(shown.root)).toBeUndefined();
    // Theirs to scroll: the step never takes them back to it.
    await reported(shown.page);
    expect(scroller.scrollTop).toBe(100);

    scroller.scrollTop = 0;
    await nextFrame(shown.page);
    expectBeside(shown, "bottom");
  });

  it("in a section that collapses: the tooltip goes, and is back once the section opens", async () => {
    const shown = await show(
      `<section id="advanced" style="position: absolute; left: 300px; top: 300px; width: 400px; height: 100px; overflow: hidden"><button data-target>New invoice</button></section>`,
    );
    const section = shown.page.document.querySelector<HTMLElement>("#advanced");
    if (!section) throw new Error("The page has no section.");
    expectBeside(shown, "bottom");

    section.style.height = "0";
    await nextFrame(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();

    section.style.height = "100px";
    await nextFrame(shown.page);
    expectBeside(shown, "bottom");
  });

  it("found under a dialog: the page isn't scrolled to it until the dialog closes", async () => {
    // Half out of the window's bottom edge, so the step would scroll to it.
    const page = await open({
      html: html(
        flush + dialogCss,
        `<div style="height: 4000px">${button("left: 460px; top: 748px; height: 40px")}</div>${dialog}`,
      ),
    });
    setDialog(page, true);
    const shown = showOn(page);

    await reported(page);
    expect(drawnIn(shown.root)).toBeUndefined();
    expect(page.window.scrollY).toBe(0);

    setDialog(page, false);
    await nextFrame(page);
    expect(page.window.scrollY).toBeGreaterThan(0);
    expectBeside(shown, "bottom");
  });

  it("tells its caller once the element has been hidden for its wait, and again for the next such wait", async () => {
    const page = await open({ html: html(flush + dialogCss, inTheMiddle + dialog) });
    const hidden: string[] = [];
    const shown = showOn(page, {}, { wait: 60, onHidden: (why) => hidden.push(why) });
    expectBeside(shown, "bottom");

    setDialog(page, true);
    await nextFrame(page);
    expect(hidden).toEqual([]);
    await expect.poll(() => hidden).toEqual(["covered"]);
    // Still hidden, long after: told once.
    await new Promise((done) => setTimeout(done, 200));
    expect(hidden).toEqual(["covered"]);
    expect(drawnIn(shown.root)).toBeUndefined();

    setDialog(page, false);
    await nextFrame(page);
    expectBeside(shown, "bottom");
    setDialog(page, true);
    await expect.poll(() => hidden).toEqual(["covered", "covered"]);
  });

  it("counts a minute with no frames, as a tab in the background has, for a second of its wait at most", async () => {
    const page = await open({ html: html(flush + dialogCss, inTheMiddle + dialog) });
    const hidden: string[] = [];
    showOn(page, {}, { wait: 2000, onHidden: (why) => hidden.push(why) });
    setDialog(page, true);
    await nextFrame(page);
    await nextFrame(page);

    // The page's clock, a minute on by its next frame.
    const clock = page.window.performance;
    const now = clock.now.bind(clock);
    vi.spyOn(clock, "now").mockImplementation(() => now() + 60_000);
    onTestFinished(() => {
      vi.restoreAllMocks();
    });
    await nextFrame(page);
    await nextFrame(page);
    expect(hidden).toEqual([]);

    // The second it counted for, and the second still to go.
    await expect.poll(() => hidden, { timeout: 3000 }).toEqual(["covered"]);
  });

  it("counts none of the time its element could be seen toward the next wait", async () => {
    const page = await open({ html: html(flush + dialogCss, inTheMiddle + dialog) });
    const hidden: string[] = [];
    showOn(page, {}, { wait: 400, onHidden: (why) => hidden.push(why) });
    setDialog(page, true);
    await new Promise((done) => setTimeout(done, 100));
    setDialog(page, false);
    await new Promise((done) => setTimeout(done, 600));

    setDialog(page, true);
    await nextFrame(page);
    await nextFrame(page);
    expect(hidden).toEqual([]);

    await expect.poll(() => hidden).toEqual(["covered"]);
  });

  it("never tells of an element its user scrolled away from", async () => {
    const page = await open({ html: html(flush, list) });
    const hidden: string[] = [];
    const shown = showOn(page, {}, { wait: 40, onHidden: (why) => hidden.push(why) });
    expectBeside(shown, "bottom");

    listOf(page).scrollTop = 100;
    await nextFrame(page);
    expect(drawnIn(shown.root)).toBeUndefined();

    await new Promise((done) => setTimeout(done, 250));
    expect(hidden).toEqual([]);
  });

  it("leaves nothing of the wait behind when it is taken away while its element is hidden", async () => {
    const page = await open({ html: html(flush + dialogCss, inTheMiddle + dialog) });
    const hidden: string[] = [];
    const shown = showOn(page, {}, { wait: 80, onHidden: (why) => hidden.push(why) });
    setDialog(page, true);
    await nextFrame(page);

    shown.tooltip.remove();
    await new Promise((done) => setTimeout(done, 250));

    expect(hidden).toEqual([]);
  });
});

describe("following what the engine reports", () => {
  const toolbar = `<div role="toolbar" aria-label="Invoices" style="position: absolute; left: 300px; top: 300px; display: flex; gap: 12px"><button data-target>New invoice</button></div>`;

  it("moves to the identical node a framework puts in its element's place", async () => {
    const shown = await show(toolbar);
    const before = expectBeside(shown, "bottom").element;

    // The toolbar re-renders with a new button before it and a new node for the step's.
    const exported = shown.page.document.createElement("button");
    exported.textContent = "Export";
    const replacement = shown.target.cloneNode(true) as Element;
    shown.target.replaceWith(exported, replacement);
    await reported(shown.page);

    const after = expectBeside({ ...shown, target: replacement }, "bottom").element;
    expect(after.left).toBeGreaterThan(before.left);
  });

  it("is gone in the next frame once its element is removed, and nothing runs while it is", async () => {
    const shown = await show(toolbar);
    expectBeside(shown, "bottom");

    shown.target.remove();
    await nextFrame(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();

    // The engine abstains, and a page that is still costs nothing.
    await reported(shown.page);
    const frames = vi.spyOn(shown.page.window, "requestAnimationFrame");
    await new Promise((done) => setTimeout(done, 100));
    expect(frames).not.toHaveBeenCalled();
    expect(drawnIn(shown.root)).toBeUndefined();
  });

  it("shows again when its element comes back", async () => {
    const shown = await show(toolbar);
    const bar = shown.target.parentElement;
    shown.target.remove();
    await reported(shown.page);
    expect(drawnIn(shown.root)).toBeUndefined();

    const back = shown.target.cloneNode(true) as Element;
    bar?.append(back);
    await reported(shown.page);

    expectBeside({ ...shown, target: back }, "bottom");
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
    expectBeside(shown, "bottom");
  });

  it("draws nothing for a step whose element isn't on the page, then shows it when it arrives", async () => {
    // A step for a button the page renders once its data has loaded.
    const page = await open({ html: html(flush, toolbar) });
    const target = targetIn(page.document);
    const bar = target.parentElement;
    const fingerprint = captureFingerprint(target);
    target.remove();
    const host = mountHost(page.document);
    const tooltip = showTooltip(host, {
      type: "tooltip",
      id: "new-invoice",
      body: "Start a new invoice from here.",
      target: fingerprint,
    });
    onTestFinished(() => {
      tooltip.remove();
    });
    expect(drawnIn(host.root)).toBeUndefined();

    bar?.append(target);
    await reported(page);

    expectBeside({ page, target, tooltip, root: host.root }, "bottom");
  });
});

describe("shown on its own, or with what a guide gives it", () => {
  it("is no dialog, takes no focus and holds no button where it is given none", async () => {
    const page = await open({ html: html(flush, inTheMiddle) });
    const { root } = showOn(page, { title: "Invoices" });

    const tooltip = theTooltip(root);
    expect(tooltip.hasAttribute("role")).toBe(false);
    expect(tooltip.hasAttribute("aria-labelledby")).toBe(false);
    expect(tooltip.hasAttribute("tabindex")).toBe(false);
    expect(root.querySelector("button")).toBeNull();
    expect(root.activeElement).toBeNull();
  });

  it("tells of a click on its element while it is shown, and of none once it is taken away", async () => {
    const page = await open({ html: html(flush, inTheMiddle) });
    const onTargetClick = vi.fn();
    const { target, tooltip } = showOn(page, {}, { onTargetClick });

    (target as HTMLElement).click();
    expect(onTargetClick).toHaveBeenCalledTimes(1);

    tooltip.remove();
    (target as HTMLElement).click();
    expect(onTargetClick).toHaveBeenCalledTimes(1);
  });

  it("listens for no click on the page where nobody asked to hear of one", async () => {
    const page = await open({ html: html(flush, inTheMiddle) });
    const added = vi.spyOn(page.document, "addEventListener");

    const { root } = showOn(page);

    expect(drawnIn(root)).toBeDefined();
    expect(added.mock.calls.filter(([type]) => type === "click")).toEqual([]);
  });
});

describe("taken away", () => {
  it("leaves nothing drawn and nothing running, however often it is asked", async () => {
    const shown = await show(inTheMiddle);
    expectBeside(shown, "bottom");

    shown.tooltip.remove();
    shown.tooltip.remove();

    expect(drawnIn(shown.root)).toBeUndefined();
    const frames = vi.spyOn(shown.page.window, "requestAnimationFrame");
    // A change that the anchoring, were it still watching, would ask a frame for.
    shown.target.replaceWith(shown.target.cloneNode(true));
    await new Promise((done) => setTimeout(done, 100));
    expect(frames).not.toHaveBeenCalled();
    expect(drawnIn(shown.root)).toBeUndefined();
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("shows beside its element and moves with it, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const target = page.document.querySelector("#text");
    if (!target) throw new Error("The page has no text.");
    const tooltip = test.show({
      type: "tooltip",
      id: "text",
      title: "A customer's page",
      body: "Drawn and moved with nothing the policy refuses.",
      target: captureFingerprint(target),
    });
    onTestFinished(() => {
      tooltip.remove();
    });
    const shown = { page, target, tooltip, root: test.host.root };
    const before = expectBeside(shown, "bottom").tooltip;

    page.document.body.prepend(page.document.createElement("hr"));
    await nextFrame(page);

    const after = expectBeside(shown, "bottom").tooltip;
    expect(after.top).toBeGreaterThan(before.top);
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
      <h1>Invoices</h1>
      <div id="note">3 invoices are overdue.</div>
      <p>INV-001 <x-badge>Paid</x-badge></p>
      <button data-target style="visibility: visible">New invoice</button>
    </main>`;

  /**
   * How a tooltip and each of its parts look on a page with this CSS: every
   * computed property and its size, but not where it is, which is its
   * element's doing. And how the page's own content looks.
   */
  async function appearance(css: string) {
    const shown = await show(
      content,
      { title: "Invoices", body: "Start a new invoice from here.", placement: "bottom" },
      css,
    );
    const tooltip = theTooltip(shown.root);
    return {
      tooltip: [tooltip, ...Array.from(tooltip.children)].map((part) => {
        const { transform, "drawn at": at, ...rest } = look(part);
        const { offsetWidth, offsetHeight } = part as HTMLElement;
        return {
          ...rest,
          at: at !== undefined,
          size: [offsetWidth, offsetHeight],
          moved: transform !== "none",
        };
      }),
      page: Array.from(shown.page.document.querySelectorAll("main, main *"), look),
    };
  }

  const cases = [
    ...hostile,
    {
      case: "rules for odux's own element, and custom properties by odux's own names",
      css: `:root { --odux-ink: rgb(255, 0, 0); --odux-font-sans: fantasy; }
        odux-root {
          --odux-bg: rgb(255, 0, 0) !important;
          --odux-border: rgb(255, 0, 0) !important;
          --odux-radius-sm: 40px !important;
          --odux-shadow-md: none !important;
          font-size: 40px !important;
          display: none !important;
        }
        button { margin: 3px; }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.tooltip).toEqual(plain.tooltip);
  });

  it("is drawn from the design system's tokens for a tooltip", async () => {
    const shown = await show(inTheMiddle, { title: "Invoices" });
    const tooltip = theTooltip(shown.root);
    const styles = shown.page.window.getComputedStyle(tooltip);
    const body = tooltip.querySelector(".body");

    expect(styles.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(styles.color).toBe("rgb(11, 15, 26)");
    expect(styles.borderTopColor).toBe("rgb(217, 220, 227)");
    expect(styles.borderTopLeftRadius).toBe("6px");
    expect(styles.fontSize).toBe("14px");
    expect(styles.lineHeight).toBe("20px");
    expect(styles.boxShadow).toContain("24px");
    expect(body && shown.page.window.getComputedStyle(body).color).toBe("rgb(75, 85, 99)");
  });
});
