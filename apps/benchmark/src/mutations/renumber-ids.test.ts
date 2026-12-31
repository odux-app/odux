import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { onFreshPage, runBenchmark } from "../harness/harness.ts";
import type { BenchmarkResults, ResultRow } from "../results.ts";
import { identity } from "../harness/identity.ts";
import { amount, renumberIds } from "./renumber-ids.ts";

// The renumbering on the pages whose frameworks number their ids: React's
// useId under Radix, MUI and Ant Design, React 18's on a case page,
// Angular Material's generator and Element Plus's useId. The first part
// checks it moves them as a release does; the second, what that does to the
// engine and each baseline.

let browser: Browser;
let scripts: PageScripts;
let fixtures: Fixture[];

beforeAll(async () => {
  [browser, scripts, fixtures] = await Promise.all([
    // The pixel comparison needs both screenshots rasterized the same way:
    // see rehash-classes.test.ts.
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

function open<T>(name: string, use: (page: Page) => Promise<T>): Promise<T> {
  return onFreshPage(browser, scripts, fixture(name), use);
}

const renumber = (page: Page, name: string, seed = 1) =>
  renumberIds.apply({ page, fixture: fixture(name), seed });

/** Every attribute of every element, in page order, as `name=value`. */
const attributes = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("*"), (element) =>
      Array.from(element.attributes, ({ name, value }) => `${name}=${value}`),
    ),
  );

/**
 * Each reference to an id on the page, with the element it points at by
 * its place in the page: `aria-controls`, `for` and the other attributes
 * that hold ids, a link to `#id`, and a `url(#id)` in an SVG attribute.
 * One that points at nothing, such as a closed menu's `aria-controls`,
 * points at -1.
 */
const references = (page: Page) =>
  page.evaluate(() => {
    const all = Array.from(document.querySelectorAll("*"));
    const holdIds = ["for", "aria-controls", "aria-labelledby", "aria-describedby", "aria-owns"];
    const at = (id: string) => {
      const target = document.getElementById(id);
      return target ? all.indexOf(target) : -1;
    };
    return all.flatMap((element, i) =>
      Array.from(element.attributes).flatMap(({ name, value }) => {
        const ids = holdIds.includes(name)
          ? value.split(/\s+/).filter(Boolean)
          : name === "href" && value.startsWith("#") && value.length > 1
            ? [value.slice(1)]
            : Array.from(value.matchAll(/url\(#([^)]+)\)/g), ([, id = ""]) => id);
        return ids.map((id) => `${i} ${name} → ${at(id)}`);
      }),
    );
  });

/**
 * Each page it changes, with how many ids it moves there, and how many
 * references to an id point at an element. A closed menu's
 * `aria-controls` points at none, so shadcn's pages have none that do.
 */
const numbered = {
  "mui-dashboard": [64, 118],
  "shadcn-inbox": [1, 0],
  "shadcn-tasks": [33, 0],
  "shadcn-tasks-row-menu": [36, 2],
  "antd-members": [1, 1],
  "angular-material-users": [13, 12],
  "element-plus-deliveries": [22, 14],
  "shared-url-tabs": [1, 3],
} as const;

describe.each(Object.entries(numbered))("renumbering %s", (name, [ids, resolving]) => {
  let before: string[][];
  let after: string[][];
  let pointed: [string[], string[]];

  beforeAll(async () => {
    [before, after, pointed] = await open(name, async (page) => {
      const unchanged = [await attributes(page), await references(page)] as const;
      expect(await renumber(page, name)).toEqual({ type: "renumber", step: null, by: 4, ids });
      return [unchanged[0], await attributes(page), [unchanged[1], await references(page)]];
    });
  });

  it("moves only what holds an id, and leaves every marker where it was", () => {
    const changed = new Set<string>();
    before.forEach((list, i) =>
      list.forEach((attribute, j) => {
        if (after[i]?.[j] !== attribute) changed.add(attribute.slice(0, attribute.indexOf("=")));
      }),
    );
    expect(after.map((list) => list.length)).toEqual(before.map((list) => list.length));
    const holdIds = ["id", "for", "aria-controls", "aria-labelledby", "aria-describedby"];
    for (const attribute of changed) {
      expect(holdIds.concat("clip-path", "data-menu-id"), attribute).toContain(attribute);
    }
    const markers = (list: string[][]) =>
      list.flat().filter((attribute) => attribute.startsWith("data-bench-step="));
    expect(markers(after)).toEqual(markers(before));
  });

  it("leaves every reference pointing at the element it did", () => {
    const [unchanged, renumbered] = pointed;
    expect(renumbered).toEqual(unchanged);
    expect(unchanged.filter((reference) => !reference.endsWith("→ -1")).length).toBe(resolving);
  });

  it("leaves no two elements with the same id", () => {
    const ids = after.flat().filter((attribute) => attribute.startsWith("id="));
    const unchanged = before.flat().filter((attribute) => attribute.startsWith("id="));
    expect(new Set(ids).size).toBe(new Set(unchanged).size);
  });
});

it("moves the clip paths with MUI X's charts, so the page looks exactly as it did", async () => {
  const [unchanged, renumbered] = await open("mui-dashboard", async (page) => {
    const shot = await page.screenshot({ fullPage: true });
    await renumber(page, "mui-dashboard");
    return [shot, await page.screenshot({ fullPage: true })];
  });
  expect(renumbered.equals(unchanged)).toBe(true);
});

it("moves every id by the same amount for the same seed, and by another for another", async () => {
  expect([amount(1), amount(1), amount(2)]).toEqual([4, 4, 5]);
  const run = (seed: number) =>
    open("shadcn-tasks", async (page) => {
      await renumber(page, "shadcn-tasks", seed);
      return page.getAttribute("[data-bench-step=user-menu]", "id");
    });
  expect(await Promise.all([run(1), run(2)])).toEqual(["radix-_r_4_", "radix-_r_5_"]);
});

it("has nothing to change on a page whose ids no framework numbered", async () => {
  // Flowbite's checkbox-3 and user-menu-button-2 were written by hand.
  const [outcome, unchanged] = await open("tailwind-users", async (page) => {
    const attributesBefore = await attributes(page);
    const result = await renumber(page, "tailwind-users");
    return [result, (await attributes(page)).join() === attributesBefore.join()];
  });
  expect(outcome).toBe("not_applicable");
  expect(unchanged).toBe(true);
});

describe("results", () => {
  let results: BenchmarkResults;
  let rows: readonly ResultRow[];

  beforeAll(async () => {
    results = await runBenchmark({
      fixtures: [fixture("shadcn-tasks"), fixture("invoices")],
      mutations: [identity, renumberIds],
      seed: 1,
    });
    ({ rows } = results);
  });

  const verdicts = (engine: ResultRow["engine"], mutation = "renumber-ids") =>
    rows
      .filter((r) => r.fixture === "shadcn-tasks" && r.mutation === mutation)
      .filter((r) => r.engine === engine)
      .map(({ step, verdict }) => [step, verdict]);

  it("records on every row how many ids moved, and how far", () => {
    const renumbered = rows.filter((r) => r.mutation === "renumber-ids");
    expect(renumbered.length).toBeGreaterThan(0);
    for (const { change } of renumbered) {
      expect(change).toEqual({ type: "renumber", step: null, by: 4, ids: 33 });
    }
  });

  it("finds every step with the engine, as it does on the unchanged page", () => {
    const shown = (mutation: string) =>
      rows
        .filter((r) => r.fixture === "shadcn-tasks" && r.mutation === mutation)
        .flatMap((r) =>
          r.engine === "fingerprint" ? [[r.step, r.verdict, r.tier, r.followed]] : [],
        );
    expect(shown("renumber-ids")).toEqual(shown("identity"));
    expect(verdicts("fingerprint").every(([, verdict]) => verdict === "right")).toBe(true);
  });

  it("loses the steps Cypress recorded by a numbered id, or points them at another element", () => {
    const lost = verdicts("cypress").filter(([, verdict]) => verdict !== "right");
    expect(lost).toEqual([
      ["user-menu", "nothing"],
      ["status-filter", "nothing"],
      ["priority-filter", "nothing"],
      ["view", "wrong"],
      ["sort-title", "nothing"],
      ["sort-status", "wrong"],
      ["row-menu", "wrong"],
    ]);
  });

  it("writes no rows for a fixture it had nothing to change on, and says so", () => {
    expect(results.notApplicable).toEqual([{ fixture: "invoices", mutation: "renumber-ids" }]);
  });
});
