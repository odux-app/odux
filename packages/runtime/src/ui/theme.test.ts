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
import { hostile } from "../../test/hostile.ts";
import { html, look, open } from "../../test/page.ts";
import { nextFrame, reported, targetIn } from "../../test/step.ts";
import { addInline, served } from "../../test/strict.ts";
import { mountHost } from "./host.ts";
import { lookOf } from "./theme.ts";
import { showTooltip } from "../steps/tooltip.ts";

// A flow's own look. A customer's app is dark, set in Inter, with corners
// that are nearly square, and a guide in odux's own look, white with a
// violet button and round corners, reads there as somebody else's pop-up. So
// its flows carry the app's look, and each test draws one and reads the
// colours, font and corners the browser gave it.

/** The app's look: every colour, a font and every corner a theme can give. */
const dark = {
  colors: {
    background: "#0f172a",
    surface: "#1e293b",
    border: "#334155",
    ink: "#f8fafc",
    inkMuted: "#cbd5e1",
    accent: "#16a34a",
    accentHover: "#15803d",
    accentSoft: "#052e16",
    onAccent: "#fefce8",
    focus: "#4ade80",
    scrim: "#0f172a99",
  },
  font: "Inter",
  corners: { small: 2, medium: 4, large: 8 },
};

/** Those colours as a browser reports them. */
const shown = {
  background: "rgb(15, 23, 42)",
  surface: "rgb(30, 41, 59)",
  border: "rgb(51, 65, 85)",
  ink: "rgb(248, 250, 252)",
  inkMuted: "rgb(203, 213, 225)",
  accent: "rgb(22, 163, 74)",
  accentHover: "rgb(21, 128, 61)",
  accentSoft: "rgb(5, 46, 22)",
  onAccent: "rgb(254, 252, 232)",
  focus: "rgb(74, 222, 128)",
  scrim: "rgba(15, 23, 42, 0.6)",
};

/** odux's own, the design system's, as a browser reports them. */
const own = {
  background: "rgb(255, 255, 255)",
  border: "rgb(217, 220, 227)",
  ink: "rgb(11, 15, 26)",
  inkMuted: "rgb(75, 85, 99)",
  accent: "rgb(124, 77, 255)",
  accentSoft: "rgb(239, 234, 255)",
  onAccent: "rgb(255, 255, 255)",
  scrim: "rgba(11, 15, 26, 0.5)",
};

/** A flow in a look. What a flow holds for one is read as it comes, whatever it is. */
const inLook = (flow: Flow, theme: unknown): Flow => ({ ...flow, theme }) as Flow;

/** A flow that plays beside the guide, as a hotspot and a banner do. */
const beside = (id: string, steps: readonly Step[]): Flow => ({
  ...flowOf(id, steps),
  schemaVersion: 3,
  plays: "alongside",
});

const stylesOf = (element: Element) => {
  const view = element.ownerDocument.defaultView;
  if (!view) throw new Error("The element's document has no window.");
  return view.getComputedStyle(element);
};

/** Something the guide has drawn, by a selector in the host's root, or a failed test. */
function part(root: ShadowRoot, selector: string): HTMLElement {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`Nothing drawn matches ${selector}.`);
  return found;
}

/** The value an element has for one of odux's custom properties. */
const token = (element: Element, name: string) =>
  stylesOf(element).getPropertyValue(`--odux-${name}`).trim();

