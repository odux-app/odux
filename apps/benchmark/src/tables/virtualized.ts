import { identity } from "../harness/identity.ts";
import { virtualize, virtualizeScrolled } from "../mutations/virtualize.ts";
import type { BenchmarkResults, ResultRow } from "../results.ts";
import {
  count,
  emptyTally,
  tallyCells,
  tallyHeader,
  type MutableTally,
  type Tally,
} from "./tally.ts";

/**
 * Each step on a row of a virtualized list, read with the list at the top
 * (the virtualize mutation) and after scrolling (virtualize-scrolled), never
 * one count for both. Where the step's row isn't on the page, the right
 * answer is nothing, and any element is a false positive, flagged or silent.
 * Where it is, a selector that counts rows can still miss it: scrolled to
 * email 10 of shadcn-inbox, row 1 has left the page, so the CSS selector
 * recorded for email 10, which ends in `:nth-child(10)`, finds email 11.
 *
 * The steps on rows are the ones virtualize-scrolled scrolls to. Only the
 * fixtures are counted, never case pages, which are written to break.
 *
 * Each table counts one way the steps were captured, never both:
 * - `whole_list`: on the list before it was virtualized, as when a team
 *   virtualizes it after the guides were written. The virtualize mutation
 *   reads it at the top.
 * - `virtualized_list`: on the version of the fixture virtualized as it
 *   loads, each step on a row picked after scrolling to it. The unchanged
 *   page is the list at the top.
 */
export type CapturedOn = "whole_list" | "virtualized_list";

export interface VirtualizedTable {
  /** How the steps were captured. */
  readonly captured: CapturedOn;
  /** The fixtures whose list was virtualized. */
  readonly fixtures: number;
  /** The steps on their lists' rows. */
  readonly steps: number;
  readonly groups: readonly VirtualizedGroup[];
}

export type VirtualizedGroupName =
  | "top_on_page"
  | "top_off_page"
  | "scrolled_to"
  | "scrolled_away_on_page"
  | "scrolled_away_off_page"
  | "off_list";

export interface VirtualizedGroup {
  readonly group: VirtualizedGroupName;
  /** How many times a step was looked for, each on one page. */
  readonly looks: number;
  readonly tally: Tally;
}

const order: readonly VirtualizedGroupName[] = [
  "top_on_page",
  "top_off_page",
  "scrolled_to",
  "scrolled_away_on_page",
  "scrolled_away_off_page",
  "off_list",
];

export function virtualizedTable(
  { cases, virtualizedOnLoad, products = [], rows }: BenchmarkResults,
  captured: CapturedOn,
): VirtualizedTable {
  const onLoad = captured === "virtualized_list";
  const atTop = onLoad ? identity.name : virtualize.name;
  const virtualized = rows.filter(
    ({ fixture, mutation }) =>
      !cases.includes(fixture) &&
      virtualizedOnLoad.includes(fixture) === onLoad &&
      (mutation === atTop || mutation === virtualizeScrolled.name),
  );
  const onRows = new Set(
    virtualized.flatMap(({ fixture, change }) =>
      change?.type === "scroll" ? [`${fixture} · ${change.step}`] : [],
    ),
  );
  const groups = new Map<VirtualizedGroupName, { looks: number; tally: MutableTally }>();
  for (const row of virtualized) {
    const name = groupOf(row, onRows.has(`${row.fixture} · ${row.step}`));
    const group = groups.get(name) ?? { looks: 0, tally: emptyTally(products) };
    if (row.engine === "fingerprint") group.looks += 1;
    count(group.tally, row);
    groups.set(name, group);
  }
  return {
    captured,
    fixtures: new Set([...onRows].map((key) => key.split(" · ")[0])).size,
    steps: onRows.size,
    groups: order.map((group) => ({
      group,
      looks: groups.get(group)?.looks ?? 0,
      tally: groups.get(group)?.tally ?? emptyTally(products),
    })),
  };
}

function groupOf(row: ResultRow, onRow: boolean): VirtualizedGroupName {
  if (!onRow) return "off_list";
  const onPage = row.expected !== null;
  if (row.change === null) return onPage ? "top_on_page" : "top_off_page";
  if (row.change.step === row.step) return "scrolled_to";
  return onPage ? "scrolled_away_on_page" : "scrolled_away_off_page";
}

/** Each group in words, as `pnpm bench` prints it and the results page heads it. */
export const virtualizedGroupLabels: Readonly<Record<VirtualizedGroupName, string>> = {
  top_on_page: "At the top, row on the page",
  top_off_page: "At the top, row off the page",
  scrolled_to: "Scrolled to its row",
  scrolled_away_on_page: "Scrolled to another, row on the page",
  scrolled_away_off_page: "Scrolled to another, row off the page",
  off_list: "Steps not on the list",
};

/** The table as `pnpm bench` prints it, one line per group, with tally.ts's columns. */
export function formatVirtualizedTable(table: VirtualizedTable): string[] {
  const line = (label: string, looks: string, cells: readonly string[]) =>
    `  ${label.padEnd(38)}${looks.padStart(5)}  ${cells.join("")}`.trimEnd();
  const captured =
    table.captured === "whole_list"
      ? "captured on the whole list before it was virtualized"
      : "captured on the virtualized list, each after scrolling to its row";
  return [
    `Virtualized lists, ${captured}: ${table.steps} steps on the rows of ${table.fixtures} ` +
      "fixtures' lists, each looked for with the list at the top and after scrolling to each " +
      "row. Each cell is " +
      "right / wrong / nothing; where the step's row is off the page, the right answer is " +
      "nothing. Flagged is right / wrong among the engine's, shown only by following a " +
      "recorded selector, for the author to confirm; the rest are silent.",
    line("", "looks", tallyHeader(table.groups[0]?.tally ?? emptyTally())),
    ...table.groups.map(({ group, looks, tally }) =>
      line(virtualizedGroupLabels[group], String(looks), tallyCells(tally)),
    ),
  ];
}
