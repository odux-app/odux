import type { RecordedSelectorName } from "../signals/candidate.ts";
import type { CandidateScore, ScoredSignalName } from "../scoring/score.ts";

/**
 * What resolving a fingerprint came to. Never null and never thrown: an
 * element the engine won't point at is an outcome to report, not an error.
 *
 * `status` says whether the engine points at an element. `tier` says how far
 * it trusts the outcome, which decides what else the product does with it.
 * A resolved outcome with `followed` is also flagged for the author to
 * confirm: the engine didn't find the element on its score, and went by
 * what capture recorded.
 */
export type ResolveOutcome<Handle> = Exact<Handle> | Healed<Handle> | Abstained<Handle>;

/**
 * - `exact`: resolved, and every signal the score counts still matches the
 *   fingerprint exactly. Show the step and report nothing, unless it's
 *   flagged.
 * - `healed`: resolved, though some of those signals changed since capture.
 *   Show the step and report which ones drifted, so a step that is wearing
 *   out shows in the health view before it breaks.
 * - `low`: one candidate leads the rest by the margin, but the engine
 *   doesn't trust it enough to point at it, and no recorded selector finds
 *   an element it may follow. Show nothing. The authoring tool can show that
 *   candidate and ask the author whether it is the element. Where the step
 *   had a twin at capture and nothing says which of them is left, it is the
 *   twin as likely as the step's own.
 * - `abstain`: no candidate leads by the margin, or there is none, and no
 *   recorded selector finds an element the engine may follow. Show nothing.
 *
 * The tier says what drifted, never how the element was found: a step shown
 * only by following a recorded selector, or by its place among its twins
 * where its record has left the author's list, is `exact` on a page where
 * nothing else changed, and flagged (`followed`), so
 * the health view never shows it as wearing out.
 */
export type Tier = "exact" | "healed" | "low" | "abstain";

/** Either resolved tier: the engine points at `match`. */
export type Resolved<Handle> = Exact<Handle> | Healed<Handle>;

/** Resolved, and nothing the score counts has changed since capture. */
export interface Exact<Handle> {
  readonly status: "resolved";
  readonly tier: "exact";
  /** The winner, with its score and the breakdown that explains it. */
  readonly match: CandidateScore<Handle>;
  /**
   * Set when the step is flagged for its author to confirm: the engine
   * showed it only by following a recorded selector, or took it by its
   * place among its twins where the step's record has left the author's
   * own list.
   */
  readonly followed?: Followed;
  /** Set when the step had twins at capture: what told its element from them. */
  readonly chosenBy?: ChosenBy;
}

/**
 * What told a step's element from its twins, the elements that looked
 * exactly like it at capture, such as the same button on every row of a
 * table. No score can, so the outcome says what did, and the health view
 * can show it:
 *
 * - `record`: it sits in the step's record, by the key the list writes on
 *   its rows or by what the row shows. It stays with its record wherever
 *   the record moves: add a task at the top of a table, and the step is on
 *   its own task's row, one down.
 * - `position`: it is the one the CSS selector recorded at capture finds,
 *   as a selector-based DAP takes it, in a row nobody saw at capture. That is
 *   another customer's data in the same table, where the step's place is
 *   all there is to go by, or the step's own record once it reads
 *   differently. Where capture could remember nothing of the twins' rows,
 *   the place is taken only while every twin is still on the page. Where
 *   another twin still sits in a row capture remembered as a twin's, the
 *   list is the author's own and the step's record has left it, as when
 *   Jenny's request is approved and a new one takes its card beside
 *   Elliot's: the twin in its place is still taken, flagged.
 * On a page nobody changed none is flagged: the author has nothing to
 * confirm. A step chosen by its record never is. A step chosen by position
 * is never in a row that held one of its twins at capture, so it isn't a
 * record the author saw as another, and it is flagged only where the step's
 * record has left the author's own list (`followed`, with the CSS selector,
 * decided 18 Nov 2026): a guide meant for any row still works, and the
 * author learns that the record it was recorded on is gone.
 *
 * Twins that nothing on the page tells apart, such as two rows that show
 * exactly the same, have no value of their own: the recorded selector
 * decides, as `position`, or the step is followed, flagged. Real lists
 * don't show the same record twice, so no rule is written for it (ODUX-158).
 */
export type ChosenBy = "record" | "position";

/** Resolved, though some signals no longer match the fingerprint exactly. */
export interface Healed<Handle> {
  readonly status: "resolved";
  readonly tier: "healed";
  /** The winner, with its score and the breakdown that explains it. */
  readonly match: CandidateScore<Handle>;
  /**
   * The signals that count towards the score and no longer match exactly, in
   * the order flow-schema lists them. Never empty. `match.breakdown` says how
   * close each one still is.
   */
  readonly drifted: readonly [ScoredSignalName, ...ScoredSignalName[]];
  /** Set when the engine showed the step only by following a recorded selector. */
  readonly followed?: Followed;
}