describe("what a theme sets", () => {
  it("is nothing for a flow with no theme", () => {
    expect(lookOf(undefined)).toEqual([]);
    expect(lookOf({})).toEqual([]);
    expect(lookOf({ colors: {}, corners: {} })).toEqual([]);
  });

  it("is each colour, the font in front of odux's own, and each corner in pixels, by odux's own names for them", () => {
    expect(lookOf(dark)).toEqual([
      ["--odux-bg", "#0f172a"],
      ["--odux-surface", "#1e293b"],
      ["--odux-border", "#334155"],
      ["--odux-ink", "#f8fafc"],
      ["--odux-ink-muted", "#cbd5e1"],
      ["--odux-accent", "#16a34a"],
      ["--odux-accent-hover", "#15803d"],
      ["--odux-accent-soft", "#052e16"],
      ["--odux-on-accent", "#fefce8"],
      ["--odux-focus", "#4ade80"],
      ["--odux-scrim", "#0f172a99"],
      [
        "--odux-font-sans",
        `"Inter", "DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
      ],
      ["--odux-radius-sm", "2px"],
      ["--odux-radius-md", "4px"],
      ["--odux-radius-lg", "8px"],
    ]);
  });

  it.each([
    { case: "a colour in capitals", theme: { colors: { accent: "#16A34A" } }, sets: "#16A34A" },
    { case: "a square corner", theme: { corners: { small: 0 } }, sets: "0px" },
    { case: "the roundest corner", theme: { corners: { small: 32 } }, sets: "32px" },
    { case: "half a pixel", theme: { corners: { small: 2.5 } }, sets: "2.5px" },
    {
      case: "a font name of 64 characters",
      theme: { font: "a".repeat(64) },
      sets: `"${"a".repeat(64)}", "DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
    },
    {
      case: "a font whose name has a space, a digit, a dot, a hyphen and an underscore",
      theme: { font: "Source Sans 3.0-Web_v2" },
      sets: `"Source Sans 3.0-Web_v2", "DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
    },
  ])("takes $case", ({ theme, sets }) => {
    expect(lookOf(theme).map(([, value]) => value)).toEqual([sets]);
  });

  // Each is something a flow could hold if nothing had checked it: a value
  // a browser would read as CSS, or one of another kind.
  it.each([
    { case: "a colour by its name", theme: { colors: { accent: "green" } } },
    { case: "a colour of three digits", theme: { colors: { accent: "#0a0" } } },
    { case: "a colour of seven digits", theme: { colors: { accent: "#16a34a9" } } },
    { case: "a colour as a function", theme: { colors: { accent: "rgb(22, 163, 74)" } } },
    { case: "a custom property of the page's", theme: { colors: { accent: "var(--brand)" } } },
    {
      case: "a file to load",
      theme: { colors: { background: "url(https://example.com/seen.png)" } },
    },
    {
      case: "a colour with more after it",
      theme: { colors: { accent: "#16a34a; background: red" } },
    },
    { case: "a colour on a second line", theme: { colors: { accent: "#16a34a\n#000000" } } },
    { case: "a colour with a line break after it", theme: { colors: { accent: "#16a34a\n" } } },
    { case: "a colour after another word", theme: { colors: { border: "solid #16a34a" } } },
    { case: "a colour that is a number", theme: { colors: { accent: 0x16a34a } } },
    { case: "a colour that is a list", theme: { colors: { accent: ["#16a34a"] } } },
    { case: "colours that are a list", theme: { colors: ["#16a34a"] } },
    { case: "colours that are text", theme: { colors: "#16a34a" } },
    {
      case: "a colour the design system has and a theme doesn't",
      theme: { colors: { link: "#16a34a" } },
    },
    { case: "a list of fonts", theme: { font: "Inter, sans-serif" } },
    { case: "a font in quotes", theme: { font: '"Inter"' } },
    { case: "a font that closes its quote", theme: { font: 'Inter", fantasy, "' } },
    { case: "a font with a rule after it", theme: { font: "Inter; } * { display: none" } },
    { case: "a font that escapes", theme: { font: "Inter\\" } },
    { case: "a font with no name", theme: { font: "" } },
    { case: "a font that starts with a space", theme: { font: " Inter" } },
    { case: "a font with a line break after it", theme: { font: "Inter\n" } },
    { case: "a font name of 65 characters", theme: { font: "a".repeat(65) } },
    { case: "a font that is a list", theme: { font: ["Inter"] } },
    { case: "a corner below zero", theme: { corners: { small: -1 } } },
    { case: "a corner rounder than 32", theme: { corners: { large: 33 } } },
    { case: "a corner with its unit", theme: { corners: { medium: "4px" } } },
    { case: "a corner that is no number", theme: { corners: { medium: Number.NaN } } },
    { case: "a corner without end", theme: { corners: { medium: Number.POSITIVE_INFINITY } } },
    { case: "a beacon's roundness", theme: { corners: { full: 0 } } },
    { case: "corners that are one number", theme: { corners: 4 } },
    { case: "a theme that is a name", theme: "dark" },
    { case: "a theme that is a list", theme: [dark] },
    { case: "a theme that is nothing", theme: null },
  ])("takes nothing from $case", ({ theme }) => {
    expect(lookOf(theme)).toEqual([]);
  });

  it("takes a part of a theme where another part is nothing", () => {
    expect(lookOf({ colors: null, font: null, corners: null })).toEqual([]);
    expect(lookOf({ colors: null, font: "Inter", corners: { small: 2 } })).toEqual([
      [
        "--odux-font-sans",
        `"Inter", "DM Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`,
      ],
      ["--odux-radius-sm", "2px"],
    ]);
    expect(lookOf({ colors: { accent: "#16a34a" }, corners: null })).toEqual([
      ["--odux-accent", "#16a34a"],
    ]);
  });

  it("takes the usable values of a theme and leaves the others out, each by itself", () => {
    const mixed = {
      colors: { background: "#0f172a", ink: "white", accent: "#16a34a", scrim: "rgba(0,0,0,.5)" },
      font: "Inter, sans-serif",
      corners: { small: 2, medium: "4", large: 80 },
      shadow: "none",
    };
    expect(lookOf(mixed)).toEqual([
      ["--odux-bg", "#0f172a"],
      ["--odux-accent", "#16a34a"],
      ["--odux-radius-sm", "2px"],
    ]);
  });
});

