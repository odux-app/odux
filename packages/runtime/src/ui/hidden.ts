// Whether the user can see the element a step points at. The engine finds an
// element in the page's structure, and can't tell that a dialog has opened
// over it or that its list has scrolled it away.
import { hostTag } from "@odux/engine-web";

/**
 * Why a step's element can't be seen though it is on the page.
 * - `covered`: something else is on top of it, as a dialog that opened over
 *   the page.
 * - `clipped`: a box around it shows none of it and doesn't scroll, as a
 *   collapsed section or a carousel on another slide.
 */
export type Hidden = "covered" | "clipped";

/**
 * Out of view in a box the user scrolls, as a row scrolled out of its list.
 * Nothing is wrong with the step: the user scrolled away from it, as they
 * can scroll the window away from it.
 */
export type Scrolled = "scrolled";

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const empty = ({ left, top, right, bottom }: Rect): boolean => right <= left || bottom <= top;
const middle = (from: number, to: number): number => (from + to) / 2;

const isElement = (node: Node): node is Element => node.nodeType === 1;
const isShadowRoot = (node: Node): node is ShadowRoot => node.nodeType === 11 && "host" in node;

/** What is above a node in the page as it is drawn: its slot, its parent, or its shadow root's host. */
function above(node: Node): Node | null {
  return (
    (isElement(node) ? node.assignedSlot : null) ??
    node.parentNode ??
    (isShadowRoot(node) ? node.host : null)
  );
}

/** Whether `inner` is `outer` or drawn inside it. */
function within(inner: Node | null, outer: Node): boolean {
  for (let node = inner; node; node = above(node)) if (node === outer) return true;
  return false;
}

const isOwn = (element: Element): boolean => element.localName === hostTag;

/**
 * What a click at this point of the document would land on: the topmost
 * element there that takes clicks and isn't passed over, in whichever open
 * shadow root it is.
 */
function topAt(
  document: Document,
  x: number,
  y: number,
  passOver: (top: Element) => boolean,
): Element | null {
  let top = document.elementFromPoint(x, y);
  if (top && passOver(top)) {
    top = document.elementsFromPoint(x, y).find((under) => !passOver(under)) ?? null;
  }
  for (;;) {
    const inner = top?.shadowRoot?.elementFromPoint(x, y);
    if (!inner || inner === top) return top;
    top = inner;
  }
}

/** A colour with nothing of it showing, as a browser writes one out. */
const clear = /^rgba.*, 0\)$|\/ 0\)$/;

/**
 * Whether the element is a box with nothing in it and no background: it
 * takes clicks and shows nothing. Libraries lay one over a small control to
 * make it easier to press, as Angular Material's paginator does over its
 * page-size select, and behind an open menu to catch the click that closes
 * it. The user sees what is under it, so it covers nothing.
 */
function seeThrough(element: Element, view: Window): boolean {
  if (element.localName !== "div" && element.localName !== "span") return false;
  if (element.firstElementChild || element.textContent.trim() !== "") return false;
  const style = view.getComputedStyle(element);
  return style.backgroundImage === "none" && clear.test(style.backgroundColor);
}

/** The part of a document's own window a rectangle is in, in that window's pixels. */
function inWindow(part: Rect, document: Document): Rect {
  // Without its scrollbars.
  const { clientWidth, clientHeight } = document.documentElement;
  return {
    left: Math.max(part.left, 0),
    top: Math.max(part.top, 0),
    right: Math.min(part.right, clientWidth),
    bottom: Math.min(part.bottom, clientHeight),
  };
}

/** Where a frame's content starts in the document the frame is in. */
function contentCorner(frame: Element): { left: number; top: number } {
  const box = frame.getBoundingClientRect();
  return { left: box.left + frame.clientLeft, top: box.top + frame.clientTop };
}

/**
 * The box an element is tried at. A link that wraps onto a second line has a
 * box on each, and the middle of the two together can be on neither: on the
 * word beside it. So it is tried at the first of its boxes that has a size.
 */
function boxToTry(element: Element): Rect | undefined {
  for (const box of element.getClientRects()) if (box.width > 0 && box.height > 0) return box;
  return undefined;
}

const scrolls = /auto|scroll/;

/**
 * What the boxes around the element leave of it, in the pixels of `page`'s
 * window, with the frames it is in from the outermost in. Or why they leave
 * none of it.
 *
 * A box clips what is inside it when its overflow isn't visible, on each
 * axis apart, unless it is an inline box, which has no overflow. It is
 * taken to clip at its border: its scrollbar isn't worth a read. A fixed
 * element is clipped by nothing in its document, and an absolutely
 * positioned one only by boxes that are positioned themselves. The page's
 * own `html` and `body` clip nothing here: their overflow is the window's,
 * and scrolling out of the window isn't being hidden.
 */
function leftBy(
  element: Element,
  box: Rect,
  page: Document,
): { part: Rect; frames: Element[] } | Hidden | Scrolled {
  const frames: Element[] = [];
  let part = box;
  let from = element;
  for (;;) {
    const document = from.ownerDocument;
    const view = document.defaultView;
    if (!view) return { part, frames };
    let position = view.getComputedStyle(from).position;
    for (let up = above(from); up && position !== "fixed"; up = above(up)) {
      if (!isElement(up) || up === document.documentElement || up === document.body) continue;
      const style = view.getComputedStyle(up);
      if (position === "absolute" && style.position === "static") continue;
      position = style.position;
      const boxed = style.display !== "inline";
      const x = boxed && style.overflowX !== "visible";
      const y = boxed && style.overflowY !== "visible";
      if (!x && !y) continue;
      const around = up.getBoundingClientRect();
      part = {
        left: x ? Math.max(part.left, around.left) : part.left,
        right: x ? Math.min(part.right, around.right) : part.right,
        top: y ? Math.max(part.top, around.top) : part.top,
        bottom: y ? Math.min(part.bottom, around.bottom) : part.bottom,
      };
      if (empty(part)) {
        const gone = part.right <= part.left ? style.overflowX : style.overflowY;
        return scrolls.test(gone) ? "scrolled" : "clipped";
      }
    }
    if (document === page) return { part, frames };
    const frame = view.frameElement;
    // A frame taken off the page.
    if (!frame) return { part, frames };
    // A frame's own window scrolls.
    part = inWindow(part, document);
    if (empty(part)) return "scrolled";
    const corner = contentCorner(frame);
    part = {
      left: part.left + corner.left,
      right: part.right + corner.left,
      top: part.top + corner.top,
      bottom: part.bottom + corner.top,
    };
    frames.unshift(frame);
    from = frame;
  }
}

