import type { Counted } from "./classes.ts";
import { countAgainst, emptyAgainst, type AgainstEach, type MutableAgainstEach } from "./finds.ts";
import { sum } from "./how.ts";
import { identity } from "../harness/identity.ts";
import { newRows } from "../mutations/new-rows.ts";
import { looks } from "./parity.ts";
import {
  recordChanges,
  type BenchmarkResults,
  type RecordChangeName,
  type ResultRow,
} from "../results.ts";
import {
  count,
  countsOf,
  emptyTally,
  enginesIn,
  isProductRow,
  type MutableTally,
} from "./tally.ts";

/**
 * The fixtures' looks by whose page has the change, the split every figure
 * we publish says it is for (decided 21 Nov 2026). A total over every look hides it: over half of each
 * selector's failures are on the author's own records, a page no end user
 * has, and would carry the total.
 *
 * - `everyone`: the unchanged page, and the changes every end user of a
 *   customer's app sees: a reworded label, a removed control, rehashed
 *   classes, a wrapper, a language, a shadow root, a renamed section, a
 *   virtualized list, another viewer, another page of the app.
 * - `another_customer`: another customer's rows in the step's list, which
 *   is what each end user's own list holds.
 * - `own_records`: the author's own records moved, edited, removed or
 *   added. Only the author's account has this page, unless the rows are
 *   the app's own, or sample records every account starts with. A record
 *   change that changes nothing is counted here too, as the audit that
 *   made the split counted it.
 *
 * Only the fixtures are counted, never case pages, which are written to
 * break.
 */
export type Group = "everyone" | "another_customer" | "own_records";

export const groupNames: readonly Group[] = ["everyone", "another_customer", "own_records"];

/** Each group in words, as `pnpm bench` prints it and the results page heads it. */
export const groupLabels: Readonly<Record<Group, string>> = {
  everyone: "The unchanged page and the changes every end user sees",
  another_customer: "Another customer's rows",
  own_records: "The author's own records changed",
};

export interface GroupsTable {
  /** One per group, in the order of `groupNames`. */
  readonly groups: readonly GroupTable[];
  /**
   * The steps that some engine, ours or a baseline, already gets wrong on
   * the unchanged page: three rows of the virtualized inbox, which every
   * selector finds on another row before anything changes. Their look
   * there is counted under `everyone`, with the unchanged page. Every
   * change would count the same miss again, so their looks after a change
   * are here, once for all engines, and in no group.
   */
  readonly wrongBeforeAnyChange: {
    /** Each step, as `fixture · step`. */
    readonly steps: readonly string[];
    /** Their looks after every change. */
    readonly after: GroupCounts;
  };
}

export interface GroupTable {
  readonly group: Group;
  /** Every look in the group. */
  readonly total: GroupCounts;
  /** The group kind by kind, in the order the mutations ran. */
  readonly kinds: readonly GroupKind[];
}

/** Some looks, each engine's verdicts on them, and the main goal's three counts. */
export interface GroupCounts {
  /**
   * The looks with the step's element on the page, where nothing is a
   * miss. Wrong elements here and in `gone` are the third count.
   */
  readonly onPage: Counted;
  /** The looks with it gone, where nothing is the right answer, and any element is wrong. */
  readonly gone: Counted;
  /**
   * On the looks in `onPage`, the first two counts beside each baseline
   * and each real product the run also ran: of those it finds, how many
   * the engine finds too, and of those it fails on, how many the engine
   * finds (finds.ts).
   */
  readonly against: AgainstEach;
}

/**
 * The groups' totals without their kinds: what the results page shows of
 * an untuned fixture, and what its first run's checked-in numbers hold
 * (untuned.ts).
 */
export interface GroupTotals {
  readonly groups: readonly Pick<GroupTable, "group" | "total">[];
  readonly wrongBeforeAnyChange: GroupsTable["wrongBeforeAnyChange"];
}

export function totalsOf({ groups, wrongBeforeAnyChange }: GroupsTable): GroupTotals {
  return { groups: groups.map(({ group, total }) => ({ group, total })), wrongBeforeAnyChange };
}

/** One kind of change within a group. */
export interface GroupKind extends GroupCounts {
  /** The mutation. */
  readonly mutation: string;
  /** For a change to a step's record, which; null under every other mutation. */
  readonly change: RecordChangeName | null;
  /**
   * Under a mutation that changes one step at a time, the looks for the
   * changed step, or for every other step on its page, looked for again
   * after the change: a removal measures the first, and what the removal
   * does to its neighbours the second. `all` under a mutation that changes
   * the page as a whole.
   */
  readonly steps: "changed" | "other" | "all";
}

interface MutableCounts {
  onPage: { looks: number; tally: MutableTally };
  gone: { looks: number; tally: MutableTally };
  against: MutableAgainstEach;
}

/** The group a look's change is in. */
export function groupOf({ mutation, change }: ResultRow): Group {
  if (mutation === newRows.name) return "own_records";
  if (change?.type !== "record") return "everyone";
  return change.change.startsWith("another_customer") ? "another_customer" : "own_records";
}

