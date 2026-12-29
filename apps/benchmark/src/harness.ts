import { availableParallelism } from "node:os";
import type { Tuning } from "@odux/engine-core";
import { chromium, type Browser, type Page } from "playwright";
import { bundlePageScripts, type PageScripts } from "./bundle.ts";
import { currentCommit, engineVersion } from "./commit.ts";
import { serveFixtures, signedIn, type Fixture } from "./fixtures.ts";
import { identity } from "./mutations/identity.ts";
import type * as Bench from "./page/index.ts";
import { lookUpPlaywright, recordPlaywright } from "./playwright.ts";
import { without, type LeftOut } from "./without.ts";
import type {
  BenchmarkResults,
  CapturedStep,
  NotApplicable,
  Renumber,
  ResultRow,
  StepChange,
} from "./results.ts";

declare global {
  interface Window {
    readonly dapBench: typeof Bench;
  }
}

/**
 * A change to a fixture page of the kind that breaks guides. The harness
 * applies each one to a freshly loaded page, so adding one needs no change
 * to the harness.
 *
 * A mutation may change anything but the markers. It must not copy one,
 * move one to another element or change its value, or the fixture no longer
 * says which element is right. Removing a step's element removes its marker
 * with it, which is how the harness knows the right answer is nothing.
 */
export type Mutation = PageMutation | StepMutation;

/** A mutation that changes the page as a whole, once, such as a rebuild that rehashes every class. */
export interface PageMutation {
  /** Names the mutation in the results. */
  readonly name: string;
  /** Set where it opens the app at another URL, as StepMutation's says. */
  readonly opensAnotherUrl?: true;
  apply(context: MutationContext): Promise<MutationOutcome>;
}

/**
 * A mutation that changes one step at a time, such as removing each step's
 * element in turn. Each change gets a fresh page of its own, so no change's
 * results carry another's, and every step is looked for again after it.
 * Each row records the change, so a report can read the changed step apart
 * from the steps it didn't touch.
 */
export interface StepMutation {
  /** Names the mutation in the results. */
  readonly name: string;
  /**
   * Set where it opens the app at another URL, such as another project's
   * page. A step's route decides whether it is looked for there, so only
   * these looks differ on a fixture's `-unstated` version (runsOn), and a
   * real product's are run with its author's URL rule (products/run.ts).
   */
  readonly opensAnotherUrl?: true;
  /**
   * Every change it makes to the page, given the steps as captured. None
   * means it has nothing to change on the page, as `not_applicable` does.
   *
   * They are planned from the whole capture, even in a run that leaves a
   * part of every fingerprint out (without.ts). The part is left out of
   * what the engine reads, not of the page: a run without `row` changes
   * the same records as a full run, so the two compare look for look.
   */
  changes(fixture: Fixture, steps: readonly CapturedStep[]): readonly PlannedChange[];
}

/** One change a step mutation will make. */
export interface PlannedChange {
  /** The step it changes, or null for one that changes the page for every step alike. */
  readonly step: string | null;
  /**
   * Makes the change to the page it's given, and says what it changed.
   * `not_applicable` means the page has nothing it changes, such as no
   * record above the first. That change then has no rows, since they would
   * only repeat the unchanged page's.
   */
  apply(context: MutationContext): Promise<StepChange | "not_applicable">;
}

/**
 * Whether the mutation changed the page. `not_applicable` means the page has
 * nothing it changes, such as no hashed class for a rehash. That fixture then
 * has no rows under the mutation's name, since they would only repeat the
 * unchanged page's and make the mutation look harmless.
 *
 * A mutation that says what it changed, as renumber-ids says how many ids
 * it moved, has every row under it on that page record it.
 */
export type MutationOutcome = "applied" | "not_applicable" | PageChange;

/** What a mutation that changes the page as a whole may record of what it changed. */
export type PageChange = Renumber;

export interface MutationContext {
  /** The fixture, loaded with nothing changed yet. */
  readonly page: Page;
  /** Which fixture it is, with what its page.ts declares. */
  readonly fixture: Fixture;
  /** Seed any randomness from this, so a run with the same seed reproduces. */
  readonly seed: number;
}

export interface BenchmarkOptions {
  readonly fixtures: readonly Fixture[];
  readonly mutations: readonly Mutation[];
  readonly seed: number;
  /** Parts of every captured fingerprint to leave out (without.ts). None by default. */
  readonly without?: readonly LeftOut[];
  /**
   * Weights and thresholds for the engine to resolve by in place of its
   * own, as it does where a flow delivers them (`tuningOf` in engine-core):
   * how a tuning is measured before it reaches every installed client. Left
   * out, the engine resolves by the values it was built with.
   */
  readonly tuning?: Tuning;
}

/**
 * Settings every page loads with, so that position, size and language read
 * the same from one run to the next.
 */
