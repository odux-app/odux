import type { Fingerprint, Row } from "@odux/flow-schema";
import type { Candidate, CandidateProvider } from "../signals/candidate.ts";
import { editedRecord, holdsRecord, recordOf, rememberedTwinRow, type RecordOf } from "./row.ts";
import type { CandidateScore } from "../scoring/score.ts";

// A step with twins is told from them by its row, and the engine reads each twin's row the number
// of levels above it that capture read the step's (`row.depth`). A release
// that wraps each row's control, or each cell's contents, puts a level in
// between: a tooltip trigger round Tailwind's Edit user button, a flex
// container in each cell, a component-library upgrade. The element at the
// recorded depth is then a cell, no twin's row holds the step's record
// there, and the step showed nothing on every account, where Playwright's
// locator, which counts no levels, found it (ODUX-51, measured 22 Nov 2026).
//
// So where no twin's row holds the step's record at the recorded depth, each
// twin's own row is looked for one or two levels higher, found as capture
// found the step's, and the twins are told apart there as on a list nobody
// wrapped: by the step's record, and where no row holds it, by the step's
// place. A page where the depth still fits reads nothing more.

/**
 * The list each twin's row is one of, read at the depth the step's row was
 * recorded at, or undefined where the fingerprint has no row or the
 * platform reads no lists. Read once for every twin: wrappedRows reads them
 * all, and listSeenAtCapture in resolve.ts reads them again on another
 * customer's list.
 */
export function twinListsOf<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  twins: readonly CandidateScore<Handle>[],
): readonly (Handle | undefined)[] | undefined {
  const { row } = fingerprint.signals;
  if (row === undefined || provider.rowList === undefined) return undefined;
  return twins.map(({ candidate }) => provider.rowList?.(candidate, row.depth));
}

/**
 * How many levels above the recorded depth a twin's own row is looked for,
 * and the row of an element the CSS selector found through a wrapper is
 * read (resolve.ts).
 */
export const wrapperLevels = 2;

/**
 * A twin's own row, read at the depth it sits at now, and the list it is one
 * of: the nearest ancestor it shares with another twin.
 */
export interface OwnRow<Handle> {
  readonly depth: number;
  readonly row: Row | undefined;
  readonly list: Handle;
}

/**
 * Each twin's own row where it sits one or two levels higher than capture
 * read the step's, or undefined where no twin's does: nobody wrapped.
 *
 * A twin's own row is the largest part of the page that holds it and no
 * other twin, as capture finds the step's (levelApart in engine-web's
 * capture.ts): the element just below the nearest ancestor it shares with
 * another twin. A twin whose list at the recorded depth holds another twin
 * has its row no higher, so where that holds for every twin, as on any page
 * nobody wrapped, another customer's list among them, nothing more is read.
 *
 * Undefined for each twin whose own row is anywhere else, and for all of
 * them where fewer than two are on the page: a twin alone has no row to tell
 * apart. Remove Jenny's request from Semantic UI's inbox, and Elliot's
 * Approve would take the whole list of cards for its row, Jenny's included.
 */
export function wrappedRows<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  twins: readonly CandidateScore<Handle>[],
  lists: readonly (Handle | undefined)[],
): (OwnRow<Handle> | undefined)[] | undefined {
  const recorded = fingerprint.signals.row;
  if (recorded === undefined || provider.row === undefined || provider.rowList === undefined) {
    return undefined;
  }
  if (twins.length < 2) return undefined;
  const sharing = new Map<Handle, number>();
  for (const list of lists) {
    if (list !== undefined) sharing.set(list, (sharing.get(list) ?? 0) + 1);
  }
  if (lists.every((list) => list === undefined || (sharing.get(list) ?? 0) >= 2)) return undefined;
  // Each twin's ancestors from its list at the recorded depth up to one above
  // the highest row looked for. An element is among a twin's ancestors once
  // at most, so `holding` counts the twins under it, at whatever level it
  // sits for each.
  const above = twins.map(({ candidate }, at) => {
    const levels: (Handle | undefined)[] = [lists[at]];
    for (let level = 1; level <= wrapperLevels; level++) {
      levels.push(provider.rowList?.(candidate, recorded.depth + level));
    }
    return levels;
  });
  const holding = new Map<Handle, number>();
  for (const levels of above) {
    for (const element of levels) {
      if (element !== undefined) holding.set(element, (holding.get(element) ?? 0) + 1);
    }
  }
  let wrapped = false;
  const own = twins.map(({ candidate }, at): OwnRow<Handle> | undefined => {
    const levels = above[at] ?? [];
    for (let i = 0; i < levels.length; i++) {
      const list = levels[i];
      if (list === undefined) return undefined;
      if ((holding.get(list) ?? 0) < 2) continue;
      // Shared at the recorded depth: this twin's row wasn't wrapped.
      if (i === 0) return undefined;
      wrapped = true;
      const depth = recorded.depth + i;
      return { depth, row: provider.row?.(candidate, depth), list };
    }
    return undefined;
  });
  return wrapped ? own : undefined;
}

