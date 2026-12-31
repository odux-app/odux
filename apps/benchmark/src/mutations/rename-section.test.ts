import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { captureOn, onFreshPage } from "../harness/harness.ts";
import type { CapturedStep } from "../results.ts";
import { renameSection } from "./rename-section.ts";

// The rename on fixtures whose sections are named both ways: Bootstrap's
// share dialog by its heading (aria-labelledby), Flowbite's sidebar by its
// aria-label. What it does to the engine and the baselines is in the
// benchmark's tables, and in the parity, miss and flag checks.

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

/** Each step's named sections, as capture reads them, and its element's markup. */
const sectionsAndSteps = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-bench-step]"), (element) => ({
      step: element.getAttribute("data-bench-step"),
      sections: (window.dapEngine.captureFingerprint(element).signals.containerChain ?? []).flatMap(
        ({ name }) => (name ? [name] : []),
      ),
      html: element.outerHTML,
    })),
  );

/** Renames the section named `from`, as the mutation plans it from the page's own capture. */
async function rename(name: string, from: string) {
  const page = fixture(name);
  return onFreshPage(browser, scripts, page, async (opened) => {
    const steps = await captureOn(opened, page);
    const change = renameSection
      .changes(page, steps)
      .find((_, index) => page.declares.sections?.[index]?.from === from);
    if (!change) throw new Error(`${name} declares no rename of ${from}`);
    const before = await sectionsAndSteps(opened);
    const outcome = await change.apply({ page: opened, fixture: page, seed: 1 });
    return { outcome, before, after: await sectionsAndSteps(opened) };
  });
}

describe("rename-section", () => {
  it("renames a dialog named by its heading, and nothing else", async () => {
    const { outcome, before, after } = await rename("bootstrap-dashboard", "Share this dashboard");
    expect(outcome).toEqual({
      type: "section",
      step: null,
      from: "Share this dashboard",
      to: "Share dashboard",
    });
    const inDialog = before.filter(({ sections }) => sections.includes("Share this dashboard"));
    expect(inDialog.length).toBeGreaterThan(0);
    for (const { step, sections, html } of after) {
      const was = before.find((each) => each.step === step);
      expect(sections).toEqual(
        was?.sections.map((name) => (name === "Share this dashboard" ? "Share dashboard" : name)),
      );
      expect(html).toBe(was?.html);
    }
  });

  it("renames a landmark named by its aria-label", async () => {
    const { after } = await rename("tailwind-users", "Sidebar");
    const navUsers = after.find(({ step }) => step === "nav-users");
    expect(navUsers?.sections).toEqual(["Main menu"]);
  });

  it("throws for a name no section on the page has", async () => {
    await expect(
      onFreshPage(browser, scripts, fixture("invoices"), (page) =>
        page.evaluate(() => window.dapBench.renameSection({ from: "Billing", to: "Payments" })),
      ),
    ).rejects.toThrow('No section on the page is named "Billing"');
  });

  it("asks a fixture to declare a rename for each named section its steps sit in", () => {
    const invoices = fixture("invoices");
    const inAnother: CapturedStep = {
      step: "export",
      fingerprint: { signals: { role: "button", containerChain: [{ role: "form", name: "Tax" }] } },
      selectors: {
        "css-selector": "",
        "absolute-xpath": "",
        "nth-child-path": "",
        playwright: null,
        "selenium-ide": null,
        cypress: null,
      },
    };
    expect(() => renameSection.changes(invoices, [inAnother])).toThrow(
      "Missing: Tax. No step sits in: Main, Filter invoices.",
    );
  });

  it("has nothing to change on a case page that declares none", () => {
    expect(renameSection.changes(fixture("relabel"), [])).toEqual([]);
  });
});
