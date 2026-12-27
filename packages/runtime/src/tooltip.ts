// A tooltip step: a small box with an arrow, drawn beside the element the
// step points at, and kept there whatever the page does.
import type { TooltipStep } from "@odux/flow-schema";
import { bubble } from "./bubble.ts";
import type { Controls } from "./controls.ts";
import { boxOf, followStep, type StepOptions } from "./follow.ts";
import type { Host } from "./host.ts";
import { lookOf, type Themed } from "./theme.ts";

/** A tooltip on the page. */
export interface Tooltip {
  /**
   * Takes the tooltip off the page and stops looking for its element,
   * leaving nothing running. Safe to call more than once.
   */
  remove(): void;
}

/** What a tooltip takes on top of what following its element takes (follow.ts). */
export interface TooltipOptions extends StepOptions, Themed {
  /** The buttons it holds for the user to move the guide with. None when left out. */
  readonly controls?: Controls;
  /**
   * Whether it takes keyboard focus when it is first drawn. For a step the
   * user reached with a button of the step before it: that button went with
   * its step, and focus would be left on nothing.
   */
  readonly focus?: boolean;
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
 *
 * With buttons in it, a tooltip is a dialog the page stays usable beside: a
 * screen reader hears it by its title, or by its body where it has none, and
 * Escape ends the guide while keyboard focus is inside it. It takes focus
 * only where it is asked to. A step that shows as a page loads, or after a
 * click on the page, leaves focus where the user has it.
 */
export function showTooltip(host: Host, step: TooltipStep, options: TooltipOptions = {}): Tooltip {
  const page = host.element.ownerDocument;
  const view = page.defaultView;
  // A document with no window draws nothing.
  if (!view) return { remove: () => undefined };

  const { controls } = options;
  const drawn = bubble(host, "tooltip", step, step.placement, controls, lookOf(options.theme));
  if (controls) {
    const { title, body } = drawn.ids;
    drawn.element.setAttribute("role", "dialog");
    drawn.element.setAttribute("aria-labelledby", title ?? body);
    if (title !== undefined) drawn.element.setAttribute("aria-describedby", body);
    // Focusable from script, and no stop of its own for the Tab key.
    drawn.element.tabIndex = -1;
    drawn.element.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !controls.close) return;
      // The key was pressed in the tooltip, so it is the tooltip's alone.
      event.stopPropagation();
      controls.close.press();
    });
  }
  let focusDue = options.focus === true;
  const stop = followStep(
    page,
    view,
    step.target,
    options,
    (box) => {
      drawn.draw(box);
      if (focusDue && box) {
        focusDue = false;
        drawn.element.focus({ preventScroll: true });
      }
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
