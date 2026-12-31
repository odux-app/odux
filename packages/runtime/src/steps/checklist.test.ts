import type { ChecklistStep } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { server, userEvent } from "vitest/browser";
import { hostile } from "../../test/hostile.ts";
import { html, look, open, type Page } from "../../test/page.ts";
import { flush, viewportOf } from "../../test/step.ts";
import { addInline, served } from "../../test/strict.ts";
import { showBanner } from "./banner.ts";
import {
  showChecklist,
  type Checklist,
  type ChecklistLine,
  type ChecklistOptions,
} from "./checklist.ts";
import { mountHost, type Host } from "../ui/host.ts";

// A checklist step on a customer's page. Each test opens a page of an app,
// shows the step, then does what a user does, with the pointer or the
// keyboard, and reads what is drawn and where keyboard focus is. A checklist
// among a page's flows, whose guides its lines start, is in checklists.test.ts.

/** An app's page: controls that take keyboard focus, and enough below them to scroll. */
const app = `
  <main style="padding: 80px 24px; height: 2000px">
    <h1 id="heading">Invoices</h1>
    <button id="new">New invoice</button>
    <a id="help" href="#help">Help</a>
  </main>`;

/**
 * The key that moves keyboard focus to the next control. Safari's Tab
 * passes over buttons unless the user has asked their system otherwise, and
 * Option with Tab is its key for every control.
 */
const toNext = server.browser === "webkit" ? "{Alt>}{Tab}{/Alt}" : "{Tab}";

const setup: ChecklistStep = {
  type: "checklist",
  id: "setup",
  title: "Set up Pennywell",
  body: "Three things, about five minutes.",
  items: [
    { flowId: "flow_first_invoice", label: "Send your first invoice" },
    { flowId: "flow_add_customer", label: "Add a customer" },
    { flowId: "flow_company_details", label: "Add your company's details" },
  ],
};

/** The step's lines with these of them done, each starting its guide, and what each pick was told. */
function linesWith(done: readonly number[] = []) {
  const picked = vi.fn<(flow: string) => void>();
  const state = { done: [...done] };
  const lines = (): ChecklistLine[] =>
    setup.items.map((item, index) => ({
      label: item.label,
      done: state.done.includes(index),
      pick: () => {
        picked(item.flowId);
      },
    }));
  return { lines, picked, state };
}

interface Shown {
  page: Page;
  checklist: Checklist;
  host: Host;
  root: ShadowRoot;
}

/** Shows a checklist step on the page. Taken away when the test ends. */
function showOn(page: Page, options: ChecklistOptions = {}, step: ChecklistStep = setup): Shown {
  const host = mountHost(page.document);
  const checklist = showChecklist(host, step, options);
  onTestFinished(() => {
    checklist.remove();
  });
  return { page, checklist, host, root: host.root };
}

/** Opens the app's page, or one with this body, and shows a checklist step on it. */
async function show(options: ChecklistOptions = {}, body = app, css = flush): Promise<Shown> {
  return showOn(await open({ html: html(css, body) }), options);
}

type Part =
  | "docked"
  | "corner"
  | "launcher"
  | "name"
  | "count"
  | "checklist"
  | "title"
  | "body"
  | "progress"
  | "bar"
  | "lines"
  | "next"
  | "close";

/** A part of the checklist by its class, or a failed test. */
function the(root: ShadowRoot, name: Part): HTMLElement {
  const part = root.querySelector<HTMLElement>(`.${name}`);
  if (!part) throw new Error(`The checklist has no ${name}.`);
  return part;
}

/** Each line of the list, in order. */
const rows = (root: ShadowRoot): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(".line"));

/** A line of the list, by its place, or a failed test. */
function row(root: ShadowRoot, at: number): HTMLElement {
  const found = rows(root)[at];
  if (!found) throw new Error(`The list has no line ${String(at)}.`);
  return found;
}

/** Whether the list is open: drawn, and said to be by its button. */
function isOpen(root: ShadowRoot): boolean {
  const open = the(root, "checklist").getClientRects().length > 0;
  expect(the(root, "launcher").getAttribute("aria-expanded")).toBe(String(open));
  return open;
}

/** The page's own control, by its id. */
function control(page: Page, id: string): HTMLElement {
  const found = page.document.getElementById(id);
  if (!found) throw new Error(`The page has no #${id}.`);
  return found;
}

const boxOf = (element: Element) => {
  const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
  return { left, top, right, bottom, width, height };
};

/** A press on something of the page or of the checklist, as a pointer's or a finger's, with its click. */
function press(page: Page, on: HTMLElement): void {
  on.dispatchEvent(new page.window.PointerEvent("pointerdown", { bubbles: true, composed: true }));
  on.click();
}

/** Buttons that do nothing, for a checklist that has to hold some. */
const controls = () => ({
  next: { label: "Done", press: vi.fn() },
  close: { label: "Close", press: vi.fn() },
});

