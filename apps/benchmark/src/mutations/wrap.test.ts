import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { captureOn, onFreshPage } from "../harness/harness.ts";
import type { StepChange } from "../results.ts";
import { changeSeed, wrap, wrapRelabel } from "./wrap.ts";

// Each way the mutations wrap or move a step, on a fixture where it is
// made, refused, or made on every row. What they do to the engine and the
// baselines is in the benchmark's tables (src/tables/wraps.ts), and in the parity,
// miss and flag checks.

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

/**
 * The page's markup with every wrapper the mutation added taken out again,
 * so a test can say that nothing else changed.
 */
const unwrapped = (page: Page) =>
  page.evaluate(() => {
    const copy = document.body.cloneNode(true);
    if (!(copy instanceof HTMLElement)) return "";
    for (const wrapper of Array.from(copy.querySelectorAll(".layout-wrap"))) {
      wrapper.replaceWith(...Array.from(wrapper.childNodes));
    }
    return copy.innerHTML;
  });

/** Where the step's element sits now: its parent's class and inline display. */
const parentOf = (page: Page, step: string) =>
  page.evaluate((name) => {
    const parent = document.querySelector(`[data-bench-step="${name}"]`)?.parentElement;
    return { className: parent?.className, display: parent?.style.display };
  }, step);

/**
 * Runs the mutation's `index`th planned change for `step` on a fresh page,
 * and hands the page to `look` once it is made.
 */
async function change<T>(
  mutation: typeof wrap,
  name: string,
  step: string,
  index: number,
  look: (page: Page, made: StepChange | "not_applicable", before: string) => Promise<T>,
): Promise<T> {
  const page = fixture(name);
  return onFreshPage(browser, scripts, page, async (opened) => {
    const steps = await captureOn(opened, page);
    const planned = mutation.changes(page, steps).filter((each) => each.step === step)[index];
    if (!planned) throw new Error(`${name} has no change ${index} for ${step}`);
    const before = await opened.evaluate(() => document.body.innerHTML);
    const made = await planned.apply({ page: opened, fixture: page, seed: 1 });
    return look(opened, made, before);
  });
}

// A step with no twins is planned element, ancestor, siblings, moved, then
// the element and the siblings wrapped on each element like it. One with
// twins is planned the first four, each on every row.
const [element, , siblings, moved] = [0, 1, 2, 3];

describe("wrap", () => {
  it("wraps Save in an element that draws no box, and changes nothing else", async () => {
    const { made, parent, same } = await change(
      wrap,
      "account-settings",
      "save",
      element,
      async (page, made, before) => ({
        made,
        parent: await parentOf(page, "save"),
        same: (await unwrapped(page)) === before,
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
    });
    expect(parent).toEqual({ className: "layout-wrap", display: "contents" });
    expect(same).toBe(true);
  });

  it("wraps every row's Edit user, each in its own wrapper, where the step had twins", async () => {
    // Flowbite's Edit user sits in a cell that spaces its buttons with
    // space-x-2, which no longer reaches a button in a wrapper that draws no
    // box. So the wrapper draws one, as a real tooltip trigger does.
    const { made, wrapped } = await change(
      wrap,
      "tailwind-users",
      "edit-user",
      element,
      async (page, made) => ({
        made,
        wrapped: await page.evaluate(() =>
          Array.from(document.querySelectorAll("tbody tr td:last-child button:first-child"), (b) =>
            b.parentElement?.classList.contains("layout-wrap"),
          ),
        ),
      }),
    );
    expect(made).toMatchObject({ how: "element", everyCopy: true, twins: true, wrappers: 20 });
    expect(wrapped).toHaveLength(20);
    expect(wrapped.every(Boolean)).toBe(true);
  });

  it("moves Save to another place among its siblings, the same for the same seed", async () => {
    const run = () =>
      change(wrap, "account-settings", "save", moved, async (page, made) => ({
        made,
        parent: await parentOf(page, "save"),
      }));
    const [first, second] = [await run(), await run()];
    expect(first.made).toMatchObject({ how: "moved", moved: { from: 1, to: 0 } });
    expect(second).toEqual(first);
    expect(first.parent.className).toBe("layout-wrap");
    expect(changeSeed(1, "save moved false")).not.toBe(changeSeed(2, "save moved false"));
  });

  it("undoes a wrapper that changes how the page looks, and makes no change", async () => {
    // The toolbar spaces its links with space-x-1. Grouped in one wrapper,
    // they are no longer its children, and no wrapper keeps them where they
    // were drawn.
    const { made, same } = await change(
      wrap,
      "tailwind-users",
      "toolbar-settings",
      siblings,
      async (page, made, before) => ({
        made,
        same: (await page.evaluate(() => document.body.innerHTML)) === before,
      }),
    );
    expect(made).toBe("not_applicable");
    expect(same).toBe(true);
  });

  it("makes no change to one step that moves the row of a step with twins", async () => {
    // MUI's Page Title cell, grouped with the cells beside it, would put a
    // wrapper between row 3's checkbox and its row. A template change makes
    // that on every row, never on one, so the change isn't made.
    const { made, same } = await change(
      wrap,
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
});

describe("wrap-relabel", () => {
  it("rewords Analytics and wraps it in the same release", async () => {
    const { made, text, parent } = await change(
      wrapRelabel,
      "mui-dashboard",
      "analytics",
      0,
      async (page, made) => ({
        made,
        text: await page.evaluate(
          () => document.querySelector('[data-bench-step="analytics"]')?.textContent,
        ),
        parent: await parentOf(page, "analytics"),
      }),
    );
    expect(made).toMatchObject({
      type: "wrap",
      how: "element",
      relabel: { from: "Analytics", to: "Site analytics" },
    });
    expect(text).toContain("Site analytics");
    expect(parent.className).toBe("layout-wrap");
  });
});
