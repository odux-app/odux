import type { RecordedSelectors } from "@odux/flow-schema";
import { describe, expect, it } from "vitest";
import { onItsOwnPage } from "../../test/frames.ts";
import { render } from "../../test/render.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { throughWrapper } from "./recorded-selectors.ts";

// The selectors a competitor's recorder would save for the element a PM
// picked, marked data-target. Each
// fixture names the real-world case it covers.
//
// Each is what capture records on a page that is its own top, as a
// customer's is. Here the top is Vitest's page, which shows these tests in
// an iframe, so capture records that frame first, and onItsOwnPage takes it
// off (test/frames.ts). frames.test.ts covers elements inside iframes.

/**
 * The positional path of an element below the div render() mounts each
 * fixture in. The div is appended to body last, so it's body's last child
 * while the test captures.
 */
const mounted = (path: string) =>
  `body > div:nth-child(${document.body.children.length}) > ${path}`;

/**
 * The XPath of an element below that div. It is body's last <div>, and
 * gets a position only when body has another.
 */
const mountedXPath = (path: string) => {
  const divs = Array.from(document.body.children).filter(({ localName }) => localName === "div");
  return `/html/body/div${divs.length > 1 ? `[${divs.length}]` : ""}/${path}`;
};

interface Fixture {
  case: string;
  html: string;
  /** What capture records, worked out once the fixture is mounted. */
  recorded: () => RecordedSelectors | undefined;
}

const fixtures: Fixture[] = [
  {
    case: "keeps a unique id, even the counter id Angular Material generates",
    html: `<input id="mat-input-0" class="mat-mdc-input-element" data-target>`,
    recorded: () => ({
      css: "#mat-input-0",
      positionalPath: mounted("input:nth-child(1)"),
      xpath: mountedXPath("input"),
    }),
  },
  {
    case: "keeps emotion's hashed class on a MUI button, with the classes MUI writes",
    html: `<button class="MuiButtonBase-root MuiIconButton-root css-1t8huei" aria-label="Go to next page" data-target></button>`,
    recorded: () => ({
      css: "button.MuiButtonBase-root.MuiIconButton-root.css-1t8huei",
      positionalPath: mounted("button:nth-child(1)"),
      xpath: mountedXPath("button"),
    }),
  },
  {
    case: "uses the tag and classes when an id is on two elements, as a copied form leaves it",
    html: `<button id="submit" class="btn">Save</button><button id="submit" class="btn btn-danger" data-target>Delete</button>`,
    recorded: () => ({
      css: "button.btn.btn-danger",
      positionalPath: mounted("button:nth-child(2)"),
      xpath: mountedXPath("button[2]"),
    }),
  },
  {
    case: "adds the position where a toolbar's buttons share their tag and classes",
    html: `<div class="toolbar"><button class="btn">Export</button><button class="btn" data-target>Import</button></div>`,
    recorded: () => ({
      css: "button.btn:nth-child(2)",
      positionalPath: mounted("div:nth-child(1) > button:nth-child(2)"),
      xpath: mountedXPath("div/button[2]"),
    }),
  },
  {
    case: "puts the row's part in front when every row has the same menu button",
    html: `<table><tbody>
      <tr><td>INV-24</td><td><button class="menu">More actions</button></td></tr>
      <tr><td>INV-25</td><td><button class="menu" data-target>More actions</button></td></tr>
    </tbody></table>`,
    recorded: () => ({
      css: "tr:nth-child(2) > td:nth-child(2) > button.menu",
      positionalPath: mounted(
        "table:nth-child(1) > tbody:nth-child(1) > tr:nth-child(2) > td:nth-child(2) > button:nth-child(1)",
      ),
      xpath: mountedXPath("table/tbody/tr[2]/td[2]/button"),
    }),
  },
  {
    case: "counts only the buttons in the XPath, where shadcn's toolbar starts with an input",
    html: `<div class="toolbar"><input placeholder="Filter tasks..."><button class="h-8 border-dashed">Status</button><button class="h-8 border-dashed" data-target>Priority</button><button class="h-8 ml-auto">View</button></div>`,
    recorded: () => ({
      css: "button.h-8.border-dashed:nth-child(3)",
      positionalPath: mounted("div:nth-child(1) > button:nth-child(3)"),
      xpath: mountedXPath("div/button[2]"),
    }),
  },
  {
    case: "records no XPath for a path inside an <svg>, whose tags an XPath in an HTML page doesn't name",
    html: `<button class="icon"><svg viewBox="0 0 24 24"><path d="M3 12h18" data-target></path></svg></button>`,
    recorded: () => ({
      css: "path",
      positionalPath: mounted("button:nth-child(1) > svg:nth-child(1) > path:nth-child(1)"),
    }),
  },
  {
    case: "records them in a same-origin iframe's own document, where the element is, and how to find the iframe",
    html: `<iframe srcdoc="<button id='pay' data-target>Pay</button>"></iframe>`,
    recorded: () => ({
      css: "#pay",
      positionalPath: "body > button:nth-child(1)",
      xpath: "/html/body/button",
      frames: ["iframe"],
    }),
  },
  {
    case: "records none for a button in a shadow root, which no document selector reaches",
    html: `<settings-panel><template shadowrootmode="open"><button data-target>Save</button></template></settings-panel>`,
    recorded: () => undefined,
  },
];

