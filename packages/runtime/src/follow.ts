// Keeping what odux draws beside an element of the customer's page: where
// the element is, read again before every paint.
import type { Box } from "./place.ts";

/**
 * Where an element is drawn in the viewport of `page`, the document odux's
 * host is in, or undefined while it has no box: removed from the page, or
 * inside something hidden.
 *
 * An element inside a same-origin iframe is measured in its own frame's
 * viewport, so each frame on the way out adds where its content starts: the
 * frame's corner and its border. A frame's padding isn't added, nor a scale
 * set on it.
 */
export function boxOf(element: Element, page: Document): Box | undefined {
  if (element.getClientRects().length === 0) return undefined;
  const { width, height, left: x, top: y } = element.getBoundingClientRect();
  let left = x;
  let top = y;
  for (let inner = element.ownerDocument; inner !== page;) {
    const frame = inner.defaultView?.frameElement;
    // A frame taken off the page leaves its document without one.
    if (!frame) return undefined;
    const outer = frame.getBoundingClientRect();
    left += outer.left + frame.clientLeft;
    top += outer.top + frame.clientTop;
    inner = frame.ownerDocument;
  }
  return { left, top, width, height };
}

/**
 * Runs `run` before every paint until the function it returns is called.
 *
 * A scroll or a resize isn't all that moves an element: a banner opening
 * above it does, and so do a panel sliding in, an image that finishes
 * loading and a font that arrives, none of which tells anyone. Reading
 * where the element is before each paint catches every one of them in the
 * frame it happens, and a frame in which nothing moved costs only the read.
 * A tab in the background gets no frames, so nothing runs there.
 */
export function everyFrame(view: Window, run: () => void): () => void {
  let frame: number | undefined;
  const tick = () => {
    frame = undefined;
    run();
    // Unless `run` itself asked to stop.
    if (!stopped) frame = view.requestAnimationFrame(tick);
  };
  let stopped = false;
  frame = view.requestAnimationFrame(tick);
  return () => {
    stopped = true;
    if (frame !== undefined) view.cancelAnimationFrame(frame);
  };
}
