import { seededRandom } from "../mutations/random.ts";
import type { WrapHow } from "../results.ts";
import { renders, stepElement } from "./dom.ts";
import { looksOf, sameLooks, settled, wrapperClass } from "./looks.ts";

// A redesign or a component-library upgrade changes a page's structure and
// leaves its controls alone: a toolbar's buttons go into a new button group,
// a form gets a wrapper for its new layout, a tooltip trigger goes round an
// icon button, a cell's contents get a flex container. An absolute XPath or
// an nth-child path breaks at the first level that changed. The engine
// scores no position, so it should find the step all the same.

/** What a change put in, so a reader of the results can see it. */
export interface Wrapped {
  /**
   * How many levels above the step's element the wrapper went in: 0 round
   * the element itself, or for a move, 1 round it and its siblings.
   */
  readonly depth: number;
  /** How many wrappers went in: one, or one for each element like the step's. */
  readonly wrappers: number;
  /** What the first wrapper went round: its tag and classes, as `div.toolbar`. */
  readonly around: string;
  /**
   * Whether the wrappers draw a box of their own. They draw none first
   * (`display: contents`), and one only where that changed how the page
   * looks: a rule that spaces a toolbar's children, such as Tailwind's
   * `space-x-2`, no longer reaches a button inside a wrapper that draws
   * none, and spaces one that draws a box, as a real tooltip trigger is.
   */
  readonly box: boolean;
  /** For a move, the element's place among its siblings before and after, from 0. */
  readonly moved?: { readonly from: number; readonly to: number };
}

/**
 * Why a change wasn't made, so a test can say which rule held it back:
 *
 * - `nowhere`: the page has nothing it can be made to, such as no sibling
 *   to move past, a row of a table that HTML binds to its table, or no
 *   element like the step's for a change to every copy.
 * - `looks`: it would change how the page looks (wrapStep).
 * - `rows`: made to one step alone, it would change the row of a step that
 *   had twins on that row only (wrapStep).
 * - `references`: it would leave a label or an `aria-labelledby` on one
 *   side of a shadow root and the element it names on the other, which no
 *   reference crosses (moveIntoShadow in shadow.ts).
 */
export interface Refused {
  readonly refused: "nowhere" | "looks" | "rows" | "references";
}

/**
 * The row of a step that had twins at capture, `depth` levels above its
 * element, as capture recorded it (`signals.row.depth`).
 */
export interface TwinRow {
  readonly step: string;
  readonly depth: number;
}

/** A change made to the page, and how to take it out again. */
export interface Made {
  readonly wrapped: Wrapped;
  readonly undo: () => void;
}

/**
 * Wraps the step's element, an ancestor of it, or it and its siblings, in a
 * new element, or moves it into a new parent at another place among its
 * siblings, as a redesign does. `every` makes the same change to each
 * element like the step's as well, as a change to a template does to every
 * row it draws: Select row on every task's row, Approve on every card.
 * `seed` picks the ancestor's depth and where a moved element goes.
 *
 * A wrapper changes the structure and nothing else. It is a `div`, or a
 * `span` inside an element that holds only phrasing content such as a
 * button or a link, with `display: contents`, so it draws no box of its own
 * and its children are laid out as they were. It goes only where HTML lets
 * an element go: never between a row and its table, an item and its list or
 * an option and its select, and never round a light-DOM child of a shadow
 * host, whose slot it would change.
 *
 * Where a style rule reads the structure, as `.btn-group > .btn` does, a
 * wrapper changes how the page looks, and a redesign would have restyled it.
 * So the page is read before and after, element by element: its box and the
 * styles a user sees. A wrapper that changed any is taken out, and the
 * change isn't made. A move changes where the element is drawn, which is
 * what a move is, so only that the element still renders is checked.
 *
 * A template draws each row, so a release changes every row alike. A change
 * made to one step alone is taken out where it changed the row of a step
 * that had twins (`twinRows`): the levels between that step and its row, or
 * the row's parent. Grouping MUI's Page Title cell with its siblings puts a
 * wrapper inside record 3's row and no other, and no release does that.
 * The same change to every row is made, as a template change.
 *
 * An ancestor wrapper tries each depth in a seeded order, until one is made.
 */
