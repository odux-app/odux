import type { NewRows } from "../fixtures.ts";
import { marker } from "../results.ts";

/**
 * The attributes a list numbers its rows with, each counted by place, so
 * every row below the new ones is numbered again: MUI's grid writes both
 * aria-rowindex and its own data-rowindex.
 */
export const numberings = ["aria-rowindex", "aria-posinset", "data-rowindex", "data-index"];

/** The attributes on a list that count its rows. */
export const counts = ["aria-rowcount", "aria-setsize"];

/** The attributes a list writes its record's id in, on each row. */
export const keys = ["data-id", "data-row-key", "row-id"];

/**
 * Adds the declared records at the top of the list, newest first, as a
 * list sorted newest first shows them once they arrive, and numbers every
 * row again, as the list does.
 *
 * Each new row is drawn from the row whose slot it takes, with its text,
 * its record's key and the ids inside it its own, and no step's marker. A
 * new record is a record nobody captured, so no step is on it.
 */
export function addRowsAbove({ list: selector, rows }: NewRows): void {
  const found = document.querySelectorAll(selector);
  const [list] = found;
  if (found.length !== 1 || !list) {
    throw new Error(
      `"${selector}" finds ${found.length} elements, not the one list to add rows to.`,
    );
  }
  const old = Array.from(list.children);
  if (old.length < rows.length) {
    throw new Error(`"${selector}" has ${old.length} rows, fewer than the ${rows.length} to add.`);
  }
  const added = rows.map((row, i) => {
    const template = old[i];
    if (!template) throw new Error(`The list has no row ${i + 1} to draw a new row from.`);
    return drawRow(template, row, i);
  });
  for (const row of [...old, ...added]) row.remove();
  list.append(...added, ...old);

  // Each numbering counts from where the list's first row started it.
  for (const name of numberings) {
    const first = old[0]?.getAttribute(name) ?? "";
    if (!/^\d+$/.test(first)) continue;
    [...added, ...old].forEach((row, i) => row.setAttribute(name, String(Number(first) + i)));
  }
  for (const name of counts) {
    const count = list.getAttribute(name);
    if (count !== null && /^\d+$/.test(count)) {
      list.setAttribute(name, String(Number(count) + rows.length));
    }
  }
}

function drawRow(template: Element, { text, key }: NewRows["rows"][number], at: number): Element {
  const row = template.cloneNode(true) as Element;
  for (const element of [row, ...Array.from(row.querySelectorAll(`[${marker}]`))]) {
    element.removeAttribute(marker);
  }

  const pieces = textsOf(row);
  if (pieces.length !== text.length) {
    throw new Error(
      `A new row gives ${text.length} pieces of text, and the list's rows have ${pieces.length}: ` +
        pieces.map((piece) => JSON.stringify(piece.textContent?.trim())).join(", "),
    );
  }
  pieces.forEach((piece, i) => (piece.textContent = text[i] ?? ""));

  const keyName = keys.find((name) => row.hasAttribute(name));
  if (keyName && key === undefined) {
    throw new Error(`The list's rows have ${keyName}, so each new row needs its record's key.`);
  }
  if (keyName && key !== undefined) row.setAttribute(keyName, key);

  renameIds(row, `new-${at}`);
  return row;
}

/** Every piece of text in the row with more than whitespace, in the order it reads. */
function textsOf(row: Element): Text[] {
  const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
  const pieces: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.textContent?.trim()) pieces.push(node as Text);
  }
  return pieces;
}

/**
 * Gives every id inside the row a new name, and every attribute naming one,
 * such as a clip path's `url(#…)` or an aria-labelledby: an app draws a new
 * row with ids of its own, and twins would make neither unique.
 */
export function renameIds(row: Element, suffix: string): void {
  const elements = [row, ...Array.from(row.querySelectorAll("*"))];
  const ids = elements.flatMap((element) => (element.id ? [element.id] : []));
  if (ids.length === 0) return;
  // One pass, longest first, so an id that starts another is never renamed
  // inside it.
  const escaped = ids
    .sort((a, b) => b.length - a.length)
    .map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const anyId = new RegExp(escaped.join("|"), "g");
  for (const element of elements) {
    for (const { name, value } of Array.from(element.attributes)) {
      const renamed = value.replace(anyId, (id) => `${id}-${suffix}`);
      if (renamed !== value) element.setAttribute(name, renamed);
    }
  }
}
