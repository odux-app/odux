import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "./bundle.ts";
import { listFixtures, type Fixture } from "./fixtures.ts";
import { captureOn, onFreshPage, runBenchmark, type PageMutation } from "./harness.ts";
import { identity } from "./mutations/identity.ts";
import { virtualize, virtualizeScrolled } from "./mutations/virtualize.ts";
import type { BenchmarkResults } from "./results.ts";

// shadcn-inbox-virtualized: the inbox whose list of 120 emails is
// virtualized as it loads, as once a team has virtualized it. Its author
// captured each email on the virtualized list, after scrolling to it.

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

const onLoad = () => fixture("shadcn-inbox-virtualized");

describe("listFixtures", () => {
  it("lists a fixture that declares a long list a second time, virtualized as it loads", () => {
    const inbox = fixture("shadcn-inbox");
    expect(onLoad()).toEqual({
      ...inbox,
      name: "shadcn-inbox-virtualized",
      virtualizedOnLoad: true,
    });
    expect(inbox).not.toHaveProperty("virtualizedOnLoad");
  });

  it("lists no other fixture twice", () => {
    expect(fixtures.filter((f) => f.virtualizedOnLoad).map(({ name }) => name)).toEqual([
      "shadcn-inbox-virtualized",
    ]);
  });
});

describe("capture", () => {
  const capture = () =>
    onFreshPage(browser, scripts, onLoad(), (page) => captureOn(page, onLoad()));

  it("captures every step, the ones on rows last, in the list's order", async () => {
    const steps = (await capture()).map(({ step }) => step);
    expect(steps).toHaveLength(12);
    expect(steps.slice(-4)).toEqual(["email-3", "email-10", "email-60", "email-110"]);
  });

  // Scrolled to the middle of the view, an email is the ninth row on the
  // page: three in view above it, and five more above those.
  it("captures each email after scrolling to it: its number in the list, and a selector for its slot", async () => {
    const rows = Object.fromEntries(
      (await capture()).map(({ step, fingerprint, selectors }) => [
        step,
        {
          row: fingerprint.signals.row,
          slot: /:nth-child\((\d+)\)$/.exec(selectors["css-selector"])?.[1],
        },
      ]),
    );
    const numbered = (value: number, place: number) => ({
      depth: 0,
      place,
      index: { kind: "list_index", value },
    });
    // Email 3 is as far up as the list scrolls.
    expect(rows["email-3"]).toEqual({ row: numbered(2, 2), slot: "3" });
    expect(rows["email-10"]).toEqual({ row: numbered(9, 8), slot: "9" });
    expect(rows["email-60"]).toEqual({ row: numbered(59, 8), slot: "9" });
    expect(rows["email-110"]).toEqual({ row: numbered(109, 8), slot: "9" });
  });
});

describe("a mutation", () => {
  /** Email 3 deleted from the inbox, as a user deletes it. */
  const email3Deleted: PageMutation = {
    name: "email 3 deleted",
    apply: async ({ page }) => {
      await page.evaluate(() => document.querySelector("[data-bench-step=email-3]")?.remove());
      return "applied";
    },
  };

  let results: BenchmarkResults;
  beforeAll(async () => {
    results = await runBenchmark({
      fixtures: [onLoad()],
      mutations: [identity, virtualize, virtualizeScrolled, email3Deleted],
      seed: 1,
    });
  }, 60_000);

  /** Whether each email's row is on the page, as the engine's rows under the mutation say. */
  const onPage = (mutation: string, scrolledTo: string | null = null) =>
    Object.fromEntries(
      results.rows
        .filter(
          (row) =>
            row.engine === "fingerprint" &&
            row.mutation === mutation &&
            (row.change?.step ?? null) === scrolledTo &&
            row.step.startsWith("email-"),
        )
        .map(({ step, expected }) => [step, expected !== null]),
    );

  it("finds the unchanged page with the list at the top", () => {
    expect(onPage("identity")).toEqual({
      "email-3": true,
      "email-10": true,
      "email-60": false,
      "email-110": false,
    });
  });

  it("names the fixture in the results as one virtualized on load", () => {
    expect(results.virtualizedOnLoad).toEqual(["shadcn-inbox-virtualized"]);
  });

  // The unchanged page is the virtualize mutation's page already.
  it("leaves virtualize with nothing to change", () => {
    expect(results.notApplicable).toEqual([
      { fixture: "shadcn-inbox-virtualized", mutation: "virtualize" },
    ]);
  });

  it("scrolls the list to each email's row under virtualize-scrolled", () => {
    expect(onPage("virtualize-scrolled", "email-60")).toEqual({
      "email-3": false,
      "email-10": false,
      "email-60": true,
      "email-110": false,
    });
  });

  // The mutation changes the page, and then the app draws its list: with
  // email 3 gone, the list is drawn from the 119 left, at the top.
  it("changes the page before the list is virtualized", () => {
    expect(onPage("email 3 deleted")).toEqual({
      "email-3": false,
      "email-10": true,
      "email-60": false,
      "email-110": false,
    });
  });
});
