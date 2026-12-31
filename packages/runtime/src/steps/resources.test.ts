import type { ChecklistStep, ResourceCentreStep } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { server, userEvent } from "vitest/browser";
import { hostile } from "../../test/hostile.ts";
import { html, look, open, type Page } from "../../test/page.ts";
import { flush, viewportOf } from "../../test/step.ts";
import { addInline, served } from "../../test/strict.ts";
import { showBanner } from "./banner.ts";
import { showChecklist } from "./checklist.ts";
import { mountHost, type Host } from "../ui/host.ts";
import {
  showResources,
  type ResourceLine,
  type Resources,
  type ResourcesOptions,
} from "./resources.ts";

// A resource centre step on a customer's page. Each test opens a page of an
// app, shows the step, then does what a user does, with the pointer or the
// keyboard, and reads what is drawn and where keyboard focus is. A resource
// centre among a page's flows, whose lines start them, is in centre.test.ts.
// How a launcher and its panel open and close is the corner's (corner.ts),
// which the checklist's tests hold too.

/** An app's page: controls that take keyboard focus, and enough below them to scroll. */
const app = `
  <main style="padding: 80px 24px; height: 2000px">
    <h1 id="heading">Invoices</h1>
    <button id="new">New invoice</button>
    <a id="docs" href="#docs">Docs</a>
  </main>`;

/**
 * The key that moves keyboard focus to the next control. Safari's Tab
 * passes over buttons and links unless the user has asked their system
 * otherwise, and Option with Tab is its key for every control.
 */
const toNext = server.browser === "webkit" ? "{Alt>}{Tab}{/Alt}" : "{Tab}";

const terms = "https://help.pennywell.example/articles/payment-terms";
const articles = "https://help.pennywell.example/";

const help: ResourceCentreStep = {
  type: "resource_centre",
  id: "help",
  title: "Help",
  body: "Guides and articles for your workspace.",
  items: [
    { type: "flow", flowId: "flow_first_invoice", label: "Send your first invoice" },
    { type: "flow", flowId: "flow_setup", label: "Set up Pennywell" },
    { type: "link", url: terms, label: "How payment terms work" },
    { type: "link", url: articles, label: "All help articles" },
  ],
};

/** The step's lines, each flow starting when picked, and what each pick was told. */
function linesOf(step: ResourceCentreStep = help) {
  const picked = vi.fn<(flow: string) => void>();
  const state = { without: [] as number[] };
  const lines = (): ResourceLine[] =>
    step.items.flatMap((item, index): ResourceLine[] => {
      if (state.without.includes(index)) return [];
      if (item.type === "link") return [{ label: item.label, href: item.url }];
      return [
        {
          label: item.label,
          pick: () => {
            picked(item.flowId);
          },
        },
      ];
    });
  return { lines, picked, state };
}

interface Shown {
  page: Page;
  resources: Resources;
  host: Host;
  root: ShadowRoot;
}

/** Shows a resource centre step on the page, with a line for each of its items. Taken away when the test ends. */
function showOn(
  page: Page,
  options: ResourcesOptions = { lines: linesOf().lines },
  step: ResourceCentreStep = help,
): Shown {
  const host = mountHost(page.document);
  const resources = showResources(host, step, options);
  onTestFinished(() => {
    resources.remove();
  });
  return { page, resources, host, root: host.root };
}

/** Opens the app's page, or one with this body, and shows a resource centre step on it. */
async function show(options?: ResourcesOptions, body = app, css = flush): Promise<Shown> {
  return showOn(await open({ html: html(css, body) }), options);
}

type Part = "docked" | "corner" | "launcher" | "name" | "resources" | "title" | "body" | "lines";

/** A part of the resource centre by its class, or a failed test. */
function the(root: ShadowRoot, name: Part): HTMLElement {
  const part = root.querySelector<HTMLElement>(`.${name}`);
  if (!part) throw new Error(`The resource centre has no ${name}.`);
  return part;
}

/** Each line of the list, in order. */
const rows = (root: ShadowRoot): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(".resources .line"));

/** A line of the list, by its place, or a failed test. */
function row(root: ShadowRoot, at: number): HTMLElement {
  const found = rows(root)[at];
  if (!found) throw new Error(`The list has no line ${String(at)}.`);
  return found;
}

/** The button of a launcher in the corner, by the words on it. */
function launcherOf(root: ShadowRoot, title: string): HTMLElement {
  const found = Array.from(root.querySelectorAll<HTMLElement>(".launcher")).find(
    (each) => each.querySelector(".name")?.textContent === title,
  );
  if (!found) throw new Error(`The corner has no button that says ${title}.`);
  return found;
}

