// The player: starts the flow that is for this page and this user, shows its
// steps one at a time, in order, moves on when a step's condition is met,
// ends when the user says so, and carries on from the same step on the next
// page.
import { pageOnRoute, type AnchorOptions, type Anchoring } from "@odux/engine-web";
import type { Flow, Step } from "@odux/flow-schema";
import { watchAddress } from "./address.ts";
import { showBeacon } from "./beacon.ts";
import type { Control } from "./controls.ts";
import { addEnded, browserStoreOf, readEnded, type Ended, type How } from "./ended.ts";
import type { Hidden } from "./hidden.ts";
import type { Host } from "./host.ts";
import { showModal } from "./modal.ts";
import { readKept, storeOf, writeKept, type Kept, type Place, type Store } from "./progress.ts";
import { refusalOf } from "./refuse.ts";
import { failedRule, namesOf, type Audience, type FailedRule, type User } from "./targeting.ts";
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
export interface PlayOptions extends Omit<AnchorOptions, "user"> {
  /** The words on the buttons. One left out keeps its English. */
  readonly labels?: Partial<Labels>;
  /**
   * What the app has said of its signed-in user, where it already has when
   * the guide is played. `identify` on the player takes what it says later.
   * Left out, nobody has said who the user is.
   */
  readonly user?: User;
  /**
   * Where the user's place is kept between pages. The tab's own storage
   * when left out (progress.ts), and nowhere when null.
   */
  readonly store?: Store | null;
  /**
   * Where the flows the user has ended for good are kept: the ones they
   * completed and the ones they dismissed. The browser's own storage for the
   * site when left out (ended.ts), and nowhere when null: an ended flow is
   * then known to the tab alone.
   */
  readonly ended?: Store | null;
  /** Told the step now on screen each time it changes, and undefined once the guide has ended. */
  readonly onChange?: (at: Place | undefined) => void;
  /**
   * Told each thing the engine says of the step on screen: its element,
   * flagged or not, or why it shows nothing.
   */
  readonly onOutcome?: (at: Place, outcome: Anchoring["outcome"]) => void;
  /**
   * Told when the step on screen has gone its wait without its element, and
   * so may never show (`timed_out` in engine-core's outcome.ts): once for
   * each wait that ran out. The guide goes on waiting at that step. This is
   * how its author gets to hear that it did.
   */
  readonly onTimedOut?: (at: Place) => void;
  /**
   * Told when the step on screen has had its element for its wait and the
   * user still couldn't see it, and why: something is over it, or a box
   * around it shows none of it (hidden.ts). Once for each wait that ran
   * out, and the guide goes on waiting at that step, as it does for an
   * element that isn't there. Never told of an element the user scrolled
   * away from.
   */
  readonly onHidden?: (at: Place, why: Hidden) => void;
}

/** A flow that can't start now, and the first of its rules that says so. */
export interface HeldBack extends FailedRule {
  /** The flow's id. */
  readonly flow: string;
}

