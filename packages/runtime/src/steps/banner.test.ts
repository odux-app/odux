import type { BannerStep } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { server, userEvent } from "vitest/browser";
import { hostile } from "../../test/hostile.ts";
import { html, look, open, type Page } from "../../test/page.ts";
import { flush, frameOf, viewportOf } from "../../test/step.ts";
import { addInline, served } from "../../test/strict.ts";
import { showBanner, type Banner, type BannerOptions } from "./banner.ts";
import { closeButton } from "../ui/controls.ts";
import { mountHost } from "../ui/host.ts";

// A banner step on a customer's page. Each test opens a page of an app,
// shows the step, then does what a user does, with the keyboard or to the
// page, and reads what is drawn and where keyboard focus is.

/**
 * An app's page: a header fixed to the top of the window, as most apps
 * have, controls that take keyboard focus, and enough below them to scroll.
 */
const app = `
  <header id="header" style="position: fixed; top: 0; left: 0; right: 0; height: 56px; background: rgb(0, 0, 128)">
    <button id="account">Dana Whitfield</button>
  </header>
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

const news: BannerStep = {
  type: "banner",
  id: "news",
  title: "New",
  body: "Invoices now export to CSV.",
};

interface Shown {
  page: Page;
  banner: Banner;
  /** The element odux added to the page, and its root, where the banner is drawn. */
  host: HTMLElement;
  root: ShadowRoot;
}

/** Shows a banner step on the page. Taken away when the test ends. */
function showOn(page: Page, step: Partial<BannerStep> = {}, options?: BannerOptions): Shown {
  const host = mountHost(page.document);
  const banner = showBanner(host, { ...news, ...step }, options);
  onTestFinished(() => {
    banner.remove();
  });
  return { page, banner, host: host.element, root: host.root };
}

/** Opens the app's page, or one with this body, and shows a banner step on it. */
async function show(
  step: Partial<BannerStep> = {},
  options?: BannerOptions,
  body = app,
  css = flush,
): Promise<Shown> {
  return showOn(await open({ html: html(css, body) }), step, options);
}

/** The banners drawn in the root, in the order they are in it. */
const drawnIn = (root: ShadowRoot): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(".banner"));

/** A part of the banner by its class, or a failed test. */
function the(root: ShadowRoot, name: "banner" | "words" | "title" | "body" | "next" | "close") {
  const part = root.querySelector<HTMLElement>(`.${name}`);
  if (!part) throw new Error(`The banner has no ${name}.`);
  return part;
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

/** Buttons that do nothing, for a banner that has to hold some. */
const controls = () => ({
  next: { label: "Done", press: vi.fn() },
  close: { label: "Close", press: vi.fn() },
});

describe("along an edge of the window", () => {
  it("lies along the top, from one side of the window to the other, where the step names no edge", async () => {
    const { page, root } = await show();
    const box = boxOf(the(root, "banner"));

    expect(box.top).toBe(0);
    expect(box.left).toBe(0);
    expect(box.width).toBe(viewportOf(page).width);
  });

  it("lies along the top where the step says so", async () => {
    const { root } = await show({ edge: "top" });
    expect(boxOf(the(root, "banner")).top).toBe(0);
  });

  it("lies along the bottom where the step says so", async () => {
    const { page, root } = await show({ edge: "bottom" });
    const box = boxOf(the(root, "banner"));
    const viewport = viewportOf(page);

    expect(box.bottom).toBe(viewport.height);
    expect(box.left).toBe(0);
    expect(box.width).toBe(viewport.width);
  });

  it.each(["top", "bottom"] as const)(
    "stays along the %s when the page scrolls and when the window is resized",
    async (edge) => {
      const { page, root } = await show({ edge });
      const banner = the(root, "banner");
      /** How far it is from its edge of the window. */
      const off = (): number =>
        edge === "top" ? boxOf(banner).top : viewportOf(page).height - boxOf(banner).bottom;

      page.window.scrollTo(0, 600);
      expect(page.window.scrollY).toBe(600);
      expect(off()).toBe(0);

      frameOf(page).width = "700";
      frameOf(page).height = "500";
      expect(viewportOf(page).height).toBe(500);
      expect(off()).toBe(0);
      expect(boxOf(banner).width).toBe(viewportOf(page).width);
    },
  );

  it("moves none of the page's content: everything of the page is where it was", async () => {
    const page = await open({ html: html(flush, app) });
    const before = ["header", "heading", "new"].map((id) => boxOf(control(page, id)));
    const height = page.document.documentElement.scrollHeight;

    showOn(page);

    expect(["header", "heading", "new"].map((id) => boxOf(control(page, id)))).toEqual(before);
    expect(page.document.documentElement.scrollHeight).toBe(height);
  });

  it("lies over what the page has at that edge, and over nothing else", async () => {
    const { page, root } = await show();
    const banner = boxOf(the(root, "banner"));

    // The app's header is under it, and its account menu with it.
    expect(page.document.elementFromPoint(40, banner.bottom - 2)).toBe(root.host);
    // A pixel below the bar the page is the user's.
    expect(page.document.elementFromPoint(40, banner.bottom + 1)?.closest("header")).not.toBeNull();
    const button = boxOf(control(page, "new"));
    expect(
      page.document.elementFromPoint(
        button.left + button.width / 2,
        button.top + button.height / 2,
      ),
    ).toBe(control(page, "new"));
  });

  it("lays two banners along the same edge one after the other, the first at the window's edge", async () => {
    const page = await open({ html: html(flush, app) });
    const { root } = showOn(page, { id: "first", body: "First." });
    showOn(page, { id: "second", body: "Second." });
    const [first, second] = drawnIn(root).map(boxOf);

    expect(drawnIn(root).map((banner) => banner.textContent)).toEqual([
      "New First.",
      "New Second.",
    ]);
    expect(first?.top).toBe(0);
    expect(second?.top).toBe(first?.bottom);
  });

  it("lays two along the bottom the same way, the first at the window's edge, and one at each edge apart", async () => {
    const page = await open({ html: html(flush, app) });
    const { root } = showOn(page, { id: "first", edge: "bottom" });
    showOn(page, { id: "second", edge: "bottom" });
    showOn(page, { id: "third" });
    const [first, second, third] = drawnIn(root).map(boxOf);

    expect(first?.bottom).toBe(viewportOf(page).height);
    expect(second?.bottom).toBe(first?.top);
    expect(third?.top).toBe(0);
  });

  it("wraps its words where the window is narrow, with its buttons at the end of the first line", async () => {
    const { page, root } = await show(
      {
        body: "Invoices can't be sent on Sunday between 02:00 and 04:00 UTC, while we move to new servers.",
      },
      { controls: controls() },
    );
    const oneLine = boxOf(the(root, "banner")).height;

    frameOf(page).width = "320";
    const banner = boxOf(the(root, "banner"));
    const close = boxOf(the(root, "close"));

    expect(banner.height).toBeGreaterThan(oneLine + 20);
    expect(banner.width).toBe(viewportOf(page).width);
    expect(close.right).toBeLessThanOrEqual(banner.right);
    // On the first line, whose words are 20 pixels tall.
    expect(close.top - banner.top).toBeLessThan(20);
    expect(boxOf(the(root, "next")).top - banner.top).toBeLessThan(20);
  });

  it("breaks a word longer than the window is wide, such as an address, rather than let it out", async () => {
    const { page, root } = await show({
      title: undefined,
      body: `https://example.com/${"a".repeat(400)}`,
    });

    // The text itself, not only the box it is in: an unbroken word runs out of its box.
    expect(boxOf(the(root, "body")).right).toBeLessThanOrEqual(viewportOf(page).width);
    expect(the(root, "words").scrollWidth).toBe(the(root, "words").clientWidth);
    expect(boxOf(the(root, "banner")).height).toBeGreaterThan(100);
    expect(page.document.documentElement.scrollWidth).toBe(viewportOf(page).width);
  });

  it("is one line tall, as tall as its buttons and the space around them", async () => {
    const { root } = await show({}, { controls: controls() });

    // A line of 28 pixels, the button's height, in 10 pixels each side, and its border.
    expect(boxOf(the(root, "banner")).height).toBe(49);
    expect(boxOf(the(root, "next")).height).toBe(28);
    expect(boxOf(the(root, "close")).height).toBe(24);
    expect(boxOf(the(root, "close")).width).toBe(24);
  });
});