/** Whether a launcher's panel is open: drawn, and said to be by its button. */
function isOpen(root: ShadowRoot, title = help.title): boolean {
  const launcher = launcherOf(root, title);
  const panel = root.getElementById(launcher.getAttribute("aria-controls") ?? "");
  if (!panel) throw new Error(`The button that says ${title} opens nothing.`);
  const open = panel.getClientRects().length > 0;
  expect(launcher.getAttribute("aria-expanded")).toBe(String(open));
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

/** A press on something of the page or of odux's, as a pointer's or a finger's, with its click. */
function press(page: Page, on: HTMLElement): void {
  on.dispatchEvent(new page.window.PointerEvent("pointerdown", { bubbles: true, composed: true }));
  on.click();
}

/** Keeps a click on a link from leaving the test's page, as the browser would otherwise open its address. */
function stayHere(root: ShadowRoot, opened?: (address: string) => void): void {
  root.addEventListener("click", (event) => {
    // By what it has, not by what it is an instance of: the page's elements are another window's.
    const link = (event.target as Element | null)?.closest("a");
    if (!link) return;
    event.preventDefault();
    opened?.(link.href);
  });
}

const setup: ChecklistStep = {
  type: "checklist",
  id: "setup",
  title: "Set up Pennywell",
  items: [{ flowId: "flow_first_invoice", label: "Send your first invoice" }],
};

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

  it("stays there as the page scrolls, and moves none of the page's content", async () => {
    const page = await open({ html: html(flush, app) });
    const content = Array.from(page.document.querySelectorAll("main, main *"), boxOf);
    const { root } = showOn(page);
    const before = boxOf(the(root, "launcher"));
    expect(Array.from(page.document.querySelectorAll("main, main *"), boxOf)).toEqual(content);

    page.window.scrollTo(0, 600);

    expect(page.window.scrollY).toBe(600);
    expect(boxOf(the(root, "launcher"))).toEqual(before);
  });

  it("opens its list above the button, at the same distance from the window's side", async () => {
    const { page, root } = await show();

    the(root, "launcher").click();

    expect(isOpen(root)).toBe(true);
    const list = boxOf(the(root, "resources"));
    const button = boxOf(the(root, "launcher"));
    expect(list.width).toBe(320);
    expect(viewportOf(page).width - list.right).toBe(16);
    expect(button.top - list.bottom).toBe(8);
    // The button is where it was: the list takes no room from it.
    expect(viewportOf(page).height - button.bottom).toBeCloseTo(16, 2);
  });

  it("sits above a banner along the bottom of the window, whichever was drawn first", async () => {
    const news = { type: "banner", id: "news", body: "Card payments are coming.", edge: "bottom" };
    for (const first of ["banner", "resources"] as const) {
      const page = await open({ html: html(flush, app) });
      const host = mountHost(page.document);
      const draw = {
        banner: () => showBanner(host, news as Parameters<typeof showBanner>[1]),
        resources: () => showResources(host, help),
      };
      const drawn =
        first === "banner" ? [draw.banner(), draw.resources()] : [draw.resources(), draw.banner()];
      onTestFinished(() => {
        for (const each of drawn) each.remove();
      });

      const bar = boxOf(host.root.querySelector(".banner") ?? page.document.body);
      const button = boxOf(the(host.root, "launcher"));
      expect(bar.bottom).toBe(viewportOf(page).height);
      expect(bar.top - button.bottom).toBeCloseTo(16, 2);
    }
  });

  it("fits a window narrower than its list: both are as wide as the window leaves, and the title is cut short", async () => {
    const page = await open({ html: html(flush, app) });
    const frame = page.window.frameElement;
    if (!(frame instanceof HTMLIFrameElement)) throw new Error("The page is in no iframe.");
    frame.width = "280";
    const long = {
      ...help,
      title: "Everything there is to read about sending and chasing invoices",
    };
    const { root } = showOn(page, {}, long);
    the(root, "launcher").click();

    const window = viewportOf(page);
    for (const name of ["launcher", "resources"] as const) {
      const box = boxOf(the(root, name));
      expect(box.left).toBeGreaterThanOrEqual(16);
      expect(window.width - box.right).toBeCloseTo(16, 2);
    }
    const name = the(root, "name");
    expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
  });

  it("breaks a word longer than the list is wide rather than let it out", async () => {
    const word = "Zahlungsbedingungen".repeat(4);
    const step = { ...help, items: [{ type: "link" as const, url: terms, label: word }] };
    const shown = showOn(await open({ html: html(flush, app) }), {}, step);
    the(shown.root, "launcher").click();

    const list = boxOf(the(shown.root, "resources"));
    const line = boxOf(row(shown.root, 0));
    expect(list.width).toBe(320);
    expect(line.right).toBeLessThanOrEqual(list.right);
    expect(line.left).toBeGreaterThanOrEqual(list.left);
    // Broken over more lines than one, and not run out of its box.
    expect(line.height).toBeGreaterThan(36);
  });
});