/**
 * Why a resolved step is flagged for its author to confirm. The engine wouldn't point at any element on its
 * score, so it followed a selector recorded at capture, as a selector-based
 * DAP would, to an element that isn't a remembered lookalike. Save renamed
 * Save changes fails the name check, and the CSS selector, which doesn't
 * read names, still finds it. Restyled as well, it is found by the
 * positional path and the XPath, which read no classes.
 *
 * `match` is the element the selector found, which needn't be the best
 * candidate: rename MUI's Clients link Customers, and Home scores highest.
 * Its breakdown, and a healed outcome's `drifted`, say which signals
 * changed.
 *
 * A step with twins is also flagged where the engine took the twin the CSS selector finds,
 * in a row nobody saw at capture, while another twin still sits in a row
 * capture remembered: the step's record has left the author's own list,
 * and a new record is in its place. `selector` is then `css`, `failed`
 * is `ambiguous`, as for any step with twins, and `chosenBy` is
 * `position`.
 */
export interface Followed {
  /**
   * The recorded selector the engine followed. Where several find the
   * element, the first of the CSS selector, the positional path and the
   * XPath. So one that isn't `css` also says the CSS selector no longer
   * finds the element: its classes or its id changed, or another element
   * now matches them first. `css` also where the CSS selector found it only
   * once read through a wrapper a release added (followRecorded in
   * resolve.ts).
   */
  readonly selector: RecordedSelectorName;
  /** The check that stopped the engine's own best candidate. */
  readonly failed: FailedCheck;
}

/**
 * The checks the engine's best candidate must pass before the engine points
 * at it on its score, as `AbstainReason` describes them. Failing one, the
 * engine follows a recorded selector if it may, and otherwise abstains for
 * that reason.
 */
export type FailedCheck = "too_weak" | "ambiguous" | "name_mismatch" | "section_mismatch";

/** The engine points at nothing, and says why. */
export interface Abstained<Handle> {
  readonly status: "abstained";
  /** `low` when one candidate led by the margin but wasn't trusted, `abstain` otherwise. */
  readonly tier: "low" | "abstain";
  readonly reason: AbstainReason;
  /**
   * The best candidate, then the rivals it doesn't lead by the margin,
   * highest first, at most three in all, so a report can show what came
   * closest and which signals held it back. A rival can score above the best
   * candidate: a remembered lookalike is never the best, but a healed one
   * must still lead it. For a `low` outcome this is the best candidate
   * alone. Empty when there were no candidates.
   */
  readonly closest: readonly CandidateScore<Handle>[];
}

/**
 * `resolve` checks the first five in this order and reports the first that
 * applies. After any but the first, it follows a recorded selector where
 * one finds an element that isn't a remembered lookalike, and resolves,
 * flagged, instead of abstaining:
 *
 * - `no_candidates`: nothing to score on the fingerprint's route but the
 *   step's remembered lookalikes, if that. Nothing is followed off the route.
 * - `too_weak`: the best candidate carries less evidence than the minimum,
 *   whether the fingerprint holds little or the candidate matches little of
 *   it.
 * - `ambiguous`: the best candidate doesn't lead the runner-up by the margin.
 *   With the step's element deleted, the runner-up is often a remembered
 *   lookalike scoring above it, which a healed winner must lead. Or the
 *   step had a twin at capture, which the score never told it from, and
 *   neither its record nor the recorded selector
 *   says which of them a candidate is (`ChosenBy`): it may be the twin,
 *   left alone on the page.
 * - `name_mismatch`: the best candidate leads, but no stable id matched and
 *   its name isn't close enough to the captured one. What it shares with the
 *   fingerprint, its role and its container, may be all it has in common:
 *   with Save removed, Delete is left alone in the same form.
 * - `section_mismatch`: the best candidate leads and is named as the step
 *   was, but sits in none of the named sections the step sat in, such as
 *   the form named General settings. It may be the step's own control in a
 *   renamed section, or another section's of the same name: with settings
 *   tabs that share one URL, Billing's Save changes while the Billing tab
 *   is open (section.ts).
 *
 * The sixth comes from watching the page, never from `resolve`:
 *
 * - `timed_out`: the step has abstained for longer than its wait, for any of
 *   the reasons above, so its element may never come: a row of a virtualized
 *   list the user hasn't scrolled to, or a panel whose data never loaded.
 *   `tier` and `closest` are from the latest look.
 */
export type AbstainReason = "no_candidates" | FailedCheck | "timed_out";