describe("in the corner of the window", () => {
  it("shows as a button at the bottom, at the end of a line, 16 pixels from each edge", async () => {
    const { page, root } = await show();

    const button = boxOf(the(root, "launcher"));
    const window = viewportOf(page);
    // To a hundredth of a pixel: Firefox places it a few millionths off.
    expect(window.width - button.right).toBeCloseTo(16, 2);
    expect(window.height - button.bottom).toBeCloseTo(16, 2);
    expect(button.height).toBeCloseTo(38, 2);
    expect(isOpen(root)).toBe(false);
  });

  it("stays there as the page scrolls", async () => {
    const { page, root } = await show();
    const before = boxOf(the(root, "launcher"));

    page.window.scrollTo(0, 600);

    expect(page.window.scrollY).toBe(600);
    expect(boxOf(the(root, "launcher"))).toEqual(before);
  });

  it("moves none of the page's content, and covers the page under its button only", async () => {
    const page = await open({ html: html(flush, app) });
    const before = Array.from(page.document.querySelectorAll("main, main *"), boxOf);
    const { root } = showOn(page);

    expect(Array.from(page.document.querySelectorAll("main, main *"), boxOf)).toEqual(before);
    const button = boxOf(the(root, "launcher"));
    const at = (x: number, y: number) => page.document.elementFromPoint(x, y);
    // The host is what the page has at a point of odux's.
    expect(at(button.left + 4, button.top + 4)?.localName).toBe("odux-root");
    expect(at(button.left - 4, button.top + 4)?.localName).toBe("main");
    expect(at(button.left + 4, button.top - 4)?.localName).toBe("main");
    expect(at(button.right + 4, button.bottom + 4)?.localName).toBe("main");
  });

  it("opens its list above the button, at the same distance from the window's side", async () => {
    const { page, root } = await show();

    the(root, "launcher").click();

    expect(isOpen(root)).toBe(true);
    const list = boxOf(the(root, "checklist"));
    const button = boxOf(the(root, "launcher"));
    expect(list.width).toBe(320);
    expect(viewportOf(page).width - list.right).toBe(16);
    expect(button.top - list.bottom).toBe(8);
    // The button is where it was: the list takes no room from it.
    expect(viewportOf(page).height - button.bottom).toBe(16);
  });

  it("sits above a banner along the bottom of the window, whichever was drawn first", async () => {
    const news = { type: "banner", id: "news", body: "Card payments are coming.", edge: "bottom" };
    for (const first of ["banner", "checklist"] as const) {
      const page = await open({ html: html(flush, app) });
      const host = mountHost(page.document);
      const draw = {
        banner: () => showBanner(host, news as Parameters<typeof showBanner>[1]),
        checklist: () => showChecklist(host, setup),
      };
      const drawn =
        first === "banner" ? [draw.banner(), draw.checklist()] : [draw.checklist(), draw.banner()];
      onTestFinished(() => {
        for (const each of drawn) each.remove();
      });

      const bar = boxOf(host.root.querySelector(".banner") ?? page.document.body);
      const button = boxOf(the(host.root, "launcher"));
      expect(bar.bottom).toBe(viewportOf(page).height);
      expect(bar.top - button.bottom).toBe(16);
    }
  });

  it("is back at the window's edge once the banner under it is taken away, and the banner's box stays for it", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    const banner = showBanner(host, { type: "banner", id: "news", body: "News.", edge: "bottom" });
    const checklist = showChecklist(host, setup);
    onTestFinished(() => {
      checklist.remove();
    });

    banner.remove();

    expect(host.root.querySelector(".banner")).toBeNull();
    expect(viewportOf(page).height - boxOf(the(host.root, "launcher")).bottom).toBe(16);
  });

  it("leaves a banner along the top where it is", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    const banner = showBanner(host, { type: "banner", id: "news", body: "News." });
    const checklist = showChecklist(host, setup);
    onTestFinished(() => {
      banner.remove();
      checklist.remove();
    });

    expect(boxOf(host.root.querySelector(".banner") ?? page.document.body).top).toBe(0);
    expect(viewportOf(page).height - boxOf(the(host.root, "launcher")).bottom).toBe(16);
  });

  it("fits a window narrower than its list: both are as wide as the window leaves, and the title is cut short", async () => {
    const page = await open({ html: html(flush, app) });
    const frame = page.window.frameElement;
    if (!(frame instanceof HTMLIFrameElement)) throw new Error("The page is in no iframe.");
    frame.width = "280";
    const long = { ...setup, title: "Everything to set up before you send your first invoice" };
    const { root } = showOn(page, {}, long);
    the(root, "launcher").click();

    const width = viewportOf(page).width;
    const button = boxOf(the(root, "launcher"));
    const list = boxOf(the(root, "checklist"));
    expect(button.left).toBeGreaterThanOrEqual(16);
    expect(width - button.right).toBe(16);
    expect(list.left).toBe(16);
    expect(list.width).toBe(width - 32);
    // The count is whole, and the title gives way to it.
    const count = the(root, "count");
    expect(count.scrollWidth).toBe(count.clientWidth);
    expect(the(root, "name").scrollWidth).toBeGreaterThan(the(root, "name").clientWidth);
  });

  it("scrolls its lines where the window is too short for them, with its title and its cross in view", async () => {
    const page = await open({ html: html(flush, app) });
    const frame = page.window.frameElement;
    if (!(frame instanceof HTMLIFrameElement)) throw new Error("The page is in no iframe.");
    frame.height = "220";
    const { root } = showOn(page, { controls: controls() });
    the(root, "launcher").click();

    const list = boxOf(the(root, "checklist"));
    expect(list.top).toBeGreaterThanOrEqual(16);
    const lines = the(root, "lines");
    expect(lines.scrollHeight).toBeGreaterThan(lines.clientHeight);
    // They scroll: the last line comes into the list, and none is drawn outside it.
    lines.scrollTop = lines.scrollHeight;
    expect(lines.scrollTop).toBeGreaterThan(0);
    expect(boxOf(row(root, 2)).bottom).toBeLessThanOrEqual(boxOf(lines).bottom);
    expect(boxOf(row(root, 0)).top).toBeLessThan(boxOf(lines).top);
    expect(page.window.getComputedStyle(lines).overflowY).toBe("auto");
    expect(boxOf(the(root, "title")).top).toBeGreaterThan(list.top);
    expect(boxOf(the(root, "close")).top).toBeGreaterThan(list.top);
  });

  it("breaks a word longer than the list is wide rather than let it out", async () => {
    const address = `https://pennywell.example/${"settings/".repeat(12)}company`;
    const { root } = await show({ lines: () => [{ label: address, done: false }] });
    the(root, "launcher").click();

    const list = boxOf(the(root, "checklist"));
    const line = boxOf(row(root, 0));
    expect(list.width).toBe(320);
    expect(line.right).toBeLessThanOrEqual(list.right);
    expect(line.height).toBeGreaterThan(36);
  });
});

