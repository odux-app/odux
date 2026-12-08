import { everyElement } from "./dom.ts";

// A mutation that changes a page's structure, and nothing a user sees,
// reads the page before and after, element by element, and takes back a
// change that altered any of it (wrap.ts, shadow.ts).

/** The class of every wrapper the wrap mutations put in. */
export const wrapperClass = "layout-wrap";

/**
 * The tag of every element the shadow-dom mutation puts in as a shadow
 * host. A web component's tag holds a dash, as `app-part` does, and names
 * what it is, so it names nothing a step could be.
 */
export const hostTag = "app-part";

/** Whether a mutation put the element in, so the page as it was holds no such element. */
export function addedByMutation(element: Element): boolean {
  return element.classList.contains(wrapperClass) || element.localName === hostTag;
}

/** How each element on the page looks: where it is drawn and the styles a user sees. */
export type Looks = Map<Element, string>;

/** The styles a rule that reads the structure could change, beside the element's box. */
const seen = [
  "display",
  "visibility",
  "opacity",
  "color",
  "background-color",
  "background-image",
  "border-top-color",
  "border-top-width",
  "border-radius",
  "box-shadow",
  "font-weight",
  "text-decoration-line",
] as const;

/** How every element on the page looks now, inside shadow roots too, what a mutation added left out. */
export async function looksOf(): Promise<Looks> {
  const looks: Looks = new Map();
  for (const element of everyElement()) {
    if (addedByMutation(element)) continue;
    const { x, y, width, height } = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const box = [x, y, width, height].map((n) => Math.round(n * 2) / 2).join(",");
    looks.set(element, [box, ...seen.map((name) => style.getPropertyValue(name))].join("|"));
  }
  return Promise.resolve(looks);
}

/** Whether every element that was on the page is still on it and looks as it did. */
export function sameLooks(before: Looks, after: Looks): boolean {
  for (const [element, look] of before) {
    if (after.get(element) !== look) return false;
  }
  return true;
}

/**
 * Waits until every animation a change started has finished. Moving an
 * element in the DOM starts its entrance animation again, and a page read
 * halfway through one reads as another page.
 */
export async function settled(): Promise<void> {
  const running = document
    .getAnimations()
    .filter(({ effect }) => effect?.getTiming().iterations !== Infinity);
  await Promise.all(running.map(({ finished }) => finished.catch(() => undefined)));
}