/**
 * The twins whose own row, read through the wrapper, holds the step's
 * record: by its key or by all it showed, or, where every row was wrapped
 * alike, by the parts only the step's row showed once its record was edited
 * (editedRecord in row.ts). Add a user above the Tailwind table's Bonnie
 * Green, with every row's Edit user wrapped in a tooltip trigger, and her
 * row, one level higher than capture read it, still shows what it showed.
 */
export function wrappedHolders<Handle>(
  fingerprint: Fingerprint,
  twins: readonly CandidateScore<Handle>[],
  own: readonly (OwnRow<Handle> | undefined)[],
): CandidateScore<Handle>[] {
  const recorded = fingerprint.signals.row;
  if (recorded === undefined) return [];
  const { key, content } = recorded;
  // As at the recorded depth (recordHolders in resolve.ts): what the step's
  // row showed, where a twin's row showed it too, says nothing.
  const shared =
    key === undefined && content !== undefined && fingerprint.twinRows?.includes(content);
  const readAt = recordedAt(recorded);
  const exact = shared
    ? []
    : twins.filter((_, at) => {
        const mine = own[at];
        return mine !== undefined && holdsRecord(readAt(mine.depth), mine.row);
      });
  if (exact.length > 0) return exact;
  for (const depth of wrappedAlike(own)) {
    const rows = own.map((mine) => (mine?.depth === depth ? mine.row : undefined));
    const edited = editedRecord(readAt(depth), rows);
    const twin = edited === undefined ? undefined : twins[edited];
    if (twin !== undefined) return [twin];
  }
  return [];
}

/**
 * The twin found by the step's place on a wrapped list, and how to read its
 * row, for amongTwins in resolve.ts to decide as it decides the twin the
 * CSS selector finds on a list nobody wrapped.
 */
export interface PlacedTwin<Handle> {
  readonly found: CandidateScore<Handle>;
  readonly whose: (candidate: Candidate<Handle>) => RecordOf;
  readonly seenAtCapture: () => boolean;
}

/**
 * Where no twin's row holds the step's record and the recorded CSS selector
 * finds nothing, the twin whose own row, read through the wrapper, sits at
 * the place the step's row sat: another customer's list, once a release
 * wrapped each row's control. On a list nobody wrapped the selector finds
 * that twin, and the wrapper broke the selector's path. Undefined where no
 * twin's row sits there, several do, or the rows weren't wrapped alike.
 *
 * The row at the step's place is found cheaply. Reading a row's place counts
 * the rows before it, and reading all 400 on the invoices page took a
 * resolve from about 50 ms to 150 ms with the CPU throttled six times. So it
 * first reads the twin as far into the list as the place: where every row
 * holds a twin, as on a table with an Edit button on each row, that is the
 * step's row, for one place read. Otherwise it halves, since a row's place
 * grows in page order: about 9 reads. Both need the twins in page order,
 * which they are: the provider walks the page in order, the sorts in
 * scorer.ts are stable, and twins tie on score. If that order ever broke,
 * the search would miss and the step show nothing, never another row,
 * since a list holds each place once.
 */
