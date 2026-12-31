import type { RecordedSelectors, RowKey } from "@odux/flow-schema";
import { frameOf, is, isElement, renders } from "../dom/dom.ts";

/**
 * The selectors a selector-based DAP's recorder would save for the element
 * when the author picks it, or undefined when it would save none that works.
 *
 * Right-element parity: wherever a
 * competitor's selector finds the right element, the engine must too. So the
 * fingerprint carries the selectors a competitor has, made the way a simple
 * recorder makes them, hashed classes and generated ids included. The
 * entropy check keeps those out of classTokens and stableIds, which are
 * scored. These aren't: resolution follows them only where the engine would
 * otherwise show nothing (resolve in engine-core).
 *
 * There are three, because recorders differ in what they save, and each
 * breaks on a different change:
 * - The CSS selector, by id or by tag and classes. A redesign or a rebuild
 *   that changes the classes breaks it.
 * - The positional path, every level's place among all its parent's
 *   children. It ignores classes, and breaks when any sibling is added or
 *   removed before the element.
 * - The absolute XPath, every level's place among the siblings with its
 *   tag. Remove the Filter tasks input from shadcn's toolbar, and the Status
 *   button after it is the second child where it was the third, but still
 *   the first button.
 *
 * Like a recorder, it checks each selector on the page the author picked
 * from, and keeps only one that finds the element there. All three look in
 * the element's own document, as a recorder's `document.querySelector`
 * does, so an element inside a shadow root gets none.
 *
 * An element inside a same-origin iframe is in a document of its own, so a
 * recorder that supports iframes saves how to find the iframe too, and
 * looks the element's selector up inside it. `frames` is that: the iframe's
 * own CSS selector, and one for each iframe around it, outermost first
 * (framesTo below). A help desk shows a support widget in an iframe. The
 * widget's Send is `button.btn-primary` in the widget's document, and so is
 * Save in the page around it: without the frame, the selector finds Save.
 * Where an iframe can't be found by a selector, nothing says which document
 * the three belong to, so none is kept.
 *
 * The benchmark's baselines read their selectors from here, through the
 * fingerprint, so the selectors the engine is measured against and the ones
 * it records can't drift apart.
 */
export function readRecordedSelectors(element: Element): RecordedSelectors | undefined {
  const frames = framesTo(element.ownerDocument);
  if (frames === undefined) return undefined;
  const made: RecordedSelectors = {
    css: cssSelector(element),
    positionalPath: positionalPathOf(element),
    xpath: xpathOf(element),
  };
  const selectors: RecordedSelectors = {};
  for (const name of recordedSelectorNames) {
    const selector = made[name];
    if (selector !== undefined && findRecorded(element.ownerDocument, name, selector) === element) {
      selectors[name] = selector;
    }
  }
  if (Object.keys(selectors).length === 0) return undefined;
  if (frames.length > 0) selectors.frames = frames;
  return selectors;
}

/**
 * How to find the document from the top of the page: the CSS selector of
 * the iframe that shows it, after those of the iframes around that one,
 * outermost first. None for the page's own document.
 *
 * Each is the selector capture makes for any element (cssSelector below),
 * for the `<iframe>`, checked as a recorder checks: it must find that
 * iframe in the document that holds it. Undefined when one doesn't, as for
 * an iframe inside a shadow root, which no document selector reaches.
 */
function framesTo(document: Document): string[] | undefined {
  const frame = frameOf(document);
  if (frame === null) return [];
  const around = frame.ownerDocument;
  const outer = framesTo(around);
  const selector = cssSelector(frame);
  if (outer === undefined || selector === undefined) return undefined;
  return findFrame(around, selector) === document ? [...outer, selector] : undefined;
}

/**
 * The document of the iframe a recorded frame selector finds in
 * `document`, or null: when it finds nothing, an element that is no
 * iframe, an iframe that doesn't render, or one whose document the page
 * can't read. The candidate walk enters the same iframes and no others
 * (candidates.ts), so a selector is never followed to an element that
 * couldn't be a candidate.
 */
export function findFrame(document: Document, selector: string): Document | null {
  const frame = findRecorded(document, "css", selector);
  return frame !== null && is(frame, "iframe") && renders(frame) ? frame.contentDocument : null;
}

const recordedSelectorNames = ["css", "positionalPath", "xpath"] as const;

