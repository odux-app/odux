import { foldText } from "@odux/engine-core";
import { isElement, isText, renderedChildren, styleOf } from "./dom.ts";

/**
 * At most this many characters of text are kept. A label fits easily. A
 * card or a table row holds far more, and comparing its first 200 characters
 * still tells it apart from its neighbours, while capping how much of a big
 * element is read.
 */
const textLimit = 200;

/**
 * Elements whose children don't render as text: a form control's value is
 * the user's input, not a label, and a frame or media element's children are
 * fallback content for browsers that can't show it.
 */
const noText = new Set([
  "audio",
  "canvas",
  "iframe",
  "noscript",
  "object",
  "script",
  "select",
  "style",
  "template",
  "textarea",
  "video",
]);

/**
 * The text the element shows, through shadow roots and slots as it renders,
 * with whitespace collapsed and case folded. Text hidden with display: none
 * or visibility: hidden is left out. Blocks are kept apart by a space, so a
 * card's heading and its first line don't run together.
 *
 * `limit` is how many characters of it to read. Whether an element shows
 * any text at all is settled by the first, and asking for one stops there:
 * a table row is done at its first cell with text in it. The icon signal
 * asks that of every element holding one icon (signals.ts). On the
 * 5,000-element test page, with the CPU throttled six times, the 1,200 of
 * them take 7 ms, against 23 ms for 200 characters of each.
 */
export function readText(element: Element, limit = textLimit): string | undefined {
  // An icon button has no text at all, so it needs no style lookups.
  if (!mayHaveText(element)) return undefined;
  // Collapsed as it's added, so its length is what will be kept.
  let text = "";
  const add = (piece: string) => {
    const collapsed = piece.replace(/\s+/g, " ");
    text += text.endsWith(" ") && collapsed.startsWith(" ") ? collapsed.slice(1) : collapsed;
  };
  const visit = (node: Element): void => {
    if (noText.has(node.localName)) return;
    const style = styleOf(node);
    if (style?.display === "none") return;
    const shown = style?.visibility !== "hidden" && style?.visibility !== "collapse";
    const block = style !== undefined && !/^(inline|contents)/.test(style.display);
    if (block || node.localName === "br") add(" ");
    for (const child of Array.from(renderedChildren(node))) {
      // One more than the limit, for the leading space.
      if (text.length > limit + 1) return;
      if (isText(child) && shown) add(child.data);
      else if (isElement(child)) visit(child);
    }
    if (block) add(" ");
  };
  visit(element);
  return foldText(text).slice(0, limit).trimEnd() || undefined;
}

/**
 * False when nothing below the element can render text: its own text is
 * blank, and no shadow root or slot inside it could bring in more.
 */
function mayHaveText(element: Element): boolean {
  if (/\S/.test(element.textContent)) return true;
  const inside = [element, ...Array.from(element.querySelectorAll("*"))];
  return inside.some((node) => node.shadowRoot !== null || node.localName === "slot");
}
