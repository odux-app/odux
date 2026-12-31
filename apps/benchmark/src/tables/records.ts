import type { Counted } from "./classes.ts";
import { flagged } from "./how.ts";
import { changeRecord } from "../mutations/change-record.ts";
import {
  recordChangeLabels,
  recordChanges,
  type BenchmarkResults,
  type Product,
  type RecordChange,
  type RecordChangeName,
  type ResultRow,
} from "../results.ts";
import {
  count,
  countsOf,
  emptyTally,
  enginesIn,
  type Engine,
  type MutableTally,
  type Tally,
} from "./tally.ts";

/**
 * The change-record mutation's looks for the changed step, change by
 * change: the record removed, moved, edited, replaced, another customer's
 * records. The class table adds its changes up, which says little here: on
 * Semantic UI's cards, removing the card above Jenny's leaves Approve where
 * it was and every selector right, and moving Jenny's card to the top
 * leaves every selector on another person's Approve. So each change is
 * counted apart, and none is averaged with another.
 *
 * Each row splits its looks by whether the step's element is still on the
 * page. Where its record was removed or replaced by a new one, nothing is
 * the right answer, and any element shown there is on a record that isn't
 * the step's. Since ODUX-72 the engine takes a row nobody saw at capture by
 * its place, with no flag, as a selector does, so on a record replaced in
 * its place it shows the step on the new one, silently. Only this table
 * counts that.
 *
 * The case pages, written to break, are counted apart from the fixtures,
 * and in no total with them. Every other step on the page, looked for again
 * after each change, is in the mutation's class table (classes.ts).
 */
export interface RecordTable {
  readonly fixtures: RecordPart;
  readonly cases: RecordPart;
}

export interface RecordPart {
  /** The pages that have a step with twins, or one told by its icon alone, whose records were changed. */
  readonly pages: number;
  /** Those steps. Each is changed every way its page allows. */
  readonly steps: number;
  /** One row per change, in the order of `recordChanges`. */
  readonly changes: readonly RecordRow[];
  /** Every change added up, nothing changed included. */
  readonly total: RecordRow;
}

export interface RecordRow {
  readonly change: RecordChangeName | "total";
  /** The looks with the step's element on the page, where nothing is a miss. */
  readonly onPage: Counted;
  /**
   * The looks with it gone: its record removed or replaced, or cut from
   * another customer's shorter list. Nothing is the right answer, and any
   * element is a wrong one.
   */
  readonly gone: Counted;
}

type RecordRowOf = ResultRow & { readonly change: RecordChange };

interface MutableRow {
  onPage: { looks: number; tally: MutableTally };
  gone: { looks: number; tally: MutableTally };
}

export function recordTable({ cases, products = [], rows }: BenchmarkResults): RecordTable {
  const changed = rows.filter(
    (row): row is RecordRowOf =>
      row.mutation === changeRecord.name &&
      row.change?.type === "record" &&
      row.change.step === row.step,
  );
  const part = (onCases: boolean): RecordPart =>
    partOf(
      changed.filter(({ fixture }) => cases.includes(fixture) === onCases),
      products,
    );
  return { fixtures: part(false), cases: part(true) };
}

function partOf(rows: readonly RecordRowOf[], products: readonly Product[]): RecordPart {
  const empty = (): MutableRow => ({
    onPage: { looks: 0, tally: emptyTally(products) },
    gone: { looks: 0, tally: emptyTally(products) },
  });
  const byChange = new Map<RecordChangeName, MutableRow>(recordChanges.map((c) => [c, empty()]));
  const total = empty();
  for (const row of rows) {
    for (const into of [byChange.get(row.change.change), total]) {
      if (!into) continue;
      const counted = row.expected === null ? into.gone : into.onPage;
      if (row.engine === "fingerprint") counted.looks += 1;
      count(counted.tally, row);
    }
  }
  const steps = new Set(rows.map(({ fixture, step }) => `${fixture} · ${step}`));
  return {
    pages: new Set(rows.map(({ fixture }) => fixture)).size,
    steps: steps.size,
    changes: recordChanges.map((change) => ({ change, ...(byChange.get(change) ?? empty()) })),
    total: { change: "total", ...total },
  };
}