describe("a flow with a theme", () => {
  it("has its tooltip drawn in it: the box, its words, its buttons and its corners", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "export", { title: "Export" });
    const { root } = playOn(page, [inLook(flowOf("tour", [step, welcome]), dark)]);
    await reported(page);
    const tooltip = theTooltip(root);
    const styles = stylesOf(tooltip);

    expect(styles.backgroundColor).toBe(shown.background);
    expect(styles.color).toBe(shown.ink);
    expect(styles.borderTopColor).toBe(shown.border);
    expect(styles.borderTopLeftRadius).toBe("2px");
    expect(styles.fontFamily).toMatch(/^"?Inter"?, "?DM Sans"?, system-ui/);
    expect(stylesOf(part(root, ".tooltip > .body")).color).toBe(shown.inkMuted);
    expect(stylesOf(part(root, ".tooltip > .arrow")).backgroundColor).toBe(shown.background);

    const next = stylesOf(button(root, "next"));
    expect(next.backgroundColor).toBe(shown.accent);
    expect(next.color).toBe(shown.onAccent);
    expect(next.borderTopLeftRadius).toBe("4px");
    expect(next.fontFamily).toMatch(/^"?Inter"?, /);
    const close = stylesOf(button(root, "close"));
    expect(close.color).toBe(shown.inkMuted);
    expect(close.borderTopLeftRadius).toBe("2px");

    // What shows only under the pointer and on keyboard focus reads these.
    expect(token(button(root, "next"), "accent-hover")).toBe("#15803d");
    expect(token(button(root, "close"), "surface")).toBe("#1e293b");
    expect(token(button(root, "next"), "focus")).toBe("#4ade80");
  });

  it("has its modal drawn in it: the sheet, its words, its corners and what dims the page", async () => {
    const page = await openApp();
    const { root } = playOn(page, [inLook(flowOf("tour", [welcome]), dark)]);

    expect(stylesOf(part(root, ".modal")).backgroundColor).toBe(shown.scrim);
    const sheet = stylesOf(part(root, ".modal > .sheet"));
    expect(sheet.backgroundColor).toBe(shown.background);
    expect(sheet.borderTopColor).toBe(shown.border);
    expect(sheet.borderTopLeftRadius).toBe("8px");
    expect(stylesOf(part(root, ".modal .title")).color).toBe(shown.ink);
    expect(stylesOf(part(root, ".modal .title")).fontFamily).toMatch(/^"?Inter"?, /);
    expect(stylesOf(part(root, ".modal .body")).color).toBe(shown.inkMuted);
    expect(stylesOf(button(root, "next")).backgroundColor).toBe(shown.accent);
    expect(stylesOf(button(root, "close")).color).toBe(shown.inkMuted);
  });

  it("has its beacon drawn in it, and the hint the beacon opens: two elements of the host", async () => {
    const page = await openApp();
    const { root } = playOn(page, [inLook(flowOf("tour", [beaconOn(page, "export")]), dark)]);
    await reported(page);

    expect(stylesOf(part(root, ".beacon > .dot")).backgroundColor).toBe(shown.accent);
    expect(stylesOf(part(root, ".beacon > .dot")).borderTopColor).toBe(shown.background);
    expect(stylesOf(part(root, ".beacon > .pulse")).backgroundColor).toBe(shown.accent);
    // A theme's corners don't reach a beacon, which is round.
    expect(stylesOf(part(root, ".beacon > .dot")).borderTopLeftRadius).toBe("999px");

    button(root, "beacon").click();
    await nextFrame(page);
    expect(drawn(root)).toEqual(["beacon", "hint"]);
    const hint = stylesOf(part(root, ".hint"));
    expect(hint.backgroundColor).toBe(shown.background);
    expect(hint.color).toBe(shown.ink);
    expect(hint.borderTopLeftRadius).toBe("2px");
    expect(stylesOf(button(root, "next")).backgroundColor).toBe(shown.accent);
  });

  it("has its banner drawn in it: its tinted ground, with the theme's ink on it", async () => {
    const page = await openApp();
    const banner: Step = {
      type: "banner",
      id: "news",
      title: "New",
      body: "Invoices export to CSV.",
    };
    const { root } = playOn(page, [inLook(beside("news", [banner]), dark)]);

    const styles = stylesOf(part(root, ".banner"));
    expect(styles.backgroundColor).toBe(shown.accentSoft);
    expect(styles.color).toBe(shown.ink);
    expect(styles.borderBottomColor).toBe(shown.border);
    expect(styles.fontFamily).toMatch(/^"?Inter"?, /);
    expect(stylesOf(button(root, "close")).color).toBe(shown.inkMuted);
  });

  it("has every step drawn in it, from the first to the last", async () => {
    const page = await openApp();
    const flow = flowOf("tour", [welcome, tooltipOn(page, "export"), beaconOn(page, "invite")]);
    const { root } = playOn(page, [inLook(flow, dark)]);

    expect(stylesOf(part(root, ".modal > .sheet")).backgroundColor).toBe(shown.background);
    button(root, "next").click();
    await reported(page);
    expect(stylesOf(theTooltip(root)).backgroundColor).toBe(shown.background);
    button(root, "next").click();
    await reported(page);
    expect(stylesOf(part(root, ".beacon > .dot")).backgroundColor).toBe(shown.accent);
  });

  it("keeps odux's own for what its theme leaves out", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "export", { title: "Export" });
    const brand = { colors: { accent: "#16a34a" } };
    const { root } = playOn(page, [inLook(flowOf("tour", [step, welcome]), brand)]);
    await reported(page);
    const styles = stylesOf(theTooltip(root));

    expect(stylesOf(button(root, "next")).backgroundColor).toBe(shown.accent);
    expect(stylesOf(button(root, "next")).color).toBe(own.onAccent);
    expect(styles.backgroundColor).toBe(own.background);
    expect(styles.color).toBe(own.ink);
    expect(styles.borderTopLeftRadius).toBe("6px");
    expect(styles.fontFamily).toMatch(/^"?DM Sans"?, /);
  });

  // A theme the API never checked, or one a later version of the schema
  // describes. The guide is the user's way through the app either way.
  it("is played with a value that isn't usable drawn as odux's own, and the rest of the theme as given", async () => {
    const page = await openApp();
    const step = tooltipOn(page, "export", { title: "Export" });
    const broken = {
      colors: { background: "url(https://example.com/seen.png)", ink: "#f8fafc", accent: "green" },
      font: "Inter; } * { display: none",
      corners: { small: "0", medium: 4 },
    };
    const { root, player } = playOn(page, [inLook(flowOf("tour", [step, welcome]), broken)]);
    await reported(page);
    const styles = stylesOf(theTooltip(root));

    expect(player.at).toEqual({ flow: "tour", step: "export" });
    expect(styles.color).toBe(shown.ink);
    expect(stylesOf(button(root, "next")).borderTopLeftRadius).toBe("4px");
    expect(styles.backgroundColor).toBe(own.background);
    expect(styles.backgroundImage).toBe("none");
    expect(stylesOf(button(root, "next")).backgroundColor).toBe(own.accent);
    expect(styles.fontFamily).toMatch(/^"?DM Sans"?, /);
    expect(styles.borderTopLeftRadius).toBe("6px");
    // The app's own page is still there to use.
    expect(stylesOf(page.document.body).display).toBe("block");
  });

  it.each(["dark", 7, ["#16a34a"], null])(
    "is played in odux's own look where its theme is %j, no theme at all",
    async (theme) => {
      const page = await openApp();
      const { root, player } = playOn(page, [inLook(flowOf("tour", [welcome]), theme)]);

      expect(player.at).toEqual({ flow: "tour", step: "welcome" });
      expect(stylesOf(part(root, ".modal > .sheet")).backgroundColor).toBe(own.background);
      expect(stylesOf(part(root, ".modal")).backgroundColor).toBe(own.scrim);
    },
  );
});

