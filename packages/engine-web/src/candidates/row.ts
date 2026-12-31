import { fnv1a } from "@odux/engine-core";
import type { Row, RowKey } from "@odux/flow-schema";
import { attribute, is, parentOrHost, styleOf } from "../dom/dom.ts";

// The row of a list or grid an element sits in: where it sits on the page,
// the number the page writes on it, and its record's key. With them the
// engine never follows a recorded selector onto another record's row (row.ts
// in engine-core). A selector
// recorded on a virtualized list counts the rows on the page: scrolled down
// the inbox, `a:nth-child(3)` finds email 54 where email 3 was.

/** The attributes a page numbers its rows with, in the order they're looked for, and what each counts. */
const numberings = [
  { name: "aria-rowindex", kind: "aria_rowindex" },
  { name: "aria-posinset", kind: "aria_posinset" },
  { name: "data-index", kind: "list_index" },
] as const;

/**
 * The attributes a list writes its record's id in, on the row: MUI X's data
 * grid writes data-id, Ant Design's table data-row-key, AG Grid row-id.
 * Read only on a row a page numbers or calls a row, since a button's own
 * data-id names the button, and can change with its label.
 */
const keyNames = ["data-id", "data-row-key", "row-id"] as const;

/** How far up a row is looked for when the page doesn't number it. */
const levelsUp = 4;

/**
 * The element's row, or undefined when nothing about it could tell it from
 * another record's. In order:
 *
 * 1. The nearest element, the element itself included, that the page
 *    numbers: MUI's row with `aria-rowindex="4"`, or a virtualized row with
 *    `data-index="53"`. Its number, its place among the siblings numbered
 *    the same way, and its record's key if it has one.
 * 2. Otherwise a row by its role, a `<tr>` or `role="row"`, within four
 *    levels: its key, and its place among its siblings as below.
 * 3. Otherwise the level within four with the most siblings of its own
 *    kind, at least one: its place among them. The inbox's emails are 120
 *    links in one list, so email 3's place is 2. Reply, Archive and Delete
 *    on each of five emails are three buttons in a list of five, so
 *    Archive's row is its email.
 *
 * Where the page numbers nothing, a place is recorded only for a row in the
 * page's flow. A virtualized list places its rows absolutely, and a row's
 * place among those on the page is then its slot, not its number: recorded
 * as a place, it would later be taken for the row's number in the list.
 */
export function readRow(element: Element): Row | undefined {
  let depth = 0;
  for (let node: Element | null = element; node; node = parentOrHost(node), depth++) {
    const numbered = numberOf(node);
    if (numbered) return withKey({ depth, ...numbered }, node);
  }

  const levels = ancestors(element);
  const byRole = levels.findIndex(isRowByRole);
  const at = byRole < 0 ? longestList(levels) : byRole;
  const row = levels[at];
  if (!row) return undefined;
  const place = placeInFlow(row);
  const read: Row = place === undefined ? { depth: at } : { depth: at, place };
  if (byRole >= 0) return withKey(read, row);
  return place === undefined ? undefined : read;
}

/**
 * The row `depth` levels above the element, the element itself at 0, read
 * as readRow reads the row it finds: the number the page writes on it and
 * its place among the rows numbered the same way, or its place in the
 * page's flow, and its record's key. Undefined when there is nothing that
 * far up.
 *
 * The engine reads a candidate's row here, at the depth the step's own was
 * recorded at, since rows are only compared at the same depth. Capture
 * reads the row of a step that has twins here too, at the level that holds
 * the step and none of them (capture.ts).
 *
 * Each field is computed only when it's read. The engine reads the key of
 * every twin of a step, what each shows where the step's row has no key,
 * and each one's parts where none shows all of what the step's showed, and
 * a table can have 400 of them. A row's place counts the rows
 * before it, so reading that of every row would count 80,000, and it is
 * read only for the one row a recorded selector found.
 */
export function readRowAt(element: Element, depth: number): Row | undefined {
  const at = rowAt(element, depth);
  if (!at) return undefined;
  const where = once(() => numberOf(at) ?? inFlow(at));
  const key = once(() => keyOf(at));
  const content = once(() => rowContent(at));
  const parts = once(() => rowParts(at));
  return {
    depth,
    get parts() {
      return parts();
    },
    get place() {
      return where().place;
    },
    get index() {
      return where().index;
    },
    get key() {
      return key();
    },
    get content() {
      return content();
    },
  };
}

