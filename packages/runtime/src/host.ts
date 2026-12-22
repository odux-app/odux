// The one element odux adds to a customer's page, and the Shadow DOM root
// inside it, where all of odux's UI is drawn. The page's CSS can't reach
// what is drawn there and odux's CSS can't reach the page, and nothing here
// needs more of a Content Security Policy than leave to run this script.

/**
 * The host's tag: a name of its own, so the host is found by it, and whoever
 * reads the page's DOM sees whose element it is. The hyphen is what lets an
 * element the browser doesn't know hold a shadow root.
 */
export const hostTag = "odux-root";

/**
 * The host's own styles, in its shadow root, where no selector of the page's
 * can change them.
 *
 * `all: initial` puts every property of the host back to its initial value:
 * what a page's rule for every element set on it, such as a margin, a border
 * or `visibility: hidden` on custom elements that aren't defined yet, and what
 * it would inherit from `<body>` and hand down to odux's UI, such as the
 * page's font, colour and line height. Two things `all` leaves alone still
 * come from the page: the text's direction, so a right-to-left page gets
 * right-to-left guides, and the page's custom properties, a few hundred of
 * them on a page built with a design system, which do nothing in here until
 * a rule of odux's reads one by name.
 *
 * Every declaration is `!important` because the page's rules come first
 * otherwise. Between two important declarations, one from inside a shadow
 * tree beats one from the page that holds it, so these win even over a page
 * rule that is itself `!important`.
 *
 * The host is fixed at the viewport's corner with no size, out of the page's
 * flow, so the page's layout doesn't move when it arrives, and it never
 * covers the page or takes a click. What is drawn inside it is placed against
 * the viewport, above the page's own layers.
 *
 * What a page does to its own `<body>` that changes everything shown inside
 * it, a transform, a filter or an opacity, changes odux's UI with the rest.
 */
const hostStyles = `:host {
  all: initial !important;
  position: fixed !important;
  top: 0 !important;
  left: 0 !important;
  width: 0 !important;
  height: 0 !important;
  z-index: 2147483647 !important;
}`;

/** The host on a page: where odux draws, and how to take it away. */
export interface Host {
  /** The element odux added to the page. */
  readonly element: HTMLElement;
  /** The shadow root inside it, where all of odux's UI is drawn. */
  readonly root: ShadowRoot;
  /** Takes the host off the page, with everything drawn in it, and stops waiting for a `<body>`. */
  unmount(): void;
}

/** The host of each document that has one, so that asking twice gives the same one. */
const hosts = new WeakMap<Document, Host>();

/**
 * Mounts odux's host on a page, or returns the one already there.
 *
 * The root is open, so that what reads a page from outside reads odux's UI
 * with it: an end-to-end test, an accessibility checker.
 *
 * The styles go in as a stylesheet made in script and adopted by the root.
 * A policy without `unsafe-inline` refuses a `<style>` element and a `style`
 * attribute, and doesn't refuse this. It needs Chrome 73, Edge 79, Safari 16.4
 * or Firefox 101.
 *
 * A script in the page's `<head>` runs before there is a `<body>`. The host
 * is then added as soon as the parser makes one.
 */
export function mountHost(document: Document): Host {
  const mounted = hosts.get(document);
  if (mounted) return mounted;

  const element = document.createElement(hostTag);
  const root = element.attachShadow({ mode: "open" });

  // A root adopts only a sheet made for its own document, so the sheet comes
  // from that document's window, which isn't this script's when the page is
  // in a frame. A document with no window draws nothing and needs no styles.
  const view = document.defaultView;
  if (view) {
    const sheet = new view.CSSStyleSheet();
    sheet.replaceSync(hostStyles);
    root.adoptedStyleSheets = [sheet];
  }

  const attach = (): boolean => {
    // Typed as always there, and null until the parser reaches `<body>`.
    const body: HTMLElement | null = document.body;
    if (!body) return false;
    body.append(element);
    return true;
  };
  let waiting: MutationObserver | undefined;
  if (!attach()) {
    waiting = new MutationObserver(() => {
      if (attach()) waiting?.disconnect();
    });
    // `<body>` is always a child of the document's root element.
    waiting.observe(document.documentElement, { childList: true });
  }

  const host: Host = {
    element,
    root,
    unmount() {
      waiting?.disconnect();
      element.remove();
      if (hosts.get(document) === host) hosts.delete(document);
    },
  };
  hosts.set(document, host);
  return host;
}
