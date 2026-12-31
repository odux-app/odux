import type { Fingerprint, Signals } from "@odux/flow-schema";
import { signalNames, signalWeightClasses } from "@odux/flow-schema/values";
import type { Candidate, ServedTemplate } from "../signals/candidate.ts";
import { compareSignal } from "./compare.ts";
import { classifyToken } from "../signals/entropy.ts";
import { sameLanguage } from "../signals/locale.ts";
import { routeMatches } from "../signals/route.ts";
import type { CandidateScore, ScoredSignalName, SignalScore } from "./score.ts";
import { sameTemplate } from "../signals/template.ts";
import { viewersSignals, type UserAttributes } from "../signals/user.ts";
import { defaultWeights, type Weights } from "./weights.ts";

export interface ScoringOptions {
  /** Numeric weight per weight class. A class left out keeps its default. */
  readonly weights?: Partial<Weights>;
  /**
   * BCP 47 locale of the page or screen being searched. Where its language
   * isn't the captured one's, the text signals are left out of the score,
   * and the name and section checks with them. Left out, text is compared
   * on a page in any language, as the web snippet does: leaving all of it
   * out also drops the text a translation keeps, such as a record's data
   * (`anchor` in engine-web has the measurement).
   */
  readonly locale?: string | undefined;
  /**
   * The viewer's own attributes, as the host app passes them for the
   * signed-in user. Where capture recorded the author's data in the step's
   * name or text (`userData`), a candidate's name and text are compared
   * with the step's as captured and with the viewer's data in the author's
   * place, and the closer counts (user.ts), so an account menu named after
   * whoever is signed in is found for everyone. Left out, they are compared
   * as captured.
   */
  readonly user?: UserAttributes | undefined;
}

/**
 * The signals a score counts, in the order flow-schema lists them. Not the
 * route, which decides which candidates are scored, nor the recorded
 * selectors and the row, which only the resolution rules that follow a
 * selector read.
 */
export const scoredSignals = signalNames.filter((name): name is ScoredSignalName => {
  const weightClass = signalWeightClasses[name];
  return weightClass !== "context_filter" && weightClass !== "unscored";
});

/**
 * Text written for people, which a translation changes. Across languages it
 * is skipped, counting neither for nor against. Counting text that happens to
 * agree would let an untranslated "Save" elsewhere on a half-translated page
 * beat the real button, now labelled "Speichern". Container names are text
 * too; the container comparison drops them across languages.
 */
const textSignals: ReadonlySet<ScoredSignalName> = new Set(["accessibleName", "textNormalized"]);

/**
 * Read from every candidate, before anything else: every platform has them
 * at hand, as attributes or their equivalent. The rest, such as the
 * accessible name, can cost a provider real work.
 */
const upfrontSignals: ReadonlySet<ScoredSignalName> = new Set(["stableIds", "role", "classTokens"]);

/**
 * Scores every candidate against the fingerprint, best first.
 *
 * Candidates on another route are left out: a fingerprint with a
 * routePattern only matches elements on a route it matches. Every other
 * candidate is scored and returned, however poorly it matches.
 *
 * Only the signals the fingerprint has are read from a candidate, so a
 * provider that computes a costly signal in a getter pays for it only when
 * the fingerprint asks for it. A fingerprint named by its text (below) asks
 * for the name as well.
 */
export function scoreCandidates<Handle>(
  fingerprint: Fingerprint,
  candidates: Iterable<Candidate<Handle>>,
  options: ScoringOptions = {},
): CandidateScore<Handle>[] {
  const comparison = compareWith(fingerprint, options);
  return onRoute(fingerprint, candidates)
    .map((candidate) => finish(comparison, start(comparison, candidate)))
    .sort(bestFirst);
}