/**
 * The keys the other rows of the element's list carry, in the attribute
 * its own row's key is in, nearest to its row first, and of two as near,
 * the one after it, which slides into its slot once it is removed. Empty
 * where its row, `depth` levels above the element, has no key.
 *
 * Capture remembers them for a step with no twins (`listRows` on the
 * fingerprint). A key none of them had is then a record the author never
 * saw, as every row of another customer's invoices is, where a selector
 * recorded on INV-252's row finds INV-902's, the right row for "open a
 * row's menu" (resolve in engine-core).
 */
export function otherRowKeys(element: Element, depth: number): string[] {
  const row = rowAt(element, depth);
  const own = row && keyOf(row);
  if (!row || !own) return [];
  const rows = siblingsOf(row);
  const at = rows.indexOf(row);
  const keys: string[] = [];
  for (let distance = 1; distance < rows.length; distance++) {
    for (const other of [rows[at + distance], rows[at - distance]]) {
      const value = other && attribute(other, own.attribute);
      if (value !== undefined && value !== own.value) keys.push(value);
    }
  }
  return keys;
}

/**
 * The keys every row of the element's list carries in `name`, in the
 * page's order: the list of the row `depth` levels above the element.
 *
 * The engine asks it only of a row a recorded selector found with a key
 * no row had at capture, to tell another customer's invoices, where no
 * row has a key capture saw, from the author's own, where INV-252 was
 * deleted and the new INV-260 sits in its row while INV-251 and INV-253
 * still sit above and below it (CandidateProvider.rowKeys in engine-core).
 */
export function rowKeysAt(element: Element, depth: number, name: string): string[] {
  const row = rowAt(element, depth);
  if (!row) return [];
  return siblingsOf(row).flatMap((other) => {
    const value = attribute(other, name);
    return value === undefined ? [] : [value];
  });
}

/** The element `depth` levels above the element, itself at 0, or undefined when there is nothing that far up. */
function rowAt(element: Element, depth: number): Element | undefined {
  let row: Element | null = element;
  for (let level = 0; level < depth && row; level++) row = parentOrHost(row);
  return row ?? undefined;
}

/** A row and the elements beside it, in the page's order, inside a shadow root too. */
function siblingsOf(row: Element): Element[] {
  return Array.from(row.parentNode?.children ?? [row]);
}

/**
 * The element that holds the row `depth` levels above the element: the
 * list the row is one of, which the engine compares by identity alone
 * (CandidateProvider.rowList in engine-core). Undefined when there is
 * nothing that far up.
 */
export function listAt(element: Element, depth: number): Element | undefined {
  let node: Element | null = element;
  for (let level = 0; level <= depth && node; level++) node = parentOrHost(node);
  return node ?? undefined;
}

/** The record's key the list writes on the row, from the first attribute that has one. */
function keyOf(row: Element): RowKey | undefined {
  for (const name of keyNames) {
    const value = attribute(row, name);
    if (value !== undefined) return { attribute: name, value };
  }
  return undefined;
}

/** A function that computes its value on the first call and returns the same value after. */
function once<T>(compute: () => T): () => T {
  let cached: { readonly value: T } | undefined;
  return () => (cached ??= { value: compute() }).value;
}

/** At most this much of a row's text is hashed. */
const contentLimit = 2000;

/**
 * What a row shows, as a short hash: its text content in lower case with
 * the whitespace taken out, or undefined for a row with none. Jenny's card
 * reads "Jenny Hess, New Member, Jenny wants to add you to the group best
 * friends, Approve, Decline", and no other card does.
 *
 * It is the text the DOM holds, not the text that renders: no style is
 * read, so the rows of a long table are each hashed in microseconds, and a
 * row reads the same while a menu inside it is closed. Whitespace is left
 * out because the DOM puts none between two cells written side by side and
 * a line break between two written on separate lines, which a template
 * reformatted in a release would otherwise turn into another record.
 *
 * A hash and never the text, so nothing a record shows is copied into a
 * flow (lookalikes.ts in engine-core says what that does and doesn't hide).
 */
export function rowContent(row: Element): string | undefined {
  const text = squeezed(row.textContent).slice(0, contentLimit);
  return text === "" ? undefined : fnv1a(text);
}

/**
 * What each part of a row shows, as short hashes, in the page's order and
 * with no repeats, or undefined for a row with none. A part is the text one
 * element in the row holds itself, read as rowContent reads the row's:
 * shadcn's task row has six, its id, its label, its title, its status, its
 * priority and its menu's Open menu.
 *
 * Each element's own text and not each cell, since a card has no cells:
 * Jenny's card holds her name, New Member and her request in one `<div>`.
 * And not each text node, since how a string is split into nodes is the
 * framework's business: React writes `Hello {name}` as two. An edit to one
 * field of a record changes one part, so the row still shows the rest, and
 * the engine still finds the step there once it moves (editedRecord in
 * engine-core's row.ts).
 */
