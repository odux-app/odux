import { defaultThresholds, defaultWeights, type Tuning } from "@odux/engine-core";
import { chromium } from "playwright";
import { beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts } from "./bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { load, onFreshPage, runBenchmark, type Mutation, type StepMutation } from "./harness.ts";
import { identity } from "./identity.ts";
import { relabel } from "../mutations/relabel.ts";
import { remove } from "../mutations/remove.ts";
import type { Baseline, BenchmarkResults, ResultRow, SimpleRecorder } from "../results.ts";
import { baselineNames, engines } from "../tables/tally.ts";

// The harness on the invoices fixture, with mutations written here to reach
// each way a step can be graded. The real mutations are in src/mutations.

async function invoices(): Promise<Fixture> {
  const fixture = (await listFixtures()).find(({ name }) => name === "invoices");
  if (!fixture) throw new Error("No invoices fixture");
  return fixture;
}

function run(...mutations: Mutation[]) {
  return invoices().then((fixture) => runBenchmark({ fixtures: [fixture], mutations, seed: 7 }));
}

/** Runs a script in the page, as most mutations will. */
function inPage(name: string, script: () => void): Mutation {
  return { name, apply: ({ page }) => page.evaluate(script).then(() => "applied") };
}

const exportRemoved = inPage("export removed", () => {
  document.querySelector("[data-bench-step=export]")?.remove();
});

// Export is removed and Import renamed after it, so a step for Export finds
// a button that looks just like it: one the fixture marks as Import.
const importRenamedExport = inPage("import renamed export", () => {
  document.querySelector("[data-bench-step=export]")?.remove();
  const button = document.querySelector("[data-bench-step=import]");
  if (button) button.textContent = "Export invoices";
});

const seeds: number[] = [];
const recordsSeed: Mutation = {
  name: "records seed",
  apply: ({ seed }) => {
    seeds.push(seed);
    return Promise.resolve("applied");
  },
};

type FingerprintRow = Extract<ResultRow, { engine: "fingerprint" }>;
type SelectorRow = Extract<ResultRow, { engine: Baseline }>;

describe("grading", () => {
  let rows: readonly ResultRow[];
  const row = (mutation: string, step: string) =>
    rows.find(
      (r): r is FingerprintRow =>
        r.mutation === mutation && r.step === step && r.engine === "fingerprint",
    );

  beforeAll(async () => {
    ({ rows } = await run(identity, exportRemoved, importRenamedExport, recordsSeed));
  });

  it("finds every step of the invoices fixture when nothing changes", () => {
    const unchanged = rows.filter(
      (r): r is FingerprintRow => r.mutation === "identity" && r.engine === "fingerprint",
    );
    expect(unchanged.map(({ step, verdict, tier }) => [step, verdict, tier])).toEqual([
      ["customers", "right", "exact"],
      ["help", "right", "exact"],
      ["export", "right", "exact"],
      ["import", "right", "exact"],
      ["new-invoice", "right", "exact"],
      ["search", "right", "exact"],
      ["status", "right", "exact"],
    ]);
    for (const { expected, found } of unchanged) expect(found).toEqual(expected);
  });

  it("expects nothing for a step whose element was removed", () => {
    const removed = row("export removed", "export");
    expect(removed).toMatchObject({ expected: null, verdict: "nothing", found: null });
    // Import invoices sat beside Export at capture and still looks as it
    // did, so the engine knows it for Import and never offers it for Export:
    // it is never the best candidate, though it is listed after it, as a
    // rival the best one doesn't lead.
    expect(removed?.closest[0]?.step).not.toBe("import");
    expect(removed?.closest.length).toBeGreaterThan(0);
  });

  it("calls it wrong when the engine points at another step's element", () => {
    expect(row("import renamed export", "export")).toMatchObject({
      expected: null,
      verdict: "wrong",
      found: { step: "import", role: "button", name: "Export invoices" },
    });
    // Import's own step is still on the page, under a name it no longer has.
    expect(row("import renamed export", "import")).toMatchObject({
      expected: { step: "import", name: "Export invoices" },
      verdict: "nothing",
    });
  });

  it("gives every mutation the run's seed", () => {
    expect(seeds).toEqual([7]);
  });
});

