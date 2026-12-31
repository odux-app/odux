// The player: starts the flow that is for this page and this user, shows its
// steps one at a time, in order, moves on when a step's condition is met,
// ends when the user says so, and carries on from the same step on the next
// page.
import { pageOnRoute, tuningOf, type AnchorOptions, type Anchoring } from "@odux/engine-web";
import type { ChecklistStep, Flow, ResourceCentreStep, Step, Theme } from "@odux/flow-schema";
import { watchAddress } from "./address.ts";
import { showBanner } from "../steps/banner.ts";
import { showBeacon } from "../steps/beacon.ts";
import { showChecklist, type ChecklistLine } from "../steps/checklist.ts";
import type { Control } from "../ui/controls.ts";
import { addEnded, browserStoreOf, readEnded, type Ended, type How } from "../progress/ended.ts";
import type { Hidden } from "../ui/hidden.ts";
import type { Host } from "../ui/host.ts";
import { showModal } from "../steps/modal.ts";
import { onThisPlatform } from "../flows/platform.ts";
import {
  readKept,
  storeOf,
  writeKept,
  type Kept,
  type Place,
  type Store,
} from "../progress/progress.ts";
import { refusalOf } from "../flows/refuse.ts";
import { showResources, type ResourceLine } from "../steps/resources.ts";
import { readShown, type ShownAt } from "./shown.ts";
import {
  failedRule,
  namesOf,
  nextMoment,
  type Audience,
  type FailedRule,
  type User,
} from "./targeting.ts";
import { showTooltip } from "../steps/tooltip.ts";

/** The words on a guide's buttons. */
export interface Labels {
  /** The button that moves on to the next step. */
  readonly next: string;
  /** The same button on a flow's last step. */
  readonly done: string;
  /** What a screen reader hears the cross that ends the guide called. */
  readonly close: string;
  /** What a screen reader hears the tick of a checklist's done item called. */
  readonly completed: string;
  /** What a screen reader hears after the words of a resource centre's line that opens a page. */
  readonly newTab: string;
}

const defaultLabels: Labels = {
  next: "Next",
  done: "Done",
  close: "Close",
  completed: "Completed",
  newTab: "Opens in a new tab",
};

/**
 * What `play` takes on top of what `anchor` takes, which it passes on for
 * every step. A flow that delivers weights or thresholds of its own
 * (`engine`) has its steps looked for by those, in place of the ones given
 * here.
 */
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
  /**
   * The time it is, in milliseconds since 1970, which a flow's start and
   * stop dates are held against. The device's clock when left out. A caller
   * that knows the API's time gives that, counted on by the device's: a
   * device's clock may be a day out.
   */
  readonly now?: () => number;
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
  /**
   * Told each thing the engine says of the element a flow reads one of its
   * user's attributes from (`shownAttributes`): found, flagged or not, or
   * why it isn't, which is why a rule on that attribute holds the flow
   * back. Never what the element shows.
   */
  readonly onShown?: (at: ShownAt, outcome: Anchoring["outcome"]) => void;
}

/** A flow that can't start now, and the first of its rules that says so. */
export interface HeldBack extends FailedRule {
  /** The flow's id. */
  readonly flow: string;
}

/** The guides of a page, being played. */
export interface Player {
  /** The step of the guide on screen, or undefined when no guide is playing. */
  readonly at: Place | undefined;
  /** The step each flow playing beside the guide is at: a hotspot, a banner. */
  readonly beside: readonly Place[];
  /**
   * The flows a rule keeps from starting now, each with the first of its
   * rules that fails: what answers "why isn't my guide showing". Not one
   * that is playing, nor one that has ended.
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
   * Takes the page's flows again, as the API now gives them: a flow
   * published, changed or taken down while the page was open. What is on
   * screen of a flow that is the same as it was stays as it is drawn. A flow
   * that changed is drawn again at the step it was at, and one that is gone
   * is taken off the page, as a page load would have it.
   */
  update(flows: readonly unknown[]): void;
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
  /**
   * Draws again what it shows of the page's flows: a checklist's ticks, and
   * the lines of a resource centre.
   */
  refresh?(): void;
  /** Opens what it holds closed, as a checklist holds its list, for a user who asked for it. */
  open?(focus: boolean): void;
}

