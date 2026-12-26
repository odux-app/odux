// A tooltip step: a small box with an arrow, drawn beside the element the
// step points at, and kept there whatever the page does.
import type { AnchorOptions } from "@odux/engine-web";
import type { TooltipStep } from "@odux/flow-schema";
import { bubble } from "./bubble.ts";
import { boxOf, followStep } from "./follow.ts";
import type { Host } from "./host.ts";

/** A tooltip on the page. */
export interface Tooltip {
  /**
   * Takes the tooltip off the page and stops looking for its element,
   * leaving nothing running. Safe to call more than once.
   */
  remove(): void;
}

/**
 * Shows a tooltip step in the host: finds the step's element, draws the
 * tooltip beside it, and keeps it there until `remove` is called.
 *
 * It shows only while the engine is sure of the step's element, and beside
 * that element wherever the page moves it (follow.ts). What is drawn is a
 * bubble (bubble.ts), on the side the step asks for.
 *
 * The first time the step finds its element, the element is scrolled into
 * view, to the middle of the window so the tooltip has room on any side, and
 * not at all if all of it already shows. Only the first time: once the user
 * has seen where the step is, scrolling away is theirs to do, and an element
 * a framework re-renders doesn't pull them back.
 */
export function showTooltip(host: Host, step: TooltipStep, options?: AnchorOptions): Tooltip {
  const page = host.element.ownerDocument;
  const view = page.defaultView;
  // A document with no window draws nothing.
  if (!view) return { remove: () => undefined };

  const drawn = bubble(host, "tooltip", step, step.placement);
  const stop = followStep(
    page,
    view,
    step.target,
    options,
    (box) => {
      drawn.draw(box);
    },
    (element) => {
      bringIntoView(element, page);
    },
  );
  return {
    remove() {
      stop();
      drawn.draw(undefined);
    },
  };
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
