import type { Fixture } from "../fixtures.ts";
import type { Mutation } from "../harness/harness.ts";
import { identity } from "../harness/identity.ts";
import type { ResultRow } from "../results.ts";
import { runProduct, type ProductOptions } from "./looks.ts";
import type { RealProduct } from "./product.ts";

/** A product's rows for a run, to go beside the engine's and the baselines'. */
export interface ProductRun {
  /** One row per look. */
  readonly rows: readonly ResultRow[];
  /**
   * The product's rows for the looks on another URL of the app, by the
   * guide with no URL rule. `rows` has the same looks by the guide with the
   * rule its author writes.
   */
  readonly withoutUrlRule: readonly ResultRow[];
}

/**
 * The mutations that open the app at another URL (`opensAnotherUrl`). A
 * real product decides whether a guide shows there by the URL rule its
 * author writes, so these looks are run twice: with the guide as the
 * builder leaves it, which has no rule and shows wherever it is started,
 * and with the rule an author writes for the step's page.
 *
 * The tables show the looks with the rule. It is how the product's own
 * documentation says to keep a guide to its page, the engine does the same
 * from the route it captured without being told, and against a guide with
 * no rule the engine would be measured against a mistake no careful author
 * makes. The looks without it are kept beside them, and printed, since they
 * say what the product does until its author writes the rule.
 */
const onAnotherUrl = (mutation: Mutation) => mutation.opensAnotherUrl === true;

/**
 * Runs the product on every fixture under every mutation. It throws where
 * the product drew a tooltip the reader couldn't read, or where a guide
 * with a URL rule doesn't show on its own page as the guide without one
 * does: either would make the product look worse than it is.
 */
export async function runWith(
  product: RealProduct,
  options: Omit<ProductOptions, "product" | "shownBy">,
): Promise<ProductRun> {
  // A product reads no route a developer states, so on a fixture's
  // -unstated version its looks are the fixture's.
  const fixtures = options.fixtures.filter(({ unstated }) => !unstated);
  const started = await runProduct({ ...options, fixtures, product, shownBy: "started" });
  const withRule = (fixture: Fixture) =>
    Object.values(product.guides[fixture.name] ?? {}).some((guide) => guide?.onItsPage);
  const byRule = await runProduct({
    ...options,
    product,
    shownBy: "url_rule",
    fixtures: fixtures.filter(withRule),
    mutations: options.mutations.filter(
      (mutation) => mutation === identity || onAnotherUrl(mutation),
    ),
  });
  const unread = [...started.unread, ...byRule.unread];
  if (unread.length > 0) {
    throw new Error(
      `${product.name} drew ${unread.length} tooltips that point at no element the reader can ` +
        `find, so the run isn't reported:\n  ${unread.join("\n  ")}`,
    );
  }

  const key = ({ fixture, mutation, change, step }: ResultRow) =>
    `${fixture} · ${mutation} · ${change ? JSON.stringify(change) : ""} · ${step}`;
  const ruled = new Map(byRule.rows.map((row) => [key(row), row]));
  const differs = started.rows.filter((row) => {
    const other = ruled.get(key(row));
    return row.mutation === identity.name && other && other.verdict !== row.verdict;
  });
  if (differs.length > 0) {
    throw new Error(
      `${product.name}'s guides with a URL rule don't show on their own page as the guides ` +
        `without one do, so the rule doesn't match its page: ${differs.map(key).join("; ")}`,
    );
  }
  const names = new Set(options.mutations.filter(onAnotherUrl).map(({ name }) => name));
  const replaced = (row: ResultRow) => names.has(row.mutation) && ruled.has(key(row));
  return {
    rows: started.rows.map((row) => (replaced(row) ? (ruled.get(key(row)) ?? row) : row)),
    withoutUrlRule: started.rows.filter(replaced),
  };
}
