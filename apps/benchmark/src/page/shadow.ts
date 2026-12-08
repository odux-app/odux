import type { ShadowHow } from "../results.ts";
import { everyElement, fromAnotherOrigin, parentOrHost, stepElement } from "./dom.ts";
import { hostTag, looksOf, sameLooks, settled } from "./looks.ts";
import {
  ancestorAt,
  canWrap,
  copiesOf,
  describe,
  flexLayout,
  isBound,
  phrasingOnly,
  rowsOf,
  sameRows,
  takesWrapper,
  type Made,
  type Refused,
  type TwinRow,
  type Wrapped,
} from "./wrap.ts";

// Teams move parts of an app into web components: a design system rebuilt
// in Lit or Stencil, a widget shared between apps, a header a platform team
// ships to every product. A web component draws its insides in its shadow
// root. `document.querySelector` and XPath stop at a shadow root, so every
// selector recorded before the move finds nothing inside it, and so do
// Selenium IDE's and Cypress's locators. Playwright's CSS and role locators
// go into open shadow roots, and so does the engine's candidate walk
// (candidates.ts in engine-web), so both should still find the step.

/**
 * Moves the step's element, an ancestor of it, or it and its siblings, into
 * an open shadow root on a new element, as a team does that makes that part
 * of the page a web component. `every` moves each element like the step's
 * as well, each into a shadow root of its own, as a template drawn on every
 * row becomes a component on every row.
 *
 * The host is an `app-part` that draws no box of its own (`display:
 * contents`), so what it holds is laid out as it was, or, where that
 * changed how the page looks, one that draws a box as wrapStep's wrapper
 * does. Its shadow root adopts a copy of every style rule of the document
 * or shadow root the part sat in, as a component built with the page's
 * stylesheet does, so the part looks as it did. Rules a page's stylesheet
 * writes for shadow roots, `:host` and `::slotted`, are left out of the
 * copy: they never applied to the page, and Tailwind's preflight writes
 * `:host` beside `html`. A rule that reaches the part from outside it, as
 * `.sidebar a` reaches a link, can't reach into a shadow root, and the
 * page is read before and after, as wrapStep reads it: a move that changed
 * how any element looks is taken back and not made.
 *
 * A reference by id doesn't cross a shadow root, for the browser either,
 * and nor does a `<label>` round a field. A move that would leave a label
 * or an `aria-labelledby` on one side and the element it names on the
 * other is taken back too: that element would lose its name, which is a
 * relabel as well, and a team that made the part a component would have
 * moved the label with it, since its users would hear no name. Other
 * references, such as `aria-describedby` and `aria-controls`, are left to
 * break, as real components break them: they name nothing, and nothing
 * that looks for an element reads them. Flowbite's table points every
 * row's checkbox at the first row's with `aria-describedby`.
 *
 * An ancestor is the nearest one, from the element's parent up, that can
 * be moved this way, since a component holds a part of the page that a
 * stylesheet styles together: MUI's theme styles a side-menu item from its
 * list's class, so the item can't be a component on its own, and the list
 * can. A part holding an iframe isn't moved, since moving an iframe loads
 * its page again.
 *
 * Made to one step alone, a move is taken back where it changed the row of
 * a step that had twins, read through shadow hosts as the engine reads it
 * (`twinRows`): a template changes every row, so the same move on every
 * row is made instead.
 */
export async function moveIntoShadow(
  step: string,
  how: ShadowHow,
  every: boolean,
  twinRows: readonly TwinRow[] = [],
): Promise<Wrapped | Refused> {
  const element = stepElement(step);
  const copies = every ? copiesOf(element) : [element];
  if (copies.length < (every ? 2 : 1)) return { refused: "nowhere" };
  const rows = every ? undefined : rowsOf(twinRows, throughHosts);
  const before = await looksOf();
  const named = referencesOf();

  const refusal = async (): Promise<Refused["refused"] | undefined> => {
    if (rows !== undefined && !sameRows(rows, throughHosts)) return "rows";
    if (!sameReferences(named, referencesOf())) return "references";
    return sameLooks(before, await looksOf()) ? undefined : "looks";
  };
  const kept = async (made: Made | undefined): Promise<Wrapped | Refused> => {
    if (made === undefined) return { refused: "nowhere" };
    await settled();
    const refused = await refusal();
    if (refused === undefined) return made.wrapped;
    made.undo();
    return { refused };
  };
  // A host that draws no box first, then one that does where that changed
  // how the page looks.
  const either = async (make: (box: boolean) => Made | undefined) => {
    const made = await kept(make(false));
    return "refused" in made && made.refused === "looks" ? kept(make(true)) : made;
  };
  if (how === "element") return either((box) => hostEach(copies, 0, box));
  if (how === "siblings") return either((box) => hostChildren(copies, box));
  let refused: Refused = { refused: "nowhere" };
  for (let depth = 1; ancestorAt(element, depth); depth++) {
    const made = await either((box) => hostEach(copies, depth, box));
    if (!("refused" in made)) return made;
    // What held back a depth that could be moved says more than one that couldn't.
    if (made.refused !== "nowhere") refused = made;
  }
  return refused;
}