/** A flow on the page. */
interface Playing {
  readonly flow: Flow;
  /** The step on screen, as it is drawn. */
  shown: Shown;
  /**
   * Draws the step on screen again, with what the engine is now told of the
   * user. Nothing for a step that points at no element, nor where the
   * engine would be told what it was.
   */
  readonly again: () => void;
}

/** Where one flow is playing: the guide's turn, or a place of its own beside the guide. */
interface Lane {
  /** The step on screen, or undefined when the lane's flow isn't playing. */
  at: Place | undefined;
  playing: Playing | undefined;
}

/**
 * Plays the user's guide on the page: one flow, one step at a time.
 *
 * **Which flow.** One guide plays at a time. The one the user is in the
 * middle of carries on. Otherwise the first of `flows` starts that the user
 * hasn't ended and whose rules all hold, so their order is their priority,
 * and the others wait: none starts on the page where another has just
 * ended. A flow that says it plays only on request (`plays`) is never one
 * of them: it starts when its user picks it from a checklist or a resource
 * centre, and at no other time. A flow that holds anything this runtime doesn't know is left
 * out whole (refuse.ts).
 *
 * **Who it is for.** A flow's rules say where it starts and for whom
 * (`targeting`, read in targeting.ts): on which pages, for users with which
 * attributes, and after which other flows. They are held again each time
 * something they read changes: the page's address, with or without a page
 * load, and what the app says of its user. So a flow for the settings
 * starts when the user gets there, and a flow for admins once the app has
 * said this user is one.
 *
 * **What the page shows of its user.** A flow can say where the page shows
 * an attribute the app's developer never passed, such as the plan's name in
 * the sidebar (`shownAttributes`, read in shown.ts). For that flow, the
 * text there is the attribute: its rules are held against it, and again
 * whenever it changes, and its steps' labels made of the user's data are
 * looked for under it. What the app passes under the same name isn't read
 * for that flow, found or not: its rules were written against the words on
 * the page, and the app's own value may be another word for the same plan.
 * A rule that said "not Enterprise plan" would hold for every user of an app
 * that passes `enterprise`. Where the element isn't found, or shows
 * nothing, the flow has no value and the rule doesn't hold.
 *
 * The rules decide whether a guide starts. One that has started plays to
 * its end, wherever its steps are: a guide that starts on the overview has
 * steps on other pages, and a rule that named its first page would end it at
 * its second step. The cost: a guide half way through carries on in its tab
 * for whoever signs in there next.
 *
 * **From one date until another.** A flow with a start and a stop date (a
 * `schedule` rule) is held to the time the caller gives, and its rules are
 * held again at the moment each date comes: a guide for a launch starts on
 * the page its user has had open since the morning, with no page load. A
 * stop date is a rule like the others, so a guide on screen when it passes
 * plays to its end, and a banner goes.
 *
 * **Beside the guide.** A flow that says it plays alongside the others
 * (`plays`) takes no turn: it is on the page whenever its rules hold,
 * whatever else is playing, and nothing waits for it. That is a hotspot, a
 * beacon that stays on its element for days, and a banner: neither may hold
 * a guide back, and a guide in the middle of its steps is no reason to keep
 * either from a user.
 *
 * Its rules say where it shows, and not only where it starts: it is taken
 * off the page when they stop holding, and is back, at the step it was at,
 * when they hold again. A guide walks its user from page to page, so its
 * rules can only say where it starts. A banner for the billing page that
 * followed its user to every other page would be a banner for the whole
 * app. Each is otherwise played as a guide is: its steps in order, one at a
 * time, until its user ends it, and never again after that.
 *
 * **A checklist.** A flow with a checklist step plays beside the others
 * too, whatever it says: it lists guides, and taking the guide's turn it
 * would hold back every one it lists. Each of its lines is one of the
 * page's guides, ticked once its user has completed that flow, however the
 * flow started, and never for a flow they dismissed: closing a guide isn't
 * doing it. An item whose flow isn't among the page's guides is left out,
 * unless it is ticked.
 *
 * Picking a line starts its guide from its first step, whatever the guide's
 * rules say, and for a user who has ended it before: the checklist is where
 * a user who closed a guide finds it again. It takes the turn of a guide on
 * screen, which is put aside as neither completed nor dismissed and starts
 * again, from its first step, when its own rules next hold. A guide started
 * this way carries on after a page load as any guide does, though its user
 * ended it before, and is ended again as its user ends it. Completed counts
 * for good: a guide closed and later done to its end is completed and no
 * longer dismissed, and one done and later closed on a second look is still
 * completed (ended.ts).
 *
 * The checklist's own flow is completed by the button it shows once every
 * line is ticked, and dismissed by its cross.
 *
 * **A resource centre.** A flow with a resource centre step plays beside
 * the others as a checklist does, and for the same reason. It is where a
 * user who wants help looks, so nothing ends it: it is on the page wherever
 * its flow's rules hold. Each of its lines is a page it opens, or one of
 * the page's flows. A flow is a line only while every rule of that flow but
 * the ones on the page's route holds for this user now: who they are, what
 * they have completed or dismissed, and the dates. A rule on the route says
 * where a flow starts by itself, and a user who looks in the resource
 * centre is asking for it here. A flow its user has ended is a line too:
 * this is where they find it again. What a listed flow reads of its user
 * from the page is read for as long as it is listed, ended or not.
 *
 * Picking a guide's line starts it as a checklist's line does. Picking a
 * flow that plays beside the guide, as a checklist does, puts it on the
 * page where it wasn't: on a page its own rules keep it from, and though
 * its user ended it before. It then stays in that tab, on every page,
 * until its user ends it again, and a checklist opens its list.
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
 * its user has dismissed or completed never starts by itself for them
 * again: not in this tab, not in another, and not on a later visit, for as
 * long as the browser keeps what it is told (ended.ts). Another flow's rule
 * can ask for either. A user who closed a guide and gets it again the next
 * day is the complaint this answers. A user who closed one by mistake finds
 * it again only where its author listed it in a checklist.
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
 * takes focus, since that button is gone, and so does the first step of a
 * guide picked from a checklist or a resource centre with the keyboard, and
 * the button of a checklist picked that way. A step reached any other way
 * leaves focus where the user has it.
 *
 * **The engine's values.** A flow may deliver the weights and thresholds
 * its steps are looked for by (`engine`, read by `tuningOf`), so that a
 * tuning reaches a snippet installed years ago. They stand in for the ones
 * this player was given and the engine was built with, value by value, for
 * that flow's steps alone, and a value the engine can't use changes
 * nothing.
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
    return {
      at: undefined,
      beside: [],
      heldBack: [],
      identify: () => undefined,
      update: () => undefined,
      stop: () => undefined,
    };
  }

  const {
    labels: words,
    user: first,
    store: given,
    ended: givenEnded,
    now: clock = Date.now,
    onChange,
    onOutcome,
    onTimedOut,
    onHidden,
    onShown,
    ...anchoring
  } = options;
  const labels = { ...defaultLabels, ...words };
  const store = given === undefined ? storeOf(view) : (given ?? undefined);
  const browser = givenEnded === undefined ? browserStoreOf(view) : (givenEnded ?? undefined);
  /** Every flow this runtime plays, in the order of their priority. */
  let playable: readonly Flow[] = [];
  /**
   * The flows that play beside the others. One with a checklist or a
   * resource centre does, whatever it says: it lists guides, and taking the
   * turn it would hold every one of them back.
   */
  let alongside: readonly Flow[] = [];
  /** The flows that start only when their user asks for one, by picking it in a checklist or a resource centre. */
  let onRequest: readonly Flow[] = [];
  /** The flows that take their turn by themselves, in the order of their priority. */
  let inTurn: readonly Flow[] = [];
  /** Every flow that plays in the guide's turn, however it starts. */
  let guides: readonly Flow[] = [];
  /** The flows that a resource centre of the page names, which it lists while their rules hold. */
  let listed: readonly Flow[] = [];
  /** Each flow as it was last given, as text, with the flow that is played for it. */
  let taken = new Map<string, { readonly text: string; readonly flow: Flow }>();
  /**
   * Takes the flows as they are now given. One that is the same, letter for
   * letter, as the one given before under its id is the flow it already
   * was: whatever plays of it knows it by that.
   */
  const take = (next: readonly unknown[]): void => {
    const before = taken;
    taken = new Map();
    playable = next
      .filter((flow): flow is Flow => refusalOf(flow) === undefined)
      .flatMap((raw) => {
        const text = JSON.stringify(raw);
        const had = before.get(raw.id);
        // Each as the web plays it: its steps on other platforms' elements left out (platform.ts).
        const flow = had?.text === text ? had.flow : onThisPlatform(raw);
        if (!flow) return [];
        taken.set(raw.id, { text, flow });
        return [flow];
      });
    alongside = playable.filter(
      (flow) =>
        flow.plays === "alongside" ||
        flow.steps.some((step) => step.type === "checklist" || step.type === "resource_centre"),
    );
    const named = alongside.flatMap((flow) =>
      flow.steps.flatMap((step) =>
        step.type === "resource_centre"
          ? step.items.flatMap((item) => (item.type === "flow" ? [item.flowId] : []))
          : [],
      ),
    );
    listed = playable.filter((flow) => named.includes(flow.id));
    onRequest = playable.filter((flow) => flow.plays === "on_request" && !alongside.includes(flow));
    inTurn = playable.filter((flow) => !alongside.includes(flow) && !onRequest.includes(flow));
    guides = [...inTurn, ...onRequest];
  };
  take(flows);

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
    const completed = [...inBrowser.completed, ...here.completed];
    return {
      completed,
      // Completed counts for good, as in the browser's store (ended.ts).
      dismissed: [...inBrowser.dismissed, ...here.dismissed].filter(
        (id) => !completed.includes(id),
      ),
    };
  };
  let stopped = false;

  /**
   * What a flow's elements are looked for by: the flow's own weights and
   * thresholds, where it delivers any, over the caller's and then the
   * engine's. A tuning is delivered to replace what an installed snippet was
   * built or set up with.
   */
  const lookingBy = (flow: Flow): AnchorOptions => {
    const tuned = tuningOf(flow.engine);
    return {
      ...anchoring,
      weights: { ...anchoring.weights, ...tuned.weights },
      thresholds: { ...anchoring.thresholds, ...tuned.thresholds },
    };
  };

  /** What the flows read of the user from the page. */
  const onPage = readShown(document, {
    lookingBy,
    onChange: () => {
      if (stopped) return;
      start();
      lookAgain();
    },
    onOutcome: onShown,
  });

  /**
   * What a flow knows of the user: what the app said, with what the page
   * shows in place of each attribute the flow reads there, found or not.
   */
  const userOf = (flow: Flow): User | undefined => {
    const shown = onPage.of(flow);
    if (shown.size === 0) return user;
    const passed = Object.entries(user ?? {}).filter(([attribute]) => !shown.has(attribute));
    const read = [...shown].filter((entry): entry is [string, string] => entry[1] !== undefined);
    return Object.fromEntries([...passed, ...read]);
  };

  const audience = (ended: Ended, flow: Flow, now = clock()): Audience => ({
    onRoute: (pattern) => pageOnRoute(document, pattern),
    user: userOf(flow),
    ...ended,
    now,
  });

  /** The guide: the one flow that has the turn. */
  const turn: Lane = { at: undefined, playing: undefined };
  /** The flows playing beside it, by id. */
  const beside = new Map<string, Lane>();
  const lanes = (): Lane[] => [turn, ...beside.values()];
  /**
   * Looks again for each step on screen whose flow now knows its user by
   * other names: a step on a control named after the user is looked for
   * under the name just given.
   */
  const lookAgain = (): void => {
    for (const lane of lanes()) lane.playing?.again();
  };
  // Set where a guide has just ended, until the page's address changes.
  let endedHere = false;
  let unwatch: (() => void) | undefined;
  // The timer for the next start or stop date of a flow that could still start.
  let atNextDate: ReturnType<typeof setTimeout> | undefined;

  /** Whether the user has ended a flow, in this tab or for good. */
  const over = (flow: string, { completed, dismissed }: Ended): boolean =>
    kept.ended.includes(flow) || completed.includes(flow) || dismissed.includes(flow);

  /**
   * The flows that could still start, and the guide on screen that its user
   * asked for, which they may have ended before.
   */
  const waiting = (ended: Ended): Flow[] =>
    playable.filter((flow) => kept.asked === flow.id || !over(flow.id, ended));

  /**
   * The flows whose rules are still held, and so the ones that read what
   * the page shows of its user: the ones that could still start, and the
   * ones a resource centre lists by their rules, ended or not.
   */
  const watched = (ended: Ended): Flow[] => [...new Set([...waiting(ended), ...listed])];

  /** The flows asked for beside the guide, without this one. */
  const askedBut = (flow: string): string[] => kept.askedBeside.filter((id) => id !== flow);

  /** The places kept for the flows beside the guide, without this flow's. */
  const besideBut = (flow: string): Place[] => kept.beside.filter((place) => place.flow !== flow);

  /** Whether keyboard focus is on something of the guide's. */
  const focusInGuide = (): boolean => host.root.activeElement !== null;

  /**
   * A checklist's lines as they stand: each item with whether its user has
   * completed its flow, and what picking it does. An item whose flow this
   * page doesn't have as a guide starts nothing, and is left out unless it is
   * done: a line that can never be ticked would keep the list from ever
   * being finished.
   */
  const linesOf = (step: ChecklistStep): ChecklistLine[] => {
    const { completed } = everEnded();
    return step.items.flatMap((item) => {
      const done = completed.includes(item.flowId);
      const startable = guides.some((flow) => flow.id === item.flowId);
      if (!done && !startable) return [];
      const pick = (): void => {
        request(item.flowId);
      };
      return [{ label: item.label, done, ...(startable ? { pick } : {}) }];
    });
  };

  /**
   * A resource centre's lines as they stand: each page it opens, and each
   * flow of the page that every rule of the flow but the ones on the page's
   * route allows this user now. Never the centre's own flow.
   */
  const resourcesOf = (step: ResourceCentreStep): ResourceLine[] => {
    const ended = everEnded();
    return step.items.flatMap((item): ResourceLine[] => {
      if (item.type === "link") return [{ label: item.label, href: item.url }];
      const flow = playable.find((each) => each.id === item.flowId);
      if (!flow || flow.steps.includes(step)) return [];
      const rules = flow.targeting.filter((rule) => rule.type !== "route");
      if (failedRule(rules, audience(ended, flow)) !== undefined) return [];
      const pick = (): void => {
        request(flow.id);
      };
      return [{ label: item.label, pick }];
    });
  };

  /**
   * Plays a flow from one of its steps: in its turn, or in a lane of its own
   * beside the guide. `asked` where its user asked for it, with a button of
   * odux's, which keyboard focus then follows to its first step.
   */
  const run = (flow: Flow, from: number, lane: Lane, asked = false, focus = false): void => {
    const looking = lookingBy(flow);
    const end = (completed: boolean): void => {
      lane.playing?.shown.remove();
      lane.playing = undefined;
      lane.at = undefined;
      const ended = [...kept.ended.filter((id) => id !== flow.id), flow.id];
      if (lane === turn) {
        keep({ askedBeside: kept.askedBeside, beside: kept.beside, ended });
        endedHere = true;
      } else {
        beside.delete(flow.id);
        keep({ ...kept, askedBeside: askedBut(flow.id), beside: besideBut(flow.id), ended });
      }
      const how = completed ? "completed" : "dismissed";
      here[how].push(flow.id);
      addEnded(browser, flow.id, how);
      if (lane === turn) onChange?.(undefined);
      start();
    };

    const show = (index: number, focus: boolean): void => {
      const step = flow.steps[index];
      if (!step) {
        end(true);
        return;
      }
      const place = { flow: flow.id, step: step.id };
      lane.at = place;
      keep(
        lane === turn
          ? { ...kept, at: place, asked: asked ? flow.id : undefined }
          : { ...kept, beside: [...besideBut(flow.id), place] },
      );

      const moveOn = (): void => {
        // Stale: the step was already left, by this press or another.
        if (lane.at !== place) return;
        const focusNext = focusInGuide();
        lane.playing?.shown.remove();
        lane.playing = undefined;
        show(index + 1, focusNext);
      };
      const endHere = (): void => {
        if (lane.at === place) end(false);
      };
      // Whether the step's wait has run out and its element hasn't come since.
      let late = false;
      const last = index === flow.steps.length - 1;
      const next: Control = { label: last ? labels.done : labels.next, press: moveOn };
      const close: Control = { label: labels.close, press: endHere };

      // What the engine was told of the user when the step was last drawn.
      let names: ReturnType<typeof namesOf>;
      const draw = (withFocus: boolean): Shown => {
        names = namesOf(userOf(flow));
        return showStep(host, step, {
          anchoring: names ? { ...looking, user: names } : looking,
          theme: flow.theme,
          next,
          close,
          lines: linesOf,
          resources: resourcesOf,
          labels,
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
          if (!("target" in step) || lane.playing !== drawn) return;
          if (sameNames(names, namesOf(userOf(flow)))) return;
          const withFocus = focusInGuide();
          drawn.shown.remove();
          drawn.shown = draw(withFocus);
        },
      };
      lane.playing = drawn;
      if (lane === turn) onChange?.(place);
    };

    show(from, focus || (asked && focusInGuide()));
  };

  /**
   * Starts the flow its user asked for, whatever its rules say and though
   * they may have ended it before.
   *
   * A guide starts from its first step. It takes the turn of a guide on
   * screen, which is put aside as neither completed nor dismissed, and
   * starts again when its own rules next hold. Nothing for the one on
   * screen.
   *
   * A flow that plays beside the guide is put on the page where it isn't:
   * from its first step where its user ended it before, and otherwise from
   * the step kept for it. What it holds closed is opened, as a checklist's
   * list is.
   *
   * Nothing for a flow this page doesn't have.
   */
  function request(id: string): void {
    if (stopped) return;
    const flow = guides.find((each) => each.id === id);
    if (!flow) {
      const other = alongside.find((each) => each.id === id);
      if (other) requestBeside(other);
      return;
    }
    if (turn.playing?.flow === flow) return;
    turn.playing?.shown.remove();
    turn.playing = undefined;
    turn.at = undefined;
    // Asked for from here on, so that what the page shows of its user is
    // read before its first step looks for anything: a flow that has ended
    // reads nothing of the page.
    keep({ askedBeside: kept.askedBeside, beside: kept.beside, ended: kept.ended, asked: flow.id });
    onPage.watch(watched(everEnded()));
    run(flow, 0, turn, true);
    // The page's address and the next date are now watched as this guide needs.
    start();
  }

  function requestBeside(flow: Flow): void {
    // Read before anything is drawn: the button that was pressed for it is odux's.
    const focus = focusInGuide();
    if (!beside.get(flow.id)?.playing) {
      const ended = everEnded();
      const place = over(flow.id, ended)
        ? undefined
        : kept.beside.find((at) => at.flow === flow.id);
      keep({ ...kept, askedBeside: [...askedBut(flow.id), flow.id] });
      onPage.watch(watched(ended));
      const lane: Lane = { at: undefined, playing: undefined };
      beside.set(flow.id, lane);
      run(flow, place ? stepAt(flow, place) : 0, lane, false, focus);
    }
    beside.get(flow.id)?.playing?.shown.open?.(focus);
    start();
  }

  /** Where a flow carries on from: the step kept for it, or its first where that step has left it. */
  const stepAt = (flow: Flow, place: Place): number =>
    // A step that has left the flow since, as an edit takes one out: from the top.
    Math.max(
      flow.steps.findIndex((step) => step.id === place.step),
      0,
    );

  /**
   * Starts every flow that is due and isn't playing. In turn: the one the
   * user is in the middle of, else the first they haven't ended and whose
   * rules all hold. Beside it: each one whose rules hold, from the step kept
   * for it, and one whose rules have stopped holding is taken off the page.
   * The page's address is watched for as long as it could change which flows
   * are due. `focused` is the flow whose step had keyboard focus when it was
   * taken off the page to be drawn again, which its step takes back.
   */
  function start(focused?: string): void {
    if (stopped) return;
    const ended = everEnded();
    // One reading of the clock for the rules and for the timer set below. A
    // date that came between two readings would be before the one its rule
    // is held at and not after the one its timer is set from: nothing would
    // act on it until the next page load.
    const now = clock();
    // Before any rule is held: a flow that has ended reads nothing more,
    // unless a resource centre lists it.
    onPage.watch(watched(ended));
    const holds = (flow: Flow): boolean =>
      !over(flow.id, ended) && failedRule(flow.targeting, audience(ended, flow, now)) === undefined;

    if (!turn.playing) {
      const place = kept.at;
      const resumed = place && guides.find((flow) => flow.id === place.flow);
      const asked = resumed !== undefined && kept.asked === resumed.id;
      // One the user ended in another tab since isn't carried on with,
      // unless they asked for it: that one they may have ended long before.
      if (resumed && (asked || !over(resumed.id, ended))) {
        run(resumed, stepAt(resumed, place), turn, asked, focused === resumed.id);
      } else {
        const due = endedHere ? undefined : inTurn.find(holds);
        if (due) run(due, 0, turn);
      }
    }
    for (const flow of alongside) {
      // Asked of each as its turn in the list comes: one before it may have
      // ended as it started.
      const on = beside.get(flow.id);
      // One its user asked for is on the page whatever its rules say.
      const due = kept.askedBeside.includes(flow.id) || holds(flow);
      if (on && !due) {
        // Off the page, and not ended: its place stays kept for when it is back.
        on.playing?.shown.remove();
        on.playing = undefined;
        on.at = undefined;
        beside.delete(flow.id);
      }
      if (on || !due) continue;
      const place = kept.beside.find((at) => at.flow === flow.id);
      const lane: Lane = { at: undefined, playing: undefined };
      beside.set(flow.id, lane);
      run(flow, place ? stepAt(flow, place) : 0, lane, false, focused === flow.id);
    }

    // A flow in turn can start once the guide has ended, and then on another
    // page. One beside the guide comes and goes with its rules, and only a
    // rule on the page's route reads the address.
    const byAddress =
      alongside.some(
        (flow) => !over(flow.id, ended) && flow.targeting.some((rule) => rule.type === "route"),
      ) ||
      (!turn.playing && inTurn.some((flow) => !over(flow.id, ended)));
    if (!byAddress) {
      unwatch?.();
      unwatch = undefined;
    } else {
      unwatch ??= watchAddress(document, () => {
        endedHere = false;
        start();
      });
    }

    // A flow that has just ended may be an item of a checklist on the page,
    // and what a rule reads may have changed the lines of a resource centre.
    for (const lane of beside.values()) lane.playing?.shown.refresh?.();

    // The rules are held again when the next date of any of them comes: the
    // next after the reading they were held at. A timer that runs early by
    // the device's clock, or one cut short below, finds nothing due and is
    // set again.
    clearTimeout(atNextDate);
    const moments = waiting(ended).flatMap((flow) => nextMoment(flow.targeting, now) ?? []);
    atNextDate =
      moments.length > 0
        ? setTimeout(
            () => {
              start();
            },
            Math.min(Math.min(...moments) - now, longestTimer),
          )
        : undefined;
  }

  start();

  return {
    get at() {
      return turn.at;
    },
    get beside() {
      return Array.from(beside.values()).flatMap((lane) => lane.at ?? []);
    },
    get heldBack() {
      if (stopped) return [];
      const ended = everEnded();
      return waiting(ended).flatMap((flow) => {
        // The guide that plays is held back by no rule: its rules said where
        // it starts. A flow beside it is on the page only while its rules hold.
        // Nor is one that starts only when asked for, or that its user asked
        // for beside the guide: its rules aren't held.
        const playing =
          flow === turn.playing?.flow ||
          onRequest.includes(flow) ||
          kept.askedBeside.includes(flow.id);
        const failed = playing ? undefined : failedRule(flow.targeting, audience(ended, flow));
        return failed ? [{ flow: flow.id, ...failed }] : [];
      });
    },
    identify(next) {
      user = next;
      // A flow that starts now is drawn with what the app has just said.
      start();
      lookAgain();
    },
    update(next) {
      // A player that was stopped starts nothing below.
      take(next);
      const guide = turn.playing;
      let focused: string | undefined;
      for (const lane of lanes()) {
        const flow = lane.playing?.flow;
        if (!flow || playable.includes(flow)) continue;
        // Changed or gone: off the page, and not ended. Its place stays kept,
        // and the flow given in its place carries on from it below.
        const hadFocus = focusInGuide();
        lane.playing?.shown.remove();
        if (hadFocus && !focusInGuide()) focused = flow.id;
        lane.playing = undefined;
        lane.at = undefined;
        beside.delete(flow.id);
      }
      start(focused);
      // The guide was taken down, and nothing has started in its turn.
      if (guide && !turn.playing) onChange?.(undefined);
    },
    stop() {
      stopped = true;
      onPage.stop();
      unwatch?.();
      unwatch = undefined;
      clearTimeout(atNextDate);
      atNextDate = undefined;
      for (const lane of lanes()) {
        lane.playing?.shown.remove();
        lane.playing = undefined;
        lane.at = undefined;
      }
      beside.clear();
    },
  };
}

