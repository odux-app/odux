// `pnpm bench:explain`'s side of each fixture page (src/harness/explain.ts): why
// the engine resolved or abstained on a step, in its own numbers. Every
// figure comes from the engine's bundle, `dapEngine`, and none is worked
// out here, so they can't drift from what the engine does.
import type {
  CandidateProvider,
  CandidateScore,
  ResolveOutcome,
  ScoredSignalName,
  SignalScore,
  Thresholds,
  UserAttributes,
} from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { signalNames } from "@odux/flow-schema/values";
import type { ElementSummary, FingerprintResult } from "../results.ts";
import type * as Engine from "./engine.ts";
import { summary } from "./summary.ts";

declare global {
  interface Window {
    readonly dapEngine: typeof Engine;
  }
}

/** Why the engine came to its outcome on one step. */
export interface ExplainedStep {
  readonly step: string;
  /** The outcome, graded, exactly as `pnpm bench` records it. */
  readonly result: FingerprintResult;
  /**
   * The signals the score compares, each with the points a full match
   * counts for, in flow-schema's order. A fingerprint with no name that is
   * named by its text or its icon has `accessibleName` among them, as the
   * scorer compares it.
   */
  readonly compared: readonly { readonly signal: ScoredSignalName; readonly weight: number }[];
  /** What a candidate that matches every compared signal scores: their weights summed. */
  readonly possible: number;
  /** The thresholds `resolve` ran with, the defaults, as `pnpm bench` runs it. */
  readonly thresholds: Thresholds;
  /** How many candidates were scored: the elements on the step's route that render. */
  readonly scored: number;
  /**
   * The candidates worth reading, best first: the first few of the ranking,
   * and wherever they rank, the best candidate that can win, the runner-up,
   * the step's own element and the element the outcome points at.
   */
  readonly candidates: readonly ExplainedCandidate[];
  /**
   * Where no candidate was on the step's route: the page's route and the
   * template its router served it with, as the engine reads them. Null
   * otherwise.
   */
  readonly page: { readonly route: string | null; readonly template: string | null } | null;
  /**
   * The signed-in user the step was resolved for, as the host app passes
   * them, or null on a page that declares none. Where capture recorded the
   * author's data in the step's name (`userData`), the name is compared with
   * this user's in its place too.
   */
  readonly user: UserAttributes | null;
}

/** One candidate, with how it scored and what `resolve` made of it. */
export interface ExplainedCandidate {
  /** Its place in the ranking of every candidate, from 1. */
  readonly rank: number;
  readonly element: ElementSummary;
  /** Its first class names, as the page writes them, enough to find it in the fixture's HTML. */
  readonly classes: readonly string[];
  /**
   * Its text as the engine reads it, for one with no accessible name, such
   * as Semantic UI's `<div class="ui button">Approve</div>`. Null otherwise.
   */
  readonly text: string | null;
  /** From 0 to 1. The margin is read on it. */
  readonly total: number;
  /** In points, the units of the weights. The evidence floor is read on it. */
  readonly evidence: number;
  readonly breakdown: Partial<Record<ScoredSignalName, SignalScore>>;
  /** Remembered at capture as one of the step's lookalikes, so never taken for the step. */
  readonly lookalike: boolean;
  /**
   * The one icon it holds, as the engine reads it beside a label, for a
   * step that recorded one (`labelledIcon`): a rival holding another isn't
   * counted while the best still holds the step's. Null where it holds
   * none or more than one, and for every other step.
   */
  readonly icon: string | null;
  /**
   * What `resolve` counts it as:
   * - `best`: the best candidate that can win, which the checks are read on.
   * - `runner_up`: the first rival it counts against the best. The margin
   *   is the best's lead over it.
   * - `rival`: another rival it counts.
   * - `not_counted`: no rival, though it ranks among them. A remembered
   *   lookalike against an exact match, or one that holds another icon or
   *   sits in another named section than the step's (resolve.ts).
   * - null: it ranks below every rival `resolve` reports, at most two, so
   *   nothing says.
   */
  readonly counted: "best" | "runner_up" | "rival" | "not_counted" | null;
  /** The element the outcome points at. */
  readonly match: boolean;
}

/** How many candidates of the ranking are listed, besides those listed wherever they rank. */
export const listedByDefault = 3;

/**
 * Explains one step's outcome, given the outcome `resolve` came to for
 * `pnpm bench` and the step's own element, marked on the page.
 */
