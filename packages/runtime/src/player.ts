// The player: shows a flow's steps one at a time, in order, moves on when a
// step's condition is met, ends when the user says so, and carries on from
// the same step on the next page.
import type { AnchorOptions, Anchoring } from "@odux/engine-web";
import type { Flow, Step } from "@odux/flow-schema";
import { showBeacon } from "./beacon.ts";
import type { Control } from "./controls.ts";
import type { Host } from "./host.ts";
import { showModal } from "./modal.ts";
import { readKept, storeOf, writeKept, type Kept, type Place, type Store } from "./progress.ts";
import { refusalOf } from "./refuse.ts";
import { showTooltip } from "./tooltip.ts";

/** The words on a guide's buttons. */
export interface Labels {
  /** The button that moves on to the next step. */
  readonly next: string;
  /** The same button on a flow's last step. */
  readonly done: string;
  /** What a screen reader hears the cross that ends the guide called. */
  readonly close: string;
}

const defaultLabels: Labels = { next: "Next", done: "Done", close: "Close" };

/** What `play` takes on top of what `anchor` takes, which it passes on for every step. */
export interface PlayOptions extends AnchorOptions {
  /** The words on the buttons. One left out keeps its English. */
  readonly labels?: Partial<Labels>;
  /**
   * Where the user's place is kept between pages. The tab's own storage
   * when left out (progress.ts), and nowhere when null.
   */
  readonly store?: Store | null;
  /** Told the step now on screen each time it changes, and undefined once the guide has ended. */
  readonly onChange?: (at: Place | undefined) => void;
  /**
   * Told when the step on screen has gone its wait without its element, and
   * so may never show (`timed_out` in engine-core's outcome.ts): once for
   * each wait that ran out. The guide goes on waiting at that step. This is
   * how its author gets to hear that it did.
   */
  readonly onTimedOut?: (at: Place) => void;
}

/** A guide being played on a page. */
export interface Player {
  /** The step on screen, or undefined when no guide is playing. */
  readonly at: Place | undefined;
  /**
   * Takes the guide off the page and leaves nothing running. The user's
   * place is kept, so the next page carries on from it. Safe to call more
   * than once.
   */
  stop(): void;
}

/** A step on the page, whatever its kind. */
interface Shown {
  remove(): void;
}

/**
 * Plays the user's guide on the page: one flow, one step at a time.
 *
 * **Which flow.** One guide plays at a time. The one the user is in the
 * middle of carries on. Otherwise the first of `flows` that hasn't ended
 * starts, so their order is their priority, and the others wait: none starts
 * on the page where another has just ended. A flow that holds anything this
 * runtime doesn't know is left out whole (refuse.ts).
 *
 * **Moving on.** A step moves on in one of two ways, as the flow says
 * (`advance`). By its button, "Next", or "Done" on the last step, which a
 * modal always has. Or by a click on the step's own element, which the page
 * still gets: the step that says "open your invoices" moves on when the user
 * does. Nothing else moves it: not a click elsewhere, not a key, not the
 * page changing under it.
 *
 * **Ending.** Every step has a cross, and a modal Escape too. Either ends
 * the guide there: no later step shows, and the flow doesn't start again in
 * this tab. Moving on from the last step ends it the same way.
 *
 * **One step at a time.** The step before is taken off the page, and its
 * anchoring stopped, before the next is shown. When the guide ends, nothing
 * of it is left: no element, no observer, no timer, no listener.
 *
 * **Across pages.** The user's place is written down as each step shows,
 * before the click that moved the guide on reaches the page, so a link that
 * loads a new page finds it there. On a page whose router changes the
 * address without a load, the player is still running and the next step
 * shows as soon as its element is on the page.
 *
 * **Keyboard focus.** A step reached with a button of the step before it
 * takes focus, since that button is gone. A step reached any other way
 * leaves focus where the user has it.
 *
 * **A step whose element isn't there** shows nothing and waits for it, for
 * as long as it takes. The guide never skips the step and never ends over
 * it, and the player never scrolls the page to look for it:
 * - The user may only be on another page. A step on the invoices page has
 *   no element on the customers page, and looks from here exactly as a step
 *   whose button the app removed. A guide that skipped or ended once a wait
 *   ran out would run through its steps, or end, while its user read
 *   another page for ten seconds.
 * - A skipped step shows the user a later instruction without the one it
 *   follows. Nothing is better than a step out of order.
 * - Its element may come and go, as a button on a carousel's slide does:
 *   the step shows and hides with it. Each absence has its own wait, so one
 *   that keeps coming back never runs its wait out.
 * - Its element may not be drawn yet, as a row of a long list isn't until
 *   the user scrolls to it. The step shows when they do. Scrolling a list
 *   to find a row would move the user's page under them.
 *
 * Once a wait has run out the caller is told, so that the guide's author
 * can be (`onTimedOut`). The cost: a guide waiting at a step that never
 * comes holds back the guides behind it in that tab.
 */
