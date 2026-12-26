// Keeping what odux draws beside an element of the customer's page: which
// element a step means, as the engine reports it, and where that element
// is, read again before every paint.
import { anchor, type AnchorOptions, type Anchoring } from "@odux/engine-web";
import type { Fingerprint } from "@odux/flow-schema";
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

/** What following a step takes on top of what `anchor` takes: what its caller hears of it. */
export interface StepOptions extends AnchorOptions {
  /**
   * Told each outcome the engine reports for the step, the first one
   * included: resolved, abstained and why, or `timed_out` once the step has
   * gone its wait without its element.
   */
  readonly onOutcome?: (outcome: Anchoring["outcome"]) => void;
  /**
   * Told when the user clicks the step's element, or anything inside it,
   * with a pointer, a finger or the keyboard. It is heard before the page
   * hears it, and the page still gets it: a guide takes none of its clicks.
   */
  readonly onTargetClick?: () => void;
}

/** What a step draws with: called with where its element is, and which element that is. */
export type Draw = (box: Box | undefined, element: Element | undefined) => void;

/**
 * Follows a step's element for as long as the step shows, and returns what
 * stops it, leaving nothing running.
 *
 * It follows what `anchor` reports. While the step is resolved, `draw` gets
 * the box of the element it resolved to, and another element's when that
 * changes, as when a framework replaces the node. While the engine abstains
 * `draw` gets no box, so nothing is drawn: nothing is better than a guide on
 * the wrong element. `options` are `anchor`'s own.
 *
 * Between two reports it follows the element itself, reading where it is
 * before every paint, and `draw` gets no box for as long as the element has
 * none. The engine re-resolves within a time budget, so on a busy page it
 * can report a removed element some frames after it went, and a guide is
 * never left pointing at where it was. While the engine abstains no frame
 * is asked for: a step with no element costs a still page nothing.
 *
 * `found` is called once, the first time the step has an element, before it
 * is drawn.
 *
 * A click on the step's element is heard on the element's own document, as
 * the click starts down the page and before any handler of the app's can
 * stop it, and only while `onTargetClick` asks for it.
 */
export function followStep(
  page: Document,
  view: Window,
  target: Fingerprint,
  options: StepOptions | undefined,
  draw: Draw,
  found?: (element: Element) => void,
): () => void {
  let element: Element | undefined;
  let seen = false;
  let stopped = false;
  let stopFrames: (() => void) | undefined;
  /** The document clicks are heard on: the one the step's element is in. */
  let heardOn: Document | undefined;

  const clicked = (event: Event): void => {
    if (element && event.composedPath().includes(element)) options?.onTargetClick?.();
  };
  const hearClicksOn = (document: Document | undefined): void => {
    if (document === heardOn) return;
    heardOn?.removeEventListener("click", clicked, true);
    heardOn = document;
    heardOn?.addEventListener("click", clicked, true);
  };
  const frame = (): void => {
    draw(element && boxOf(element, page), element);
  };
  const follow = (outcome: Anchoring["outcome"]): void => {
    element = outcome.status === "resolved" ? outcome.match.candidate.handle : undefined;
    hearClicksOn(options?.onTargetClick ? element?.ownerDocument : undefined);
    options?.onOutcome?.(outcome);
    // Whoever heard the outcome may have ended the step on hearing it.
    if (stopped) return;
    if (element && !seen) {
      seen = true;
      found?.(element);
    }
    frame();
    if (!element) {
      stopFrames?.();
      stopFrames = undefined;
    } else {
      stopFrames ??= everyFrame(view, frame);
    }
  };

  const anchoring = anchor(target, page, follow, options);
  follow(anchoring.outcome);
  return () => {
    stopped = true;
    anchoring.stop();
    hearClicksOn(undefined);
    stopFrames?.();
    stopFrames = undefined;
  };
}
