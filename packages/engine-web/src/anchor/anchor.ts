import {
  defaultThresholds,
  rememberedLookalikes,
  resolve,
  scoreCandidates,
  scoreContenders,
  scoredSignals,
  type CandidateScore,
  type Resolved,
  type ResolveOptions,
  type ResolveOutcome,
} from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { timeBudget } from "./budget.ts";
import { candidatesIn, domCandidateProvider } from "../candidates/candidates.ts";
import { parentOrHost, renders } from "../dom/dom.ts";
import { routeFor, templateFor } from "../route/route.ts";
import { nearestStatedRoute } from "../route/route-attribute.ts";
import { readSignals } from "../signals/signals.ts";
import { watchPage, type Added } from "./watch.ts";

/** A step's hold on its element, kept up to date as the page changes. */
export interface Anchoring {
  /** What resolving the fingerprint comes to now. */
  readonly outcome: ResolveOutcome<Element>;
  /**
   * Stops watching the page, leaving nothing running. Safe to call more than
   * once, and from `onChange`.
   */
  stop(): void;
}

/** What `anchor` takes on top of what `resolve` takes. */
export interface AnchorOptions extends ResolveOptions {
  /**
   * Milliseconds the step may abstain before its outcome becomes
   * `timed_out`: from the start if its element isn't there yet, or from the
   * moment it was lost. 10 seconds when left out; Infinity never times out.
   */
  readonly wait?: number;
  /**
   * The share of the main thread that looking again may take on a page that
   * never stops changing, above 0 and up to 1. A tenth when left out, or
   * given as anything else: that is a step's, whose guide is on the screen
   * and waits for it. What is looked for all day on every page, as an
   * attribute a flow reads from the page is, asks for a hundredth: nobody
   * waits for it, and a user who isn't in the flow's segment pays for it
   * too.
   *
   * What is saved up during quiet spells is in proportion: 100 ms for a
   * tenth, 10 ms for a hundredth. A page that loads changes for a second or
   * two, and 100 ms of looking in that second is a tenth of it, whatever
   * the share over time.
   */
  readonly share?: number;
}

/**
 * How long a step waits for its element unless told otherwise. Core Web
 * Vitals already count a page as slow when its main content takes more than
 * 4 seconds, so 10 covers a slow API on a slow connection. Timing out stops
 * nothing: the element is still found if it comes.
 */
const defaultWait = 10_000;

/**
 * Re-resolving may take this share of the main thread on a page that never
 * stops changing, unless told otherwise (`share`): a tenth, which on a
 * low-end phone, where resolving a page of 5,000 elements takes about 40 ms,
 * is one re-resolve every 400 ms.
 */
const defaultShare = 0.1;

/**
 * Milliseconds of re-resolving saved up during quiet spells, so that a burst
 * of changes after one is handled at once: a re-render on submit and another
 * when the server answers. For a tenth of the main thread, and in
 * proportion for another share.
 */
const reserve = 100;

