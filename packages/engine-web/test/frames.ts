import type { RecordedSelectors } from "@odux/flow-schema";
import { onTestFinished } from "vitest";
import { is } from "../src/dom/dom.ts";

/**
 * The selector capture records for the iframe Vitest runs a test file in.
 *
 * Capture sees a page from its top, and here the top is Vitest's own page,
 * which shows each test file in one same-origin `<iframe>`. So every element
 * a test captures is recorded inside that frame first, as an element of a
 * customer's app is when the app is embedded in a portal on its own origin.
 * Following starts from the top too, so it finds its way back down.
 */
export const vitestFrame = "iframe";

/**
 * What capture recorded, with Vitest's frame taken off the front of
 * `frames`: what it records for the same element on a page that is its own
 * top, as a customer's is.
 */
export function onItsOwnPage(
  recorded: RecordedSelectors | undefined,
): RecordedSelectors | undefined {
  if (recorded === undefined) return undefined;
  const { frames = [], ...selectors } = recorded;
  if (frames[0] !== vitestFrame) throw new Error("Capture didn't record Vitest's frame first.");
  return frames.length > 1 ? { ...selectors, frames: frames.slice(1) } : selectors;
}

/** The document a same-origin iframe shows. */
export function inside(frame: Element | null): Document {
  const inner = is(frame, "iframe") ? frame.contentDocument : null;
  if (!inner) throw new Error("No iframe document");
  return inner;
}

/**
 * Adds an iframe showing `html` to `parent`, in whichever document that is,
 * and waits for it to load. A frame inside a frame is built this way, since
 * mount() waits only for the iframes in the markup it was given.
 */
export async function addFrame(parent: Element, html: string, className = ""): Promise<Document> {
  const frame = parent.ownerDocument.createElement("iframe");
  if (className) frame.className = className;
  frame.srcdoc = html;
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  parent.append(frame);
  onTestFinished(() => frame.remove());
  await loaded;
  return inside(frame);
}

/** Shows other content in an iframe, as an app that re-renders its widget does, and waits for it. */
export async function reload(
  frame: Element,
  change: (frame: HTMLIFrameElement) => void,
): Promise<Document> {
  if (!is(frame, "iframe")) throw new Error("Not an iframe");
  const loaded = new Promise((resolve) => frame.addEventListener("load", resolve, { once: true }));
  change(frame);
  await loaded;
  return inside(frame);
}