export async function wrapStep(
  step: string,
  how: WrapHow,
  every: boolean,
  seed: number,
  twinRows: readonly TwinRow[] = [],
): Promise<Wrapped | Refused> {
  const element = stepElement(step);
  const copies = every ? copiesOf(element) : [element];
  if (copies.length < (every ? 2 : 1)) return { refused: "nowhere" };
  const random = seededRandom(seed);
  const rows = every ? undefined : rowsOf(twinRows);
  const before = how === "moved" ? undefined : await looksOf();

  const looksKept = async () =>
    before === undefined ? renders(element) : sameLooks(before, await looksOf());
  const kept = async (made: Made | undefined): Promise<Wrapped | Refused> => {
    if (made === undefined) return { refused: "nowhere" };
    await settled();
    const refused =
      rows !== undefined && !sameRows(rows) ? "rows" : (await looksKept()) ? undefined : "looks";
    if (refused === undefined) return made.wrapped;
    made.undo();
    return { refused };
  };
  // A wrapper that draws no box first, then one that does where that
  // changed how the page looks.
  const either = async (make: (box: boolean) => Made | undefined) => {
    const made = await kept(make(false));
    return "refused" in made && made.refused === "looks" ? kept(make(true)) : made;
  };
  if (how === "element") return either((box) => wrapEach(copies, 0, box));
  if (how === "siblings") return either((box) => groupWithSiblings(copies, box));
  if (how === "moved") return kept(moveEach(copies, random));
  let refused: Refused = { refused: "nowhere" };
  for (const depth of shuffled(ancestorDepths, random)) {
    const made = await either((box) => wrapEach(copies, depth, box));
    if (!("refused" in made)) return made;
    // What held back a depth that could be wrapped says more than one that couldn't.
    if (made.refused !== "nowhere") refused = made;
  }
  return refused;
}

/** A step that had twins, with its row and the row's parent as the page draws them before a change. */
export interface RowNow {
  readonly element: Element;
  readonly depth: number;
  readonly row: Element | undefined;
  readonly list: Element | undefined;
}

/**
 * Each step's row and the row's parent, read with `at`: within the step's
 * own document or shadow root by default, or through shadow hosts as the
 * engine reads a row (shadow.ts).
 */
export function rowsOf(twinRows: readonly TwinRow[], at: AncestorAt = ancestorAt): RowNow[] {
  return twinRows.map(({ step, depth }) => {
    const element = stepElement(step);
    return { element, depth, row: at(element, depth), list: at(element, depth + 1) };
  });
}

/** Whether each step's row is still the element `depth` levels above it, in the same parent. */
export function sameRows(rows: readonly RowNow[], at: AncestorAt = ancestorAt): boolean {
  return rows.every(
    ({ element, depth, row, list }) =>
      at(element, depth) === row && at(element, depth + 1) === list,
  );
}

/** The element `depth` levels above another, the element itself at 0, or undefined past the top. */
export type AncestorAt = (element: Element, depth: number) => Element | undefined;

/** The depths above the step's element an ancestor is wrapped at: its parent, and the two above. */
const ancestorDepths = [1, 2, 3] as const;

/**
 * The elements like the step's that a template draws: the same tag,
 * classes and role, in a parent with the same tag and classes, in the
 * step's own document or shadow root, the step's own element first. On
 * shadcn's tasks table, Select row's checkbox on every task's row; in a
 * sidebar, every link of the nav it sits in.
 */
export function copiesOf(element: Element): Element[] {
  const parent = element.parentElement;
  if (!parent) return [element];
  const root = element.getRootNode() as Document | ShadowRoot;
  const alike = Array.from(root.querySelectorAll(element.localName)).filter(
    (other) =>
      other !== element &&
      other.className === element.className &&
      other.getAttribute("role") === element.getAttribute("role") &&
      other.parentElement?.localName === parent.localName &&
      other.parentElement.className === parent.className,
  );
  return [element, ...alike];
}

