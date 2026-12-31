import { emptyHowCounts, flagged, howShown, type How, type HowCounts } from "./how.ts";
import type { Baseline, Product, ProductResult, ResultRow, Verdict } from "../results.ts";

// Counting each engine's verdicts, for every table `pnpm bench` prints and
// the report holds: every mutation class (classes.ts), the label rewrites
// beside the removals (paired.ts), the virtualized list at the top and
// scrolled (virtualized.ts), and the wrong elements by kind of change
// (unchanged.ts). One counter for all of them, so no table can count a look
// another way.

export type Engine = "fingerprint" | Baseline | Product;

/** The baselines, in the order of every table's columns. */
export const baselineNames: readonly Baseline[] = [
  "css-selector",
  "absolute-xpath",
  "nth-child-path",
  "playwright",
  "selenium-ide",
  "cypress",
];

/** Something made for each baseline, such as its counts. */
export function byBaseline<T>(make: (baseline: Baseline) => T): Record<Baseline, T> {
  return Object.fromEntries(baselineNames.map((name) => [name, make(name)])) as Record<Baseline, T>;
}

/** The engines every run has: ours and the baselines. */
export const engines: readonly ("fingerprint" | Baseline)[] = ["fingerprint", ...baselineNames];

/** Every real product a run may also have run (src/products). */
export const productNames: readonly Product[] = ["usertour"];

/**
 * Something held for every engine of a run: ours and the baselines always,
 * and each real product the run also ran. A run in CI has none.
 */
export type ByEngine<Ours, Theirs, Products = Theirs> = { readonly fingerprint: Ours } & Readonly<
  Record<Baseline, Theirs>
> &
  Readonly<Partial<Record<Product, Products>>>;

/** How often an engine found the right element, a wrong one, or nothing. */
export type Counts = Readonly<Record<Verdict, number>>;

/**
 * A real product's counts, with how many of its misses it recorded where
 * its author can see them (`reported` in ProductResult). A miss is a wrong
 * element, or nothing while the step's element is on the page.
 */
export interface ProductCounts extends Counts {
  readonly reported: number;
}

/**
 * The engine's own counts, with what its outcome says and a selector's
 * can't: a selector never says what it went on, and never has a candidate
 * it held back.
 */
export interface OurCounts extends Counts {
  /**
   * What each right and each wrong element rested on (how.ts). The ones it
   * showed flagged, for the author to confirm, are `flagged(by.right)` and
   * `flagged(by.wrong)`. A wrong element with no flag is the worst outcome
   * there is, since nobody is told, so it is split by what decided it: the
   * score, the step's record or its place.
   */
  readonly by: Readonly<Record<Shown, HowCounts>>;
  /**
   * Of `nothing`, the looks that cost the author one click: the engine
   * abstained `low`, with one candidate that led by the margin and that it
   * didn't trust, and that candidate is the step's element. Sign in renamed
   * Log in and moved to another toolbar fails the name check, and no
   * recorded selector finds it there, so it isn't shown, but the authoring
   * tool can put that one candidate to the author to confirm. Every other
   * `nothing` leaves the author to pick the element again. A `low`
   * candidate that is another element isn't counted: confirming it would
   * put the step on the wrong control.
   */
  readonly oneClick: number;
}

/** The verdicts where an engine showed the step on an element. */
type Shown = Exclude<Verdict, "nothing">;

/** Each engine's counts. */
export type Tally = ByEngine<OurCounts, Counts, ProductCounts>;

type MutableCounts = Record<Verdict, number>;
export type MutableTally = Record<Baseline, MutableCounts> & {
  fingerprint: MutableCounts & { by: Record<Shown, Record<How, number>>; oneClick: number };
} & Partial<Record<Product, MutableCounts & { reported: number }>>;

/** A tally of noughts, with a count for each product the run also ran. */
export function emptyTally(products: readonly Product[] = []): MutableTally {
  const counts = (): MutableCounts => ({ right: 0, wrong: 0, nothing: 0 });
  return {
    fingerprint: {
      ...counts(),
      by: { right: emptyHowCounts(), wrong: emptyHowCounts() },
      oneClick: 0,
    },
    ...byBaseline(counts),
    ...Object.fromEntries(products.map((product) => [product, { ...counts(), reported: 0 }])),
  };
}

export function isBaseline(engine: Engine): engine is Baseline {
  return (baselineNames as readonly Engine[]).includes(engine);
}

/** Whether the row is a real product's, read off the page it drew on. */
export function isProductRow(row: ResultRow): row is ResultRow & ProductResult {
  return "among" in row;
}

/** Adds the row's verdict to its engine's counts, and for the engine what the outcome says of it. */
export function count(tally: MutableTally, row: ResultRow): void {
  if (isProductRow(row)) {
    const theirs = tally[row.engine];
    if (!theirs) throw new Error(`The run's products don't name ${row.engine}, which has rows.`);
    theirs[row.verdict] += 1;
    const missed = row.verdict === "wrong" || (row.verdict === "nothing" && row.expected !== null);
    if (missed && row.reported) theirs.reported += 1;
    return;
  }
  tally[row.engine][row.verdict] += 1;
  if (row.engine !== "fingerprint") return;
  const ours = tally.fingerprint;
  if (row.verdict !== "nothing") ours.by[row.verdict][howShown(row)] += 1;
  else if (row.tier === "low" && row.closest[0]?.step === row.step) ours.oneClick += 1;
}

/** The products a tally has counts for, which are the ones its run also ran. */
export function productsIn(tally: Tally): readonly Product[] {
  return productNames.filter((product) => tally[product] !== undefined);
}

/** A tally's engines in the order of its columns: ours, the baselines, then the run's products. */
export function enginesIn(tally: Tally): readonly Engine[] {
  return ["fingerprint", ...baselineNames, ...productsIn(tally)];
}

/** An engine's counts in the tally. Noughts for a product the run didn't run. */
export function countsOf(tally: Tally, engine: Engine): Counts {
  return tally[engine] ?? { right: 0, wrong: 0, nothing: 0 };
}

/**
 * The columns of a table of such tallies, one per engine, with the
 * engine's flagged column after its own: of its right and wrong elements,
 * those it showed only by following a recorded selector.
 */
export function tallyHeader(tally: Tally): readonly string[] {
  const [, ...others] = enginesIn(tally);
  return [
    "fingerprint".padEnd(16),
    "flagged".padEnd(10),
    ...others.map((engine) => engine.padEnd(16)),
  ];
}

/** A tally's cells under tallyHeader: right / wrong / nothing for each engine. */
export function tallyCells(tally: Tally): string[] {
  const cell = ({ right, wrong, nothing }: Counts) => `${right} / ${wrong} / ${nothing}`.padEnd(16);
  const { by } = tally.fingerprint;
  return [
    cell(tally.fingerprint),
    `${flagged(by.right)} / ${flagged(by.wrong)}`.padEnd(10),
    ...enginesIn(tally)
      .slice(1)
      .map((engine) => cell(countsOf(tally, engine))),
  ];
}
