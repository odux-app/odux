import { onTestFinished } from "vitest";

/** A page of its own: its window and its document. */
export interface Page {
  window: Window & typeof globalThis;
  document: Document;
}

/**
 * Opens a page of its own in an iframe, from its HTML or from an address on
 * the test server, and waits for it to load and to be laid out. Every page
 * is the same size, so two of them lay the same thing out the same way.
 * Closed when the test ends.
 */
export async function open(source: { html: string } | { url: string }): Promise<Page> {
  const frame = document.createElement("iframe");
  frame.width = "1024";
  frame.height = "768";
  if ("html" in source) frame.srcdoc = source.html;
  else frame.src = source.url;
  const loaded = new Promise((resolve) => {
    frame.addEventListener("load", resolve, { once: true });
  });
  document.body.append(frame);
  onTestFinished(() => {
    // Keyboard focus is taken out of the page before it goes. Firefox drops
    // the next page's first call to focus() when the page that held focus
    // was removed with it.
    if (document.activeElement === frame) frame.blur();
    frame.remove();
  });
  await loaded;
  const { contentWindow, contentDocument } = frame;
  if (!contentWindow || !contentDocument) throw new Error("The page's frame has no document.");
  await laidOut(contentDocument);
  return { window: contentWindow as Window & typeof globalThis, document: contentDocument };
}

/**
 * Waits until the page has something at a point. WebKit on Linux at times
 * has nothing at any point of a page in a frame that has only just loaded,
 * so a test that asks what is drawn at a point, before anything has
 * measured the page, is told nothing is. Every other browser, and WebKit
 * most times, has something at once, and this then waits for nothing.
 *
 * A page that shows nothing anywhere, as one whose CSS hides its whole
 * document, is handed over after a second all the same.
 */
export async function laidOut(page: Document): Promise<void> {
  for (let asked = 0; asked < 50 && page.elementFromPoint(1, 1) === null; asked += 1) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** A page with this CSS and this markup in its body. */
export const html = (css: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;

/** Every computed property of an element, by name, and where it is drawn. */
export function look(element: Element): Record<string, string> {
  const view = element.ownerDocument.defaultView;
  if (!view) throw new Error("The element's document has no window.");
  const computed = view.getComputedStyle(element);
  const box = element.getBoundingClientRect();
  return {
    ...Object.fromEntries(Array.from(computed, (name) => [name, computed.getPropertyValue(name)])),
    "drawn at": `${String(box.x)}, ${String(box.y)}, ${String(box.width)} by ${String(box.height)}`,
  };
}

/** Lets the browser run what it has queued: a mutation observer's callback, a policy violation's event. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
