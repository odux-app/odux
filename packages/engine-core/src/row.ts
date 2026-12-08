import type { Row } from "@odux/flow-schema";
import { fnv1a } from "./hash.ts";

/** Whose record a row holds, as far as the row itself says. */
export type RecordOf = "step" | "another" | "unknown";

/**
 * Whose record the row an element sits in holds, compared with the row the
 * step's element sat in at capture: the step's own, another's, or one that
 * can't be told. Rows are compared only at the same depth below the
 * element.
 *
 * The engine asks it of the element a recorded selector found. A selector
 * recorded on a list finds a slot: the third link, whichever email is in
 * it. A virtualized list keeps its slots and moves the emails through them,
 * so scrolled down to email 60, `a:nth-child(3)` finds email 54. A row that
 * is another's is never taken for the step's, flagged or not. One that
 * can't be told is followed as a selector follows it, since refusing the
 * step's own row would hide a guide a selector shows.
 *
 * - The record's key decides first, where both rows carry one in the same
 *   attribute. It stays with the record however the rows are sorted,
 *   numbered or added to: MUI's row `data-id="3"` is record 3, though two
 *   new rows above moved record 2 into its slot and number. A row with
 *   another key is another record's, when the key is one capture
 *   remembered on another row (`others`): a twin's of a step with twins
 *   (`twinRows`), or any other row of its list for a step with none
 *   (`listRows`), or when capture remembered no rows. A key none of them
 *   had is a record the author never saw: a new one, or another customer's
 *   whole grid, where every key is new. Taking each of those for another
 *   record hid the step from every customer but the author's own, so such
 *   a row is told by its number alone, below. For a step with no twins,
 *   resolve then tells a new record in the author's own list apart from
 *   another customer's list by the rest of the list (recordCheck there).
 * - A row that shows what the step's showed at capture is the step's,
 *   where capture hashed it (`content`): Semantic UI's cards write no key,
 *   and Jenny's card still reads Jenny Hess, New Member, whichever slot it
 *   sits in.
 * - Where the page numbered the row at capture and numbers the found row
 *   the same way, it is another row when the number changed and the place
 *   on the page didn't. Captured scrolled to Glacier Yoga, the sixth row on
 *   the page was number 400; at the top of the list it is number 5. A row
 *   found at another place wasn't found by its slot: a kanban card dragged
 *   from second to fifth and found by its id is the same card with a new
 *   number.
 * - Where the page numbered nothing at capture, the list was whole, and a
 *   row's place among its siblings was its number, from 0. Once the list is
 *   virtualized and writes each row's number from 0, the found row is
 *   another when its number is neither the place recorded nor its own place
 *   among the rows on the page now. The second holds while every row from
 *   the list's first to this one is on the page, so slots still mean what
 *   they did, even past a heading that sits among the rows and was counted
 *   at capture.
 * - A row that shows what the row of one of the step's twins showed at
 *   capture is that twin's: Elliot's card is never Jenny's.
 *
 * What it can't tell, and so leaves to the selector: a slot that holds
 * another record under the same number, as after new mail on a list that
 * writes no key, for a step with no twins to remember; and a row that shows
 * something new, which is the step's record edited, one that arrived since,
 * or another user's data in the same list. What it gets wrong: a grid that
 * numbers its rows, writes no key and gains a header row moves every number
 * in its slot, which reads as a scroll, so a step the engine can't find on
 * its score waits though the selector finds its row.
 */
export function recordOf(
  recorded: Row | undefined,
  found: Row | undefined,
  others: ReadonlySet<string>,
): RecordOf {
  if (recorded === undefined || found === undefined || recorded.depth !== found.depth) {
    return "unknown";
  }
  if (holdsRecord(recorded, found)) return "step";
  const { key } = recorded;
  const other = found.key;
  if (key !== undefined && other?.attribute === key.attribute) {
    if (others.size === 0 || others.has(fnv1a(other.value))) return "another";
  }
  if (renumbered(recorded, found)) return "another";
  // What the twins' rows showed is remembered only where rows have no key,
  // and read only then, since it costs the most to read.
  if (key !== undefined || others.size === 0) return "unknown";
  const shows = found.content;
  return shows !== undefined && others.has(shows) ? "another" : "unknown";
}

/**
 * Whether a row holds the step's own record: it has the record's key, or,
 * where the step's row has no key, it shows what that row showed at
 * capture. recordOf says the same and more. This reads only a row's key
 * and what it shows, since the engine asks it of every twin on the page,
 * and a row's number and place cost a count of the rows before it.
 */
