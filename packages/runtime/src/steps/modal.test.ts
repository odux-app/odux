import type { ModalStep } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { hostile } from "../../test/hostile.ts";
import { html, look, open, type Page } from "../../test/page.ts";
import { flush, frameOf, viewportOf } from "../../test/step.ts";
import { addInline } from "../../test/strict.ts";
import { mountHost } from "../ui/host.ts";
import { showModal, type Modal, type ModalOptions } from "./modal.ts";

// A modal step on a customer's page. Each test opens a page of an app, shows
// the step, then does what a user does, with the keyboard or to the page,
// and reads what is drawn and where keyboard focus is.

/**
 * An app's page: a header fixed to the top of the window, above everything
 * the page can stack, and controls that take keyboard focus.
 */
const app = `
  <header style="position: fixed; top: 0; left: 0; right: 0; height: 56px; z-index: 2147483647; background: rgb(0, 0, 128)">Pennywell</header>
  <main style="padding: 80px 24px">
    <h1>Invoices</h1>
    <button id="new">New invoice</button>
    <a id="help" href="#help">Help</a>
  </main>`;

interface Shown {
  page: Page;
  modal: Modal;
  /** The element odux added to the page, and its root, where the modal is drawn. */
  host: HTMLElement;
  root: ShadowRoot;
}

/** Shows a modal step on the page. Taken away when the test ends. */
function showOn(page: Page, step: Partial<ModalStep> = {}, options?: ModalOptions): Shown {
  const host = mountHost(page.document);
  const modal = showModal(
    host,
    {
      type: "modal",
      id: "welcome",
      title: "Welcome to Pennywell",
      body: "Let's send your first invoice. It takes about a minute.",
      ...step,
    },
    options,
  );
  onTestFinished(() => {
    modal.remove();
  });
  return { page, modal, host: host.element, root: host.root };
}

/** Opens the app's page, or one with this body, and shows a modal step on it. */
async function show(
  step: Partial<ModalStep> = {},
  options?: ModalOptions,
  body = app,
  css = flush,
): Promise<Shown> {
  return showOn(await open({ html: html(css, body) }), step, options);
}

/** The modal's dialog in the root, or undefined while none is drawn. */
function drawnIn(root: ShadowRoot): HTMLDialogElement | undefined {
  return root.querySelector<HTMLDialogElement>("dialog.modal") ?? undefined;
}

/** A part of the modal by its class, or a failed test. */
function the(root: ShadowRoot, name: "modal" | "sheet" | "words" | "title" | "body" | "close") {
  const part = root.querySelector<HTMLElement>(`.${name}`);
  if (!part) throw new Error(`The modal has no ${name}.`);
  return part;
}

/** The element of the page under a point of its window, as a click there would find it. */
function under(page: Page, x: number, y: number): Element | null {
  return page.document.elementFromPoint(x, y);
}

/** The page's own control, by its id. */
function control(page: Page, id: string): HTMLElement {
  const found = page.document.getElementById(id);
  if (!found) throw new Error(`The page has no #${id}.`);
  return found;
}

/** The middle of an element, in its window. */
function middleOf(element: Element): { x: number; y: number } {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { x: left + width / 2, y: top + height / 2 };
}

