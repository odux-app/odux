// A tooltip step: a small box with an arrow, drawn beside the element the
// step points at, and kept there whatever the page does.
import { anchor, type AnchorOptions, type Anchoring } from "@odux/engine-web";
import type { Placement, TooltipStep } from "@odux/flow-schema";
import { boxOf, everyFrame } from "./follow.ts";
import type { Host } from "./host.ts";
import { edge, place, type Placed } from "./place.ts";
import { adopt } from "./sheet.ts";
import { tokens } from "./tokens.ts";

/** A tooltip on the page. */
export interface Tooltip {
  /**
   * Takes the tooltip off the page and stops looking for its element,
   * leaving nothing running. Safe to call more than once.
   */
  remove(): void;
}

/** The widest a tooltip gets, in pixels: about 40 characters a line. */
const widest = 320;

/** The side of the square the arrow is cut from, and the width of the tooltip's border, in pixels. */
const arrowSize = 10;
const border = 1;

/**
 * The turn that points the arrow's corner away from the tooltip, by the side
 * of the element the tooltip is on. The arrow is a square with two of its
 * borders drawn, the ones that meet at its top left corner.
 */
const turn: Readonly<Record<Placement, number>> = { bottom: 45, left: 135, top: 225, right: 315 };

/**
 * Every length is in pixels, not rem: the page's root font size is the
 * page's, 10px on one that sets 62.5%, and a guide looks the same on all of
 * them. The tooltip is as wide as its words up to its widest, and a word
 * longer than that, such as an address, is broken rather than let out of
 * the box.
 *
 * The arrow's other half lies over the tooltip's border, in the tooltip's
 * own colour, so the two outlines join.
 */
const styles = `.tooltip {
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
.title {
  font-weight: 600;
}
.title + .body {
  margin-top: 4px;
  color: var(--odux-ink-muted);
}
.arrow {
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
.arrow[hidden] {
  display: none;
}`;

/**
 * Shows a tooltip step in the host: finds the step's element, draws the
 * tooltip beside it, and keeps it there until `remove` is called.
 *
 * It follows what `anchor` reports. While the step is resolved the tooltip
 * shows beside the element it resolved to, and moves when that becomes
 * another element, as when a framework replaces the node. While the engine
 * abstains nothing is drawn: no tooltip is better than one beside the wrong
 * element. `options` are `anchor`'s own.
 *
 * Between two reports it follows the element itself, reading where it is
 * before every paint (follow.ts), and takes the tooltip away for as long as
 * the element has no box. The engine re-resolves within a time budget, so on
 * a busy page it can report a removed element some frames after it went, and
 * the tooltip is never left pointing at where it was.
 *
 * The first time the step finds its element, the element is scrolled into
 * view, to the middle of the window so the tooltip has room on any side, and
 * not at all if all of it already shows. Only the first time: once the user
 * has seen where the step is, scrolling away is theirs to do, and an element
 * a framework re-renders doesn't pull them back.
 *
 * The title and the body are set as text, never as HTML, so a flow can't put
 * markup into a customer's page.
 *
 * Under a strict Content Security Policy the tooltip is moved by setting
 * properties of its `style` object. The policy refuses a `style` attribute
 * in markup or set with `setAttribute`, and doesn't refuse this.
 */
