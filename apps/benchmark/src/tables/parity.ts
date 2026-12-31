import type { AbstainReason } from "@odux/engine-core";
import { knownBreaks, type BreakLists } from "./known-breaks.ts";
import { identity } from "../harness/identity.ts";
import {
  changeName,
  type Baseline,
  type BenchmarkResults,
  type Product,
  type ResultRow,
} from "../results.ts";
import { isBaseline, isProductRow } from "./tally.ts";

/**
 * Right-element parity: wherever a
 * selector-based DAP shows a guide on the right element, ours shows it too.
 * The baselines stand in for those DAPs. A step where any baseline finds the
 * right element and the engine doesn't breaks the rule, whether the engine
 * found nothing or another element.
 */
export interface ParityBreak {
  /** The step and what was changed, as the list of known breaks names it (see breakKey). */
  readonly key: string;
  /** What the engine did instead. Pointing at another element is the worse of the two. */
  readonly engine: "nothing" | "wrong";
  /** Why it abstained, or null when it pointed at another element. */
  readonly reason: AbstainReason | null;
  /** The baselines that found the right element. */
  readonly rightBy: readonly Baseline[];
}

/**
 * Every step in the results where a baseline finds the right element and the
 * engine doesn't.
 *
 * A mutation that changes one step at a time looks for every step after
 * each change. A step the change didn't touch that breaks just as it does
 * on the unchanged page is that page's break, listed once under identity,
 * so it isn't listed again for each change. Where it breaks differently, or
 * only after the change, it is the change's break.
 */
export function findBreaks(rows: readonly ResultRow[]): ParityBreak[] {
  const breaks = notShown(rows).filter(({ rightBy }) => rightBy.length > 0);
  return onceUnderIdentity(breaks, ({ engine }) => engine.verdict).map(
    ({ key, engine, rightBy }): ParityBreak => ({
      key,
      engine: engine.verdict,
      reason: engine.reason,
      rightBy,
    }),
  );
}

export type EngineRow = Extract<ResultRow, { engine: "fingerprint" }>;

/**
 * One look for one step: the page after one change, with the engine's
 * outcome and the baselines that found the step's element there.
 */
export interface Look {
  /** The step and what was changed, as the lists of known breaks name it (see breakKey). */
  readonly key: string;
  readonly engine: EngineRow;
  /** The baselines that found the right element. None when the element is gone. */
  readonly rightBy: readonly Baseline[];
  /**
   * The real products that showed the step on the right element, in a run
   * that also ran them. They are no part of the parity and miss checks,
   * whose lists are the baselines', which every run has: src/tables/product-breaks.ts
   * reads them.
   */
  readonly rightByProducts: readonly Product[];
}

/** The results grouped into looks, each engine's row for the same step on the same page. */
export function looks(rows: readonly ResultRow[]): Look[] {
  const steps = new Map<string, ResultRow[]>();
  for (const row of rows) {
    const key = breakKey(row);
    steps.set(key, [...(steps.get(key) ?? []), row]);
  }
  return Array.from(steps, ([key, results]) => {
    const engine = results.find((row): row is EngineRow => row.engine === "fingerprint");
    if (!engine) throw new Error(`${key} has no row for the engine.`);
    const rightBy = results.flatMap((row) =>
      isBaseline(row.engine) && row.verdict === "right" ? [row.engine] : [],
    );
    const rightByProducts = results.flatMap((row) =>
      isProductRow(row) && row.verdict === "right" ? [row.engine] : [],
    );
    return { key, engine, rightBy, rightByProducts };
  });
}

/**
 * A look for a step whose element is on the page, where the engine shows
 * nothing or another element. With a baseline in `rightBy` it breaks parity.
 * With none, it is a miss that no selector finds either (miss.ts).
 */
export type NotShown = Look & {
  readonly engine: { readonly verdict: "nothing" | "wrong" };
};

/**
 * Every look in the results where the step's element is on the page and the
 * engine doesn't show it. A look where the element is gone is never one:
 * nothing is the right answer there, and an element shown there is a false
 * positive, which the tables and wrong-page.ts count.
 */
export function notShown(rows: readonly ResultRow[]): NotShown[] {
  return looks(rows).filter(
    (look): look is NotShown => look.engine.expected !== null && look.engine.verdict !== "right",
  );
}

/**
 * Leaves out each look for a step the change didn't touch that comes out as
 * it does on the unchanged page. That one is the page's own, listed once,
 * under identity. `outcome` names what the engine did, as finely as the list
 * the looks go on tells outcomes apart, so a look that got worse after the
 * change stays.
 */