describe("flows in different looks", () => {
  /** A second look, nothing like the first. */
  const sand = { colors: { accentSoft: "#fef3c7", ink: "#451a03", border: "#d97706" } };
  const news: Step = { type: "banner", id: "news", body: "Invoices export to CSV." };

  it("are each drawn in their own while both are on the page, and one with no theme in odux's", async () => {
    const page = await openApp();
    const { root } = playOn(page, [
      inLook(flowOf("tour", [tooltipOn(page, "export")]), dark),
      inLook(beside("news", [news]), sand),
      beside("hotspot", [beaconOn(page, "invite")]),
    ]);
    await reported(page);

    expect(drawn(root).sort()).toEqual(["banners", "beacon", "tooltip"]);
    expect(stylesOf(theTooltip(root)).backgroundColor).toBe(shown.background);
    expect(stylesOf(theTooltip(root)).color).toBe(shown.ink);
    expect(stylesOf(part(root, ".banner")).backgroundColor).toBe("rgb(254, 243, 199)");
    expect(stylesOf(part(root, ".banner")).color).toBe("rgb(69, 26, 3)");
    expect(stylesOf(part(root, ".banner")).borderBottomColor).toBe("rgb(217, 119, 6)");
    expect(stylesOf(part(root, ".beacon > .dot")).backgroundColor).toBe(own.accent);
    expect(stylesOf(part(root, ".beacon > .dot")).borderTopColor).toBe(own.background);
  });

  it("leave nothing of theirs behind: the next flow the host plays is drawn in odux's own, and the host carries no look", async () => {
    const page = await openApp();
    const first = playOn(page, [inLook(flowOf("first", [welcome]), dark)]);
    expect(stylesOf(part(first.root, ".modal > .sheet")).backgroundColor).toBe(shown.background);
    button(first.root, "next").click();
    expect(first.player.at).toBeUndefined();
    first.player.stop();

    // The same host, as on the next page of an app that loads no page again.
    const { root, player } = playOn(page, [flowOf("second", [{ ...welcome, id: "again" }])]);
    expect(root).toBe(first.root);
    expect(player.at).toEqual({ flow: "second", step: "again" });
    expect(stylesOf(part(root, ".modal > .sheet")).backgroundColor).toBe(own.background);
    expect(stylesOf(part(root, ".modal")).backgroundColor).toBe(own.scrim);
    expect(stylesOf(button(root, "next")).backgroundColor).toBe(own.accent);

    const host = page.document.querySelector("odux-root");
    if (!host) throw new Error("The page has no host.");
    expect(host.getAttribute("style")).toBeNull();
    expect(token(host, "accent")).toBe("#7c4dff");
  });
});