describe("recorded selectors", () => {
  for (const fixture of fixtures) {
    it(fixture.case, async () => {
      const target = await render(fixture.html);
      const recorded = captureFingerprint(target).signals.recordedSelectors;
      expect(onItsOwnPage(recorded)).toEqual(fixture.recorded());
    });
  }

  it("keep the generated id and hashed class the scored signals leave out", async () => {
    // The point of recording them: a competitor's selector has them, so the
    // engine has at least its evidence. The entropy check still keeps them
    // out of the signals that are scored.
    const input = captureFingerprint(
      await render(`<input id="mat-input-0" class="mat-mdc-input-element" data-target>`),
    );
    expect(input.signals.stableIds).toBeUndefined();
    expect(input.signals.recordedSelectors?.css).toBe("#mat-input-0");

    const button = captureFingerprint(
      await render(`<button class="MuiIconButton-root css-1t8huei" data-target></button>`),
    );
    expect(button.signals.classTokens).not.toContain("css-1t8huei");
    expect(button.signals.recordedSelectors?.css).toBe("button.MuiIconButton-root.css-1t8huei");
  });

  it("find their element on the page they were recorded on, as a recorder checks", async () => {
    for (const { html } of fixtures) {
      const target = await render(html);
      const { css, positionalPath, xpath } =
        captureFingerprint(target).signals.recordedSelectors ?? {};
      for (const selector of [css, positionalPath].flatMap((s) => s ?? [])) {
        expect(target.ownerDocument.querySelector(selector)).toBe(target);
      }
      if (xpath !== undefined) {
        const document = target.ownerDocument;
        const found = document.evaluate(xpath, document, null, 9, null).singleNodeValue;
        expect(found).toBe(target);
      }
    }
  });

  it("gives the XPath a competitor's recorder would, as the browser's own lookup reads it", async () => {
    // Remove the input a toolbar starts with, and the button after it is
    // the first child where it was the second, but still the first button.
    const status = await render(
      `<div class="toolbar"><input placeholder="Filter tasks..."><button data-target>Status</button><button>Priority</button></div>`,
    );
    const { positionalPath, xpath } = captureFingerprint(status).signals.recordedSelectors ?? {};
    if (positionalPath === undefined || xpath === undefined) throw new Error("Nothing recorded");
    status.previousElementSibling?.remove();
    expect(document.querySelector(positionalPath)?.textContent).toBe("Priority");
    expect(document.evaluate(xpath, document, null, 9, null).singleNodeValue).toBe(status);
  });
});

describe("the CSS selector read through a wrapper", () => {
  // Where a release wraps the step and the selector as recorded finds
  // nothing, the engine reads it so (ODUX-165). through-wrapper.test.ts has
  // the pages; these are the readings each kind of selector gives.
  it("reads each `>` as any number of levels: Bootstrap's sidebar link in its second item", () => {
    expect(throughWrapper("li.nav-item:nth-child(2) > a.nav-link")).toEqual([
      "li.nav-item:nth-child(2) a.nav-link",
    ]);
  });

  it("reads the element's own place as a wrapper's that holds it alone: Django's search button", () => {
    expect(throughWrapper("input:nth-child(3)")).toEqual([":nth-child(3) > input:only-child"]);
  });

  it("reads both, in that order, where the selector names levels and the element's place", () => {
    // Semantic UI's inbox menu: Help is the second item of the right menu.
    expect(throughWrapper("div.right.menu > a.item:nth-child(2)")).toEqual([
      "div.right.menu a.item:nth-child(2)",
      "div.right.menu :nth-child(2) > a.item:only-child",
    ]);
  });

  it("gives none for a selector a wrapper doesn't break: an id, or tag and classes alone", () => {
    expect(throughWrapper("#searchbar")).toEqual([]);
    expect(throughWrapper("button.btn.btn-primary")).toEqual([]);
  });

  it("splits only at a combinator, never at a `>` inside a name, which capture escapes", () => {
    // Tailwind's arbitrary variants put `>` in class names: `[&>svg]:size-4`.
    const svgSized = `button.${CSS.escape("[&>svg]:size-4")}`;
    expect(svgSized).toContain("\\>");
    expect(throughWrapper(`div.toolbar > ${svgSized}`)).toEqual([`div.toolbar ${svgSized}`]);
  });
});
