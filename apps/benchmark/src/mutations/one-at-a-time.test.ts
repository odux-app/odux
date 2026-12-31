import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { onFreshPage, type StepMutation } from "../harness/harness.ts";
import type { CapturedStep, StepChange } from "../results.ts";
import { relabel } from "./relabel.ts";
import { remove } from "./remove.ts";

// The mutations that change one step at a time, on the fixtures that
// declare their rewrites. The parity check (parity.test.ts) covers what each
// change does to the engine and the baselines, and harness.test.ts how the
// harness gives each change a page of its own.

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

function open<T>(name: string, use: (page: Page) => Promise<T>): Promise<T> {
  return onFreshPage(browser, scripts, fixture(name), use);
}

const capture = (name: string): Promise<CapturedStep[]> =>
  open(name, (page) => page.evaluate(() => window.dapBench.captureSteps()));

/**
 * Makes the mutation's nth change to the step on a fresh page, and reads
 * the page before and after.
 */
async function change<T>(
  mutation: StepMutation,
  name: string,
  step: string,
  read: (page: Page) => Promise<T>,
  nth = 0,
): Promise<{ change: StepChange | "not_applicable"; before: T; after: T }> {
  const planned = mutation.changes(fixture(name), await capture(name));
  const forStep = planned.filter((p) => p.step === step)[nth];
  if (!forStep) throw new Error(`${mutation.name} makes no change ${nth} to ${name}'s ${step}`);
  return open(name, async (page) => {
    const before = await read(page);
    const made = await forStep.apply({ page, fixture: fixture(name), seed: 1 });
    return { change: made, before, after: await read(page) };
  });
}

const stepHtml = (step: string) => (page: Page) =>
  page.evaluate((s) => document.querySelector(`[data-bench-step="${s}"]`)?.outerHTML ?? null, step);

const stepName = (step: string) => (page: Page) =>
  page.evaluate((s) => {
    const element = document.querySelector(`[data-bench-step="${s}"]`);
    return element ? (window.dapEngine.computeAccessibleName(element) ?? null) : null;
  }, step);

