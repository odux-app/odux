import type { Report } from "../tables/report.ts";
import type { TestTool } from "../results.ts";
import { testToolNames, testTools } from "./baselines.ts";
import { productsSection, untunedSection } from "./extras.ts";
import { headline } from "./headline.ts";
import { html, type Html } from "./html.ts";
import { engineLabels } from "./labels.ts";
import { lists } from "./lists.ts";
import { tables } from "./tables.ts";

/**
 * The products whose results may go on the public page. UserGuiding's and
 * Pendo's runs stay internal (ODUX-111), so a report that holds any other
 * product is refused, not filtered.
 */
export const publishable: readonly string[] = ["usertour"];

/** Why a report can't be published, if it can't. */
export function unpublishable({ run }: Report): string[] {
  return [
    ...(run.without.length > 0
      ? [
          `The run left ${run.without.join(", ")} out of every fingerprint, which measures the ` +
            "engine without them, not the engine.",
        ]
      : []),
    ...(run.delivered
      ? [
          "The run had the engine resolve by delivered weights and thresholds, which measures " +
            "a tuning, not the engine as it is built.",
        ]
      : []),
    ...(run.products ?? [])
      .filter((product) => !publishable.includes(product))
      .map((product) => `${product}'s results stay internal (ODUX-111).`),
  ];
}

/**
 * The landing page, with a tag that says the visitor came from here
 * (ODUX-226). The results page had no link out, so a reader who wanted the
 * product had nothing to click. The landing page counts a visit with the tag
 * of the link the visitor followed, which is the only way a reader of this
 * page is ever counted: it has no script, and gets none for this.
 */
export const landingPage = "https://odux.app/?utm_source=results-page";

/**
 * What a page made from a run with uncommitted changes says under its lede.
 * The deploy looks for it (deployable.ts): no checkout reproduces such a
 * page, so it never goes live.
 */
export const uncommittedBanner: Html = html`<p class="warning">
  This run was made with changes the commit doesn't have, so no checkout reproduces it exactly.
</p>`;

/**
 * The results page: one HTML document that renders a run's report, and
 * counts nothing itself (report.ts). It has no script. Its stylesheet is
 * `style.css` beside it.
 */
export function renderPage(report: Report): string {
  const problems = unpublishable(report);
  if (problems.length > 0) throw new Error(problems.join(" "));
  return `<!doctype html>\n${page(report).html}\n`;
}

function page(report: Report): Html {
  const { run } = report;
  const commit = run.commit;
  const reproduce = commit
    ? `git checkout ${commit.sha}\npnpm install\n${bench(run.seed)}`
    : `pnpm install\n${bench(run.seed)}`;
  return html`<html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>Element-finding benchmark: results</title>
      <meta
        name="description"
        content="How often a guide still finds its element after a real app changes: our engine beside the CSS selector, XPath and nth-child path a recorder saves, and the locators Playwright, Selenium IDE and Cypress record."
      />
      <link rel="stylesheet" href="style.css" />
    </head>
    <body>
      <header>
        <h1>Does the guide still find its element after the app changes?</h1>
        <p class="lede">
          A product tour points at elements on someone else's app. When that app ships a release, a
          tour that looked its element up by a recorded selector stops showing, or shows on the
          wrong button, and nobody is told. This benchmark changes ${apps(report)} realistic apps
          the way releases and data change real ones, and counts what our engine does after each
          change, beside six other ways of finding an element.
        </p>
        <p><a href="${landingPage}">odux</a> is the product tour tool this engine is built for.</p>
        ${commit?.uncommitted ? uncommittedBanner : null}
        <dl class="run">
          <dt>Commit</dt>
          <dd>
            ${commit ? html`<code>${commit.sha.slice(0, 12)}</code>, ${commit.date.slice(0, 10)}` : "not recorded"}
          </dd>
          <dt>Engine</dt>
          <dd>${run.engineVersion}, bundle <code>${run.engineHash.slice(0, 12)}</code></dd>
          <dt>Browser</dt>
          <dd>${run.browser}</dd>
          <dt>Seed</dt>
          <dd>${run.seed}</dd>
        </dl>
        <p>
          The same numbers, from a fresh clone, take Node 24, pnpm and one command, which downloads
          the browser the first time and then runs for a few minutes:
        </p>
        <pre><code>${reproduce}</code></pre>
        <nav>
          <a href="#headline">The three counts</a> ·
          ${report.untuned.length > 0 ? html`<a href="#untuned">Pages never tuned on</a> · ` : null}${run.products?.length ? html`<a href="#usertour">A real product</a> · ` : null}<a
            href="#lists"
            >Every look we get wrong</a
          >
          · <a href="#tables">Every table</a> · <a href="#method">How it is measured</a>
        </nav>
      </header>
      <main>
        <section id="headline">
          <h2>The three counts, by whose page has the change</h2>
          <p>
            A <dfn>step</dfn> is one element a guide points at. A <dfn>look</dfn> is one step looked
            for on one page after one change. The goal is three counts against every other way of
            finding an element: whatever theirs finds, ours finds; where theirs fails on an element
            still on the page, ours finds it too; and ours points at a wrong element less often, and
            never silently. Every count is out of looks, on the fixtures, and no rate is averaged
            across kinds of change: how many looks each kind makes is ours to choose, so an average
            would be ours too.
          </p>
          <p>
            Each figure says whose page has the change. A total over all of them would mix the
            changes every end user sees with those on the author's own records, a page only the
            author's account has.
          </p>
          ${headline(report.groups)}
        </section>
        ${untunedSection(report)} ${productsSection(report)}
        <section id="lists">
          <h2>Every look our engine gets wrong</h2>
          ${lists(report)}
        </section>
        <section id="tables">
          <h2>Every table</h2>
          <p>The same report, table by table, as <code>pnpm bench</code> prints it.</p>
          ${tables(report)}
        </section>
        <section id="method">
          <h2>How it is measured</h2>
          ${method(report)}
        </section>
      </main>
      <footer>
        <p>
          Made by <code>pnpm --filter @odux/benchmark site</code> from the report
          <code>pnpm bench</code> writes beside its results. The page counts nothing itself.
        </p>
      </footer>
    </body>
  </html>`;
}

