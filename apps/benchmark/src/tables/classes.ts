import { flagged } from "./how.ts";
import type { Baseline, BenchmarkResults, Product } from "../results.ts";
import {
  byBaseline,
  count,
  countsOf,
  emptyTally,
  enginesIn,
  isBaseline,
  productsIn,
  type ByEngine,
  type Engine,
  type MutableTally,
  type Tally,
} from "./tally.ts";

/**
 * For one mutation class, how often every engine pointed at the right
 * element, at a wrong one, or at nothing, fixture by fixture.
 *
 * A class is one mutation: one kind of change that breaks guides. It is
 * read from the rows by the mutation's name alone, so a mutation added
 * later gets its table with no change here.
 *
 * There is no table across classes, and no rate. How many looks each class
 * makes is ours to choose, so a rate averaged over them would be one we
 * chose too.
 */
export interface ClassTable {
  /** The mutation's name. */
  readonly mutation: string;
  /** One row per fixture it changed, in the order they ran. */
  readonly fixtures: readonly ClassRow[];
  /** The fixtures added up. */
  readonly total: ClassRow;
  /**
   * One row per case page it changed. A case page is written to break, so
   * none is in the total. `another-page` has only these: no fixture is an
   * app of several pages.
   */
  readonly cases: readonly ClassRow[];
  /** The case pages added up, apart from the total. */
  readonly caseTotal: ClassRow;
  /** The fixtures and case pages it found nothing to change on, which have no row. */
  readonly notApplicable: readonly string[];
}

/** One fixture's looks under one mutation, or several fixtures' added up. */
export interface ClassRow {
  /** The fixture's name, or what was added up. */
  readonly name: string;
  /**
   * The looks for the steps the change touched: every step, under a
   * mutation that changes the page as a whole, and the changed step alone
   * under one that changes one step at a time.
   */
  readonly changed: Looks;
  /**
   * Every other step, looked for again after each change to one step. None
   * under a mutation that changes the page as a whole. Counted apart,
   * because one sum would bury the 150 removals under the 1,500 looks for
   * steps nobody removed.
   */
  readonly others: Looks;
}

/**
 * Looks split by what the right answer is, since `nothing` means the
 * opposite in each half.
 */
export interface Looks {
  /** The step's element is on the page, so the right answer is that element, and nothing is a miss. */
  readonly onPage: Counted;
  /**
   * It isn't: removed, on a row scrolled off the page, or on another page
   * of the app. Nothing is the right answer, and any element is a wrong
   * one, so `right` is always 0 here.
   */
  readonly gone: Counted;
  /** Each engine's misses in both halves, by whether anyone is told. */
  readonly misses: ByEngine<Misses, Misses>;
}

export interface Counted {
  /** How often a step was looked for. */
  readonly looks: number;
  /** Each engine's verdicts on those looks. */
  readonly tally: Tally;
}

/**
 * An engine's misses, by whether anyone is told. A miss is a look it got
 * wrong: a wrong element, or nothing while the step's element is on the
 * page. They add up to its wrong elements in both halves and its `nothing`
 * in `onPage`.
 *
 * Remove Save from a form, and each selector shows the guide on Delete,
 * which slid into its slot. Nothing in a selector knows, so the author
 * hears of it when a customer complains. Where the engine follows the
 * selector there it flags the step, and where it shows nothing it reports
 * an abstain, so its author hears of both within hours.
 */
export interface Misses {
  /**
   * The engine says so: it showed nothing, which the product reports as an
   * abstain, or it flagged the step for the author to confirm. Always 0
   * for a baseline, which is a selector and reports nothing. The view that
   * alerts on these is M4's health view, which isn't built yet. For a real
   * product run beside them, the misses it recorded where its author can
   * see them (`reported` in ProductResult).
   */
  readonly reported: number;
  /**
   * A wrong element with nothing to say so: every one of a selector's, and
   * the engine's with no flag. For a real product, every miss it recorded
   * nothing for.
   */
  readonly silent: number;
  /**
   * A selector that matched nothing while the element is on the page. A
   * product built on one can see that. Whether it tells its author is the
   * product's doing, not the selector's, and isn't measured here, so these
   * are counted as neither reported nor silent. Always 0 for the engine.
   */
  readonly notMeasured: number;
}

