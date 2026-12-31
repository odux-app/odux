import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { onFreshPage } from "../harness/harness.ts";
import type { DrawnTooltip, TooltipReading } from "../results.ts";

// The reader on the fixtures, with a tooltip drawn here as a product draws
// one: a box, and an arrow outside it whose tip touches the target's edge.
// Each case is one Usertour drew on these pages (products/usertour), drawn
// again by hand so the test needs no product running.

let browser: Browser;
let scripts: PageScripts;
let fixtures: Fixture[];

beforeAll(async () => {
  [browser, scripts, fixtures] = await Promise.all([
    chromium.launch(),
    bundlePageScripts(),
    listFixtures(),
  ]);
});
afterAll(() => browser.close());

function open<T>(name: string, use: (page: Page) => Promise<T>): Promise<T> {
  const fixture = fixtures.find((f) => f.name === name);
  if (!fixture) throw new Error(`No ${name} fixture`);
  return onFreshPage(browser, scripts, fixture, use);
}

/** Where the made-up product's tooltip is in what it draws. */
const drawn: DrawnTooltip = {
  root: "#product",
  bubble: "#product .bubble",
  arrow: "#product .arrow",
};

interface Drawing {
  /** The step whose element the tooltip is drawn at. */
  readonly at: string;
  /** The side of the element the tooltip is on. `bottom` is a tooltip under it. */
  readonly side: "bottom" | "left";
  /** How far the tip is from the element's edge. 0 touches it. */
  readonly gap?: number;
  /** How far the tip is from the middle of that edge, along it. */
  readonly along?: number;
}

/**
 * Draws a 200 by 60 box with a 20 by 10 arrow, both fixed in the top
 * window, as Usertour's are. The step's element may be inside an iframe.
 */
function draw(page: Page, drawing: Drawing): Promise<void> {
  return page.evaluate(({ at, side, gap = 0, along = 0 }) => {
    const find = (root: Document): { element: Element; dx: number; dy: number } | undefined => {
      const element = root.querySelector(`[data-bench-step="${at}"]`);
      if (element) return { element, dx: 0, dy: 0 };
      for (const frame of Array.from(root.querySelectorAll("iframe"))) {
        const inside = frame.contentDocument && find(frame.contentDocument);
        if (!inside) continue;
        const outer = frame.getBoundingClientRect();
        return {
          element: inside.element,
          dx: inside.dx + outer.left + frame.clientLeft,
          dy: inside.dy + outer.top + frame.clientTop,
        };
      }
      return undefined;
    };
    const found = find(document);
    if (!found) throw new Error(`No element for step "${at}".`);
    const box = found.element.getBoundingClientRect();
    const [left, top] = [box.left + found.dx, box.top + found.dy];
    const tip =
      side === "bottom"
        ? { x: left + box.width / 2 + along, y: top + box.height + gap }
        : { x: left - gap, y: top + box.height / 2 + along };
    const place = (name: string, x: number, y: number, width: number, height: number) => {
      const part = document.createElement("div");
      part.className = name;
      part.style.cssText =
        `position:fixed;left:${x}px;top:${y}px;width:${width}px;height:${height}px;` +
        "background:#333;z-index:9999";
      return part;
    };
    const root = document.createElement("div");
    root.id = "product";
    root.append(
      ...(side === "bottom"
        ? [
            place("arrow", tip.x - 10, tip.y, 20, 10),
            place("bubble", tip.x - 100, tip.y + 10, 200, 60),
          ]
        : [
            place("arrow", tip.x - 10, tip.y - 10, 10, 20),
            place("bubble", tip.x - 210, tip.y - 30, 200, 60),
          ]),
    );
    document.body.append(root);
  }, drawing);
}

function read(page: Page, step: string): Promise<TooltipReading> {
  return page.evaluate(([s, d]) => window.dapBench.readTooltip(s, d), [step, drawn] as const);
}

describe("readTooltip", () => {
  // Usertour draws its box under Export invoices, the arrow's tip on the
  // button's lower edge, at its middle.
  it("reads a tooltip whose arrow touches the middle of the step's edge as right", async () => {
    const reading = await open("invoices", async (page) => {
      await draw(page, { at: "export", side: "bottom" });
      return read(page, "export");
    });
    expect(reading).toMatchObject({
      drawn: true,
      verdict: "right",
      found: { step: "export" },
      among: 1,
    });
  });

  // Export is removed and the selector the picker saved finds Import, the
  // next button of the toolbar: the product draws its tooltip there.
  it("reads a tooltip on another element as wrong, and says which", async () => {
    const reading = await open("invoices", async (page) => {
      await draw(page, { at: "import", side: "bottom" });
      return read(page, "export");
    });
    expect(reading).toMatchObject({ drawn: true, verdict: "wrong", found: { step: "import" } });
    expect(reading.expected).toMatchObject({ step: "export" });
  });

  // The selector finds nothing and the product gives up: nothing is drawn.
  it("says nothing is drawn while the page has no tooltip", async () => {
    const reading = await open("invoices", (page) => read(page, "export"));
    expect(reading).toMatchObject({ drawn: false, expected: { step: "export" } });
  });

  // Usertour first draws its tooltip 20 pixels off its place and slides it
  // in over half a second. Until it has arrived the arrow touches nothing,
  // and the look must wait and read again, never count it as wrong.
  it("gives no verdict on a tooltip whose arrow touches no element", async () => {
    const reading = await open("invoices", async (page) => {
      await draw(page, { at: "help", side: "left", gap: 20 });
      return read(page, "help");
    });
    expect(reading).toMatchObject({ drawn: true, verdict: null, found: null, among: 0 });
  });

  // The Help button is at the end of the header, so a product puts its
  // tooltip beside it, the arrow pointing sideways.
  it("reads a tooltip beside its element, the arrow on the element's side", async () => {
    const reading = await open("invoices", async (page) => {
      await draw(page, { at: "help", side: "left" });
      return read(page, "help");
    });
    expect(reading).toMatchObject({ verdict: "right", found: { step: "help" }, among: 1 });
  });

  // Bootstrap's dashboard lists Orders as a link that fills its list item.
  // Both have the same box, nothing drawn tells them apart, and a user sees
  // the same thing for either: right, and `among` says there were two.
  it("counts the step's element as right among elements with the same box", async () => {
    const reading = await open("bootstrap-dashboard", async (page) => {
      await draw(page, { at: "orders", side: "bottom" });
      return read(page, "orders");
    });
    expect(reading).toMatchObject({ verdict: "right", found: { step: "orders" }, among: 2 });
  });

  // The search field is wider than a tooltip. At the edge of a window a
  // product shifts the box along the field, and the arrow with it, so the
  // tip is on the field's edge but not at its middle.
  it("reads an arrow that touches the step's edge away from its middle as right", async () => {
    const reading = await open("invoices", async (page) => {
      await draw(page, { at: "search", side: "bottom", along: -40 });
      return read(page, "search");
    });
    expect(reading).toMatchObject({ verdict: "right", found: { step: "search" } });
  });

  // The help desk's Send is inside a widget's iframe. A product that drew a
  // tooltip for it would draw in the page, over the frame, so the reader
  // places the frame's elements in the page's coordinates.
  it("reads a tooltip drawn over an iframe as pointing at the element inside it", async () => {
    const reading = await open("iframe-widget", async (page) => {
      await draw(page, { at: "send", side: "bottom" });
      return read(page, "send");
    });
    expect(reading).toMatchObject({ verdict: "right", found: { step: "send" } });
  });
});
