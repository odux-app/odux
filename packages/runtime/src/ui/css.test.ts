import { captureFingerprint } from "@odux/engine-web";
import type { Flow, Step } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished } from "vitest";
import {
  beaconOn,
  button,
  drawn,
  flowOf,
  openApp,
  playOn,
  theTooltip,
  tooltipOn,
  welcome,
} from "../../test/guide.ts";
import { look, settle } from "../../test/page.ts";
import { reported } from "../../test/step.ts";
import { addInline, served } from "../../test/strict.ts";
import { keptTo, namesAFile } from "./css.ts";

// The author's own CSS. An app's pop-ups carry a soft shadow and sit 300
// pixels wide, its titles are spaced out and its buttons are pills. A theme
// gives the app's colours, font and corners, and the rest is CSS its author
// writes once. Each test draws a flow that carries some, and reads what the
// browser made of it.

/** A flow with CSS of its author's own. What a flow holds for it is read as it comes. */
const withCss = (flow: Flow, css: unknown, theme: object = {}): Flow =>
  ({ ...flow, theme: { ...theme, css } }) as Flow;

/** A flow that plays beside the guide, as a hotspot and a banner do. */
const beside = (id: string, steps: readonly Step[]): Flow => ({
  ...flowOf(id, steps),
  schemaVersion: 3,
  plays: "alongside",
});

const news: Step = { type: "banner", id: "news", body: "Invoices export to CSV." };

const stylesOf = (element: Element, pseudo?: string) => {
  const view = element.ownerDocument.defaultView;
  if (!view) throw new Error("The element's document has no window.");
  return view.getComputedStyle(element, pseudo);
};

/** Something the guide has drawn, by a selector in the host's root, or a failed test. */
function part(root: ShadowRoot, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Nothing drawn matches ${selector}.`);
  return found;
}

/** A stylesheet the root adopted for an author's CSS: one with a rule kept to a mark. */
const isAuthors = (sheet: CSSStyleSheet) =>
  Array.from(sheet.cssRules).some((rule) => rule.cssText.includes("data-css"));

/** Every rule of the stylesheets the root adopted for an author's CSS, as the browser writes them. */
const adoptedCss = (root: ShadowRoot) =>
  root.adoptedStyleSheets
    .filter(isAuthors)
    .flatMap((sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText))
    .join("\n");

/** The mark on what a flow with CSS drew. */
const scope = ':where([data-css="1"], [data-css="1"] *)';

describe("a rule kept to what its flow draws", () => {
  it.each([
    { case: "one class", from: ".tooltip", to: `.tooltip${scope}` },
    {
      case: "the element it styles, not the ones before it",
      from: ".tooltip > .title",
      to: `.tooltip > .title${scope}`,
    },
    {
      case: "each selector of a list",
      from: ".tooltip .title, .modal > .sheet",
      to: `.tooltip .title${scope}, .modal > .sheet${scope}`,
    },
    { case: "a state", from: ".next:hover", to: `.next:hover${scope}` },
    {
      case: "a pseudo-element, which nothing can follow",
      from: ".next::before",
      to: `.next${scope}::before`,
    },
    {
      case: "a pseudo-element of anything inside",
      from: ".tooltip ::selection",
      to: `.tooltip ${scope}::selection`,
    },
    {
      case: "a comma inside brackets",
      from: ":is(.title, .body) b",
      to: `:is(.title, .body) b${scope}`,
    },
    { case: "a comma inside a string", from: '[title="a, b"]', to: `[title="a, b"]${scope}` },
    {
      case: "a quote inside a string",
      from: '[title="a\\", b"], i',
      to: `[title="a\\", b"]${scope}, i${scope}`,
    },
    { case: "a comma that is part of a name", from: ".a\\,b", to: `.a\\,b${scope}` },
    {
      case: "two colons inside brackets",
      from: ":not(.a::before)",
      to: `:not(.a::before)${scope}`,
    },
  ])("is $case", ({ from, to }) => {
    expect(keptTo(from, "1")).toBe(to);
  });
});