export function play(host: Host, flows: readonly unknown[], options: PlayOptions = {}): Player {
  const view = host.element.ownerDocument.defaultView;
  // A document with no window draws nothing.
  if (!view) return { at: undefined, stop: () => undefined };

  const { labels: words, store: given, onChange, onTimedOut, ...anchoring } = options;
  const labels = { ...defaultLabels, ...words };
  const store = given === undefined ? storeOf(view) : (given ?? undefined);
  const playable = flows.filter((flow): flow is Flow => refusalOf(flow) === undefined);

  let kept = readKept(store);
  const keep = (next: Kept): void => {
    kept = next;
    writeKept(store, kept);
  };

  const resumed = kept.at && playable.find((flow) => flow.id === kept.at?.flow);
  const flow = resumed ?? playable.find((candidate) => !kept.ended.includes(candidate.id));
  if (!flow) return { at: undefined, stop: () => undefined };

  let at: Place | undefined;
  let shown: Shown | undefined;

  /** Whether keyboard focus is on something of the guide's. */
  const focusInGuide = (): boolean => host.root.activeElement !== null;

  const end = (): void => {
    shown?.remove();
    shown = undefined;
    at = undefined;
    keep({ ended: [...kept.ended.filter((id) => id !== flow.id), flow.id] });
    onChange?.(undefined);
  };

  const show = (index: number, focus: boolean): void => {
    const step = flow.steps[index];
    if (!step) {
      end();
      return;
    }
    const place = { flow: flow.id, step: step.id };
    at = place;
    keep({ at: place, ended: kept.ended });

    const moveOn = (): void => {
      // Stale: the step was already left, by this press or another.
      if (at !== place) return;
      const focusNext = focusInGuide();
      shown?.remove();
      shown = undefined;
      show(index + 1, focusNext);
    };
    const endHere = (): void => {
      if (at === place) end();
    };
    // Whether the step's wait has run out and its element hasn't come since.
    let late = false;
    const last = index === flow.steps.length - 1;
    const next: Control = { label: last ? labels.done : labels.next, press: moveOn };
    const close: Control = { label: labels.close, press: endHere };

    shown = showStep(host, step, {
      anchoring,
      next,
      close,
      focus,
      heard: (outcome) => {
        // The step goes on waiting, and shows if its element does come: the
        // engine keeps looking after a wait has run out. It says so at every
        // look until then, and the caller is told once.
        const out = outcome.status === "abstained" && outcome.reason === "timed_out";
        if (out && !late) onTimedOut?.(place);
        late = out;
      },
    });
    onChange?.(place);
  };

  const first = resumed ? flow.steps.findIndex((step) => step.id === kept.at?.step) : 0;
  // A step that has left the flow since, as an edit takes one out: from the top.
  show(Math.max(first, 0), false);

  return {
    get at() {
      return at;
    },
    stop() {
      shown?.remove();
      shown = undefined;
      at = undefined;
    },
  };
}

/** What a step is shown with, whatever its kind. */
interface Showing {
  /** `anchor`'s own options, as the caller of `play` gave them. */
  readonly anchoring: AnchorOptions;
  readonly next: Control;
  readonly close: Control;
  readonly focus: boolean;
  readonly heard: (outcome: Anchoring["outcome"]) => void;
}

function showStep(
  host: Host,
  step: Step,
  { anchoring, next, close, focus, heard }: Showing,
): Shown {
  if (step.type === "modal") {
    return showModal(host, step, { next, closeLabel: close.label, onClose: close.press });
  }
  const byClick = step.advance === "target_click";
  const options = {
    ...anchoring,
    controls: byClick ? { close } : { next, close },
    focus,
    onOutcome: heard,
    ...(byClick ? { onTargetClick: next.press } : {}),
  };
  return step.type === "tooltip"
    ? showTooltip(host, step, options)
    : showBeacon(host, step, options);
}