/** The guides of a page, being played. */
export interface Player {
  /** The step on screen, or undefined when no guide is playing. */
  readonly at: Place | undefined;
  /**
   * The flows a rule keeps from starting now, each with the first of its
   * rules that fails: what answers "why isn't my guide showing". Not the
   * one playing, nor one that has ended.
   */
  readonly heldBack: readonly HeldBack[];
  /**
   * Takes what the app says of its signed-in user, whenever it says so: at
   * sign-in, or once it has loaded the user's profile. A flow that waited to
   * know its user starts if it is for this one, and a step on a control named
   * after the user is looked for under their own name.
   */
  identify(user: User | undefined): void;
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

/** The guide on the page. */
interface Playing {
  readonly flow: Flow;
  /** The step on screen, as it is drawn. */
  shown: Shown;
  /**
   * Draws the step on screen again, with what the engine is now told of the
   * user. Nothing for a step that points at no element.
   */
  readonly again: () => void;
}

/**
 * Plays the user's guide on the page: one flow, one step at a time.
 *
 * **Which flow.** One guide plays at a time. The one the user is in the
 * middle of carries on. Otherwise the first of `flows` starts that the user
 * hasn't ended and whose rules all hold, so their order is their priority,
 * and the others wait: none starts on the page where another has just
 * ended. A flow that holds anything this runtime doesn't know is left out
 * whole (refuse.ts).
 *
 * **Who it is for.** A flow's rules say where it starts and for whom
 * (`targeting`, read in targeting.ts): on which pages, for users with which
 * attributes, and after which other flows. They are held again each time
 * something they read changes: the page's address, with or without a page
 * load, and what the app says of its user. So a flow for the settings
 * starts when the user gets there, and a flow for admins once the app has
 * said this user is one.
 *
 * The rules decide whether a guide starts. One that has started plays to
 * its end, wherever its steps are: a guide that starts on the overview has
 * steps on other pages, and a rule that named its first page would end it at
 * its second step. The cost: a guide half way through carries on in its tab
 * for whoever signs in there next.
 *
 * **Moving on.** A step moves on in one of two ways, as the flow says
 * (`advance`). By its button, "Next", or "Done" on the last step, which a
 * modal always has. Or by a click on the step's own element, which the page
 * still gets: the step that says "open your invoices" moves on when the user
 * does. Nothing else moves it: not a click elsewhere, not a key, not the
 * page changing under it.
 *
 * **Ending.** Every step has a cross, and a modal Escape too. Either ends
 * the guide there, which dismisses it: no later step shows. Moving on from
 * the last step ends it the same way, and that alone completes it. A guide
 * its user has dismissed or completed never starts for them again: not in
 * this tab, not in another, and not on a later visit, for as long as the
 * browser keeps what it is told (ended.ts). Another flow's rule can ask for
 * either. A user who closed a guide and gets it again the next day is the
 * complaint this answers. The cost: nothing brings a guide back to a user
 * who closed it by mistake.
 *
 * A guide that was ended in another tab while this one was in the middle of
 * it carries on here until this tab loads a page, and not after.
 *
 * **One step at a time.** The step before is taken off the page, and its
 * anchoring stopped, before the next is shown. When the guide ends, nothing
 * of it is left: no element, no observer, no timer, no listener. While a
 * flow waits for its page or its user, one observer and one listener read
 * the page's address (address.ts), and nothing once no flow is left to wait.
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
  const document = host.element.ownerDocument;
  const view = document.defaultView;
  // A document with no window draws nothing.
  if (!view) {
    return { at: undefined, heldBack: [], identify: () => undefined, stop: () => undefined };
  }

  const {
    labels: words,
    user: first,
    store: given,
    ended: givenEnded,
    onChange,
    onOutcome,
    onTimedOut,
    onHidden,
    ...anchoring
  } = options;
  const labels = { ...defaultLabels, ...words };
  const store = given === undefined ? storeOf(view) : (given ?? undefined);
  const browser = givenEnded === undefined ? browserStoreOf(view) : (givenEnded ?? undefined);
  const playable = flows.filter((flow): flow is Flow => refusalOf(flow) === undefined);

  let kept = readKept(store);
  const keep = (next: Kept): void => {
    kept = next;
    writeKept(store, kept);
  };

  let user = first;
  // The flows ended on this page, for a browser that keeps none.
  const here: Record<How, string[]> = { completed: [], dismissed: [] };
  /** Every flow the user is known to have ended for good, in this browser or on this page. */
  const everEnded = (): Ended => {
    const inBrowser = readEnded(browser);
    return {
      completed: [...inBrowser.completed, ...here.completed],
      dismissed: [...inBrowser.dismissed, ...here.dismissed],
    };
  };
  const audience = (ended: Ended): Audience => ({
    onRoute: (pattern) => pageOnRoute(document, pattern),
    user,
    ...ended,
  });

  let stopped = false;
  let at: Place | undefined;
  let playing: Playing | undefined;
  // Set where a guide has just ended, until the page's address changes.
  let endedHere = false;
  let unwatch: (() => void) | undefined;

  /** Whether the user has ended a flow, in this tab or for good. */
  const over = (flow: string, { completed, dismissed }: Ended): boolean =>
    kept.ended.includes(flow) || completed.includes(flow) || dismissed.includes(flow);

  /** The flows that could still start. */
  const waiting = (ended: Ended): Flow[] => playable.filter((flow) => !over(flow.id, ended));

  /** Whether keyboard focus is on something of the guide's. */
  const focusInGuide = (): boolean => host.root.activeElement !== null;