describe("a value that names a file to load", () => {
  it.each([
    'url("https://files.odux.invalid/a.png")',
    "url(a.png)",
    "URL(a.png)",
    'red url("a.png") no-repeat',
    // As each browser writes back `image-set("a.png" 1x)`.
    'image-set(url("a.png") 1x)',
    '-webkit-cross-fade(url("a.png"), url("b.png"), 0.5)',
    "var(--icon, url(a.png))",
    // In no browser yet.
    'src("a.png")',
    'image("a.png")',
  ])("is %s", (value) => {
    expect(namesAFile(value)).toBe(true);
  });

  it.each([
    "none",
    "rgb(255, 0, 0)",
    "linear-gradient(rgb(255, 0, 0), rgb(0, 0, 255))",
    '"→"',
    '"url"',
    "var(--icon)",
    "Theirs, serif",
    "0px 8px 24px 0px rgba(15, 23, 42, 0.35)",
    "-moz-element(#toolbar)",
  ])("is not %s", (value) => {
    expect(namesAFile(value)).toBe(false);
  });
});

describe("a flow with CSS of its author's own", () => {
  const css = `
    .tooltip { box-shadow: rgba(15, 23, 42, 0.35) 0px 8px 24px 0px; width: 300px; }
    .tooltip > .title { letter-spacing: 1px; }
    .next { border-radius: 999px; }
    .next::before { content: "→"; }
    .next:after { content: "!"; }
  `;

  it("has its tooltip restyled by it: a shadow, a width, its title and its button", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "export", { title: "Export" });
    const { root } = playOn(page, [withCss(flowOf("tour", [step, welcome]), css)]);
    await reported(page);
    const tooltip = theTooltip(root);

    expect(stylesOf(tooltip).boxShadow).toBe("rgba(15, 23, 42, 0.35) 0px 8px 24px 0px");
    expect(tooltip.getBoundingClientRect().width).toBe(300);
    expect(stylesOf(part(root, ".tooltip > .title")).letterSpacing).toBe("1px");
    expect(stylesOf(button(root, "next")).borderTopLeftRadius).toBe("999px");
    expect(stylesOf(button(root, "next"), "::before").content).toBe('"→"');
    expect(stylesOf(button(root, "next"), "::after").content).toBe('"!"');
    // Every rule it kept is kept to this flow's elements.
    expect(adoptedCss(root).split("\n")).toHaveLength(5);
    expect(
      adoptedCss(root)
        .split("\n")
        .every((rule) => rule.includes('[data-css="1"]')),
    ).toBe(true);
  });

  it("wins over odux's own rule for the same element, where odux's styles come later too", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "export");
    const own = playOn(page, [flowOf("plain", [step])]);
    await reported(page);
    const plain = stylesOf(theTooltip(own.root)).backgroundColor;
    own.player.stop();

    // The modal's styles are adopted when the modal is first drawn, which is
    // after this flow's CSS.
    const fresh = await openApp();
    const { root } = playOn(fresh, [
      withCss(
        flowOf("tour", [tooltipOn(fresh, "export"), welcome]),
        ".tooltip { background-color: rgb(1, 2, 3); } .modal > .sheet { background-color: rgb(4, 5, 6); }",
      ),
    ]);
    await reported(fresh);
    expect(plain).toBe("rgb(255, 255, 255)");
    expect(stylesOf(theTooltip(root)).backgroundColor).toBe("rgb(1, 2, 3)");
    button(root, "next").click();
    expect(stylesOf(part(root, ".modal > .sheet")).backgroundColor).toBe("rgb(4, 5, 6)");
  });

  it("overrides the theme where both set the same thing, and leaves the rest of the theme as given", async () => {
    const page = await openApp();
    const theme = { colors: { accent: "#16a34a", ink: "#451a03" } };
    const { root } = playOn(page, [
      withCss(
        flowOf("tour", [tooltipOn(page, "export")]),
        ".next { background-color: rgb(255, 0, 0); }",
        theme,
      ),
    ]);
    await reported(page);

    expect(stylesOf(button(root, "next")).backgroundColor).toBe("rgb(255, 0, 0)");
    expect(stylesOf(theTooltip(root)).color).toBe("rgb(69, 26, 3)");
  });

  it("has everything it draws restyled: a modal, a banner, a beacon and the hint it opens", async () => {
    const page = await openApp();
    const outlined = ".sheet, .banner, .beacon, .hint { outline: rgb(255, 0, 0) dashed 3px; }";
    const { root } = playOn(page, [
      withCss(flowOf("tour", [welcome]), outlined),
      withCss(beside("news", [news]), outlined),
      withCss(beside("hotspot", [beaconOn(page, "invite")]), outlined),
    ]);
    await reported(page);
    button(root, "beacon").click();

    for (const selector of [".modal > .sheet", ".banner", ".beacon", ".hint"]) {
      expect(stylesOf(part(root, selector)).outlineStyle, selector).toBe("dashed");
    }
    // Three flows with the same CSS: the root adopted it once.
    expect(root.adoptedStyleSheets.filter(isAuthors)).toHaveLength(1);
  });

  it("is read at the width its rules ask for", async () => {
    const page = await openApp();
    const { root } = playOn(page, [
      withCss(
        flowOf("tour", [tooltipOn(page, "export")]),
        `@media (min-width: 1px) { .tooltip { letter-spacing: 2px; } }
         @media (max-width: 1px) { .tooltip { letter-spacing: 9px; } }
         @supports (display: grid) { .tooltip > .body { letter-spacing: 3px; } }`,
      ),
    ]);
    await reported(page);

    expect(stylesOf(theTooltip(root)).letterSpacing).toBe("2px");
    expect(stylesOf(part(root, ".tooltip > .body")).letterSpacing).toBe("3px");
  });
});

