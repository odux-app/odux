import { flagged as flaggedOf, howShown, type How } from "./how.ts";
import { identity } from "./mutations/identity.ts";
import type { EngineRow } from "./parity.ts";
import type { Baseline, BenchmarkResults, ClosestCandidate, Product, Verdict } from "./results.ts";
import {
  byBaseline,
  count,
  countsOf,
  emptyTally,
  enginesIn,
  type Engine,
  type MutableTally,
  type Tally,
} from "./tally.ts";

/**
 * What strictness costs, beside what it buys.
 *
 * The cost is read on the pages nobody changed, under the identity
 * mutation. A step the engine shows nothing for there is an abstain: its
 * element is right there, and the author's guide doesn't show. A step it
 * shows only flagged asks the author to confirm something nobody changed.
 * Both are bugs, never caution, so each is listed with what the engine
 * reported, to be fixed or listed as a known limit.
 * An engine that abstained on every step would never point at a wrong
 * element, and would be useless, and only this table would show it.
 *
 * What it buys is read after the changes: how often each engine showed a
 * step on a wrong element. Neither number is ever reported without the
 * other.
 *
 * The counts are the fixtures'. Case pages are written to break, so they
 * are added up apart, but an abstain or a flag on one is listed with the
 * rest: a case page nobody changed is an unchanged page too.
 */
export interface UnchangedTable {
  /** One row per fixture, in the order they ran. */
  readonly fixtures: readonly UnchangedRow[];
  /** The fixtures added up. */
  readonly total: UnchangedRow;
  /** The case pages added up, apart from the total. */
  readonly cases: UnchangedRow;
  /** Every step the engine shows nothing for though its element is on the unchanged page. */
  readonly abstains: readonly EngineRow[];
  /** Every step it shows on its element there, but only flagged for the author to confirm. */
  readonly flagged: readonly EngineRow[];
  /** Every step it shows on another element there, flagged or not. */
  readonly wrong: readonly EngineRow[];
  /** Each engine's wrong elements, by kind of change. */
  readonly afterChanges: WrongTable;
}

/** The steps of one fixture, or of several added up, on the unchanged page. */
export interface UnchangedRow {
  /** The fixture's name, or what was added up. */
  readonly name: string;
  /** The steps whose element is on the unchanged page. Every other count here is out of these. */
  readonly steps: number;
  /** The steps the engine shows on their element, by what it went on. */
  readonly shown: ShownCounts;
  /** The steps it shows on another element. */
  readonly wrong: number;
  /** The steps it shows nothing for: the abstains. */
  readonly abstained: number;
  /**
   * Each baseline's verdicts on the same steps, and those of each real
   * product the run also ran.
   */
  readonly baselines: Readonly<Record<Baseline, Readonly<Record<Verdict, number>>>> &
    Readonly<Partial<Record<Product, Readonly<Record<Verdict, number>>>>>;
  /**
   * The steps whose element isn't on the page as it loads: each sits on a
   * row of a list virtualized as it loads, which isn't drawn until the user
   * scrolls to it. Nothing is the right answer for them, so they aren't
   * among `steps`, and showing nothing for one is no abstain. What each
   * engine showed for them is counted in `afterChanges`, under identity.
   */
  readonly offPage: number;
}

/**
 * How the engine came to show a step on its element.
 *
 * - `score`: on its own score, past the evidence floor, the margin and the
 *   name check.
 * - `record`, `place`: a step with twins, such as the same button on
 *   every row, told from them by its record or the place its recorded
 *   selector finds. The score can't tell twins apart, so these are counted
 *   apart from it, and neither is flagged.
 * - `flagged`: only by following a recorded selector, or by its place
 *   where the step's record has left the author's list, and flagged for the
 *   author to confirm either way.
 */
export type ShownCounts = Readonly<Record<ShownBy, number>>;

export type ShownBy = "score" | "record" | "place" | "flagged";

const shownBy: Readonly<Record<How, ShownBy>> = {
  score: "score",
  record: "record",
  place: "place",
  followed_css: "flagged",
  followed_positionalPath: "flagged",
  followed_xpath: "flagged",
};

