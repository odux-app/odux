import { marker } from "../results.ts";

/**
 * Every element on the page, inside open shadow roots and same-origin
 * iframes too, where the engine looks for candidates and where a mutation
 * may move a step's element.
 */
export function* everyElement(root: Document | ShadowRoot = document): Generator<Element> {
  for (const element of Array.from(root.querySelectorAll("*"))) {
    yield element;
    if (element.shadowRoot) yield* everyElement(element.shadowRoot);
    const inner = frameDocument(element);
    if (inner) yield* everyElement(inner);
  }
}

/**
 * Whether the element renders, as the engine's candidate provider decides
 * it: not display: none or inside it, not visibility: hidden. A step on an
 * element that doesn't render is a fixture mistake. No guide can point at
 * it, yet every baseline's selector still finds it and is graded right, as
 * the Bootstrap dashboard's search field showed: it is in the markup, but
 * Bootstrap's `.collapse` hides it at desktop widths.
 */
export function renders(element: Element): boolean {
  return element.checkVisibility({ visibilityProperty: true, checkVisibilityCSS: true });
}

/** The document and every open shadow root and same-origin iframe inside it. */
export function* roots(root: Document | ShadowRoot = document): Generator<Document | ShadowRoot> {
  yield root;
  for (const element of Array.from(root.querySelectorAll("*"))) {
    if (element.shadowRoot) yield* roots(element.shadowRoot);
    const inner = frameDocument(element);
    if (inner) yield* roots(inner);
  }
}

/**
 * Whether the stylesheet was loaded from another origin. The browser lets
 * no script read such a sheet's rules, and it isn't the app's: it is a real
 * product's, installed on the page for a run with it (src/products), so a
 * mutation that reads the app's styles leaves it out.
 */
export function fromAnotherOrigin({ href }: CSSStyleSheet): boolean {
  return href !== null && new URL(href, location.href).origin !== location.origin;
}

/**
 * The document a same-origin iframe shows, or null for any other element.
 * Told by its tag, since an iframe inside another iframe is no instance of
 * this window's HTMLIFrameElement.
 */
export function frameDocument(element: Element | null): Document | null {
  return element?.localName === "iframe" ? (element as HTMLIFrameElement).contentDocument : null;
}

/**
 * The parent element, or a shadow root's host, as the engine climbs a
 * page (`parentOrHost` in engine-web): a host is one level between the
 * elements in its shadow root and its own parent.
 */
export function parentOrHost(element: Element): Element | null {
  // Told by node type, since a node in an iframe is no instance of this
  // window's classes: an element (1), or a shadow root (11), which renders
  // in its host's place.
  const parent = element.parentNode;
  if (parent?.nodeType === 1) return parent as Element;
  return parent?.nodeType === 11 ? (parent as ShadowRoot).host : null;
}

/** The element marked as the step, wherever on the page it is. */
export function stepElement(step: string): Element {
  for (const element of everyElement()) {
    if (element.getAttribute(marker) === step) return element;
  }
  throw new Error(`No element is marked as step "${step}".`);
}
