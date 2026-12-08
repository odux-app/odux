import { chromium } from "playwright";
import { beforeAll, describe, expect, it } from "vitest";
import { listFixtures, type Fixture } from "./fixtures.ts";
import { bundlePageScripts } from "./bundle.ts";
import { onFreshPage, runBenchmark, type Mutation } from "./harness.ts";
import { identity } from "./mutations/identity.ts";
import { selectorOf } from "./playwright.ts";
import type { BenchmarkResults, TestTool, Verdict } from "./results.ts";

// The test automation tools as baselines (ODUX-163), on the invoices fixture,
// with changes written here to reach each rule the tools' runners follow.
// src/page/baselines/README.md says how each tool is run.

async function invoices(): Promise<Fixture> {
  const fixture = (await listFixtures()).find(({ name }) => name === "invoices");
  if (!fixture) throw new Error("No invoices fixture");
  return fixture;
}

/** Runs a script in the page, as most mutations will. */
function inPage(name: string, script: () => void): Mutation {
  return { name, apply: ({ page }) => page.evaluate(script).then(() => "applied") };
}

// A release renames Export invoices: Playwright's locator is the button's
// role and name, so it finds nothing.
const reworded = inPage("export reworded", () => {
  const button = document.querySelector("[data-bench-step=export]");
  if (button) button.textContent = "Download invoices";
});

// A second Help button, as a page that adds a help widget gets. Every tool's
// locator for Help matches both.
function helpCopied(where: "before" | "after"): Mutation {
  return {
    name: `help copied ${where}`,
    apply: ({ page }) =>
      page
        .evaluate((at) => {
          const help = document.querySelector("[data-bench-step=help]");
          const copy = help?.cloneNode(true);
          if (!(copy instanceof Element)) return;
          copy.removeAttribute("data-bench-step");
          if (at === "before") document.body.prepend(copy);
          else document.body.append(copy);
        }, where)
        .then(() => "applied"),
  };
}

// The Status filter's id renamed, as a rebuild of a form may. Selenium IDE's
// first locator for it is its id. Its name still finds it.
const statusRenamed = inPage("status id renamed", () => {
  const select = document.querySelector("[data-bench-step=status]");
  if (select) select.id = "status-filter";
});

describe("the test automation tools", () => {
  let results: BenchmarkResults;
  beforeAll(async () => {
    results = await runBenchmark({
      fixtures: [await invoices()],
      mutations: [identity, reworded, helpCopied("before"), helpCopied("after"), statusRenamed],
      seed: 7,
    });
  }, 60_000);

  const verdicts = (mutation: string, step: string): Record<TestTool, Verdict | undefined> => {
    const verdict = (tool: TestTool) =>
      results.rows.find((r) => r.mutation === mutation && r.step === step && r.engine === tool)
        ?.verdict;
    return {
      playwright: verdict("playwright"),
      "selenium-ide": verdict("selenium-ide"),
      cypress: verdict("cypress"),
    };
  };
  const selectorFor = (step: string, tool: TestTool) => {
    const row = results.rows.find(
      (r) => r.mutation === "identity" && r.step === step && r.engine === tool,
    );
    return row && "selector" in row ? row.selector : undefined;
  };

  it("finds every step on the unchanged page", () => {
    const tools = results.rows.filter(
      ({ mutation, engine }) =>
        mutation === "identity" && ["playwright", "selenium-ide", "cypress"].includes(engine),
    );
    expect(tools).toHaveLength(3 * 7);
    expect(tools.filter(({ verdict }) => verdict !== "right")).toEqual([]);
  });

  it("records Playwright's locator as its code generator writes it", () => {
    expect(selectorFor("export", "playwright")).toBe(
      'internal:role=button[name="Export invoices"i]',
    );
    expect(selectorFor("search", "playwright")).toBe(
      'internal:testid=[data-testid="invoice-search"s]',
    );
  });

  it("leaves Playwright with nothing once the label is reworded", () => {
    expect(verdicts("export reworded", "export")).toEqual({
      playwright: "nothing",
      "selenium-ide": "right",
      cypress: "right",
    });
  });

  it("shows nothing for Playwright and Cypress where their locator matches two elements", () => {
    expect(selectorFor("help", "cypress")).toBe(".icon-button");
    expect(verdicts("help copied after", "help")).toMatchObject({
      playwright: "nothing",
      cypress: "nothing",
    });
  });

  it("takes Selenium IDE's first match, the step's or the copy before it", () => {
    expect(selectorFor("help", "selenium-ide")).toBe("css=.icon-button");
    expect(verdicts("help copied after", "help")["selenium-ide"]).toBe("right");
    expect(verdicts("help copied before", "help")["selenium-ide"]).toBe("wrong");
  });

  it("plays Selenium IDE's first locator only, though a later one still finds the element", () => {
    expect(selectorFor("status", "selenium-ide")).toBe("id=status");
    expect(verdicts("status id renamed", "status")["selenium-ide"]).toBe("nothing");
  });

  it("records no locator that names the marker, which a tool would take for the element's", async () => {
    // With the markers on, Selenium IDE's data-attribute builder names the
    // marker, because it is Export's only data attribute.
    const [browser, scripts, fixture] = await Promise.all([
      chromium.launch(),
      bundlePageScripts(),
      invoices(),
    ]);
    try {
      const withMarker = await onFreshPage(browser, scripts, fixture, (page) =>
        page.evaluate(() => {
          const button = document.querySelector("[data-bench-step=export]");
          return button && window.dapBench.seleniumLocator(button);
        }),
      );
      expect(withMarker).toBe('css=[data-bench-step="export"]');
    } finally {
      await browser.close();
    }
    const tools = results.rows.filter(
      ({ mutation, engine }) =>
        mutation === "identity" && ["playwright", "selenium-ide", "cypress"].includes(engine),
    );
    for (const row of tools) {
      expect("selector" in row && row.selector).not.toContain("data-bench-step");
    }
    expect(selectorFor("export", "selenium-ide")).toBe("css=.toolbar > button:nth-of-type(1)");
  });
});

describe("selectorOf", () => {
  it("reads the selector Playwright keeps in a locator's private field", async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      expect(selectorOf(page.locator("#save"))).toBe("#save");
      expect(selectorOf(page.getByRole("button", { name: "Save" }))).toBe(
        'internal:role=button[name="Save"i]',
      );
    } finally {
      await browser.close();
    }
  });
});