/**
 * The third of the main goal's three counts, wrong elements, for every
 * engine and kind of change, on the fixtures. A wrong element is another
 * element than the step's, or any element once the step's is gone.
 *
 * The total holds counts and no rate. Every kind of change is one
 * mutation, and how many looks each makes is ours to choose, so a rate
 * across them would be one we chose too.
 */
export interface WrongTable {
  /** One row per mutation that ran on a fixture, identity first, in the order they ran. */
  readonly kinds: readonly WrongRow[];
  readonly total: WrongRow;
}

export interface WrongRow {
  /** The mutation's name, or `Total`. */
  readonly kind: string;
  /** How often a step was looked for, whether or not its element was on the page. */
  readonly looks: number;
  /**
   * Each engine's verdicts on those looks. The engine's wrong elements are
   * split by what it went on (`by.wrong`), and so by whether it flagged
   * them: the author is told of a flagged one, and nobody is told of the
   * rest, nor of any of a selector's.
   */
  readonly tally: Tally;
}

interface MutableRow {
  name: string;
  steps: number;
  shown: Record<ShownBy, number>;
  wrong: number;
  abstained: number;
  baselines: Record<Baseline, Record<Verdict, number>> &
    Partial<Record<Product, Record<Verdict, number>>>;
  offPage: number;
}

function emptyRow(name: string, products: readonly Product[]): MutableRow {
  const verdicts = (): Record<Verdict, number> => ({ right: 0, wrong: 0, nothing: 0 });
  return {
    name,
    steps: 0,
    shown: { score: 0, record: 0, place: 0, flagged: 0 },
    wrong: 0,
    abstained: 0,
    baselines: {
      ...byBaseline(verdicts),
      ...Object.fromEntries(products.map((product) => [product, verdicts()])),
    },
    offPage: 0,
  };
}

export function unchangedTable({ cases, products = [], rows }: BenchmarkResults): UnchangedTable {
  const casePages = new Set(cases);
  const fixtures = new Map<string, MutableRow>();
  const total = emptyRow("Total", products);
  const onCases = emptyRow("Case pages", products);
  const abstains: EngineRow[] = [];
  const flagged: EngineRow[] = [];
  const wrong: EngineRow[] = [];
  const kinds = new Map<string, { looks: number; tally: MutableTally }>();
  const allKinds = { looks: 0, tally: emptyTally(products) };

  for (const row of rows) {
    const isCase = casePages.has(row.fixture);
    if (!isCase) {
      const kind = kinds.get(row.mutation) ?? { looks: 0, tally: emptyTally(products) };
      kinds.set(row.mutation, kind);
      for (const counted of [kind, allKinds]) {
        if (row.engine === "fingerprint") counted.looks += 1;
        count(counted.tally, row);
      }
    }
    if (row.mutation !== identity.name) continue;

    const fixture = fixtures.get(row.fixture) ?? emptyRow(row.fixture, products);
    if (!isCase) fixtures.set(row.fixture, fixture);
    for (const into of isCase ? [onCases] : [fixture, total]) {
      if (row.engine !== "fingerprint") {
        const theirs = into.baselines[row.engine];
        if (theirs && row.expected !== null) theirs[row.verdict] += 1;
      } else if (row.expected === null) into.offPage += 1;
      else {
        into.steps += 1;
        if (row.verdict === "right") into.shown[shownBy[howShown(row)]] += 1;
        else if (row.verdict === "wrong") into.wrong += 1;
        else into.abstained += 1;
      }
    }
    if (row.engine !== "fingerprint" || row.expected === null) continue;
    if (row.verdict === "nothing") abstains.push(row);
    else if (row.verdict === "wrong") wrong.push(row);
    else if (row.followed !== null) flagged.push(row);
  }

  return {
    fixtures: [...fixtures.values()],
    total,
    cases: onCases,
    abstains,
    flagged,
    wrong,
    afterChanges: {
      kinds: Array.from(kinds, ([kind, counted]) => ({ kind, ...counted })),
      total: { kind: "Total", ...allKinds },
    },
  };
}

