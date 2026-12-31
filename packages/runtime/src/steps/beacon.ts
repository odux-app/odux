// A beacon step: a small pulsing marker on an element, which shows what it
// has to say when the user asks for it.
import type { BeaconStep } from "@odux/flow-schema";
import { bubble, cornerOf } from "./bubble.ts";
import type { Controls } from "../ui/controls.ts";
import { followStep, type StepOptions } from "../ui/follow.ts";
import type { Host } from "../ui/host.ts";
import { mark, type Box } from "../ui/place.ts";
import { adopt } from "../ui/sheet.ts";
import { dress, type Themed } from "../ui/theme.ts";
import { tokens } from "../ui/tokens.ts";

/** A beacon on the page. */
export interface Beacon {
  /**
   * Takes the beacon and its hint off the page and stops looking for its
   * element, leaving nothing running. Safe to call more than once.
   */
  remove(): void;
}

/** What a beacon takes on top of what following its element takes (follow.ts). */
export interface BeaconOptions extends StepOptions, Themed {
  /** The buttons its hint holds for the user to move the guide with. None when left out. */
  readonly controls?: Controls;
  /**
   * Whether its marker takes keyboard focus when it is first drawn. For a
   * step the user reached with a button of the step before it.
   */
  readonly focus?: boolean;
}

/**
 * The side of the square that takes the click, and the width of the dot
 * drawn in its middle, in pixels. The square is the smallest a pointer
 * target should be, and the dot small enough to sit on a button's corner
 * without covering its label.
 */
const target = 24;
const dot = 12;

/**
 * The dot has a rim in the page's own ground colour, so it shows on a dark
 * button as on a light one. The pulse is a second dot under it that grows
 * and fades, over and over, and takes no click.
 *
 * A user who asked their system for less motion gets a ring that stays
 * still. Once the beacon has been opened it has done its work, and the
 * pulse stops for good.
 */
const styles = `.beacon {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  width: ${String(target)}px;
  height: ${String(target)}px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--odux-radius-full);
  background: transparent;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}
.beacon:focus-visible {
  outline: 2px solid var(--odux-focus);
  outline-offset: 2px;
}
.beacon > .pulse,
.beacon > .dot {
  position: absolute;
  top: ${String((target - dot) / 2)}px;
  left: ${String((target - dot) / 2)}px;
  box-sizing: border-box;
  width: ${String(dot)}px;
  height: ${String(dot)}px;
  border-radius: var(--odux-radius-full);
  background: var(--odux-accent);
  pointer-events: none;
}
.beacon > .dot {
  top: ${String((target - dot) / 2 - 2)}px;
  left: ${String((target - dot) / 2 - 2)}px;
  width: ${String(dot + 4)}px;
  height: ${String(dot + 4)}px;
  border: 2px solid var(--odux-bg);
}
.beacon > .pulse {
  animation: odux-pulse 1.6s ease-out infinite;
}
@keyframes odux-pulse {
  from {
    transform: scale(1);
    opacity: 0.6;
  }
  to {
    transform: scale(2.5);
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .beacon > .pulse {
    animation: none;
    transform: scale(1.75);
    opacity: 0.3;
  }
}
.beacon.opened > .pulse {
  animation: none;
  opacity: 0;
}`;

/** How many beacons this script has made, so that each one's hint has an id of its own. */
let made = 0;

/**
 * Shows a beacon step in the host: finds the step's element, draws the
 * marker on its corner, and keeps it there until `remove` is called.
 *
 * It shows only while the engine is sure of the step's element, and on that
 * element wherever the page moves it (follow.ts). It never scrolls the page
 * to its element: a beacon is a hint that waits to be found.
 *
 * The marker is a button. A click on it, or Enter or Space while it has
 * keyboard focus, shows the step's words in a bubble (bubble.ts), and the
 * same again hides them. A screen reader hears the button by the step's
 * title, or by its body where it has none, and whether it is open.
 *
 * The bubble opens above the marker, its arrow on it. Where there is no
 * room above, as on a button of the page's header, it opens under the
 * element, below the marker, and not over the element it is about.
 *
 * Two more things hide it, and the page still gets both. A click or a tap
 * anywhere else on the page: a hint left open would cover what the user
 * went on to. And Escape, wherever keyboard focus is: Safari leaves focus
 * where it was when a button is clicked.
 *
 * Given `controls`, the hint holds their buttons. Escape still only hides
 * the hint: ending the guide takes the cross.
 */