export function holdsRecord(recorded: Row, found: Row | undefined): boolean {
  if (found === undefined || recorded.depth !== found.depth) return false;
  const { key, content } = recorded;
  if (key !== undefined) {
    return found.key?.attribute === key.attribute && found.key.value === key.value;
  }
  return content !== undefined && found.content === content;
}

/**
 * Whether a row is one capture remembered as the row of one of the step's
 * twins (`twinRows`): it has the key a twin's row had, or, where rows have
 * no key, it shows what a twin's row showed. Unlike recordOf, this reads
 * neither the row's number nor its place, since the engine asks it of
 * every twin on the page, and stops at the first that answers yes.
 *
 * One such row on the page says the list is the one the author captured
 * on. Delete Jenny's request from Semantic UI's inbox and put a new one in
 * its place, and Elliot's card still reads as it did, so the new card in
 * Jenny's slot is a record that arrived in the author's own list. Give the
 * inbox another customer's requests, and no card reads as one capture saw.
 */
export function rememberedTwinRow(
  recorded: Row,
  found: Row | undefined,
  twinRows: ReadonlySet<string>,
): boolean {
  if (found === undefined || found.depth !== recorded.depth || twinRows.size === 0) return false;
  const { key } = recorded;
  if (key !== undefined) {
    const other = found.key;
    return other?.attribute === key.attribute && twinRows.has(fnv1a(other.value));
  }
  const shows = found.content;
  return shows !== undefined && twinRows.has(shows);
}

/**
 * Which of the rows holds the step's record once it was edited, by its
 * index, where no row shows all of what the step's showed at capture
 * (holdsRecord): the one that still shows at least half of the step's own
 * parts, and more of them than any other row. Undefined where none does,
 * two keep as many, or capture kept no parts (agreed 18 Nov 2026).
 *
 * A list that writes no key on its rows knows a record by what its row
 * shows, and one edit changes that. Rename task 4113 on shadcn's tasks
 * table and sort it to the bottom: its row no longer shows what it did, and
 * the third row, where the recorded selector looks, is another task's. Each
 * of the row's parts is the text one element in it shows itself
 * (`parts`): capture kept the two that no twin's row showed, TASK-4113 and
 * its title, and left out Backlog, Low and Open menu, which other tasks
 * show too. Renamed, the row still shows TASK-4113, one of two, and no
 * other row shows either, so it is task 4113's. Jenny's card on Semantic
 * UI's inbox gains a line and moves above Elliot's: it still shows three
 * of her four.
 *
 * Only the parts no twin showed are compared, since parts the rows share
 * say nothing of whose record a row holds. A Documentation task in Backlog
 * at Low, compared on all six parts of task 4113's row, keeps four of them:
 * delete task 4113, and that task would be taken for it.
 *
 * Half is enough, so a task known by its id and its title is still found
 * with either edited (agreed 18 Nov 2026, against more than half, which
 * missed it). The cost is a row nobody saw at capture that shows one of
 * the step's two parts, such as the same title on another customer's
 * board: it is taken for the step, with no flag. Taking each row of every
 * list on the benchmark's pages in turn as one capture never saw, 2 of
 * 16,610 pairs of rows came to that, both in a sidebar menu: Layouts,
 * Stacked, Sidebar against Playground, Stacked, Sidebar.
 *
 * Rows that read exactly alike at capture have the same parts, so this
 * can't tell them apart either: capture keeps no parts there, and the
 * recorded selector decides, as for a selector-based DAP. Real lists rarely
 * show the same row twice, so no rule is written for it (ODUX-158).
 */
export function editedRecord(
  recorded: Row,
  rows: readonly (Row | undefined)[],
): number | undefined {
  const own = recorded.parts;
  if (own === undefined) return undefined;
  let best: number | undefined;
  let most = 0;
  rows.forEach((row, at) => {
    if (row === undefined || row.depth !== recorded.depth) return;
    const now = new Set(row.parts);
    const kept = own.filter((part) => now.has(part)).length;
    if (kept > most) [best, most] = [at, kept];
    else if (kept === most) best = undefined;
  });
  return 2 * most >= own.length ? best : undefined;
}

/** Whether the numbers the page writes on the two rows say the found one is another row. */
function renumbered(recorded: Row, found: Row): boolean {
  const now = found.index;
  if (now === undefined) return false;
  const then = recorded.index;
  if (then !== undefined) {
    return then.kind === now.kind && then.value !== now.value && recorded.place === found.place;
  }
  return (
    now.kind === "list_index" &&
    recorded.place !== undefined &&
    now.value !== recorded.place &&
    now.value !== found.place
  );
}