/**
 * Wraps each element's ancestor `depth` levels up, the element itself at 0,
 * once each: copies that share the ancestor get one wrapper. Undefined
 * where any of them can't take one.
 */
function wrapEach(copies: readonly Element[], depth: number, box: boolean): Made | undefined {
  const targets = new Set<Element>();
  for (const copy of copies) {
    const target = ancestorAt(copy, depth);
    if (!target || !canWrap(target)) return undefined;
    targets.add(target);
  }
  const [first] = targets;
  if (!first) return undefined;
  const around = describe(first);
  const wrappers: [Element, Element][] = [];
  for (const target of targets) {
    const wrapper = wrapperIn(target.parentElement, box ? target : undefined);
    target.replaceWith(wrapper);
    wrapper.append(target);
    wrappers.push([wrapper, target]);
  }
  return {
    wrapped: { depth, wrappers: targets.size, around, box },
    undo: () => {
      for (const [wrapper, target] of wrappers) wrapper.replaceWith(target);
    },
  };
}

/**
 * Puts each element and its siblings, every child of its parent, into a new
 * wrapper inside the parent: a toolbar's buttons in a new button group, or
 * a cell's contents in a new flex container. Undefined where the element
 * has no sibling element, since that is a wrapper round the element alone,
 * or where its parent can't take a wrapper.
 */
function groupWithSiblings(copies: readonly Element[], box: boolean): Made | undefined {
  const parents = new Set<Element>();
  for (const copy of copies) {
    const parent = copy.parentElement;
    if (!parent || !takesWrapper(parent) || isBound(copy)) return undefined;
    if (copy.previousElementSibling === null && copy.nextElementSibling === null) return undefined;
    parents.add(parent);
  }
  const [first] = parents;
  if (!first) return undefined;
  const around = `${describe(first)}'s children`;
  const groups: [Element, Element][] = [];
  for (const parent of parents) {
    const wrapper = wrapperIn(parent, box ? parent : undefined);
    wrapper.append(...Array.from(parent.childNodes));
    parent.append(wrapper);
    groups.push([parent, wrapper]);
  }
  return {
    wrapped: { depth: 1, wrappers: parents.size, around, box },
    undo: () => {
      for (const [parent, wrapper] of groups)
        parent.replaceChildren(...Array.from(wrapper.childNodes));
    },
  };
}

/**
 * Moves each element into a new wrapper at another place among its
 * siblings, the same place for every copy, picked by the seed: a redesign
 * moves a toolbar's button into a group at its other end, or a row's action
 * from its first cell to its last. Undefined where the element has no
 * sibling element to move past, or can't be wrapped.
 */
function moveEach(copies: readonly Element[], random: () => number): Made | undefined {
  for (const copy of copies) {
    if (!canWrap(copy) || (copy.parentElement?.children.length ?? 0) < 2) return undefined;
  }
  const [step] = copies;
  const siblings = Array.from(step?.parentElement?.children ?? []);
  if (!step) return undefined;
  const from = siblings.indexOf(step);
  const places = siblings.map((_, place) => place).filter((place) => place !== from);
  const to = places[Math.floor(random() * places.length)] ?? 0;
  const around = describe(step);
  const moves: [Element, Element, Element | null][] = [];
  for (const copy of copies) {
    const parent = copy.parentElement;
    if (!parent) continue;
    const next = copy.nextElementSibling;
    const wrapper = wrapperIn(parent);
    copy.replaceWith(wrapper);
    wrapper.append(copy);
    const rest = Array.from(parent.children).filter((child) => child !== wrapper);
    const at = rest[to];
    if (at) at.before(wrapper);
    else parent.append(wrapper);
    moves.push([wrapper, copy, next]);
  }
  return {
    wrapped: { depth: 0, wrappers: copies.length, around, box: false, moved: { from, to } },
    undo: () => {
      for (const [wrapper, copy, next] of moves.reverse()) {
        const parent = wrapper.parentElement;
        wrapper.remove();
        if (next?.parentElement === parent && parent) next.before(copy);
        else parent?.append(copy);
      }
    },
  };
}

