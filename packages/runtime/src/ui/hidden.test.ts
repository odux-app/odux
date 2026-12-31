import { describe, expect, it } from "vitest";
import { html, open, type Page } from "../../test/page.ts";
import { dialog, dialogCss, flush, setDialog, targetIn } from "../../test/step.ts";
import { hiddenBy } from "./hidden.ts";
import { mountHost } from "./host.ts";

// Whether a user can see the element a step points at, on a page 1024 by
// 768. Each test marks that element with data-target, does to the page what
// an app or its user does, and asks why the element is hidden.

/** The step's element: a button, 100 by 40, placed where the test wants it. */
const button = (style = "left: 120px; top: 90px", more = "") =>
  `<button data-target ${more} style="position: absolute; width: 100px; height: 40px; ${style}">Save</button>`;

async function pageOf(body: string, css = ""): Promise<{ page: Page; target: Element }> {
  const page = await open({ html: html(flush + css, body) });
  return { page, target: targetIn(page.document) };
}

function the(page: Page, selector: string): HTMLElement {
  const element = page.document.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`The page has no ${selector}.`);
  return element;
}

/**
 * Checks what is at a point of a page that nothing has measured yet. It asks
 * until the answer is the one expected: WebKit on Linux at times has nothing
 * at any point of a page in a frame that has only just loaded.
 */
async function atPoint(
  within: Document | ShadowRoot,
  x: number,
  y: number,
  expected: Element | null,
): Promise<void> {
  await expect.poll(() => within.elementFromPoint(x, y)).toBe(expected);
}

/** What a click at the middle of the element's box would land on. */
function atTheMiddleOf(target: Element): Element | null {
  const { left, top, width, height } = target.getBoundingClientRect();
  return target.ownerDocument.elementFromPoint(left + width / 2, top + height / 2);
}

describe("an element nothing hides", () => {
  it("is seen where it is drawn in the open", async () => {
    const { page, target } = await pageOf(button());

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't hidden by being out of the window: its user scrolled away from it", async () => {
    const { page, target } = await pageOf(
      `<div style="height: 3000px"></div>${button("left: 120px; top: 2000px")}`,
    );

    expect(hiddenBy(target, page.document)).toBeUndefined();

    // Half of it in the window, then all of it.
    page.window.scrollTo(0, 2000 - 768 + 20);
    expect(hiddenBy(target, page.document)).toBeUndefined();
    page.window.scrollTo(0, 1700);
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't hidden where the page's own body is what scrolls: out of it is out of the window", async () => {
    const { page, target } = await pageOf(
      `<div style="height: 3000px"></div>${button("left: 120px; top: 2000px")}`,
      `html { height: 100%; overflow: hidden; } body { height: 100%; overflow: auto; position: relative; }`,
    );
    expect(page.document.body.scrollHeight).toBeGreaterThan(page.document.body.clientHeight);

    expect(hiddenBy(target, page.document)).toBeUndefined();

    page.document.body.scrollTop = 1700;
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't hidden for having no size: there is nothing of it to try", async () => {
    const { page, target } = await pageOf(`<span data-target></span>`);

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is seen though nobody sees it, where it is what takes the click: the input of a styled checkbox", async () => {
    // The box the user sees is drawn by the label, and the input lies over it.
    const { page, target } = await pageOf(
      `<label style="position: absolute; left: 120px; top: 90px; width: 24px; height: 24px">
         <input data-target type="checkbox" style="position: absolute; inset: 0; margin: 0; width: 100%; height: 100%; opacity: 0">
         <span style="display: block; width: 24px; height: 24px; border: 2px solid; box-sizing: border-box"></span>
       </label>`,
    );

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });
});