/**
 * Scores just enough candidates to decide between them: the best, and every
 * candidate within `margin` of it, best first. Any candidate left out scores
 * more than `margin` below the best.
 *
 * Each candidate's upfront signals are read first, which bounds the most it
 * could still score. The rest are read only for a candidate whose bound comes
 * within the margin of the best scored so far. On a page of 5,000 elements, a
 * fingerprint with a role and a name computes the names of the few hundred
 * elements that share its role, not of every element.
 *
 * The rest are read heaviest first, and the bound is checked again after
 * each. A captured fingerprint has text and containers besides the name,
 * and once a button's name is read it is usually clear that it can't catch
 * up, so the others are never read for it.
 *
 * A candidate for which `canWin` is false, such as a remembered lookalike,
 * is kept but doesn't set the pace: the result holds every candidate within
 * `margin` of the best one that can win, and every candidate above it. With
 * shadcn's Status filter deleted, the Status column header comes first, and
 * the filter's step is still judged on the best candidate after it.
 * `canWin` is asked only about a candidate that would set a new pace, since
 * the answer can cost a provider work.
 */
export function scoreContenders<Handle>(
  fingerprint: Fingerprint,
  candidates: Iterable<Candidate<Handle>>,
  margin: number,
  options: ScoringOptions = {},
  canWin: (score: CandidateScore<Handle>) => boolean = () => true,
): CandidateScore<Handle>[] {
  const comparison = compareWith(fingerprint, options);
  const started = onRoute(fingerprint, candidates)
    .map((candidate) => start(comparison, candidate))
    .sort((a, b) => b.bound - a.bound);
  const scores: CandidateScore<Handle>[] = [];
  let best = -Infinity;
  for (const candidate of started) {
    // Sorted by bound, so no candidate after this one can come closer.
    if (best - candidate.bound > margin) break;
    const score = finishAbove(comparison, candidate, best - margin);
    if (score === undefined) continue;
    scores.push(score);
    if (score.total > best && canWin(score)) best = score.total;
  }
  return scores.sort(bestFirst);
}

/**
 * The candidates on the step's page: on a route the fingerprint's
 * routePattern matches, and not on a page that says it is another. One the
 * provider couldn't place on a route can't be ruled out.
 *
 * A pattern is wider than the route it was made from: /projects/:slug
 * matches /projects/new, which the app's router sends to a New project
 * form, since a fixed route wins over a parameter. Measured on the
 * project-new case page: a step captured on a project's Save showed on the
 * form's own Save, on its score and with no flag. So the page itself says
 * which page it is (ODUX-149, ODUX-140):
 * - `routeTemplate`: the template the app's router served the page with.
 *   On /projects/new it is /projects/new, and on a page the app adds after
 *   capture, such as /projects/import, it is that page's own (ODUX-151). A
 *   page served with another template is another page, and one served with
 *   the step's is the step's. Templates are compared as routes, so a
 *   release that renames a parameter keeps the step, and where the router
 *   lists its routes, the list says which is the step's now (sameTemplate).
 *   Where nothing says, the template counts for nothing. The page's
 *   template is the candidate's `template`, read only for a step that has
 *   one.
 * - `statedRoute`: the route the app's developer states around an
 *   element. The New project form states /projects/new. An element whose
 *   nearest stated route doesn't match the step's, as a pattern matches a
 *   route, is on another page. One that does may be the same route with a
 *   parameter renamed, /projects/:projectSlug, or a layout's /projects/*
 *   around the form the step was captured in, which says nothing against
 *   it. It is read for each candidate, since a part of a page can state
 *   its own.
 *
 * Each is checked only where both the fingerprint and the candidate have
 * it, so a step captured before them, or a page that says nothing, is
 * looked for as before. A client from before them looks there too, which
 * is wrong but no worse.
 *
 * Each route is checked once, however many candidates are on it. A page's
 * candidates all share its route, and only those inside an iframe have
 * another, so a look checks one route or a few. Checked for each candidate,
 * a page of 5,000 elements read the same pattern and the same URL 5,000
 * times. With the page at
 * /orders?status=open&sort=asc&page=3&utm_source=newsletter&utm_campaign=spring%20sale
 * that took about 30 ms of the 50 ms a look may take on a low-end phone, and
 * about 15 ms at /app/#/projects/acme-website/settings. Checked once, it
 * takes under 1 ms. The big-page test in engine-web's candidates.test.ts
 * has the figures.
 */
