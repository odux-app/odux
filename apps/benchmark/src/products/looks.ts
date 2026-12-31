import { chromium, type Browser, type Page } from "playwright";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { serveFixtures, type Fixture } from "../fixtures.ts";
import {
  asLoaded,
  captureOn,
  load,
  onFreshPage,
  pageSettings,
  type Mutation,
  type MutationContext,
} from "../harness/harness.ts";
import type { ProductResult, ResultRow, StepChange, TooltipReading } from "../results.ts";
import type { RealProduct, ShownBy } from "./product.ts";

export interface ProductOptions {
  readonly product: RealProduct;
  readonly fixtures: readonly Fixture[];
  readonly mutations: readonly Mutation[];
  readonly seed: number;
  /**
   * `started`: each step's guide with nothing configured but the pick,
   * started by the harness once the page has changed. `url_rule`: the guide
   * with its author's URL rule, which the product starts by itself, for the
   * steps that have one.
   */
  readonly shownBy: ShownBy;
  /** How many looks run at once, each on a page of its own. */
  readonly jobs: number;
  /** Called after each look, with how many are done and how many there are. */
  readonly progress?: (done: number, all: number) => void;
}

export interface ProductLooks {
  /** One row per look, as the engine and the baselines have. */
  readonly rows: readonly ResultRow[];
  /**
   * The looks where the product drew a tooltip the reader couldn't read: it
   * points at no element's edge. Each is a reading to look into, never a
   * result, so a run that has any isn't reported.
   */
  readonly unread: readonly string[];
}

/**
 * How long a product has to draw its tooltip before the look counts as
 * nothing: as long as the engine waits for an element to appear before it
 * abstains (`waitFor` in engine-web's anchor.ts). Usertour itself gives up
 * after 6 seconds unless its customer sets more, up to 10.
 */
const wait = 10_000;

/**
 * How long a drawn tooltip must stay where it is to be read. Usertour draws
 * its tooltip 20 pixels off its target, holds it there for about 270 ms,
 * then slides it in over half a second, and after scrolling to a target it
 * pauses for 300 ms midway. A reading taken in either pause points at
 * nothing, or at whatever lies 20 pixels off.
 */
const still = 1_000;

/**
 * A fixture page is served by Playwright under a made-up public host, and
 * the product is on this machine. Chromium refuses a public page's requests
 * to a local address, which a customer's page never makes, so its checks
 * are off for these runs.
 */
const args = [
  "--disable-features=" +
    [
      "BlockInsecurePrivateNetworkRequests",
      "PrivateNetworkAccessSendPreflights",
      "PrivateNetworkAccessRespectPreflightResults",
      "LocalNetworkAccessChecks",
    ].join(","),
];

/** One page state a step is looked for on: the fixture after one mutation, or one of its changes. */
interface State {
  readonly fixture: Fixture;
  readonly mutation: string;
  /** Changes the page, and says what it changed: null under a mutation of the whole page that records nothing. */
  apply(context: MutationContext): Promise<StepChange | null | "not_applicable">;
}

interface Look {
  readonly state: State;
  readonly step: string;
}

/**
 * Looks for every step with the product, under every mutation: one look per
 * fixture, mutation, change and step, as the engine and the baselines get,
 * so its rows sit beside theirs.
 *
 * Each look has a page of its own and an end user of its own, since a
 * product remembers what a user has seen. The page loads with the product's
 * script installed, the mutation changes it, and then the guide starts, so
 * the product looks for its element on the changed page, as for a user who
 * arrives after a deploy. What it drew is read once it has stopped moving,
 * or counted as nothing after the wait.
 */
export async function runProduct(options: ProductOptions): Promise<ProductLooks> {
  const { product, fixtures, mutations, shownBy, jobs, progress } = options;
  const scripts = await bundlePageScripts();
  const browser = await chromium.launch({ args });
  try {
    const looks: Look[] = [];
    for (const fixture of fixtures) {
      const guides = product.guides[fixture.name];
      if (!guides) throw new Error(`${product.name} has no guides for ${fixture.name}.`);
      const steps = await onFreshPage(browser, scripts, fixture, (page) =>
        captureOn(page, fixture),
      );
      for (const { step } of steps) {
        if (guides[step] === undefined) {
          throw new Error(`${product.name} has no guide for ${fixture.name}'s step "${step}".`);
        }
      }
      for (const mutation of mutations) {
        const states: State[] =
          "changes" in mutation
            ? mutation.changes(fixture, steps).map((planned) => ({
                fixture,
                mutation: mutation.name,
                apply: (context) => planned.apply(context),
              }))
            : [
                {
                  fixture,
                  mutation: mutation.name,
                  // A change it records is recorded on the product's rows
                  // too, as runBenchmark records it on the engine's.
                  apply: async (context) => {
                    const outcome = await mutation.apply(context);
                    return outcome === "applied" ? null : outcome;
                  },
                },
              ];
        for (const state of states) {
          for (const { step } of steps) {
            // Under its URL rule, only the steps that have a guide with one are looked for.
            if (shownBy === "url_rule" && !guides[step]?.onItsPage) continue;
            looks.push({ state, step });
          }
        }
      }
    }

    const since = new Date();
    const read: (Read | undefined)[] = [];
    const unread: string[] = [];
    let next = 0;
    let done = 0;
    const worker = async () => {
      for (let index = next++; index < looks.length; index = next++) {
        const look = looks[index];
        if (!look) continue;
        const user = `bench-${since.getTime().toString(36)}-${index}`;
        const once = await retried(() => lookOnce(browser, scripts, options, look, user));
        if (typeof once === "string") unread.push(once);
        else read[index] = once;
        progress?.(++done, looks.length);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, jobs) }, worker));
    // What the product recorded is read once every look is over, each
    // having waited long enough for the product to have given up.
    const reported = await product.reported(since);
    const rows = read.flatMap((look) =>
      look ? [{ ...look.row, reported: reported.has(look.user) }] : [],
    );
    return { rows, unread };
  } finally {
    await browser.close();
  }
}

