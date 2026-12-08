import { marker, type RecordChangeName } from "../results.ts";
import { stepElement } from "./dom.ts";
import { counts, keys, numberings, renameIds } from "./new-rows.ts";
import { namingAttributes } from "./relabel.ts";

/**
 * Makes one change to the record the step sits on, or to the records
 * around it, as the app's data changes: a record deleted, added, sorted,
 * edited, or another customer's records in their place. `depth` is how many
 * levels up from the step's element its record is, as capture recorded the
 * row (`signals.row.depth`), and the records are the record's siblings of
 * its kind: the rows of a table, the cards of a list.
 *
 * After each change the list numbers its records again, as a real list
 * does: MUI's grid writes aria-rowindex and data-rowindex on every row by
 * its place, so a row that moves takes another number. A new record gets a
 * new key, ids of its own, links and labels of its own and data nobody
 * captured, and never a step's marker: no step is on a record nobody saw.
 *
 * Returns `not_applicable` where the page has nothing the change changes,
 * such as no record above the first, or no data in a record whose every
 * text is a control's label.
 *
 * `among: "siblings"` makes the step's own element its record, and its
 * records the siblings of its tag that are controls too: the header's bell
 * among its search and help buttons, never the list of cards beside a lone
 * button. Each text there is a control's label, which is the app's and
 * never a customer's data, so no change edits one or gives it another
 * customer's: a header reads the same for every customer (ODUX-154).
 *
 * A step on the record is one of the app's controls where the same place in
 * every other record reads alike, as Select row does on every row, and its
 * label is left as it is. Where the others read differently, as MUI's Page
 * Title cell does, its text is the record's data, and it changes with the
 * record: a new record in its place shows another title. The attributes that
 * name an element follow the same rule: Angular Material's checkbox reads
 * `select row 3` on user 3's row and `select row 4` on the next, so a new
 * user's reads `select row` with an id of its own (relabel below, ODUX-175).
 */
export function changeRecord(
  step: string,
  depth: number,
  change: RecordChangeName,
  among?: "siblings",
): "applied" | "not_applicable" {
  const records = new Records(step, depth, among === "siblings");
  const { record, at, all } = records;
  const above = all[at - 1];
  const below = all[at + 1];
  const first = all[0];
  const last = all[all.length - 1];
  const applied = (made: boolean) => {
    if (!made) return "not_applicable";
    records.renumber();
    return "applied";
  };

  switch (change) {
    case "unchanged":
      return "applied";
    case "removed":
      record.remove();
      return applied(true);
    // A new record must show something the old one didn't. Where it shows no
    // data and the list writes no key, as for a card whose only content is
    // its icon buttons, the new one would be a copy that nothing could tell
    // from the old one. A control that is its own record, such as a header's
    // bell among its buttons, is replaced by a control that reads otherwise
    // (draw below).
    case "replaced": {
      const replacement = records.draw(record, "new");
      if (!records.differs(replacement)) return "not_applicable";
      record.before(replacement);
      record.remove();
      return applied(true);
    }
    case "above_removed":
      above?.remove();
      return applied(above !== undefined);
    case "below_removed":
      below?.remove();
      return applied(below !== undefined);
    case "added_at_top": {
      const template = above ?? below;
      const added = template && records.draw(template, "new");
      if (!added || !records.differs(added)) return "not_applicable";
      first?.before(added);
      return applied(true);
    }
    case "moved_to_end":
      if (record !== last) last?.after(record);
      return applied(record !== last);
    case "moved_to_top":
      if (record !== first) first?.before(record);
      return applied(record !== first);
    case "swapped_with_below":
      below?.after(record);
      return applied(below !== undefined);
    // What the script measured on 15 Nov 2026 as "the list reversed" did:
    // the first record went to the end and the rest kept their order.
    case "first_moved_to_end":
      if (first && first !== last) last?.after(first);
      return applied(all.length > 1);
    case "reversed": {
      // Each record in turn goes before the one that was in front of it.
      let front = first ?? record;
      for (const row of all.slice(1)) {
        front.before(row);
        front = row;
      }
      return applied(all.length > 1);
    }
    case "edited":
      return applied(records.edit(record));
    case "edited_and_moved_to_end": {
      if (record === last) return "not_applicable";
      const edited = records.edit(record);
      last?.after(record);
      return applied(edited);
    }
    case "above_edited":
      return applied(above !== undefined && records.edit(above));
    case "another_customer":
      return applied(records.anotherCustomer());
    case "another_customer_one_more": {
      const changed = records.anotherCustomer();
      if (last) last.after(records.draw(last, "customer-two", `Viewer two ${all.length}`));
      return applied(changed && last !== undefined);
    }
    case "another_customer_one_fewer": {
      const changed = records.anotherCustomer();
      if (all.length > 1) last?.remove();
      return applied(changed && all.length > 1);
    }
  }
}

