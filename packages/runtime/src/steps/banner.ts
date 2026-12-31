// A banner step: a bar along the top or the bottom of the window, over the
// page, with no element to point at.
import type { BannerEdge, BannerStep } from "@odux/flow-schema";
import { closeButton, nextButton, type Controls } from "../ui/controls.ts";
import type { Host } from "../ui/host.ts";
import { adopt } from "../ui/sheet.ts";
import { dress, type Themed } from "../ui/theme.ts";
import { tokens } from "../ui/tokens.ts";

/** A banner on the page. */
export interface Banner {
  /** Takes the banner off the page. Safe to call more than once. */
  remove(): void;
}

export interface BannerOptions extends Themed {
  /** The buttons it holds for the user to move the guide with. None when left out. */
  readonly controls?: Controls;
  /**
   * Whether it takes keyboard focus when it is drawn. For a step the user
   * reached with a button of the step before it.
   */
  readonly focus?: boolean;
}

/**
 * The bars along one edge of the window share a box fixed to that edge, so
 * two banners lie one after the other and neither covers the other. The
 * first is at the window's edge, top or bottom.
 *
 * A banner is on the design system's tinted ground, which is for
 * highlights, so that it reads as a message and not as a part of the app's
 * own header. Its words are the small size, as a bubble's are, and every
 * length is in pixels for the reason a bubble's are (bubble.ts). A title
 * and the body run on as one sentence, and wrap where the window is narrow:
 * the buttons then stay at the end of the first line.
 *
 * The cross's own rule here names the box as well as the bar: it has to win
 * over the one the cross shares with a bubble's (controls.ts), whichever of
 * the two sheets the root adopted first.
 */
const styles = `.banners {
  position: fixed;
  top: 0;
  inset-inline: 0;
  display: flex;
  flex-direction: column;
}
.banners.bottom {
  top: auto;
  bottom: 0;
  flex-direction: column-reverse;
}
.banner {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  box-sizing: border-box;
  padding: 10px 16px;
  border: 0 solid var(--odux-border);
  border-bottom-width: 1px;
  background: var(--odux-accent-soft);
  color: var(--odux-ink);
  font: 400 14px/20px var(--odux-font-sans);
  box-shadow: var(--odux-shadow-md);
}
.banners.bottom > .banner {
  border-bottom-width: 0;
  border-top-width: 1px;
}
.banner:focus {
  outline: none;
}
.banner > .words {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  padding: 4px 0;
  overflow-wrap: anywhere;
}
.banner .title {
  font-weight: 600;
}
.banner > .actions {
  flex: none;
}
.banners > .banner > .close {
  position: relative;
  flex: none;
  margin: 2px 0;
}`;

/**
 * The box along one edge of the window that the bars there share, made
 * where the root has none yet. A checklist's corner is docked in the bottom
 * one, above its bars (checklist.ts).
 */
export function edgeBox(host: Host, edge: BannerEdge): Element {
  adopt(host.root, styles);
  return (
    host.root.querySelector(`.banners.${edge}`) ??
    host.root.appendChild(
      Object.assign(host.element.ownerDocument.createElement("div"), {
        className: `banners ${edge}`,
      }),
    )
  );
}

/** Takes an edge's box away once it holds nothing, so that nothing of odux's is left on the page. */
export function leaveBox(box: Element): void {
  if (box.childElementCount === 0) box.remove();
}

/** How many banners this script has made, so that each one's title and body have ids of their own. */
let made = 0;

/**
 * Shows a banner step in the host, along the edge of the window its step
 * names, until `remove` is called.
 *
 * It lies over the page and moves none of the page's content. A bar that
 * pushed the page down would have to write a style on the customer's own
 * `<body>`, and would break the many apps whose header is fixed or whose
 * layout fills the window's height. The cost: it covers what the page has
 * at that edge until it is closed, which at the top of most apps is their
 * header. So the step says which edge, and an app whose header matters
 * takes the bottom.
 *
 * It takes neither the page nor keyboard focus from the user: the page
 * stays usable under it, and a banner that shows as a page loads leaves
 * focus where it is. A screen reader finds it as a region of the page,
 * named by its title, or by its body where it has none. Its buttons are in
 * the page's Tab order, and Escape closes it while keyboard focus is in it.
 *
 * The title and the body are set as text, never as HTML, so a flow can't put
 * markup into a customer's page.
 */
export function showBanner(host: Host, step: BannerStep, options: BannerOptions = {}): Banner {
  const page = host.element.ownerDocument;
  // A document with no window draws nothing.
  if (!page.defaultView) return { remove: () => undefined };

  adopt(host.root, tokens);
  adopt(host.root, styles);
  made += 1;
  const named = `odux-banner-${String(made)}`;
  const { controls = {} } = options;

  const element = page.createElement("div");
  element.className = "banner";
  dress(host.root, element, options.theme);
  element.setAttribute("role", "region");
  // Focusable from script, and no stop of its own for the Tab key.
  element.tabIndex = -1;
  const words = page.createElement("p");
  words.className = "words";
  const body = page.createElement("span");
  body.className = "body";
  body.id = `${named}-body`;
  body.textContent = step.body;
  if (step.title === undefined) {
    // With no title, its body is all there is to name it by.
    element.setAttribute("aria-labelledby", body.id);
    words.append(body);
  } else {
    const title = page.createElement("strong");
    title.className = "title";
    title.id = `${named}-title`;
    title.textContent = step.title;
    element.setAttribute("aria-labelledby", title.id);
    element.setAttribute("aria-describedby", body.id);
    words.append(title, " ", body);
  }
  element.append(words);
  if (controls.next) element.append(nextButton(host, controls.next));
  if (controls.close) element.append(closeButton(host, controls.close));
  element.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !controls.close) return;
    // The key was pressed in the banner, so it is the banner's alone.
    event.stopPropagation();
    controls.close.press();
  });

  const row = edgeBox(host, step.edge ?? "top");
  row.append(element);
  if (options.focus === true) element.focus({ preventScroll: true });

  return {
    remove() {
      element.remove();
      leaveBox(row);
    },
  };
}
