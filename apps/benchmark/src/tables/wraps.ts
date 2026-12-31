import { flagged, type HowCounts } from "./how.ts";
import { shadowDom } from "../mutations/shadow.ts";
import { wrap, wrapRelabel } from "../mutations/wrap.ts";
import {
  shadowHowLabels,
  wrapHowLabels,
  wrapHows,
  type BenchmarkResults,
  type Product,
  type ResultRow,
  type Wrap,
  type WrapHow,
} from "../results.ts";
import { count, countsOf, emptyTally, enginesIn, type MutableTally, type Tally } from "./tally.ts";

/**
 * The wrap, wrap-relabel and shadow-dom mutations' looks for the changed
 * step, by how it was wrapped, moved or put in a shadow root, with the
 * steps that had twins at capture counted apart from the rest (ODUX-51,
 * ODUX-55). A step with no twin is told by its own
 * look, which a wrapper doesn't change. A step with twins is told from them
 * by where it sits: its record, or its recorded place, read on each twin's
 * row. A wrapper between a control and
 * its row is the one change that moves that row, and a shadow host is one
 * more such level, so a count over both kinds of step would hide it. Each row says what decided each look the engine
 * showed: its score, its record, its place, or a recorded selector it
 * followed, flagged. Every element is on the page under these mutations.
 *
 * The case pages, written to break, are counted apart from the fixtures,
 * and in no total with them. Every other step on the page, looked for again
 * after each change, is in the mutations' class tables (classes.ts).
 */
export interface WrapTable {
  readonly fixtures: WrapPart;
  readonly cases: WrapPart;
}

export interface WrapPart {
  /** One row per mutation, kind of step and change that has looks, in that order. */
  readonly rows: readonly WrapRow[];
}

export interface WrapRow {
  readonly mutation: string;
  /** Whether the steps had twins at capture. */
  readonly twins: boolean;
  readonly how: WrapHow;
  /** Whether the change was made to each element like the step's too, as on every row. */
  readonly everyCopy: boolean;
  /** How often the changed step was looked for, its element on the page each time. */
  readonly looks: number;
  /** Each engine's verdicts, the engine's with what each of its elements rested on. */
  readonly tally: Tally;
}

type WrapRowOf = ResultRow & { readonly change: Wrap };

interface MutableRow {
  readonly mutation: string;
  readonly twins: boolean;
  readonly how: WrapHow;
  readonly everyCopy: boolean;
  looks: number;
  tally: MutableTally;
}

const mutationNames: readonly string[] = [wrap.name, wrapRelabel.name, shadowDom.name];

export function wrapTable({ cases, products = [], rows }: BenchmarkResults): WrapTable {
  const changed = rows.filter(
    (row): row is WrapRowOf =>
      mutationNames.includes(row.mutation) &&
      row.change?.type === "wrap" &&
      row.change.step === row.step,
  );
  const part = (onCases: boolean): WrapPart =>
    partOf(
      changed.filter(({ fixture }) => cases.includes(fixture) === onCases),
      products,
    );
  return { fixtures: part(false), cases: part(true) };
}

function partOf(rows: readonly WrapRowOf[], products: readonly Product[]): WrapPart {
  const made = new Map<string, MutableRow>();
  const keyOf = (mutation: string, twins: boolean, how: WrapHow, everyCopy: boolean) =>
    `${mutation} ${twins} ${how} ${everyCopy}`;
  for (const row of rows) {
    const { twins, how, everyCopy } = row.change;
    const key = keyOf(row.mutation, twins, how, everyCopy);
    const into = made.get(key) ?? {
      mutation: row.mutation,
      twins,
      how,
      everyCopy,
      looks: 0,
      tally: emptyTally(products),
    };
    made.set(key, into);
    if (row.engine === "fingerprint") into.looks += 1;
    count(into.tally, row);
  }
  // In a fixed order, so two runs print their rows alike: by mutation, the
  // steps with no twins first, then by how, the step alone first.
  const ordered = mutationNames.flatMap((mutation) =>
    [false, true].flatMap((twins) =>
      wrapHows.flatMap((how) =>
        [false, true].flatMap((everyCopy) => {
          const row = made.get(keyOf(mutation, twins, how, everyCopy));
          return row ? [row] : [];
        }),
      ),
    ),
  );
  return { rows: ordered };
}

/**
 * The table as `pnpm bench` prints it: for the fixtures, then the case
 * pages, one line per mutation, kind of step and change, with what decided
 * each look the engine showed and each engine's right / wrong / nothing.
 */
export function formatWrapTable(table: WrapTable): string[] {
  return [
    "Wrapped, moved and put in a shadow root: the changed step under wrap, wrap-relabel and " +
      "shadow-dom, the steps that had twins at capture apart from the rest, by how the change " +
      "was made. The engine's right elements " +
      "are split by what decided each: its score, its record, its recorded place, or a recorded " +
      "selector it followed, flagged. Each engine's cell is right / wrong / nothing; every " +
      "step's element is on the page.",
    ...partLines("On the fixtures", table.fixtures),
    ...partLines("On the case pages, in no total with the fixtures", table.cases),
  ];
}

function partLines(where: string, { rows }: WrapPart): string[] {
  const [first] = rows;
  if (!first) return [`${where}: nothing was wrapped.`];
  const engines = enginesIn(first.tally);
  const decided: readonly [string, (counts: HowCounts) => number][] = [
    ["score", (counts) => counts.score],
    ["record", (counts) => counts.record],
    ["place", (counts) => counts.place],
    ["flagged", flagged],
  ];
  const width = Math.max(...rows.map((row) => labelOf(row).length));
  const header = [
    `  ${"".padEnd(width)}`,
    "looks".padStart(6),
    "  ",
    ...decided.map(([name]) => name.padEnd(8)),
    ...engines.map((engine) => engine.padEnd(17)),
  ]
    .join("")
    .trimEnd();
  const rowLine = (row: WrapRow) => {
    const { by } = row.tally.fingerprint;
    const right = (read: (counts: HowCounts) => number) => String(read(by.right)).padEnd(8);
    return [
      `  ${labelOf(row).padEnd(width)}`,
      String(row.looks).padStart(6),
      "  ",
      ...decided.map(([, read]) => right(read)),
      ...engines.map((engine) => {
        const { right: r, wrong, nothing } = countsOf(row.tally, engine);
        return `${r} / ${wrong} / ${nothing}`.padEnd(17);
      }),
    ]
      .join("")
      .trimEnd();
  };
  const wrongFlagged = rows.reduce((all, row) => all + flagged(row.tally.fingerprint.by.wrong), 0);
  const wrong = rows.reduce((all, row) => all + row.tally.fingerprint.wrong, 0);
  return [
    `${where}: ${rows.reduce((all, row) => all + row.looks, 0)} looks. Of the engine's wrong ` +
      `elements, ${wrongFlagged} flagged and ${wrong - wrongFlagged} with no flag.`,
    header,
    ...rows.map(rowLine),
  ];
}

/** A row's mutation, kind of step and change, as `shadow-dom, twins: in a shadow root, each like it`. */
export function labelOf({ mutation, twins, how, everyCopy }: WrapRow): string {
  const made =
    mutation === shadowDom.name && how !== "moved" ? shadowHowLabels[how] : wrapHowLabels[how];
  return `${mutation}, ${twins ? "twins" : "no twins"}: ${made}${everyCopy ? ", each like it" : ""}`;
}