/**
 * Resolves the fingerprint on the page, then keeps the outcome current as
 * the page changes, until `stop` is called. Each time what it points at
 * changes, `onChange` gets the new outcome: another element, resolved or
 * abstained, another tier, flagged or not, or another reason to abstain.
 *
 * Single-page apps re-render constantly, and a step's element can be replaced
 * by an identical new node a second after it was found. Each re-resolve
 * applies the rules of the first, with the same options, so a step whose
 * element is gone for good doesn't settle for the next best on its score.
 * It abstains, unless a selector recorded at capture finds another element
 * that isn't a remembered lookalike, which it follows, flagged for the
 * author, as a selector-based DAP would.
 *
 * Changes are gathered once per animation frame, and then:
 * - While the step points at an element, it stays put while that element is
 *   on the page, renders, and scores against the fingerprint exactly as it
 *   did. Otherwise the fingerprint is resolved again: when the element has
 *   been removed or hidden, when the framework reused its node for something
 *   else, or when the route changed.
 * - Elements added anywhere are scored on their own, and the fingerprint is
 *   resolved again only if one comes within the margin of the element the
 *   step points at. A step anchored while a table was still loading would
 *   otherwise stay on its first row, a guess that depended on timing, after
 *   49 lookalike rows arrived.
 * - While it abstains, every change resolves it again, so the step re-anchors
 *   when its element comes back.
 *
 * An element that was already on the page and comes to look like the one the
 * step points at, as a modal shown by a class does, doesn't unseat it.
 * Catching that would mean scoring every element below each one whose
 * attributes change, and the element the step points at is usually covered
 * by the modal anyway.
 *
 * Re-resolving draws on a time budget: a tenth of the main thread over time,
 * or the share the caller asks for (`share`), with 100 ms saved up during
 * quiet spells, or as much less as the share is. A change after a quiet spell is
 * handled in the next animation frame, before it's painted, so the step is
 * never drawn on an element that has gone. On a page that changes every
 * frame, a step that abstains costs a tenth of the main thread, and one that
 * points at an element costs a check of that element per frame.
 *
 * A step that abstains may be waiting for an element that hasn't rendered
 * yet: a row of a virtualized list the user hasn't scrolled to, or a panel
 * that renders once its data arrives. Once it has abstained for `wait`
 * milliseconds, from the start or from losing its element, the outcome
 * becomes `timed_out` and stays so until it resolves, so the player can tell
 * a step that is still loading from one that may never show. It keeps
 * watching, so an element that comes later is still found, under the same
 * rules as on the first look: arriving late lowers no threshold. Just before
 * timing out, it looks once more if the page changed since its last look,
 * even if the time budget would have it wait, so an element that arrived
 * during that wait isn't reported missing.
 *
 * It tells resolve the page's language only where `options.locale` does,
 * and the snippet leaves it out, so text is compared on a page in any
 * language. A translated label no longer matches, so its step usually falls
 * below the evidence floor or loses its lead, and shows where a recorded
 * selector finds it, flagged. Text a translation leaves alone still counts:
 * a record's data, the signed-in user's name, a word the language writes
 * the same. Passing the page's language would leave out all of it. Measured
 * on the benchmark's fixtures in German (ODUX-52): comparing text showed
 * every step, 88 of 130 looks flagged. Leaving it out flagged 93, and missed
 * an email in a virtualized inbox, known by its subject, that Selenium
 * IDE's and Cypress's locators found.
 */