export function showBeacon(host: Host, step: BeaconStep, options: BeaconOptions = {}): Beacon {
  const page = host.element.ownerDocument;
  const view = page.defaultView;
  // A document with no window draws nothing.
  if (!view) return { remove: () => undefined };

  adopt(host.root, tokens);
  adopt(host.root, styles);
  made += 1;

  // The marker and its hint are two elements of the host, each in the flow's look.
  const hint = bubble(host, "hint", step, "top", options.controls, options.theme);
  hint.element.id = `odux-hint-${String(made)}`;
  hint.element.setAttribute("role", "note");

  const marker = page.createElement("button");
  marker.type = "button";
  marker.className = "beacon";
  dress(host.root, marker, options.theme);
  marker.setAttribute("aria-label", step.title ?? step.body);
  marker.setAttribute("aria-expanded", "false");
  marker.setAttribute("aria-controls", hint.element.id);
  for (const name of ["pulse", "dot"]) {
    const part = page.createElement("span");
    part.className = name;
    marker.append(part);
  }

  let open = false;
  /**
   * What the hint is drawn beside, or undefined while the marker isn't
   * drawn: the marker, and under it as much of the viewport as its element
   * takes, so that a hint with no room above goes below the element.
   */
  let beside: Box | undefined;
  /** Where it was last moved to, from the host's corner. */
  let moved: { left: number; top: number } | undefined;
  /** The element whose text direction was last read, and what it was. */
  let read: Element | undefined;
  let rightToLeft = false;
  let focusDue = options.focus === true;

  const drawHint = (): void => {
    hint.draw(open ? beside : undefined);
    // Next to its marker, so that the hint is what follows it for a reader.
    if (hint.element.isConnected && marker.nextSibling !== hint.element) {
      marker.after(hint.element);
    }
  };
  // Both are heard on the page only while the hint is open, and neither is
  // kept from the page: a guide takes none of its keys or clicks.
  /** A press anywhere but on the beacon or its hint. */
  const pressedElsewhere = (event: Event): void => {
    const path = event.composedPath();
    if (!path.includes(marker) && !path.includes(hint.element)) setOpen(false);
  };
  const escaped = (event: KeyboardEvent): void => {
    if (event.key === "Escape") setOpen(false);
  };
  const listen = (on: boolean): void => {
    if (on) {
      page.addEventListener("pointerdown", pressedElsewhere, true);
      page.addEventListener("keydown", escaped, true);
    } else {
      page.removeEventListener("pointerdown", pressedElsewhere, true);
      page.removeEventListener("keydown", escaped, true);
    }
  };
  const setOpen = (next: boolean): void => {
    if (next === open) return;
    open = next;
    marker.setAttribute("aria-expanded", String(open));
    if (open) marker.classList.add("opened");
    listen(open);
    drawHint();
  };
  marker.addEventListener("click", () => {
    setOpen(!open);
  });

  const stop = followStep(page, view, step.target, options, (box, element) => {
    if (!box || !element) {
      beside = undefined;
      marker.remove();
      drawHint();
      return;
    }
    if (element !== read) {
      read = element;
      const styleOf = element.ownerDocument.defaultView ?? view;
      rightToLeft = styleOf.getComputedStyle(element).direction === "rtl";
    }
    // The viewport without its scrollbars, as a bubble reads it.
    const scroller = page.scrollingElement ?? page.documentElement;
    const viewport = { width: scroller.clientWidth, height: scroller.clientHeight };
    const centre = mark(box, viewport, target / 2, rightToLeft);
    // Drawn at a whole pixel from the host's corner, as a bubble is.
    const corner = cornerOf(host);
    const next = {
      left: Math.round(centre.left - target / 2 - corner.left),
      top: Math.round(centre.top - target / 2 - corner.top),
    };
    if (!marker.isConnected) {
      host.root.append(marker);
      moved = undefined;
      if (focusDue) {
        focusDue = false;
        marker.focus({ preventScroll: true });
      }
    }
    if (moved?.left !== next.left || moved.top !== next.top) {
      moved = next;
      marker.style.transform = `translate(${String(next.left)}px, ${String(next.top)}px)`;
    }
    const top = next.top + corner.top;
    beside = {
      left: next.left + corner.left,
      top,
      width: target,
      height: Math.max(target, box.top + box.height - top),
    };
    drawHint();
  });

  return {
    remove() {
      stop();
      listen(false);
      beside = undefined;
      marker.remove();
      hint.draw(undefined);
    },
  };
}