describe("beside a checklist", () => {
  /** A page with a checklist and a resource centre, drawn in this order. */
  async function both(first: "checklist" | "resources" = "checklist", width?: number) {
    const page = await open({ html: html(flush, app) });
    if (width !== undefined) {
      const frame = page.window.frameElement;
      if (!(frame instanceof HTMLIFrameElement)) throw new Error("The page is in no iframe.");
      frame.width = String(width);
    }
    const host = mountHost(page.document);
    const draw = {
      checklist: () => showChecklist(host, setup),
      resources: () => showResources(host, help, { lines: linesOf().lines }),
    };
    const drawn =
      first === "checklist"
        ? { checklist: draw.checklist(), resources: draw.resources() }
        : { resources: draw.resources(), checklist: draw.checklist() };
    onTestFinished(() => {
      drawn.checklist.remove();
      drawn.resources.remove();
    });
    return { page, host, root: host.root, ...drawn };
  }

  it.each(["checklist", "resources"] as const)(
    "is in the same row, at the window's edge, with the checklist's button 8 pixels before it, where the %s was drawn first",
    async (first) => {
      const { page, root } = await both(first);

      const centre = boxOf(launcherOf(root, "Help"));
      const list = boxOf(launcherOf(root, "Set up Pennywell"));
      const window = viewportOf(page);
      expect(window.width - centre.right).toBeCloseTo(16, 2);
      expect(window.height - centre.bottom).toBeCloseTo(16, 2);
      expect(centre.left - list.right).toBeCloseTo(8, 2);
      expect(list.top).toBeCloseTo(centre.top, 2);
      expect(list.bottom).toBeCloseTo(centre.bottom, 2);
      expect(root.querySelectorAll(".docked")).toHaveLength(1);
    },
  );

  it("opens each list above the row, at the window's side, whichever button was pressed", async () => {
    const { page, root } = await both();

    for (const title of ["Help", "Set up Pennywell"]) {
      press(page, launcherOf(root, title));

      expect(isOpen(root, title)).toBe(true);
      const panel = root.getElementById(
        launcherOf(root, title).getAttribute("aria-controls") ?? "",
      );
      const list = boxOf(panel ?? page.document.body);
      expect(viewportOf(page).width - list.right).toBeCloseTo(16, 2);
      expect(boxOf(launcherOf(root, title)).top - list.bottom).toBeCloseTo(8, 2);
    }
  });

  it("has one list open at a time: a press on the other button closes the first", async () => {
    const { page, root } = await both();
    press(page, launcherOf(root, "Help"));
    expect(isOpen(root, "Help")).toBe(true);

    press(page, launcherOf(root, "Set up Pennywell"));

    expect(isOpen(root, "Help")).toBe(false);
    expect(isOpen(root, "Set up Pennywell")).toBe(true);

    press(page, launcherOf(root, "Help"));

    expect(isOpen(root, "Set up Pennywell")).toBe(false);
    expect(isOpen(root, "Help")).toBe(true);
  });

  it("has one list open at a time with the keyboard too, where no press closes the first", async () => {
    const { root } = await both();
    launcherOf(root, "Help").focus();
    await userEvent.keyboard("{Enter}");
    expect(isOpen(root, "Help")).toBe(true);

    launcherOf(root, "Set up Pennywell").focus();
    await userEvent.keyboard("{Enter}");

    expect(isOpen(root, "Help")).toBe(false);
    expect(isOpen(root, "Set up Pennywell")).toBe(true);
  });

  it("is reached after the checklist's button with the keyboard, in the order they are drawn in", async () => {
    const { root } = await both("resources");
    launcherOf(root, "Set up Pennywell").focus();

    await userEvent.keyboard(toNext);

    expect(root.activeElement).toBe(launcherOf(root, "Help"));
  });

  it("keeps the row inside a narrow window: the words are cut short, and neither button leaves it", async () => {
    const { page, root } = await both("checklist", 240);

    const window = viewportOf(page);
    const centre = boxOf(launcherOf(root, "Help"));
    const list = boxOf(launcherOf(root, "Set up Pennywell"));
    expect(window.width - centre.right).toBeCloseTo(16, 2);
    expect(list.left).toBeGreaterThanOrEqual(16);
    expect(centre.left).toBeGreaterThan(list.right);
  });

  it("stays, with the corner, when the checklist is taken away, and the corner goes with the last of them", async () => {
    const { page, root, checklist, resources } = await both();

    checklist.remove();

    expect(root.querySelectorAll(".launcher")).toHaveLength(1);
    expect(viewportOf(page).width - boxOf(launcherOf(root, "Help")).right).toBeCloseTo(16, 2);

    resources.remove();

    expect(root.querySelector(".docked")).toBeNull();
    expect(root.querySelector(".banners")).toBeNull();
  });
});