/**
 * The element a recorded selector finds in the document, looked up as the
 * recorder that saved it looks it up: `querySelector`'s first match for the
 * CSS selector and the positional path, and `document.evaluate`'s first
 * node for the XPath, which runs no script and so needs nothing from the
 * page's CSP. Null when it finds none, or the browser can't parse it: a
 * fingerprint is data from a published flow, and resolving never throws.
 */
export function findRecorded(
  document: Document,
  name: (typeof recordedSelectorNames)[number],
  selector: string,
): Element | null {
  try {
    if (name !== "xpath") return document.querySelector(selector);
    const { singleNodeValue } = document.evaluate(
      selector,
      document,
      null,
      XPathResult.FIRST_ORDERED_NODE_TYPE,
      null,
    );
    return isElement(singleNodeValue) ? singleNodeValue : null;
  } catch {
    return null;
  }
}

/**
 * The element the recorded CSS selector finds once read through a wrapper
 * a release added (throughWrapper below), or null: the first reading that
 * finds an element that renders. The engine asks for it only where the
 * selector, looked up as recorded, finds nothing it may take (resolve in
 * engine-core).
 */
export function findThroughWrapper(document: Document, css: string): Element | null {
  for (const reading of throughWrapper(css)) {
    const found = findRecorded(document, "css", reading);
    if (found !== null && renders(found)) return found;
  }
  return null;
}

/**
 * Whether a reading of the recorded CSS selector through a wrapper
 * (throughWrapper below) matches the element, wherever it comes among the
 * reading's matches. Shoelace's Save, `sl-button:nth-child(2)`, reworded and
 * wrapped, is the fourth element `:nth-child(2) > sl-button:only-child`
 * matches, after three toolbar buttons that sit alone in their tooltips.
 * The engine asks it only of its own best candidate (bestThroughWrapper in
 * engine-core).
 */
export function throughWrapperMatches(element: Element, css: string): boolean {
  return throughWrapper(css).some((reading) => {
    try {
      return element.matches(reading);
    } catch {
      return false;
    }
  });
}

/**
 * The element the recorded CSS selector finds once read from the row that
 * carries the step's record key, or null. The levels it names below the
 * row, `depth` of them, are looked up from that row only, as Cypress's
 * selector starts from the row's key: Ant Design's member name is
 * `[data-row-key="1179"] > :nth-child(2) > a` there, where ours recorded
 * the row by its place, `tr…:nth-child(3) > td…:nth-child(2) > a`. Edit
 * the member and sort the row to the end, and the third row is another
 * member's, while the keyed row still holds the link. Null where the
 * selector names fewer levels than lie between the row and the element,
 * since it then doesn't say where in the row the element is.
 */
