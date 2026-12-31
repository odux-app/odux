// A small box of words with an arrow, drawn beside a box on the page and
// kept inside the window. A tooltip step is one beside its element, and a
// beacon opens one beside itself.
import type { Placement } from "@odux/flow-schema";
import { closeButton, nextButton, type Controls } from "../ui/controls.ts";
import type { Host } from "../ui/host.ts";
import { edge, place, type Box, type Placed } from "../ui/place.ts";
import { adopt } from "../ui/sheet.ts";
import { dress } from "../ui/theme.ts";
import { tokens } from "../ui/tokens.ts";

/** A bubble in the host. */
export interface Bubble {
  /** The box itself. */
  readonly element: HTMLElement;
  /** The ids of its title, where it has one, and of its body, for whatever names the box by them. */
  readonly ids: { readonly title: string | undefined; readonly body: string };
  /**
   * Draws the bubble beside this box of the viewport, or takes it off the
   * page where there is none.
   */
  draw(beside: Box | undefined): void;
}

/** The widest a bubble gets, in pixels: about 40 characters a line. */
const widest = 320;

/** The side of the square the arrow is cut from, and the width of the bubble's border, in pixels. */
const arrowSize = 10;
const border = 1;

/**
 * The turn that points the arrow's corner away from the bubble, by the side
 * of the box the bubble is on. The arrow is a square with two of its
 * borders drawn, the ones that meet at its top left corner.
 */
const turn: Readonly<Record<Placement, number>> = { bottom: 45, left: 135, top: 225, right: 315 };

/**
 * Every length is in pixels, not rem: the page's root font size is the
 * page's, 10px on one that sets 62.5%, and a guide looks the same on all of
 * them. The bubble is as wide as its words up to its widest, and a word
 * longer than that, such as an address, is broken rather than let out of
 * the box.
 *
 * The arrow's other half lies over the bubble's border, in the bubble's own
 * colour, so the two outlines join.
 */
const styles = `.bubble {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  width: max-content;
  max-width: ${String(widest)}px;
  padding: 12px 16px;
  border: ${String(border)}px solid var(--odux-border);
  border-radius: var(--odux-radius-sm);
  background: var(--odux-bg);
  box-shadow: var(--odux-shadow-md);
  color: var(--odux-ink);
  font: 400 14px/20px var(--odux-font-sans);
  overflow-wrap: anywhere;
}
.bubble:focus {
  outline: none;
}
.bubble:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}
.bubble > .title {
  font-weight: 600;
}
.bubble > .title + .body {
  margin-top: 4px;
  color: var(--odux-ink-muted);
}
.bubble > .arrow {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  width: ${String(arrowSize)}px;
  height: ${String(arrowSize)}px;
  border: inherit;
  border-right-color: transparent;
  border-bottom-color: transparent;
  background: var(--odux-bg);
  background-clip: padding-box;
}
.bubble > .arrow[hidden] {
  display: none;
}`;

/** How many bubbles this script has made, so that each one's title and body have ids of their own. */
let made = 0;

/**
 * Makes a bubble with a step's words in it, drawn in the host once `draw` is
 * given a box. `kind` names what it is, as a class of its own: a tooltip, a
 * beacon's hint.
 *
 * It goes on the side asked for, or on another where that one has no room
 * (place.ts), and stays inside the window.
 *
 * The title and the body are set as text, never as HTML, so a flow can't put
 * markup into a customer's page.
 *
 * Given `controls`, it holds their buttons (controls.ts): the one that moves
 * the guide on in a row under the words, and the cross that ends it in the
 * corner, where the first line of the words leaves it room.
 *
 * Under a strict Content Security Policy the bubble is moved by setting
 * properties of its `style` object. The policy refuses a `style` attribute
 * in markup or set with `setAttribute`, and doesn't refuse this.
 *
 * Given a `theme`, it is drawn in that in place of odux's own (theme.ts).
 */
