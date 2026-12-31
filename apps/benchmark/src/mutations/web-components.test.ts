import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture, type TextChange } from "../fixtures.ts";
import { onFreshPage } from "../harness/harness.ts";
import { translate } from "./translate.ts";

// The relabel and translate mutations on a page of web components,
// shoelace-articles. A Shoelace component is worded in an attribute of its
// own, label="Title", and draws that inside its shadow root. The page is
// saved HTML, with no component to draw it again, so a rewrite has to change
// the attribute and what was drawn from it, as a release that rewords the
// attribute does in the app. Left to the attributes a browser names an
// element by, the field would keep label="Title" under a label that reads
// Article title, and Cypress's [label="Title"] would still find it.

let browser: Browser;
let scripts: PageScripts;
let page: Fixture;

beforeAll(async () => {
  let fixtures: Fixture[];
  [browser, scripts, fixtures] = await Promise.all([
    chromium.launch(),
    bundlePageScripts(),
    listFixtures(),
  ]);
  const found = fixtures.find(({ name }) => name === "shoelace-articles");
  if (!found) throw new Error("No shoelace-articles fixture");
  page = found;
});
afterAll(() => browser.close());

const reword = (
  opened: Page,
  step: string,
  change: TextChange,
  lookalikes?: string,
  attributes = page.declares.labelAttributes,
) =>
  opened.evaluate(([s, c, l, a]) => window.dapBench.rewordLabel(s, c, l, a), [
    step,
    change,
    lookalikes,
    attributes,
  ] as const);

/** The step's own attribute, and what the first element the selector finds in its shadow root says. */
const drawn = (
  opened: Page,
  step: string,
  attribute: string,
  part: string,
  partAttribute?: string,
) =>
  opened.evaluate(
    ([s, a, p, pa]) => {
      const host = document.querySelector(`[data-bench-step="${s}"]`);
      const inside = host?.shadowRoot?.querySelector(p);
      return [
        host?.getAttribute(a),
        pa === undefined ? inside?.textContent.trim() : inside?.getAttribute(pa),
      ];
    },
    [step, attribute, part, partAttribute] as const,
  );

describe("rewording a web component's label", () => {
  it("changes the field's attribute and the label drawn from it", async () => {
    const title = await onFreshPage(browser, scripts, page, async (opened) => {
      await reword(opened, "title", { from: "Title", to: "Article title" });
      return drawn(opened, "title", "label", "label");
    });
    expect(title).toEqual(["Article title", "Article title"]);
  });

  it("changes a placeholder on the component and on the input it drew", async () => {
    const search = await onFreshPage(browser, scripts, page, async (opened) => {
      await reword(opened, "search", { from: "Search articles", to: "Search the help centre" });
      return drawn(opened, "search", "placeholder", "input", "placeholder");
    });
    expect(search).toEqual(["Search the help centre", "Search the help centre"]);
  });

  it("changes an icon button's name on every card, as a template's rewrite does", async () => {
    const names = await onFreshPage(browser, scripts, page, async (opened) => {
      await reword(
        opened,
        "card-settings",
        { from: "Settings", to: "Link settings" },
        "sl-card sl-icon-button",
      );
      return opened.evaluate(() =>
        Array.from(document.querySelectorAll("sl-card sl-icon-button"), (host) => [
          host.getAttribute("label"),
          host.shadowRoot?.querySelector("button")?.getAttribute("aria-label"),
        ]),
      );
    });
    expect(names).toEqual(Array.from({ length: 3 }, () => ["Link settings", "Link settings"]));
  });

  // The toolbar's Undo is a button around an icon, inside a tooltip that
  // says the same. A release that rewords the button rewords all three.
  it("changes the icon that names a button, and the tooltip around it", async () => {
    const undo = await onFreshPage(browser, scripts, page, async (opened) => {
      await reword(opened, "undo", { from: "Undo", to: "Undo change" });
      return opened.evaluate(() => {
        const button = document.querySelector('[data-bench-step="undo"]');
        const icon = button?.querySelector("sl-icon");
        const tooltip = button?.parentElement;
        return {
          icon: [icon?.getAttribute("label"), icon?.getAttribute("aria-label")],
          tooltip: tooltip?.getAttribute("content"),
          shown: tooltip?.shadowRoot?.querySelector('slot[name="content"]')?.textContent.trim(),
          // The next button's tooltip is no wrapper of this one.
          redo: document.querySelector('sl-tooltip[content="Redo"]') !== null,
        };
      });
    });
    expect(undo).toEqual({
      icon: ["Undo change", "Undo change"],
      tooltip: "Undo change",
      shown: "Undo change",
      redo: true,
    });
  });

  it("leaves a component's stylesheet alone, though its rules are text in its shadow root", async () => {
    const styles = await onFreshPage(browser, scripts, page, async (opened) => {
      const read = () =>
        opened.evaluate(
          () =>
            document.querySelector('[data-bench-step="save"]')?.shadowRoot?.querySelector("style")
              ?.textContent,
        );
      const before = await read();
      // Shoelace's button rules name its parts: .button, .button--primary.
      await reword(opened, "save", { from: "Save changes", to: "Save article" });
      return [before?.includes(".button"), (await read()) === before];
    });
    expect(styles).toEqual([true, true]);
  });

  // What the declaration is for: without it the label drawn in the shadow
  // root is still reworded, since a user reads it, but the attribute the
  // component took it from stays, as no release would leave it.
  it("leaves the attribute as it was on a page that declares none", async () => {
    const title = await onFreshPage(browser, scripts, page, async (opened) => {
      await reword(opened, "title", { from: "Title", to: "Article title" }, undefined, []);
      return drawn(opened, "title", "label", "label");
    });
    expect(title).toEqual(["Title", "Article title"]);
  });
});

describe("translating a page of web components", () => {
  it("translates each component's attribute and what it drew, and leaves the records", async () => {
    const read = (opened: Page) =>
      opened.evaluate(() => {
        const step = (name: string) => document.querySelector(`[data-bench-step="${name}"]`);
        const title = step("title");
        const select = step("category");
        return {
          lang: document.documentElement.lang,
          title: [
            title?.getAttribute("label"),
            title?.shadowRoot?.querySelector("label")?.textContent.trim(),
          ],
          value: title?.shadowRoot?.querySelector("input")?.getAttribute("value"),
          category: select?.getAttribute("label"),
          chosen: select?.shadowRoot?.querySelector("input")?.getAttribute("value"),
          tooltip: step("undo")?.parentElement?.getAttribute("content"),
          settings: Array.from(document.querySelectorAll("sl-card sl-icon-button"), (host) =>
            host.shadowRoot?.querySelector("button")?.getAttribute("aria-label"),
          ),
          user: step("user-menu")?.textContent.trim(),
        };
      });
    const [outcome, after] = await onFreshPage(browser, scripts, page, async (opened) => [
      await translate.apply({ page: opened, fixture: page, seed: 1 }),
      await read(opened),
    ]);
    expect(outcome).toBe("applied");
    expect(after).toEqual({
      lang: "de",
      title: ["Titel", "Titel"],
      // The article's own title and category are records.
      value: "Refunds and cancellations",
      category: "Kategorie",
      chosen: "Billing",
      tooltip: "Rückgängig",
      settings: ["Einstellungen", "Einstellungen", "Einstellungen"],
      user: "Jonas Pellegrini",
    });
  });
});
