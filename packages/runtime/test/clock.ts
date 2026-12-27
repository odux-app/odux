import type { Page } from "./page.ts";

// A page's time, in a test's hands: the loader asks the API again after a
// wait of most of a minute, and a test of that says when the minute has
// passed instead of sitting through it.

/** What a page's `setTimeout` takes, as a test stands in for it. */
type Timer = (run: () => void, ms?: number) => number;

/** The shortest wait that is held: nothing that draws or measures waits this long. */
const held = 1000;

/**
 * Holds every timer the page sets for a second or more, from now on, until
 * the test says that long has passed. A shorter one runs as the browser runs
 * it. Call it before the page's script sets the timer it is about.
 */
export function holdTime(page: Page) {
  const view = page.window as unknown as { setTimeout: Timer; clearTimeout: (id?: number) => void };
  const real = { set: view.setTimeout.bind(view), clear: view.clearTimeout.bind(view) };
  const waiting = new Map<number, { readonly at: number; readonly run: () => void }>();
  const waits: number[] = [];
  let now = 0;
  // Counted down from -1: the browser's own ids count up from 1.
  let last = 0;
  view.setTimeout = (run, ms = 0) => {
    if (ms < held) return real.set(run, ms);
    last -= 1;
    waiting.set(last, { at: now + ms, run });
    waits.push(ms);
    return last;
  };
  view.clearTimeout = (id) => {
    if (id === undefined || !waiting.delete(id)) real.clear(id);
  };
  return {
    /** Every wait that was held, in milliseconds, in the order the page set them. */
    waits,
    /** How many timers are still waiting. */
    get waiting() {
      return waiting.size;
    },
    /** Lets this long pass: each timer due by then runs, the earliest first. */
    pass(ms: number): void {
      now += ms;
      const due = [...waiting].filter(([, timer]) => timer.at <= now);
      for (const [id, timer] of due.sort(([, a], [, b]) => a.at - b.at)) {
        waiting.delete(id);
        timer.run();
      }
    },
  };
}

/**
 * Puts the page in the background or brings it back, as far as its scripts
 * can tell: what its document says of itself, and the event that says it
 * changed.
 */
export function setHidden(page: Page, hidden: boolean): void {
  Object.defineProperty(page.document, "hidden", { configurable: true, get: () => hidden });
  page.document.dispatchEvent(new page.window.Event("visibilitychange"));
}