describe("baselines", () => {
  // The selectors a simple recorder saves. test-tools.test.ts has the test
  // automation tools' own cases.
  const baselines: SimpleRecorder[] = ["css-selector", "absolute-xpath", "nth-child-path"];
  let rows: readonly ResultRow[];
  const forEachBaseline = (mutation: string, step: string) =>
    baselines.map((engine) =>
      rows.find(
        (r): r is SelectorRow => r.mutation === mutation && r.step === step && r.engine === engine,
      ),
    );

  // Takes the whole toolbar out: Export, Import and New invoice go, and with
  // them every level the positional selectors pass through.
  const toolbarRemoved = inPage("toolbar removed", () => {
    document.querySelector("[role=toolbar]")?.remove();
  });

  // Adds a second icon button just before Help, as a release adds a
  // notifications bell.
  const bellAdded = inPage("bell added", () => {
    const bell = document.createElement("button");
    bell.className = "icon-button";
    bell.type = "button";
    bell.setAttribute("aria-label", "Notifications");
    document.querySelector("[data-bench-step=help]")?.before(bell);
  });

  beforeAll(async () => {
    ({ rows } = await run(identity, exportRemoved, toolbarRemoved, bellAdded));
  });

  it("records each baseline's selector for every step", () => {
    const recorded = Object.fromEntries(
      ["customers", "help", "export", "import", "new-invoice", "search", "status"].map((step) => [
        step,
        forEachBaseline("identity", step).map((r) => r?.selector),
      ]),
    );
    expect(recorded).toEqual({
      customers: [
        "a.nav-link:nth-child(3)",
        "/html/body/header/nav/a[3]",
        "body > header:nth-child(1) > nav:nth-child(2) > a:nth-child(3)",
      ],
      help: [
        "button.icon-button",
        "/html/body/header/button",
        "body > header:nth-child(1) > button:nth-child(3)",
      ],
      export: [
        "button.btn:nth-child(1)",
        "/html/body/main/div/button[1]",
        "body > main:nth-child(2) > div:nth-child(2) > button:nth-child(1)",
      ],
      import: [
        "button.btn:nth-child(2)",
        "/html/body/main/div/button[2]",
        "body > main:nth-child(2) > div:nth-child(2) > button:nth-child(2)",
      ],
      "new-invoice": [
        "a.btn.btn-primary",
        "/html/body/main/div/a",
        "body > main:nth-child(2) > div:nth-child(2) > a:nth-child(3)",
      ],
      search: [
        "input",
        "/html/body/main/form/label[1]/input",
        "body > main:nth-child(2) > form:nth-child(3) > label:nth-child(1) > input:nth-child(1)",
      ],
      status: [
        "#status",
        "/html/body/main/form/select",
        "body > main:nth-child(2) > form:nth-child(3) > select:nth-child(3)",
      ],
    });
  });

  it("finds every step on the unchanged page with every baseline", () => {
    const unchanged = rows.filter(
      ({ mutation, engine }) => mutation === "identity" && engine !== "fingerprint",
    );
    expect(unchanged).toHaveLength(baselineNames.length * 7);
    for (const { verdict, expected, found } of unchanged) {
      expect(verdict).toBe("right");
      expect(found).toEqual(expected);
    }
  });

  it("points at the neighbour that slides into a removed element's slot", () => {
    for (const result of forEachBaseline("export removed", "export")) {
      expect(result).toMatchObject({
        expected: null,
        verdict: "wrong",
        found: { step: "import", name: "Import invoices" },
      });
    }
  });

  it("finds nothing when its selector matches nothing", () => {
    for (const result of forEachBaseline("toolbar removed", "export")) {
      expect(result).toMatchObject({ expected: null, verdict: "nothing", found: null });
    }
  });

  it("takes the first match, so a lookalike added before the element takes its place", () => {
    for (const result of forEachBaseline("bell added", "help")) {
      expect(result).toMatchObject({
        expected: { step: "help" },
        verdict: "wrong",
        found: { step: null, role: "button", name: "Notifications" },
      });
    }
  });
});

describe("a mutation that changes one step at a time", () => {
  // Removes Export, and then Import, each on a page of its own.
  const removeEach: StepMutation = {
    name: "remove each",
    changes: (_fixture, steps) =>
      steps
        .filter(({ step }) => step === "export" || step === "import")
        .map(({ step }) => ({
          step,
          apply: async ({ page }) => {
            await page.evaluate((s) => {
              document.querySelector(`[data-bench-step="${s}"]`)?.remove();
            }, step);
            return { type: "removal", step, slot: "empty", stableId: false };
          },
        })),
  };
  const changesNothing: StepMutation = { name: "changes nothing", changes: () => [] };

  let results: BenchmarkResults;
  const row = (changed: string, step: string) =>
    results.rows.find(
      (r) => r.change?.step === changed && r.step === step && r.engine === "fingerprint",
    );

  beforeAll(async () => {
    results = await run(removeEach, changesNothing);
  });

  it("looks for every step after each change, and says which change each row was read under", () => {
    expect(results.rows).toHaveLength(2 * 7 * engines.length);
    expect(new Set(results.rows.map(({ change }) => change?.step))).toEqual(
      new Set(["export", "import"]),
    );
  });

  // Under Import's removal, Export is back: no change carries over to the next.
  it("gives each change a page of its own", () => {
    expect(row("export", "export")).toMatchObject({ expected: null, verdict: "nothing" });
    expect(row("import", "export")).toMatchObject({
      expected: { step: "export" },
      verdict: "right",
    });
  });

  it("counts a mutation that plans no change as having nothing to change", () => {
    expect(results.notApplicable).toEqual([{ fixture: "invoices", mutation: "changes nothing" }]);
  });
});