describe("flows with CSS of their own", () => {
  it("are each drawn with their own while both are on the page, and one with none in odux's", async () => {
    const page = await openApp();
    const { root } = playOn(page, [
      withCss(
        flowOf("tour", [tooltipOn(page, "export")]),
        ".bubble, .banner, .beacon, * { outline: rgb(255, 0, 0) solid 3px; } @media (min-width: 1px) { * { word-spacing: 7px; } }",
      ),
      withCss(beside("news", [news]), ".banner, .tooltip { letter-spacing: 2px; }"),
      beside("hotspot", [beaconOn(page, "invite")]),
    ]);
    await reported(page);

    expect(drawn(root).sort()).toEqual(["banners", "beacon", "tooltip"]);
    expect(stylesOf(theTooltip(root)).outlineStyle).toBe("solid");
    expect(stylesOf(theTooltip(root)).letterSpacing).toBe("normal");
    expect(stylesOf(theTooltip(root)).wordSpacing).toBe("7px");
    expect(stylesOf(part(root, ".banner")).outlineStyle).toBe("none");
    expect(stylesOf(part(root, ".banner")).wordSpacing).toBe("0px");
    expect(stylesOf(part(root, ".banner")).letterSpacing).toBe("2px");
    expect(stylesOf(part(root, ".beacon")).outlineStyle).toBe("none");
    expect(stylesOf(part(root, ".beacon > .dot")).outlineStyle).toBe("none");
  });

  it("leave nothing of theirs behind: the next flow the host plays is drawn in odux's own", async () => {
    const page = await openApp();
    const plain = playOn(page, [flowOf("plain", [welcome])]);
    const before = look(part(plain.root, ".modal > .sheet"));
    button(plain.root, "next").click();
    plain.player.stop();

    const first = playOn(page, [
      withCss(
        flowOf("first", [{ ...welcome, id: "styled" }]),
        ".sheet, * { outline: rgb(255, 0, 0) solid 3px; }",
      ),
    ]);
    expect(stylesOf(part(first.root, ".modal > .sheet")).outlineStyle).toBe("solid");
    button(first.root, "next").click();
    first.player.stop();

    const { root } = playOn(page, [flowOf("second", [{ ...welcome, id: "again" }])]);
    expect(root).toBe(first.root);
    expect(look(part(root, ".modal > .sheet"))).toEqual(before);
  });
});

