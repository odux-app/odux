// What the loader leaves on the page for the runtime it loads: the answer
// it was given, so the runtime asks nothing again.
import type { Answer, Install } from "../flows/answer.ts";

/**
 * Where on the page's window the hand-off is. A symbol, since a window names
 * every element with an id too: a page with an element called `odux` would
 * otherwise have something under the name that is no hand-off. Any copy of
 * the loader or the runtime gets the same symbol for the same text.
 */
const place = Symbol.for("odux.loader");

/** What the loader hands the runtime. */
export interface Handoff extends Install {
  /**
   * The page's flows as the loader last asked for them, once the API has
   * answered or failed to (answer.ts). It never rejects. The loader asks
   * again while the page stays open, and this is then its latest request.
   */
  flows: Promise<Answer>;
  /** What the runtime left here once it started, so that a second copy of it starts nothing. */
  started?: unknown;
  /**
   * Left here by the runtime once it started: the loader tells it each
   * answer that comes after that.
   */
  fresh?: (answer: Answer) => void;
}

type Held = Partial<Record<typeof place, Handoff>>;

/** The hand-off on this window, or undefined where no loader has run. */
export const handoffOn = (view: Window): Handoff | undefined => (view as Held)[place];

/** Leaves the loader's hand-off on this window. */
export function leaveHandoff(view: Window, handoff: Handoff): void {
  (view as Held)[place] = handoff;
}
