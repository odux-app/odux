import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../bundle.ts";
import { listFixtures, type Fixture, type VirtualizedList } from "../fixtures.ts";
import { onFreshPage } from "../harness.ts";
import type { CapturedStep } from "../results.ts";
import { virtualize, virtualizeScrolled } from "./virtualize.ts";

// The virtualize mutations on shadcn-inbox, the fixture that declares a
// long list: 120 emails in one scrolling sidebar, about six in view. The
// parity check (parity.test.ts) covers what each state does to the engine
// and the baselines, and virtualized.test.ts how the results are counted.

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

const inbox = () => fixture("shadcn-inbox");

function declared(): VirtualizedList {
  const list = inbox().declares.virtualize;
  if (!list) throw new Error("shadcn-inbox declares no list to virtualize");
  return list;
}

function open<T>(name: string, use: (page: Page) => Promise<T>): Promise<T> {
  return onFreshPage(browser, scripts, fixture(name), use);
}

const capture = (name: string): Promise<CapturedStep[]> =>
  open(name, (page) => page.evaluate(() => window.dapBench.captureSteps()));

interface ListState {
  /** The rows on the page, each by its place in the whole list, counted from 1. */
  readonly onPage: readonly number[];
  /** The rows wholly in the scroller's view, the same way. */
  readonly inView: readonly number[];
  /** The list's element is the one the page loaded with. */
  readonly sameList: boolean;
  readonly listHeight: number;
  /** The steps marked on the page. */
  readonly steps: readonly string[];
}

