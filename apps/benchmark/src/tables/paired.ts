import type { BenchmarkResults, Relabel, Removal, ResultRow } from "../results.ts";
import {
  count,
  emptyTally,
  tallyCells,
  tallyHeader,
  type MutableTally,
  type Tally,
} from "./tally.ts";

/**
 * Label rewrites read beside removals, on the same steps. Without a stable
 * id, no engine can tell a renamed Save from another button in Save's slot:
 * the rewrite measures what the name check costs, and the removal what
 * following the selector costs. Either alone flatters someone, so neither is
 * ever reported without the other. See ODUX-53 and ODUX-54.
 *
 * Only the changed step's rows are counted here, on the fixtures, never on
 * case pages, which are written to break. Each group is split by whether the
 * step's element has a stable id, since with one a rewrite heals.
 *
 * The engine's right and wrong elements are also counted by whether it
 * showed them only by following a recorded selector, flagged for the author
 * to confirm. A flagged wrong element still points a user at the
 * wrong control, but its author is told, where a selector's wrong element is
 * silent, so the two are never added up as one.
 */
export interface PairedTable {
  /** The fixtures the rewrites ran on. */
  readonly fixtures: number;
  /** The steps the rewrites ran on, each also removed. */
  readonly steps: number;
  /** By kind, with the restyled rewrites apart from the rest. */
  readonly rewrites: readonly PairedGroup[];
  /** The removals of the same steps, by whether a neighbour slid into the slot. */
  readonly removals: readonly PairedGroup[];
  /**
   * Removals of steps with no label to reword, such as an icon button with
   * no name, which no rewrite pairs with.
   */
  readonly unpaired: readonly PairedGroup[];
  /** How each engine did on the steps a change didn't touch, under each mutation. */
  readonly untouched: Readonly<Record<PairedChange["type"], Tally>>;
}

/**
 * The changes this table reads. A scroll of a virtualized list is read in
 * virtualized.ts, and another page is declared only by case pages.
 */
type PairedChange = Relabel | Removal;

export type GroupName =
  "keeps_words" | "adds_words" | "swaps_words" | "restyled" | "slot_taken" | "slot_empty";

export interface PairedGroup {
  readonly group: GroupName;
  readonly stableId: boolean;
  /** How many changes, each one step on its own page. */
  readonly changes: number;
  /** Each engine's verdicts on the changed step. */
  readonly tally: Tally;
}

const rewriteGroups: readonly GroupName[] = [
  "keeps_words",
  "adds_words",
  "swaps_words",
  "restyled",
];
const removalGroups: readonly GroupName[] = ["slot_taken", "slot_empty"];

export function pairTable({ cases, products = [], rows }: BenchmarkResults): PairedTable {
  const onFixtures = rows.filter(
    (row): row is ChangedRow =>
      (row.change?.type === "relabel" || row.change?.type === "removal") &&
      !cases.includes(row.fixture),
  );
  const relabelled = new Set(
    onFixtures.flatMap(({ fixture, change }) =>
      change.type === "relabel" ? [`${fixture} · ${change.step}`] : [],
    ),
  );

  const groups = new Map<string, { changes: number; tally: MutableTally }>();
  const untouched = { relabel: emptyTally(products), removal: emptyTally(products) };
  for (const row of onFixtures) {
    const { fixture, change, engine, step } = row;
    if (step !== change.step) {
      count(untouched[change.type], row);
      continue;
    }
    const paired = change.type === "relabel" || relabelled.has(`${fixture} · ${step}`);
    const key = groupKey(paired, groupOf(change), change.stableId);
    const group = groups.get(key) ?? { changes: 0, tally: emptyTally(products) };
    if (engine === "fingerprint") group.changes += 1;
    count(group.tally, row);
    groups.set(key, group);
  }

  const read = (paired: boolean, names: readonly GroupName[]): PairedGroup[] =>
    names.flatMap((group) =>
      [false, true].map((stableId) => {
        const found = groups.get(groupKey(paired, group, stableId));
        return {
          group,
          stableId,
          changes: found?.changes ?? 0,
          tally: found?.tally ?? emptyTally(products),
        };
      }),
    );
  return {
    fixtures: new Set([...relabelled].map((key) => key.split(" · ")[0])).size,
    steps: relabelled.size,
    rewrites: read(true, rewriteGroups),
    removals: read(true, removalGroups),
    unpaired: read(false, removalGroups),
    untouched,
  };
}

type ChangedRow = ResultRow & { readonly change: PairedChange };

function groupOf(change: PairedChange): GroupName {
  if (change.type === "removal") return change.slot === "taken" ? "slot_taken" : "slot_empty";
  return change.restyled ? "restyled" : change.kind;
}

function groupKey(paired: boolean, group: GroupName, stableId: boolean): string {
  return `${paired ? "paired" : "unpaired"} ${group} ${stableId ? "id" : "no id"}`;
}

/** Each group in words, as `pnpm bench` prints it and the results page heads it. */
export const pairedGroupLabels: Readonly<Record<GroupName, string>> = {
  keeps_words: "Rewrite keeping its words",
  adds_words: "Rewrite adding a word",
  swaps_words: "Rewrite swapping a word",
  restyled: "Rewrite with a restyle",
  slot_taken: "Removal, a neighbour slid in",
  slot_empty: "Removal, the slot left empty",
};

/**
 * The table as `pnpm bench` prints it, one line per row, with the
 * engine's flagged column after its own (tally.ts).
 */
export function formatPairedTable(table: PairedTable): string[] {
  const line = (label: string, id: string, changes: string, row: readonly string[]) =>
    `  ${label.padEnd(30)}${id.padEnd(4)}${changes.padStart(7)}  ${row.join("")}`.trimEnd();
  const header = line("", "id", "changes", tallyHeader(table.untouched.relabel));
  const group = ({ group: name, stableId, changes, tally }: PairedGroup) =>
    line(pairedGroupLabels[name], stableId ? "yes" : "no", String(changes), tallyCells(tally));
  const untouched = (label: string, tally: Tally) => line(label, "", "", tallyCells(tally));
  return [
    `Label rewrites beside removals, on the same ${table.steps} steps of ${table.fixtures} ` +
      "fixtures. Each cell is right / wrong / nothing on the changed step; a removal's right " +
      "answer is nothing. Flagged is right / wrong among the engine's, shown only by following " +
      "a recorded selector, for the author to confirm; the rest are silent.",
    header,
    ...table.rewrites.map(group),
    ...table.removals.map(group),
    "Removals of steps with no label to reword, which no rewrite pairs with:",
    ...table.unpaired.map(group),
    "Every other step, looked for again after each change:",
    untouched("After a rewrite", table.untouched.relabel),
    untouched("After a removal", table.untouched.removal),
  ];
}