/** The steps a row's engine shows on their element, flagged or not. */
export function shownRight({ shown }: UnchangedRow): number {
  return shown.score + shown.record + shown.place + shown.flagged;
}

/** A share as a percentage to one decimal place, or a dash when there is nothing to take it of. */
export function rate(part: number, of: number): string {
  return of === 0 ? "–" : `${((100 * part) / of).toFixed(1)}%`;
}

/** The unchanged-page table's number columns, after the row's name. */
const columns: readonly (readonly [string, (row: UnchangedRow) => string])[] = [
  ["steps", (row) => String(row.steps)],
  ["score", (row) => String(row.shown.score)],
  ["record", (row) => String(row.shown.record)],
  ["place", (row) => String(row.shown.place)],
  ["flagged", (row) => String(row.shown.flagged)],
  ["flagged rate", (row) => rate(row.shown.flagged, row.steps)],
  ["wrong", (row) => String(row.wrong)],
  ["nothing", (row) => String(row.abstained)],
  ["abstain rate", (row) => rate(row.abstained, row.steps)],
];

/**
 * The report as `pnpm bench` prints it: the unchanged pages fixture by
 * fixture, each abstain, flag and wrong element there, and then every
 * engine's wrong elements by kind of change.
 */
export function formatUnchangedTable(table: UnchangedTable): string[] {
  const { total, cases, afterChanges } = table;
  const others = enginesIn(afterChanges.total.tally).filter((engine) => engine !== "fingerprint");
  const line = (name: string, cells: readonly string[], baselines: readonly string[]) =>
    [
      `  ${name.padEnd(30)}`,
      ...cells.map((cell, i) => cell.padStart((columns[i]?.[0].length ?? 0) + 2)),
      "  ",
      ...baselines.map((cell) => cell.padEnd(16)),
    ]
      .join("")
      .trimEnd();
  const row = (name: string, counts: UnchangedRow) =>
    line(
      name,
      columns.map(([, cell]) => cell(counts)),
      others.flatMap((engine) => {
        const theirs = counts.baselines[engine];
        return theirs ? [`${theirs.right} / ${theirs.wrong} / ${theirs.nothing}`] : [];
      }),
    );
  const offPage = [...table.fixtures, cases]
    .filter((counts) => counts.offPage > 0)
    .map((counts) => `${counts.offPage} on ${counts === cases ? "the case pages" : counts.name}`);

  return [
    `Unchanged pages, on the fixtures: of the ${total.steps} steps whose element is on the ` +
      `page, the engine shows ${shownRight(total)} on it, ${total.shown.flagged} of them only ` +
      `flagged for the author to confirm (${rate(total.shown.flagged, total.steps)}), shows ` +
      `${total.wrong} on another element, and shows nothing for ${total.abstained}, an abstain ` +
      `rate of ${rate(total.abstained, total.steps)}. Nobody changed these pages, so every ` +
      "abstain and every flag is a bug. Score, record and place count the steps shown " +
      "with no flag, by what decided: the engine's own score, or for a step with twins its " +
      "record or its recorded place. Each baseline's cell is " +
      "right / wrong / nothing.",
    line(
      "",
      columns.map(([name]) => name),
      others,
    ),
    ...table.fixtures.map((counts) => row(counts.name, counts)),
    row(total.name, total),
    row("Case pages, not in the total", cases),
    ...(offPage.length > 0
      ? [
          `Not counted above: ${offPage.join(", ")}, each on a row of a virtualized list ` +
            "that isn't drawn as the page loads. Nothing " +
            "is the right answer for them, and what each engine showed is counted below, " +
            "under identity.",
        ]
      : []),
    ...list(
      "Abstains on unchanged pages, fixtures and case pages, each with why and with what came " +
        "closest (its score out of 1, and its evidence in the weights' units)",
      table.abstains,
      (abstain) =>
        `${abstain.reason ?? "no reason"} (${abstain.tier}); closest: ` +
        (abstain.closest.map((candidate) => describe(candidate, abstain.step)).join(", ") ||
          "no candidate"),
    ),
    ...list(
      "Shown only flagged on unchanged pages, fixtures and case pages, each with what the " +
        "engine went on and the check its own best candidate failed",
      table.flagged,
      flaggedBy,
    ),
    ...list(
      "Shown on another element on unchanged pages, fixtures and case pages",
      table.wrong,
      (wrong) =>
        `${wrong.found ? describe(wrong.found, wrong.step) : "an element"}, ` +
        (wrong.followed ? flaggedBy(wrong) : "with no flag"),
    ),
    "Beside it, what strictness buys: how often each showed a step on a wrong element, on the " +
      "fixtures, by kind of change. A wrong element is another element than the step's, or any " +
      "element once the step's is gone. Each cell is the wrong elements and their share of the " +
      "looks. The engine's are split by whether it flagged them for the author to confirm; " +
      "nobody is told of one with no flag, nor of any of a selector's. The total has no rate: " +
      "the mix of changes is ours to choose, so an average over it would be too.",
    wrongLine("", "looks", enginesIn(afterChanges.total.tally), ["no flag", "flagged"]),
    ...afterChanges.kinds.map((kind) => wrongRow(kind, true)),
    wrongRow(afterChanges.total, false),
  ];
}

