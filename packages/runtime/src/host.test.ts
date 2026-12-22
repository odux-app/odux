import { describe, expect, it } from "vitest";
import { html, look, open, settle, type Page } from "../test/page.ts";
import type { TestPage } from "../test/pages/boot.ts";
import { hostTag, mountHost, type Host } from "./host.ts";

/** A customer's page: the kinds of element an app's screen is made of, one of them a custom element. */
const content = `
  <main>
    <h1>Invoices</h1>
    <div id="toolbar"><button>New invoice</button> <a href="#">Export</a></div>
    <p>3 invoices are overdue.</p>
    <input value="Search invoices" />
    <ul><li>INV-001 <x-badge>Paid</x-badge></li></ul>
  </main>
  <footer>Acme Ltd</footer>`;

/** Draws the kinds of element a guide is made of in the host's root, and returns each. */
function draw(host: Host): Element[] {
  const document = host.element.ownerDocument;
  const make = (tag: string, text: string) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  const box = document.createElement("div");
  box.style.setProperty("position", "absolute");
  box.style.setProperty("width", "320px");
  const input = document.createElement("input");
  input.value = "ana@example.com";
  const parts = [
    make("h2", "Invite your team"),
    make("p", "Add a teammate to share this workspace."),
    make("a", "Learn more"),
    input,
    make("button", "Next"),
  ];
  box.append(...parts);
  host.root.append(box);
  return [box, ...parts];
}

/** The page served under the strict policy (test/pages.ts), and what the runtime left on it. */
async function served(): Promise<{ page: Page; test: TestPage }> {
  const page = await open({ url: "/odux-test-pages/strict.html" });
  const test = page.window.oduxTest;
  if (!test) throw new Error("The page never ran the runtime: its policy refused it, or it threw.");
  return { page, test };
}

/**
 * Adds to the page the three things a strict policy refuses, a style
 * element, an inline script and a style attribute, and waits for the
 * browser's report of each. A browser reports each kind in the order it
 * refused them, so once these are in, so is the report of anything the
 * runtime did before. Returns what was added.
 */
async function addInline(page: Page, test: TestPage) {
  const style = page.document.createElement("style");
  style.textContent = "#text { color: rgb(255, 0, 0); }";
  const script = page.document.createElement("script");
  script.textContent = "window.inlineScriptRan = true;";
  const styled = page.document.createElement("p");
  page.document.head.append(style, script);
  page.document.body.append(styled);
  styled.setAttribute("style", "color: rgb(255, 0, 0)");
  const added: EventTarget[] = [style, script, styled];
  await expect
    .poll(() => added.every((element) => test.refused.some(({ on }) => on === element)))
    .toBe(true);
  return { added, styled };
}

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("mounts, its styles apply and the browser reports no violation", async () => {
    const { page, test } = await served();

    expect(test.host.element.parentNode).toBe(page.document.body);
    const styles = page.window.getComputedStyle(test.host.element);
    expect(styles.position).toBe("fixed");
    expect(styles.zIndex).toBe("2147483647");
    // All the browser has to report is what this test adds now.
    const { added } = await addInline(page, test);
    const others = test.refused.filter(({ on }) => on === null || !added.includes(on));
    expect(others.map(({ what }) => what)).toEqual([]);
  });

  it("is a policy that is on: a style element, a style attribute and an inline script do nothing", async () => {
    // Without this, a page whose policy never applied would pass the test
    // above for the wrong reason.
    const { page, test } = await served();

    const { styled } = await addInline(page, test);

    expect(test.refused.map(({ what }) => what).sort()).toEqual([
      expect.stringMatching(/^script-src.* inline$/),
      expect.stringMatching(/^style-src.* inline$/),
      expect.stringMatching(/^style-src.* inline$/),
    ]);
    expect("inlineScriptRan" in page.window).toBe(false);
    const text = page.document.querySelector("#text");
    expect(text && page.window.getComputedStyle(text).color).toBe("rgb(0, 0, 0)");
    expect(page.window.getComputedStyle(styled).color).toBe("rgb(0, 0, 0)");
  });
});

describe("a page whose script runs in its head, before there is a body", () => {
  it("gets the host once the parser makes the body", async () => {
    // A snippet pasted into the head as a plain script, or one the browser
    // had cached, runs before the parser reaches <body>.
    const { page, test } = await served();

    expect(test.bodyAtMount).toBe(false);
    expect(test.host.element.parentNode).toBe(page.document.body);
    expect(page.document.querySelectorAll(hostTag)).toHaveLength(1);
  });

  it("gets the host when a body is added later", async () => {
    const page = await open({ html: html("", "") });
    page.document.body.remove();
    const host = mountHost(page.document);
    expect(host.element.isConnected).toBe(false);

    const body = page.document.createElement("body");
    page.document.documentElement.append(body);
    await settle();

    expect(host.element.parentNode).toBe(body);
  });
});

