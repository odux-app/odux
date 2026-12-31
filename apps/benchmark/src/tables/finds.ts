import { emptyHowCounts, hows, howShown, sum, type HowCounts } from "./how.ts";
import { looks, type Look } from "./parity.ts";
import type { Baseline, BenchmarkResults, Product } from "../results.ts";
import { baselineNames as baselines, byBaseline, productNames } from "./tally.ts";

/**
 * The first two of the three counts the engine is held to, against each
 * baseline, on every look where the step's element is on the
 * page:
 *
 * - whatever theirs finds, ours finds: of the looks the baseline is right
 *   on, how many the engine is right on too. Short of all of them is a
 *   parity break (parity.ts).
 * - where theirs fails on an element that is still on the page, ours finds
 *   it too: of the looks the baseline shows nothing or another element on,
 *   how many the engine is right on. Short of all of them is a miss, a
 *   parity break where another baseline finds it and otherwise one for
 *   miss.ts.
 *
 * The third count, wrong elements, is read where the right answer is
 * nothing as well, in the tables of paired.ts and virtualized.ts.
 *
 * A find isn't worth the same however it was made, so each count also says
 * how the engine found the element (`How` in how.ts). After a rewrite the
 * CSS selector still finds Save changes, and so does the engine, but only
 * by following that same selector, flagged: it is no better than the
 * selector there, and its author has a step to confirm. Where the redesign
 * swapped the classes too, the CSS selector fails and the engine finds the
 * button, but by following the nth-child path, flagged: a find the
 * selector misses, and still not one on the engine's own score.
 *
 * Only the fixtures are counted, never case pages, which are written to
 * break. Each kind of change is one mutation.
 */
export interface FindsTable {
  /** One row per mutation that left a step's element on a page, in the order they ran. */
  readonly kinds: readonly FindsRow[];
  readonly total: FindsRow;
}

export interface FindsRow {
  /** The mutation's name, or `total`. */
  readonly kind: string;
  /** How often a step was looked for while its element was on the page. */
  readonly looks: number;
  /** How the engine found the element on those looks. They add up to `looks` less its misses. */
  readonly found: HowCounts;
  /** Beside each baseline, and each real product the run also ran. */
  readonly against: AgainstEach;
}

/** The engine beside each baseline, and each real product the run also ran. */
export type AgainstEach = Readonly<Record<Baseline, Against>> &
  Readonly<Partial<Record<Product, Against>>>;

/** The engine beside one baseline, or one real product. */
export interface Against {
  /** The looks the baseline is right on. */
  readonly theirsFinds: number;
  /** How the engine found the element on those. */
  readonly oursToo: HowCounts;
  /** The looks the baseline shows nothing or another element on. */
  readonly theirsFails: number;
  /** How the engine found the element on those it is right on. */
  readonly oursFinds: HowCounts;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends number ? number : Mutable<T[K]> };

export type MutableAgainstEach = Mutable<AgainstEach>;

/** Noughts beside each baseline, and each product the run also ran. */
export function emptyAgainst(products: readonly Product[]): MutableAgainstEach {
  const against = (): Mutable<Against> => ({
    theirsFinds: 0,
    oursToo: emptyHowCounts(),
    theirsFails: 0,
    oursFinds: emptyHowCounts(),
  });
  return {
    ...byBaseline(against),
    ...Object.fromEntries(products.map((product) => [product, against()])),
  };
}

/**
 * Counts one look where the step's element is on the page beside each
 * baseline and product: among the looks it finds or those it fails on, and
 * how the engine found the element there, if it did.
 */
export function countAgainst(
  into: MutableAgainstEach,
  { engine, rightBy, rightByProducts }: Look,
): void {
  const how = engine.verdict === "right" ? howShown(engine) : null;
  for (const other of [...baselines, ...productNames]) {
    const against = into[other];
    if (!against) continue;
    if ([...rightBy, ...rightByProducts].includes(other)) {
      against.theirsFinds += 1;
      if (how) against.oursToo[how] += 1;
    } else {
      against.theirsFails += 1;
      if (how) against.oursFinds[how] += 1;
    }
  }
}