export function bubble(
  host: Host,
  kind: string,
  words: { title?: string | undefined; body: string },
  placement?: Placement,
  controls: Controls = {},
  theme?: unknown,
): Bubble {
  const page = host.element.ownerDocument;
  adopt(host.root, tokens);
  adopt(host.root, styles);
  made += 1;
  const named = `odux-bubble-${String(made)}`;
  const element = page.createElement("div");
  element.className = `bubble ${kind}`;
  dress(host.root, element, theme);
  const title = words.title === undefined ? undefined : part(page, "title", words.title);
  if (title) {
    title.id = `${named}-title`;
    element.append(title);
  }
  const body = part(page, "body", words.body);
  body.id = `${named}-body`;
  element.append(body);
  if (controls.next) element.append(nextButton(host, controls.next));
  if (controls.close) {
    element.classList.add("closable");
    element.append(closeButton(host, controls.close));
  }
  const arrow = part(page, "arrow");
  element.append(arrow);

  let drawn: Placed | undefined;
  let limit = widest;

  return {
    element,
    ids: { title: title?.id, body: body.id },
    draw(beside) {
      if (!beside) {
        element.remove();
        return;
      }
      if (!element.isConnected) {
        host.root.append(element);
        drawn = undefined;
      }
      // The viewport without its scrollbars. In quirks mode that is the
      // body's box, and the root element's is the whole page.
      const scroller = page.scrollingElement ?? page.documentElement;
      const viewport = { width: scroller.clientWidth, height: scroller.clientHeight };
      const most = Math.min(widest, viewport.width - 2 * edge);
      if (most !== limit) {
        limit = most;
        element.style.maxWidth = `${String(most)}px`;
      }
      // Its size to the fraction of a pixel that text gives it, which
      // offsetWidth would round.
      const { width, height } = element.getBoundingClientRect();
      const size = { width, height };
      const placed = place(beside, size, viewport, placement);
      const corner = cornerOf(host);
      const at = {
        ...placed,
        left: Math.round(placed.left - corner.left),
        top: Math.round(placed.top - corner.top),
      };
      if (drawn && same(drawn, at)) return;
      drawn = at;
      element.style.transform = `translate(${String(at.left)}px, ${String(at.top)}px)`;
      element.dataset.side = at.side;
      arrow.hidden = at.arrow === undefined;
      if (at.arrow !== undefined) {
        arrow.style.transform = `translate(${arrowAt(at.side, at.arrow, size)}) rotate(${String(turn[at.side])}deg)`;
      }
    },
  };
}

/**
 * Where the host is in the viewport, which is where everything drawn in it
 * is placed from. That is the viewport's corner, unless the page made its
 * body the box fixed elements are placed in, with a transform or a filter.
 */
export function cornerOf(host: Host): { left: number; top: number } {
  const { left, top } = host.element.getBoundingClientRect();
  return { left, top };
}

/** A part of the bubble, with its text set as text. */
function part(page: Document, name: string, text?: string): HTMLElement {
  const element = page.createElement("div");
  element.className = name;
  if (text !== undefined) element.textContent = text;
  return element;
}

function same(one: Placed, other: Placed): boolean {
  return (
    one.side === other.side &&
    one.left === other.left &&
    one.top === other.top &&
    one.arrow === other.arrow
  );
}

/**
 * Where the arrow's square goes for its centre to sit on the middle of the
 * bubble's border, `along` pixels down the edge that faces the box it is
 * beside. It is placed from the corner of the bubble's padding, inside the
 * border.
 */
function arrowAt(side: Placement, along: number, size: { width: number; height: number }): string {
  const half = arrowSize / 2;
  const onEdge = -border / 2 - half;
  const down = along - border - half;
  const [x, y] =
    side === "bottom"
      ? [down, onEdge]
      : side === "top"
        ? [down, size.height - border + onEdge]
        : side === "right"
          ? [onEdge, down]
          : [size.width - border + onEdge, down];
  return `${String(x)}px, ${String(y)}px`;
}