/**
 * Moves each element's ancestor `depth` levels up, the element itself at
 * 0, into a shadow root on a new host in its place, once each: copies that
 * share the ancestor get one host. Undefined where any of them can't be
 * moved, or where one ancestor holds another.
 */
function hostEach(copies: readonly Element[], depth: number, box: boolean): Made | undefined {
  const targets = new Set<Element>();
  for (const copy of copies) {
    const target = ancestorAt(copy, depth);
    if (!target || !canWrap(target) || holdsFrame(target)) return undefined;
    targets.add(target);
  }
  const all = Array.from(targets);
  if (all.some((target) => all.some((other) => other !== target && target.contains(other)))) {
    return undefined;
  }
  const [first] = all;
  if (!first) return undefined;
  const around = describe(first);
  const hosts: [Element, Element][] = [];
  for (const target of all) {
    const root = rootOf(target);
    const host = hostIn(target.parentElement, box ? target : undefined);
    target.replaceWith(host);
    shadowOn(host, root).append(target);
    hosts.push([host, target]);
  }
  return {
    wrapped: { depth, wrappers: all.length, around, box },
    undo: () => {
      for (const [host, target] of hosts) host.replaceWith(target);
    },
  };
}

/**
 * Moves each element and its siblings, every child of its parent, into a
 * shadow root on a new host inside the parent: a toolbar's buttons made a
 * component inside the toolbar, or a cell's contents one inside the cell.
 * Undefined where the element has no sibling element, since that is the
 * element moved alone, or where its parent can't take a host.
 */
function hostChildren(copies: readonly Element[], box: boolean): Made | undefined {
  const parents = new Set<Element>();
  for (const copy of copies) {
    const parent = copy.parentElement;
    if (!parent || !takesWrapper(parent) || isBound(copy) || holdsFrame(parent)) return undefined;
    if (copy.previousElementSibling === null && copy.nextElementSibling === null) return undefined;
    parents.add(parent);
  }
  const [first] = parents;
  if (!first) return undefined;
  const around = `${describe(first)}'s children`;
  const hosts: [Element, ShadowRoot][] = [];
  for (const parent of parents) {
    const root = rootOf(parent);
    const host = hostIn(parent, box ? parent : undefined);
    const shadow = shadowOn(host, root);
    shadow.append(...Array.from(parent.childNodes));
    parent.append(host);
    hosts.push([parent, shadow]);
  }
  return {
    wrapped: { depth: 1, wrappers: parents.size, around, box },
    undo: () => {
      for (const [parent, shadow] of hosts)
        parent.replaceChildren(...Array.from(shadow.childNodes));
    },
  };
}

/** The element `depth` levels above another, through shadow hosts, as the engine reads a row. */
function throughHosts(element: Element, depth: number): Element | undefined {
  let node: Element | null = element;
  for (let level = 0; level < depth && node; level++) node = parentOrHost(node);
  return node ?? undefined;
}

/** Whether the element is or holds a frame, whose page moving it would load again. */
function holdsFrame(element: Element): boolean {
  return element.matches(frames) || element.querySelector(frames) !== null;
}

const frames = "iframe, frame, object, embed";

/** The document or shadow root the element is in. */
function rootOf(element: Element): Document | ShadowRoot {
  return element.getRootNode() as Document | ShadowRoot;
}

/**
 * A new host to go inside `parent`, in its document: an `app-part`, as a
 * team names its components. With nothing given to draw a box like, it
 * draws none (`display: contents`). Given the element it goes round, or
 * the parent for a host of all its children, it draws a box as wrapStep's
 * wrapper does: a flex container in a flex or grid container, laying out
 * the parent's children as the parent did, and otherwise inline round an
 * element laid out inline and a block round a block. A custom element is
 * inline unless it says otherwise, so a host always says.
 */