describe("its cross", () => {
  /** How far the cross's top is below its bar's. */
  const down = (root: ShadowRoot) => boxOf(the(root, "close")).top - boxOf(the(root, "banner")).top;

  it("is in the middle of the bar's line where the banner is the first thing drawn in the host", async () => {
    const { root } = await show({}, { controls: controls() });

    // 10 pixels of the bar's own, and 2 to centre 24 pixels on a line of 28.
    expect(down(root)).toBe(12);
  });

  it("is in the same place where a step with buttons was drawn in the host before it, as a tooltip is", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    // What a tooltip's cross brings: the buttons' styles, before the banner's.
    closeButton(host, { label: "Close", press: vi.fn() });
    const banner = showBanner(host, news, { controls: controls() });
    onTestFinished(() => {
      banner.remove();
    });

    expect(down(host.root)).toBe(12);
  });
});

describe("what it says", () => {
  it("shows the step's title before its body, both as text, and is a region named by them", async () => {
    const { root } = await show();
    const banner = the(root, "banner");

    expect(the(root, "title").textContent).toBe("New");
    expect(the(root, "body").textContent).toBe("Invoices now export to CSV.");
    expect(banner.textContent).toBe("New Invoices now export to CSV.");
    expect(banner.getAttribute("role")).toBe("region");
    expect(banner.getAttribute("aria-labelledby")).toBe(the(root, "title").id);
    expect(banner.getAttribute("aria-describedby")).toBe(the(root, "body").id);
  });

  it("is named by its body where the step has no title", async () => {
    const { root } = await show({ title: undefined });
    const banner = the(root, "banner");

    expect(root.querySelector(".title")).toBeNull();
    expect(banner.textContent).toBe("Invoices now export to CSV.");
    expect(banner.getAttribute("aria-labelledby")).toBe(the(root, "body").id);
    expect(banner.hasAttribute("aria-describedby")).toBe(false);
  });

  it("gives two banners ids of their own", async () => {
    const page = await open({ html: html(flush, app) });
    const { root } = showOn(page);
    showOn(page);
    const ids = Array.from(root.querySelectorAll("[id]"), (element) => element.id);

    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
  });

  it("shows markup in a step's words as the words they are, and adds no element for it", async () => {
    const { root } = await show({
      title: "<img src=x onerror=alert(1)>",
      body: "<b>Bold</b> and <script>alert(1)</script>",
    });

    expect(the(root, "title").textContent).toBe("<img src=x onerror=alert(1)>");
    expect(the(root, "body").textContent).toBe("<b>Bold</b> and <script>alert(1)</script>");
    expect(the(root, "banner").querySelectorAll("img, b, script")).toHaveLength(0);
  });
});