export function wrappedPlace<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  twins: readonly CandidateScore<Handle>[],
  rows: readonly (Row | undefined)[] | undefined,
  own: readonly (OwnRow<Handle> | undefined)[],
): PlacedTwin<Handle> | undefined {
  const recorded = fingerprint.signals.row;
  const step = recorded?.place;
  if (recorded === undefined || step === undefined) return undefined;
  // The twins whose own rows sit at a depth two or more were wrapped to, by
  // the list each row is one of, in page order.
  const alike = wrappedAlike(own);
  const lists = new Map<Handle, number[]>();
  own.forEach((mine, at) => {
    if (mine === undefined || !alike.includes(mine.depth)) return;
    const inList = lists.get(mine.list);
    if (inList) inList.push(at);
    else lists.set(mine.list, [at]);
  });
  const placed: number[] = [];
  for (const inList of lists.values()) {
    const found = atPlace(inList, step, (at) => own[at]?.row?.place);
    if (found !== undefined) placed.push(found);
  }
  const [foundAt, ...others] = placed;
  if (foundAt === undefined || others.length > 0) return undefined;
  const found = twins[foundAt];
  const mine = own[foundAt];
  if (found === undefined || mine === undefined) return undefined;
  const twinRows = new Set(fingerprint.twinRows);
  const readAt = recordedAt(recorded);
  // A wrapper can sit above the row as well as inside it: each of MUI's rows
  // wrapped in an element of its own keeps its key at the recorded depth,
  // and the wrapper above it has none. So whose record the twin's row holds
  // is read at every level from the recorded depth to its own row, and
  // another record's at any of them rules it out.
  const whose = (candidate: Candidate<Handle>): RecordOf => {
    let verdict: RecordOf = "unknown";
    for (let level = recorded.depth; level <= mine.depth; level++) {
      const at = recordOf(readAt(level), provider.row?.(candidate, level), twinRows);
      if (at === "another") return "another";
      if (at === "step") verdict = "step";
    }
    return verdict;
  };
  // The author's own list, where another twin in the same list still sits in
  // a row capture remembered, read at the recorded depth or at its own row.
  const seenAtCapture = () =>
    fingerprint.twinRows !== undefined &&
    twins.some((twin, at) => {
      if (at === foundAt) return false;
      const theirs = own[at];
      const list = theirs?.list ?? provider.rowList?.(twin.candidate, recorded.depth);
      return (
        list === mine.list &&
        (rememberedTwinRow(recorded, rows?.[at], twinRows) ||
          (theirs !== undefined && rememberedTwinRow(readAt(theirs.depth), theirs.row, twinRows)))
      );
    });
  return { found, whose, seenAtCapture };
}

/**
 * Which of a list's twins sits at the place, by its index, or undefined
 * where none does. The twins are in page order, so places grow along the
 * list: the twin as far in as the place is read first, then the list is
 * halved. A row outside the page's flow has no place, and ends the search.
 */
function atPlace(
  inList: readonly number[],
  step: number,
  placeOf: (at: number) => number | undefined,
): number | undefined {
  const guess = inList[step];
  if (guess !== undefined && placeOf(guess) === step) return guess;
  let low = 0;
  let high = inList.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const at = inList[middle];
    const now = at === undefined ? undefined : placeOf(at);
    if (at === undefined || now === undefined) return undefined;
    if (now === step) return at;
    if (now < step) low = middle + 1;
    else high = middle - 1;
  }
  return undefined;
}

/**
 * The step's recorded row as read at another depth, made once for each
 * depth asked rather than once for each of 400 twins.
 */
function recordedAt(recorded: Row): (depth: number) => Row {
  const made = new Map<number, Row>([[recorded.depth, recorded]]);
  return (depth) => {
    const known = made.get(depth);
    if (known !== undefined) return known;
    const row = { ...recorded, depth };
    made.set(depth, row);
    return row;
  };
}

/** The depths at which the own rows of two twins or more sit, nearest first. */
function wrappedAlike<Handle>(own: readonly (OwnRow<Handle> | undefined)[]): number[] {
  const count = new Map<number, number>();
  for (const mine of own) if (mine) count.set(mine.depth, (count.get(mine.depth) ?? 0) + 1);
  return Array.from(count)
    .filter(([, n]) => n >= 2)
    .map(([depth]) => depth)
    .sort((a, b) => a - b);
}
