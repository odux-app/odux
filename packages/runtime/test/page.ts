import { onTestFinished } from "vitest";

/** A page of its own: its window and its document. */
export interface Page {
  window: Window & typeof globalThis;
  document: Document;
}

/**
 * Opens a page of its own in an iframe, from its HTML or from an address on
 * the test server, and waits for it to load. Every page is the same size, so
 * two of them lay the same thing out the same way. Closed when the test ends.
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
  return { window: contentWindow as Window & typeof globalThis, document: contentDocument };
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
