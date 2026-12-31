import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { captureOn, onFreshPage } from "../harness/harness.ts";
import type { StepChange } from "../results.ts";
import { shadowDom } from "./shadow.ts";

// Each way the mutation moves a part of the page into a shadow root, on a
// fixture where it is made, refused, or made on every row. What it does to
// the engine and the baselines is in the benchmark's tables (src/tables/wraps.ts),
// and in the parity, miss and flag checks.

let browser: Browser;
let scripts: PageScripts;
let fixtures: Fixture[];

beforeAll(async () => {
  [browser, scripts, fixtures] = await Promise.all([
    chromium.launch(),
    bundlePageScripts(),
    listFixtures(),
  ]);
});
afterAll(() => browser.close());

function fixture(name: string): Fixture {
  const found = fixtures.find((f) => f.name === name);
  if (!found) throw new Error(`No ${name} fixture`);
  return found;
}

// A step with no twins is planned element, ancestor, siblings, then the
// element and the siblings moved on each element like it. One with twins
// is planned the first three, each on every row.
const [element, ancestor, siblings, elementOnEach] = [0, 1, 2, 3];

/**
 * Runs the mutation's `index`th planned change for `step` on a fresh page,
 * and hands the page to `look` once it is made, with the body's markup from
 * before.
 */
async function change<T>(
  name: string,
  step: string,
  index: number,
  look: (page: Page, made: StepChange | "not_applicable", before: string) => Promise<T>,
): Promise<T> {
  const page = fixture(name);
  return onFreshPage(browser, scripts, page, async (opened) => {
    const steps = await captureOn(opened, page);
    const planned = shadowDom.changes(page, steps).filter((each) => each.step === step)[index];
    if (!planned) throw new Error(`${name} has no change ${index} for ${step}`);
    const before = await opened.evaluate(() => document.body.innerHTML);
    const made = await planned.apply({ page: opened, fixture: page, seed: 1 });
    return look(opened, made, before);
  });
}

/** The body's markup with each shadow host replaced by what its shadow root holds. */
const flattened = (page: Page) =>
  page.evaluate(() => {
    const copy = document.body.cloneNode(true);
    if (!(copy instanceof HTMLElement)) return "";
    const live = Array.from(document.body.querySelectorAll("app-part"));
    Array.from(copy.querySelectorAll("app-part")).forEach((host, i) => {
      const shadow = live[i]?.shadowRoot;
      const held = document.createElement("template");
      held.innerHTML = shadow ? shadow.innerHTML : "";
      host.replaceWith(held.content);
    });
    return copy.innerHTML;
  });

/** The host the step's element now sits in the shadow root of, if any. */
const hostOf = (page: Page, step: string) =>
  page.evaluate((name) => {
    const hosts = Array.from(document.querySelectorAll("app-part"));
    for (const host of hosts) {
      const shadow = host.shadowRoot;
      const element = shadow?.querySelector(`[data-bench-step="${name}"]`);
      if (!shadow || !element) continue;
      const rules = shadow.adoptedStyleSheets.flatMap((sheet) =>
        Array.from(sheet.cssRules, (rule) => rule.cssText),
      );
      return {
        mode: shadow.mode,
        display: (host as HTMLElement).style.display,
        defined: customElements.get("app-part") !== undefined,
        rules: rules.length,
      };
    }
    return undefined;
  }, step);

