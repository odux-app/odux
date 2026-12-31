// Playwright as a baseline (ODUX-163): the locator its code generator writes
// for a step's element, looked up again on the changed page as a test looks
// it up. Playwright records and finds elements from Node, through its own
// API, so this is the one baseline run from here. The others are recorded
// and looked up in the page (src/page/baselines).
import type { FrameLocator, Locator, Page } from "playwright";
import {
  marker,
  type CapturedStep,
  type ElementSummary,
  type SelectorResult,
  type StepResult,
} from "../results.ts";

/**
 * Records Playwright's locator for each step, on the page as it is now:
 * `locator.normalize()`, whose documentation says it gives the locator "the
 * same way codegen does", such as `getByRole('button', { name: 'Export'
 * })`. A step inside an iframe gets the frame locator codegen writes for it.
 *
 * Playwright is pointed at each step's element by the CSS selector the
 * harness recorded for it. Then every marker is taken off the page while it
 * writes its locators, as for the other tools, so none can name one. A
 * locator that doesn't find the step's element alone on the page it was
 * recorded on is none.
 */
export async function recordPlaywright(
  page: Page,
  steps: readonly CapturedStep[],
): Promise<CapturedStep[]> {
  const picked = await Promise.all(steps.map((step) => pointAt(page, step)));
  await page.evaluate(() => window.dapBench.hideMarkers());
  let written: (string | null)[];
  try {
    written = await Promise.all(picked.map(write));
  } finally {
    await page.evaluate(() => window.dapBench.showMarkers());
  }
  return Promise.all(
    steps.map(async (step, i) => {
      const selector = written[i] ?? null;
      if (selector?.includes(marker)) {
        throw new Error(
          `Playwright's locator for step "${step.step}" reads the marker: ${selector}`,
        );
      }
      const found = selector === null ? [] : await matches(page, selector);
      const finds = found.length === 1 && found[0]?.step === step.step;
      return { ...step, selectors: { ...step.selectors, playwright: finds ? selector : null } };
    }),
  );
}

/**
 * A locator for the step's element alone: the first match of the CSS
 * selector the harness recorded for it, which is that element, as the CSS
 * baseline finds it. The selector may match more: Account settings' two
 * switches share `button.css-tokvmb`.
 */
async function pointAt(
  page: Page,
  { step, selectors, frames = [] }: CapturedStep,
): Promise<Locator> {
  let scope: Page | FrameLocator = page;
  for (const frame of frames) scope = scope.locator(frame).contentFrame();
  const locator = scope.locator(selectors["css-selector"]).first();
  const marked = await locator.getAttribute(marker, { timeout: 1000 }).catch(() => null);
  if (marked !== step) {
    throw new Error(
      `The CSS selector recorded for step "${step}" finds another element first in Playwright, ` +
        "so Playwright can't be pointed at the step's.",
    );
  }
  return locator;
}

/** Playwright's locator for the element, or null where it makes none. */
async function write(picked: Locator): Promise<string | null> {
  let normalized: Locator;
  try {
    normalized = await picked.normalize();
  } catch {
    return null;
  }
  return selectorOf(normalized);
}

/**
 * The selector a locator holds, which `page.locator` takes, such as
 * `internal:role=button[name="Export"i]`. Playwright's public API gives a
 * locator's code (`toString`), never its selector, so it is read from the
 * private `_selector` field, and a test fails if an upgrade removes it
 * (test-tools.test.ts).
 */
export function selectorOf(locator: Locator): string {
  const selector: unknown = Reflect.get(locator, "_selector");
  if (typeof selector !== "string") {
    throw new Error("Playwright's Locator has no _selector field: read it some other way.");
  }
  return selector;
}

/** Every element the selector matches on the page as it is now, iframes included. */
async function matches(page: Page, selector: string): Promise<ElementSummary[]> {
  const found = await page
    .locator(selector)
    .evaluateAll((elements) => elements.map((element) => window.dapBench.summary(element)));
  return found.filter((summary) => summary !== null);
}

/**
 * Looks each step up with Playwright on the page as it is now, and grades
 * it as the page grades the others: right only on the element marked for
 * the step. One match is the element. Several show nothing, since an action
 * on the locator stops with a strict mode violation and never takes the
 * first. `inPage` is the page's own rows for the same look, which say where
 * each step's element is.
 */
export async function lookUpPlaywright(
  page: Page,
  steps: readonly CapturedStep[],
  inPage: readonly StepResult[],
): Promise<SelectorResult[]> {
  const expected = new Map(
    inPage.flatMap((row) =>
      row.engine === "fingerprint" ? [[row.step, row.expected] as const] : [],
    ),
  );
  return Promise.all(
    steps.map(async ({ step, selectors }): Promise<SelectorResult> => {
      const selector = selectors.playwright;
      const found = selector === null ? [] : await matches(page, selector);
      const [only] = found.length === 1 ? found : [];
      return {
        engine: "playwright",
        step,
        selector,
        expected: expected.get(step) ?? null,
        verdict: only ? (only.step === step ? "right" : "wrong") : "nothing",
        found: only ?? null,
      };
    }),
  );
}
