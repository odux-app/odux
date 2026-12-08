import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  Virtualizer,
} from "@tanstack/virtual-core";
import type { VirtualizedList } from "../fixtures.ts";
import { marker } from "../results.ts";

/**
 * How many rows the list renders beyond those in view, on each side. Five,
 * as in TanStack Virtual's examples and engine-web's customer list. With the
 * inbox at the top, rows 1 to 6 are in view, the sixth in part, and 1 to 11
 * are on the page, so a step on row 10 has its element, off screen, and one
 * on row 60 has none.
 */
const overscan = 5;

/**
 * The fewest rows a declared list may have. A team virtualizes a list once
 * it gets slow, which a list of a few dozen rows doesn't.
 */
const fewestRows = 100;

/** The list this page virtualized, which scrollToRow scrolls. */
let virtualized: VirtualList | undefined;

/**
 * Replaces the declared list with a virtualized one, as a team does with
 * TanStack Virtual once the list gets slow, and waits until it has settled
 * with the list at the top. Each row is the list's own, in its order, but
 * only the rows in view are on the page, plus `overscan` either side.
 *
 * The rows keep their parent, the list's element, so their nesting depth
 * doesn't change: wrapping them is the reparent mutation (ODUX-51), and a
 * change that did both couldn't say which broke a step. So only a row's
 * place among its siblings changes, which is what virtualizing does to a
 * selector: `a:nth-child(60)` counts the rows on the page, not the list's.
 *
 * Each row is drawn as TanStack's examples draw one: absolutely placed in
 * the list, which is sized to the whole list, and measured as it mounts,
 * with its index in `data-index`. A row that leaves the page is removed,
 * and one that comes back is mounted afresh, as React mounts it. TanStack
 * needs `data-index` on any list whose rows it measures, as an inbox's rows
 * of one- and two-line previews must be. The engine reads it as the row's
 * number in the list, and the row's `position` to tell a row a virtualized
 * list has placed (row.ts in engine-web), so it never follows a selector
 * into a slot that holds another email.
 */
export async function virtualizeList(declared: VirtualizedList): Promise<void> {
  if (virtualized) throw new Error("The page's list is already virtualized.");
  const list = theList(declared);
  const rows = Array.from(list.children);
  if (rows.length < fewestRows) {
    throw new Error(
      `"${declared.list}" has ${rows.length} rows. A virtualized list needs ${fewestRows} or more, ` +
        "or it isn't one a team would virtualize.",
    );
  }
  checkSteps(declared, rows);
  const scroller = scrollingAncestor(list);

  // Read before the rows go, so the estimate is a real row's height, as a
  // team would take it from the design. Measuring corrects any difference.
  const estimate = Math.round(rows[0]?.getBoundingClientRect().height ?? 0);
  // The list starts below the scroller's top, past the group's padding,
  // which TanStack's scrollMargin takes off every row's place.
  const scrollMargin =
    list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  list.replaceChildren();
  virtualized = new VirtualList(list, scroller, rows, estimate, scrollMargin);
  await virtualized.settled();
}

/**
 * Virtualizes the declared list as the app does when it loads, unless a
 * mutation already has: on a fixture virtualized on load, every mutation
 * changes the page first, as a release changes the app that draws the list.
 * A step a mutation removed is no longer on a row, so it isn't asked for.
 */
export async function virtualizeOnLoad(declared: VirtualizedList): Promise<void> {
  if (virtualized) return;
  const marked = (step: string) => document.querySelector(`[${marker}="${CSS.escape(step)}"]`);
  await virtualizeList({ ...declared, steps: declared.steps.filter(marked) });
}

/**
 * Scrolls the virtualized list until the step's row is in the middle of the
 * view, as a user scrolls to it, and waits until it has settled. Returns the
 * row's index in the whole list.
 */
export async function scrollToRow(step: string): Promise<number> {
  if (!virtualized) throw new Error("No list on the page has been virtualized.");
  const index = virtualized.rowOf(step);
  await virtualized.scrollTo(index);
  const element = document.querySelector(`[${marker}="${CSS.escape(step)}"]`);
  if (!element || !virtualized.inView(element)) {
    throw new Error(`Step "${step}" isn't in view after scrolling to its row, ${index + 1}.`);
  }
  return index;
}

class VirtualList {
  readonly #list: HTMLElement;
  readonly #scroller: HTMLElement;
  /** The list's rows as the page had them, each cloned when it mounts. */
  readonly #rows: readonly Element[];
  readonly #virtualizer: Virtualizer<HTMLElement, HTMLElement>;
  readonly #mounted = new Map<number | string | bigint, HTMLElement>();
  #renderQueued = false;
  #renders = 0;

