import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { onFreshPage, runBenchmark } from "../harness/harness.ts";
import type { Baseline, BenchmarkResults, ResultRow } from "../results.ts";
import { parseHashedClass } from "../page/hashed-classes.ts";
import { identity } from "../harness/identity.ts";
import { rehashClasses } from "./rehash-classes.ts";

// The rehash on the account-settings fixture, whose classes are CSS
// Modules' as Create React App names them and emotion's, with and without a
// label. The first part checks the mutation renames as a rebuild does; the
// second, what that does to the engine and each baseline.

let browser: Browser;
let scripts: PageScripts;
let fixtures: Fixture[];

beforeAll(async () => {
  [browser, scripts, fixtures] = await Promise.all([
    // The pixel comparison needs both screenshots rasterized the same way.
    // By default Chromium repaints part of a tile it has already drawn by
    // re-rasterizing only the changed area, and anti-aliased edges drawn
    // that way can come out one colour step off a full raster. The rehash
    // restyles account-settings' emotion-styled fields, so after it the
    // rounded corners of the email field and the time-zone select differed
    // from the unchanged page's in 35 pixels, in about half the runs on
    // macOS. With partial raster off, every repaint is a full raster.
    chromium.launch({ args: ["--disable-partial-raster"] }),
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

/** Opens the fixture as the harness does and hands the page to `use`. */
function open<T>(name: string, use: (page: Page) => Promise<T>): Promise<T> {
  return onFreshPage(browser, scripts, fixture(name), use);
}

/** Each element's classes, in page order. */
const classLists = (page: Page) =>
  page.evaluate(() => Array.from(document.querySelectorAll("*"), (e) => Array.from(e.classList)));

/** Every selector in every stylesheet, through @media and @supports. */
const selectors = (page: Page) =>
  page.evaluate(() => {
    const walk = (rules: CSSRuleList): string[] =>
      Array.from(rules).flatMap((rule) => [
        ...("selectorText" in rule ? [String(rule.selectorText)] : []),
        ...("cssRules" in rule ? walk(rule.cssRules as CSSRuleList) : []),
      ]);
    return Array.from(document.styleSheets).flatMap((sheet) => walk(sheet.cssRules));
  });

/** What each element and its ::before and ::after look like, property by property. */
const looks = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("*"), (element) =>
      [null, "::before", "::after"].map((pseudo) => {
        const style = getComputedStyle(element, pseudo);
        return Array.from(style, (name) => `${name}: ${style.getPropertyValue(name)}`).join("; ");
      }),
    ),
  );

const rehash = (page: Page, seed: number, name = "account-settings") =>
  rehashClasses.apply({ page, fixture: fixture(name), seed });

describe("rehashing account-settings", () => {
  let before: string[][];
  let after: string[][];
  let renamed: Map<string, Set<string>>;

  beforeAll(async () => {
    [before, after] = await open("account-settings", async (page) => {
      const unchanged = await classLists(page);
      expect(await rehash(page, 1)).toBe("applied");
      return [unchanged, await classLists(page)];
    });
    renamed = new Map();
    before.forEach((classes, i) =>
      classes.forEach((name, j) => {
        const now = after[i]?.[j] ?? "";
        renamed.set(name, (renamed.get(name) ?? new Set()).add(now));
      }),
    );
  });

  it("gives every CSS-module and emotion class a new hash, and keeps the rest of its name", () => {
    const hashed = Array.from(renamed).filter(([name]) => parseHashedClass(name));
    // 17 CSS-module classes and 7 emotion classes.
    expect(hashed.length).toBe(24);
    for (const [name, [now = ""]] of hashed) {
      const was = parseHashedClass(name);
      const is = parseHashedClass(now);
      expect(is?.format, now).toBe(was?.format);
      expect(is?.hash).not.toBe(was?.hash);
      expect(was?.withHash(is?.hash ?? "")).toBe(now);
    }
  });

  it("leaves every other class as it was", () => {
    const stable = Array.from(renamed).filter(([name]) => !parseHashedClass(name));
    expect(stable).toEqual([["theme-light", new Set(["theme-light"])]]);
  });

  it("gives a class the same new name on every element", () => {
    expect(after.map((classes) => classes.length)).toEqual(before.map((c) => c.length));
    for (const [name, names] of renamed) expect(names.size, name).toBe(1);
    const news = Array.from(renamed.values(), ([now]) => now);
    expect(new Set(news).size).toBe(news.length);
  });

  it("renames every stylesheet rule with its classes, escaped ones included", async () => {
    const [rules, rulesAfter] = await open("account-settings", async (page) => {
      const unchanged = await selectors(page);
      await rehash(page, 1);
      return [unchanged, await selectors(page)];
    });
    expect(rules).toContain(".Sidebar_link__k3\\+p9:hover");
    expect(rules).toContain(".Card_root__xK2pV > .Card_body__Tg\\/5c");
    const left = Array.from(renamed.keys()).filter(
      (name) => parseHashedClass(name) && rulesAfter.some((rule) => rule.includes(name)),
    );
    expect(left).toEqual([]);
    // Every rule but body's and .theme-light's.
    expect(rulesAfter).toHaveLength(33);
    expect(rulesAfter.filter((rule, i) => rule !== rules[i])).toHaveLength(31);
  });

  it("looks exactly as it did, element by element and pixel by pixel", async () => {
    const [unchanged, rehashed] = await open("account-settings", async (page) => {
      const style = await looks(page);
      const shot = await page.screenshot({ fullPage: true });
      await rehash(page, 1);
      return [
        { shot, style },
        { shot: await page.screenshot({ fullPage: true }), style: await looks(page) },
      ];
    });
    expect(rehashed.style).toEqual(unchanged.style);
    expect(rehashed.shot.equals(unchanged.shot)).toBe(true);
  });

  it("makes the same changes for the same seed, and others for another", async () => {
    const run = (seed: number) =>
      open("account-settings", async (page) => {
        await rehash(page, seed);
        return classLists(page);
      });
    const [first, again, other] = await Promise.all([run(1), run(1), run(2)]);
    expect(again).toEqual(first);
    expect(first).toEqual(after);
    expect(other).not.toEqual(first);
  });
});

it("has nothing to change on a page without CSS-module or emotion classes", async () => {
  const [outcome, unchanged] = await open("invoices", async (page) => {
    const classes = await classLists(page);
    const result = await rehash(page, 1, "invoices");
    return [result, (await classLists(page)).every((c, i) => c.join() === classes[i]?.join())];
  });
  expect(outcome).toBe("not_applicable");
  expect(unchanged).toBe(true);
});

// Element Plus's stylesheet has a rule for `el-image-viewer__actions__inner`,
// a BEM name shaped like css-loader's `[file]_[local]__[hash]`. No element
// of the deliveries page has it, so a rebuild changes nothing there.
it("has nothing to change where only a stylesheet holds a name shaped like a hashed class", async () => {
  const [outcome, held, unchanged] = await open("element-plus-deliveries", async (page) => {
    const selectors = () =>
      page.evaluate(() =>
        Array.from(document.styleSheets)
          .flatMap((sheet) => Array.from(sheet.cssRules))
          .flatMap((rule) => ("selectorText" in rule ? [String(rule.selectorText)] : []))
          .filter((selector) => selector.includes("el-image-viewer__actions__")),
      );
    const before = await selectors();
    const result = await rehash(page, 1, "element-plus-deliveries");
    return [result, before.length > 0, (await selectors()).join() === before.join()];
  });
  expect(outcome).toBe("not_applicable");
  expect(held).toBe(true);
  expect(unchanged).toBe(true);
});

describe("results", () => {
  type FingerprintRow = Extract<ResultRow, { engine: "fingerprint" }>;
  let results: BenchmarkResults;
  let rows: readonly ResultRow[];
  const steps = [
    "billing",
    "close",
    "display-name",
    "weekly-digest",
    "product-updates",
    "cancel",
    "save",
  ];

  beforeAll(async () => {
    results = await runBenchmark({
      fixtures: [fixture("account-settings"), fixture("invoices")],
      mutations: [identity, rehashClasses],
      seed: 1,
    });
    ({ rows } = results);
  });

  const verdicts = (engine: ResultRow["engine"], mutation = "rehash-classes") =>
    rows
      .filter((r) => r.fixture === "account-settings" && r.mutation === mutation)
      .filter((r) => r.engine === engine)
      .map(({ step, verdict }) => [step, verdict]);

  it("finds every step with the engine, at the tier it found them unchanged", () => {
    const tiers = (mutation: string) =>
      rows
        .filter(
          (r): r is FingerprintRow =>
            r.fixture === "account-settings" &&
            r.mutation === mutation &&
            r.engine === "fingerprint",
        )
        .map(({ step, verdict, tier }) => [step, verdict, tier]);
    expect(tiers("rehash-classes")).toEqual(steps.map((step) => [step, "right", "exact"]));
    expect(tiers("rehash-classes")).toEqual(tiers("identity"));
  });

  it("loses every step the CSS selector recorded by class, and keeps the one it recorded by id", () => {
    expect(verdicts("css-selector")).toEqual(
      steps.map((step) => [step, step === "display-name" ? "right" : "nothing"]),
    );
  });

  it("changes nothing for the positional baselines, which read no classes", () => {
    const positional: Baseline[] = ["absolute-xpath", "nth-child-path"];
    for (const engine of positional) {
      expect(verdicts(engine)).toEqual(steps.map((step) => [step, "right"]));
    }
  });

  it("writes no rows for a fixture it had nothing to change on, and says so", () => {
    expect(results.notApplicable).toEqual([{ fixture: "invoices", mutation: "rehash-classes" }]);
    expect(rows.filter((r) => r.fixture === "invoices" && r.mutation === "rehash-classes")).toEqual(
      [],
    );
  });
});
