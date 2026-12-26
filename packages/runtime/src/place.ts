// Where a tooltip goes beside its element: plain arithmetic on boxes, with no
// DOM in it. Everything is in CSS pixels from the viewport's top left corner.
import type { Placement } from "@odux/flow-schema";

/** A box on screen. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Where a tooltip is drawn. */
export interface Placed {
  /** The side of its element it is on. */
  readonly side: Placement;
  /** Its top left corner. */
  readonly left: number;
  readonly top: number;
  /**
   * Where its arrow points, along the edge that faces the element: pixels
   * from that edge's left end, or its top end on the left and right sides.
   * Undefined where the tooltip covers part of its element, so there is no
   * gap for an arrow to cross.
   */
  readonly arrow: number | undefined;
}

/** Pixels between an element and its tooltip, which the arrow crosses. */
export const gap = 8;

/** Pixels kept between a tooltip and the viewport's edge. */
export const edge = 8;

/**
 * The nearest the arrow comes to a corner of its tooltip, in pixels: clear
 * of the rounded corner, with room for half its own width.
 */
export const inset = 16;

/**
 * How far inside its element's side the arrow points, at least, in pixels:
 * at the element, not at its corner. Half the side where it is shorter than
 * twice this.
 */
const hold = 8;

const opposite = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;

/** The sides tried when a step names none: below first, where a menu or a hint usually opens. */
const anySide = ["bottom", "top", "right", "left"] as const;

/**
 * Places a tooltip of this size beside its element.
 *
 * It goes on the step's preferred side where it fits between the element and
 * the viewport's edge. Where it doesn't, on the opposite side, then on either
 * of the other two, and where it fits nowhere, on the side with the most
 * room. A step that names no side gets the first that fits of below, above,
 * right and left.
 *
 * Along the element's side it is centred on the part of the element that is
 * in the viewport, so the tooltip of a sidebar taller than the window sits
 * beside the part the user sees. Then it is moved back inside the viewport,
 * but never off its element: its arrow always has a part of the element to
 * point at, and an element on its way out of the window takes its tooltip
 * with it.
 *
 * Where no side has room, as beside a panel that fills the window, it is
 * kept inside the viewport and covers part of its element, without an arrow.
 *
 * All of that holds while any part of the element is in the viewport. Once
 * the element is wholly outside, the tooltip stays on its preferred side,
 * centred, wherever that is: it leaves the window with its element rather
 * than wait at the edge, pointing at nothing.
 */
export function place(element: Box, tooltip: Size, viewport: Size, preferred?: Placement): Placed {
  const right = element.left + element.width;
  const bottom = element.top + element.height;
  const inView =
    element.left < viewport.width && right > 0 && element.top < viewport.height && bottom > 0;

  const room = {
    top: element.top,
    bottom: viewport.height - bottom,
    left: element.left,
    right: viewport.width - right,
  };
  const upright = (side: Placement) => side === "top" || side === "bottom";
  /** The pixels left over on a side once the tooltip, its gap and the edge are in. */
  const spare = (side: Placement) =>
    room[side] - edge - gap - (upright(side) ? tooltip.height : tooltip.width);
  const sides: readonly Placement[] = preferred
    ? [
        preferred,
        opposite[preferred],
        ...anySide.filter((side) => upright(side) !== upright(preferred)),
      ]
    : anySide;
  const side = inView
    ? (sides.find((candidate) => spare(candidate) >= 0) ??
      sides.reduce((best, candidate) => (spare(candidate) > spare(best) ? candidate : best)))
    : (preferred ?? "bottom");

  // Two axes: the one the tooltip is moved along to sit beside its element,
  // and the one along the element's side.
  const across = upright(side);
  const [start, length, sideStart, sideLength] = across
    ? [element.top, element.height, element.left, element.width]
    : [element.left, element.width, element.top, element.height];
  const [depth, breadth] = across
    ? [tooltip.height, tooltip.width]
    : [tooltip.width, tooltip.height];
  const [far, wide] = across
    ? [viewport.height, viewport.width]
    : [viewport.width, viewport.height];
  /** A position moved inside the viewport: at its start where the tooltip is larger than it. */
  const within = (position: number, view: number, size: number) =>
    Math.max(edge, Math.min(position, view - edge - size));

  const beside = side === "top" || side === "left" ? start - gap - depth : start + length + gap;
  const away = inView ? within(beside, far, depth) : beside;

  const from = Math.max(sideStart, 0);
  const to = Math.min(sideStart + sideLength, wide);
  const point = inView ? (from + to) / 2 : sideStart + sideLength / 2;
  const reach = Math.min(inset, breadth / 2);
  const grip = Math.min(hold, sideLength / 2);
  const centred = point - breadth / 2;
  const along = inView
    ? Math.max(
        Math.min(within(centred, wide, breadth), sideStart + sideLength - grip - reach),
        sideStart + grip + reach - breadth,
      )
    : centred;
  const arrow =
    away === beside ? Math.max(reach, Math.min(point - along, breadth - reach)) : undefined;

  return across ? { side, left: along, top: away, arrow } : { side, left: away, top: along, arrow };
}

/**
 * Where the centre of a beacon goes: on the top corner of its element at the
 * end of a line of its text, the right on a left-to-right page and the left
 * on a right-to-left one, where a marker covers least of what the element
 * says.
 *
 * It is moved inside the viewport, a beacon's half width from each edge, so
 * a beacon on a button in the window's corner shows whole. But never off its
 * element: where only a sliver of the element shows, the beacon is on the
 * sliver, and an element on its way out of the window takes its beacon with
 * it.
 */
export function mark(
  element: Box,
  viewport: Size,
  half: number,
  rightToLeft: boolean,
): { left: number; top: number } {
  const within = (at: number, view: number, from: number, to: number) =>
    Math.max(from, Math.min(to, Math.max(half, Math.min(at, view - half))));
  const right = element.left + element.width;
  return {
    left: within(rightToLeft ? element.left : right, viewport.width, element.left, right),
    top: within(element.top, viewport.height, element.top, element.top + element.height),
  };
}