  constructor(
    list: HTMLElement,
    scroller: HTMLElement,
    rows: readonly Element[],
    estimate: number,
    scrollMargin: number,
  ) {
    this.#list = list;
    this.#scroller = scroller;
    this.#rows = rows;
    this.#virtualizer = new Virtualizer<HTMLElement, HTMLElement>({
      count: rows.length,
      getScrollElement: () => scroller,
      estimateSize: () => estimate,
      overscan,
      scrollMargin,
      observeElementRect,
      observeElementOffset,
      scrollToFn: elementScroll,
      // React re-renders the list on each change. A render can measure a row,
      // which can change the list again, so it is queued rather than run
      // inside the change, as React batches it.
      onChange: () => this.#queueRender(),
    });
    // React's first commit: render with what the virtualizer knows, mount,
    // and then, in its layout effects, `_didMount` and `_willUpdate`, which
    // find the scroller and read its size and offset. That reading changes
    // the range, which renders again with the rows in view.
    this.#render();
    this.#virtualizer._didMount();
  }

  /** Waits until the list stops changing: no render, and no scroll in progress, for three frames. */
  async settled(): Promise<void> {
    const end = performance.now() + 5000;
    for (let quiet = 0; quiet < 3;) {
      const renders = this.#renders;
      await nextFrame();
      quiet = renders === this.#renders && !this.#virtualizer.isScrolling ? quiet + 1 : 0;
      if (performance.now() > end) {
        throw new Error("The virtualized list was still changing after 5 seconds.");
      }
    }
  }

  async scrollTo(index: number): Promise<void> {
    const target = this.#virtualizer.getOffsetForIndex(index, "center");
    if (!target) throw new Error(`The list has no row ${index + 1}.`);
    this.#scroller.scrollTop = target[0];
    await this.settled();
  }

  /** The index of the row the step is on. */
  rowOf(step: string): number {
    const index = this.#rows.findIndex((row) => stepsIn(row).includes(step));
    if (index < 0) throw new Error(`Step "${step}" isn't on a row of the virtualized list.`);
    return index;
  }

  /** Whether the element is wholly inside the scroller's view. */
  inView(element: Element): boolean {
    const view = this.#scroller.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return box.top >= view.top && box.bottom <= view.bottom;
  }

  #queueRender(): void {
    if (this.#renderQueued) return;
    this.#renderQueued = true;
    queueMicrotask(() => {
      this.#renderQueued = false;
      this.#render();
    });
  }

  /** One React commit: size the list, unmount and mount rows, place them, measure the new ones. */
  #render(): void {
    this.#renders += 1;
    const virtualizer = this.#virtualizer;
    const items = virtualizer.getVirtualItems();
    const { scrollMargin } = virtualizer.options;
    this.#list.style.position = "relative";
    this.#list.style.height = `${virtualizer.getTotalSize()}px`;

    const keys = new Set(items.map(({ key }) => key));
    let unmounted = false;
    for (const [key, row] of this.#mounted) {
      if (keys.has(key)) continue;
      row.remove();
      this.#mounted.delete(key);
      unmounted = true;
    }
    // A ref callback called with null, as React calls it on unmount.
    if (unmounted) virtualizer.measureElement(null);

    const fresh: HTMLElement[] = [];
    let previous: Element | null = null;
    for (const { key, index, start } of items) {
      let row = this.#mounted.get(key);
      if (!row) {
        row = this.#mount(index);
        this.#mounted.set(key, row);
        fresh.push(row);
      }
      row.style.transform = `translateY(${start - scrollMargin}px)`;
      const next: Element | null = previous
        ? previous.nextElementSibling
        : this.#list.firstElementChild;
      if (next !== row) this.#list.insertBefore(row, next);
      previous = row;
    }
    for (const row of fresh) virtualizer.measureElement(row);
    virtualizer._willUpdate();
  }

  #mount(index: number): HTMLElement {
    const template = this.#rows[index];
    if (!(template instanceof HTMLElement)) {
      throw new Error(`Row ${index + 1} of the list isn't an HTML element.`);
    }
    const row = template.cloneNode(true) as HTMLElement;
    row.dataset["index"] = String(index);
    Object.assign(row.style, { position: "absolute", top: "0px", left: "0px", width: "100%" });
    return row;
  }
}

/** The one element the declaration's selector finds. */
function theList({ list }: VirtualizedList): HTMLElement {
  const found = document.querySelectorAll(list);
  const [element] = found;
  if (found.length !== 1 || !(element instanceof HTMLElement)) {
    throw new Error(`"${list}" finds ${found.length} elements, not the one list to virtualize.`);
  }
  return element;
}

/** The closest ancestor that scrolls, which a virtualizer watches. */
function scrollingAncestor(list: HTMLElement): HTMLElement {
  for (let element = list.parentElement; element; element = element.parentElement) {
    const { overflowY } = getComputedStyle(element);
    if (overflowY === "auto" || overflowY === "scroll") return element;
  }
  throw new Error("The list has no scrolling ancestor, so it can't be virtualized.");
}

/** Every step marked on the row or inside it. */
function stepsIn(row: Element): string[] {
  const marked = [row, ...Array.from(row.querySelectorAll(`[${marker}]`))];
  return marked.flatMap((element) => element.getAttribute(marker) ?? []);
}

/** The declared steps are exactly those on the list's rows. */
function checkSteps({ list, steps }: VirtualizedList, rows: readonly Element[]): void {
  const onRows = rows.flatMap(stepsIn);
  const missing = onRows.filter((step) => !steps.includes(step));
  const unknown = steps.filter((step) => !onRows.includes(step));
  if (missing.length > 0 || unknown.length > 0) {
    throw new Error(
      `The page.ts must name every step on a row of "${list}", and no other. ` +
        [
          missing.length > 0 ? `Missing: ${missing.join(", ")}.` : "",
          unknown.length > 0 ? `Not on its rows: ${unknown.join(", ")}.` : "",
        ]
          .filter(Boolean)
          .join(" "),
    );
  }
}

function nextFrame(): Promise<void> {
  return new Promise((done) => requestAnimationFrame(() => done()));
}