/** What the page's CSS does to a guide: how the host, what is drawn in it and the page's own content look. */
async function shown(css: string) {
  const page = await open({ html: html(css, content) });
  const host = mountHost(page.document);
  const drawn = draw(host);
  return {
    host: look(host.element),
    drawn: drawn.map(look),
    page: Array.from(page.document.querySelectorAll("main, main *, footer"), look),
  };
}

describe("the page's CSS doesn't change odux's UI", () => {
  const hostile = [
    {
      case: "a rule for every element, as a reset or a forced font is, important or not",
      css: `* {
        box-sizing: border-box !important;
        margin: 12px !important;
        padding: 9px !important;
        border: 3px solid rgb(255, 0, 0) !important;
        font: italic 700 30px/3 fantasy !important;
        color: rgb(255, 0, 0) !important;
        background: rgb(255, 255, 0) !important;
        letter-spacing: 3px !important;
        text-transform: uppercase !important;
        position: relative !important;
        top: 10px !important;
        z-index: 1 !important;
        pointer-events: none !important;
      }`,
    },
    {
      case: "a rule that hides every div",
      css: `div { display: none !important; }`,
    },
    {
      case: "a page-wide font, colour and line height, on a root font size of 62.5%",
      css: `html { font-size: 62.5%; }
        body {
          font: 2rem/2.5 "Comic Sans MS", cursive;
          color: rgb(0, 128, 0);
          letter-spacing: 2px;
          word-spacing: 9px;
          text-align: center;
          text-transform: uppercase;
          white-space: nowrap;
          cursor: wait;
          visibility: hidden;
        }`,
    },
    {
      case: "custom elements hidden until they are defined, so that they don't flash unstyled",
      css: `:not(:defined) { visibility: hidden; display: none; }`,
    },
  ];

  it.each(hostile)("$case", async ({ css }) => {
    const plain = await shown("");
    const styled = await shown(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.host).toEqual(plain.host);
    expect(styled.drawn).toEqual(plain.drawn);
  });
});

describe("odux's CSS doesn't reach the page", () => {
  it("leaves every element of the page looking as it did, where it was", async () => {
    // A body that lays its children out, as an app's shell does: a child in
    // its flow would take a place of its own and move the others.
    const shell = `body { display: flex; flex-direction: column; justify-content: space-between; gap: 24px; min-height: 600px; }`;
    const page = await open({ html: html(shell, content) });
    const elements = Array.from(page.document.querySelectorAll("html, body, main, main *, footer"));
    const before = elements.map(look);
    const sheets = page.document.styleSheets.length;

    draw(mountHost(page.document));

    expect(elements.map(look)).toEqual(before);
    expect(page.document.styleSheets).toHaveLength(sheets);
    expect(page.document.adoptedStyleSheets).toHaveLength(0);
    expect(page.document.querySelectorAll("style, link")).toHaveLength(1);
  });
});

describe("one host on a page", () => {
  it("is found by its tag, with what odux draws readable from outside", async () => {
    // An end-to-end test or an accessibility checker reads a page from
    // outside, and reaches into a shadow root only where it is open.
    const page = await open({ html: html("", content) });

    const host = mountHost(page.document);

    expect(page.document.querySelector(hostTag)).toBe(host.element);
    expect(host.element.shadowRoot).toBe(host.root);
  });

  it("mounting twice leaves one root", async () => {
    const page = await open({ html: html("", content) });

    const first = mountHost(page.document);
    const second = mountHost(page.document);

    expect(second).toBe(first);
    expect(page.document.querySelectorAll(hostTag)).toHaveLength(1);
  });

  it("unmounting removes it, and mounting again starts afresh", async () => {
    const page = await open({ html: html("", content) });
    const first = mountHost(page.document);
    draw(first);

    first.unmount();

    expect(page.document.querySelectorAll(hostTag)).toHaveLength(0);
    const second = mountHost(page.document);
    expect(second).not.toBe(first);
    expect(second.root.childNodes).toHaveLength(0);
    expect(page.document.querySelectorAll(hostTag)).toHaveLength(1);
    // Unmounting the first again doesn't take the second away.
    first.unmount();
    expect(mountHost(page.document)).toBe(second);
    expect(second.element.isConnected).toBe(true);
  });

  it("unmounting before there is a body leaves nothing waiting for one", async () => {
    const page = await open({ html: html("", "") });
    page.document.body.remove();
    const host = mountHost(page.document);

    host.unmount();
    page.document.documentElement.append(page.document.createElement("body"));
    await settle();

    expect(page.document.querySelectorAll(hostTag)).toHaveLength(0);
  });
});