describe("the author's CSS never styles anything outside what its flow draws", () => {
  it("leaves the page, and the host odux adds to it, as they were", async () => {
    const page = await openApp();
    const heading = page.document.querySelector("#heading");
    const host = () => page.document.querySelector("odux-root");
    if (!heading) throw new Error("The page has no heading.");

    const plain = playOn(page, [flowOf("plain", [tooltipOn(page, "export")])]);
    await reported(page);
    const before = {
      heading: look(heading),
      body: look(page.document.body),
      html: look(page.document.documentElement),
      host: look(host() ?? heading),
    };
    plain.player.stop();

    const { root } = playOn(page, [
      withCss(
        flowOf("tour", [tooltipOn(page, "export")]),
        `:host { outline: red solid 5px !important; display: block !important; width: 50px !important; }
         :host(odux-root), :root, html, body, h1, #heading, * { outline: red solid 5px !important; color: red !important; }
         .tooltip { letter-spacing: 4px; }`,
      ),
    ]);
    await reported(page);

    expect(stylesOf(theTooltip(root)).letterSpacing).toBe("4px");
    expect(stylesOf(theTooltip(root)).outlineStyle).toBe("solid");
    expect(look(heading)).toEqual(before.heading);
    expect(look(page.document.body)).toEqual(before.body);
    expect(look(page.document.documentElement)).toEqual(before.html);
    expect(look(host() ?? heading)).toEqual(before.host);
  });
});