/**
 * The table as `pnpm bench` prints it: for the fixtures, then the case
 * pages, one line per change with each engine's right / wrong / nothing on
 * the looks with the step's element on the page, then wrong / nothing on
 * the looks with it gone, and the engine's flagged right / wrong; then
 * each engine's totals, with its wrong elements split by whether anyone is
 * told.
 */
export function formatRecordTable(table: RecordTable): string[] {
  return [
    "Record changes: each step that had twins at capture or is told by its icon alone, with " +
      "its record removed, moved, " +
      "edited or replaced, records added or removed around it, or another customer's records " +
      "in their place, one change at a time. Each engine's cell is right / wrong / nothing on " +
      "the looks with the step's element on the page, then wrong / nothing on the looks with " +
      "its record gone, where nothing is the right answer. Flagged is right / wrong among the " +
      "engine's, shown only by following what capture recorded, for the author to confirm; " +
      "the rest are silent.",
    ...partLines("On the fixtures", table.fixtures),
    ...partLines("On the case pages, in no total with the fixtures", table.cases),
  ];
}

function partLines(where: string, part: RecordPart): string[] {
  if (part.steps === 0) return [`${where}: no step had twins or an icon alone.`];
  const engines = enginesIn(part.total.onPage.tally);
  const header = line("", "on page", "gone", [...engines, "flagged"]);
  const rowLine = ({ change, onPage, gone }: RecordRow) => {
    const label = change === "total" ? "Total" : sentence(recordChangeLabels[change]);
    const cells = engines.map((engine) => {
      const on = countsOf(onPage.tally, engine);
      const off = countsOf(gone.tally, engine);
      return `${on.right} / ${on.wrong} / ${on.nothing} · ${off.wrong} / ${off.nothing}`;
    });
    const ours = [onPage.tally.fingerprint, gone.tally.fingerprint];
    const flaggedRight = ours.reduce((all, { by }) => all + flagged(by.right), 0);
    const flaggedWrong = ours.reduce((all, { by }) => all + flagged(by.wrong), 0);
    return line(label, String(onPage.looks), String(gone.looks), [
      ...cells,
      `${flaggedRight} / ${flaggedWrong}`,
    ]);
  };
  const looks = part.total.onPage.looks + part.total.gone.looks;
  return [
    `${where}: ${part.steps} steps on ${part.pages} pages, ${looks} looks. A change a page ` +
      "has nothing for, such as no record above the first, isn't made there.",
    header,
    ...part.changes.map(rowLine),
    rowLine(part.total),
    `  In all, of the ${looks} looks, the step's element on the page in ${part.total.onPage.looks}:`,
    ...engines.map((engine) => `    ${engine.padEnd(16)}${totals(part.total, engine)}`),
  ];
}

/**
 * An engine's totals as the ticket's table reads them: right, wrong with no
 * flag, wrong flagged, and nothing, with how many of its nothings had the
 * step's element on the page, which are misses.
 */
function totals({ onPage, gone }: RecordRow, engine: Engine): string {
  const both = (read: (tally: Tally) => number) => read(onPage.tally) + read(gone.tally);
  const right = both((tally) => countsOf(tally, engine).right);
  const wrong = both((tally) => countsOf(tally, engine).wrong);
  const nothing = both((tally) => countsOf(tally, engine).nothing);
  const missed = countsOf(onPage.tally, engine).nothing;
  const nothingText = `nothing ${nothing}, ${missed} with the element on the page`;
  if (engine !== "fingerprint") return `right ${right} · wrong ${wrong} · ${nothingText}`;
  const rightFlagged = both((tally) => flagged(tally.fingerprint.by.right));
  const wrongFlagged = both((tally) => flagged(tally.fingerprint.by.wrong));
  return (
    `right ${right}, ${rightFlagged} flagged · wrong with no flag ${wrong - wrongFlagged} · ` +
    `wrong flagged ${wrongFlagged} · ${nothingText}`
  );
}

function sentence(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function line(name: string, onPage: string, gone: string, cells: readonly string[]): string {
  return [
    `  ${name.padEnd(44)}`,
    onPage.padStart(7),
    gone.padStart(6),
    "  ",
    ...cells.map((cell) => cell.padEnd(22)),
  ]
    .join("")
    .trimEnd();
}