/** A look's row, before what the product recorded of it is known, and the end user it ran as. */
interface Read {
  readonly row: Pick<ResultRow, "fixture" | "mutation" | "change"> &
    Omit<ProductResult, "reported">;
  readonly user: string;
}

/** A look runs a browser page against a server, so one that fails is run again, twice at most. */
async function retried<T>(run: () => Promise<T>): Promise<T> {
  let failure: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await run();
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/**
 * One look, on a page of its own. Returns its row, nothing where the
 * mutation has nothing to change on the fixture, or what was drawn where
 * the reader couldn't read it.
 */
async function lookOnce(
  browser: Browser,
  scripts: PageScripts,
  { product, seed, shownBy }: ProductOptions,
  { state, step }: Look,
  user: string,
): Promise<Read | string | undefined> {
  const { fixture, mutation } = state;
  const guide = product.guides[fixture.name]?.[step] ?? null;
  const context = await browser.newContext(pageSettings);
  try {
    // Each document the page loads identifies a user of its own, named
    // after the look's, which no earlier run has used: a product remembers
    // what a user has seen. A mutation that opens another URL loads a
    // second document, and its user must not have seen the guide on the first.
    let loads = 0;
    const only = shownBy === "url_rule" ? guide?.onItsPage : undefined;
    await serveFixtures(context, fixture, (html) =>
      product.install(html, `${user}-${++loads}`, only),
    );
    for (const origin of product.origins) {
      await context.route(`${origin}/**`, (route) => route.continue());
    }
    await context.addInitScript({ content: scripts.engine });
    await context.addInitScript({ content: scripts.harness });
    const page = await context.newPage();
    await load(page, fixture.url);
    const change = await state.apply({ page, fixture, seed });
    if (change === "not_applicable") return undefined;
    await asLoaded(page, fixture);

    if (guide && shownBy === "started") await product.start(page, guide.started);
    const reading = await read(page, step, product, guide ? wait : 0);
    const at = { fixture: fixture.name, mutation, change };
    const found = { engine: product.name, step, selector: guide?.selector ?? null };
    const as = `${user}-${loads}`;
    if (!reading.drawn) {
      const { expected } = reading;
      return {
        row: { ...at, ...found, expected, verdict: "nothing", found: null, among: 0 },
        user: as,
      };
    }
    if (reading.verdict === null) {
      return (
        `${fixture.name}, ${mutation}, step "${step}"` +
        `${change ? `, change ${JSON.stringify(change)}` : ""}: drawn at ${reading.at}`
      );
    }
    const { expected, verdict, found: element, among } = reading;
    return { row: { ...at, ...found, expected, verdict, found: element, among }, user: as };
  } finally {
    await context.close();
  }
}

/**
 * Reads the page until the product has drawn its tooltip and it has stopped
 * moving, or the wait is over with none drawn.
 */
async function read(
  page: Page,
  step: string,
  { drawn }: RealProduct,
  waitFor: number,
): Promise<TooltipReading> {
  const once = () =>
    page.evaluate(([s, d]) => window.dapBench.readTooltip(s, d), [step, drawn] as const);
  const deadline = Date.now() + waitFor;
  let reading = await once();
  while (Date.now() < deadline + wait) {
    if (!reading.drawn) {
      if (Date.now() >= deadline) return reading;
      await page.waitForTimeout(100);
      reading = await once();
      continue;
    }
    await page.waitForTimeout(still);
    const again = await once();
    // A tooltip that points at nothing yet may still be on its way, so it
    // is read again until the wait is over.
    const settled = again.drawn && again.at === reading.at;
    if (settled && (again.verdict !== null || Date.now() >= deadline)) return again;
    reading = again;
  }
  throw new Error(`The tooltip for step "${step}" never stopped moving.`);
}