/** The element `depth` levels above, the element itself at 0, within its document or shadow root. */
export function ancestorAt(element: Element, depth: number): Element | undefined {
  let node: Element | null = element;
  for (let level = 0; level < depth && node; level++) node = node.parentElement;
  return node ?? undefined;
}

/** Elements HTML binds to their parent, so no wrapper goes between the two. */
const boundToParent = new Set([
  "area",
  "caption",
  "col",
  "colgroup",
  "dd",
  "dt",
  "figcaption",
  "legend",
  "li",
  "optgroup",
  "option",
  "source",
  "summary",
  "tbody",
  "td",
  "tfoot",
  "th",
  "thead",
  "tr",
  "track",
]);

/** Elements HTML lets hold only some children, so no wrapper goes directly inside them. */
const takesOnlySome = new Set([
  "audio",
  "colgroup",
  "datalist",
  "details",
  "dl",
  "fieldset",
  "head",
  "html",
  "menu",
  "ol",
  "optgroup",
  "picture",
  "select",
  "table",
  "tbody",
  "tfoot",
  "thead",
  "tr",
  "ul",
  "video",
]);

/** Elements that hold only phrasing content, so a wrapper inside one is a `span`. */
export const phrasingOnly = new Set([
  "a",
  "abbr",
  "b",
  "button",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "i",
  "label",
  "p",
  "small",
  "span",
  "strong",
]);

const xhtml = "http://www.w3.org/1999/xhtml";

export function isBound(element: Element): boolean {
  return boundToParent.has(element.localName);
}

/** Whether a wrapper can go directly inside the element. */
export function takesWrapper(element: Element): boolean {
  return (
    element.namespaceURI === xhtml &&
    !takesOnlySome.has(element.localName) &&
    element.localName !== "body" &&
    element.shadowRoot === null
  );
}

/** Whether the element can be wrapped where it is. */
export function canWrap(element: Element): boolean {
  const parent = element.parentElement;
  return (
    element.namespaceURI === xhtml &&
    element.localName !== "body" &&
    !isBound(element) &&
    parent !== null &&
    takesWrapper(parent)
  );
}

/**
 * A new wrapper to go inside `parent`, in its document. With nothing given
 * to draw a box like, it draws none (`display: contents`). Given the element
 * it goes round, it draws a box as a real wrapper does. In a flex or grid
 * container it is a flex container itself, so the element inside is still
 * laid out as a flex item, and a rule such as Tailwind's `space-x-1`, which
 * spaces a toolbar's children, spaces the wrapper where it spaced the button.
 * Elsewhere it is a `span` round an element laid out inline and a `div`
 * round a block. Given the parent, for a group of all its children, it lays
 * them out as the parent did: the same flex direction, wrapping, alignment
 * and gap.
 */
function wrapperIn(parent: Element | null, like?: Element): HTMLElement {
  const phrasing = parent !== null && phrasingOnly.has(parent.localName);
  const around = like === undefined || like === parent ? undefined : getComputedStyle(like);
  const inline = phrasing || (around?.display.startsWith("inline") ?? false);
  const wrapper = (parent?.ownerDocument ?? document).createElement(inline ? "span" : "div");
  wrapper.className = wrapperClass;
  if (like === undefined) {
    wrapper.style.display = "contents";
    return wrapper;
  }
  const layout = parent === null ? undefined : getComputedStyle(parent);
  if (!layout || !/flex|grid/.test(layout.display)) return wrapper;
  wrapper.style.display = "flex";
  if (like === parent) {
    for (const name of flexLayout) wrapper.style.setProperty(name, layout.getPropertyValue(name));
  }
  return wrapper;
}

/** What lays out a flex container's children, copied onto a group of them. */
export const flexLayout = [
  "flex-direction",
  "flex-wrap",
  "align-items",
  "align-content",
  "justify-content",
  "row-gap",
  "column-gap",
] as const;

/** An element's tag and classes, as `button.btn.btn-sm`. */
export function describe(element: Element): string {
  return [element.localName, ...Array.from(element.classList)].join(".");
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const order = [...items];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const [a, b] = [order[i], order[j]];
    if (a === undefined || b === undefined) continue;
    [order[i], order[j]] = [b, a];
  }
  return order;
}