export function onceUnderIdentity(
  looks: readonly NotShown[],
  outcome: (look: NotShown) => string,
): NotShown[] {
  const stepOf = ({ engine }: NotShown) => `${engine.fixture} · ${engine.step}`;
  const onUnchangedPage = new Map(
    looks
      .filter(({ engine }) => engine.mutation === identity.name)
      .map((look) => [stepOf(look), outcome(look)]),
  );
  return looks.filter((look) => {
    // Another page changes every step's page, so none is untouched there.
    const changed = look.engine.change?.step ?? null;
    const untouched = changed !== null && changed !== look.engine.step;
    return !untouched || onUnchangedPage.get(stepOf(look)) !== outcome(look);
  });
}

/**
 * `fixture · mutation · step`, with the change in brackets after the
 * mutation for one that changes one step at a time:
 * `invoices · remove (export) · import`.
 */
export function breakKey({ fixture, mutation, change, step }: ResultRow): string {
  const changed = change ? ` (${changeName(change)})` : "";
  return `${fixture} · ${mutation}${changed} · ${step}`;
}

/** How a run's breaks compare with the list of known breaks. */
export interface ParityReport {
  readonly breaks: readonly ParityBreak[];
  /** Breaks the list doesn't have. */
  readonly unlisted: readonly ParityBreak[];
  /**
   * Breaks the list has under the other outcome. Most often a step the
   * engine found nothing for now points at another element, which is worse.
   */
  readonly changed: readonly ParityBreak[];
  /**
   * Listed breaks the run doesn't have: the engine now finds the right
   * element, no baseline does any more, or the step is gone.
   */
  readonly gone: readonly string[];
}

/**
 * The run's breaks against a list of them: knownBreaks for every fixture's
 * rows, and unstatedBreaks for the rows of each fixture's `-unstated`
 * version, which are kept apart (byRoute).
 */
export function checkParity(
  rows: readonly ResultRow[],
  known: BreakLists<unknown> = knownBreaks,
): ParityReport {
  const breaks = findBreaks(rows);
  const listed = (key: string): keyof BreakLists<unknown> | undefined =>
    Object.hasOwn(known.findsNothing, key)
      ? "findsNothing"
      : Object.hasOwn(known.pointsElsewhere, key)
        ? "pointsElsewhere"
        : undefined;
  const expected = { nothing: "findsNothing", wrong: "pointsElsewhere" } as const;
  const found = new Set(breaks.map(({ key }) => key));
  return {
    breaks,
    unlisted: breaks.filter(({ key }) => listed(key) === undefined),
    changed: breaks.filter(({ key, engine }) => {
      const list = listed(key);
      return list !== undefined && list !== expected[engine];
    }),
    gone: [...Object.keys(known.findsNothing), ...Object.keys(known.pointsElsewhere)].filter(
      (key) => !found.has(key),
    ),
  };
}

/**
 * What a report needs someone to do, one line each, or nothing when the run
 * breaks parity exactly where the list says.
 */
export function parityProblems(
  { unlisted, changed, gone }: ParityReport,
  listIt = "list it with its ticket",
): string[] {
  return [
    ...unlisted.map((b) => `New break, fix it or ${listIt}: ${describe(b)}`),
    ...changed.map((b) => `Listed under the other outcome, move it: ${describe(b)}`),
    ...gone.map((key) => `No longer breaks, take it off the list: ${key}`),
  ];
}

function describe({ key, engine, reason, rightBy }: ParityBreak): string {
  const did = engine === "wrong" ? "points at another element" : `finds nothing (${reason})`;
  return `${key}: the engine ${did}, and ${rightBy.join(", ")} found the right one`;
}

/**
 * The rows of every fixture's `-unstated` version, and every other row. A
 * fixture whose developer states its route also runs with nothing stated,
 * and the parity breaks there are listed apart, in unstatedBreaks, so the
 * launch doesn't wait on them (agreed 26 Nov 2026, ODUX-98).
 */
export function byRoute({ rows, unstated = [] }: Pick<BenchmarkResults, "rows" | "unstated">): {
  readonly stated: readonly ResultRow[];
  readonly unstated: readonly ResultRow[];
} {
  const apart = new Set(unstated);
  return {
    stated: rows.filter(({ fixture }) => !apart.has(fixture)),
    unstated: rows.filter(({ fixture }) => apart.has(fixture)),
  };
}

/** What `parityProblems` asks for a break on an `-unstated` version, which no ticket fixes. */
export const listUnstated = "list it in unstatedBreaks";
