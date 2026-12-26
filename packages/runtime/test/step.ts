import type { Page } from "./page.ts";

// What the tests of each kind of step share: a page, the element a step
// points at, where things are drawn on it, and its next frame.

/** A page whose body starts at the viewport's corner, so an element is where its own style puts it. */
export const flush = `body { margin: 0; }`;

/**
 * A dialog over the whole page, as a library draws one: in the page from
 * the start, and closed until its class says open.
 */
export const dialog = `<div id="dialog" class="dialog"><div role="dialog" aria-label="Share" class="sheet">Share this report</div></div>`;
export const dialogCss = `
  .dialog { display: none; position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); }
  .dialog.open { display: block; }
  .sheet { position: absolute; left: 300px; top: 200px; width: 400px; height: 300px; background: white; }`;

/** Opens or closes the page's dialog, by its class. */
export function setDialog({ document }: Page, open: boolean): void {
  const element = document.getElementById("dialog");
  if (!element) throw new Error("The page has no dialog.");
  element.classList.toggle("open", open);
}

/** The element marked data-target, in the document or in an iframe inside it. */
export function targetIn(document: Document): Element {
  const target = document.querySelector("[data-target]");
  if (target) return target;
  for (const frame of Array.from(document.querySelectorAll("iframe"))) {
    if (frame.contentDocument) return targetIn(frame.contentDocument);
  }
  throw new Error("No element is marked data-target.");
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Where an element is in the page's viewport. One inside an iframe is
 * measured in its frame, so the frame's corner and border are added: worked
 * out here on its own, not with the runtime's code.
 */
export function rectIn(page: Page, element: Element): Rect {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  const frame = element.ownerDocument === page.document ? null : element.ownerDocument.defaultView;
  const outer = frame?.frameElement;
  if (!outer) return { left, top, right, bottom };
  const corner = rectIn(page, outer);
  const x = corner.left + outer.clientLeft;
  const y = corner.top + outer.clientTop;
  return { left: left + x, top: top + y, right: right + x, bottom: bottom + y };
}

/** The viewport of the page, without its scrollbars. */
export function viewportOf(page: Page): { width: number; height: number } {
  const { clientWidth, clientHeight } = page.document.documentElement;
  return { width: clientWidth, height: clientHeight };
}

/** The page's next frame: what the user sees after whatever was just done to the page. */
export function nextFrame({ window }: Page): Promise<void> {
  return new Promise((done) => {
    window.requestAnimationFrame(() => {
      done();
    });
  });
}

/**
 * Waits until the engine has reported a change to the page's elements. It
 * asks for a frame once it hears of the change, which is after this test
 * asked for one, so the frame after next is the first sure to hold it.
 */
export async function reported(page: Page): Promise<void> {
  await nextFrame(page);
  await nextFrame(page);
}

/** The iframe a test's page is shown in. */
export function frameOf(page: Page): HTMLIFrameElement {
  const frame = page.window.frameElement;
  if (!(frame instanceof HTMLIFrameElement)) throw new Error("The page is in no iframe.");
  return frame;
}
