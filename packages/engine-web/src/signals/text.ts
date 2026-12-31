import { foldText } from "@odux/engine-core";
import { isElement, isText, renderedChildren, styleOf } from "../dom/dom.ts";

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
  return foldText(rendered(element, limit)).slice(0, limit).trimEnd() || undefined;
}

/**
 * The text the element shows, in the case it is written in: what readText
 * reads, before it is folded. Each run of whitespace is one space, the ends
 * are trimmed, and no more than its first 200 characters are kept.
 * Undefined for an element that shows none.
 *
 * It is what a flow reads of its user from the page (`shownAttributes` in
 * flow-schema): the plan's name in a sidebar is held against a rule's value
 * as it is written, as an attribute the app passes is, so Pro is not pro.
 */
export function shownText(element: Element): string | undefined {
  const text = rendered(element, textLimit).trim();
  return text.slice(0, textLimit).trimEnd() || undefined;
}

/**
 * The text an element shows, with whitespace collapsed as it is read and
 * its case kept, up to a little more than `limit` characters. Empty for an
 * element that shows none.
 */
function rendered(element: Element, limit: number): string {
  // An icon button has no text at all, so it needs no style lookups.
  if (!mayHaveText(element)) return "";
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
  return text;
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