export const pageSettings = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  locale: "en-US",
  timezoneId: "UTC",
  reducedMotion: "reduce",
} as const;

/**
 * For each fixture, captures a fingerprint for every step on the unchanged
 * page, and records each baseline's selector for it. Then, for each
 * mutation, loads the page afresh, applies the mutation, and looks for every
 * step's element with the engine and with each baseline, grading each
 * outcome against the markers. A mutation that changes one step at a time
 * gets a fresh page for each change.
 */
export async function runBenchmark({
  fixtures,
  mutations,
  seed,
  without: parts = [],
  tuning,
}: BenchmarkOptions): Promise<BenchmarkResults> {
  const names = mutations.map(({ name }) => name);
  const repeated = names.find((name, i) => names.indexOf(name) !== i);
  if (repeated !== undefined) throw new Error(`Two mutations are named "${repeated}".`);

  // Read before the pages run, from the tree the engine was bundled from.
  const commit = currentCommit();
  const scripts = await bundlePageScripts();
  const browser = await chromium.launch();
  try {
    const looks = await sideBySide(fixtures, async (fixture) => {
      const rows: ResultRow[] = [];
      const notApplicable: NotApplicable[] = [];
      const captured = await onFreshPage(browser, scripts, fixture, (page) =>
        captureOn(page, fixture),
      );
      const steps = captured.map((step) => without(step, parts));
      for (const mutation of mutations.filter((each) => runsOn(fixture, each))) {
        const at = { fixture: fixture.name, mutation: mutation.name };
        const resolveOn = async (page: Page) => {
          const inPage = await page.evaluate(
            ([captured, delivered]) => window.dapBench.resolveSteps(captured, delivered),
            [steps, tuning] as const,
          );
          return [...inPage, ...(await lookUpPlaywright(page, steps, inPage))];
        };

        if (!("changes" in mutation)) {
          const made = await onFreshPage(browser, scripts, fixture, async (page) => {
            const outcome = await mutation.apply({ page, fixture, seed });
            if (outcome === "not_applicable") return undefined;
            await asLoaded(page, fixture);
            return {
              change: outcome === "applied" ? null : outcome,
              results: await resolveOn(page),
            };
          });
          if (made)
            rows.push(...made.results.map((result) => ({ ...at, change: made.change, ...result })));
          else notApplicable.push(at);
          continue;
        }

        const changes = mutation.changes(fixture, captured);
        if (changes.length === 0) notApplicable.push(at);
        for (const planned of changes) {
          const changed = await onFreshPage(browser, scripts, fixture, async (page) => {
            const change = await planned.apply({ page, fixture, seed });
            if (change === "not_applicable") return [];
            await asLoaded(page, fixture);
            return (await resolveOn(page)).map((result) => ({ ...at, change, ...result }));
          });
          rows.push(...changed);
        }
      }
      return { rows, notApplicable };
    });
    return {
      seed,
      without: parts,
      ...(tuning ? { delivered: tuning } : {}),
      engineHash: scripts.engineHash,
      engineVersion: engineVersion(),
      commit,
      browser: `Chromium ${browser.version()}`,
      cases: fixtures.filter(({ kind }) => kind === "case").map(({ name }) => name),
      virtualizedOnLoad: fixtures.filter((f) => f.virtualizedOnLoad).map(({ name }) => name),
      unstated: fixtures.filter((f) => f.unstated).map(({ name }) => name),
      notApplicable: looks.flatMap(({ notApplicable }) => notApplicable),
      rows: looks.flatMap(({ rows }) => rows),
    };
  } finally {
    await browser.close();
  }
}

/**
 * What `run` gives for each item, in the items' order, with one run for
 * every two of the machine's cores at a time. Each fixture's looks load pages
 * of their own, in browser contexts of their own, so no look can see another
 * fixture's, and the results are the ones a run one by one gives.
 */
async function sideBySide<Item, Result>(
  items: readonly Item[],
  run: (item: Item) => Promise<Result>,
): Promise<Result[]> {
  const results = new Map<number, Result>();
  const waiting = items.entries();
  const worker = async () => {
    for (const [at, item] of waiting) results.set(at, await run(item));
  };
  const workers = Math.max(1, Math.floor(availableParallelism() / 2));
  await Promise.all(Array.from({ length: workers }, worker));
  return [...results].sort(([a], [b]) => a - b).map(([, result]) => result);
}

/**
 * Whether the mutation runs on the fixture. A fixture's `-unstated`
 * version differs from it only in the route its steps were captured with,
 * and every look at the URL they were captured on matches that route,
 * stated or not. So it runs the unchanged page, which its other looks are
 * read against, and the mutations that open another URL, and no other:
 * their looks would be the fixture's again.
 */