/**
 * The longest a browser's timer waits, a little under 25 days: one asked
 * for longer runs at once.
 */
const longestTimer = 2 ** 31 - 1;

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
  /** `anchor`'s own options: the caller's, with the weights and thresholds the step's flow delivers. */
  readonly anchoring: AnchorOptions;
  /** The flow's own look, where it has one. */
  readonly theme: Theme | undefined;
  readonly next: Control;
  readonly close: Control;
  /** A checklist's lines, as they stand each time it asks. */
  readonly lines: (step: ChecklistStep) => readonly ChecklistLine[];
  /** A resource centre's lines, as they stand each time it asks. */
  readonly resources: (step: ResourceCentreStep) => readonly ResourceLine[];
  /** The words a screen reader hears: a done line's tick, and a line that opens a page. */
  readonly labels: Labels;
  readonly focus: boolean;
  readonly heard: (outcome: Anchoring["outcome"]) => void;
  readonly hidden: (why: Hidden) => void;
}

function showStep(
  host: Host,
  step: Step,
  { anchoring, theme, next, close, lines, resources, labels, focus, heard, hidden }: Showing,
): Shown {
  if (step.type === "checklist") {
    return showChecklist(host, step, {
      lines: () => lines(step),
      controls: { next, close },
      doneLabel: labels.completed,
      focus,
      theme,
    });
  }
  if (step.type === "resource_centre") {
    // No buttons of the guide's: its user neither moves on from it nor ends it.
    return showResources(host, step, {
      lines: () => resources(step),
      newTabLabel: labels.newTab,
      focus,
      theme,
    });
  }
  if (step.type === "modal") {
    return showModal(host, step, { next, closeLabel: close.label, onClose: close.press, theme });
  }
  if (step.type === "banner") {
    return showBanner(host, step, { controls: { next, close }, focus, theme });
  }
  const byClick = step.advance === "target_click";
  const options = {
    ...anchoring,
    theme,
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