  /** Plays a flow from one of its steps. */
  const run = (flow: Flow, from: number): void => {
    unwatch?.();
    unwatch = undefined;

    const end = (completed: boolean): void => {
      playing?.shown.remove();
      playing = undefined;
      at = undefined;
      keep({ ended: [...kept.ended.filter((id) => id !== flow.id), flow.id] });
      const how = completed ? "completed" : "dismissed";
      here[how].push(flow.id);
      addEnded(browser, flow.id, how);
      endedHere = true;
      onChange?.(undefined);
      start();
    };

    const show = (index: number, focus: boolean): void => {
      const step = flow.steps[index];
      if (!step) {
        end(true);
        return;
      }
      const place = { flow: flow.id, step: step.id };
      at = place;
      keep({ at: place, ended: kept.ended });

      const moveOn = (): void => {
        // Stale: the step was already left, by this press or another.
        if (at !== place) return;
        const focusNext = focusInGuide();
        playing?.shown.remove();
        playing = undefined;
        show(index + 1, focusNext);
      };
      const endHere = (): void => {
        if (at === place) end(false);
      };
      // Whether the step's wait has run out and its element hasn't come since.
      let late = false;
      const last = index === flow.steps.length - 1;
      const next: Control = { label: last ? labels.done : labels.next, press: moveOn };
      const close: Control = { label: labels.close, press: endHere };

      const draw = (withFocus: boolean): Shown => {
        const names = namesOf(user);
        return showStep(host, step, {
          anchoring: names ? { ...anchoring, user: names } : anchoring,
          next,
          close,
          focus: withFocus,
          heard: (outcome) => {
            onOutcome?.(place, outcome);
            // The step goes on waiting, and shows if its element does come: the
            // engine keeps looking after a wait has run out. It says so at every
            // look until then, and the caller is told once.
            const out = outcome.status === "abstained" && outcome.reason === "timed_out";
            if (out && !late) onTimedOut?.(place);
            late = out;
          },
          hidden: (why) => onHidden?.(place, why),
        });
      };
      const drawn: Playing = {
        flow,
        shown: draw(focus),
        again: () => {
          if (step.type === "modal" || playing !== drawn) return;
          const withFocus = focusInGuide();
          drawn.shown.remove();
          drawn.shown = draw(withFocus);
        },
      };
      playing = drawn;
      onChange?.(place);
    };

    show(from, false);
  };

  /**
   * Starts the flow that is due, where none is playing: the one the user is
   * in the middle of, else the first they haven't ended and whose rules all
   * hold. Where none can start yet, the page's address is watched for as long
   * as one could.
   */
  function start(): void {
    if (stopped || playing) return;
    const ended = everEnded();
    const resumed = kept.at && playable.find((flow) => flow.id === kept.at?.flow);
    // One the user ended in another tab since isn't carried on with.
    if (resumed && !over(resumed.id, ended)) {
      const index = resumed.steps.findIndex((step) => step.id === kept.at?.step);
      // A step that has left the flow since, as an edit takes one out: from the top.
      run(resumed, Math.max(index, 0));
      return;
    }
    const now = audience(ended);
    const due = endedHere
      ? undefined
      : waiting(ended).find((flow) => failedRule(flow.targeting, now) === undefined);
    if (due) {
      run(due, 0);
      return;
    }
    if (waiting(ended).length === 0) {
      unwatch?.();
      unwatch = undefined;
      return;
    }
    unwatch ??= watchAddress(document, () => {
      endedHere = false;
      start();
    });
  }

  start();

  return {
    get at() {
      return at;
    },
    get heldBack() {
      if (stopped) return [];
      const ended = everEnded();
      const now = audience(ended);
      return waiting(ended).flatMap((flow) => {
        const failed = flow === playing?.flow ? undefined : failedRule(flow.targeting, now);
        return failed ? [{ flow: flow.id, ...failed }] : [];
      });
    },
    identify(next) {
      const before = namesOf(user);
      user = next;
      if (!playing) {
        start();
        return;
      }
      // A step on a control named after the user is looked for again, under
      // the name the app has now given.
      if (!sameNames(before, namesOf(next))) playing.again();
    },
    stop() {
      stopped = true;
      unwatch?.();
      unwatch = undefined;
      playing?.shown.remove();
      playing = undefined;
      at = undefined;
    },
  };
}

/** Whether two sets of the attributes the engine is told hold the same. */
function sameNames(
  a: Readonly<Record<string, string>> | undefined,
  b: Readonly<Record<string, string>> | undefined,
): boolean {
  const [one, other] = [Object.entries(a ?? {}), b ?? {}];
  return (
    one.length === Object.keys(other).length && one.every(([name, value]) => other[name] === value)
  );
}

/** What a step is shown with, whatever its kind. */
interface Showing {
  /** `anchor`'s own options, as the caller of `play` gave them. */
  readonly anchoring: AnchorOptions;
  readonly next: Control;
  readonly close: Control;
  readonly focus: boolean;
  readonly heard: (outcome: Anchoring["outcome"]) => void;
  readonly hidden: (why: Hidden) => void;
}

function showStep(
  host: Host,
  step: Step,
  { anchoring, next, close, focus, heard, hidden }: Showing,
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
    onHidden: hidden,
    ...(byClick ? { onTargetClick: next.press } : {}),
  };
  return step.type === "tooltip"
    ? showTooltip(host, step, options)
    : showBeacon(host, step, options);
}
