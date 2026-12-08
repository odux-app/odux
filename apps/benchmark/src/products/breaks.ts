import type { AbstainReason } from "@odux/engine-core";
import { knownBreaks, knownMisses, knownProductBreaks, type FixedBy } from "../known-breaks.ts";
import { notShown, onceUnderIdentity } from "../parity.ts";
import type { Baseline, Product, ResultRow } from "../results.ts";

/**
 * Right-element parity against a real product: a step the product shows on
 * the right element and the engine doesn't is a bug, as it is against a
 * baseline, and gets a ticket that
 * specs the fix.
 */
export interface ProductBreak {
  /** The step and what was changed, as the lists of known breaks name it. */
  readonly key: string;
  readonly product: Product;
  /** What the engine did instead. */
  readonly engine: "nothing" | "wrong";
  /** Why it abstained, or null when it pointed at another element. */
  readonly reason: AbstainReason | null;
  /** The baselines that found the right element too, which makes it a parity break as well. */
  readonly alsoBy: readonly Baseline[];
  /**
   * The tickets that fix it, from the list that holds it: the parity
   * breaks, the misses, or the product's own. Null where none does, so it
   * needs a ticket.
   */
  readonly fixedBy: FixedBy | null;
}

/**
 * Every step in the results that a real product shows on the right element
 * and the engine doesn't. As for the parity breaks, a step a change didn't
 * touch that breaks just as it does on the unchanged page is listed once,
 * under identity.
 */
export function findProductBreaks(rows: readonly ResultRow[]): ProductBreak[] {
  const breaks = notShown(rows).filter(({ rightByProducts }) => rightByProducts.length > 0);
  return onceUnderIdentity(breaks, ({ engine }) => engine.verdict).flatMap((look) =>
    look.rightByProducts.map((product): ProductBreak => ({
      key: look.key,
      product,
      engine: look.engine.verdict,
      reason: look.engine.reason,
      alsoBy: look.rightBy,
      fixedBy: ticketsFor(look.key, product),
    })),
  );
}

function ticketsFor(key: string, product: Product): FixedBy | null {
  const lists = [
    knownProductBreaks[product],
    knownBreaks.findsNothing,
    knownBreaks.pointsElsewhere,
    knownMisses.findsNothing,
    knownMisses.pointsElsewhereFlagged,
    knownMisses.pointsElsewhereSilently,
  ];
  return lists.find((list) => Object.hasOwn(list, key))?.[key] ?? null;
}

/**
 * What a run with the products needs someone to do, one line each, or
 * nothing when every break has its ticket and the products' own lists hold
 * only what still breaks.
 */
export function productBreakProblems(
  breaks: readonly ProductBreak[],
  products: readonly Product[],
): string[] {
  const found = new Set(breaks.map(({ product, key }) => `${product} ${key}`));
  return [
    ...breaks
      .filter(({ fixedBy }) => fixedBy === null)
      .map(
        (b) => `New break against ${b.product}, fix it or list it with its ticket: ${describe(b)}`,
      ),
    ...products.flatMap((product) =>
      Object.keys(knownProductBreaks[product])
        .filter((key) => !found.has(`${product} ${key}`))
        .map((key) => `No longer breaks against ${product}, take it off the list: ${key}`),
    ),
  ];
}

export function describe({ key, product, engine, reason, alsoBy }: ProductBreak): string {
  const did = engine === "wrong" ? "points at another element" : `finds nothing (${reason})`;
  const also = alsoBy.length > 0 ? `, as does ${alsoBy.join(", ")}` : ", and no baseline does";
  return `${key}: the engine ${did}, and ${product} shows the right one${also}`;
}