export function rowParts(row: Element): string[] | undefined {
  const own = new Map<Node, string>();
  const walker = row.ownerDocument.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const holder = node.parentNode;
    const text = squeezed(node.nodeValue ?? "");
    if (holder && text) own.set(holder, (own.get(holder) ?? "") + text);
  }
  const hashes = new Set(Array.from(own.values(), (text) => fnv1a(text.slice(0, contentLimit))));
  return hashes.size > 0 ? Array.from(hashes) : undefined;
}

/**
 * Where the element's own link goes, as a short hash: its `href` up to any
 * `#`, trimmed, or undefined for an element with none, or one that only
 * jumps within the page. Django's Add customer goes to
 * `/admin/billing/customer/add/`, and each model's Add somewhere else, so
 * the link still names its record once the row's label is renamed or taken
 * away (recordHolders in engine-core).
 *
 * The attribute as the page writes it, not the URL the browser makes of
 * it, since the same app writes the same link the same way, and reading
 * the attribute costs no parsing for each of 400 twins. A hash and never
 * the address, since one can name the customer's record.
 */
export function linkTarget(element: Element): string | undefined {
  const href = attribute(element, "href")?.split("#")[0]?.trim();
  return href ? fnv1a(href) : undefined;
}

/** Text in lower case with the whitespace taken out, as a row's is hashed. */
function squeezed(text: string): string {
  return text.replace(/\s+/g, "").toLowerCase();
}

/** The row's place in the page's flow, as a row's part, or nothing when it has none. */
function inFlow(row: Element): Pick<Row, "place" | "index"> {
  const place = placeInFlow(row);
  return place === undefined ? {} : { place };
}

/**
 * The number the page writes on the element, from the first attribute that
 * has one, and how many siblings numbered the same way come before it. A
 * header or a spacer among the rows isn't numbered, so it isn't counted.
 */
function numberOf(element: Element): Pick<Row, "place" | "index"> | undefined {
  for (const { name, kind } of numberings) {
    const value = numberIn(element, name);
    if (value === undefined) continue;
    let place = 0;
    for (let sibling = element.previousElementSibling; sibling;) {
      if (numberIn(sibling, name) !== undefined) place++;
      sibling = sibling.previousElementSibling;
    }
    return { place, index: { kind, value } };
  }
  return undefined;
}

/** The attribute's value as a row number, or undefined when it isn't one: react-slick numbers its cloned slides -1. */
function numberIn(element: Element, name: string): number | undefined {
  const value = attribute(element, name);
  return value !== undefined && /^\d+$/.test(value) ? Number(value) : undefined;
}

/** The row with its record's key added, or as it is, or undefined when it says nothing. */
function withKey(row: Row, element: Element): Row | undefined {
  const key = keyOf(element);
  if (key !== undefined) return { ...row, key };
  return row.place === undefined && row.index === undefined ? undefined : row;
}

/** The element and the ancestors above it, up to `levelsUp`, nearest first. */
function ancestors(element: Element): Element[] {
  const levels = [element];
  for (let node = parentOrHost(element); node && levels.length <= levelsUp;) {
    levels.push(node);
    node = parentOrHost(node);
  }
  return levels;
}

function isRowByRole(element: Element): boolean {
  const role = attribute(element, "role");
  return role === "row" || (role === undefined && is(element, "tr"));
}

/** Which level has the most siblings of its own kind, the nearest of equals, or -1 when none has any. */
function longestList(levels: readonly Element[]): number {
  let longest = -1;
  let most = 1;
  levels.forEach((level, at) => {
    const siblings = sameKind(level);
    if (siblings > most) [longest, most] = [at, siblings];
  });
  return longest;
}

/** How many of its parent's children are its kind of element, itself included. */
function sameKind(element: Element): number {
  let count = 0;
  for (const sibling of Array.from(element.parentElement?.children ?? [])) {
    if (sibling.localName === element.localName) count++;
  }
  return count;
}

/**
 * The row's place among its siblings of its own kind, from 0: 2 for the
 * third <li> of a list. Undefined for a row with none, or one placed outside
 * the page's flow.
 */
function placeInFlow(row: Element): number | undefined {
  if (sameKind(row) < 2) return undefined;
  const position = styleOf(row)?.position;
  if (position === "absolute" || position === "fixed") return undefined;
  let place = 0;
  for (let before = row.previousElementSibling; before; before = before.previousElementSibling) {
    if (before.localName === row.localName) place++;
  }
  return place;
}