interface MutableCounted {
  looks: number;
  tally: MutableTally;
}

interface MutableLooks {
  onPage: MutableCounted;
  gone: MutableCounted;
}

interface MutableRow {
  name: string;
  changed: MutableLooks;
  others: MutableLooks;
}

interface MutableTable {
  fixtures: Map<string, MutableRow>;
  total: MutableRow;
  cases: Map<string, MutableRow>;
  caseTotal: MutableRow;
  notApplicable: string[];
}

function emptyRow(name: string, products: readonly Product[]): MutableRow {
  const counted = (): MutableCounted => ({ looks: 0, tally: emptyTally(products) });
  const looks = (): MutableLooks => ({ onPage: counted(), gone: counted() });
  return { name, changed: looks(), others: looks() };
}

/** Every mutation's table, in the order the mutations first ran. */
export function classTables({
  cases,
  notApplicable,
  products = [],
  rows,
}: BenchmarkResults): ClassTable[] {
  const casePages = new Set(cases);
  const tables = new Map<string, MutableTable>();
  const tableOf = (mutation: string): MutableTable => {
    const table = tables.get(mutation) ?? {
      fixtures: new Map(),
      total: emptyRow("Total", products),
      cases: new Map(),
      caseTotal: emptyRow("Case pages", products),
      notApplicable: [],
    };
    tables.set(mutation, table);
    return table;
  };

  for (const row of rows) {
    const table = tableOf(row.mutation);
    const isCase = casePages.has(row.fixture);
    const own = isCase ? table.cases : table.fixtures;
    const fixture = own.get(row.fixture) ?? emptyRow(row.fixture, products);
    own.set(row.fixture, fixture);
    // A change with no step of its own, such as another page of the app,
    // changes the page for every step alike.
    const changed = row.change?.step ?? null;
    const touched = changed === null || changed === row.step;
    for (const into of [fixture, isCase ? table.caseTotal : table.total]) {
      const looks = touched ? into.changed : into.others;
      const counted = row.expected === null ? looks.gone : looks.onPage;
      if (row.engine === "fingerprint") counted.looks += 1;
      count(counted.tally, row);
    }
  }
  // A mutation that found nothing to change anywhere still gets its table,
  // so the report says it ran, after the ones that changed something.
  for (const { fixture, mutation } of notApplicable) tableOf(mutation).notApplicable.push(fixture);

  return Array.from(tables, ([mutation, table]) => ({
    mutation,
    fixtures: Array.from(table.fixtures.values(), finished),
    total: finished(table.total),
    cases: Array.from(table.cases.values(), finished),
    caseTotal: finished(table.caseTotal),
    notApplicable: table.notApplicable,
  }));
}

function finished({ name, changed, others }: MutableRow): ClassRow {
  const withMisses = (looks: MutableLooks): Looks => ({ ...looks, misses: missesOf(looks) });
  return { name, changed: withMisses(changed), others: withMisses(others) };
}

function missesOf({ onPage, gone }: MutableLooks): ByEngine<Misses, Misses> {
  const selector = (engine: Baseline): Misses => ({
    reported: 0,
    silent: onPage.tally[engine].wrong + gone.tally[engine].wrong,
    notMeasured: onPage.tally[engine].nothing,
  });
  // A product's misses are its wrong elements and, with the step's element
  // on the page, its nothings. It recorded some of them, and the rest are silent.
  const product = (name: Product): Misses => {
    const [on, off] = [onPage.tally[name], gone.tally[name]];
    const reported = (on?.reported ?? 0) + (off?.reported ?? 0);
    const missed = (on?.wrong ?? 0) + (on?.nothing ?? 0) + (off?.wrong ?? 0);
    return { reported, silent: missed - reported, notMeasured: 0 };
  };
  const ours = [onPage.tally.fingerprint, gone.tally.fingerprint];
  const wrong = ours.reduce((all, counts) => all + counts.wrong, 0);
  const flaggedWrong = ours.reduce((all, counts) => all + flagged(counts.by.wrong), 0);
  return {
    fingerprint: {
      reported: onPage.tally.fingerprint.nothing + flaggedWrong,
      silent: wrong - flaggedWrong,
      notMeasured: 0,
    },
    ...byBaseline(selector),
    ...Object.fromEntries(productsIn(onPage.tally).map((name) => [name, product(name)])),
  };
}