export function showTooltip(host: Host, step: TooltipStep, options?: AnchorOptions): Tooltip {
  const page = host.element.ownerDocument;
  const view = page.defaultView;
  // A document with no window draws nothing.
  if (!view) return { remove: () => undefined };

  adopt(host.root, tokens);
  adopt(host.root, styles);
  const tooltip = page.createElement("div");
  tooltip.className = "tooltip";
  if (step.title !== undefined) tooltip.append(part(page, "title", step.title));
  const arrow = part(page, "arrow");
  tooltip.append(part(page, "body", step.body), arrow);

  let element: Element | undefined;
  let found = false;
  let drawn: Placed | undefined;
  let limit = widest;
  let stopFrames: (() => void) | undefined;

  const draw = (): void => {
    const box = element && boxOf(element, page);
    if (!box) {
      tooltip.remove();
      return;
    }
    if (!tooltip.isConnected) {
      host.root.append(tooltip);
      drawn = undefined;
    }
    // The viewport without its scrollbars. In quirks mode that is the
    // body's box, and the root element's is the whole page.
    const scroller = page.scrollingElement ?? page.documentElement;
    const viewport = { width: scroller.clientWidth, height: scroller.clientHeight };
    const most = Math.min(widest, viewport.width - 2 * edge);
    if (most !== limit) {
      limit = most;
      tooltip.style.maxWidth = `${String(most)}px`;
    }
    // Its size to the fraction of a pixel that text gives it, which
    // offsetWidth would round.
    const { width, height } = tooltip.getBoundingClientRect();
    const size = { width, height };
    const placed = place(box, size, viewport, step.placement);
    // The host is at the viewport's corner, unless the page made its body
    // the box fixed elements are placed in, with a transform or a filter.
    const corner = host.element.getBoundingClientRect();
    const at = {
      ...placed,
      left: Math.round(placed.left - corner.left),
      top: Math.round(placed.top - corner.top),
    };
    if (drawn && same(drawn, at)) return;
    drawn = at;
    tooltip.style.transform = `translate(${String(at.left)}px, ${String(at.top)}px)`;
    tooltip.dataset.side = at.side;
    arrow.hidden = at.arrow === undefined;
    if (at.arrow !== undefined) {
      arrow.style.transform = `translate(${arrowAt(at.side, at.arrow, size)}) rotate(${String(turn[at.side])}deg)`;
    }
  };

  const follow = (outcome: Anchoring["outcome"]): void => {
    element = outcome.status === "resolved" ? outcome.match.candidate.handle : undefined;
    if (element && !found) {
      found = true;
      bringIntoView(element, page);
    }
    draw();
    if (!element) {
      stopFrames?.();
      stopFrames = undefined;
    } else {
      stopFrames ??= everyFrame(view, draw);
    }
  };

  const anchoring = anchor(step.target, page, follow, options);
  follow(anchoring.outcome);
  return {
    remove() {
      anchoring.stop();
      stopFrames?.();
      stopFrames = undefined;
      tooltip.remove();
    },
  };
}

/** A part of the tooltip, with its text set as text. */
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
 * tooltip's border, `along` pixels down the edge that faces the element. It
 * is placed from the corner of the tooltip's padding, inside the border.
 */
function arrowAt(
  side: Placement,
  along: number,
  tooltip: { width: number; height: number },
): string {
  const half = arrowSize / 2;
  const onEdge = -border / 2 - half;
  const down = along - border - half;
  const [x, y] =
    side === "bottom"
      ? [down, onEdge]
      : side === "top"
        ? [down, tooltip.height - border + onEdge]
        : side === "right"
          ? [onEdge, down]
          : [tooltip.width - border + onEdge, down];
  return `${String(x)}px, ${String(y)}px`;
}

/**
 * Scrolls the element into view unless all of it already shows.
 *
 * Asking for the nearest position scrolls nothing where the element is in
 * full view, in the window and in every scrolling box around it. So it is
 * asked for first, and only where that moved the element is it taken to the
 * middle: at the nearest position it sits against the window's edge, with no
 * room for its tooltip on that side. Both scrolls are instant and happen
 * before a paint, so the user sees one.
 */
function bringIntoView(element: Element, page: Document): void {
  const corner = () => {
    const box = boxOf(element, page);
    return box && `${String(box.left)},${String(box.top)}`;
  };
  const before = corner();
  element.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
  if (corner() !== before) {
    element.scrollIntoView({ behavior: "instant", block: "center", inline: "center" });
  }
}
