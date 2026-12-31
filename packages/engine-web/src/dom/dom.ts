// Small DOM helpers shared by the extractors.
//
// Elements can come from a same-origin iframe, whose HTMLInputElement is a
// different object from this window's, so `instanceof` would say no to a
// perfectly good <input>. Everything here checks tag names and node types
// instead, which hold across windows.

import { isOwnHost } from "./own-host.ts";

const htmlNamespace = "http://www.w3.org/1999/xhtml";

/** Whether `node` is the HTML element `tag`, narrowed to its type. Works across windows. */
export function is<Tag extends keyof HTMLElementTagNameMap>(
  node: Node | null | undefined,
  tag: Tag,
): node is HTMLElementTagNameMap[Tag] {
  return isElement(node) && node.localName === tag && isHtml(node);
}

export function isHtml(element: Element): boolean {
  return element.namespaceURI === htmlNamespace;
}

export function isElement(node: Node | null | undefined): node is Element {
  return node?.nodeType === 1;
}

export function isText(node: Node): node is Text {
  return node.nodeType === 3;
}

/** The computed style, from the element's own window. Undefined when it has none, as in a DOMParser document. */
export function styleOf(element: Element): CSSStyleDeclaration | undefined {
  return element.ownerDocument.defaultView?.getComputedStyle(element);
}

/**
 * Whether the element has a box someone could be pointed at. Not for
 * display: none or anything inside it, a closed <details> or <dialog>, or
 * visibility: hidden. Not for display: contents either, though its children
 * render.
 */
export function renders(element: Element): boolean {
  // Safari added checkVisibility in 17.4. Before that, an element has client
  // rects only when it has a box.
  if (typeof element.checkVisibility !== "function") {
    return (
      element.getClientRects().length > 0 &&
      styleOf(element)?.visibility === "visible" &&
      !foldedAway(element)
    );
  }
  // visibilityProperty replaced checkVisibilityCSS in Chromium 121; older
  // versions read only the old name.
  return element.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
}

/**
 * Inside a closed <details> but not its summary. Browsers fold the content
 * away differently, some keeping its boxes, so client rects can't tell.
 */
function foldedAway(element: Element): boolean {
  const details = element.parentElement?.closest("details:not([open])");
  return !!details && !details.querySelector(":scope > summary")?.contains(element);
}

/**
 * An attribute's value with surrounding whitespace removed, or undefined when
 * that leaves nothing. aria-label=" " names nothing, so it counts as absent.
 */
export function attribute(element: Element, name: string): string | undefined {
  return element.getAttribute(name)?.trim() || undefined;
}

/**
 * The children as they render, which is what a screen reader reads: a shadow
 * host's shadow tree instead of its light children, and a slot's assigned
 * nodes, or its fallback content when nothing is assigned. A closed shadow
 * root can't be reached, so its host falls back to its light children.
 */
export function renderedChildren(element: Element): ArrayLike<Node> {
  if (is(element, "slot")) return element.assignedNodes({ flatten: true });
  return (element.shadowRoot ?? element).childNodes;
}

/**
 * The element this one renders inside: the slot it's assigned to, a shadow
 * root's host, or its parent element. Null at the top of a document. A slot
 * in a closed shadow root can't be seen, so a child slotted into one gets its
 * host, the element it sits in on the page.
 */
export function renderedParent(element: Element): Element | null {
  if (element.assignedSlot) return element.assignedSlot;
  const parent = element.parentNode;
  // A shadow root (11) renders in its host's place.
  if (parent?.nodeType === 11) return (parent as ShadowRoot).host;
  return isElement(parent) ? parent : null;
}

/**
 * The parent element, or a shadow root's host: the element whose subtree,
 * shadow roots included, holds this one. Null at the top of a document.
 */
export function parentOrHost(element: Element): Element | null {
  const parent = element.parentNode;
  // A shadow root (11) renders in its host's place.
  if (parent?.nodeType === 11) return (parent as ShadowRoot).host;
  return isElement(parent) ? parent : null;
}

/** The <iframe> the document is shown in, or null for a top-level or cross-origin parent. */
export function frameOf(document: Document): Element | null {
  return document.defaultView?.frameElement ?? null;
}

/**
 * The root and every open shadow root and same-origin iframe document inside
 * it. For a document, that's everywhere an element of the page can be: the
 * shadow root of odux's own host is left out.
 */
export function* roots(top: Document | ShadowRoot): Generator<Document | ShadowRoot> {
  const pending: (Document | ShadowRoot)[] = [top];
  for (let root = pending.pop(); root; root = pending.pop()) {
    yield root;
    for (const element of Array.from(root.querySelectorAll("*"))) {
      if (element.shadowRoot && !isOwnHost(element)) pending.push(element.shadowRoot);
      const inner = is(element, "iframe") ? element.contentDocument : null;
      if (inner) pending.push(inner);
    }
  }
}

/** The topmost document the page's scripts can reach: out of every same-origin iframe. */
export function topDocument(document: Document): Document {
  const frame = frameOf(document);
  return frame ? topDocument(frame.ownerDocument) : document;
}

/**
 * The element with this id in the same document or shadow root. ID
 * references don't cross shadow boundaries, for the browser either.
 */
export function elementById(from: Element, id: string): Element | null {
  const root = from.getRootNode();
  // A document (9) or shadow root (11). A detached element's root is an
  // element, which can't look ids up.
  return root.nodeType === 9 || root.nodeType === 11
    ? (root as Document | DocumentFragment).getElementById(id)
    : null;
}