function onRoute<Handle>(
  fingerprint: Fingerprint,
  candidates: Iterable<Candidate<Handle>>,
): Candidate<Handle>[] {
  const { routePattern, routeTemplate, statedRoute } = fingerprint.signals;
  const found = Array.from(candidates);

  if (routePattern === undefined && routeTemplate === undefined && statedRoute === undefined) {
    return found;
  }
  const checked = new Map<string, boolean>();
  const statedChecked = new Map<string, boolean>();
  const place = (route: string | undefined, template: ServedTemplate | undefined) => {
    const served =
      routeTemplate === undefined || template === undefined
        ? undefined
        : sameTemplate(routeTemplate, template.path, template.routes);
    if (served === false) return false;
    return routePattern === undefined || route === undefined || routeMatches(routePattern, route);
  };
  // A page's candidates come in its order and share its route and its
  // template, so the one before is compared first, which is quicker than
  // building a key for each of a big page's 5,000.
  let route: string | undefined;
  let read: (() => ServedTemplate | undefined) | undefined;
  let template: ServedTemplate | undefined;
  let matches = false;
  let theirs: string | undefined;
  let same = true;
  return found.filter((candidate, index) => {
    const { signals } = candidate;
    // A candidate's template is read only for a step that has one, and once
    // for the candidates that share its read: on web, reading it can mean a
    // pass over the page (Candidate's `template`).
    const reads = routeTemplate === undefined ? undefined : candidate.template;
    if (index === 0 || signals.routePattern !== route || reads !== read) {
      // Another read is another document's, whose router may list other
      // routes beside a template written the same.
      if (reads !== read) checked.clear();
      route = signals.routePattern;
      read = reads;
      template = reads?.();
      const key = `${route ?? ""}\u0000${template?.path ?? ""}`;
      const known = checked.get(key);
      matches = known ?? place(route, template);
      if (known === undefined) checked.set(key, matches);
    }
    if (!matches || statedRoute === undefined) return matches;
    // Read only for a step that has one, and compared once for each
    // route stated on the page.
    const stated = signals.statedRoute;
    if (stated === undefined) return true;
    if (stated !== theirs) {
      theirs = stated;
      const known = statedChecked.get(stated);
      same = known ?? routeMatches(stated, statedRoute);
      if (known === undefined) statedChecked.set(stated, same);
    }
    return same;
  });
}

/** One signal the fingerprint has and the scorer compares, with its weight. */
interface Compared {
  readonly name: ScoredSignalName;
  readonly weight: number;
}

/** How a fingerprint's signals are compared: which ones, in what order, at what weight. */
interface Comparison {
  /** The fingerprint's signals, with what it is named by, if anything, as its name. */
  readonly stored: Signals;
  /**
   * The name and text with the viewer's data where capture recorded the
   * author's (user.ts), named the same way as `stored`. A candidate's
   * name and text count against whichever of the two is closer.
   */
  readonly seenByViewer: Pick<Signals, "accessibleName" | "textNormalized"> | undefined;
  /**
   * What stands in for the accessible name of a fingerprint that has none:
   * its text, or with no text either, its icon.
   */
  readonly namedBy: "textNormalized" | "icon" | undefined;
  readonly sameText: boolean;
  readonly upfront: readonly Compared[];
  /** Heaviest first. */
  readonly deferred: readonly Compared[];
  /** The weight of every compared signal: what a perfect match scores. */
  readonly possible: number;
}