describe("what it says", () => {
  it("says its title on its button, and nothing else", async () => {
    const { root } = await show();

    expect(the(root, "launcher").textContent).toBe("Help");
    expect(the(root, "launcher").children).toHaveLength(1);
  });

  it("holds the title, the line under it and each item's words in order, all as text", async () => {
    const { root } = await show();
    the(root, "launcher").click();

    expect(the(root, "title").textContent).toBe("Help");
    expect(the(root, "body").textContent).toBe("Guides and articles for your workspace.");
    expect(rows(root).map((line) => line.querySelector(".label")?.textContent)).toEqual([
      "Send your first invoice",
      "Set up Pennywell",
      "How payment terms work",
      "All help articles",
    ]);
  });

  it("has no line under its title where the step has none", async () => {
    const bare: ResourceCentreStep = {
      type: help.type,
      id: help.id,
      title: help.title,
      items: help.items,
    };
    const { root } = showOn(await open({ html: html(flush, app) }), {}, bare);

    expect(root.querySelector(".resources > .body")).toBeNull();
  });

  it("shows markup in its words as the words they are, and adds no element for it", async () => {
    const markup = '<img src=x onerror="document.title=1"><b>Help</b>';
    const step: ResourceCentreStep = {
      ...help,
      title: markup,
      body: markup,
      items: [
        { type: "flow", flowId: "flow_first_invoice", label: markup },
        { type: "link", url: terms, label: markup },
      ],
    };
    const { page, root } = showOn(
      await open({ html: html(flush, app) }),
      { lines: linesOf(step).lines },
      step,
    );
    the(root, "launcher").click();

    expect(the(root, "name").textContent).toBe(markup);
    expect(the(root, "title").textContent).toBe(markup);
    expect(the(root, "body").textContent).toBe(markup);
    expect(rows(root).map((line) => line.querySelector(".label")?.textContent)).toEqual([
      markup,
      markup,
    ]);
    expect(root.querySelector("img, b")).toBeNull();
    expect(page.document.title).not.toBe("1");
  });

  it("tells a screen reader that its button opens a list, which list, and whether it is open", async () => {
    const { root } = await show();
    const launcher = the(root, "launcher");

    expect(launcher.getAttribute("aria-controls")).toBe(the(root, "resources").id);
    expect(launcher.getAttribute("aria-expanded")).toBe("false");
    launcher.click();
    expect(launcher.getAttribute("aria-expanded")).toBe("true");
    // A region named by its title.
    expect(the(root, "resources").localName).toBe("section");
    expect(the(root, "resources").getAttribute("aria-labelledby")).toBe(the(root, "title").id);
  });
});