/** A heading and one line per step, or the heading with `none` when there are no steps. */
function list(heading: string, steps: readonly EngineRow[], say: (row: EngineRow) => string) {
  if (steps.length === 0) return [`${heading}: none.`];
  return [`${heading}:`, ...steps.map((row) => `  ${row.fixture} · ${row.step}: ${say(row)}`)];
}

/** What a flagged step was shown by, and the check that kept the engine from its own score. */
function flaggedBy({ followed }: EngineRow): string {
  if (followed === null) return "with no flag";
  return `followed its recorded ${selectorNames[followed.selector]}, flagged, since its best candidate was ${followed.failed}`;
}

const selectorNames = {
  css: "CSS selector",
  positionalPath: "nth-child path",
  xpath: "XPath",
} as const;

/**
 * An element as a list names it: the step's own, another step's by its
 * name, and any other by its tag, role and name, enough to find it in the
 * fixture's HTML. A closest candidate is followed by its score and evidence.
 */
function describe(
  element: Pick<ClosestCandidate, "step" | "tag" | "role" | "name"> & Partial<ClosestCandidate>,
  step: string,
): string {
  const { total, evidence } = element;
  const what =
    element.step === step
      ? "its own element"
      : element.step !== null
        ? `step ${element.step}`
        : `<${element.tag}> ${element.role ?? "no role"} ${element.name === null ? "no name" : `"${element.name}"`}`;
  return total === undefined || evidence === undefined
    ? what
    : `${what} ${total.toFixed(2)} (evidence ${evidence.toFixed(2)})`;
}

function wrongLine(
  kind: string,
  looks: string,
  cells: readonly string[],
  split: readonly [string, string],
): string {
  const [ours = "", ...theirs] = cells;
  return [
    `  ${kind.padEnd(22)}`,
    looks.padStart(5),
    "  ",
    ours.padEnd(13),
    split[0].padStart(7),
    split[1].padStart(9),
    "  ",
    ...theirs.map((cell) => cell.padEnd(16)),
  ]
    .join("")
    .trimEnd();
}

function wrongRow({ kind, looks, tally }: WrongRow, withRate: boolean): string {
  const cell = (engine: Engine) => {
    const { wrong } = countsOf(tally, engine);
    return withRate ? `${wrong} (${rate(wrong, looks)})` : String(wrong);
  };
  const { wrong, by } = tally.fingerprint;
  const flagged = flaggedOf(by.wrong);
  return wrongLine(kind, String(looks), enginesIn(tally).map(cell), [
    String(wrong - flagged),
    String(flagged),
  ]);
}