describe("a step inside an iframe", () => {
  // The iframe-widget case page: a support widget in a srcdoc iframe, with
  // Send and the second of three identical icon buttons as its steps. The
  // page around it has a Save with Send's CSS selector. A DAP that supports
  // iframes records how to find the iframe and looks its selector up
  // inside, so the baselines do, and the mutations change the widget's own
  // document.
  const widgetRemoved = inPage("widget removed", () => {
    document.querySelector("iframe")?.remove();
  });

  let rows: readonly ResultRow[];
  const selectorRows = (mutation: string, step: string) =>
    rows.filter(
      (r): r is SelectorRow =>
        r.mutation === mutation && r.step === step && r.engine !== "fingerprint",
    );

  beforeAll(async () => {
    const widget = (await listFixtures()).find(({ name }) => name === "iframe-widget");
    if (!widget) throw new Error("No iframe-widget case page");
    const mutations = [identity, widgetRemoved, relabel, remove];
    ({ rows } = await runBenchmark({ fixtures: [widget], mutations, seed: 7 }));
  });

  it("records each selector in the widget's own document, and finds its element there", () => {
    const send = selectorRows("identity", "send");
    expect(send.map(({ selector }) => selector)).toEqual([
      "button.btn.btn-primary",
      "/html/body/form/button",
      "body > form:nth-child(2) > button:nth-child(2)",
      "css=.btn",
      ".btn",
      // Playwright's frame locator, which enters the widget's iframe first.
      'iframe[title="Support"] >> internal:control=enter-frame >> internal:role=button[name="Send"i]',
    ]);
    for (const step of ["send", "expand"]) {
      const found = selectorRows("identity", step);
      expect(found).toHaveLength(baselineNames.length);
      for (const row of found) expect(row).toMatchObject({ verdict: "right", found: { step } });
    }
  });

  it("finds nothing once the widget is gone, never the page's Save, which has Send's selector", () => {
    for (const row of selectorRows("widget removed", "send")) {
      expect(row).toMatchObject({ expected: null, verdict: "nothing", found: null });
    }
  });

  it("rewords a label inside the widget, where every baseline but Playwright still finds it", () => {
    const reworded = selectorRows("relabel", "send");
    expect(reworded).toHaveLength(baselineNames.length);
    for (const row of reworded) {
      expect(row).toMatchObject({
        change: { type: "relabel", step: "send", from: "Send", to: "Submit" },
        // Playwright's locator names the button Send.
        verdict: row.engine === "playwright" ? "nothing" : "right",
      });
    }
  });

  it("says whether a neighbour slid into a removed element's slot, looking in the widget", () => {
    // The close button slides into Expand's slot. Nothing follows Send.
    const slotOf = (step: string) =>
      rows.find((r) => r.mutation === "remove" && r.change?.step === step)?.change;
    expect(slotOf("expand")).toMatchObject({ type: "removal", slot: "taken" });
    expect(slotOf("send")).toMatchObject({ type: "removal", slot: "empty" });
    for (const row of selectorRows("remove", "expand").filter((r) => r.change?.step === "expand")) {
      expect(row).toMatchObject({ expected: null, verdict: "wrong", found: { step: null } });
    }
  });
});

it("refuses a mutation that copies a marker", async () => {
  const copied = inPage("export copied", () => {
    const button = document.querySelector("[data-bench-step=export]");
    button?.after(button.cloneNode(true));
  });
  await expect(run(copied)).rejects.toThrow('2 elements are marked as step "export"');
});

it("refuses a step whose element doesn't render, since no guide could point at it", async () => {
  const [scripts, fixture, browser] = await Promise.all([
    bundlePageScripts(),
    invoices(),
    chromium.launch(),
  ]);
  try {
    const capture = onFreshPage(browser, scripts, fixture, (page) =>
      page.evaluate(() => {
        const button = document.querySelector<HTMLElement>("[data-bench-step=export]");
        if (button) button.style.display = "none";
        return window.dapBench.captureSteps();
      }),
    );
    await expect(capture).rejects.toThrow(
      `Step "export" is marked on an element that doesn't render`,
    );
  } finally {
    await browser.close();
  }
});

