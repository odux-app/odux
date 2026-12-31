import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture, type Translation } from "../fixtures.ts";
import { onFreshPage } from "../harness/harness.ts";
import { translate, translateLangKept } from "./translate.ts";

// The translations on the fixtures they were written for. What a language
// switch does to the engine and the baselines is in the benchmark's tables,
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

/** The fixture with its translation's texts changed, to check what the mutation refuses. */
function withText(name: string, change: (text: Translation["text"]) => Translation["text"]) {
  const page = fixture(name);
  const { translation } = page.declares;
  if (!translation) throw new Error(`${name} declares no translation`);
  return {
    ...page,
    declares: { ...page.declares, translation: { ...translation, text: change(translation.text) } },
  };
}

/** Each step's text, accessible name and attributes other than the label's, and the page's lang. */
const read = (page: Page) =>
  page.evaluate(() => ({
    lang: document.documentElement.getAttribute("lang"),
    steps: Array.from(document.querySelectorAll("[data-bench-step]"), (element) => ({
      step: element.getAttribute("data-bench-step"),
      name: window.dapEngine.computeAccessibleName(element),
      text: element.textContent.replace(/\s+/g, " ").trim(),
      tag: element.localName,
      classes: element.className,
    })),
    body: document.body.innerText,
  }));

async function translated(page: Fixture, mutation = translate) {
  return onFreshPage(browser, scripts, page, async (opened) => {
    const before = await read(opened);
    const outcome = await mutation.apply({ page: opened, fixture: page, seed: 1 });
    return { outcome, before, after: await read(opened) };
  });
}

describe("translate", () => {
  it("translates every label the app writes, and leaves its records' data", async () => {
    const { outcome, after } = await translated(fixture("invoices"));
    expect(outcome).toBe("applied");
    const step = (name: string) => after.steps.find(({ step }) => step === name);
    expect(step("export")?.text).toBe("Rechnungen exportieren");
    expect(step("customers")?.text).toBe("Kunden");
    // An icon button's name is an attribute.
    expect(step("help")?.name).toBe("Hilfe");
    // The customers and the invoices' numbers are the records', and stay.
    expect(after.body).toContain("Glacier Yoga");
    expect(after.body).toContain("INV-1041");
    // An amount is written the German way.
    expect(after.body).toContain("1.200,00 €");
    expect(after.body).not.toContain("€1,200.00");
  });

  it("changes only the text: every element keeps its tag, classes and marker", async () => {
    const { before, after } = await translated(fixture("tailwind-users"));
    expect(after.steps.map(({ step, tag, classes }) => ({ step, tag, classes }))).toEqual(
      before.steps.map(({ step, tag, classes }) => ({ step, tag, classes })),
    );
  });

  it("translates a text only in full, so Save in Save and add another isn't translated alone", async () => {
    const { after } = await translated(fixture("django-admin-invoice"));
    const name = (step: string) => after.steps.find((each) => each.step === step)?.name;
    expect(name("save")).toBe("Sichern");
    expect(name("save-add-another")).toBe("Sichern und neu hinzufügen");
    expect(name("save-continue")).toBe("Sichern und weiter bearbeiten");
  });

  it("keeps a label the language writes the same, such as Status", async () => {
    const { outcome, after } = await translated(fixture("shadcn-tasks"));
    expect(outcome).toBe("applied");
    const step = (name: string) => after.steps.find(({ step }) => step === name);
    expect(step("status-filter")?.text).toBe("Status");
    expect(step("priority-filter")?.text).toBe("Priorität");
  });

  it("says the new language in <html lang>", async () => {
    const { before, after } = await translated(fixture("django-admin-invoice"));
    expect(before.lang).toBe("en-us");
    expect(after.lang).toBe("de");
  });

  it("translates every fixture, each one's every text found on its page", async () => {
    const apps = fixtures.filter(({ kind }) => kind === "app");
    for (const page of apps) {
      const outcome = await onFreshPage(browser, scripts, page, (opened) =>
        translate.apply({ page: opened, fixture: page, seed: 1 }),
      );
      expect(outcome, page.name).toBe("applied");
    }
  });

  it("refuses a translation with a text the page doesn't show", async () => {
    const page = withText("invoices", (text) => ({ ...text, "Archive invoices": "Archivieren" }));
    await expect(translated(page)).rejects.toThrow(/doesn't show: "Archive invoices"/);
  });

  it("refuses a translation that leaves a step's label as it was", async () => {
    const page = withText("invoices", (text) =>
      Object.fromEntries(Object.entries(text).filter(([from]) => from !== "Export invoices")),
    );
    await expect(translated(page)).rejects.toThrow(/leaves the label of export as it was/);
  });

  it("has nothing to change on a case page", async () => {
    const page = fixtures.find(({ kind }) => kind === "case");
    if (!page) throw new Error("No case page");
    const { outcome } = await translated(page);
    expect(outcome).toBe("not_applicable");
  });
});

describe("translate-lang-kept", () => {
  it("translates the page as translate does, and leaves <html lang> as the template wrote it", async () => {
    const page = fixture("django-admin-invoice");
    const [kept, updated] = [
      await translated(page, translateLangKept),
      await translated(page, translate),
    ];
    expect(kept.outcome).toBe("applied");
    expect(kept.after.lang).toBe("en-us");
    expect(kept.after.steps).toEqual(updated.after.steps);
    expect(kept.after.body).toBe(updated.after.body);
  });
});
