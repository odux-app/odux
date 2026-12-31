import { chromium } from "playwright";
import { beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { captureOn, onFreshPage, type Mutation } from "../harness/harness.ts";
import { identity } from "../harness/identity.ts";
import type { ProductResult, ResultRow } from "../results.ts";
import { runProduct } from "./looks.ts";
import { madeUp } from "./made-up.ts";
import type { Guides } from "./product.ts";

// The product runner on the invoices fixture, with the made-up product, so
// the test needs none running.

/** What Usertour's picker saved for Export invoices: the toolbar's first button. */
const selector = ".toolbar > button:nth-of-type(1)";

function inPage(name: string, change: () => void): Mutation {
  return { name, apply: ({ page }) => page.evaluate(change).then(() => "applied") };
}

// Export is removed, and the selector now finds Import, the next button.
const exportRemoved = inPage("export removed", () => {
  document.querySelector("[data-bench-step=export]")?.remove();
});

// The toolbar is removed, and the selector finds nothing.
const toolbarRemoved = inPage("toolbar removed", () => {
  document.querySelector("[role=toolbar]")?.remove();
});

// Changes nothing, and says what it changed, as renumber-ids says how many
// ids it moved.
const renumbered = { type: "renumber", step: null, by: 2, ids: 5 } as const;
const recordsItsChange: Mutation = {
  name: "records its change",
  apply: () => Promise.resolve(renumbered),
};

type ProductRow = ResultRow & ProductResult;

describe("runProduct", () => {
  let fixture: Fixture;
  let rows: readonly ResultRow[];
  let unread: readonly string[];
  const row = (mutation: string, step: string) =>
    rows.find((r): r is ProductRow => r.mutation === mutation && r.step === step);

  beforeAll(async () => {
    const found = (await listFixtures()).find(({ name }) => name === "invoices");
    if (!found) throw new Error("No invoices fixture");
    fixture = found;
    // A guide for Export only. The other steps have none, as a step the
    // product's picker can't pick has none.
    const browser = await chromium.launch();
    const steps = await onFreshPage(browser, await bundlePageScripts(), fixture, (page) =>
      captureOn(page, fixture),
    ).finally(() => browser.close());
    const guides: Guides = {
      invoices: {
        ...Object.fromEntries(steps.map(({ step }) => [step, null])),
        export: { selector, started: selector },
      },
    };
    ({ rows, unread } = await runProduct({
      product: madeUp(guides),
      fixtures: [fixture],
      mutations: [identity, exportRemoved, toolbarRemoved, recordsItsChange],
      seed: 1,
      shownBy: "started",
      jobs: 8,
    }));
  }, 120_000);

  it("gives the product one row per step and mutation, as the engine has", () => {
    expect(unread).toEqual([]);
    const steps = new Set(rows.map(({ step }) => step));
    expect(rows).toHaveLength(4 * steps.size);
    expect(rows.every(({ engine }) => engine === "usertour")).toBe(true);
  });

  it("records on its rows what a mutation of the whole page says it changed", () => {
    const under = rows.filter(({ mutation }) => mutation === recordsItsChange.name);
    expect(under.length).toBeGreaterThan(0);
    expect(under.every(({ change }) => change === renumbered)).toBe(true);
    expect(row("identity", "export")?.change).toBeNull();
  });

  it("reads the tooltip on the unchanged page as the right element, with what the picker saved", () => {
    expect(row("identity", "export")).toMatchObject({
      selector,
      verdict: "right",
      found: { step: "export" },
      among: 1,
      reported: false,
    });
  });

  // The selector finds Import once Export is gone. The product can't know
  // it is another button, so it records nothing for its author.
  it("reads a tooltip on the next button as wrong, which the product didn't report", () => {
    expect(row("export removed", "export")).toMatchObject({
      expected: null,
      verdict: "wrong",
      found: { step: "import" },
      reported: false,
    });
  });

  it("counts no tooltip after the wait as nothing, reported where the product recorded it", () => {
    expect(row("toolbar removed", "export")).toMatchObject({
      expected: null,
      verdict: "nothing",
      found: null,
      among: 0,
      reported: true,
    });
  });

  it("counts a step with no guide as nothing, with no selector", () => {
    expect(row("identity", "search")).toMatchObject({
      selector: null,
      expected: { step: "search" },
      verdict: "nothing",
      reported: false,
    });
  });
});