describe("what it says", () => {
  it("says the list's title on its button, with how many of its lines are done", async () => {
    const { root } = await show({ lines: linesWith([1]).lines });

    expect(the(root, "name").textContent).toBe("Set up Pennywell");
    expect(the(root, "count").textContent).toBe("1/3");
    expect(the(root, "launcher").textContent).toBe("Set up Pennywell1/3");
  });

  it("counts every item as to do where it is told nothing of them", async () => {
    const { root } = await show();

    expect(the(root, "count").textContent).toBe("0/3");
    expect(rows(root).map((line) => line.localName)).toEqual(["div", "div", "div"]);
  });

  it("holds the title, the line under it and each item's words in order, all as text", async () => {
    const { root } = await show({ lines: linesWith().lines });
    the(root, "launcher").click();

    expect(the(root, "title").textContent).toBe("Set up Pennywell");
    expect(the(root, "title").localName).toBe("h2");
    expect(the(root, "body").textContent).toBe("Three things, about five minutes.");
    expect(rows(root).map((line) => line.textContent)).toEqual([
      "Send your first invoice",
      "Add a customer",
      "Add your company's details",
    ]);
  });

  it("has no line under its title where the step has none", async () => {
    const page = await open({ html: html(flush, app) });
    const bare: ChecklistStep = {
      type: "checklist",
      id: setup.id,
      title: setup.title,
      items: setup.items,
    };
    const { root } = showOn(page, {}, bare);

    expect(root.querySelector(".body")).toBeNull();
  });

  it("shows markup in its words as the words they are, and adds no element for it", async () => {
    const page = await open({ html: html(flush, app) });
    const markup = `<img src=x onerror="window.ran = true"><b>bold</b>`;
    const step: ChecklistStep = {
      ...setup,
      title: markup,
      body: markup,
      items: [{ flowId: "f", label: markup }],
    };
    const { root } = showOn(page, {}, step);
    the(root, "launcher").click();

    for (const name of ["name", "title", "body"] as const) {
      expect(the(root, name).textContent).toBe(markup);
    }
    expect(row(root, 0).textContent).toBe(markup);
    expect(root.querySelector("img, b")).toBeNull();
    expect((page.window as { ran?: boolean }).ran).toBeUndefined();
  });

  it("tells a screen reader that its button opens a list, which list, and whether it is open", async () => {
    const { root } = await show();
    const button = the(root, "launcher");
    const list = the(root, "checklist");

    expect(button.getAttribute("aria-controls")).toBe(list.id);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.click();
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("is a region named by its title, with how far along it is under the same name", async () => {
    const { root } = await show({ lines: linesWith([0, 2]).lines });
    const list = the(root, "checklist");
    const progress = the(root, "progress");

    expect(list.localName).toBe("section");
    expect(list.getAttribute("aria-labelledby")).toBe(the(root, "title").id);
    expect(progress.getAttribute("role")).toBe("progressbar");
    expect(progress.getAttribute("aria-labelledby")).toBe(the(root, "title").id);
    expect(progress.getAttribute("aria-valuemin")).toBe("0");
    expect(progress.getAttribute("aria-valuemax")).toBe("3");
    expect(progress.getAttribute("aria-valuenow")).toBe("2");
  });

  it("gives two checklists ids of their own", async () => {
    const page = await open({ html: html(flush, app) });
    const { root } = showOn(page);
    showOn(page);

    // Both are in the page's one host: a list and its title each.
    const ids = Array.from(root.querySelectorAll("[id]"), (element) => element.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    expect(
      Array.from(root.querySelectorAll(".launcher"), (button) =>
        button.getAttribute("aria-controls"),
      ),
    ).toEqual([ids[0], ids[2]]);
  });
});

describe("its lines", () => {
  /** How a line's tick is drawn: the shapes it is made of, and what a screen reader hears. */
  const tickOf = (line: HTMLElement) => {
    const tick = line.querySelector("svg");
    return {
      shapes: Array.from(tick?.children ?? [], (shape) => shape.getAttribute("class")),
      role: tick?.getAttribute("role") ?? null,
      name: tick?.getAttribute("aria-label") ?? null,
      hidden: tick?.getAttribute("aria-hidden") ?? null,
    };
  };

  it("draws a ring before a line to do, which a screen reader passes over, and a named tick on a disc before a done one", async () => {
    const { root } = await show({ lines: linesWith([1]).lines });

    expect(tickOf(row(root, 0))).toEqual({
      shapes: ["ring"],
      role: null,
      name: null,
      hidden: "true",
    });
    expect(tickOf(row(root, 1))).toEqual({
      shapes: ["disc", "check"],
      role: "img",
      name: "Completed",
      hidden: null,
    });
    expect(row(root, 0).classList.contains("done")).toBe(false);
    expect(row(root, 1).classList.contains("done")).toBe(true);
  });

  it("calls a done line's tick by the caller's word for it", async () => {
    const { root } = await show({ lines: linesWith([0]).lines, doneLabel: "Erledigt" });

    expect(tickOf(row(root, 0)).name).toBe("Erledigt");
  });

  it("has a button for a line that starts a guide, done or not, and words alone for one that starts none", async () => {
    const lines = (): ChecklistLine[] => [
      { label: "Send your first invoice", done: true, pick: vi.fn() },
      { label: "Add a customer", done: false, pick: vi.fn() },
      { label: "Add your company's details", done: true },
      { label: "Connect your bank", done: false },
    ];
    const { root } = await show({ lines });

    expect(rows(root).map((line) => line.localName)).toEqual(["button", "button", "div", "div"]);
    expect(rows(root).map((line) => line.parentElement?.localName)).toEqual([
      "li",
      "li",
      "li",
      "li",
    ]);
    expect(the(root, "lines").localName).toBe("ul");
    expect(row(root, 0).getAttribute("type")).toBe("button");
  });

  it("starts a line's guide when the line is pressed, once, and closes the list", async () => {
    const given = linesWith();
    const { root } = await show({ lines: given.lines });
    the(root, "launcher").click();

    row(root, 1).click();

    expect(given.picked.mock.calls).toEqual([["flow_add_customer"]]);
    expect(isOpen(root)).toBe(false);
  });

  it("draws its lines again when asked: a line done since is ticked and counted, and the bar is longer", async () => {
    const given = linesWith();
    const { checklist, root } = await show({ lines: given.lines });
    the(root, "launcher").click();
    expect(the(root, "bar").getBoundingClientRect().width).toBe(0);

    given.state.done = [0];
    checklist.refresh();

    expect(the(root, "count").textContent).toBe("1/3");
    expect(row(root, 0).classList.contains("done")).toBe(true);
    expect(the(root, "progress").getAttribute("aria-valuenow")).toBe("1");
    const whole = the(root, "progress").getBoundingClientRect().width;
    expect(the(root, "bar").getBoundingClientRect().width).toBeCloseTo(whole / 3, 1);
    // Drawn again where it was: the list is still open.
    expect(isOpen(root)).toBe(true);
    expect(rows(root)).toHaveLength(3);
  });

  it("reads its lines again each time it is opened, and not when it is closed", async () => {
    const given = linesWith();
    const lines = vi.fn(given.lines);
    const { root } = await show({ lines });
    expect(lines).toHaveBeenCalledTimes(1);

    given.state.done = [2];
    the(root, "launcher").click();
    expect(lines).toHaveBeenCalledTimes(2);
    expect(the(root, "count").textContent).toBe("1/3");
    expect(row(root, 2).classList.contains("done")).toBe(true);

    the(root, "launcher").click();
    expect(lines).toHaveBeenCalledTimes(2);
  });

  it("doesn't open where it finds no line left to show, and is gone", async () => {
    const state: { lines: ChecklistLine[] } = { lines: [{ label: "Add a customer", done: false }] };
    const page = await open({ html: html(flush, app) });
    const added = vi.spyOn(page.document, "addEventListener");
    const { root } = showOn(page, { lines: () => state.lines });
    const button = the(root, "launcher");

    state.lines = [];
    button.click();

    expect(root.childElementCount).toBe(0);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(added).not.toHaveBeenCalled();
  });

  it("draws nothing while it has no line, and shows once it has one", async () => {
    const state: { lines: ChecklistLine[] } = { lines: [] };
    const { checklist, root } = await show({ lines: () => state.lines });
    expect(root.childElementCount).toBe(0);

    state.lines = [{ label: "Add a customer", done: false }];
    checklist.refresh();
    expect(the(root, "count").textContent).toBe("0/1");

    state.lines = [];
    checklist.refresh();
    expect(root.childElementCount).toBe(0);
  });
});

describe("its buttons", () => {
  it("has its cross in the list's corner, and tells the caller of a press", async () => {
    const given = controls();
    const { root } = await show({ controls: given, lines: linesWith().lines });
    the(root, "launcher").click();

    const list = boxOf(the(root, "checklist"));
    const cross = boxOf(the(root, "close"));
    expect(list.right - cross.right).toBe(13);
    expect(cross.top - list.top).toBe(13);
    expect(the(root, "close").getAttribute("aria-label")).toBe("Close");
    // The title stops short of it.
    expect(boxOf(the(root, "title")).right).toBeLessThanOrEqual(cross.left);

    the(root, "close").click();
    expect(given.close.press).toHaveBeenCalledTimes(1);
    expect(given.next.press).not.toHaveBeenCalled();
  });

  it("has no cross where it is given none", async () => {
    const { root } = await show({ controls: { next: controls().next } });

    expect(root.querySelector(".close")).toBeNull();
  });

  it("has the button that finishes it only while every line is done", async () => {
    const given = linesWith([0, 1]);
    const buttons = controls();
    const { checklist, root } = await show({ controls: buttons, lines: given.lines });
    the(root, "launcher").click();
    expect(root.querySelector(".next")).toBeNull();

    given.state.done = [0, 1, 2];
    checklist.refresh();
    expect(the(root, "next").textContent).toBe("Done");
    the(root, "next").click();
    expect(buttons.next.press).toHaveBeenCalledTimes(1);

    given.state.done = [0];
    checklist.refresh();
    expect(root.querySelector(".next")).toBeNull();
  });

  it("has no such button where it is given none, though every line is done", async () => {
    const { root } = await show({ lines: linesWith([0, 1, 2]).lines });

    expect(root.querySelector(".next")).toBeNull();
    expect(the(root, "count").textContent).toBe("3/3");
  });
});

describe("opening and closing", () => {
  it("opens when its button is pressed, and closes when it is pressed again", async () => {
    const { root } = await show();

    the(root, "launcher").click();
    expect(isOpen(root)).toBe(true);
    the(root, "launcher").click();
    expect(isOpen(root)).toBe(false);
  });

  it("closes at a press anywhere else on the page, which the page hears as it would", async () => {
    const { page, root } = await show();
    const heard = vi.fn();
    control(page, "new").addEventListener("click", heard);
    the(root, "launcher").click();

    press(page, control(page, "new"));

    expect(isOpen(root)).toBe(false);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("stays open at a press on the list itself", async () => {
    const { page, root } = await show({ lines: linesWith().lines });
    the(root, "launcher").click();

    press(page, the(root, "title"));
    expect(isOpen(root)).toBe(true);

    // Nor does a press on its own button close it and open it again.
    press(page, the(root, "launcher"));
    expect(isOpen(root)).toBe(false);
  });

  it("closes at Escape wherever keyboard focus is, and the page hears the key", async () => {
    const { page, root } = await show();
    const heard = vi.fn();
    page.document.addEventListener("keydown", heard);
    the(root, "launcher").click();
    control(page, "new").focus();

    await userEvent.keyboard("{Escape}");

    expect(isOpen(root)).toBe(false);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(page.document.activeElement).toBe(control(page, "new"));
  });

  it("is never ended by Escape or a press elsewhere: its cross is told of neither", async () => {
    const given = controls();
    const { page, root } = await show({ controls: given });
    the(root, "launcher").click();
    await userEvent.keyboard("{Escape}");
    the(root, "launcher").click();
    press(page, control(page, "heading"));

    expect(isOpen(root)).toBe(false);
    expect(given.close.press).not.toHaveBeenCalled();
    expect(the(root, "launcher").isConnected).toBe(true);
  });

  it("hears nothing of the page while it is closed, and nothing once it is taken away", async () => {
    const page = await open({ html: html(flush, app) });
    const added = vi.spyOn(page.document, "addEventListener");
    const removed = vi.spyOn(page.document, "removeEventListener");
    const { checklist, root } = showOn(page);
    expect(added).not.toHaveBeenCalled();

    the(root, "launcher").click();
    expect(added.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);
    the(root, "launcher").click();
    expect(removed.mock.calls.map(([type]) => type).sort()).toEqual(["keydown", "pointerdown"]);

    the(root, "launcher").click();
    checklist.remove();
    expect(removed).toHaveBeenCalledTimes(4);
    expect(added).toHaveBeenCalledTimes(4);
  });
});

describe("with the keyboard alone", () => {
  it("is reached from the page's last control, and opened with Enter", async () => {
    const { page, root } = await show();
    control(page, "help").focus();

    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(the(root, "launcher"));
    await userEvent.keyboard("{Enter}");

    expect(isOpen(root)).toBe(true);
    // Focus stays on the button: the list follows it in the Tab order.
    expect(root.activeElement).toBe(the(root, "launcher"));
  });

  it("goes from the button through each line, then the button that finishes it, then its cross", async () => {
    const { root } = await show({ controls: controls(), lines: linesWith([0, 1, 2]).lines });
    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");

    const reached: (Element | null)[] = [];
    for (let press = 0; press < 5; press += 1) {
      await userEvent.keyboard(toNext);
      reached.push(root.activeElement);
    }

    expect(reached).toEqual([...rows(root), the(root, "next"), the(root, "close")]);
  });

  it("passes over a line that starts no guide, and over the whole list while it is closed", async () => {
    const lines = (): ChecklistLine[] => [
      { label: "Send your first invoice", done: true },
      { label: "Add a customer", done: false, pick: vi.fn() },
    ];
    const { page, root } = await show({ controls: controls(), lines });
    the(root, "launcher").focus();

    await userEvent.keyboard(toNext);
    // Nowhere in the list: odux's host is the last thing on the page, and
    // focus leaves it, or in Firefox stays on the button.
    expect(the(root, "checklist").contains(root.activeElement)).toBe(false);

    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(row(root, 1));
    expect(page.document.activeElement?.localName).toBe("odux-root");
  });

  it("starts a line's guide with Enter, and with the space bar", async () => {
    const given = linesWith();
    const { root } = await show({ lines: given.lines });

    for (const key of ["{Enter}", " "]) {
      the(root, "launcher").focus();
      await userEvent.keyboard("{Enter}");
      await userEvent.keyboard(toNext);
      await userEvent.keyboard(key);
    }

    expect(given.picked.mock.calls).toEqual([["flow_first_invoice"], ["flow_first_invoice"]]);
    expect(isOpen(root)).toBe(false);
  });

  it("puts keyboard focus on its button when a line is picked and nothing took focus from the line", async () => {
    const { root } = await show({ lines: linesWith().lines });
    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);

    await userEvent.keyboard("{Enter}");

    expect(root.activeElement).toBe(the(root, "launcher"));
  });

  it("leaves keyboard focus where a picked line's guide put it", async () => {
    const { page, root } = await show({
      lines: () => [
        {
          label: "Send your first invoice",
          done: false,
          pick: () => {
            control(page, "new").focus();
          },
        },
      ],
    });
    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);

    await userEvent.keyboard("{Enter}");

    expect(page.document.activeElement).toBe(control(page, "new"));
    expect(isOpen(root)).toBe(false);
  });

  it("closes at Escape with focus back on its button where it was in the list", async () => {
    const { root } = await show({ lines: linesWith().lines });
    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(row(root, 0));

    await userEvent.keyboard("{Escape}");

    expect(isOpen(root)).toBe(false);
    expect(root.activeElement).toBe(the(root, "launcher"));
  });

  it("keeps keyboard focus on the same line when its lines are drawn again", async () => {
    const given = linesWith();
    const { checklist, root } = await show({ lines: given.lines });
    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(toNext);
    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(row(root, 1));

    given.state.done = [1];
    checklist.refresh();

    expect(root.activeElement).toBe(row(root, 1));
  });

  it("draws the design system's focus ring on its button and on a line", async () => {
    const { page, root } = await show({ lines: linesWith().lines });
    control(page, "help").focus();
    await userEvent.keyboard(toNext);
    await userEvent.keyboard("{Enter}");

    const ringOf = (element: Element) => {
      const ring = page.window.getComputedStyle(element);
      return [ring.outlineStyle, ring.outlineWidth, ring.outlineColor, ring.outlineOffset];
    };
    const ring = ["solid", "2px", "rgb(124, 77, 255)", "2px"];
    expect(ringOf(the(root, "launcher"))).toEqual(ring);
    await userEvent.keyboard(toNext);
    expect(ringOf(row(root, 0))).toEqual(ring);
    // A line's ring is whole: the list that scrolls has room around its lines.
    const lines = boxOf(the(root, "lines"));
    const line = boxOf(row(root, 0));
    expect(line.left - lines.left).toBeGreaterThanOrEqual(4);
    expect(line.top - lines.top).toBeGreaterThanOrEqual(4);
  });
});

describe("keyboard focus", () => {
  it("stays where the user has it when the checklist shows", async () => {
    const page = await open({ html: html(flush, app) });
    control(page, "new").focus();

    showOn(page);

    expect(page.document.activeElement).toBe(control(page, "new"));
  });

  it("moves to its button where it is asked to, without scrolling the page", async () => {
    const page = await open({ html: html(flush, app) });
    page.window.scrollTo(0, 400);
    control(page, "new").focus({ preventScroll: true });

    const { root } = showOn(page, { focus: true });

    expect(root.activeElement).toBe(the(root, "launcher"));
    expect(page.window.scrollY).toBe(400);
  });

  it("leaves the page's controls to the keyboard: nothing of the page is out of reach", async () => {
    const { page, root } = await show();
    the(root, "launcher").click();

    control(page, "new").focus();
    await userEvent.keyboard(toNext);

    expect(page.document.activeElement).toBe(control(page, "help"));
  });
});

describe("taken away", () => {
  it("leaves nothing drawn, however often it is taken away", async () => {
    const { checklist, root } = await show();
    the(root, "launcher").click();

    checklist.remove();
    checklist.remove();

    expect(root.childElementCount).toBe(0);
  });

  it("draws nothing more when asked to draw its lines again", async () => {
    const { checklist, root } = await show();

    checklist.remove();
    checklist.refresh();

    expect(root.childElementCount).toBe(0);
  });

  it("leaves a banner along the bottom where it was", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    const banner = showBanner(host, { type: "banner", id: "news", body: "News.", edge: "bottom" });
    onTestFinished(() => {
      banner.remove();
    });
    const checklist = showChecklist(host, setup);

    checklist.remove();

    expect(Array.from(host.root.children, (element) => element.className)).toEqual([
      "banners bottom",
    ]);
    expect(host.root.querySelector(".banners")?.childElementCount).toBe(1);
  });

  it("is drawn in the host before the host is on the page, and shows with it", async () => {
    const page = await open({ html: html(flush, "") });
    const body = page.document.body;
    body.remove();
    const { root } = showOn(page);
    expect(the(root, "launcher").getClientRects()).toHaveLength(0);

    page.document.documentElement.append(body);

    await expect.poll(() => the(root, "launcher").getClientRects().length).toBe(1);
  });

  it("draws nothing in a document with no window", () => {
    const loose = document.implementation.createHTMLDocument("");
    const host = mountHost(loose);

    const checklist = showChecklist(host, setup);
    checklist.refresh();
    checklist.open();

    // Before it is taken away, which would leave nothing either way.
    expect(host.root.childElementCount).toBe(0);
    expect(() => {
      checklist.remove();
    }).not.toThrow();
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("is drawn with its styles, opens, ticks a line, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const root = test.host.root;
    const given = linesWith();
    const checklist = test.showChecklist(setup, { lines: given.lines, controls: controls() });
    onTestFinished(() => {
      checklist.remove();
    });

    the(root, "launcher").click();
    given.state.done = [0];
    checklist.refresh();

    // To a hundredth of a pixel: on Linux, Firefox gives a served frame's
    // width with a remainder in its fifth decimal.
    expect(viewportOf(page).width - boxOf(the(root, "launcher")).right).toBeCloseTo(16, 2);
    expect(page.window.getComputedStyle(the(root, "count")).backgroundColor).toBe(
      "rgb(239, 234, 255)",
    );
    expect(boxOf(the(root, "checklist")).width).toBe(320);
    // The bar's length is set through its style object, which the policy allows.
    expect(the(root, "bar").getBoundingClientRect().width).toBeGreaterThan(0);

    // All the browser has to report is what this test adds now.
    const { added } = await addInline(page, test);
    const others = test.refused.filter(({ on }) => on === null || !added.includes(on));
    expect(others.map(({ what }) => what)).toEqual([]);
  });
});

describe("the page's CSS doesn't change how it looks", () => {
  /** A customer's page: the kinds of element an app's screen is made of, one of them a custom element. */
  const content = `
    <main>
      <h1>Invoices</h1>
      <div id="note">3 invoices are overdue.</div>
      <p>INV-001 <x-badge>Paid</x-badge> <strong>Overdue</strong> <span>30 days</span></p>
      <ul><li>First</li></ul>
      <button>New invoice</button>
    </main>`;

  /** What follows from the window's width, which a page's scrollbar changes. */
  const fromTheWindow = [
    "perspective-origin",
    "transform-origin",
    "drawn at",
    "width",
    "inline-size",
  ];

  /**
   * How an open checklist and each of its parts look on a page with this
   * CSS: every computed property and its size, and where it is from the
   * window's corner. And how the page's own content looks.
   */
  async function appearance(css: string) {
    const { page, root } = await show(
      { controls: controls(), lines: linesWith([0, 1, 2]).lines },
      content,
      css,
    );
    the(root, "launcher").click();
    const window = viewportOf(page);
    const parts = Array.from(
      root.querySelectorAll(".corner, .corner *"),
      (part): Record<string, unknown> => {
        const box = part.getBoundingClientRect();
        return {
          ...Object.fromEntries(Object.entries(look(part)).filter(([name]) => name !== "drawn at")),
          from: [window.width - box.right, window.height - box.bottom, box.width, box.height],
        };
      },
    );
    const box = the(root, "docked").parentElement;
    return {
      checklist: [
        ...parts,
        ...[the(root, "docked"), box].map((element) =>
          Object.fromEntries(
            Object.entries(element ? look(element) : {}).filter(
              ([name]) => !fromTheWindow.includes(name),
            ),
          ),
        ),
      ],
      page: Array.from(page.document.querySelectorAll("main, main *"), look),
    };
  }

  const cases = [
    ...hostile,
    {
      case: "rules for odux's own element and for the kinds of element a checklist is made of, and custom properties by odux's own names",
      css: `:root { --odux-ink: rgb(255, 0, 0); --odux-accent: rgb(255, 0, 0); }
        odux-root {
          --odux-accent: rgb(255, 0, 0) !important;
          --odux-border: rgb(255, 0, 0) !important;
          font-size: 40px !important;
          display: none !important;
        }
        section, h2, p, ul, li, span { display: none !important; color: rgb(255, 0, 0) !important; }
        svg, circle, path { fill: rgb(255, 0, 0) !important; stroke: rgb(255, 0, 0) !important; }
        [role="progressbar"] { height: 40px !important; background: rgb(255, 0, 0) !important; }
        [aria-expanded] { position: static !important; background: rgb(255, 0, 0) !important; }
        button { margin: 3px; }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.checklist).toEqual(plain.checklist);
  });

  it("is drawn from the design system's tokens: on its background, with its border, its shadow and its ink", async () => {
    const { page, root } = await show({ controls: controls(), lines: linesWith([0]).lines });
    the(root, "launcher").click();
    const styles = (element: Element) => page.window.getComputedStyle(element);

    for (const name of ["launcher", "checklist"] as const) {
      expect(styles(the(root, name)).backgroundColor).toBe("rgb(255, 255, 255)");
      expect(styles(the(root, name)).borderTopColor).toBe("rgb(217, 220, 227)");
      expect(styles(the(root, name)).borderTopWidth).toBe("1px");
      expect(styles(the(root, name)).boxShadow).toContain("24px");
      expect(styles(the(root, name)).color).toBe("rgb(11, 15, 26)");
      expect(styles(the(root, name)).fontSize).toBe("14px");
      expect(styles(the(root, name)).lineHeight).toBe("20px");
    }
    // A pill, and a list with the corners of a popover.
    expect(styles(the(root, "launcher")).borderTopLeftRadius).toBe("999px");
    expect(styles(the(root, "launcher")).fontWeight).toBe("500");
    expect(styles(the(root, "checklist")).borderTopLeftRadius).toBe("10px");
    expect(styles(the(root, "checklist")).paddingTop).toBe("16px");
    // The count is a badge on the tinted ground, in the caption's size.
    expect(styles(the(root, "count")).backgroundColor).toBe("rgb(239, 234, 255)");
    expect(styles(the(root, "count")).fontSize).toBe("12px");
    expect(styles(the(root, "count")).lineHeight).toBe("16px");
    expect(styles(the(root, "title")).fontWeight).toBe("600");
    expect(styles(the(root, "body")).color).toBe("rgb(75, 85, 99)");
    expect(styles(the(root, "bar")).backgroundColor).toBe("rgb(124, 77, 255)");
    expect(styles(the(root, "progress")).backgroundColor).toBe("rgb(243, 244, 246)");
    expect(styles(the(root, "close")).color).toBe("rgb(75, 85, 99)");
  });

  it("draws a done line's tick in the accent with a tick of the colour that goes on it, and a ring in the muted ink", async () => {
    const { page, root } = await show({ lines: linesWith([0]).lines });
    const styles = (selector: string) => {
      const shape = root.querySelector(selector);
      if (!shape) throw new Error(`Nothing drawn matches ${selector}.`);
      return page.window.getComputedStyle(shape);
    };

    expect(styles(".disc").fill).toBe("rgb(124, 77, 255)");
    expect(styles(".check").stroke).toBe("rgb(255, 255, 255)");
    expect(styles(".check").fill).toBe("none");
    expect(styles(".check").strokeWidth).toBe("2px");
    expect(styles(".check").strokeLinecap).toBe("round");
    expect(styles(".ring").stroke).toBe("rgb(75, 85, 99)");
    expect(styles(".ring").fill).toBe("none");
    expect(styles(".tick").width).toBe("20px");
    expect(styles(".tick").height).toBe("20px");
    // A done line's words step back, and one to do keeps the ink.
    expect(styles(".line.done > .label").color).toBe("rgb(75, 85, 99)");
    expect(styles(".line:not(.done) > .label").color).toBe("rgb(11, 15, 26)");
  });

  it("is drawn in its flow's own look, and leaves the host's as it was", async () => {
    const theme = {
      colors: { background: "#0f172a", ink: "#f8fafc", accent: "#22c55e", border: "#334155" },
      corners: { medium: 2 },
    };
    const { page, host, root } = await show({ theme, lines: linesWith([0]).lines });
    const styles = (element: Element) => page.window.getComputedStyle(element);

    expect(styles(the(root, "launcher")).backgroundColor).toBe("rgb(15, 23, 42)");
    expect(styles(the(root, "launcher")).color).toBe("rgb(248, 250, 252)");
    expect(styles(the(root, "checklist")).borderTopColor).toBe("rgb(51, 65, 85)");
    expect(styles(the(root, "checklist")).borderTopLeftRadius).toBe("2px");
    expect(styles(the(root, "bar")).backgroundColor).toBe("rgb(34, 197, 94)");
    expect(styles(root.querySelector(".disc") ?? host.element).fill).toBe("rgb(34, 197, 94)");
    expect(styles(host.element).getPropertyValue("--odux-accent").trim()).toBe("#7c4dff");
  });

  it("follows the page's direction: on a right-to-left page it is in the left corner, with its cross at the list's left", async () => {
    const page = await open({ html: html(flush, app) });
    page.document.documentElement.dir = "rtl";
    const { root } = showOn(page, { controls: controls(), lines: linesWith().lines });
    the(root, "launcher").click();

    const list = boxOf(the(root, "checklist"));
    expect(boxOf(the(root, "launcher")).left).toBe(16);
    expect(list.left).toBe(16);
    expect(boxOf(the(root, "close")).left - list.left).toBe(13);
    const line = boxOf(row(root, 0));
    const tick = boxOf(row(root, 0).querySelector("svg") ?? row(root, 0));
    expect(line.right - tick.right).toBe(8);
  });
});