export function anchor(
  fingerprint: Fingerprint,
  document: Document,
  onChange: (outcome: ResolveOutcome<Element>) => void,
  options: AnchorOptions = {},
): Anchoring {
  const provider = domCandidateProvider(document);
  const margin = options.thresholds?.margin ?? defaultThresholds.margin;
  const wait = options.wait ?? defaultWait;
  const asked = options.share;
  const share = asked !== undefined && asked > 0 && asked <= 1 ? asked : defaultShare;
  const time = timeBudget(share, (reserve * share) / defaultShare, performance.now());
  let outcome = resolve(fingerprint, provider, options);
  let due = false;
  let later: ReturnType<typeof setTimeout> | undefined;
  // The wait for the element: a timer while the step abstains, "over" once
  // it has timed out, and undefined while it points at an element.
  let waiting: ReturnType<typeof setTimeout> | "over" | undefined;

  const stillHolds = (match: CandidateScore<Element>): boolean => {
    const element = match.candidate.handle;
    // An element removed from the page, or left in the document an iframe
    // showed before it navigated, has no box, so it doesn't render.
    if (!renders(element)) return false;
    const page = element.ownerDocument;
    const signals = readSignals(element, {
      route: routeFor(page),
      stated: nearestStatedRoute(element),
    });
    // Off the fingerprint's route, it isn't scored at all.
    const candidate = { handle: element, signals, template: templateFor(page) };
    const [now] = scoreCandidates(fingerprint, [candidate], options);
    return now !== undefined && sameScore(now, match);
  };

  // Against an exact match, a remembered lookalike is no rival (resolve.ts),
  // so a modal's × re-rendered beside the footer Close the step points at
  // doesn't make it look again.
  const lookalike = rememberedLookalikes(fingerprint, options.user);
  const rivalIn = (added: readonly Element[], { tier, match }: Resolved<Element>): boolean => {
    const anchored = match.candidate.handle;
    const candidates = outermost(added).flatMap((element) =>
      candidatesIn(element).filter(({ handle }) => handle !== anchored),
    );
    const rival = (score: CandidateScore<Element>) =>
      tier !== "exact" || !(lookalike?.(score.candidate.signals) ?? false);
    const best = scoreContenders(fingerprint, candidates, margin, options, rival).find(rival);
    return best !== undefined && match.total - best.total < margin;
  };

  // Takes what a look found, and starts the wait when the step abstains or
  // ends it when the step resolves. Once the wait is over, every abstain
  // says timed_out until the step resolves.
  const update = (fresh: ResolveOutcome<Element>): void => {
    const previous = outcome;
    const over = waiting === "over" && fresh.status === "abstained";
    outcome = over ? { ...fresh, reason: "timed_out" } : fresh;
    if (outcome.status === "resolved") {
      if (waiting !== "over") clearTimeout(waiting);
      waiting = undefined;
    } else if (waiting === undefined && Number.isFinite(wait)) {
      waiting = setTimeout(expire, wait);
    }
    if (differs(previous, outcome)) onChange(outcome);
  };

  const look = (): void => {
    due = false;
    const start = performance.now();
    const fresh = resolve(fingerprint, provider, options);
    const end = performance.now();
    time.take(end - start, end);
    update(fresh);
  };

  const reresolve = (): void => {
    if (later !== undefined) return;
    const pause = time.wait(performance.now());
    if (pause > 0) {
      later = setTimeout(() => {
        later = undefined;
        reresolve();
      }, pause);
      return;
    }
    look();
  };

  // The wait is over. A change the time budget held back may have brought
  // the element, so that change is looked at now, before the step times out.
  const expire = (): void => {
    waiting = "over";
    if (!due) return update(outcome);
    clearTimeout(later);
    later = undefined;
    look();
  };

  const changed = (added: Added): void => {
    due ||=
      outcome.status === "abstained" ||
      added === "too_many" ||
      !stillHolds(outcome.match) ||
      rivalIn(added, outcome);
    if (due) reresolve();
  };

  // Starts the wait if the first look found nothing.
  update(outcome);
  const unwatch = watchPage(document, changed);
  return {
    get outcome() {
      return outcome;
    },
    stop() {
      unwatch();
      clearTimeout(later);
      if (waiting !== "over") clearTimeout(waiting);
    },
  };
}

/**
 * Whether two scores of one element agree on every signal that weighs
 * something. A signal a deployment weighs at nothing can't change what the
 * step points at.
 */
function sameScore(now: CandidateScore<Element>, was: CandidateScore<Element>): boolean {
  return scoredSignals.every((name) => {
    const before = was.breakdown[name];
    return before?.weight === 0 || now.breakdown[name]?.similarity === before?.similarity;
  });
}

/** The added elements still on the page that weren't added inside another one. */
function outermost(added: readonly Element[]): Element[] {
  const all = new Set(added);
  return added.filter((element) => {
    if (!element.isConnected) return false;
    for (let node = parentOrHost(element); node; node = parentOrHost(node)) {
      if (all.has(node)) return false;
    }
    return true;
  });
}

/**
 * Whether `onChange` has something to act on: another element, status, tier,
 * flag or reason. A step whose author is asked to confirm it, or no longer
 * is, is news to the health view even when it points at the same element.
 */
function differs(was: ResolveOutcome<Element>, now: ResolveOutcome<Element>): boolean {
  if (was.status !== now.status || was.tier !== now.tier) return true;
  if (was.status === "resolved" && now.status === "resolved") {
    return (
      was.match.candidate.handle !== now.match.candidate.handle ||
      was.followed?.failed !== now.followed?.failed ||
      was.followed?.selector !== now.followed?.selector
    );
  }
  return was.status === "abstained" && now.status === "abstained" && was.reason !== now.reason;
}
