import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture, type NewRows } from "../fixtures.ts";
import { onFreshPage } from "../harness/harness.ts";
import { newRows } from "./new-rows.ts";

// The new-rows mutation on the two fixtures that declare new records: the
// inbox's ten new emails, and two new pages in MUI's grid, which numbers
// and keys its rows. The parity check (parity.test.ts) covers what the
// change does to the engine and the baselines.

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

function declared(name: string): NewRows {
  const rows = fixture(name).declares.newRows;
  if (!rows) throw new Error(`${name} declares no new rows`);
  return rows;
}

/** Applies the mutation to the fixture on a fresh page, and reads the page. */
function after<T>(name: string, read: (page: Page) => Promise<T>): Promise<T> {
  return onFreshPage(browser, scripts, fixture(name), async (page) => {
    expect(await newRows.apply({ page, fixture: fixture(name), seed: 1 })).toBe("applied");
    return read(page);
  });
}

/** What each row of the list says about itself, in the list's order. */
const readRows = (page: Page, list: string) =>
  page.evaluate((selector) => {
    const rows = Array.from(document.querySelector(selector)?.children ?? []);
    return rows.map((row) => ({
      text: row.textContent.trim().replace(/\s+/g, " "),
      steps: [row, ...Array.from(row.querySelectorAll("[data-bench-step]"))].flatMap(
        (element) => element.getAttribute("data-bench-step") ?? [],
      ),
      key: row.getAttribute("data-id"),
      ariaRowIndex: row.getAttribute("aria-rowindex"),
      dataRowIndex: row.getAttribute("data-rowindex"),
      striped: ["even", "odd"].find((name) => row.classList.contains(name)) ?? null,
    }));
  }, list);

describe("new-rows", () => {
  it("adds the inbox's ten new emails above its 120, newest first", async () => {
    const rows = await after("shadcn-inbox", (page) =>
      readRows(page, declared("shadcn-inbox").list),
    );
    expect(rows).toHaveLength(130);
    expect(rows[0]?.text).toMatch(/^Amara Okafor 4:05 PM Contract redlines from legal/);
    expect(rows[9]?.text).toMatch(/^Ravi Shah 12:20 PM Lunch and learn on Friday/);
    // The email that was first is the eleventh, and email 3 the thirteenth.
    expect(rows[10]?.text).toMatch(/^Hiro Tanaka 11:52 AM/);
    expect(rows[12]?.steps).toEqual(["email-3"]);
  });

  // Each new email is drawn from the email whose slot it takes, and email
  // 3's slot is the third: its marker stays on email 3 alone.
  it("copies no step's marker onto a new row", async () => {
    const rows = await after("shadcn-inbox", (page) =>
      readRows(page, declared("shadcn-inbox").list),
    );
    expect(rows.slice(0, 10).flatMap(({ steps }) => steps)).toEqual([]);
    expect(rows.flatMap(({ steps }) => steps)).toEqual([
      "email-3",
      "email-10",
      "email-60",
      "email-110",
    ]);
  });

  describe("on MUI's grid, which numbers and keys its rows", () => {
    const grid = () =>
      after("mui-dashboard", (page) => readRows(page, declared("mui-dashboard").list));

    it("numbers every row again, as the grid does, and gives each new row its record's id", async () => {
      const rows = await grid();
      expect(rows).toHaveLength(22);
      // The header row is 1, so the first row below it is 2.
      expect(rows.map(({ ariaRowIndex }) => Number(ariaRowIndex))).toEqual(
        rows.map((_, i) => i + 2),
      );
      expect(rows.map(({ dataRowIndex }) => Number(dataRowIndex))).toEqual(rows.map((_, i) => i));
      expect(rows.slice(0, 4).map(({ key }) => key)).toEqual(["22", "21", "1", "2"]);
      expect(rows[0]?.text).toMatch(/^Pricing Page - Annual Plans/);
    });

    // Record 3's row keeps its id and its steps, two rows down, where
    // record 1's row was numbered as it is now.
    it("moves record 3's row down with its steps, into another row's number", async () => {
      const rows = await grid();
      expect(rows[4]).toMatchObject({ key: "3", ariaRowIndex: "6" });
      expect(rows[4]?.steps).toEqual(["select-row", "row-page-title"]);
      expect(rows[2]).toMatchObject({ key: "1", ariaRowIndex: "4", steps: [] });
    });

    // MUI stripes its rows by place. Each new row is drawn from the row
    // whose slot it takes, and two new rows keep the rest in step.
    it("keeps the grid's even and odd stripes", async () => {
      const rows = await grid();
      expect(rows.map(({ striped }) => striped)).toEqual(
        rows.map((_, i) => (i % 2 === 0 ? "even" : "odd")),
      );
    });

    // A cloned row would repeat the ids React generated inside it, such as
    // its chart's clip path, and an id on two elements names neither.
    it("gives each new row ids of its own", async () => {
      const repeated = await after("mui-dashboard", (page) =>
        page.evaluate(() => {
          const ids = Array.from(document.querySelectorAll("[id]"), ({ id }) => id);
          return ids.filter((id, i) => ids.indexOf(id) !== i);
        }),
      );
      expect(repeated).toEqual([]);
    });
  });

  it("has nothing to change on a page that declares no new rows", async () => {
    const invoices = fixture("invoices");
    const outcome = await onFreshPage(browser, scripts, invoices, (page) =>
      newRows.apply({ page, fixture: invoices, seed: 1 }),
    );
    expect(outcome).toBe("not_applicable");
  });

  describe("refuses a declaration that doesn't fit the list", () => {
    const add = (name: string, rows: NewRows) =>
      onFreshPage(browser, scripts, fixture(name), (page) =>
        page.evaluate((r) => window.dapBench.addRowsAbove(r), rows),
      );

    it("a new row with fewer pieces of text than the list's rows show", async () => {
      const inbox = declared("shadcn-inbox");
      const rows = [{ text: ["Amara Okafor", "4:05 PM", "Contract redlines from legal"] }];
      await expect(add("shadcn-inbox", { ...inbox, rows })).rejects.toThrow(
        "A new row gives 3 pieces of text, and the list's rows have 4",
      );
    });

    it("a new row with no record id, on a list that writes one on each row", async () => {
      const mui = declared("mui-dashboard");
      const rows = mui.rows.map(({ text }) => ({ text }));
      await expect(add("mui-dashboard", { ...mui, rows })).rejects.toThrow(
        "The list's rows have data-id, so each new row needs its record's key.",
      );
    });

    it("a selector that doesn't find exactly one list", async () => {
      const inbox = declared("shadcn-inbox");
      await expect(
        add("shadcn-inbox", { ...inbox, list: "[data-slot=sidebar-group-content]" }),
      ).rejects.toThrow("finds 2 elements, not the one list to add rows to");
    });
  });
});
