import { marker, type DrawnTooltip, type TooltipReading } from "../results.ts";
import { everyElement, renders } from "./dom.ts";
import { summary } from "./summary.ts";

// Reading which element a real product's tooltip points at, from what it
// drew on the page and nothing else. The harness never asks the product
// which element it found: the same reader has to work for products whose
// code we don't read, and a user sees only what is drawn.
//
// A tooltip is a box with an arrow on the side that faces its target, and
// the arrow's tip lies on the edge of the target's box, at its middle. On
// the invoices fixture, Usertour draws its box under Export invoices with a
// 20 by 10 arrow above it: the tip is at (86, 196), and the button's box
// ends at y 196 with its middle at x 86.

/**
 * How far, in CSS pixels, the tip may lie from the target's edge and from
 * its middle. Boxes land on half pixels, and a product may leave a pixel
 * of gap between the arrow and the target.
 */
const tolerance = 2;

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** The side of the target the tooltip sits on: `bottom` is a tooltip under its target. */
type Side = "top" | "bottom" | "left" | "right";

/** The point of the arrow, in the top window's coordinates. */
interface Tip {
  readonly side: Side;
  readonly x: number;
  readonly y: number;
}

/**
 * Where the tooltip the product drew for the step points, graded against
 * the marker. `drawn: false` while there is no tooltip on the page, which
 * after the wait is the product's nothing.
 *
 * It points at every element whose box has the arrow's tip on the edge
 * that faces the tooltip, at the middle of that edge. Where the arrow can't
 * reach the middle, as beside a target wider than the tooltip at the edge
 * of the window, it points at every element with the tip anywhere on that
 * edge. The step's element among them is right. Two elements with the same
 * box, such as a button and the span that fills it, can't be told apart by
 * anything drawn, and a user sees the same thing for either, so `among`
 * says how many elements it pointed at.
 */
export function readTooltip(step: string, drawn: DrawnTooltip): TooltipReading {
  const expected = stepElements().get(step);
  const bubble = shown(drawn.bubble);
  if (!bubble) return { drawn: false, expected: summary(expected) };
  const arrow = shown(drawn.arrow);
  const at = `${JSON.stringify(boxOf(bubble))} ${arrow ? JSON.stringify(boxOf(arrow)) : ""}`;
  const unread = { drawn: true, at, expected: summary(expected), found: null } as const;
  if (!arrow) return { ...unread, verdict: null, among: 0 };

  const tip = tipOf(boxOf(bubble), boxOf(arrow));
  const own = bubble.closest(drawn.root);
  const onEdge: Element[] = [];
  const atMiddle: Element[] = [];
  for (const element of everyElement()) {
    if (own?.contains(element) || !renders(element)) continue;
    const reach = reaches(boxOf(element), tip);
    if (reach !== "none") onEdge.push(element);
    if (reach === "middle") atMiddle.push(element);
  }
  const pointed = atMiddle.length > 0 ? atMiddle : onEdge;
  if (pointed.length === 0) return { ...unread, verdict: null, among: 0 };
  if (expected && pointed.includes(expected)) {
    return { ...unread, verdict: "right", found: summary(expected), among: pointed.length };
  }
  const smallest = pointed.reduce((a, b) => (area(boxOf(b)) < area(boxOf(a)) ? b : a));
  return { ...unread, verdict: "wrong", found: summary(smallest), among: pointed.length };
}

/** The first element the selector finds that renders with a size, or undefined. */
function shown(selector: string): Element | undefined {
  return Array.from(document.querySelectorAll(selector)).find((element) => {
    const { width, height } = element.getBoundingClientRect();
    return renders(element) && width > 0 && height > 0;
  });
}

/** The marked elements by step. Two for one step mean a mutation copied a marker. */
function stepElements(): Map<string, Element> {
  const steps = new Map<string, Element>();
  for (const element of everyElement()) {
    const step = element.getAttribute(marker);
    if (step === null) continue;
    if (steps.has(step)) throw new Error(`Two elements are marked as step "${step}".`);
    steps.set(step, element);
  }
  return steps;
}

/**
 * The element's box in the top window's coordinates. An element inside a
 * same-origin iframe reports its box within the frame, so each frame's own
 * place is added, with its border.
 */
function boxOf(element: Element): Box {
  let { left, top, right, bottom } = element.getBoundingClientRect();
  let frame = element.ownerDocument.defaultView?.frameElement;
  while (frame) {
    const outer = frame.getBoundingClientRect();
    const dx = outer.left + frame.clientLeft;
    const dy = outer.top + frame.clientTop;
    [left, top, right, bottom] = [left + dx, top + dy, right + dx, bottom + dy];
    frame = frame.ownerDocument.defaultView?.frameElement;
  }
  return { left, top, right, bottom };
}

function area({ left, top, right, bottom }: Box): number {
  return (right - left) * (bottom - top);
}

/**
 * The arrow's tip and the side of the target the tooltip is on. The arrow
 * sits outside the bubble on the side that faces the target, so the tip is
 * the middle of the arrow's far edge.
 */
function tipOf(bubble: Box, arrow: Box): Tip {
  const x = (arrow.left + arrow.right) / 2;
  const y = (arrow.top + arrow.bottom) / 2;
  const out = {
    bottom: bubble.top - arrow.top,
    top: arrow.bottom - bubble.bottom,
    right: bubble.left - arrow.left,
    left: arrow.right - bubble.right,
  };
  const side = (Object.keys(out) as Side[]).reduce((a, b) => (out[b] > out[a] ? b : a));
  if (side === "bottom") return { side, x, y: arrow.top };
  if (side === "top") return { side, x, y: arrow.bottom };
  if (side === "right") return { side, x: arrow.left, y };
  return { side, x: arrow.right, y };
}

/**
 * Whether the tip lies on the edge of the box that faces the tooltip: at
 * the edge's middle, elsewhere on it, or not on it.
 */
function reaches(box: Box, tip: Tip): "middle" | "edge" | "none" {
  const near = (a: number, b: number) => Math.abs(a - b) <= tolerance;
  const within = (value: number, from: number, to: number) =>
    value >= from - tolerance && value <= to + tolerance;
  if (tip.side === "bottom" || tip.side === "top") {
    const edge = tip.side === "bottom" ? box.bottom : box.top;
    if (!near(edge, tip.y) || !within(tip.x, box.left, box.right)) return "none";
    return near((box.left + box.right) / 2, tip.x) ? "middle" : "edge";
  }
  const edge = tip.side === "right" ? box.right : box.left;
  if (!near(edge, tip.x) || !within(tip.y, box.top, box.bottom)) return "none";
  return near((box.top + box.bottom) / 2, tip.y) ? "middle" : "edge";
}