/**
 * A fingerprint with text and no accessible name is named by its text: the
 * text fills the name signal, at the name's weight, and still counts as
 * text.
 *
 * Legacy apps are full of clickable `<div>`s, and `<a>`s with no `href`,
 * which have no role, so nothing names them. Semantic UI builds its buttons
 * and menu items both ways: `<div class="ui button">Approve</div>`. Scored
 * on its text (2) and classes (1) alone it reaches 3, under the evidence
 * floor of 6, on a page nobody changed, where any selector finds it. A
 * browser names a real button by its content, so `<button>Approve</button>`
 * matches on both its name and its text, and the `<div>` is scored the same
 * way: 7, and 9 inside a landmark. It stays 4 under the `<button>`, whose
 * role is the difference.
 *
 * Counting the text once, at the name's weight, reaches only 5 outside a
 * landmark, still under the floor, and Semantic UI's pages have none.
 *
 * A candidate's name, for such a fingerprint, is its accessible name, or its
 * text when it has none. So the `<div>` is compared by its text, and a
 * `<button>` that replaced it in a release by the name its content gives it.
 *
 * A fingerprint with neither a name nor text is named by its icon, the same
 * way: the icon fills the name signal, at the name's weight, and still
 * counts as the icon. To a user the icon is such a button's label. Semantic
 * UI's `<div class="ui icon button"><i class="add icon"></i></div>` has no
 * role and sits in no landmark, so its icon (4) and classes (1) reach 5,
 * under the floor on a page nobody changed. Named by its icon it reaches 9.
 * A page header's bell, a `<button>` with hashed classes, reaches 14
 * where its role and the header gave it 6, the same 6 as the search and
 * settings buttons beside it, which it now leads by 8 of 14.
 *
 * It is compared by the icon alone, whatever the candidate is called, so a
 * button that is given an `aria-label` later still matches. And being the
 * name, it must match for the candidate to pass the name check
 * (resolve.ts): with the bell and the search button gone from that header,
 * the settings button left alone in it has the role, the header and the
 * lead, and is not taken for the bell.
 *
 * The cost: an icon that shows its control's state no longer matches in
 * the other state. MUI's colour-mode toggle shows a sun or a moon, so for
 * a user in the other theme the step fails the name check, and shows only
 * where a recorded selector finds it, flagged for the author. A renamed
 * button does the same.
 *
 * An icon isn't text, so on a page in another language it is still
 * compared, as the name too.
 *
 * The stored signals are left as capture read them. The name is filled in
 * here, so a fingerprint never claims a name its element didn't have.
 */
function compareWith(fingerprint: Fingerprint, options: ScoringOptions): Comparison {
  const weights: Weights = { ...defaultWeights, ...options.weights };
  const sameText = sameLanguage(fingerprint.locale, options.locale);
  const signals = withoutGeneratedIds(fingerprint.signals);
  const { accessibleName, textNormalized, icon } = signals;
  const namedBy =
    accessibleName !== undefined
      ? undefined
      : textNormalized !== undefined
        ? "textNormalized"
        : icon !== undefined
          ? "icon"
          : undefined;
  const stored: Signals =
    namedBy === undefined ? signals : { ...signals, accessibleName: signals[namedBy] };
  const viewers = viewersSignals(fingerprint, options.user);
  const seenByViewer = viewers && {
    accessibleName: namedBy === "textNormalized" ? viewers.textNormalized : viewers.accessibleName,
    textNormalized: viewers.textNormalized,
  };
  const compared = scoredSignals
    .filter((name) => stored[name] !== undefined)
    .filter(
      (name) =>
        sameText || !textSignals.has(name) || (name === "accessibleName" && namedBy === "icon"),
    )
    .map((name): Compared => ({ name, weight: weights[signalWeightClasses[name]] }));
  return {
    stored,
    seenByViewer,
    namedBy,
    sameText,
    upfront: compared.filter(({ name }) => upfrontSignals.has(name)),
    // Heaviest first, so the bound falls fastest. A stable sort, so signals of
    // one class keep flow-schema's order.
    deferred: compared
      .filter(({ name }) => !upfrontSignals.has(name))
      .sort((a, b) => b.weight - a.weight),
    possible: compared.reduce((sum, { weight }) => sum + weight, 0),
  };
}

/**
 * The signals without a stored id that capture would leave out today, as
 * generated (entropy.ts). A step captured before capture knew a library's
 * counter kept that counter as a stable id, and no candidate is read with
 * it any more. Counted, it matched nothing, so the step's own element was
 * never an exact match, and a lookalike remembered at capture was a rival
 * again. Larkspur's item page (a codename) showed Save item only flagged beside Remove item, its
 * `__button0` stored, until the step was captured again. Left out, the
 * step is scored as one captured today. A developer's id stored beside
 * the counter still counts.
 */
function withoutGeneratedIds(signals: Signals): Signals {
  const { stableIds, ...rest } = signals;
  if (stableIds === undefined) return signals;
  const kept = stableIds.filter(({ value }) => classifyToken(value).kind === "stable");
  if (kept.length === stableIds.length) return signals;
  return kept.length > 0 ? { ...rest, stableIds: kept } : rest;
}