describe("the page's CSS doesn't change a theme", () => {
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

  /** Every custom property a guide is drawn from, by its name after `--odux-`. */
  const tokens = [
    "bg",
    "surface",
    "border",
    "ink",
    "ink-muted",
    "accent",
    "accent-hover",
    "accent-soft",
    "on-accent",
    "focus",
    "scrim",
    "font-sans",
    "radius-sm",
    "radius-md",
    "radius-lg",
    "radius-full",
    "shadow-md",
  ];

  /**
   * How a themed tooltip and each of its parts look on a page with this CSS:
   * every computed property and its size, but not where it is, which is its
   * element's doing. And how the page's own content looks.
   *
   * The custom properties are read by name, not from the browser's list of
   * them. Where a page's rule and the element itself both set one, Firefox
   * lists that one twice and leaves another out, while everything drawn
   * from them reads the right value (seen in Playwright's Firefox on 27 Dec
   * 2026).
   */
  async function appearance(css: string) {
    const page = await open({ html: html(css, content) });
    const host = mountHost(page.document);
    const tooltip = showTooltip(
      host,
      {
        type: "tooltip",
        id: "new-invoice",
        title: "Invoices",
        body: "Start a new invoice from here.",
        placement: "bottom",
        target: captureFingerprint(targetIn(page.document)),
      },
      {
        theme: dark,
        controls: {
          next: { label: "Next", press: () => undefined },
          close: { label: "Close", press: () => undefined },
        },
      },
    );
    onTestFinished(() => {
      tooltip.remove();
    });
    const drawn = theTooltip(host.root);
    return {
      tooltip: [drawn, ...Array.from(drawn.querySelectorAll("*"))].map((each) => {
        const { transform, "drawn at": at, ...listed } = look(each);
        const { offsetWidth, offsetHeight } = each as HTMLElement;
        const rest = Object.entries(listed).filter(([name]) => !name.startsWith("--"));
        return {
          ...Object.fromEntries(rest),
          tokens: tokens.map((name) => token(each, name)),
          at: at !== undefined,
          size: [offsetWidth, offsetHeight],
          moved: transform !== "none",
        };
      }),
      background: stylesOf(drawn).backgroundColor,
      button: stylesOf(button(host.root, "next")).backgroundColor,
      page: Array.from(page.document.querySelectorAll("main, main *"), look),
    };
  }

  const cases = [
    ...hostile,
    {
      case: "custom properties by odux's own names, on the page, on every element and on odux's own, important or not",
      css: `:root { --odux-bg: rgb(255, 0, 0); --odux-accent: rgb(255, 0, 0); }
        * { --odux-ink: rgb(255, 0, 0) !important; --odux-radius-sm: 40px !important; }
        odux-root {
          --odux-bg: rgb(255, 0, 0) !important;
          --odux-accent: rgb(255, 0, 0) !important;
          --odux-font-sans: fantasy !important;
        }
        odux-root * { --odux-bg: rgb(255, 0, 0) !important; }
        .bubble, .tooltip, .next { --odux-bg: rgb(255, 0, 0) !important; background: rgb(255, 0, 0) !important; }
        button { margin: 3px; }`,
    },
  ];

  it.each(cases)("$case", async ({ css }) => {
    const plain = await appearance("");
    const styled = await appearance(css);

    // The CSS does bite: the page's own content looks different with it.
    expect(styled.page).not.toEqual(plain.page);
    expect(styled.tooltip).toEqual(plain.tooltip);
    expect(styled.background).toBe(shown.background);
    expect(styled.button).toBe(shown.accent);
  });
});