/**
 * The tables as `pnpm bench` prints them: under each mutation, one line per
 * fixture, then the fixtures' total, the case pages and theirs, and each
 * engine's misses by whether anyone is told.
 */
export function formatClassTables(tables: readonly ClassTable[]): string[] {
  return [
    "Every mutation class, fixture by fixture. Each engine's cell is right / wrong / nothing " +
      "on the looks with the step's element on the page, then wrong / nothing on the looks " +
      "with it gone, where nothing is the right answer. Under a mutation that changes one " +
      "step at a time, the changed step is counted apart from every other step. The misses " +
      "are each engine's wrong elements and, with the element on the page, its nothings: " +
      "reported where the engine abstained or flagged the step, silent where a wrong element " +
      "has nothing to say so, and for a selector that matched nothing, not measured.",
    ...tables.flatMap((table) => [
      `${table.mutation}:`,
      line("", "on page", "gone", enginesIn(table.total.changed.onPage.tally)),
      // With no fixture to add up, as under another-page, a total would be a row of noughts.
      ...(table.fixtures.length > 0 ? [...table.fixtures, table.total].flatMap(rowLines) : []),
      ...(table.cases.length > 0
        ? [...table.cases, { ...table.caseTotal, name: "Case pages, not in the total" }].flatMap(
            rowLines,
          )
        : []),
      ...missLines("on the fixtures", table.total),
      ...missLines("on the case pages", table.caseTotal),
      ...(table.notApplicable.length > 0
        ? [`  Nothing to change, so not run: ${table.notApplicable.join(", ")}`]
        : []),
    ]),
  ];
}

function line(name: string, onPage: string, gone: string, cells: readonly string[]): string {
  return [
    `  ${name.padEnd(44)}`,
    onPage.padStart(7),
    gone.padStart(6),
    "  ",
    ...cells.map((cell) => cell.padEnd(27)),
  ]
    .join("")
    .trimEnd();
}

/** Whether the row's mutation changes one step at a time, so it has other steps to count apart. */
function stepAtATime({ others }: ClassRow): boolean {
  return others.onPage.looks + others.gone.looks > 0;
}

function rowLines(row: ClassRow): string[] {
  const looksLine = (name: string, { onPage, gone }: Looks) => {
    const cell = (engine: Engine) => {
      const on = countsOf(onPage.tally, engine);
      const off = countsOf(gone.tally, engine);
      return `${on.right} / ${on.wrong} / ${on.nothing} · ${off.wrong} / ${off.nothing}`;
    };
    return line(name, String(onPage.looks), String(gone.looks), enginesIn(onPage.tally).map(cell));
  };
  if (!stepAtATime(row)) return [looksLine(row.name, row.changed)];
  return [
    looksLine(`${row.name}, changed step`, row.changed),
    looksLine(`${row.name}, other steps`, row.others),
  ];
}

function missLines(where: string, row: ClassRow): string[] {
  const say = (engine: Engine, { reported, silent, notMeasured }: Misses) =>
    engine === "fingerprint" || !isBaseline(engine)
      ? `${engine} ${reported} reported and ${silent} silent`
      : `${engine} ${silent} silent and ${notMeasured} not measured`;
  // A line of noughts says nothing the rows above don't.
  const missLine = (steps: string, { onPage, misses }: Looks) => {
    const each = enginesIn(onPage.tally).flatMap((engine) => {
      const missed = misses[engine];
      return missed ? [{ engine, missed }] : [];
    });
    return each.every(({ missed: m }) => m.reported + m.silent + m.notMeasured === 0)
      ? []
      : [`  Misses ${where}${steps}: ${each.map((e) => say(e.engine, e.missed)).join(", ")}`];
  };
  if (!stepAtATime(row)) return missLine("", row.changed);
  return [...missLine(", changed step", row.changed), ...missLine(", other steps", row.others)];
}
