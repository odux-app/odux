// odux's own element on the page it guides. The runtime adds it and draws
// every guide in its shadow root, and the engine leaves it out of the page.

/**
 * The tag of odux's host: a name of its own, so the host is found by it, and
 * whoever reads the page's DOM sees whose element it is. The hyphen is what
 * lets an element the browser doesn't know hold a shadow root.
 */
export const hostTag = "odux-root";

/**
 * Whether the element is odux's host. It and everything in its shadow root
 * are no part of the customer's page:
 * - Nothing in it is a candidate. A tooltip's own "Next" button, drawn beside
 *   a wizard's "Next", would otherwise be its twin: the step would lose its
 *   lead and show flagged, or be pointed at the guide itself.
 * - Nothing in it is watched. A tooltip moves with its element on every
 *   scroll, and each move would otherwise be a change to look into, and for a
 *   step that abstains another walk of the whole page.
 * - An id used in it doesn't stop the same id on the page from identifying
 *   its element at capture.
 */
export function isOwnHost(element: Element): boolean {
  return element.localName === hostTag;
}