export function runsOn(fixture: Fixture, mutation: Mutation): boolean {
  return !fixture.unstated || mutation.name === identity.name || mutation.opensAnotherUrl === true;
}

/**
 * Captures a fingerprint for every step on the page, and records each
 * baseline's locator for it, as the author picks each step: in the page,
 * then Playwright's from here.
 *
 * On a fixture virtualized as it loads, the author picks every step that
 * isn't on the list with the list at the top, and scrolls to each row's
 * step before picking it, as they would to see it. A step on a row
 * then records the row's own number, and selectors that count the rows on
 * the page where it was picked.
 */
export async function captureOn(page: Page, fixture: Fixture): Promise<CapturedStep[]> {
  const declared = fixture.virtualizedOnLoad && fixture.declares.virtualize;
  if (!declared) {
    return recordPlaywright(page, await page.evaluate(() => window.dapBench.captureSteps()));
  }
  await asLoaded(page, fixture);
  const { steps: onRows } = declared;
  const captured = await recordPlaywright(
    page,
    await page.evaluate((except) => window.dapBench.captureSteps({ except }), onRows),
  );
  for (const step of onRows) {
    await page.evaluate((s) => window.dapBench.scrollToRow(s), step);
    const onRow = await page.evaluate((s) => window.dapBench.captureSteps({ only: [s] }), step);
    captured.push(...(await recordPlaywright(page, onRow)));
  }
  return captured;
}

/**
 * Brings a page a mutation changed to the state its app loads in. On a
 * fixture virtualized as it loads, that virtualizes its list, unless the
 * mutation already has: a release changes the app, and the app draws the
 * list from what it holds.
 */
export async function asLoaded(page: Page, fixture: Fixture): Promise<void> {
  const declared = fixture.virtualizedOnLoad && fixture.declares.virtualize;
  if (declared) await page.evaluate((list) => window.dapBench.virtualizeOnLoad(list), declared);
}

/**
 * Waits until every animation and transition on the page has finished, so
 * the page is the one a user sees once it has settled. A fixture is a
 * snapshot, so its entrance animations replay on every load: the open menu
 * in shadcn-tasks-row-menu fades and zooms in from 95%, and what is read
 * mid-animation could differ from one run to the next, by timing alone.
 * Animations that repeat forever, such as a spinner, never finish, so they
 * aren't waited for.
 */
async function settled(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          animation.playState !== "running" ||
          animation.effect?.getTiming().iterations === Infinity,
      ),
  );
}

/**
 * Loads the fixture in a new browser context, with the scripts injected,
 * and hands it to `use` once it has settled.
 */
export async function onFreshPage<T>(
  browser: Browser,
  scripts: PageScripts,
  fixture: Fixture,
  use: (page: Page) => Promise<T>,
): Promise<T> {
  const context = await browser.newContext(pageSettings);
  try {
    await serveFixtures(context, fixture);
    await context.addInitScript({ content: scripts.engine });
    await context.addInitScript({ content: scripts.harness });
    // Signed in as the author on every document the page loads, as the
    // snippet is told who is signed in on each.
    const { viewer } = fixture.declares;
    if (viewer) {
      await context.addInitScript(
        ({ author, steps }) => {
          window.dapBench.signIn(author, steps);
        },
        { author: signedIn(viewer, "author"), steps: viewer.steps ?? [] },
      );
    }
    const page = await context.newPage();
    await load(page, fixture.url);
    return await use(page);
  } finally {
    await context.close();
  }
}

function withoutHash(url: string): string {
  return url.split("#", 1)[0] ?? url;
}

/**
 * Takes the pointer off the page, so nothing on it is hovered. Chromium on
 * Linux puts one at the page's top left corner by itself, sometimes only half
 * a second after the page has loaded, and on a Mac it puts none. On
 * element-plus-deliveries that corner is a menu entry that changes colour
 * under a pointer. Where the pointer came while a mutation compared the page
 * before and after a wrapper (sameLooks in page/looks.ts), the wrapper seemed
 * to have changed how the page looks and was taken out, so the fixture had
 * fewer looks, and not the same ones from one run to the next (ODUX-285).
 */
async function pointAway(page: Page): Promise<void> {
  await page.mouse.move(-1, -1);
}

/**
 * Loads the URL in the page, as a new document with the scripts injected,
 * and waits until it has settled, with no pointer on it. Every page is handed
 * over this way: the fixture to each mutation, and any other URL a mutation
 * opens.
 */
export async function load(page: Page, url: string): Promise<void> {
  // A URL that differs from the page's own only in its hash wouldn't load:
  // the browser keeps the document and only tells it the hash changed.
  if (withoutHash(page.url()) === withoutHash(url)) await page.goto("about:blank");
  await page.goto(url, { waitUntil: "load" });
  await pointAway(page);
  await settled(page);
}