function hostIn(parent: Element | null, like?: Element): HTMLElement {
  const owner = parent?.ownerDocument ?? document;
  defineHost(owner);
  const host = owner.createElement(hostTag);
  if (like === undefined) {
    host.style.display = "contents";
    return host;
  }
  const layout = parent === null ? undefined : getComputedStyle(parent);
  if (layout && /flex|grid/.test(layout.display)) {
    host.style.display = "flex";
    if (like === parent) {
      for (const name of flexLayout) host.style.setProperty(name, layout.getPropertyValue(name));
    }
    return host;
  }
  const phrasing = parent !== null && phrasingOnly.has(parent.localName);
  const inline =
    phrasing || (like !== parent && getComputedStyle(like).display.startsWith("inline"));
  host.style.display = inline ? "inline" : "block";
  return host;
}

/** Defines the host in the document's window, as a component library defines its elements. */
function defineHost(owner: Document): void {
  const view = owner.defaultView;
  if (!view || view.customElements.get(hostTag)) return;
  view.customElements.define(hostTag, class extends view.HTMLElement {});
}

/** Attaches an open shadow root to the host, with the styles of the root the part sat in. */
function shadowOn(host: Element, root: Document | ShadowRoot): ShadowRoot {
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = stylesOf(root);
  return shadow;
}

/** Each root's styles, copied once, so every host in it adopts the same sheet, as a component's do. */
const copiedStyles = new WeakMap<Document | ShadowRoot, CSSStyleSheet[]>();

/**
 * A copy of every style rule the root's stylesheets hold, each `@import`
 * written out in its place, with the rules written for shadow roots left
 * out, followed by the sheets the root adopted.
 */
function stylesOf(root: Document | ShadowRoot): CSSStyleSheet[] {
  const copied = copiedStyles.get(root);
  if (copied) return copied;
  const owner = root.nodeType === 9 ? (root as Document) : root.ownerDocument;
  const view = owner?.defaultView;
  if (!view)
    throw new Error("A shadow root's styles can't be copied out of a document with no window.");
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(Array.from(root.styleSheets, textOf).join("\n"));
  dropShadowRules(sheet);
  const sheets = [sheet, ...root.adoptedStyleSheets];
  copiedStyles.set(root, sheets);
  return sheets;
}

/**
 * A stylesheet's rules as text, an `@import` written out as the rules of
 * the sheet it imports, in a `@media` rule where the sheet applies only to
 * some media. A sheet built from text can't import another. A sheet from
 * another origin is left out: a component made of the app's markup takes
 * none of a product's styles.
 */
function textOf(sheet: CSSStyleSheet): string {
  if (sheet.disabled || fromAnotherOrigin(sheet)) return "";
  const rules = Array.from(sheet.cssRules, (rule) => {
    const imported = "styleSheet" in rule ? (rule as CSSImportRule).styleSheet : null;
    return imported ? textOf(imported) : rule.cssText;
  }).join("\n");
  const media = sheet.media.mediaText;
  return media === "" || media === "all" ? rules : `@media ${media} {\n${rules}\n}`;
}

/** Deletes every rule that selects a shadow root's host or slotted content, at any depth. */
function dropShadowRules(group: CSSStyleSheet | CSSGroupingRule): void {
  for (let i = group.cssRules.length - 1; i >= 0; i--) {
    const rule = group.cssRules[i];
    if (!rule) continue;
    if ("selectorText" in rule && /:host|::slotted/.test(String(rule.selectorText))) {
      group.deleteRule(i);
    } else if ("deleteRule" in rule) {
      dropShadowRules(rule as CSSGroupingRule);
    }
  }
}

/**
 * The attributes that give an element its name by another's id: a label's
 * `for`, and `aria-labelledby`. Neither reaches across a shadow root.
 */
const nameReferences = ["for", "aria-labelledby"] as const;

/** Each element that names a field or takes its name from others, with the elements they are now. */
type References = Map<Element, readonly (Element | null)[]>;

/** What every element on the page takes its name from by id, and every field's labels, as they are now. */
function referencesOf(): References {
  const references: References = new Map();
  for (const element of everyElement()) {
    const named: (Element | null)[] = [];
    for (const name of nameReferences) {
      for (const id of element.getAttribute(name)?.split(/\s+/) ?? []) {
        if (id !== "") named.push(rootOf(element).getElementById(id));
      }
    }
    const { labels } = element as Partial<Pick<HTMLInputElement, "labels">>;
    if (labels) named.push(...Array.from(labels));
    if (named.length > 0) references.set(element, named);
  }
  return references;
}

/** Whether every element names the same elements it did, and every field has the same labels. */
function sameReferences(before: References, after: References): boolean {
  for (const [element, named] of before) {
    const now = after.get(element) ?? [];
    if (now.length !== named.length || named.some((each, i) => now[i] !== each)) return false;
  }
  return true;
}