/** The inbox's list, read with a handle to it kept from before any change. */
async function readList(page: Page): Promise<ListState> {
  return page.evaluate(() => {
    const list = document.querySelector("[data-slot=sidebar-group-content]:has(> a)");
    const scroller = list?.closest("[data-slot=sidebar-content]");
    if (!(list instanceof HTMLElement) || !scroller) throw new Error("No list");
    const view = scroller.getBoundingClientRect();
    // A virtualized row says its place in data-index; before, it's its place on the page.
    const rows = Array.from(list.children, (row, i) => ({
      place:
        row instanceof HTMLElement && row.dataset["index"]
          ? Number(row.dataset["index"]) + 1
          : i + 1,
      box: row.getBoundingClientRect(),
    }));
    const holder = window as unknown as { loadedList?: Element };
    holder.loadedList ??= list;
    return {
      onPage: rows.map(({ place }) => place),
      inView: rows
        .filter(({ box }) => box.top >= view.top && box.bottom <= view.bottom)
        .map(({ place }) => place),
      sameList: holder.loadedList === list,
      listHeight: list.getBoundingClientRect().height,
      steps: Array.from(document.querySelectorAll("[data-bench-step]"), (element) =>
        element.getAttribute("data-bench-step"),
      ).filter((step): step is string => step !== null),
    };
  });
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const emails = ["email-3", "email-10", "email-60", "email-110"];

describe("virtualize", () => {
  // Five rows are wholly in view at the top, and the sixth in part.
  it("leaves only the rows in view and five below them on the page, in the list's order", async () => {
    const { before, after, outcome } = await open("shadcn-inbox", async (page) => {
      const before = await readList(page);
      const outcome = await virtualize.apply({ page, fixture: inbox(), seed: 1 });
      return { before, after: await readList(page), outcome };
    });
    expect(outcome).toBe("applied");
    expect(before.onPage).toEqual(range(1, 120));
    expect(after.inView).toEqual(range(1, 5));
    expect(after.onPage).toEqual(range(1, 11));
    // The list is still as tall as all 120 rows, so it scrolls as it did.
    expect(after.listHeight).toBe(before.listHeight);
    expect(after.sameList).toBe(true);
    // Emails 60 and 110 have no element, so the right answer for them is nothing.
    expect(after.steps.filter((step) => step.startsWith("email-"))).toEqual([
      "email-3",
      "email-10",
    ]);
  });

  // Each row is the list's own, drawn as TanStack Virtual's examples draw
  // one: its markup is the same, with its index and place added.
  it("draws each row from the list's own, placed and indexed as TanStack draws it", async () => {
    const [before, after] = await open("shadcn-inbox", async (page) => {
      const row = () =>
        page.evaluate(() => document.querySelector("[data-bench-step=email-10]")?.outerHTML ?? "");
      const unchanged = await row();
      await virtualize.apply({ page, fixture: inbox(), seed: 1 });
      return [unchanged, await row()];
    });
    expect(after).toBe(
      before.replace(
        'data-bench-step="email-10"',
        'data-bench-step="email-10" data-index="9" style="position: absolute; top: 0px; ' +
          'left: 0px; width: 100%; transform: translateY(1044px);"',
      ),
    );
  });

  it("has nothing to change on a page that declares no list", async () => {
    const outcome = await open("invoices", (page) =>
      virtualize.apply({ page, fixture: fixture("invoices"), seed: 1 }),
    );
    expect(outcome).toBe("not_applicable");
  });
});

describe("virtualize-scrolled", () => {
  it("scrolls to each step's row in turn, one change per step on a row", async () => {
    const planned = virtualizeScrolled.changes(inbox(), await capture("shadcn-inbox"));
    expect(planned.map(({ step }) => step)).toEqual(emails);
  });

  it("brings the step's row to the middle of the view, with the rows around it on the page", async () => {
    const planned = virtualizeScrolled.changes(inbox(), await capture("shadcn-inbox"));
    const sixtieth = planned.find(({ step }) => step === "email-60");
    if (!sixtieth) throw new Error("No change for email-60");
    const { change, after } = await open("shadcn-inbox", async (page) => {
      const change = await sixtieth.apply({ page, fixture: inbox(), seed: 1 });
      return { change, after: await readList(page) };
    });
    expect(change).toEqual({ type: "scroll", step: "email-60", row: 60 });
    expect(after.inView).toEqual(range(58, 62));
    expect(after.onPage).toEqual(range(52, 68));
    expect(after.steps.filter((step) => step.startsWith("email-"))).toEqual(["email-60"]);
  });

  // The case the virtualized table's comment names. Row 1 leaves the page
  // as the user scrolls down to email 10, so the tenth row on the page is
  // email 11, and the selector recorded on the whole list finds it, though
  // email 10 is in view.
  it("leaves a selector that counts rows one row off once the first row leaves the page", async () => {
    const steps = await capture("shadcn-inbox");
    const css = steps.find(({ step }) => step === "email-10")?.selectors["css-selector"];
    if (!css) throw new Error("No CSS selector for email-10");
    expect(css).toMatch(/:nth-child\(10\)$/);
    const found = await open("shadcn-inbox", async (page) => {
      await page.evaluate((list) => window.dapBench.virtualizeList(list), declared());
      await page.evaluate(() => window.dapBench.scrollToRow("email-10"));
      return page.evaluate((selector) => {
        const element = document.querySelector<HTMLElement>(selector);
        return element ? Number(element.dataset["index"]) + 1 : null;
      }, css);
    });
    expect(found).toBe(11);
  });

  it("mounts a row afresh when the user scrolls back to it, as React does", async () => {
    const same = await open("shadcn-inbox", async (page) => {
      await page.evaluate((list) => window.dapBench.virtualizeList(list), declared());
      await page.evaluate(() => {
        (window as unknown as { first?: Element | null }).first = document.querySelector(
          "[data-bench-step=email-3]",
        );
      });
      await page.evaluate(() => window.dapBench.scrollToRow("email-60"));
      await page.evaluate(() => window.dapBench.scrollToRow("email-3"));
      return page.evaluate(() => {
        const now = document.querySelector("[data-bench-step=email-3]");
        return now !== null && now === (window as unknown as { first?: Element | null }).first;
      });
    });
    expect(same).toBe(false);
  });

  it("has nothing to change on a page that declares no list", async () => {
    expect(virtualizeScrolled.changes(fixture("invoices"), await capture("invoices"))).toEqual([]);
  });
});

describe("refuses", () => {
  const virtualizeWith = (list: VirtualizedList) =>
    open("shadcn-inbox", (page) => page.evaluate((l) => window.dapBench.virtualizeList(l), list));

  it("a selector that doesn't find exactly one list", async () => {
    await expect(
      virtualizeWith({ ...declared(), list: "[data-slot=sidebar-group-content]" }),
    ).rejects.toThrow(`"[data-slot=sidebar-group-content]" finds 2 elements`);
  });

  // The icon rail's five links: a list no team would virtualize.
  it("a list of fewer than 100 rows", async () => {
    await expect(
      virtualizeWith({ list: "[data-slot=sidebar-group-content] > ul", steps: [] }),
    ).rejects.toThrow("has 5 rows. A virtualized list needs 100 or more");
  });

  it("a declaration that leaves out a step on a row, or names one that isn't on a row", async () => {
    await expect(
      virtualizeWith({ ...declared(), steps: ["email-3", "email-60", "email-110", "search"] }),
    ).rejects.toThrow("Missing: email-10. Not on its rows: search.");
  });

  it("a declared step that capture didn't find on the page", async () => {
    const steps = (await capture("shadcn-inbox")).filter(({ step }) => step !== "email-110");
    expect(() => virtualizeScrolled.changes(inbox(), steps)).toThrow(
      "shadcn-inbox's page.ts names steps on its list that aren't on the page: email-110.",
    );
  });

  it("a second virtualizing of the same page", async () => {
    const twice = open("shadcn-inbox", async (page) => {
      await page.evaluate((list) => window.dapBench.virtualizeList(list), declared());
      await page.evaluate((list) => window.dapBench.virtualizeList(list), declared());
    });
    await expect(twice).rejects.toThrow("already virtualized");
  });
});