/** A step's record and its siblings of its kind, and how to change them. */
class Records {
  readonly record: Element;
  readonly list: Element;
  /** Every record, the step's included, in the page's order before the change. */
  readonly all: readonly Element[];
  /** The step's record's place among them. */
  readonly at: number;
  /** Where each numbering in `numberings` starts, as the first record writes it. */
  private readonly starts: readonly (string | null)[];
  /**
   * The path from the record to each of the app's controls that is a step,
   * by child index. The same path in another record leads to that record's
   * copy of the control, whose label is the app's, not the record's data.
   */
  private readonly controls: readonly (readonly number[])[];
  /** Whether each record is one control, the step's own element among its siblings. */
  private readonly own: boolean;
  /** Whether the records are the controls beside the step, whose texts are all labels. */
  private readonly controlsOnly: boolean;
  /**
   * The records draw gave a label of their own: a control's in place of its
   * icon, or one where each record's reads differently (relabel).
   */
  private readonly labelled = new WeakSet<Element>();

  constructor(step: string, depth: number, controlsOnly = false) {
    this.own = depth === 0;
    this.controlsOnly = controlsOnly;
    let record = stepElement(step);
    for (let level = 0; level < depth; level++) {
      const parent = record.parentElement;
      if (!parent)
        throw new Error(`Step "${step}" has no element ${depth} levels up to be its record.`);
      record = parent;
    }
    const list = record.parentElement;
    if (!list) throw new Error(`Step "${step}"'s record has no list around it.`);
    this.record = record;
    this.list = list;
    this.all = this.now();
    this.at = this.all.indexOf(record);
    this.starts = numberings.map((name) => this.all[0]?.getAttribute(name) ?? null);
    const marked = [record, ...Array.from(record.querySelectorAll(`[${marker}]`))];
    this.controls = marked
      .filter((element) => element.hasAttribute(marker))
      .map((element) => pathTo(record, element))
      .filter((path) => this.readsAlike(path));
  }

  /**
   * Whether every other record that has an element at `path` shows the same
   * text there as the step's record: a control the app draws on each, rather
   * than a piece of each record's data. With no other record to compare, it
   * is taken for a control, and left as it is.
   */
  private readsAlike(path: readonly number[]): boolean {
    const own = textOf(follow(this.record, path));
    return this.all
      .filter((row) => row !== this.record)
      .map((row) => follow(row, path))
      .every((element) => element === undefined || textOf(element) === own);
  }

  /**
   * The records as they are now. Among a control's siblings, a sibling that
   * holds a control is a container, not a control of the step's kind:
   * Semantic UI's Add users button sits beside the list of request cards,
   * and removing that list, or rewriting its cards, is no change to a
   * record of the button's.
   */
  private now(): Element[] {
    const kind = this.record.localName;
    return Array.from(this.list.children).filter(
      (row) =>
        row.localName === kind &&
        (!this.controlsOnly || row === this.record || !row.querySelector(control)),
    );
  }

  /**
   * Numbers every record again by its place, from where the first one
   * started each numbering, and the list's count of them, as the list does
   * after any change.
   */
  renumber(): void {
    const rows = this.now();
    numberings.forEach((name, n) => {
      const start = this.starts[n];
      if (start === null || start === undefined || !/^\d+$/.test(start)) return;
      rows.forEach((row, i) => row.setAttribute(name, String(Number(start) + i)));
    });
    for (const name of counts) {
      const count = this.list.getAttribute(name);
      if (count !== null && /^\d+$/.test(count)) {
        this.list.setAttribute(name, String(Number(count) + rows.length - this.all.length));
      }
    }
  }