/** Every fixture the run changed: those in the totals and those still untuned. */
function apps({ fixtures, untuned }: Report): number {
  return fixtures.length + untuned.filter(({ fixture }) => !fixtures.includes(fixture)).length;
}

/** The command that makes a run with the seed: the root's `pnpm bench` passes no options on. */
function bench(seed: number): string {
  return seed === 1 ? "pnpm bench" : `pnpm --filter @odux/benchmark bench --seed ${seed}`;
}

/** The fixtures still untuned, which are in no total, in a sentence. */
function stillUntuned({ untuned }: Report): Html | null {
  const still = untuned.filter(({ tunedBy }) => tunedBy === null);
  if (still.length === 0) return null;
  // "a", "a and b", "a, b and c".
  const before = (i: number) => (i === 0 ? "" : i === still.length - 1 ? " and " : ", ");
  return html`${still.map(({ fixture }, i) => html`${before(i)}<code>${fixture}</code>`)}, which the
  engine was never tuned on, ${still.length === 1 ? "is" : "are"} shown apart, in none.`;
}

/** A test tool's package where the version is that package's: Cypress, through @cypress/unique-selector. */
function through(name: TestTool): string {
  const by = testTools[name].through;
  return by === undefined ? "" : `, through ${by}`;
}

function method(report: Report): Html {
  return html`<h3>The apps</h3>
    <p>
      ${report.fixtures.length} fixtures, each a realistic app built from a UI library's own demos:
      ${report.fixtures.map((fixture, i) => html`${i > 0 ? ", " : ""}<code>${fixture}</code>`)}.
      Every total is theirs. ${stillUntuned(report)} ${report.cases.length} case pages, each written
      to reproduce one look an engine got wrong, are run too, and counted apart in every table,
      never in a total.
    </p>
    <h3>Each look</h3>
    <p>
      Each step is recorded once, on the page nobody changed, by every engine: our engine records a
      fingerprint of the element, and each baseline the locator it would record. Then the page is
      loaded afresh, changed, and every step is looked for again by each. A look is right where it
      points at the step's own element, marked in the page by an attribute nothing reads but the
      grader, wrong where it points at another element, or at any element once the step's is gone,
      and nothing where it points at none.
    </p>
    <h3>The baselines</h3>
    <ul>
      <li>
        ${engineLabels["css-selector"]}, ${engineLabels["absolute-xpath"]} and
        ${engineLabels["nth-child-path"]}: the selectors a simple recorder saves, the same ones our
        engine records beside each fingerprint. Each finds the step's element on the page it was
        recorded on.
      </li>
      ${testToolNames.map(
        (name) =>
          html`<li>
            ${engineLabels[name]}${through(name)} ${testTools[name].version}:
            ${testTools[name].runs}
          </li>`,
      )}
    </ul>
    <p>
      Playwright, Selenium IDE and Cypress are test tools. They are used here the way a guide uses a
      locator: recorded once, and looked up after the app changed, with nobody to repair it. A
      test's author repairs a broken locator by hand. A guide's author isn't told.
    </p>
    <h3>Ticket ids</h3>
    <p>
      An id such as ODUX-174 names a ticket in our own tracker, which isn't public. The lists on
      this page name the tickets that fix each look.
    </p>
    <h3>What it doesn't cover yet</h3>
    <ul>
      <li>Closed shadow roots and cross-origin iframes: no fixture has one.</li>
      <li>
        Whether anyone is told: our engine reports every abstain and flag, but the health view that
        alerts on them is in a later milestone and isn't built yet.
      </li>
      <li>Commercial products: none is published here.</li>
    </ul>`;
}