// The row menu's snapshot keeps tw-animate's entrance classes, so on every
// load the menu fades in and zooms from 95%. Read before that ends, its box
// is smaller than the one a user sees, by however far the animation got.
it("hands over the page once its entrance animations have finished", async () => {
  const fixture = (await listFixtures()).find(({ name }) => name === "shadcn-tasks-row-menu");
  if (!fixture) throw new Error("No shadcn-tasks-row-menu fixture");
  const [scripts, browser] = await Promise.all([bundlePageScripts(), chromium.launch()]);
  try {
    const menu = await onFreshPage(browser, scripts, fixture, (page) =>
      page.evaluate(() => {
        const element = document.querySelector('[role="menu"]');
        if (!element) throw new Error("No menu");
        const { opacity, transform } = getComputedStyle(element);
        return { opacity, transform, animations: document.getAnimations().length };
      }),
    );
    expect(menu).toEqual({ opacity: "1", transform: "none", animations: 0 });
  } finally {
    await browser.close();
  }
});

// Element Plus's side menu starts at the page's top left corner, where
// Chromium on Linux puts a pointer by itself, and an entry changes colour
// under one. It is put there by hand as the page loads, so that this fails
// without the fix on a Mac too, where Chromium puts none.
it("hands over the page with no pointer on it", async () => {
  const fixture = (await listFixtures()).find(({ name }) => name === "element-plus-deliveries");
  if (!fixture) throw new Error("No element-plus-deliveries fixture");
  const [scripts, browser] = await Promise.all([bundlePageScripts(), chromium.launch()]);
  try {
    const hovered = await onFreshPage(browser, scripts, fixture, async (page) => {
      const pointed: Promise<void>[] = [];
      page.on("domcontentloaded", () => pointed.push(page.mouse.move(0, 0)));
      await load(page, fixture.url);
      await Promise.all(pointed);
      // What is under a pointer is worked out as the page is drawn, so this
      // draws it twice, with something changed.
      return page.evaluate(async () => {
        for (let frame = 0; frame < 2; frame++) {
          document.body.append(document.createElement("div"));
          await new Promise(requestAnimationFrame);
        }
        return document.querySelectorAll(":hover").length;
      });
    });
    expect(hovered).toBe(0);
  } finally {
    await browser.close();
  }
});

describe("a run that delivers weights and thresholds to the engine", () => {
  const delivering = (tuning: Tuning) =>
    invoices().then((fixture) =>
      runBenchmark({ fixtures: [fixture], mutations: [identity], seed: 7, tuning }),
    );
  /** The engine's own rows, and whether one found its step on its score, with no flag. */
  const ours = ({ rows }: BenchmarkResults) =>
    rows.flatMap((row) => (row.engine === "fingerprint" ? [row] : []));
  const onItsScore = (row: ReturnType<typeof ours>[number]) =>
    row.verdict === "right" && row.followed === null;
  const theirs = ({ rows }: BenchmarkResults) => rows.filter((row) => row.engine !== "fingerprint");

  it("gives the rows of a run that delivers nothing where it delivers the engine's own defaults", async () => {
    const [plain, defaults] = await Promise.all([
      run(identity),
      delivering({ weights: defaultWeights, thresholds: defaultThresholds }),
    ]);

    expect(defaults.rows).toEqual(plain.rows);
    expect(defaults.engineHash).toBe(plain.engineHash);
    // And says what it delivered, which a run of the engine by its own has no word of.
    expect(defaults.delivered).toEqual({ weights: defaultWeights, thresholds: defaultThresholds });
    expect("delivered" in plain).toBe(false);
  });

  it("has the engine resolve by them: with a floor of evidence out of reach, no step is found on its score", async () => {
    const [plain, strict] = await Promise.all([
      run(identity),
      delivering({ weights: {}, thresholds: { minimumEvidence: 100 } }),
    ]);

    // On the page nobody changed, the engine finds every step by its own values, unflagged.
    expect(ours(plain).every(onItsScore)).toBe(true);
    expect(ours(plain).length).toBeGreaterThan(3);
    // By the delivered floor, each one shows only where a recorded selector leads, or not at all.
    expect(ours(strict).some(onItsScore)).toBe(false);
    // The baselines look with their own selectors, which nothing was delivered to.
    expect(theirs(strict)).toEqual(theirs(plain));
  });
});

it("writes the same results on every run", async () => {
  const [first, second] = await Promise.all([run(identity), run(identity)]);
  expect(JSON.stringify(second)).toBe(JSON.stringify(first));
});