export function explainStep(
  step: string,
  fingerprint: Fingerprint,
  result: FingerprintResult,
  outcome: ResolveOutcome<Element>,
  expected: Element | undefined,
  user: UserAttributes | undefined,
  listed: number,
): ExplainedStep {
  const engine = window.dapEngine;
  const provider = engine.domCandidateProvider(document);
  const ranking = engine.scoreCandidates(fingerprint, provider.candidates(), { user });
  const lookalike = engine.rememberedLookalikes(fingerprint, user);
  const counted = countedBy(rivalsOf(fingerprint, provider, user));
  const match = outcome.status === "resolved" ? outcome.match.candidate.handle : undefined;
  const shown = ranking.flatMap((score, index) => {
    const handle = score.candidate.handle;
    const as = counted(score);
    const listedAnyway =
      as === "best" || as === "runner_up" || handle === expected || handle === match;
    // Read only for a listed candidate: an accessible name costs real work
    // on a page of thousands.
    const element = index < listed || listedAnyway ? summary(handle) : null;
    if (!element) return [];
    return [
      {
        rank: index + 1,
        element,
        classes: Array.from(handle.classList).slice(0, 3),
        text: element.name ? null : (score.candidate.signals.textNormalized ?? null),
        total: score.total,
        evidence: score.evidence,
        breakdown: score.breakdown,
        lookalike: lookalike?.(score.candidate.signals) ?? false,
        icon:
          fingerprint.labelledIcon === undefined
            ? null
            : (provider.icon?.(score.candidate) ?? null),
        counted: as,
        match: handle === match,
      },
    ];
  });
  const { compared, possible } = comparedSignals(fingerprint, user);
  return {
    step,
    result,
    compared,
    possible,
    thresholds: engine.defaultThresholds,
    scored: ranking.length,
    candidates: shown,
    page: result.reason === "no_candidates" ? pageRoute(provider) : null,
    user: user ?? null,
  };
}

/**
 * The best candidate and the rivals `resolve` counts against it, at most
 * three in all, as `resolve` itself picks them, so no rule of its is copied
 * here. Undefined where it didn't say.
 *
 * `resolve` reports them as an abstain's `closest`: the best candidate,
 * then the rivals it doesn't lead by the margin. Run with a margin of 2,
 * twice the whole score, the best never leads, since a lead is at most 1,
 * and every rival comes within the margin, so it reports the first two
 * rivals it counts, whatever the real margin. A margin of 1 isn't enough:
 * an exact match whose only rivals score 0 leads by exactly 1, as a
 * candidate alone on the page leads by its own total. Run with no recorded
 * selector to follow, it can't resolve on one instead. Which rivals count
 * doesn't depend on the margin: a remembered lookalike against an exact
 * match, or one in another named section or with another icon than the
 * step's, is left out at any margin.
 */
function rivalsOf(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Element>,
  user: UserAttributes | undefined,
): readonly CandidateScore<Element>[] | undefined {
  const unfollowed: CandidateProvider<Element> = { ...provider };
  delete unfollowed.follow;
  const outcome = window.dapEngine.resolve(fingerprint, unfollowed, {
    user,
    thresholds: { margin: 2 },
  });
  return outcome.status === "abstained" ? outcome.closest : undefined;
}

/** What `resolve` counts each candidate as, given the best and the rivals it reported. */
function countedBy(
  reported: readonly CandidateScore<Element>[] | undefined,
): (score: CandidateScore<Element>) => ExplainedCandidate["counted"] {
  if (reported === undefined) return () => null;
  const [best, runnerUp, ...rivals] = reported.map(({ candidate }) => candidate.handle);
  // With fewer than three reported, every candidate was looked at, and
  // those left out don't count. With three, those below the last are
  // unknown, and so are those that tie with it, since ties can come in
  // another order: `resolve` scores only the contenders, sorted by how
  // much each could still score before they are sorted by what they did.
  const last = reported.length === 3 ? reported.at(-1)?.total : undefined;
  return ({ candidate: { handle }, total }) => {
    if (handle === best) return "best";
    if (handle === runnerUp) return "runner_up";
    if (rivals.includes(handle)) return "rival";
    return last === undefined || total > last ? "not_counted" : null;
  };
}

/**
 * The signals the score compares and their weights, as the scorer reads
 * them off the fingerprint: it compares every signal of the fingerprint
 * with each candidate's, so a candidate with no signals at all has every
 * compared signal in its breakdown, with its weight. Such a candidate sits
 * on no route, so no route leaves it out.
 */
function comparedSignals(
  fingerprint: Fingerprint,
  user: UserAttributes | undefined,
): Pick<ExplainedStep, "compared" | "possible"> {
  const [blank] = window.dapEngine.scoreCandidates(fingerprint, [{ handle: null, signals: {} }], {
    user,
  });
  const breakdown = blank?.breakdown ?? {};
  const compared = signalNames
    .filter((name): name is ScoredSignalName => name in breakdown)
    .map((signal) => ({ signal, weight: breakdown[signal]?.weight ?? 0 }));
  return { compared, possible: compared.reduce((sum, { weight }) => sum + weight, 0) };
}

/** The page's route and served template, as the engine reads them on its first candidate. */
function pageRoute(provider: CandidateProvider<Element>): NonNullable<ExplainedStep["page"]> {
  for (const candidate of provider.candidates()) {
    return {
      route: candidate.signals.routePattern ?? null,
      template: candidate.template?.()?.path ?? null,
    };
  }
  return { route: null, template: null };
}