describe("an element with something over it", () => {
  it("is covered by a dialog opened with a class, and seen again once it closes", async () => {
    const { page, target } = await pageOf(button() + dialog, dialogCss);
    expect(hiddenBy(target, page.document)).toBeUndefined();

    setDialog(page, true);
    expect(hiddenBy(target, page.document)).toBe("covered");

    setDialog(page, false);
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is covered by a dialog the browser puts above everything", async () => {
    const { page, target } = await pageOf(`${button()}<dialog>Share this report</dialog>`);
    const top = page.document.querySelector("dialog");
    if (!top) throw new Error("The page has no dialog.");

    top.showModal();
    expect(hiddenBy(target, page.document)).toBe("covered");

    top.close();
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is covered by a see-through backdrop that has something in it, though no words", async () => {
    // A library's modal root: no background of its own, and a sheet inside
    // it that is still loading what it will say.
    const { page, target } = await pageOf(
      `${button()}<div id="root" style="position: fixed; inset: 0"><div role="progressbar" style="position: absolute; left: 300px; top: 200px; width: 400px; height: 300px; background: white"></div></div>`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#root"));

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("isn't covered by what is inside it, such as a ripple drawn over a pressed button", async () => {
    const { page, target } = await pageOf(
      `<button data-target style="position: absolute; left: 120px; top: 90px; width: 100px; height: 40px">Save<span id="ripple" style="position: absolute; inset: 0; background: rgba(0, 0, 0, 0.2)"></span></button>`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#ripple"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't covered by what is around it, as a card that lays a part of itself over all it holds to take their clicks", async () => {
    const { page, target } = await pageOf(
      `<article id="card" class="card">${button("left: 20px; top: 20px")}</article>`,
      `.card { position: absolute; left: 100px; top: 70px; width: 300px; height: 200px; }
       .card::after { content: ""; position: absolute; inset: 0; }`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#card"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't covered by odux's own host, and is by a dialog under it", async () => {
    const { page, target } = await pageOf(button() + dialog, dialogCss);
    const host = mountHost(page.document);
    // What a tooltip with no room beside its element does: it sits on it.
    const ours = page.document.createElement("div");
    ours.textContent = "Save your work here.";
    ours.setAttribute(
      "style",
      "position: fixed; left: 100px; top: 70px; width: 200px; height: 100px; background: white",
    );
    host.root.append(ours);
    expect(atTheMiddleOf(target)).toBe(host.element);

    expect(hiddenBy(target, page.document)).toBeUndefined();

    setDialog(page, true);
    expect(atTheMiddleOf(target)).toBe(host.element);
    expect(hiddenBy(target, page.document)).toBe("covered");
  });
});

describe("an element covered in part", () => {
  // The button is 200 by 80 at 100, 100: its middle is at 200, 140, and the
  // middles of its quarters at 150 and 250 across, 120 and 160 down.
  const wide = button("left: 100px; top: 100px; width: 200px; height: 80px");
  const over = (style: string) =>
    `<div id="over" style="position: absolute; top: 100px; height: 80px; background: white; ${style}">Menu</div>`;

  it("is seen with only its middle under something", async () => {
    const { page, target } = await pageOf(wide + over("left: 175px; width: 50px"));
    expect(atTheMiddleOf(target)).toBe(the(page, "#over"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is seen with all but one quarter of it under something", async () => {
    // A card over the far end of a menu item, as on a page too narrow for its layout.
    const { page, target } = await pageOf(
      wide +
        `<div id="over" style="position: absolute; left: 100px; top: 100px; width: 200px; height: 80px; background: white; clip-path: polygon(0 50%, 50% 50%, 50% 0, 100% 0, 100% 100%, 0 100%)">Card</div>`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#over"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is covered with its middle and the middle of each quarter under something, though an edge of it shows", async () => {
    const { page, target } = await pageOf(wide + over("left: 120px; width: 160px"));

    expect(hiddenBy(target, page.document)).toBe("covered");
  });
});

describe("an element under something see-through", () => {
  const wholePage = (style: string, inside = "") =>
    `<div id="over" style="position: fixed; inset: 0; ${style}">${inside}</div>`;

  it("isn't covered by what takes no clicks, such as a watermark", async () => {
    const { page, target } = await pageOf(
      button() + wholePage("pointer-events: none; background: rgba(255, 0, 0, 0.1)", "DRAFT"),
    );

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't covered by what takes no clicks even where that isn't see-through: the page can't say which it is", async () => {
    const { page, target } = await pageOf(
      button() + wholePage("pointer-events: none; background: white"),
    );

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't covered by an empty box with no background that takes its clicks, as Angular Material's paginator lays over its page-size select", async () => {
    // .mat-mdc-paginator-touch-target: 48px high over a 25px select, so a finger finds it.
    const { page, target } = await pageOf(
      `<div style="position: absolute; left: 120px; top: 90px; width: 84px; height: 48px">
         <div data-target role="combobox" tabindex="0" style="position: absolute; left: 16px; top: 12px; width: 52px; height: 25px">10</div>
         <div id="over" style="position: absolute; left: 50%; top: 50%; width: 84px; height: 48px; transform: translate(-50%, -50%)"><!----></div>
       </div>`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#over"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it.each([
    { what: "no background", style: "" },
    { what: "a colour with nothing of it showing", style: "background-color: rgba(10, 20, 30, 0)" },
    {
      what: "such a colour written the newer way",
      style: "background-color: color(srgb 0.2 0.4 0.6 / 0)",
    },
  ])("isn't covered by the unseen backdrop behind an open menu, with $what", async ({ style }) => {
    const { page, target } = await pageOf(button() + wholePage(style));
    expect(atTheMiddleOf(target)).toBe(the(page, "#over"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it.each([
    { what: "a colour", style: "background-color: rgba(0, 0, 0, 0.4)" },
    { what: "an opaque colour that ends in a zero", style: "background-color: rgb(40, 40, 0)" },
    { what: "a picture", style: "background-image: linear-gradient(white, white)" },
  ])("is covered by an empty box whose background is $what", async ({ style }) => {
    const { page, target } = await pageOf(button() + wholePage(style));

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("is covered by a box with no background that has words in it", async () => {
    const { page, target } = await pageOf(button() + wholePage("", "Loading your invoices"));

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("is covered by a picture, which has nothing inside it and no background either", async () => {
    const { page, target } = await pageOf(
      `${button()}<canvas id="over" width="300" height="200" style="position: absolute; left: 50px; top: 50px"></canvas>`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#over"));

    expect(hiddenBy(target, page.document)).toBe("covered");
  });
});

describe("an element with more boxes than one", () => {
  it("is tried at its first box, as a link that wraps onto a second line: the middle of the two together is on the words beside it", async () => {
    // 21 characters wide. Line one ends with the link's first word, and line
    // two starts with its second. The words beside it are elements of their
    // own, and lie over the middle of the link's two lines together and of
    // each quarter of them.
    const { page, target } = await pageOf(
      `<p style="margin: 0; width: 21ch; font: 16px/20px monospace"><b id="before" style="padding: 6px 0">0123456789012345</b> <a data-target href="#terms">abc de</a> <i id="after" style="padding: 6px 0">iiiiiiiiiiiiii</i></p>`,
    );
    expect(target.getClientRects()).toHaveLength(2);
    const { left, top, width, height } = target.getBoundingClientRect();
    const at = (across: number, down: number) =>
      page.document.elementFromPoint(left + (width * across) / 4, top + (height * down) / 4);
    expect(at(2, 2)).toBe(the(page, "#after"));
    expect([at(1, 1), at(3, 1)]).toEqual([the(page, "#before"), the(page, "#before")]);
    expect([at(1, 3), at(3, 3)]).toEqual([the(page, "#after"), the(page, "#after")]);

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is tried at the first of them that has a size, as a link around a card", async () => {
    // A link around a block has a box with no size before the block's and
    // another after it.
    const { page, target } = await pageOf(
      `<div style="position: absolute; left: 120px; top: 90px"><a data-target href="#plan"><div style="width: 200px; height: 100px">Studio plan</div></a></div>${dialog}`,
      dialogCss,
    );
    const [first, second] = target.getClientRects();
    expect([first?.width, first?.height]).toEqual([0, 0]);
    expect([second?.width, second?.height]).toEqual([200, 100]);
    expect(hiddenBy(target, page.document)).toBeUndefined();

    setDialog(page, true);

    expect(hiddenBy(target, page.document)).toBe("covered");
  });
});

describe("an element that takes no clicks", () => {
  // A library's disabled button: pointer-events: none, so a click on it
  // lands on the toolbar it is in.
  const toolbar = (inside: string) =>
    `<div id="toolbar" style="position: absolute; left: 100px; top: 80px; width: 400px; height: 60px">${inside}</div>`;
  const disabled = `<button data-target disabled style="position: absolute; left: 20px; top: 10px; width: 100px; height: 40px; pointer-events: none">Send</button>`;

  it("is seen where a click on it lands on what is around it", async () => {
    const { page, target } = await pageOf(toolbar(disabled));
    expect(atTheMiddleOf(target)).toBe(the(page, "#toolbar"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is covered by a dialog over the toolbar it is in", async () => {
    const { page, target } = await pageOf(toolbar(disabled) + dialog, dialogCss);

    setDialog(page, true);

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("is seen where the click lands on something beside it in the same box, as a field's floating label over its input", async () => {
    const { page, target } = await pageOf(
      `<div style="position: absolute; left: 100px; top: 80px; width: 300px; height: 56px">
         <label data-target for="email" style="position: absolute; left: 14px; top: 18px; pointer-events: none">Email</label>
         <input id="email" style="position: absolute; left: 0; top: 0; width: 100%; height: 100%; box-sizing: border-box">
       </div>`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#email"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is seen over something that isn't around it, where no box around it holds it: nothing can be told", async () => {
    // A badge written in the toolbar and fixed over a card elsewhere.
    const { page, target } = await pageOf(
      `<div id="card" style="position: absolute; left: 500px; top: 300px; width: 200px; height: 100px; background: #eee">Plan</div>
       <div id="toolbar" style="position: absolute; left: 0; top: 0; width: 100px; height: 40px"><span data-target style="position: fixed; left: 520px; top: 320px; width: 100px; height: 40px; pointer-events: none">New</span></div>`,
    );
    expect(atTheMiddleOf(target)).toBe(the(page, "#card"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });
});

describe("an element a box around it clips", () => {
  /** A list 120 high that scrolls, of rows 40 high: the button is in its seventh. */
  const list = `<ul id="list" style="position: absolute; left: 100px; top: 100px; width: 300px; height: 120px; overflow: auto; margin: 0; padding: 0; list-style: none">${Array.from(
    { length: 12 },
    (_, row) =>
      `<li style="height: 40px">${row === 6 ? `<button data-target style="height: 40px">Open INV-1007</button>` : `Row ${String(row)}`}</li>`,
  ).join("")}</ul>`;

  it("is scrolled away in a list that scrolls, and seen once the list is scrolled to it", async () => {
    const { page, target } = await pageOf(list);

    expect(hiddenBy(target, page.document)).toBe("scrolled");

    the(page, "#list").scrollTop = 200;
    expect(hiddenBy(target, page.document)).toBeUndefined();

    the(page, "#list").scrollTop = 400;
    expect(hiddenBy(target, page.document)).toBe("scrolled");
  });

  it("is seen half scrolled out of its list", async () => {
    const { page, target } = await pageOf(list);

    // The row starts 20 above the list's top edge.
    the(page, "#list").scrollTop = 260;

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is seen where it is taller than the box it scrolls in, by the part that shows", async () => {
    // The middle of the part of it in the window is under the footer.
    const { page, target } = await pageOf(
      `<div style="position: absolute; left: 100px; top: 100px; width: 300px; height: 100px; overflow: auto"><table data-target style="height: 2000px; width: 100%"><tbody><tr><td>Invoices</td></tr></tbody></table></div>
       <footer id="footer" style="position: absolute; left: 0; top: 300px; width: 1024px; height: 468px; background: #eee">Footer</footer>`,
    );
    await atPoint(page.document, 250, 434, the(page, "#footer"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is clipped inside a collapsed section, which doesn't scroll", async () => {
    const { page, target } = await pageOf(
      `<section id="advanced" style="position: absolute; left: 100px; top: 100px; width: 300px; height: 0; overflow: hidden"><button data-target>Reset the workspace</button></section>`,
    );

    expect(hiddenBy(target, page.document)).toBe("clipped");

    the(page, "#advanced").style.height = "auto";
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is clipped on a carousel's other slide, and seen once the carousel moves to it", async () => {
    const { page, target } = await pageOf(
      `<div style="position: absolute; left: 100px; top: 100px; width: 300px; height: 150px; overflow: hidden">
         <div id="slides" style="display: flex; width: 600px">
           <div style="width: 300px">Slide one</div>
           <div style="width: 300px"><button data-target>Try the new editor</button></div>
         </div>
       </div>`,
    );

    expect(hiddenBy(target, page.document)).toBe("clipped");

    the(page, "#slides").style.transform = "translateX(-300px)";
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is clipped on one axis by a box that scrolls on the other", async () => {
    // A panel that scrolls down and hides what is beside it.
    const { page, target } = await pageOf(
      `<div style="position: absolute; left: 100px; top: 100px; width: 300px; height: 150px; overflow-x: hidden; overflow-y: auto"><button data-target style="position: relative; left: 400px">Details</button></div>`,
    );

    expect(hiddenBy(target, page.document)).toBe("clipped");
  });

  it("is out of the window, and not hidden, where the only part of it that isn't clipped is", async () => {
    // A panel below the window's edge, with a box that reaches up out of it.
    const { page, target } = await pageOf(
      `<div style="position: absolute; left: 100px; top: 800px; width: 300px; height: 300px; overflow: hidden"><div data-target style="position: relative; top: -200px; height: 400px; pointer-events: none">Notes</div></div>`,
    );
    expect(target.getBoundingClientRect().top).toBe(600);

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  // The ones below take no clicks, so one hit test doesn't settle them and
  // the boxes around them are read.
  it("isn't clipped by the page's own body, whose overflow is the window's", async () => {
    // A body as tall as the window that hides what overflows it sideways:
    // common CSS. The button is far down the page, past the body's own box.
    const { page, target } = await pageOf(
      `<div style="height: 2000px"></div><button data-target style="display: block; pointer-events: none">Save</button><div style="height: 1000px"></div>`,
      `html, body { height: 100%; } body { overflow-x: hidden; }`,
    );
    page.window.scrollTo(0, 1700);
    expect(page.window.scrollY).toBe(1700);
    expect(page.document.body.getBoundingClientRect().bottom).toBeLessThan(0);
    expect(target.getBoundingClientRect().top).toBe(300);

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is clipped on the axis a box clips, and not on the other", async () => {
    const inBox = (style: string) =>
      `<div style="position: absolute; left: 100px; top: 100px; width: 300px; height: 50px; overflow-x: clip"><button data-target style="position: relative; pointer-events: none; ${style}">Details</button></div>`;

    const below = await pageOf(inBox("top: 100px"));
    expect(hiddenBy(below.target, below.page.document)).toBeUndefined();

    const beside = await pageOf(inBox("left: 400px"));
    expect(hiddenBy(beside.target, beside.page.document)).toBe("clipped");
  });

  it("isn't clipped by an inline box, whose overflow does nothing: a menu that opens below the words it is positioned by", async () => {
    // The span is one line of words. Its menu opens under it, out of the
    // span's own box, and shows all the same. It takes no clicks, so it is
    // tried against the boxes around it and not by one click on its middle.
    const { page, target } = await pageOf(
      `<p style="position: absolute; left: 100px; top: 100px; margin: 0"><span id="more" style="position: relative; overflow: hidden">More<button data-target style="position: absolute; left: 0; top: 40px; width: 120px; height: 30px; pointer-events: none">Archive</button></span></p>`,
    );
    const words = the(page, "#more").getBoundingClientRect();
    expect(target.getBoundingClientRect().top).toBeGreaterThan(words.bottom);

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't clipped, fixed in the window, by the collapsed box it is written in", async () => {
    const { page, target } = await pageOf(
      `<div style="position: relative; height: 0; overflow: hidden">${button("position: fixed; left: 120px; top: 90px; pointer-events: none")}</div>`,
    );

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is clipped, absolutely positioned, only by a box that is positioned itself", async () => {
    const inBox = (style: string) =>
      `<div style="position: absolute; left: 0; top: 0; width: 1024px; height: 400px"><div id="box" style="height: 0; overflow: hidden; ${style}">${button("left: 120px; top: 90px; pointer-events: none")}</div></div>`;

    const loose = await pageOf(inBox(""));
    expect(hiddenBy(loose.target, loose.page.document)).toBeUndefined();

    const held = await pageOf(inBox("position: relative"));
    expect(hiddenBy(held.target, held.page.document)).toBe("clipped");

    // The box it is positioned in clips nothing, and the box around that
    // one does, positioned or not.
    const around = await pageOf(
      `<div style="position: absolute; left: 0; top: 0; width: 1024px; height: 400px"><div style="height: 0; overflow: hidden"><div style="position: relative">${button("left: 120px; top: 90px; pointer-events: none")}</div></div></div>`,
    );
    expect(hiddenBy(around.target, around.page.document)).toBe("clipped");
  });
});

describe("an element in a web component", () => {
  /** A component that draws `inside` in an open shadow root, around `slotted`, the page's own markup in it. */
  async function component(
    inside: string,
    slotted = "",
  ): Promise<{ page: Page; target: Element; root: ShadowRoot }> {
    const page = await open({ html: html(flush, `<app-part>${slotted}</app-part>`) });
    const part = page.document.querySelector("app-part");
    if (!part) throw new Error("The page has no component.");
    const root = part.attachShadow({ mode: "open" });
    root.innerHTML = inside;
    const target = root.querySelector("[data-target]") ?? part.querySelector("[data-target]");
    if (!target) throw new Error("No element is marked data-target.");
    return { page, target, root };
  }
  const menu = `<div id="menu" style="display: none; position: absolute; left: 100px; top: 70px; width: 200px; height: 100px; background: white">Menu</div>`;

  it("is seen in its shadow root, and covered by what the component draws over it there", async () => {
    const { page, target, root } = await component(button() + menu);
    expect(hiddenBy(target, page.document)).toBeUndefined();

    const over = root.querySelector<HTMLElement>("#menu");
    if (!over) throw new Error("The component has no menu.");
    over.style.display = "block";

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("is covered by a dialog of the page over the component", async () => {
    const { page, target } = await component(button());
    const over = page.document.createElement("div");
    over.setAttribute("style", "position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4)");
    page.document.body.append(over);

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("is clipped by a collapsed box of the page that its component is in", async () => {
    const page = await open({
      html: html(
        flush,
        `<section id="advanced" style="position: absolute; left: 100px; top: 100px; width: 300px; height: 0; overflow: hidden"><app-part></app-part></section>`,
      ),
    });
    const root = the(page, "app-part").attachShadow({ mode: "open" });
    root.innerHTML = `<button data-target>Reset the workspace</button>`;
    const target = root.querySelector("[data-target]");
    if (!target) throw new Error("The component has no button.");

    expect(hiddenBy(target, page.document)).toBe("clipped");

    the(page, "#advanced").style.height = "100px";
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("isn't what covers the box of the page it is in: a click on that box's middle lands in the component", async () => {
    const page = await open({
      html: html(
        flush,
        `<section data-target style="position: absolute; left: 100px; top: 100px; width: 300px; height: 100px"><app-part></app-part></section>`,
      ),
    });
    const root = the(page, "app-part").attachShadow({ mode: "open" });
    root.innerHTML = `<button id="inside" style="width: 300px; height: 100px">Upgrade</button>`;
    const target = targetIn(page.document);
    await atPoint(root, 250, 150, root.querySelector("#inside"));

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is clipped by a collapsed box of the component it is slotted into", async () => {
    const { page, target, root } = await component(
      `<div id="body" style="position: absolute; left: 100px; top: 100px; width: 300px; height: 0; overflow: hidden"><slot></slot></div>`,
      `<button data-target>Reset the workspace</button>`,
    );
    expect(target.assignedSlot).toBeTruthy();

    expect(hiddenBy(target, page.document)).toBe("clipped");

    const body = root.querySelector<HTMLElement>("#body");
    if (!body) throw new Error("The component has no body.");
    body.style.height = "100px";
    expect(hiddenBy(target, page.document)).toBeUndefined();
  });
});

describe("an element in an iframe", () => {
  /** A page with an editor in an iframe at 200, 100, 300 by 200, and the button in it. */
  async function framed(
    inner: string,
    outer = "",
    css = "",
  ): Promise<{ page: Page; target: Element; frame: HTMLIFrameElement }> {
    const page = await open({
      html: html(
        flush + css,
        `<iframe srcdoc="<body style='margin: 0'>${inner}</body>" style="position: absolute; left: 200px; top: 100px; width: 300px; height: 200px; border: 5px solid"></iframe>${outer}`,
      ),
    });
    const frame = page.document.querySelector("iframe");
    await expect.poll(() => frame?.contentDocument?.querySelector("[data-target]")).toBeTruthy();
    if (!frame) throw new Error("The page has no iframe.");
    return { page, target: targetIn(page.document), frame };
  }
  const inside = `<button data-target style='position: absolute; left: 30px; top: 20px; width: 80px; height: 30px'>Insert</button>`;

  it("is seen in its frame", async () => {
    const { page, target } = await framed(inside);

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is covered by a dialog of the page over its frame", async () => {
    const { page, target } = await framed(inside, dialog, dialogCss);

    setDialog(page, true);

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("is covered by something over it inside its frame", async () => {
    const { page, target } = await framed(
      `${inside}<div style='position: fixed; left: 0; top: 0; width: 300px; height: 200px; background: white'>Loading</div>`,
    );

    expect(hiddenBy(target, page.document)).toBe("covered");
  });

  it("is scrolled away once its frame's own window is scrolled past it", async () => {
    const { page, target, frame } = await framed(`${inside}<div style='height: 2000px'></div>`);
    expect(hiddenBy(target, page.document)).toBeUndefined();

    frame.contentWindow?.scrollTo(0, 500);

    expect(hiddenBy(target, page.document)).toBe("scrolled");
  });

  it("is tried where it is in its frame, not where those pixels are in the page", async () => {
    // A dot over its middle, so that its quarters are tried too. At the
    // page's pixels for each of them, 205 across and 105 down from where
    // they are in the frame, the frame has something else.
    const { page, target, frame } = await framed(
      `${inside}<div id='dot' style='position: absolute; left: 65px; top: 30px; width: 10px; height: 10px; background: red'>!</div><div id='other' style='position: absolute; left: 200px; top: 100px; width: 100px; height: 100px; background: white'>Other</div>`,
    );
    const within = frame.contentDocument;
    if (!within) throw new Error("The frame has no document.");
    await atPoint(within, 70, 35, within.querySelector("#dot"));
    for (const [x, y] of [
      [255, 132.5],
      [275, 140],
      [295, 147.5],
    ] as const) {
      expect(within.elementFromPoint(x, y)).toBe(within.querySelector("#other"));
    }

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is seen by the part of it in its frame's window, where it is taller than its frame", async () => {
    // It takes no clicks, so the boxes around it are read. Tried anywhere
    // below its frame's edge, it would be under the page.
    const { page, target, frame } = await framed(
      `<div data-target style='height: 2000px; pointer-events: none'>Terms of service</div>`,
    );
    frame.style.height = "100px";

    expect(hiddenBy(target, page.document)).toBeUndefined();
  });

  it("is scrolled away where the only part of it that isn't clipped is out of its frame's window", async () => {
    const { page, target } = await framed(
      `<div style='position: absolute; left: 0; top: 250px; width: 300px; height: 300px; overflow: hidden'><div data-target style='position: relative; top: -200px; height: 400px; pointer-events: none'>Notes</div></div>`,
    );
    expect(target.getBoundingClientRect().top).toBe(50);

    expect(hiddenBy(target, page.document)).toBe("scrolled");
  });

  it("is scrolled away with its frame, in a box of the page that scrolls", async () => {
    const page = await open({
      html: html(
        flush,
        `<div id="pane" style="position: absolute; left: 100px; top: 100px; width: 400px; height: 300px; overflow: auto"><iframe srcdoc="<body style='margin: 0'>${inside}</body>" style="display: block; width: 300px; height: 200px; border: 0"></iframe><div style="height: 2000px"></div></div>`,
      ),
    });
    await expect
      .poll(() =>
        page.document.querySelector("iframe")?.contentDocument?.querySelector("[data-target]"),
      )
      .toBeTruthy();
    const target = targetIn(page.document);
    expect(hiddenBy(target, page.document)).toBeUndefined();

    the(page, "#pane").scrollTop = 600;

    expect(hiddenBy(target, page.document)).toBe("scrolled");
  });
});