  /**
   * Every piece of the record's data: each text in it with more than
   * whitespace that isn't inside one of its controls.
   */
  dataOf(row: Element): Text[] {
    if (this.controlsOnly) return [];
    const kept = this.controls.flatMap((path) => {
      const control = follow(row, path);
      return control ? [control] : [];
    });
    const walker = row.ownerDocument.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node as Text;
      if (!/\S/.test(text.data)) continue;
      if (kept.some((control) => control.contains(text))) continue;
      texts.push(text);
    }
    return texts;
  }

  /** Changes one piece of the row's data, as an edit to one field does. False for a row with none. */
  edit(row: Element): boolean {
    const [text] = this.dataOf(row);
    if (!text) return false;
    rewrite(text, `${text.data} (edited)`);
    return true;
  }

  /**
   * Every record's data and key replaced with another customer's. Each
   * record keeps its place, so the step's element is the same control in
   * the same place, on a record nobody captured. False where the records
   * have neither data nor a key.
   */
  anotherCustomer(): boolean {
    if (this.controlsOnly) return false;
    let changed = false;
    this.all.forEach((row, r) => {
      this.dataOf(row).forEach((text, i) => {
        rewrite(text, `Viewer two ${r} ${i} ${text.data.length}`);
        changed = true;
      });
      if (this.relabel(row, `Viewer two ${r}`)) changed = true;
      this.relink(row, row, "v2");
      for (const key of keys) {
        const value = row.getAttribute(key);
        if (value === null) continue;
        row.setAttribute(key, `v2-${value}`);
        changed = true;
      }
    });
    return changed;
  }

  /** Whether a record drawn by `draw` has any data or key for it to have replaced. */
  differs(drawn: Element): boolean {
    return (
      this.labelled.has(drawn) ||
      this.dataOf(drawn).length > 0 ||
      keys.some((key) => drawn.hasAttribute(key))
    );
  }

  /**
   * Gives a record links of its own where each record's goes somewhere else:
   * Django's sidebar has an Add link on each model's row, and each goes to
   * that model's add page. A new record, or another customer's, links to
   * itself, never to the record it replaced, since the link names the record
   * it acts on (signals.row.target on the fingerprint). A link that goes to
   * the same place on every record, such as `#`, is the app's, and stays.
   *
   * `row` is the record to change, and `from` the one it was drawn from, or
   * itself: the clone and its template have the same children, so a link's
   * path in one leads to the same link in the other.
   */
  private relink(row: Element, from: Element, record: string): void {
    for (const link of [row, ...Array.from(row.querySelectorAll("[href]"))]) {
      const href = link.getAttribute("href");
      if (href === null) continue;
      const path = pathTo(row, link);
      const own = this.all.some((other) => {
        const there = follow(other, path)?.getAttribute("href") ?? null;
        return other !== from && there !== null && there !== href;
      });
      if (!own) continue;
      const [address = "", ...hash] = href.split("#");
      const joined = address.includes("?") ? "&" : "?";
      link.setAttribute("href", [`${address}${joined}record=${record}`, ...hash].join("#"));
    }
  }

  /**
   * Gives a record labels of its own where each record's reads differently,
   * in the attributes that name an element: Angular Material names each
   * row's checkbox after its user, `select row 3`, and Flowbite each avatar,
   * `Michael Gough avatar`. Kept, the old label would name a control on a
   * record nobody captured exactly as the step was named, a page no app
   * draws (ODUX-175). A label that reads the same on every record, as MUI's
   * Select row does, is the app's, and stays.
   *
   * Only the part that differs is the record's: the words every record's
   * label starts and ends with are the app's, and stay. Where that part is a
   * number, as an id is, the new one is a number too, the next after the
   * highest any record shows. The engine compares a number by its letters
   * and not as a word (similarity.ts), so the shape decides how alike the
   * labels read: against `select row 3`, the new `select row 6` scores 0.91
   * and a real app's `select row 101` 0.83, where a word in the number's
   * place, `select row New 0 1`, would score 0.5 and make the case easier
   * than a real app makes it. Any other part is rewritten as a record's
   * text is.
   *
   * A `title` that repeats its element's own text, as MUI's cell title does,
   * changes with that text (rewrite), and is left to it. Returns whether any
   * label was rewritten.
   */
  private relabel(row: Element, data: string): boolean {
    if (this.controlsOnly) return false;
    let changed = false;
    for (const element of [row, ...Array.from(row.querySelectorAll("*"))]) {
      for (const name of namingAttributes) {
        const value = element.getAttribute(name);
        if (value === null || repeatsOwnText(element, value)) continue;
        const path = pathTo(row, element);
        const labels = this.all.flatMap((other) => {
          const there = follow(other, path)?.getAttribute(name);
          return there === null || there === undefined ? [] : [there];
        });
        if (labels.every((label) => label === value)) continue;
        const [before, own, after] = split(value, labels);
        const numbers = labels.flatMap((label) => {
          const part = split(label, labels)[1];
          return /^\d+$/.test(part) ? [Number(part)] : [];
        });
        const next = /^\d+$/.test(own) ? String(Math.max(...numbers) + 1) : `${data} ${own.length}`;
        element.setAttribute(name, `${before}${next}${after}`);
        changed = true;
      }
    }
    return changed;
  }

  /**
   * A record nobody captured, drawn from the template: its data replaced,
   * its key, ids and links its own, and no step's marker.
   *
   * Where each record is one control with no data, as the header's bell
   * among its icon buttons, a copy would be the template twice: two
   * identical trash buttons in one toolbar, which no app draws and nothing
   * could tell apart. A copy with a label added would be no better: a new
   * Delete selected beside the trash button, with its icon, is one a
   * reader can't tell from it either, and the engine rightly shows
   * nothing there. What an app adds is another control, so the new one
   * shows a label in place of the template's icon, as a new Export button
   * does, with the template's classes (ODUX-154).
   */
  draw(template: Element, suffix: string, data = "New"): Element {
    const row = template.cloneNode(true) as Element;
    for (const element of [row, ...Array.from(row.querySelectorAll(`[${marker}]`))]) {
      element.removeAttribute(marker);
    }
    renameIds(row, suffix);
    this.relink(row, template, `${suffix}-9001`);
    this.dataOf(row).forEach((text, i) => rewrite(text, `${data} ${i} ${text.data.length}`));
    if (this.relabel(row, data)) this.labelled.add(row);
    for (const key of keys) {
      if (row.hasAttribute(key)) row.setAttribute(key, `${suffix}-9001`);
    }
    if (this.own && !this.differs(row)) {
      for (const name of ["aria-label", "aria-labelledby", "title"]) row.removeAttribute(name);
      row.replaceChildren(`${data} ${suffix}`);
      this.labelled.add(row);
    }
    return row;
  }
}