/** A candidate scored on its upfront signals so far. */
interface Started<Handle> {
  readonly candidate: Candidate<Handle>;
  readonly breakdown: Partial<Record<ScoredSignalName, SignalScore>>;
  readonly matched: number;
  /** The most its total can reach: its upfront score with every other signal a full match. */
  readonly bound: number;
}

function start<Handle>(comparison: Comparison, candidate: Candidate<Handle>): Started<Handle> {
  const breakdown: Partial<Record<ScoredSignalName, SignalScore>> = {};
  const matched = add(comparison, comparison.upfront, candidate, breakdown, 0);
  // Added one weight at a time, in the order finish adds each weight times
  // its similarity, so the rounding can't put the total above the bound.
  let bound = matched;
  for (const { weight } of comparison.deferred) bound += weight;
  return { candidate, breakdown, matched, bound: ratio(bound, comparison.possible) };
}

function finish<Handle>(comparison: Comparison, started: Started<Handle>): CandidateScore<Handle> {
  const { candidate, breakdown } = started;
  const matched = add(comparison, comparison.deferred, candidate, breakdown, started.matched);
  return { candidate, total: ratio(matched, comparison.possible), evidence: matched, breakdown };
}

/**
 * Like finish, but gives up, returning undefined, as soon as the candidate's
 * bound falls below `floor`: it can't score that much any more, whatever the
 * signals not yet read say. A candidate that finishes below the floor is
 * left out too.
 */
function finishAbove<Handle>(
  comparison: Comparison,
  started: Started<Handle>,
  floor: number,
): CandidateScore<Handle> | undefined {
  const { candidate, breakdown } = started;
  const { deferred, possible } = comparison;
  let matched = started.matched;
  for (const [index, compared] of deferred.entries()) {
    // Added in the order the rest will be, as in start, so rounding can't
    // put the total above the bound.
    let bound = matched;
    for (const { weight } of deferred.slice(index)) bound += weight;
    if (ratio(bound, possible) < floor) return undefined;
    matched = add(comparison, [compared], candidate, breakdown, matched);
  }
  // With every signal read, the bound is the total. The last signal can
  // leave it under the floor, which no check above sees.
  const total = ratio(matched, possible);
  if (total < floor) return undefined;
  return { candidate, total, evidence: matched, breakdown };
}

/** Compares `signals` and adds each one's weighted similarity to `matched`. */
function add<Handle>(
  comparison: Comparison,
  signals: readonly Compared[],
  candidate: Candidate<Handle>,
  breakdown: Partial<Record<ScoredSignalName, SignalScore>>,
  matched: number,
): number {
  let sum = matched;
  for (const { name, weight } of signals) {
    const stored = comparison.stored[name];
    if (stored === undefined) continue;
    // What the name is compared as, and with. Against a fingerprint named
    // by its text, a nameless candidate is named by its text too. One named
    // by its icon is compared with the candidate's icon, as icons are.
    const namedBy = name === "accessibleName" ? comparison.namedBy : undefined;
    const as = namedBy === "icon" ? namedBy : name;
    const found =
      namedBy === "textNormalized"
        ? (candidate.signals.accessibleName ?? candidate.signals.textNormalized)
        : candidate.signals[as];
    const own = as === "icon" ? undefined : viewersText(comparison, name);
    const similarity = Math.max(
      compareSignal(as, stored, found, comparison.sameText),
      own === undefined ? 0 : compareSignal(as, own, found, comparison.sameText),
    );
    breakdown[name] = { similarity, weight };
    sum += weight * similarity;
  }
  return sum;
}

/** The viewer's version of the name or the text, where it differs from the author's. */
function viewersText(comparison: Comparison, name: ScoredSignalName): string | undefined {
  const seen = comparison.seenByViewer;
  if (seen === undefined) return undefined;
  return name === "accessibleName"
    ? seen.accessibleName
    : name === "textNormalized"
      ? seen.textNormalized
      : undefined;
}

function ratio(matched: number, possible: number): number {
  return possible === 0 ? 0 : matched / possible;
}

/**
 * Highest total first. Equal totals keep the order they came in, the page's:
 * nothing picks between candidates that tie, since a tie never leads by the
 * margin (resolve.ts).
 */
function bestFirst<Handle>(a: CandidateScore<Handle>, b: CandidateScore<Handle>): number {
  return b.total - a.total;
}