describe("relabel", () => {
  it("rewords the step's label and leaves its classes, place and marker", async () => {
    const {
      change: made,
      before,
      after,
    } = await change(relabel, "relabel", "save", stepHtml("save"));
    expect(before).toBe(
      '<button class="btn btn-primary" type="submit" data-bench-step="save">Save</button>',
    );
    expect(after).toBe(before?.replace(">Save<", ">Save changes<"));
    expect(made).toEqual({
      type: "relabel",
      step: "save",
      from: "Save",
      to: "Save changes",
      kind: "adds_words",
      restyled: false,
      stableId: false,
    });
  });

  // Each source a browser names an element from, on the fixture that has it.
  it.each([
    ["aria-label", "account-settings", "close", "Dismiss settings"],
    ["aria-labelledby", "account-settings", "weekly-digest", "Weekly summary"],
    ["a <label for>", "invoices", "status", "Payment status"],
    ["an image's alt in a <label>", "django-admin-invoices", "search", "Search invoices"],
    ["a submit input's value", "django-admin-invoice", "save", "Save invoice"],
    ["a placeholder", "semantic-ui-inbox", "search-mail", "Search mail…"],
    ["hidden text", "tailwind-users", "notifications", "View all notifications"],
  ])("rewords a label that comes from %s", async (_source, name, step, reworded) => {
    const { after } = await change(relabel, name, step, stepName(step));
    expect(after).toBe(reworded);
  });

  it("says when the step's element has a stable id", async () => {
    const { change: made } = await change(
      relabel,
      "django-admin-invoice",
      "save",
      stepName("save"),
    );
    expect(made).toMatchObject({ stableId: true });
  });

  // Flowbite's table has an Edit user button on each of its 20 rows. A
  // release rewords the row template, so all of them change at once.
  it("rewords the step's lookalikes with it, as a release rewords a template", async () => {
    const editButtons = (page: Page) =>
      page.evaluate(() =>
        Array.from(
          document.querySelectorAll("button[data-modal-target=edit-user-modal]"),
          (button) => button.textContent.trim(),
        ),
      );
    const { before, after } = await change(relabel, "tailwind-users", "edit-user", editButtons);
    expect(new Set(before)).toEqual(new Set(["Edit user"]));
    expect(after).toEqual(before.map(() => "Edit User"));
  });

  it("makes a restyled rewrite a second change, with the classes swapped too", async () => {
    const plain = await change(relabel, "invoices", "new-invoice", stepHtml("new-invoice"), 0);
    const restyled = await change(relabel, "invoices", "new-invoice", stepHtml("new-invoice"), 1);
    expect(plain.change).toMatchObject({ restyled: false, kind: "swaps_words" });
    expect(plain.after).toContain('class="btn btn-primary"');
    expect(restyled.change).toMatchObject({ restyled: true, kind: "swaps_words" });
    expect(restyled.after).toContain('class="btn btn-accent"');
    expect(restyled.after).toContain("Create invoice");
  });

  describe("refuses", () => {
    const reword = (name: string, step: string, from: string, to: string, lookalikes?: string) =>
      open(name, (page) =>
        page.evaluate(([s, c, l]) => window.dapBench.rewordLabel(s, c, l), [
          step,
          { from, to },
          lookalikes,
        ] as const),
      );

    it("a rewrite whose text isn't in the label", async () => {
      await expect(reword("relabel", "save", "Submit", "Send")).rejects.toThrow(
        `"Submit" isn't in the label of step "save"`,
      );
    });

    // Django's Go button has a title, but its text names it, so a rewrite of
    // the title shows nowhere a user reads.
    it("a rewrite that changes neither the name nor the text", async () => {
      await expect(
        reword("django-admin-invoices", "go", "Run the selected action", "Run it"),
      ).rejects.toThrow(`changed neither the name nor the text of step "go"`);
    });

    // The selector finds the step itself and nothing else.
    it("a lookalike selector that finds no other element", async () => {
      await expect(
        reword("invoices", "export", "Export", "Download", "[data-bench-step=export]"),
      ).rejects.toThrow(`"[data-bench-step=export]" finds no lookalike of step "export"`);
    });

    it("a restyle of a class the element doesn't have", async () => {
      const swap = open("invoices", (page) =>
        page.evaluate(() =>
          window.dapBench.swapClasses("export", [{ from: "btn-primary", to: "btn-accent" }]),
        ),
      );
      await expect(swap).rejects.toThrow(`step "export" has no class "btn-primary" to swap`);
    });

    it("a page.ts that leaves out a step or names one that isn't on the page", async () => {
      const steps = await capture("relabel");
      const declaring = { ...fixture("relabel"), declares: { relabel: { submit: null } } };
      expect(() => relabel.changes(declaring, steps)).toThrow(
        "Missing: save. Not steps on the page: submit.",
      );
    });

    it("a fixture that declares no rewrites, though a case page may", async () => {
      const steps = await capture("relabel");
      const app = { ...fixture("relabel"), kind: "app", declares: {} } as const;
      expect(() => relabel.changes(app, steps)).toThrow("relabel declares no relabel");
      expect(relabel.changes({ ...app, kind: "case" }, steps)).toEqual([]);
    });
  });
});

describe("remove", () => {
  it("removes each step in turn, one change per step", async () => {
    const steps = await capture("invoices");
    const planned = remove.changes(fixture("invoices"), steps);
    expect(planned.map(({ step }) => step)).toEqual(steps.map(({ step }) => step));
  });

  // The toolbar holds Export, Import and New invoice. With Export gone,
  // Import is the toolbar's first child, where Export's path points.
  it("says a neighbour slid into the slot when the positional path finds another element", async () => {
    const { change: made, after } = await change(remove, "invoices", "export", stepHtml("export"));
    expect(after).toBeNull();
    expect(made).toEqual({ type: "removal", step: "export", slot: "taken", stableId: false });
  });

  it("says the slot is empty when nothing took it", async () => {
    const { change: made } = await change(
      remove,
      "invoices",
      "new-invoice",
      stepHtml("new-invoice"),
    );
    expect(made).toMatchObject({ slot: "empty" });
  });

  it("says when the removed element had a stable id", async () => {
    const { change: made } = await change(remove, "invoices", "search", stepHtml("search"));
    expect(made).toMatchObject({ stableId: true });
  });
});