export function findInKeyedRow(
  document: Document,
  css: string,
  key: RowKey,
  depth: number,
): Element | null {
  const levels = css.split(" > ");
  if (depth < 1 || levels.length < depth) return null;
  const below = `:scope > ${levels.slice(-depth).join(" > ")}`;
  try {
    for (const row of document.querySelectorAll(`[${CSS.escape(key.attribute)}]`)) {
      if (row.getAttribute(key.attribute) !== key.value) continue;
      const found = row.querySelector(below);
      if (found !== null && renders(found)) return found;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * The recorded CSS selector read so that a wrapper a release put round the
 * element, or round a level above it, doesn't break it, first to last.
 * None where it names only the element itself, by an id or by tag and
 * classes alone: a wrapper doesn't break that.
 *
 * The selector names each level it needs with `>`, and its last level, the
 * element's, with its place among its siblings where one of them looks
 * the same: `li.nav-item:nth-child(2) > a.nav-link`. A redesign that wraps
 * the link in a tooltip trigger puts a level between the two, and the
 * selector finds nothing. A wrapper on its own costs nothing, since the
 * engine finds the step on its score, but a release that rewords the label
 * as well leaves it only the recorded selectors, and all three break.
 * Selenium IDE's recorder skips levels (`.model-customer .addlink`), so a
 * wrapper doesn't break its locator, and Playwright's reads no levels at
 * all. On the benchmark's fixtures that left 28 looks showing nothing, 17
 * of them found by Playwright's, Selenium IDE's or Cypress's locator
 * (ODUX-51, ODUX-165):
 *
 * - Each `>` read as any number of levels: `li.nav-item:nth-child(2)
 *   a.nav-link`. Bootstrap's sidebar link Orders, reworded Order history
 *   and wrapped, is still the link in the second item. 18 of the 28.
 * - Where the last level names the element's place, that place read as
 *   the wrapper's, with the element inside it alone: Django's search
 *   button, `input:nth-child(3)`, is then `:nth-child(3) >
 *   input:only-child`. The wrapper took the button's place, so the button
 *   is no third child any more. The other 10. Alone, since a wrapper a
 *   release puts round one element holds that element only: Flowbite's
 *   Previous sits in a pagination bar that is the second child of its own
 *   parent, so without it, Previous is what Next's place finds first.
 *
 * Capture writes every name with `CSS.escape`, which escapes `>`, so ` > `
 * in a selector it recorded is always a combinator. A selector from
 * elsewhere that splits wrongly finds nothing, or what the engine then
 * checks as it checks any element a selector finds.
 */
export function throughWrapper(css: string): string[] {
  const levels = css.split(" > ");
  const readings = levels.length > 1 ? [levels.join(" ")] : [];
  const own = levels.pop() ?? "";
  const place = /:nth-child\((\d+)\)$/.exec(own);
  if (place) {
    const wrapper = `:nth-child(${place[1]}) >`;
    readings.push([...levels, wrapper, `${own.slice(0, place.index)}:only-child`].join(" "));
  }
  return readings;
}

/**
 * The element's id if no other element has it, otherwise its tag and
 * classes, such as `button.btn`. Where a sibling matches the same tag and
 * classes, it adds the element's position: `button.btn:nth-child(2)`. While
 * an element elsewhere on the page still matches first, it puts the parent's
 * part in front, and then the grandparent's: `div.toolbar >
 * button.btn:nth-child(2)`. Undefined when even the whole chain up to the
 * top doesn't find the element first.
 */
function cssSelector(element: Element): string | undefined {
  const parts: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    parts.unshift(cssPart(node));
    const selector = parts.join(" > ");
    if (element.ownerDocument.querySelector(selector) === element) return selector;
  }
  return undefined;
}

/** The element's own part of the CSS selector. */
function cssPart(element: Element): string {
  const id = element.id ? `#${CSS.escape(element.id)}` : undefined;
  if (id && element.ownerDocument.querySelectorAll(id).length === 1) return id;

  const classes = Array.from(element.classList, (name) => `.${CSS.escape(name)}`);
  const own = CSS.escape(element.localName) + classes.join("");
  const siblings = Array.from(element.parentElement?.children ?? []);
  const lookalike = siblings.some((sibling) => sibling !== element && sibling.matches(own));
  return lookalike ? `${own}:nth-child(${siblings.indexOf(element) + 1})` : own;
}

/**
 * The element's path from `body`, with every level's position among its
 * parent's children, such as
 * `body > main:nth-child(2) > div:nth-child(2) > button:nth-child(1)`.
 * Undefined for an element outside `body`, such as one in a shadow root.
 */
function positionalPathOf(element: Element): string | undefined {
  const { body } = element.ownerDocument;
  const levels: string[] = [];
  for (let node = element; node !== body;) {
    const parent = node.parentElement;
    if (!parent) return undefined;
    const position = Array.from(parent.children).indexOf(node) + 1;
    levels.unshift(`${CSS.escape(node.localName)}:nth-child(${position})`);
    node = parent;
  }
  return ["body", ...levels].join(" > ");
}

/**
 * The element's absolute XPath: one tag for each level from the top of the
 * page, such as `/html/body/main/div/button[2]`. A level gets its position
 * only where a sibling has the same tag, and counts only those siblings, so
 * `main` has none and `button[2]` is the second button, whatever else
 * sits between the two.
 *
 * A tag with no prefix names an HTML element, so the path of an element
 * inside an `<svg>` finds nothing and isn't kept, and neither is one that
 * starts inside a shadow root.
 */
function xpathOf(element: Element): string {
  const levels: string[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) {
    const tag = node.localName;
    const sameTag = Array.from(node.parentElement?.children ?? []).filter(
      (sibling) => sibling.localName === tag,
    );
    levels.unshift(sameTag.length > 1 ? `${tag}[${sameTag.indexOf(node) + 1}]` : tag);
  }
  return `/${levels.join("/")}`;
}