describe("shadow-dom", () => {
  it("moves Save into an open shadow root with the page's styles, and changes nothing else", async () => {
    const { made, host, same, inDocument } = await change(
      "account-settings",
      "save",
      element,
      async (page, made, before) => ({
        made,
        host: await hostOf(page, "save"),
        same: (await flattened(page)) === before,
        // What every recorded selector reads: the document, outside shadow roots.
        inDocument: await page.evaluate(
          () => document.querySelector('[data-bench-step="save"]') !== null,
        ),
      }),
    );
    expect(made).toMatchObject({
      type: "wrap",
      step: "save",
      how: "element",
      everyCopy: false,
      twins: false,
      depth: 0,
      wrappers: 1,
      box: false,
      shadow: true,
    });
    expect(host).toMatchObject({ mode: "open", display: "contents", defined: true });
    expect(host?.rules).toBeGreaterThan(0);
    expect(same).toBe(true);
    expect(inDocument).toBe(false);
  });

  it("moves every row's Edit user into a shadow root of its own, inside its row, where the step had twins", async () => {
    // A host between each row's control and its row: the engine reads a
    // twin's row a fixed number of levels up, through shadow hosts. Flowbite
    // spaces the cell's buttons with space-x-2, so the host draws a box.
    const { made, rows } = await change(
      "tailwind-users",
      "edit-user",
      element,
      async (page, made) => ({
        made,
        rows: await page.evaluate(() =>
          Array.from(document.querySelectorAll("tbody tr"), (row) =>
            Array.from(row.querySelectorAll("app-part")).filter((host) =>
              host.shadowRoot?.querySelector("button"),
            ),
          ).map((hosts) => hosts.length),
        ),
      }),
    );
    expect(made).toMatchObject({
      how: "element",
      everyCopy: true,
      twins: true,
      wrappers: 20,
      box: true,
      shadow: true,
    });
    expect(rows).toEqual(Array.from({ length: 20 }, () => 1));
  });

  it("moves the nearest ancestor that keeps the page's look, MUI's side-menu list", async () => {
    // MUI's theme styles a side-menu item from its list's class, so the item
    // alone, or its list item, can't be a component without its look
    // changing. The list can.
    const { made, same } = await change(
      "mui-dashboard",
      "home",
      ancestor,
      async (page, made, before) => ({
        made,
        same: (await flattened(page)) === before,
      }),
    );
    expect(made).toMatchObject({ how: "ancestor", depth: 2, wrappers: 1, shadow: true });
    expect(made !== "not_applicable" && made.type === "wrap" && made.around).toMatch(
      /^ul\.MuiList-root/,
    );
    expect(same).toBe(true);
  });

  it("takes back a move that changes how the page looks, and makes no change", async () => {
    const { made, same } = await change(
      "mui-dashboard",
      "home",
      element,
      async (page, made, before) => ({
        made,
        same: (await page.evaluate(() => document.body.innerHTML)) === before,
      }),
    );
    expect(made).toBe("not_applicable");
    expect(same).toBe(true);
  });

  it("makes no move on each element like Save, since nothing else on the page is like it", async () => {
    // Save is the form's one primary button: Cancel beside it has other classes.
    const made = await change("account-settings", "save", elementOnEach, (_, made) =>
      Promise.resolve(made),
    );
    expect(made).toBe("not_applicable");
  });

  it("makes no move to one step that changes the row of a step with twins", async () => {
    // MUI's Page Title cell, moved with the cells beside it, would put a host
    // between row 3's checkbox and its row. A template makes that on every
    // row, never on one, so the move isn't made.
    const { made, same } = await change(
      "mui-dashboard",
      "row-page-title",
      siblings,
      async (page, made, before) => ({
        made,
        same: (await page.evaluate(() => document.body.innerHTML)) === before,
      }),
    );
    expect(made).toBe("not_applicable");
    expect(same).toBe(true);
  });

  it("takes back a move that cuts a field off from its label, and makes no change", async () => {
    // Display name's <label for> stays outside, and names nothing inside a
    // shadow root. Its field together with the label is moved instead.
    const { made, same } = await change(
      "account-settings",
      "display-name",
      element,
      async (page, made, before) => ({
        made,
        same: (await page.evaluate(() => document.body.innerHTML)) === before,
      }),
    );
    expect(made).toBe("not_applicable");
    expect(same).toBe(true);
  });

  it("copies an imported stylesheet's rules, and leaves out the rules written for shadow roots", async () => {
    // Django's forms.css imports widgets.css, which a sheet built from text
    // can't import. Tailwind's preflight writes `html, :host`, which never
    // applied to the page and would restyle the host from inside.
    const imported = await change("django-admin-invoice", "history", ancestor, (page) =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll("app-part")).some((host) =>
          host.shadowRoot?.adoptedStyleSheets.some((sheet) =>
            Array.from(sheet.cssRules).some((rule) =>
              rule.cssText.startsWith(".selector-available"),
            ),
          ),
        ),
      ),
    );
    expect(imported).toBe(true);

    const host = await change("tailwind-users", "toolbar-settings", element, (page) =>
      page.evaluate(() => {
        const texts = (sheets: Iterable<CSSStyleSheet>) =>
          Array.from(sheets).flatMap((sheet) => {
            const all = (rules: CSSRuleList): string[] =>
              Array.from(rules).flatMap((rule) => [
                rule.cssText,
                ...("cssRules" in rule ? all((rule as CSSGroupingRule).cssRules) : []),
              ]);
            return all(sheet.cssRules);
          });
        const shadow = document.querySelector("app-part")?.shadowRoot;
        return {
          page: texts(document.styleSheets).some((text) => text.includes(":host")),
          copy: texts(shadow?.adoptedStyleSheets ?? []).some((text) => text.includes(":host")),
        };
      }),
    );
    expect(host).toEqual({ page: true, copy: false });
  });

  it("leaves out a stylesheet from another origin, as a product installed on the page loads", async () => {
    // Usertour's script loads its own sheet from its server, whose rules
    // the browser lets no script read. The copy threw on Usertour's 400th
    // look until such a sheet was left out (25 Nov 2026).
    const page = fixture("account-settings");
    const { made, host } = await onFreshPage(browser, scripts, page, async (opened) => {
      await opened
        .context()
        .route("http://product.bench.test/**", (route) =>
          route.fulfill({ contentType: "text/css", body: ".product-tooltip { color: red; }" }),
        );
      const steps = await captureOn(opened, page);
      await opened.evaluate(
        () =>
          new Promise((loaded, failed) => {
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.href = "http://product.bench.test/tooltip.css";
            link.onload = loaded;
            link.onerror = failed;
            document.head.append(link);
          }),
      );
      const planned = shadowDom.changes(page, steps).filter((each) => each.step === "save")[
        element
      ];
      if (!planned) throw new Error("account-settings has no change for save");
      return {
        made: await planned.apply({ page: opened, fixture: page, seed: 1 }),
        host: await hostOf(opened, "save"),
      };
    });
    expect(made).toMatchObject({ step: "save", shadow: true });
    expect(host?.rules).toBeGreaterThan(0);
  });
});