describe("its lines", () => {
  it("has a button for a line that starts a flow, and a link for one that opens a page", async () => {
    const { root } = await show();
    the(root, "launcher").click();

    expect(rows(root).map((line) => line.localName)).toEqual(["button", "button", "a", "a"]);
    expect(rows(root).map((line) => line.getAttribute("href"))).toEqual([
      null,
      null,
      terms,
      articles,
    ]);
    // Each in a list item, so that a screen reader says how many there are.
    expect(rows(root).every((line) => line.parentElement?.localName === "li")).toBe(true);
  });

  it("opens a page in a new tab, with no way back to this one and without saying where its visitor came from", async () => {
    const { root } = await show();
    the(root, "launcher").click();

    const link = row(root, 2) as HTMLAnchorElement;
    expect(link.target).toBe("_blank");
    expect(link.rel.split(" ").sort()).toEqual(["noopener", "noreferrer"]);
  });

  it("ends a line that opens a page in an arrow that a screen reader hears by name, and a line that starts a flow in none", async () => {
    const { root } = await show();
    the(root, "launcher").click();

    const arrow = row(root, 2).querySelector("svg");
    expect(arrow?.getAttribute("role")).toBe("img");
    expect(arrow?.getAttribute("aria-label")).toBe("Opens in a new tab");
    expect(row(root, 2).lastElementChild).toBe(arrow);
    expect(row(root, 0).querySelector("svg")).toBeNull();
  });

  it("calls the arrow by the caller's words for it", async () => {
    const { root } = await show({ lines: linesOf().lines, newTabLabel: "Öffnet in neuem Tab" });

    expect(row(root, 2).querySelector("svg")?.getAttribute("aria-label")).toBe(
      "Öffnet in neuem Tab",
    );
  });

  it("starts a line's flow when the line is pressed, once, and closes the list", async () => {
    const given = linesOf();
    const { page, root } = await show({ lines: given.lines });
    the(root, "launcher").click();

    press(page, row(root, 1));

    expect(given.picked.mock.calls).toEqual([["flow_setup"]]);
    expect(isOpen(root)).toBe(false);
  });

  it("closes the list when a page's line is pressed, and starts nothing", async () => {
    const given = linesOf();
    const { page, root } = await show({ lines: given.lines });
    stayHere(root);
    the(root, "launcher").click();

    press(page, row(root, 2));

    expect(isOpen(root)).toBe(false);
    expect(given.picked).not.toHaveBeenCalled();
  });

  it.each([
    "javascript:document.title='run'",
    "JavaScript:document.title='run'",
    " javascript:document.title='run'",
    "data:text/html,<script>parent.document.title='run'</script>",
    "http://help.pennywell.example/articles/payment-terms",
    "//help.pennywell.example/articles/payment-terms",
    "/articles/payment-terms",
    "https:///articles/payment-terms",
    "https://help.pennywell.example/payment terms",
    "",
  ])("leaves out a line whose address is %j, which isn't in full and over https", async (href) => {
    const lines = (): ResourceLine[] => [
      { label: "How payment terms work", href },
      { label: "All help articles", href: articles },
    ];
    const { page, root } = await show({ lines });
    the(root, "launcher").click();

    expect(rows(root).map((line) => line.getAttribute("href"))).toEqual([articles]);
    expect(page.document.title).not.toBe("run");
  });

  it("has the step's pages as its lines where it is told of none, and none of its flows: nothing here starts one", async () => {
    const { root } = await show({});
    the(root, "launcher").click();

    expect(rows(root).map((line) => line.getAttribute("href"))).toEqual([terms, articles]);
  });

  it("draws its lines again when asked: a flow that is no longer for this user is gone from the open list", async () => {
    const given = linesOf();
    const { root, resources } = await show({ lines: given.lines });
    the(root, "launcher").click();
    expect(rows(root)).toHaveLength(4);

    given.state.without = [1];
    resources.refresh();

    expect(isOpen(root)).toBe(true);
    expect(rows(root).map((line) => line.querySelector(".label")?.textContent)).toEqual([
      "Send your first invoice",
      "How payment terms work",
      "All help articles",
    ]);
  });

  it("reads its lines again each time it is opened, and not when it is closed", async () => {
    const lines = vi.fn(linesOf().lines);
    const { root } = await show({ lines });
    const drawn = lines.mock.calls.length;

    the(root, "launcher").click();
    expect(lines.mock.calls).toHaveLength(drawn + 1);

    the(root, "launcher").click();
    expect(lines.mock.calls).toHaveLength(drawn + 1);
  });

  it("draws nothing while it has no line, and shows once it has one", async () => {
    const given = linesOf();
    given.state.without = [0, 1, 2, 3];
    const { root, resources } = await show({ lines: given.lines });
    expect(root.querySelector(".launcher")).toBeNull();
    expect(root.querySelector(".banners")).toBeNull();

    given.state.without = [0, 1, 2];
    resources.refresh();

    expect(the(root, "launcher").textContent).toBe("Help");
    the(root, "launcher").click();
    expect(rows(root).map((line) => line.getAttribute("href"))).toEqual([articles]);
  });

  it("doesn't open where it finds no line left to show, and is gone", async () => {
    const given = linesOf();
    const { root, resources } = await show({ lines: given.lines });
    const launcher = the(root, "launcher");

    given.state.without = [0, 1, 2, 3];
    launcher.click();

    expect(root.querySelector(".launcher")).toBeNull();
    expect(root.querySelector(".resources")).toBeNull();

    // Back with a line, it is closed as it was.
    given.state.without = [];
    resources.refresh();
    expect(isOpen(root)).toBe(false);
  });

  it("has no cross and no button that ends it: its user can't take it off the page", async () => {
    const { root } = await show();
    the(root, "launcher").click();

    expect(root.querySelector(".close, .next")).toBeNull();
    expect(the(root, "resources").querySelectorAll("button, a")).toHaveLength(4);
  });
});

describe("opening and closing", () => {
  it("opens when its button is pressed, and closes when it is pressed again", async () => {
    const { page, root } = await show();

    press(page, the(root, "launcher"));
    expect(isOpen(root)).toBe(true);

    press(page, the(root, "launcher"));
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
    const { page, root } = await show();
    the(root, "launcher").click();

    press(page, the(root, "title"));

    expect(isOpen(root)).toBe(true);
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
    expect(root.querySelector(".launcher")).not.toBeNull();
    // Focus that was on the page stays there: only focus in the list goes to its button.
    expect(page.document.activeElement).toBe(control(page, "new"));
  });
});