describe("the author's CSS loads nothing", () => {
  /** A host no test may reach: anything asked of it would show in what the page loaded. */
  const elsewhere = "https://files.odux.invalid";

  it("leaves out each declaration and rule that names a file, and keeps the rest", async () => {
    const page = await openApp();
    const { root } = playOn(page, [
      withCss(
        flowOf("tour", [tooltipOn(page, "export", { title: "Export" })]),
        `@import url("${elsewhere}/imported.css");
         @font-face { font-family: Theirs; src: url("${elsewhere}/font.woff2"); }
         @keyframes spin { to { rotate: 1turn; } }
         @property --angle { syntax: "<angle>"; inherits: false; initial-value: 0deg; }
         .tooltip {
           letter-spacing: 5px;
           background-image: url("${elsewhere}/background.png");
           --icon: url("${elsewhere}/icon.svg");
           border-image: var(--icon) 30;
           cursor: url("${elsewhere}/cursor.cur"), pointer;
           list-style-image: image-set("${elsewhere}/list.png" 1x);
           mask-image: url(${elsewhere}/mask.svg);
           font-family: Theirs, serif;
           animation: spin 1s infinite;
         }
         .tooltip > .title::before { content: url("${elsewhere}/before.png"); }
         @media (min-width: 1px) { .tooltip > .body { background: url("${elsewhere}/media.png") red; word-spacing: 6px; } }`,
      ),
    ]);
    await reported(page);
    await settle();
    const tooltip = theTooltip(root);

    // What names no file is as written.
    expect(stylesOf(tooltip).letterSpacing).toBe("5px");
    expect(stylesOf(part(root, ".tooltip > .body")).wordSpacing).toBe("6px");
    expect(stylesOf(part(root, ".tooltip > .body")).backgroundColor).toBe("rgb(255, 0, 0)");

    // What names one is gone, from the stylesheet and so from the element.
    const kept = adoptedCss(root);
    expect(kept).not.toMatch(/url\(|image-set\(|odux\.invalid/);
    expect(kept).not.toMatch(/@import|@font-face|@keyframes|@property/);
    expect(stylesOf(tooltip).backgroundImage).toBe("none");
    expect(stylesOf(tooltip).getPropertyValue("--icon")).toBe("");
    expect(stylesOf(part(root, ".tooltip > .body")).backgroundImage).toBe("none");
    expect(stylesOf(part(root, ".tooltip > .title"), "::before").content).toBe("none");

    // And the page asked that host for nothing.
    const asked = page.window.performance.getEntriesByType("resource").map((entry) => entry.name);
    expect(asked.filter((address) => address.includes("odux.invalid"))).toEqual([]);
  });
});

describe("CSS with a mistake in it", () => {
  it.each([
    { case: "that is no CSS at all", css: "make the tooltip wider, please" },
    {
      case: "with a value that isn't one",
      css: ".tooltip { letter-spacing: wide; width: 300 pixels; }",
    },
    { case: "with a brace too many", css: ".tooltip {{ letter-spacing: 9px; }" },
    { case: "with a selector that isn't one", css: ".tooltip >> > { letter-spacing: 9px; }" },
    {
      case: "with a query that never closes",
      css: "@media (min-width { .tooltip { letter-spacing: 9px; } }",
    },
  ])("$case leaves the guide looking as it would with none", async ({ css }) => {
    const page = await openApp();
    const plain = playOn(page, [flowOf("plain", [tooltipOn(page, "export", { title: "Export" })])]);
    await reported(page);
    const before = [look(theTooltip(plain.root)), look(part(plain.root, ".tooltip > .title"))];
    plain.player.stop();

    const { root, player } = playOn(page, [
      withCss(flowOf("tour", [tooltipOn(page, "export", { title: "Export" })]), css),
    ]);
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect([look(theTooltip(root)), look(part(root, ".tooltip > .title"))]).toEqual(before);
  });

  it("keeps the rules around the one with the mistake", async () => {
    const page = await openApp();
    const { root } = playOn(page, [
      withCss(
        flowOf("tour", [tooltipOn(page, "export", { title: "Export" })]),
        ".tooltip { letter-spacing: 2px; } .tooltip >> > { letter-spacing: 9px; } .tooltip > .title { letter-spacing: 3px; }",
      ),
    ]);
    await reported(page);

    expect(stylesOf(theTooltip(root)).letterSpacing).toBe("2px");
    expect(stylesOf(part(root, ".tooltip > .title")).letterSpacing).toBe("3px");
  });

  it.each([
    { case: "a number", css: 42 },
    { case: "a list of rules", css: [".tooltip { letter-spacing: 9px; }"] },
    { case: "nothing but spaces", css: "  \n " },
    {
      case: "longer than 20,000 characters",
      css: `.tooltip { letter-spacing: 9px; }${" ".repeat(20_000)}`,
    },
  ])("that is $case is no CSS, and the flow is played", async ({ css }) => {
    const page = await openApp();
    const { root, player } = playOn(page, [
      withCss(flowOf("tour", [tooltipOn(page, "export")]), css),
    ]);
    await reported(page);

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(stylesOf(theTooltip(root)).letterSpacing).toBe("normal");
    expect(theTooltip(root).dataset.css).toBeUndefined();
    expect(adoptedCss(root)).toBe("");
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("draws a flow with its author's CSS, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const target = page.document.querySelector("#text");
    if (!target) throw new Error("The page has no text.");
    const flow = flowOf("tour", [
      { type: "tooltip", id: "text", body: "A step.", target: captureFingerprint(target) },
      welcome,
    ]);
    const css = `
      .tooltip { box-shadow: rgba(15, 23, 42, 0.35) 0px 8px 24px 0px; background-image: url("https://files.odux.invalid/a.png"); }
      .sheet { letter-spacing: 1px; }
      .banner { letter-spacing: 2px; }`;
    const player = test.play([withCss(flow, css), withCss(beside("news", [news]), css)], {
      store: null,
      ended: null,
    });
    onTestFinished(() => {
      player.stop();
    });
    const { root } = test.host;

    expect(stylesOf(theTooltip(root)).boxShadow).toBe("rgba(15, 23, 42, 0.35) 0px 8px 24px 0px");
    expect(stylesOf(theTooltip(root)).backgroundImage).toBe("none");
    expect(stylesOf(part(root, ".banner")).letterSpacing).toBe("2px");
    part(root, ".tooltip .next").click();
    expect(stylesOf(part(root, ".modal > .sheet")).letterSpacing).toBe("1px");

    // All the browser has to report is what this test adds now.
    const { added } = await addInline(page, test);
    const others = test.refused.filter(({ on }) => on === null || !added.includes(on));
    expect(others.map(({ what }) => what)).toEqual([]);
  });
});