describe("in the middle of the window", () => {
  it.each([
    { window: "a desktop's", width: 1280, height: 800, wide: 480 },
    // As wide as the window allows, with the space kept at its edges.
    { window: "a phone's", width: 390, height: 844, wide: 390 - 2 * 16 },
  ])("is centred in $window window", async ({ width, height, wide }) => {
    const page = await open({ html: html(flush, app) });
    frameOf(page).width = String(width);
    frameOf(page).height = String(height);
    const { root } = showOn(page);

    const sheet = the(root, "sheet").getBoundingClientRect();
    const viewport = viewportOf(page);
    expect(viewport).toEqual({ width, height });
    expect(sheet.width).toBeCloseTo(wide, 1);
    expect(Math.abs(sheet.left + sheet.width / 2 - width / 2)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(sheet.top + sheet.height / 2 - height / 2)).toBeLessThanOrEqual(0.5);
  });

  it("stays centred when the window is resized", async () => {
    const { page, root } = await show();

    frameOf(page).width = "700";
    frameOf(page).height = "500";

    const sheet = the(root, "sheet").getBoundingClientRect();
    expect(Math.abs(sheet.left + sheet.width / 2 - 350)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(sheet.top + sheet.height / 2 - 250)).toBeLessThanOrEqual(0.5);
  });

  it("is centred in the window where the page made its body the box fixed elements are placed in", async () => {
    // A transform on <body>, as a page transition leaves behind, moves
    // everything fixed with it, but not what is in the top layer.
    const css = `body { margin: 40px 60px; min-height: 3000px; transform: translate(0); }`;
    const page = await open({ html: html(css, app) });
    page.window.scrollTo(0, 150);
    const { root } = showOn(page);

    const sheet = the(root, "sheet").getBoundingClientRect();
    const viewport = viewportOf(page);
    expect(Math.abs(sheet.left + sheet.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(sheet.top + sheet.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(0.5);
    const scrim = the(root, "modal").getBoundingClientRect();
    expect([scrim.left, scrim.top]).toEqual([0, 0]);
  });

  it("keeps a long body inside the window, and scrolls it under a close button that stays put", async () => {
    const { page, root } = await show({
      body: "Every invoice you send is listed here, with who has paid. ".repeat(120),
    });

    const sheet = the(root, "sheet").getBoundingClientRect();
    const viewport = viewportOf(page);
    expect(sheet.top).toBeGreaterThanOrEqual(16 - 0.5);
    expect(sheet.bottom).toBeLessThanOrEqual(viewport.height - 16 + 0.5);
    const words = the(root, "words");
    expect(words.scrollHeight).toBeGreaterThan(words.clientHeight);

    const before = the(root, "close").getBoundingClientRect();
    words.scrollTop = 300;
    expect(words.scrollTop).toBe(300);
    expect(the(root, "close").getBoundingClientRect().top).toBe(before.top);
  });

  it("breaks a word longer than the modal is wide, such as an address, rather than let it out", async () => {
    const { root } = await show({
      body: `https://app.example/invoices/${"0123456789".repeat(12)}`,
    });

    const words = the(root, "words");
    expect(words.scrollWidth).toBeLessThanOrEqual(words.clientWidth);
    expect(the(root, "sheet").getBoundingClientRect().width).toBeCloseTo(480, 1);
  });
});

describe("what it says", () => {
  it("shows the step's title above its body, both as text, and is named by them", async () => {
    const { root } = await show();

    const title = the(root, "title");
    const body = the(root, "body");
    expect(title.textContent).toBe("Welcome to Pennywell");
    expect(body.textContent).toBe("Let's send your first invoice. It takes about a minute.");
    expect(title.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      body.getBoundingClientRect().top,
    );
    const dialog = the(root, "modal");
    expect(dialog.getAttribute("aria-labelledby")).toBe(title.id);
    expect(dialog.getAttribute("aria-describedby")).toBe(body.id);
    expect(root.getElementById(title.id)).toBe(title);
  });

  it("is named by its body where the step has no title", async () => {
    const page = await open({ html: html(flush, app) });
    const { root } = showOn(page, { id: "note", title: undefined, body: "Invoices moved." });

    expect(root.querySelector(".title")).toBeNull();
    expect(the(root, "modal").getAttribute("aria-labelledby")).toBe(the(root, "body").id);
    expect(the(root, "modal").hasAttribute("aria-describedby")).toBe(false);
  });

  it("shows markup in a step's words as the words they are, and adds no element for it", async () => {
    const markup = `<img src="x" onerror="window.injected = true"> <b>Free</b> invoices`;
    const { page, root } = await show({ title: markup, body: markup });

    expect(the(root, "title").textContent).toBe(markup);
    expect(the(root, "body").textContent).toBe(markup);
    expect(root.querySelector("img, b")).toBeNull();
    expect("injected" in page.window).toBe(false);
  });
});

describe("above the page", () => {
  it("covers a header fixed at the highest z-index", async () => {
    const { page, host, root } = await show();

    // In the header, and in the middle of the window, where the sheet is.
    expect(under(page, 20, 20)).toBe(host);
    const middle = middleOf(the(root, "sheet"));
    expect(under(page, middle.x, middle.y)).toBe(host);
    expect(the(root, "sheet").contains(root.elementFromPoint(middle.x, middle.y))).toBe(true);
  });

  it("covers the page's own dialog, open in the top layer before it", async () => {
    // A page's dialog opened with showModal is drawn above every z-index.
    const own = `${app}<dialog id="own" style="width: 600px; height: 400px"><button id="confirm">Confirm</button></dialog>`;
    const page = await open({ html: html(flush, own) });
    const dialog = control(page, "own") as HTMLDialogElement;
    dialog.showModal();
    const confirm = middleOf(control(page, "confirm"));
    expect(under(page, confirm.x, confirm.y)).toBe(control(page, "confirm"));

    const { host, root } = showOn(page);

    expect(under(page, confirm.x, confirm.y)).toBe(host);
    const middle = middleOf(the(root, "sheet"));
    expect(the(root, "sheet").contains(root.elementFromPoint(middle.x, middle.y))).toBe(true);
  });

  it("keeps the page out of reach while it is open, and gives it back when it goes", async () => {
    const { page, modal, host } = await show();
    const button = middleOf(control(page, "new"));

    expect(under(page, button.x, button.y)).toBe(host);

    modal.remove();
    expect(under(page, button.x, button.y)).toBe(control(page, "new"));
  });
});

describe("keyboard focus", () => {
  it("moves into the modal when it opens", async () => {
    const page = await open({ html: html(flush, app) });
    control(page, "new").focus();
    expect(page.document.activeElement).toBe(control(page, "new"));

    const { host, root } = showOn(page);

    expect(page.document.activeElement).toBe(host);
    expect(root.activeElement).toBe(the(root, "modal"));
  });

  it("reaches the close button on Tab, with the design system's focus ring on it", async () => {
    const { page, root } = await show();

    await userEvent.keyboard("{Tab}");

    const close = the(root, "close");
    expect(root.activeElement).toBe(close);
    const ring = page.window.getComputedStyle(close);
    expect(ring.outlineStyle).toBe("solid");
    expect(ring.outlineWidth).toBe("2px");
    expect(ring.outlineColor).toBe("rgb(124, 77, 255)");
    expect(ring.outlineOffset).toBe("2px");
  });

  it("stays inside the modal however often Tab and Shift+Tab are pressed", async () => {
    const { page, host, root } = await show();
    const dialog = the(root, "modal");

    for (const keys of [
      "{Tab}",
      "{Tab}",
      "{Tab}",
      "{Shift>}{Tab}{/Shift}",
      "{Shift>}{Tab}{/Shift}",
    ]) {
      await userEvent.keyboard(keys);
      expect(page.document.activeElement).toBe(host);
      expect(dialog.contains(root.activeElement)).toBe(true);
    }
  });

  it("goes from the modal itself back to its last stop on Shift+Tab", async () => {
    const { root } = await show();
    expect(root.activeElement).toBe(the(root, "modal"));

    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");

    expect(root.activeElement).toBe(the(root, "close"));
  });

  it("returns to where it was when the user closes the modal with Escape", async () => {
    const page = await open({ html: html(flush, app) });
    control(page, "help").focus();
    const onClose = vi.fn();
    const { root } = showOn(page, {}, { onClose });

    await userEvent.keyboard("{Escape}");

    expect(drawnIn(root)).toBeUndefined();
    expect(page.document.activeElement).toBe(control(page, "help"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("returns to where it was when the user closes the modal with its close button", async () => {
    const page = await open({ html: html(flush, app) });
    control(page, "new").focus();
    const onClose = vi.fn();
    const { root } = showOn(page, {}, { onClose });

    await userEvent.keyboard("{Tab}");
    await userEvent.keyboard("{Enter}");

    expect(drawnIn(root)).toBeUndefined();
    expect(page.document.activeElement).toBe(control(page, "new"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("returns to where it was when the modal is taken away, and that isn't the user closing it", async () => {
    const page = await open({ html: html(flush, app) });
    control(page, "new").focus();
    const onClose = vi.fn();
    const { modal, root } = showOn(page, {}, { onClose });

    modal.remove();

    expect(drawnIn(root)).toBeUndefined();
    expect(page.document.activeElement).toBe(control(page, "new"));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("with a button that moves the guide on", () => {
  /** The button, or a failed test. */
  function nextIn(root: ShadowRoot): HTMLButtonElement {
    const next = root.querySelector<HTMLButtonElement>("button.next");
    if (!next) throw new Error("The modal has no button to move on with.");
    return next;
  }

  it("holds it under its words, tells the caller of a press, and stays until it is taken away", async () => {
    const press = vi.fn();
    const onClose = vi.fn();
    const { root, modal } = await show({}, { next: { label: "Next", press }, onClose });

    const next = nextIn(root);
    expect(next.textContent).toBe("Next");
    const sheet = the(root, "sheet").getBoundingClientRect();
    const button = next.getBoundingClientRect();
    expect(button.top).toBeGreaterThanOrEqual(the(root, "body").getBoundingClientRect().bottom);
    // 24 pixels from the box's foot and its side, inside its border of one.
    expect(sheet.bottom - button.bottom).toBeCloseTo(24 + 1, 1);
    expect(sheet.right - button.right).toBeCloseTo(24 + 1, 1);

    next.click();
    expect(press).toHaveBeenCalledTimes(1);
    // Moving on is the caller's to do, and isn't the user closing it.
    expect(drawnIn(root)).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();

    modal.remove();
    expect(drawnIn(root)).toBeUndefined();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("has none when it is given none", async () => {
    const { root } = await show();

    expect(root.querySelector("button.next")).toBeNull();
    expect(root.querySelector(".actions")).toBeNull();
  });

  it("is reached on Tab before the close button, and Tab goes round the two", async () => {
    const { root } = await show({}, { next: { label: "Next", press: () => undefined } });

    await userEvent.keyboard("{Tab}");
    expect(root.activeElement).toBe(nextIn(root));
    await userEvent.keyboard("{Tab}");
    expect(root.activeElement).toBe(the(root, "close"));
    await userEvent.keyboard("{Tab}");
    expect(root.activeElement).toBe(nextIn(root));
    await userEvent.keyboard("{Shift>}{Tab}{/Shift}");
    expect(root.activeElement).toBe(the(root, "close"));
  });

  it("is pressed from the keyboard with Enter", async () => {
    const press = vi.fn();
    await show({}, { next: { label: "Next", press } });

    await userEvent.keyboard("{Tab}");
    await userEvent.keyboard("{Enter}");

    expect(press).toHaveBeenCalledTimes(1);
  });

  it("stays in view under a long body, which scrolls above it", async () => {
    const { page, root } = await show(
      { body: "Every invoice you send is listed here, with who has paid. ".repeat(120) },
      { next: { label: "Next", press: () => undefined } },
    );

    const sheet = the(root, "sheet").getBoundingClientRect();
    expect(sheet.bottom).toBeLessThanOrEqual(viewportOf(page).height - 16 + 0.5);
    const words = the(root, "words");
    expect(words.scrollHeight).toBeGreaterThan(words.clientHeight);
    const before = nextIn(root).getBoundingClientRect();
    expect(before.bottom).toBeLessThan(sheet.bottom);
    expect(before.top).toBeGreaterThanOrEqual(words.getBoundingClientRect().bottom);

    words.scrollTop = 300;
    expect(words.scrollTop).toBe(300);
    expect(nextIn(root).getBoundingClientRect().top).toBe(before.top);
  });

  it("calls its close button what it is told to, and Close otherwise", async () => {
    const named = await show({}, { closeLabel: "Schließen" });
    expect(the(named.root, "close").getAttribute("aria-label")).toBe("Schließen");

    const plain = await show();
    expect(the(plain.root, "close").getAttribute("aria-label")).toBe("Close");
  });
});

describe("closed or taken away", () => {
  it("is closed by a click on its close button", async () => {
    const onClose = vi.fn();
    const { root } = await show({}, { onClose });

    the(root, "close").click();

    expect(drawnIn(root)).toBeUndefined();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves nothing drawn and tells the caller once, however often it is closed and taken away", async () => {
    const onClose = vi.fn();
    const { modal, root } = await show({}, { onClose });
    const close = the(root, "close");

    close.click();
    close.click();
    modal.remove();
    modal.remove();

    expect(drawnIn(root)).toBeUndefined();
    expect(root.querySelector(".modal, .sheet")).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opens once the host is on the page, when it is asked for before that", async () => {
    // A script in the page's head runs before the page has a body.
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    host.element.remove();
    const modal = showModal(host, { type: "modal", id: "welcome", body: "Welcome." });
    onTestFinished(() => {
      modal.remove();
    });
    expect(drawnIn(host.root)).toBeUndefined();

    page.document.body.append(host.element);
    await expect.poll(() => drawnIn(host.root)?.open).toBe(true);
    expect(host.root.activeElement).toBe(drawnIn(host.root));
  });

  it("never opens when it is taken away before the host is on the page", async () => {
    const page = await open({ html: html(flush, app) });
    const host = mountHost(page.document);
    host.element.remove();
    const modal = showModal(host, { type: "modal", id: "welcome", body: "Welcome." });

    modal.remove();
    page.document.body.append(host.element);
    await new Promise((done) => setTimeout(done, 50));

    expect(drawnIn(host.root)).toBeUndefined();
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("opens from a script in the page's head, is closed with Escape, and the browser reports no violation", async () => {
    const page = await open({ url: "/odux-test-pages/strict.html?welcome" });
    const test = page.window.oduxTest;
    if (!test)
      throw new Error("The page never ran the runtime: its policy refused it, or it threw.");
    expect(test.bodyAtMount).toBe(false);
    const root = test.host.root;
    await expect.poll(() => drawnIn(root)?.open).toBe(true);

    const sheet = the(root, "sheet").getBoundingClientRect();
    const viewport = viewportOf(page);
    expect(Math.abs(sheet.left + sheet.width / 2 - viewport.width / 2)).toBeLessThanOrEqual(0.5);
    expect(page.window.getComputedStyle(the(root, "sheet")).backgroundColor).toBe(
      "rgb(255, 255, 255)",
    );

    await userEvent.keyboard("{Escape}");
    expect(drawnIn(root)).toBeUndefined();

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
      <p>INV-001 <x-badge>Paid</x-badge></p>
      <button>New invoice</button>
    </main>`;

  /** What follows from the window's size, which a page's scrollbar changes. */
  const fromTheWindow = [
    "width",
    "height",
    "inline-size",
    "block-size",
    "perspective-origin",
    "transform-origin",
    "drawn at",
  ];

  /**
   * How a modal and each of its parts look on a page with this CSS: every
   * computed property and its size. Of the dialog, which fills the window,
   * all but its size. And how the page's own content looks.
   */
  async function appearance(css: string) {
    const { page, root } = await show({}, undefined, content, css);
    const parts = (["sheet", "words", "title", "body", "close"] as const).map((name) => {
      const part = the(root, name);
      const { "drawn at": at, ...rest } = look(part);
      return { ...rest, at: at !== undefined, size: [part.offsetWidth, part.offsetHeight] };
    });
    const dialog = Object.fromEntries(
      Object.entries(look(the(root, "modal"))).filter(([name]) => !fromTheWindow.includes(name)),
    );
    return {
      modal: [dialog, ...parts],
      page: Array.from(page.document.querySelectorAll("main, main *"), look),
    };
  }

  const cases = [
    ...hostile,
    {
      case: "rules for odux's own element and for every dialog, and custom properties by odux's own names",
      css: `:root { --odux-ink: rgb(255, 0, 0); --odux-scrim: rgb(255, 0, 0); }
        odux-root {
          --odux-bg: rgb(255, 0, 0) !important;
          --odux-radius-lg: 0 !important;
          --odux-scrim: transparent !important;
          font-size: 40px !important;
          display: none !important;
        }
        dialog { display: none !important; background: rgb(255, 0, 0) !important; }
        dialog::backdrop { background: rgb(255, 0, 0) !important; }
        button { margin: 3px; }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.modal).toEqual(plain.modal);
  });

  it("is drawn from the design system's tokens for a dialog", async () => {
    const { page, root } = await show();
    const styles = (name: Parameters<typeof the>[1]) =>
      page.window.getComputedStyle(the(root, name));

    expect(styles("modal").backgroundColor).toBe("rgba(11, 15, 26, 0.5)");
    expect(styles("sheet").backgroundColor).toBe("rgb(255, 255, 255)");
    expect(styles("sheet").borderTopColor).toBe("rgb(217, 220, 227)");
    expect(styles("sheet").borderTopLeftRadius).toBe("16px");
    expect(styles("sheet").boxShadow).toContain("24px");
    expect(styles("title").color).toBe("rgb(11, 15, 26)");
    expect(styles("title").fontSize).toBe("18px");
    expect(styles("title").lineHeight).toBe("26px");
    expect(styles("title").fontWeight).toBe("600");
    expect(styles("body").color).toBe("rgb(75, 85, 99)");
    expect(styles("body").fontSize).toBe("16px");
    expect(styles("body").lineHeight).toBe("24px");
  });
});