describe("with the keyboard alone", () => {
  it("is reached from the page's last control, and opened with Enter", async () => {
    const { page, root } = await show();
    control(page, "docs").focus();

    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(the(root, "launcher"));

    await userEvent.keyboard("{Enter}");
    expect(isOpen(root)).toBe(true);
    // Focus stays on the button: nothing is taken from its user.
    expect(root.activeElement).toBe(the(root, "launcher"));
  });

  it("goes from the button through each line in order, the ones that start a flow and the ones that open a page", async () => {
    const { root } = await show();
    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");

    for (const at of [0, 1, 2, 3]) {
      await userEvent.keyboard(toNext);
      expect(root.activeElement).toBe(row(root, at));
    }
  });

  it("passes over the whole list while it is closed", async () => {
    const { root } = await show();
    the(root, "launcher").focus();

    await userEvent.keyboard(toNext);

    // Nowhere in the list: odux's host is the last thing on the page, and
    // focus leaves it, or in Firefox stays on the button.
    expect(the(root, "resources").contains(root.activeElement)).toBe(false);
  });

  it("starts a line's flow with Enter, and with the space bar", async () => {
    const given = linesOf();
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
    const { root } = await show();
    the(root, "launcher").click();
    row(root, 0).focus();

    await userEvent.keyboard("{Enter}");

    expect(root.activeElement).toBe(the(root, "launcher"));
  });

  it("has keyboard focus on its button before the picked flow starts, so that the flow's first step takes it on", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    let focusAtPick: Element | null = null;
    const lines = (): ResourceLine[] => [
      {
        label: "Send your first invoice",
        pick: () => {
          focusAtPick = host.root.activeElement;
        },
      },
    ];
    const resources = showResources(host, help, { lines });
    onTestFinished(() => {
      resources.remove();
    });
    the(host.root, "launcher").click();
    row(host.root, 0).focus();

    await userEvent.keyboard("{Enter}");

    expect(focusAtPick).toBe(the(host.root, "launcher"));
  });

  it("opens a page's line with Enter, and has keyboard focus on its button for when its user is back", async () => {
    const { root } = await show();
    const opened = vi.fn<(address: string) => void>();
    stayHere(root, opened);
    the(root, "launcher").click();
    row(root, 2).focus();

    await userEvent.keyboard("{Enter}");

    expect(opened.mock.calls).toEqual([[terms]]);
    expect(isOpen(root)).toBe(false);
    expect(root.activeElement).toBe(the(root, "launcher"));
  });

  it("closes at Escape with focus back on its button where it was in the list", async () => {
    const { root } = await show();
    the(root, "launcher").click();
    row(root, 3).focus();

    await userEvent.keyboard("{Escape}");

    expect(isOpen(root)).toBe(false);
    expect(root.activeElement).toBe(the(root, "launcher"));
  });

  it("keeps keyboard focus on the same line when its lines are drawn again", async () => {
    const { root, resources } = await show();
    the(root, "launcher").click();
    row(root, 2).focus();

    resources.refresh();

    expect(root.activeElement).toBe(row(root, 2));
  });

  it("draws the design system's focus ring on its button, on a line that starts a flow and on one that opens a page", async () => {
    const { page, root } = await show();
    the(root, "launcher").focus();
    await userEvent.keyboard("{Enter}");

    for (const reach of [0, 1, 3]) {
      const on = reach === 0 ? the(root, "launcher") : row(root, reach - 1);
      if (reach > 0) {
        for (let at = root.activeElement; at !== on; at = root.activeElement) {
          await userEvent.keyboard(toNext);
        }
      }
      const styles = page.window.getComputedStyle(on);
      expect(styles.outlineStyle).toBe("solid");
      expect(styles.outlineWidth).toBe("2px");
      expect(styles.outlineColor).toBe("rgb(124, 77, 255)");
      expect(styles.outlineOffset).toBe("2px");
    }
  });
});

describe("keyboard focus", () => {
  it("stays where the user has it when the resource centre shows", async () => {
    const page = await open({ html: html(flush, app) });
    control(page, "new").focus();

    const { root } = showOn(page);

    expect(page.document.activeElement).toBe(control(page, "new"));
    expect(root.activeElement).toBeNull();
  });

  it("moves to its button where it is asked to, without scrolling the page", async () => {
    const page = await open({ html: html(flush, app) });
    page.window.scrollTo(0, 300);

    const { root } = showOn(page, { lines: linesOf().lines, focus: true });

    expect(root.activeElement).toBe(the(root, "launcher"));
    expect(page.window.scrollY).toBe(300);
  });
});