/**
 * Whether something else is drawn over `target` at this point.
 *
 * What a click there lands on tells: on the element, in it or on what is
 * around it, nothing is over it. The click passes to what is around an
 * element where the element takes none there, as between the lines of a
 * link that wraps.
 *
 * Passed over on the way down:
 * - odux's own host. A tooltip with no room beside its element sits on it,
 *   and a beacon always does, and neither hides the element from its step.
 * - A box that shows nothing (`seeThrough`).
 *
 * An element that takes no clicks at all, as a disabled button of a library
 * that sets `pointer-events: none`, is passed over wherever it is. So it is
 * held to the nearest box around it that takes them and holds the point.
 * Where there is none, nothing can be told, and it counts as uncovered.
 */
function coveredAt(target: Element, x: number, y: number): boolean {
  const document = target.ownerDocument;
  const view = document.defaultView;
  if (!view) return false;
  let held: Element | undefined = target;
  if (view.getComputedStyle(target).pointerEvents === "none") {
    held = undefined;
    for (let up = above(target); up && !held; up = above(up)) {
      if (!isElement(up) || view.getComputedStyle(up).pointerEvents === "none") continue;
      const box = up.getBoundingClientRect();
      if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) held = up;
    }
  }
  if (!held) return false;
  const on = held;
  const lands = (top: Element): boolean => within(top, on) || within(on, top);
  const top = topAt(
    document,
    x,
    y,
    (over) => isOwn(over) || (!lands(over) && seeThrough(over, view)),
  );
  return top !== null && !lands(top);
}

/**
 * Whether this point of the element is on top where it is drawn: in its own
 * document, and its frame in the document that frame is in, out to `page`.
 * It is the whole answer on nearly every frame a step shows for, at the
 * cost of one hit test. False where it isn't, or where that can't be told
 * from one point.
 */
function plainlyOnTop(element: Element, page: Document, x: number, y: number): boolean {
  for (let target = element; ;) {
    const document = target.ownerDocument;
    if (!within(topAt(document, x, y, isOwn), target)) return false;
    const frame = document.defaultView?.frameElement;
    if (document === page || !frame) return true;
    const corner = contentCorner(frame);
    x += corner.left;
    y += corner.top;
    target = frame;
  }
}

/**
 * Where an element is tried, in quarters of its width and of its height:
 * its middle, then the middle of each of its quarters.
 */
const tries = [
  [2, 2],
  [1, 1],
  [3, 1],
  [1, 3],
  [3, 3],
] as const;

/**
 * Why the user can't see the element, or undefined where they can.
 *
 * First the boxes around it: a box that clips what is inside it can leave
 * none of the element (`leftBy`). Then what is drawn over the part they
 * leave: the element is covered when something else is over the middle of
 * that part and over the middle of each of its quarters (`coveredAt`). So:
 * - Covered in part, it shows. A row half under a sticky header, or a menu
 *   item with a card over its far end, is still where the user sees it.
 * - Something over it that takes no clicks doesn't cover it, see-through or
 *   not: a watermark, a decoration. What can't be read from the page is
 *   whether such a thing is see-through.
 * - A box over it that shows nothing covers nothing, though it takes the
 *   click: the user sees the element through it.
 * - Its own opacity doesn't count. A control drawn by its label has an
 *   input nobody sees on top of it, which is what gets the click.
 *
 * An element out of `page`'s window is none of this, and undefined: the
 * user scrolled away from it, and what is drawn beside it leaves the window
 * with it. So is one with no size.
 *
 * It reads the styles of the boxes around the element only where one hit
 * test at its middle doesn't settle it.
 */
export function hiddenBy(element: Element, page: Document): Hidden | Scrolled | undefined {
  const box = boxToTry(element);
  if (!box) return undefined;
  const own = element.ownerDocument;
  const shown = inWindow(box, own);
  // Out of its own window: the page's, or its frame's, which scrolls.
  if (empty(shown)) return own === page ? undefined : "scrolled";
  if (
    plainlyOnTop(element, page, middle(shown.left, shown.right), middle(shown.top, shown.bottom))
  ) {
    return undefined;
  }
  const left = leftBy(element, box, page);
  if (typeof left === "string") return left;
  const seen = inWindow(left.part, page);
  if (empty(seen)) return undefined;
  // From the page in: its outermost frame there, then what is in that frame.
  const targets = [...left.frames, element];
  const covered = tries.every(([across, down]) => {
    let x = seen.left + ((seen.right - seen.left) * across) / 4;
    let y = seen.top + ((seen.bottom - seen.top) * down) / 4;
    return targets.some((target) => {
      if (coveredAt(target, x, y)) return true;
      if (target !== element) {
        const corner = contentCorner(target);
        x -= corner.left;
        y -= corner.top;
      }
      return false;
    });
  });
  return covered ? "covered" : undefined;
}