function emptyRow(kind: string, products: readonly Product[]): Mutable<FindsRow> {
  return { kind, looks: 0, found: emptyHowCounts(), against: emptyAgainst(products) };
}

export function findsTable({ cases, products = [], rows }: BenchmarkResults): FindsTable {
  const kinds = new Map<string, Mutable<FindsRow>>();
  const total = emptyRow("total", products);
  for (const look of looks(rows)) {
    const { engine } = look;
    if (engine.expected === null || cases.includes(engine.fixture)) continue;
    const kind = kinds.get(engine.mutation) ?? emptyRow(engine.mutation, products);
    kinds.set(engine.mutation, kind);
    const how = engine.verdict === "right" ? howShown(engine) : null;
    for (const row of [kind, total]) {
      row.looks += 1;
      if (how) row.found[how] += 1;
      countAgainst(row.against, look);
    }
  }
  return { kinds: [...kinds.values()], total };
}

/**
 * The two tables as `pnpm bench` prints them, one line per kind of change:
 * the counts against each baseline, then how the engine found the elements.
 */
export function formatFindsTable({ kinds, total }: FindsTable): string[] {
  const others = [...baselines, ...productNames].flatMap((name) =>
    total.against[name] ? [name] : [],
  );
  const share = (ours: number, of: number) => `${ours} of ${of}`;
  const counts = (label: string, row: FindsRow) =>
    [
      `  ${label.padEnd(22)}`,
      share(sum(row.found), row.looks).padEnd(16),
      ...others.flatMap((other) => {
        const against = row.against[other];
        if (!against) return [];
        const { theirsFinds, oursToo, theirsFails, oursFinds } = against;
        return [
          share(sum(oursToo), theirsFinds).padEnd(15),
          share(sum(oursFinds), theirsFails).padEnd(13),
        ];
      }),
    ]
      .join("")
      .trimEnd();
  const how = (label: string, found: HowCounts) =>
    `  ${label.padEnd(28)}${String(sum(found)).padStart(5)}  ${hows
      .map((name, i) => String(found[name]).padEnd(howColumns[i]?.length ?? 0))
      .join("")}`.trimEnd();
  return [
    `Finds, on the fixtures: of the ${total.looks} looks where the step's element is on the ` +
      `page, the engine shows it on ${sum(total.found)}. Beside each baseline, "finds" is the ` +
      'looks the baseline is right on, and "fails" the looks it shows nothing or another ' +
      "element on. Each cell is how many of those the engine is right on.",
    [`  ${"".padEnd(22)}`, "fingerprint".padEnd(16), ...others.map((other) => other.padEnd(28))]
      .join("")
      .trimEnd(),
    [
      `  ${"".padEnd(22)}`,
      "".padEnd(16),
      ...others.flatMap(() => ["finds".padEnd(15), "fails".padEnd(13)]),
    ]
      .join("")
      .trimEnd(),
    ...kinds.map((row) => counts(row.kind, row)),
    counts("Total", total),
    "How the engine found them: on its own score, a step with twins told from them by its " +
      "record or its recorded place, or, flagged for the author to confirm, only by following " +
      "a recorded selector.",
    `  ${"".padEnd(28)}${"finds".padStart(5)}  ${howColumns.join("")}`.trimEnd(),
    ...kinds.map((row) => how(row.kind, row.found)),
    how("Total", total.found),
    ...others.flatMap((other) => {
      const against = total.against[other];
      return against
        ? [
            how(`Where ${other} finds`, against.oursToo),
            how(`Where ${other} fails`, against.oursFinds),
          ]
        : [];
    }),
  ];
}

/** The second table's columns, in the order of `hows`. */
const howColumns: readonly string[] = [
  "score".padEnd(7),
  "record".padEnd(8),
  "place".padEnd(7),
  "flagged: css".padEnd(14),
  "nth-child".padEnd(11),
  "xpath",
];