describe("taken away", () => {
  it("leaves nothing drawn, however often it is taken away", async () => {
    const { root, resources } = await show();
    the(root, "launcher").click();

    resources.remove();
    resources.remove();

    expect(root.querySelector(".docked, .launcher, .resources, .banners")).toBeNull();
  });

  it("draws nothing more when asked to draw its lines again, and hears nothing more of the page", async () => {
    const page = await open({ html: html(flush, app) });
    const added = vi.spyOn(page.document, "addEventListener");
    const taken = vi.spyOn(page.document, "removeEventListener");
    const { root, resources } = showOn(page);
    the(root, "launcher").click();

    resources.remove();
    resources.refresh();

    expect(root.querySelector(".launcher")).toBeNull();
    const kinds = (calls: readonly (readonly unknown[])[]) => calls.map(([kind]) => kind).sort();
    expect(kinds(taken.mock.calls)).toEqual(kinds(added.mock.calls));
  });

  it("leaves a banner along the bottom where it was", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    const banner = showBanner(host, { type: "banner", id: "news", body: "News.", edge: "bottom" });
    const resources = showResources(host, help);
    onTestFinished(() => {
      banner.remove();
    });
    const before = boxOf(host.root.querySelector(".banner") ?? page.document.body);

    resources.remove();

    expect(boxOf(host.root.querySelector(".banner") ?? page.document.body)).toEqual(before);
    expect(host.root.querySelector(".docked")).toBeNull();
  });

  it("is drawn in the host before the host is on the page, and shows with it", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    host.element.remove();
    const resources = showResources(host, help);
    onTestFinished(() => {
      resources.remove();
    });

    page.document.body.append(host.element);

    expect(viewportOf(page).width - boxOf(the(host.root, "launcher")).right).toBeCloseTo(16, 2);
  });

  it("draws nothing in a document with no window", () => {
    const apart = document.implementation.createHTMLDocument("");
    const host = mountHost(apart);

    const resources = showResources(host, help);
    resources.refresh();

    // Before it is taken away, which would leave nothing either way.
    expect(host.root.childElementCount).toBe(0);
    expect(() => {
      resources.remove();
    }).not.toThrow();
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("is drawn with its styles, opens with its lines, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const root = test.host.root;
    const resources = test.showResources(help, { lines: linesOf().lines });
    onTestFinished(() => {
      resources.remove();
    });

    the(root, "launcher").click();
    resources.refresh();

    expect(viewportOf(page).width - boxOf(the(root, "launcher")).right).toBeCloseTo(16, 2);
    expect(boxOf(the(root, "resources")).width).toBe(320);
    expect(page.window.getComputedStyle(the(root, "launcher")).borderTopLeftRadius).toBe("999px");
    expect(rows(root)).toHaveLength(4);
    // The arrow is drawn: an inline SVG is no style and no script.
    expect(boxOf(row(root, 2).querySelector("svg") ?? row(root, 2)).width).toBe(20);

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
      <a href="#all">All invoices</a>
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
   * How an open resource centre and each of its parts look on a page with
   * this CSS: every computed property and its size, and where it is from
   * the window's corner. And how the page's own content looks.
   */
  async function appearance(css: string) {
    const { page, root } = await show({ lines: linesOf().lines }, content, css);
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
      resources: [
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
      case: "rules for odux's own element and for the kinds of element a resource centre is made of, and custom properties by odux's own names",
      css: `:root { --odux-ink: rgb(255, 0, 0); --odux-border: rgb(255, 0, 0); }
        odux-root {
          --odux-ink: rgb(255, 0, 0) !important;
          --odux-border: rgb(255, 0, 0) !important;
          font-size: 40px !important;
          display: none !important;
        }
        section, h2, p, ul, li, span { display: none !important; color: rgb(255, 0, 0) !important; }
        a, a:link, a:visited { color: rgb(255, 0, 0) !important; text-decoration: underline wavy !important; display: block !important; }
        a[target="_blank"]::after { content: " (external)" !important; }
        svg, path { fill: rgb(255, 0, 0) !important; stroke: rgb(255, 0, 0) !important; }
        [aria-expanded] { position: static !important; background: rgb(255, 0, 0) !important; }
        button { margin: 3px; }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.resources).toEqual(plain.resources);
  });

  it("is drawn from the design system's tokens: on its background, with its border, its shadow and its ink", async () => {
    const { page, root } = await show();
    the(root, "launcher").click();
    const styles = (element: Element) => page.window.getComputedStyle(element);

    for (const name of ["launcher", "resources"] as const) {
      expect(styles(the(root, name)).backgroundColor).toBe("rgb(255, 255, 255)");
      expect(styles(the(root, name)).borderTopColor).toBe("rgb(217, 220, 227)");
      expect(styles(the(root, name)).borderTopWidth).toBe("1px");
      expect(styles(the(root, name)).boxShadow).toContain("24px");
      expect(styles(the(root, name)).color).toBe("rgb(11, 15, 26)");
      expect(styles(the(root, name)).fontSize).toBe("14px");
      expect(styles(the(root, name)).lineHeight).toBe("20px");
    }
    // A pill with the same room at both ends, and a list with the corners of a popover.
    expect(styles(the(root, "launcher")).borderTopLeftRadius).toBe("999px");
    expect(styles(the(root, "launcher")).fontWeight).toBe("500");
    expect(styles(the(root, "launcher")).paddingInlineStart).toBe("16px");
    expect(styles(the(root, "launcher")).paddingInlineEnd).toBe("16px");
    expect(styles(the(root, "resources")).borderTopLeftRadius).toBe("10px");
    expect(styles(the(root, "resources")).paddingTop).toBe("16px");
    expect(styles(the(root, "title")).fontWeight).toBe("600");
    expect(styles(the(root, "body")).color).toBe("rgb(75, 85, 99)");
  });

  it("draws every line's words in the ink, with no underline, and a page's arrow in the muted ink an icon may be", async () => {
    const { page, root } = await show();
    the(root, "launcher").click();
    const styles = (element: Element) => page.window.getComputedStyle(element);

    for (const line of rows(root)) {
      expect(styles(line).color).toBe("rgb(11, 15, 26)");
      expect(styles(line).textDecorationLine).toBe("none");
      expect(styles(line).fontSize).toBe("14px");
      expect(styles(line).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    }
    const arrow = row(root, 2).querySelector("svg") ?? row(root, 2);
    expect(styles(arrow).stroke).toBe("rgb(75, 85, 99)");
    expect(styles(arrow).fill).toBe("none");
    expect(styles(arrow).strokeWidth).toBe("2px");
    expect(styles(arrow).strokeLinecap).toBe("round");
    expect(styles(arrow).width).toBe("20px");
    expect(styles(arrow).height).toBe("20px");
    // At the end of its line, after the words.
    expect(boxOf(arrow).left).toBeGreaterThanOrEqual(
      boxOf(row(root, 2).querySelector(".label") ?? row(root, 2)).right,
    );
  });

  it("is drawn in its flow's own look, and leaves the host's as it was", async () => {
    const theme = {
      colors: { background: "#0f172a", ink: "#f8fafc", accent: "#22c55e", border: "#334155" },
      corners: { medium: 2 },
    };
    const { page, host, root } = await show({ theme, lines: linesOf().lines });
    the(root, "launcher").click();
    const styles = (element: Element) => page.window.getComputedStyle(element);

    expect(styles(the(root, "launcher")).backgroundColor).toBe("rgb(15, 23, 42)");
    expect(styles(the(root, "launcher")).color).toBe("rgb(248, 250, 252)");
    expect(styles(the(root, "resources")).borderTopColor).toBe("rgb(51, 65, 85)");
    expect(styles(the(root, "resources")).borderTopLeftRadius).toBe("2px");
    expect(styles(row(root, 2)).color).toBe("rgb(248, 250, 252)");
    expect(styles(host.element).getPropertyValue("--odux-accent").trim()).toBe("#7c4dff");
  });

  it("keeps its own look beside a checklist drawn in another: each flow's look is its own", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    const dark = { colors: { background: "#0f172a", ink: "#f8fafc" } };
    const checklist = showChecklist(host, setup, { theme: dark });
    const resources = showResources(host, help);
    onTestFinished(() => {
      checklist.remove();
      resources.remove();
    });
    const styles = (element: Element) => page.window.getComputedStyle(element);

    expect(styles(launcherOf(host.root, "Set up Pennywell")).backgroundColor).toBe(
      "rgb(15, 23, 42)",
    );
    expect(styles(launcherOf(host.root, "Help")).backgroundColor).toBe("rgb(255, 255, 255)");
    expect(styles(launcherOf(host.root, "Help")).color).toBe("rgb(11, 15, 26)");
  });

  it("follows the page's direction: on a right-to-left page it is in the left corner, with a page's arrow at its line's left", async () => {
    const page = await open({ html: html(flush, app) });
    page.document.documentElement.dir = "rtl";
    const { root } = showOn(page);
    the(root, "launcher").click();

    const list = boxOf(the(root, "resources"));
    expect(boxOf(the(root, "launcher")).left).toBeCloseTo(16, 2);
    expect(list.left).toBeCloseTo(16, 2);
    const line = boxOf(row(root, 2));
    const arrow = boxOf(row(root, 2).querySelector("svg") ?? row(root, 2));
    expect(arrow.left - line.left).toBeCloseTo(8, 2);
  });
});