export function groupsTable({ cases, products = [], rows }: BenchmarkResults): GroupsTable {
  const onFixtures = rows.filter((row) => !cases.includes(row.fixture));
  const stepOf = ({ fixture, step }: ResultRow) => `${fixture} · ${step}`;
  // Ours and the baselines only, so a run that also ran a product counts
  // the same looks in each group as one that didn't.
  const wrongFromStart = new Set(
    onFixtures
      .filter(
        (row) =>
          row.mutation === identity.name &&
          !isProductRow(row) &&
          row.verdict !== (row.expected === null ? "nothing" : "right"),
      )
      .map(stepOf),
  );
  const isApart = (row: ResultRow) =>
    row.mutation !== identity.name && wrongFromStart.has(stepOf(row));

  const empty = (): MutableCounts => ({
    onPage: { looks: 0, tally: emptyTally(products) },
    gone: { looks: 0, tally: emptyTally(products) },
    against: emptyAgainst(products),
  });
  const totals = new Map(groupNames.map((group) => [group, empty()]));
  const kinds = new Map<
    string,
    { group: Group; kind: Omit<GroupKind, keyof GroupCounts>; counts: MutableCounts }
  >();
  const apart = empty();
  // Where a row's look is counted: its kind's counts and its group's, or
  // the steps wrong from the start.
  const into = (row: ResultRow): MutableCounts[] => {
    if (isApart(row)) return [apart];
    const group = groupOf(row);
    const change = row.change?.type === "record" ? row.change.change : null;
    const stepped = row.change?.step ?? null;
    const steps = stepped === null ? "all" : stepped === row.step ? "changed" : "other";
    const key = `${group} · ${row.mutation} · ${change ?? ""} · ${steps}`;
    const kind = kinds.get(key) ?? {
      group,
      kind: { mutation: row.mutation, change, steps },
      counts: empty(),
    };
    kinds.set(key, kind);
    const total = totals.get(group);
    if (!total) throw new Error(`No group named ${group}.`);
    return [kind.counts, total];
  };

  for (const row of onFixtures) {
    for (const counts of into(row)) {
      const counted = row.expected === null ? counts.gone : counts.onPage;
      if (row.engine === "fingerprint") counted.looks += 1;
      count(counted.tally, row);
    }
  }
  for (const look of looks(onFixtures)) {
    if (look.engine.expected === null) continue;
    for (const counts of into(look.engine)) countAgainst(counts.against, look);
  }

  // The kinds in the order the mutations first ran, and a record's changes
  // in the order they're made.
  const mutationOrder = [...new Set(onFixtures.map(({ mutation }) => mutation))];
  const order = (kind: GroupKind) => [
    mutationOrder.indexOf(kind.mutation),
    kind.change === null ? -1 : recordChanges.indexOf(kind.change),
    ["changed", "other", "all"].indexOf(kind.steps),
  ];
  const byOrder = (a: GroupKind, b: GroupKind) => {
    const [x, y] = [order(a), order(b)];
    const at = x.findIndex((value, i) => value !== y[i]);
    return at === -1 ? 0 : (x[at] ?? 0) - (y[at] ?? 0);
  };
  return {
    groups: groupNames.map((group) => ({
      group,
      total: totals.get(group) ?? empty(),
      kinds: [...kinds.values()]
        .filter((kind) => kind.group === group)
        .map(({ kind, counts }) => ({ ...kind, ...counts }))
        .sort(byOrder),
    })),
    wrongBeforeAnyChange: { steps: [...wrongFromStart].sort(), after: apart },
  };
}

/**
 * The table as `pnpm bench` prints it: each group's total, then its kinds.
 * Each engine's cell is right / wrong / nothing with the step's element on
 * the page, then wrong where it is gone. Then, for each baseline and
 * product, how much of what it finds and fails on the engine finds.
 */
export function formatGroupsTable({
  groups,
  wrongBeforeAnyChange,
}: GroupsTable | GroupTotals): string[] {
  const engines = (counts: GroupCounts) => enginesIn(counts.onPage.tally);
  const cells = (counts: GroupCounts) =>
    engines(counts)
      .map((engine) => {
        const on = countsOf(counts.onPage.tally, engine);
        const off = countsOf(counts.gone.tally, engine);
        return `${on.right} / ${on.wrong} / ${on.nothing} · ${off.wrong}`.padEnd(22);
      })
      .join("");
  const line = (label: string, counts: GroupCounts) =>
    `  ${label.padEnd(44)}${String(counts.onPage.looks).padStart(7)}${String(counts.gone.looks).padStart(6)}  ${cells(counts)}`.trimEnd();
  const finds = (counts: GroupCounts) =>
    `    ${engines(counts)
      .flatMap((engine) => {
        const against = engine === "fingerprint" ? undefined : counts.against[engine];
        if (!against) return [];
        const { theirsFinds, oursToo, theirsFails, oursFinds } = against;
        return [
          `${engine} finds ${theirsFinds}, the engine ${sum(oursToo)}; fails ${theirsFails}, the engine finds ${sum(oursFinds)}`,
        ];
      })
      .join(" · ")}`;
  const kindLabel = ({ mutation, change, steps }: GroupKind) =>
    [mutation, change, steps === "all" ? null : `${steps} step${steps === "other" ? "s" : ""}`]
      .filter((part) => part !== null)
      .join(" · ");
  const first = groups[0]?.total;
  return [
    "Whose page has the change, on the fixtures. Each engine's cell is right / wrong / nothing " +
      "on the looks with the step's element on the page, then wrong on the looks with it gone. " +
      "Under each group, how much of what each baseline finds, and of what it fails on, the " +
      "engine finds. A step some engine gets wrong before any change is counted once, apart.",
    ...(first
      ? [
          `  ${"".padEnd(44)}${"on page".padStart(7)}${"gone".padStart(6)}  ${engines(first)
            .map((engine) => engine.padEnd(22))
            .join("")}`.trimEnd(),
        ]
      : []),
    ...groups.flatMap((table) => [
      line(groupLabels[table.group], table.total),
      finds(table.total),
      ...("kinds" in table ? table.kinds : []).map((kind) => line(`  ${kindLabel(kind)}`, kind)),
    ]),
    line(
      `Wrong before any change: ${wrongBeforeAnyChange.steps.length} steps, after each change`,
      wrongBeforeAnyChange.after,
    ),
  ];
}