describe("its buttons", () => {
  it("has none when it is given none", async () => {
    const { root } = await show();
    expect(the(root, "banner").querySelectorAll("button")).toHaveLength(0);
  });

  it("holds the one that moves the guide on before its cross, tells the caller of each press, and stays until it is taken away", async () => {
    const given = controls();
    const { root } = await show({}, { controls: given });
    const buttons = Array.from(the(root, "banner").querySelectorAll("button"));

    expect(buttons.map((button) => button.className)).toEqual(["next", "close"]);
    expect(the(root, "next").textContent).toBe("Done");
    expect(the(root, "close").getAttribute("aria-label")).toBe("Close");

    the(root, "next").click();
    expect(given.next.press).toHaveBeenCalledTimes(1);
    the(root, "close").click();
    expect(given.close.press).toHaveBeenCalledTimes(1);
    expect(drawnIn(root)).toHaveLength(1);
  });

  it("holds its cross alone where nothing moves the guide on", async () => {
    const { close } = controls();
    const { root } = await show({}, { controls: { close } });

    expect(Array.from(the(root, "banner").querySelectorAll("button"), (b) => b.className)).toEqual([
      "close",
    ]);
  });

  it("is reached from the page's last control with the keyboard, its buttons in order, with the design system's focus ring", async () => {
    const given = controls();
    const { page, root } = await show({}, { controls: given });
    control(page, "help").focus();

    await userEvent.keyboard(toNext);
    expect(root.activeElement).toBe(the(root, "next"));
    await userEvent.keyboard(toNext);
    const close = the(root, "close");
    expect(root.activeElement).toBe(close);

    const ring = page.window.getComputedStyle(close);
    expect(ring.outlineStyle).toBe("solid");
    expect(ring.outlineWidth).toBe("2px");
    expect(ring.outlineColor).toBe("rgb(124, 77, 255)");
    expect(ring.outlineOffset).toBe("2px");
  });

  it("is pressed from the keyboard with Enter", async () => {
    const given = controls();
    const { root } = await show({}, { controls: given });

    the(root, "close").focus();
    await userEvent.keyboard("{Enter}");

    expect(given.close.press).toHaveBeenCalledTimes(1);
    expect(given.next.press).not.toHaveBeenCalled();
  });

  it("is closed with Escape while keyboard focus is in it, and the page doesn't hear the key", async () => {
    const given = controls();
    const { page, root } = await show({}, { controls: given });
    const heard = vi.fn();
    page.document.addEventListener("keydown", heard);

    the(root, "next").focus();
    await userEvent.keyboard("{Escape}");

    expect(given.close.press).toHaveBeenCalledTimes(1);
    expect(heard).not.toHaveBeenCalled();
  });

  it("leaves Escape to the page while keyboard focus is on the page", async () => {
    const given = controls();
    const { page } = await show({}, { controls: given });
    const heard = vi.fn();
    page.document.addEventListener("keydown", heard);

    control(page, "new").focus();
    await userEvent.keyboard("{Escape}");

    expect(given.close.press).not.toHaveBeenCalled();
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("leaves Escape alone where it has no cross to press", async () => {
    const { next } = controls();
    const { page, root } = await show({}, { controls: { next } });
    const heard = vi.fn();
    page.document.addEventListener("keydown", heard);

    the(root, "next").focus();
    await userEvent.keyboard("{Escape}");

    expect(heard).toHaveBeenCalledTimes(1);
    expect(drawnIn(root)).toHaveLength(1);
  });
});

describe("keyboard focus", () => {
  it("stays where the user has it when the banner shows", async () => {
    const page = await open({ html: html(flush, app) });
    control(page, "new").focus();

    const { root } = showOn(page, {}, { controls: controls() });

    expect(page.document.activeElement).toBe(control(page, "new"));
    expect(root.activeElement).toBeNull();
  });

  it("moves to the banner where it is asked to, without scrolling the page", async () => {
    const page = await open({ html: html(flush, app) });
    page.window.scrollTo(0, 400);
    control(page, "new").focus({ preventScroll: true });

    const { host, root } = showOn(page, {}, { controls: controls(), focus: true });

    expect(page.document.activeElement).toBe(host);
    expect(root.activeElement).toBe(the(root, "banner"));
    expect(page.window.scrollY).toBe(400);
    // It is no stop of its own for the Tab key, and draws no ring of its own.
    expect(the(root, "banner").tabIndex).toBe(-1);
    expect(page.window.getComputedStyle(the(root, "banner")).outlineStyle).toBe("none");
  });

  it("leaves the page's controls to the keyboard: nothing of the page is out of reach", async () => {
    const { page } = await show({}, { controls: controls() });

    control(page, "new").focus();
    await userEvent.keyboard(toNext);

    expect(page.document.activeElement).toBe(control(page, "help"));
  });
});

describe("taken away", () => {
  it("leaves nothing drawn, however often it is taken away", async () => {
    const { banner, root } = await show({}, { controls: controls() });
    expect(root.querySelectorAll(".banners, .banner")).toHaveLength(2);

    banner.remove();
    banner.remove();

    expect(root.querySelectorAll(".banners, .banner")).toHaveLength(0);
  });

  it("leaves the banner after it at the window's edge", async () => {
    const page = await open({ html: html(flush, app) });
    const first = showOn(page, { id: "first", body: "First." });
    showOn(page, { id: "second", body: "Second." });

    first.banner.remove();

    const left = drawnIn(first.root);
    expect(left.map((banner) => banner.textContent)).toEqual(["New Second."]);
    expect(boxOf(left[0] ?? first.host).top).toBe(0);
    expect(first.root.querySelectorAll(".banners")).toHaveLength(1);
  });

  it("is drawn in the host before the host is on the page, and shows with it", async () => {
    // A script in the page's head runs before the page has a body.
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    host.element.remove();
    const banner = showBanner(host, news);
    onTestFinished(() => {
      banner.remove();
    });

    page.document.body.append(host.element);

    expect(boxOf(the(host.root, "banner")).width).toBe(viewportOf(page).width);
  });

  it("draws nothing in a document with no window", () => {
    const detached = document.implementation.createHTMLDocument("");
    const host = mountHost(detached);

    const banner = showBanner(host, news);

    expect(host.root.querySelector(".banner")).toBeNull();
    expect(() => {
      banner.remove();
    }).not.toThrow();
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("is drawn with its styles, is closed with its cross, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const root = test.host.root;
    const press = vi.fn();
    const banner = test.showBanner(news, {
      controls: { close: { label: "Close", press } },
    });
    onTestFinished(() => {
      banner.remove();
    });

    expect(boxOf(the(root, "banner")).top).toBe(0);
    expect(boxOf(the(root, "banner")).width).toBe(viewportOf(page).width);
    expect(page.window.getComputedStyle(the(root, "banner")).backgroundColor).toBe(
      "rgb(239, 234, 255)",
    );
    the(root, "close").click();
    expect(press).toHaveBeenCalledTimes(1);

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
      <button>New invoice</button>
    </main>`;

  /** What follows from the window's width, which a page's scrollbar changes. */
  const fromTheWindow = [
    "width",
    "inline-size",
    "perspective-origin",
    "transform-origin",
    "drawn at",
  ];
  const withoutWidth = (element: Element) =>
    Object.fromEntries(
      Object.entries(look(element)).filter(([name]) => !fromTheWindow.includes(name)),
    );

  /**
   * How a banner and each of its parts look on a page with this CSS: every
   * computed property and its size. Of the bar and its words, which are as
   * wide as the window, all but their width. And how the page's own content
   * looks.
   */
  async function appearance(css: string) {
    const { page, root } = await show({}, { controls: controls() }, content, css);
    const fixed = (["title", "body", "next", "close"] as const).map((name) => {
      const part = the(root, name);
      const { "drawn at": at, ...rest } = look(part);
      return { ...rest, at: at !== undefined, size: [part.offsetWidth, part.offsetHeight] };
    });
    const wide = (["banner", "words"] as const).map((name) => ({
      ...withoutWidth(the(root, name)),
      height: the(root, name).offsetHeight,
    }));
    const row = root.querySelector(".banners");
    return {
      banner: [...wide, ...fixed, row ? withoutWidth(row) : undefined],
      top: boxOf(the(root, "banner")).top,
      page: Array.from(page.document.querySelectorAll("main, main *"), look),
    };
  }

  const cases = [
    ...hostile,
    {
      case: "rules for odux's own element and for the kinds of element a banner is made of, and custom properties by odux's own names",
      css: `:root { --odux-ink: rgb(255, 0, 0); --odux-accent-soft: rgb(255, 0, 0); }
        odux-root {
          --odux-accent-soft: rgb(255, 0, 0) !important;
          --odux-border: rgb(255, 0, 0) !important;
          font-size: 40px !important;
          display: none !important;
        }
        p, strong, span { display: none !important; color: rgb(255, 0, 0) !important; }
        [role="region"] { position: static !important; background: rgb(255, 0, 0) !important; }
        button { margin: 3px; }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.banner).toEqual(plain.banner);
    expect(styled.top).toBe(0);
  });

  it("is drawn from the design system's tokens: its tinted ground, with ink on it", async () => {
    const { page, root } = await show({}, { controls: controls() });
    const styles = (name: Parameters<typeof the>[1]) =>
      page.window.getComputedStyle(the(root, name));

    expect(styles("banner").backgroundColor).toBe("rgb(239, 234, 255)");
    expect(styles("banner").color).toBe("rgb(11, 15, 26)");
    expect(styles("banner").borderBottomColor).toBe("rgb(217, 220, 227)");
    expect(styles("banner").borderBottomWidth).toBe("1px");
    expect(styles("banner").borderTopWidth).toBe("0px");
    expect(styles("banner").boxShadow).toContain("24px");
    expect(styles("body").fontSize).toBe("14px");
    expect(styles("body").lineHeight).toBe("20px");
    expect(styles("body").fontWeight).toBe("400");
    expect(styles("title").fontWeight).toBe("600");
    expect(styles("next").backgroundColor).toBe("rgb(124, 77, 255)");
    expect(styles("close").color).toBe("rgb(75, 85, 99)");
  });

  it("has its line on the side of the page where it lies along the bottom", async () => {
    const { page, root } = await show({ edge: "bottom" });
    const styles = page.window.getComputedStyle(the(root, "banner"));

    expect(styles.borderTopWidth).toBe("1px");
    expect(styles.borderBottomWidth).toBe("0px");
  });

  it("follows the page's direction: on a right-to-left page its cross is at the left", async () => {
    const page = await open({ html: html(flush, app) });
    page.document.documentElement.dir = "rtl";
    const { root } = showOn(page, {}, { controls: controls() });

    const banner = boxOf(the(root, "banner"));
    expect(boxOf(the(root, "close")).left - banner.left).toBeLessThan(40);
    expect(banner.right - boxOf(the(root, "words")).right).toBeLessThan(40);
  });
});