/**
 * What makes an element a control, or a container of them, among a
 * control's siblings: a native control, a widget's role, a place in the tab
 * order, or another step. An icon's own role, such as `img`, isn't one.
 */
const control = [
  "button",
  "a[href]",
  "input",
  "select",
  "textarea",
  "summary",
  "[tabindex]",
  "[contenteditable]",
  "[role]:not([role='img'], [role='presentation'], [role='none'])",
  `[${marker}]`,
].join(", ");

/**
 * Changes a piece of a record's data, and the `title` that repeats it, as
 * MUI's grid writes each cell's value in the cell's `title` too.
 */
function rewrite(text: Text, value: string): void {
  const holder = text.parentElement;
  if (holder?.getAttribute("title") === text.data.trim()) holder.setAttribute("title", value);
  text.data = value;
}

/** Whether the value is one of the element's own texts, as a cell's `title` repeats its value. */
function repeatsOwnText(element: Element, value: string): boolean {
  return Array.from(element.childNodes).some(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim() === value,
  );
}

const wordCharacter = /[\p{L}\p{N}]/u;

/**
 * Splits a label into the start and end every label among `labels` shares,
 * and the part between, which is the label's own: `select row ` and `3`,
 * or `Michael Gough` and ` avatar`. Each split falls between words, so
 * beside `INV-251` the own part of `INV-250` is `250`, not `0`.
 */
function split(value: string, labels: readonly string[]): [string, string, string] {
  const shortest = Math.min(...labels.map((label) => label.length));
  const continues = (at: (label: string) => string | undefined) =>
    labels.some((label) => wordCharacter.test(at(label) ?? ""));

  let start = 0;
  while (start < shortest && labels.every((label) => label[start] === value[start])) start++;
  // Back to the last word boundary, where no label goes on with the same word.
  while (start > 0 && wordCharacter.test(value[start - 1] ?? "") && continues((l) => l[start])) {
    start--;
  }

  let end = 0;
  const fits = (n: number) => start + n < shortest;
  while (fits(end) && labels.every((label) => label.at(-1 - end) === value.at(-1 - end))) end++;
  while (end > 0 && wordCharacter.test(value.at(-end) ?? "") && continues((l) => l.at(-1 - end))) {
    end--;
  }

  return [
    value.slice(0, start),
    value.slice(start, value.length - end),
    value.slice(value.length - end),
  ];
}

/** The element at the end of a path of child indexes, if the root has one there. */
function follow(root: Element, path: readonly number[]): Element | undefined {
  return path.reduce<Element | undefined>((node, i) => node?.children[i], root);
}

/** An element's text, with its whitespace as a reader sees it. */
function textOf(element: Element | undefined): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** The child indexes from the root down to the node. */
function pathTo(root: Element, node: Element): number[] {
  const path: number[] = [];
  for (let at: Element = node; at !== root;) {
    const parent = at.parentElement;
    if (!parent) throw new Error("The element isn't inside the record.");
    path.unshift(Array.from(parent.children).indexOf(at));
    at = parent;
  }
  return path;
}