describe("under a policy that allows scripts and styles from the page's own origin only", () => {
  it("draws a flow in its theme, and the browser reports no violation", async () => {
    const { page, test } = await served();
    const target = page.document.querySelector("#text");
    if (!target) throw new Error("The page has no text.");
    const flow = flowOf("tour", [
      { type: "tooltip", id: "text", body: "A step.", target: captureFingerprint(target) },
      welcome,
      { type: "beacon", id: "mark", body: "A hint.", target: captureFingerprint(target) },
    ]);
    const news: Step = { type: "banner", id: "news", body: "Invoices export to CSV." };
    const player = test.play([inLook(flow, dark), inLook(beside("news", [news]), dark)], {
      store: null,
      ended: null,
    });
    onTestFinished(() => {
      player.stop();
    });
    const { root } = test.host;

    expect(stylesOf(part(root, ".banner")).backgroundColor).toBe(shown.accentSoft);
    expect(stylesOf(theTooltip(root)).backgroundColor).toBe(shown.background);
    expect(stylesOf(part(root, ".tooltip .next")).backgroundColor).toBe(shown.accent);
    part(root, ".tooltip .next").click();
    expect(stylesOf(part(root, ".modal")).backgroundColor).toBe(shown.scrim);
    expect(stylesOf(part(root, ".modal > .sheet")).borderTopLeftRadius).toBe("8px");
    part(root, ".modal .next").click();
    expect(stylesOf(part(root, ".beacon > .dot")).backgroundColor).toBe(shown.accent);

    // All the browser has to report is what this test adds now.
    const { added } = await addInline(page, test);
    const others = test.refused.filter(({ on }) => on === null || !added.includes(on));
    expect(others.map(({ what }) => what)).toEqual([]);
  });
});
