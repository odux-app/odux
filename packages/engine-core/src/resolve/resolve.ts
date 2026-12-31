import type { Fingerprint, Row } from "@odux/flow-schema";
import type { Candidate, CandidateProvider, RecordedSelectorName } from "../signals/candidate.ts";
import { driftedSignals } from "../scoring/drift.ts";
import { rememberedLookalikes } from "./lookalikes.ts";
import type {
  Abstained,
  ChosenBy,
  Exact,
  FailedCheck,
  Followed,
  Resolved,
  ResolveOutcome,
} from "./outcome.ts";
import { fnv1a } from "../signals/hash.ts";
import {
  editedRecord,
  holdsRecord,
  recordOf,
  rememberedTwinRow,
  type RecordOf,
} from "../rows/row.ts";
import type { CandidateScore } from "../scoring/score.ts";
import { scoreCandidates, scoreContenders, type ScoringOptions } from "../scoring/scorer.ts";
import { leftSections, namedSections, otherSectionThan } from "../scoring/section.ts";
import { defaultThresholds, type Thresholds } from "./thresholds.ts";
import type { UserAttributes } from "../signals/user.ts";
import {
  twinListsOf,
  wrappedHolders,
  wrappedPlace,
  wrappedRows,
  wrapperLevels,
  type PlacedTwin,
} from "../rows/wrapped-rows.ts";

export interface ResolveOptions extends ScoringOptions {
  /** A threshold left out keeps its default. */
  readonly thresholds?: Partial<Thresholds>;
}

/** How many candidates an abstain reports, at most. */
const closestReported = 3;

/**
 * The selectors capture records, in the order the engine asks them: a CSS
 * selector by tag and classes, then the two that go by position
 * (followRecorded below).
 */
const recordedSelectors: readonly RecordedSelectorName[] = ["css", "positionalPath", "xpath"];

/**
 * Finds the element a fingerprint describes, follows a selector recorded
 * at capture to it, flagged, or abstains.
 *
 * The best candidate wins only when it carries enough evidence on its own,
 * leads the runner-up by the margin, and is still called what it was unless
 * a stable id matched. Evidence is checked first, so a thin match that also
 * ties is reported as too weak: an icon button whose icon can't be read is
 * known only by its role, and on a page full of buttons it couldn't be
 * trusted even if the others went away.
 * The name is checked last, so lookalikes are reported as ambiguous whatever
 * they are called, and a name mismatch always leaves one candidate for the
 * author to confirm.
 *
 * A winner whose signals all still match is `exact`. One that won despite
 * changes is `healed`, and says which signals drifted.
 *
 * A step on a control labelled with the signed-in user's own data, such as
 * an account menu named after them, is compared with the viewer's data
 * where capture recorded the author's (`options.user`, user.ts), as well
 * as with the label as captured: the menu Dana Kim captured matches Kofi
 * Mensah's on Kofi's page.
 *
 * A remembered lookalike, an element that still looks exactly as one that
 * resembled the step or sat near it did at capture, is never the best
 * candidate: it is that element, not the step's (lookalikes.ts). Against an
 * exact match it isn't a rival either, so Bootstrap's footer Close resolves
 * on an unchanged modal, though the × is also named Close and comes within
 * the margin. A healed winner must still lead it. Delete invoice INV-251's
 * row and add INV-260 after capture, and INV-260's checkbox, which nobody
 * remembered, is 0.98 alike: it doesn't lead the remembered rows' checkboxes,
 * so it isn't taken. Nor is a remembered lookalike one of a step's twins,
 * though it can match the fingerprint exactly (twinsOf below).
 *
 * Nor, for a step whose label sits beside its one icon, is a rival that
 * holds another icon while the best candidate still holds the step's
 * (otherIconThan below). Flowbite's bell is named View notifications by
 * text only a screen reader gets, beside its SVG. Reword it View all
 * notifications, and the apps button beside it comes within the margin,
 * but it holds another icon, so the bell resolves with no flag. The icon is
 * never scored: a bell whose icon changed with its state loses nothing, and
 * the apps button counts again.
 *
 * Nor is a rival in none of the named sections the step sat in, while the
 * best candidate still sits in all of them (section.ts). A release adds a
 * section named Workspace above the one named Account, each with a Billing
 * tab that looks exactly like the other. Account's still holds the step's
 * section, so it resolves with no flag, where the recorded selector found
 * Workspace's. And the other way round, a best candidate in none of the
 * step's named sections isn't taken on its score (`section_mismatch`): with
 * settings tabs that share one URL, a step on General's Save changes isn't
 * taken for Billing's while the Billing tab is open, though it shows there
 * flagged where a recorded selector finds it, as every selector does.
 *
 * A step that had a twin at capture is never taken on its score, even when
 * it leads. A twin looked exactly like the step and scored within the
 * margin of it, so no look could be remembered for it, and capture only
 * counts it (`twins`). Semantic UI's inbox has an Approve on Elliot's card
 * and another on Jenny's. With Jenny's removed, Elliot's is alone on the
 * page, matches exactly and leads by its whole score, and nothing it is
 * scored on says it is the other record's button.
 *
 * What tells twins apart is where each sits (amongTwins below). The one in
 * the step's own record is the step's, wherever the record moved: its row
 * has the record's key, or still shows what it showed at capture, or, once
 * the record was edited, its link still goes where the step's did, or it
 * still shows at least half of what only the step's row showed. Where no
 * row holds the record, it is the one the recorded CSS selector finds, as a
 * selector-based DAP takes it, unless that row was another twin's at
 * capture. The step shows with no flag, and the outcome says which decided
 * (`chosenBy`). Only one taken by its place while another twin still sits
 * in a row capture remembered is flagged, since the step's record has left
 * the author's own list and a new record is in its place (listSeenAtCapture
 * below). Where none says, the outcome is `ambiguous`, as it was at
 * capture, unless a selector is followed, flagged, as for any step the
 * score can't settle.
 *
 * Each twin's row is read as many levels above it as capture read the
 * step's. A release that wraps each row's control, such as a tooltip
 * trigger round Tailwind's Edit user, puts a level in between, and the
 * element read there is the cell. So where no twin's row holds the step's
 * record at that depth, each twin's own row is looked for one or two levels
 * higher, found as capture found the step's, and the twins are told apart
 * there by the same two things: the step's record, and where no row holds
 * it and the CSS selector, whose path the wrapper broke, finds nothing, the
 * step's place, flagged as above on the author's own list
 * (wrapped-rows.ts). The engine before this showed nothing on any such
 * page, where Playwright's locator, which counts no levels, found the step
 * (ODUX-51).
 *
 * Twins nothing on the page tells apart, such as two rows that show exactly
 * the same thing, are left to the selector. No rule is written for them:
 * real lists don't show the same record twice (decided 19 Nov 2026, ODUX-158).
 *
 * Where the best candidate fails a check, the engine follows the selectors
 * recorded at capture, as a selector-based DAP would, so it never misses a
 * guide one of them shows.
 * Rename Save to Save changes and the name check fails, but the CSS
 * selector, which doesn't read names, still finds the button. The step
 * shows, flagged for the author to confirm (`followed`). Where a redesign
 * changed the button's classes too, that selector finds nothing, and the
 * positional path and the XPath, which read no classes, still find it.
 * Where it wrapped the button in a new element, the CSS selector is read
 * through the wrapper, and where the step's record moved to another row of
 * a list that keys its rows, from the row with the step's key
 * (followRecorded below). Only a recorded selector is trusted past a failed
 * check, and only so far:
 *
 * - Never onto a remembered lookalike. Delete Export from the invoices
 *   toolbar, and Import invoices slides into its slot, where the selector
 *   finds it. Import was remembered as Export's neighbour, so it isn't
 *   followed, and the step shows nothing, which is right. A selector alone
 *   can't tell the two apart, which is why following every selector was
 *   rejected (PR #48).
 * - Never into a slot that holds another record's row (row.ts). Scroll a
 *   virtualized inbox down to email 60, and email 3's selector,
 *   `a:nth-child(3)`, finds email 54 in the third slot, which the list
 *   itself numbers 53 where email 3 was 2. Nothing is followed, and the
 *   step shows once email 3's row is back on the page. For a step with
 *   twins, a row that still shows what a twin's row showed at capture is
 *   another record's too. For a step with no twins on a list that keys its
 *   rows, so is a new record in the step's place on the author's own list,
 *   while every row of another customer's list is one the author never
 *   saw, and is followed into, flagged (recordCheck below).
 * - Never off the step's route. Where the route rules out every candidate,
 *   or the selector finds an element on another route, nothing is followed:
 *   the route is the page check the author never has to write.
 *
 * The tier still says what drifted. A step followed on a page where nothing
 * changed is `exact` and flagged; one whose name changed is `healed` and
 * flagged. The flag on an unchanged page is still a cost, since the author
 * is asked about something that didn't change: better evidence should let
 * the step resolve on its score there.
 *
 * Only the best candidate and its rivals within the margin are scored in
 * full, which is all the decision needs: the outcome is the one scoring
 * every candidate would give.
 */
export function resolve<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  options: ResolveOptions = {},
): ResolveOutcome<Handle> {
  const { margin, minimumEvidence, minimumNameSimilarity } = {
    ...defaultThresholds,
    ...options.thresholds,
  };
  const remembered = lookalikeCheck(fingerprint, options.user);
  const canWin = (score: CandidateScore<Handle>) => !remembered(score);
  const scores = scoreContenders(fingerprint, provider.candidates(), margin, options, canWin);
  const best = scores.find(canWin);
  if (best === undefined) return abstained("no_candidates", "abstain", []);
  const exact = driftedSignals(best).length === 0;
  // The best, then the rivals it doesn't lead by the margin. Scores are best
  // first, so the first rival is the runner-up, and the rest are looked at
  // only until three are reported.
  const closest = [best];
  let runnerUp: CandidateScore<Handle> | undefined;
  const otherIcon = otherIconThan(fingerprint, provider, best);
  const sections = namedSections(fingerprint, options.locale);
  const otherSection = otherSectionThan(sections, best);
  for (const score of scores) {
    if (
      score === best ||
      (exact && remembered(score)) ||
      otherIcon?.(score) ||
      otherSection?.(score)
    ) {
      continue;
    }
    runnerUp ??= score;
    if (closest.length === closestReported || best.total - score.total >= margin) break;
    closest.push(score);
  }
  // A candidate alone on the page leads by its whole total.
  const leads = best.total - (runnerUp?.total ?? 0) >= margin;
  // The score couldn't tell the step from its twin at capture, so it can't
  // say which of them a candidate that now leads is.
  const twinned = (fingerprint.twins ?? 0) > 0;
  const failed: FailedCheck | undefined =
    best.evidence < minimumEvidence
      ? "too_weak"
      : !leads || twinned
        ? "ambiguous"
        : nameMismatch(best, minimumNameSimilarity)
          ? "name_mismatch"
          : leftSections(sections, best)
            ? "section_mismatch"
            : undefined;
  if (failed === undefined) return resolved(best);
  const whose = recordCheck(fingerprint, provider);
  // Each selector is asked once, and only when a rule needs it: a twin found
  // by its record needs none.
  const finds = recordedFinds(fingerprint, provider, remembered, whose, options);
  if (failed === "ambiguous" && twinned && exact) {
    const twins = twinsOf(scores, best, remembered, margin);
    if (twins) {
      const rows = twinRowsOf(fingerprint, provider, twins);
      const atDepth = recordHolders(fingerprint, provider, twins, rows);
      // No twin's row holds the record where capture read it, so a release
      // may have wrapped each row's control (wrapped-rows.ts).
      const lists = atDepth.length === 0 ? twinListsOf(fingerprint, provider, twins) : undefined;
      const own = lists && wrappedRows(fingerprint, provider, twins, lists);
      const inRecord = own === undefined ? atDepth : wrappedHolders(fingerprint, twins, own);
      const place = {
        rowsRemembered: fingerprint.twinRows !== undefined,
        everyTwin: twins.length === (fingerprint.twins ?? 0) + 1,
      };
      const chosen =
        amongTwins(
          inRecord,
          () => finds("css"),
          whose,
          place,
          (found) => listSeenAtCapture(fingerprint, provider, twins, rows, found, lists),
        ) ??
        amongWrapped(own, inRecord, finds, place, () =>
          wrappedPlace(fingerprint, provider, twins, rows, own ?? []),
        );
      if (chosen) return chosen;
    }
  }
  const followed =
    followRecorded(finds) ??
    bestThroughWrapper(fingerprint, provider, best, scores, remembered, whose, minimumEvidence);
  if (followed !== undefined) {
    return resolved(followed.match, { selector: followed.selector, failed });
  }
  // Too weak, a name mismatch or a twin at capture, while leading, leaves
  // one candidate for the author to confirm.
  return abstained(failed, leads ? "low" : "abstain", closest);
}

/**
 * Whether a rival holds another icon than the one a labelled step held at
 * capture, where the best candidate still holds that icon. Such a rival
 * isn't the runner-up (agreed 19 Nov 2026). Undefined where the step recorded no icon, the best candidate no
 * longer holds it, or the platform reads no icons.
 *
 * Flowbite's header has a bell and an apps button, each an SVG beside a
 * label only a screen reader gets: View notifications, View apps. Reword
 * the bell View all notifications, and it comes within the margin of the
 * apps step on its name, so the step is shown only flagged. Their icons
 * still differ, so the apps button leads.
 *
 * The icon is never scored. One that changed with its control's state, as
 * a toggle's does, takes nothing from the step: the best candidate then
 * holds another icon, and no rival is left out. A rival with no icon at all
 * still counts, since nothing then says it is another control.
 */
function otherIconThan<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  best: CandidateScore<Handle>,
): ((score: CandidateScore<Handle>) => boolean) | undefined {
  const recorded = fingerprint.labelledIcon;
  if (recorded === undefined || provider.icon === undefined) return undefined;
  const iconOf = provider.icon.bind(provider);
  if (iconOf(best.candidate) !== recorded) return undefined;
  return ({ candidate }) => {
    const icon = iconOf(candidate);
    return icon !== undefined && icon !== recorded;
  };
}

/**
 * How a recorded selector is looked up: as recorded, or the CSS selector
 * read through a wrapper a release added (followRecorded).
 */
type Lookup = RecordedSelectorName | "cssThroughWrapper" | "cssInKeyedRow";

/** The element a recorded selector finds, scored, when the engine may take it. */
type RecordedFinds<Handle> = (lookup: Lookup) => CandidateScore<Handle> | undefined;

/** The element the engine follows a recorded selector to, and which selector found it. */
interface Follow<Handle> {
  readonly match: CandidateScore<Handle>;
  readonly selector: RecordedSelectorName;
}

/**
 * Looks a recorded selector up, once: the element it finds, scored, when
 * the engine may take it. That is an element that renders, on the step's
 * route, that isn't a remembered lookalike and isn't in another record's
 * row. A selector recorded inside a frame is looked up inside that frame
 * (`frames`), never in the page around it. Undefined otherwise, or where
 * capture recorded no such selector or the platform follows none. The
 * engine follows it, flagged, past a failed check, and takes the CSS
 * selector's with no flag among a step's twins.
 *
 * The element needn't be the best candidate, nor scored among the
 * contenders: rename MUI's Clients link Customers, and Home scores highest,
 * while the selector still finds the renamed link. So it's scored here on
 * its own, which also leaves out an element on another route.
 */
function recordedFinds<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  remembered: (score: CandidateScore<Handle>) => boolean,
  whose: (candidate: Candidate<Handle>) => RecordOf,
  options: ResolveOptions,
): RecordedFinds<Handle> {
  const asked = new Map<Lookup, CandidateScore<Handle> | undefined>();
  const look = (lookup: Lookup) => {
    const recorded = fingerprint.signals.recordedSelectors;
    const name = lookup === "cssThroughWrapper" || lookup === "cssInKeyedRow" ? "css" : lookup;
    const selector = recorded?.[name];
    const { row } = fingerprint.signals;
    const inRow =
      lookup === "cssInKeyedRow" && row?.key !== undefined
        ? { key: row.key, depth: row.depth }
        : undefined;
    const found =
      selector === undefined || (lookup === "cssInKeyedRow" && inRow === undefined)
        ? undefined
        : provider.follow?.(
            name,
            selector,
            recorded?.frames,
            lookup === "cssThroughWrapper",
            inRow,
          );
    if (found === undefined) return undefined;
    // On most pages the selectors find the same element, already scored.
    for (const score of asked.values()) {
      if (score?.candidate.handle === found.handle) return score;
    }
    if (whose(found) === "another") return undefined;
    if (lookup === "cssThroughWrapper" && throughWrapperInAnotherRow(fingerprint, whose, found)) {
      return undefined;
    }
    const [score] = scoreCandidates(fingerprint, [found], options);
    return score === undefined || remembered(score) ? undefined : score;
  };
  return (lookup) => {
    if (!asked.has(lookup)) asked.set(lookup, look(lookup));
    return asked.get(lookup);
  };
}

/**
 * The element the engine follows a recorded selector to, flagged, and the
 * selector that found it. Undefined when none finds an element the engine
 * may take (recordedFinds).
 *
 * Capture records up to three, since recorders differ in what they save: a
 * CSS selector by tag and classes, a positional path that counts every
 * child at each level, and an XPath that counts the children with the same
 * tag. A competitor shows its guide wherever its own one finds the element,
 * so the engine asks each of them:
 *
 * - Bootstrap's Send message is reworded Send email and restyled from
 *   btn-primary to btn-success. The name check fails, the CSS selector
 *   finds nothing, and both paths still find the button.
 * - Remove the Filter tasks input from shadcn's toolbar, and the Status
 *   filter after it moves up a child. Its positional path now finds
 *   Priority, which was remembered beside it, and its XPath, which counts
 *   only the buttons, still finds Status.
 *
 * Where the CSS selector finds nothing the engine may take, it is read
 * through a wrapper a release added, before the two paths are asked
 * (`throughWrapper` on the provider, ODUX-165). A redesign rewords
 * Bootstrap's sidebar link Orders as Order history and wraps it in a
 * tooltip trigger. The name check fails, and the wrapper sits between the
 * levels the CSS selector names with `>`, `li.nav-item:nth-child(2) >
 * a.nav-link`, and below the levels both paths count, so as recorded all
 * three find nothing. Read with each `>` as any number of levels, the CSS
 * selector still finds the link, as Selenium IDE's locator, which skips
 * levels, does. Read so, it can match more than it did: what it would
 * find once the step is gone is remembered at capture, as the selector's
 * next match is, and is never followed. It is read so only after the
 * selector as recorded finds nothing the engine may take, so wherever that
 * finds the step, nothing changes.
 *
 * Where they find different elements, it takes the one that scores highest
 * against the fingerprint, and the first asked where two score the same.
 * Restyle Bootstrap's Export from btn-outline-secondary to btn-secondary,
 * and the CSS selector recorded for the modal's Close,
 * `button.btn.btn-secondary`, finds Export first. Close's paths still find
 * Close, which scores higher. Only elements a recorded selector finds are
 * considered, so the engine shows a step nowhere a selector-based DAP
 * wouldn't.
 *
 * An element that matches the fingerprint exactly can't be outscored. Once
 * a selector finds one, the rest aren't asked, so on a page nobody changed
 * following costs one lookup, as it did with one selector.
 *
 * Where none of the three finds anything the engine may take, and the step's
 * row had a record key, the CSS selector is read from the row that carries
 * that key: the levels it names below the row, looked up in that row only,
 * as Cypress's selector starts from it (`inRow` on the provider, ODUX-173).
 * Ant Design's member name is a link with no href, told by its text alone,
 * recorded on the third row. Edit the member, so the name reads Priya
 * Natarajan (edited), and the list sorts the row to the end: the score
 * can't settle it, and all three selectors find the third row, another
 * member's, which isn't taken. Read from `data-row-key="1179"`, the CSS
 * selector's `td.ant-table-cell:nth-child(2) > a` still finds her link.
 * The key is the record's id, so its row is the step's wherever it sits.
 * Asked last, so wherever a selector finds anything as it is, nothing
 * changes: on the benchmark it changes only those looks.
 *
 * Its cost is the CSS selector's own: a column added before the step's
 * moves its place in the row, and a link that sits right in the new
 * column's cell is shown, flagged, as the selector shows it on a row that
 * didn't move: a known limit, which no fixture shows. A list that gives a new record a
 * deleted one's key would lead it there too, but a database doesn't reuse
 * an id.
 */
function followRecorded<Handle>(finds: RecordedFinds<Handle>): Follow<Handle> | undefined {
  let best: Follow<Handle> | undefined;
  for (const selector of recordedSelectors) {
    const match = finds(selector) ?? (selector === "css" ? finds("cssThroughWrapper") : undefined);
    if (match === undefined || (best !== undefined && match.total <= best.match.total)) continue;
    best = { match, selector };
    if (driftedSignals(match).length === 0) break;
  }
  if (best !== undefined) return best;
  const inKeyedRow = finds("cssInKeyedRow");
  return inKeyedRow === undefined ? undefined : { match: inKeyedRow, selector: "css" };
}

/**
 * The score's own best candidate, followed, flagged, where the recorded CSS
 * selector read through a wrapper matches it and no recorded selector finds
 * anything the engine may take (followRecorded, ODUX-228). The selector
 * then only confirms what the score picked, and never picks an element of
 * its own.
 *
 * A web component's own element has no class, so the CSS selector recorded
 * for Shoelace's Save is its tag and its place, `sl-button:nth-child(2)`.
 * One release rewords it Save article and wraps it. Save then ties with
 * Discard changes, 0.2 each from the recorded name, and Discard changes,
 * remembered at capture, is never taken but still holds Save back. As
 * recorded, the selector finds the first card's Preview, and read through
 * the wrapper, `:nth-child(2) > sl-button:only-child`, it finds the
 * toolbar's Redo first: both remembered, so neither is taken, and the step
 * showed nothing, as every baseline did. Save is the fourth element that
 * reading matches, and the best candidate.
 *
 * Only the best candidate, never the first of the reading's matches the
 * engine may take. On a Django changelist whose filter forms below each put
 * their third field's input alone in a div, the reading of a removed Search
 * button, `:nth-child(3) > input:only-child`, matches each form's third
 * input. Capture remembers the first, and walking on found the second form's
 * checkbox, flagged, where nothing is right (through-wrapper.test.ts).
 *
 * And only where the score has picked one: the best candidate clears the
 * evidence floor, no other candidate the engine may take scores as high,
 * and the step had no twins, which the score never tells apart.
 */
function bestThroughWrapper<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  best: CandidateScore<Handle>,
  scores: readonly CandidateScore<Handle>[],
  remembered: (score: CandidateScore<Handle>) => boolean,
  whose: (candidate: Candidate<Handle>, depth?: number) => RecordOf,
  minimumEvidence: number,
): Follow<Handle> | undefined {
  const recorded = fingerprint.signals.recordedSelectors;
  if (recorded?.css === undefined || provider.matchesThroughWrapper === undefined) return undefined;
  if ((fingerprint.twins ?? 0) > 0 || best.evidence < minimumEvidence) return undefined;
  const tied = (score: CandidateScore<Handle>) =>
    score !== best && score.total >= best.total && !remembered(score);
  if (scores.some(tied)) return undefined;
  const { candidate } = best;
  if (whose(candidate) === "another") return undefined;
  if (throughWrapperInAnotherRow(fingerprint, whose, candidate)) return undefined;
  if (!provider.matchesThroughWrapper(recorded.css, recorded.frames, candidate)) return undefined;
  return { match: best, selector: "css" };
}

/**
 * The step's twins on the page: every candidate that matches the
 * fingerprint exactly and isn't a remembered lookalike, the best included,
 * in the page's order. Undefined when some other candidate comes within the
 * margin of them, since twins are then not all that holds the best one
 * back, and the rules for twins don't decide it.
 *
 * A remembered lookalike is never taken for the step, so it is no twin
 * either, though it can match the fingerprint exactly: a look holds the
 * element's classes, and a fingerprint records none for a step that has
 * none. Ant Design puts each row's Delete, a link with no classes, in a
 * Space item that holds only the link, so the item reads Delete too and
 * scores as the link does, while its class gives it another look, which
 * capture remembers. A release that wraps each Space item, or each Space,
 * puts the item four levels below the row, where capture read the link's
 * row. As a twin, it was taken by its record there, with no flag, where
 * Playwright's locator found the link (ODUX-174). Left out, no twin's row
 * holds the record at that depth, and the link's own row is found a level
 * higher (wrapped-rows.ts).
 *
 * A remembered lookalike is no rival to an exact match either. Any other
 * candidate within the margin holds the best one back, whether it was on
 * the page at capture or arrived since.
 */
function twinsOf<Handle>(
  scores: readonly CandidateScore<Handle>[],
  best: CandidateScore<Handle>,
  remembered: (score: CandidateScore<Handle>) => boolean,
  margin: number,
): CandidateScore<Handle>[] | undefined {
  const twins: CandidateScore<Handle>[] = [];
  for (const score of scores) {
    // Asked first, since a remembered lookalike can match exactly.
    if (remembered(score)) continue;
    if (driftedSignals(score).length === 0) twins.push(score);
    // Best first, so no later candidate comes closer than this one.
    else return best.total - score.total >= margin ? twins : undefined;
  }
  return twins;
}

/**
 * Which of the step's twins is the step's element, resolved with what
 * decided, or undefined when nothing says. A twin matches the fingerprint
 * exactly, so no score tells one from another: the same Select row checkbox
 * on every row of a tasks table, the step's on task 4113's row.
 *
 * - The one in the step's record, where exactly one is (`inRecord`). It
 *   needs no selector, so it finds the step where its record moved. Add a
 *   task at the top, and task 4113's checkbox is on the fourth row, where
 *   the selector recorded on the third finds another task's. Rename task
 *   4113 and sort it to the bottom, and its row still shows its id, which
 *   no other row does (editedRecord in row.ts).
 * - Otherwise the one the recorded CSS selector finds, as a selector-based
 *   DAP takes it, when its row is one nobody saw at capture: another customer's
 *   tasks, where the step's place is all there is to go by. Never when its
 *   row is another record's by the list's own account, or shows what a
 *   twin's row showed at capture: delete task 4113, and the task that
 *   slides into the third row is still the task it was.
 * - Where several rows hold the step's record, the selector must find one
 *   of those. Rows that show exactly what the step's showed are the same:
 *   capture remembers what they show as a twin's row too, so none is taken
 *   by it alone, and the selector's place decides. A real list rarely shows
 *   a row twice, so nothing more is done for it (ODUX-158).
 * - A place says which twin only where it can't have changed hands unseen:
 *   capture remembered the twins' rows, so one of them in the step's place
 *   is known, or every twin is still on the page (`place`). Where capture
 *   could remember nothing of the twins' rows, the place says only while
 *   every twin is still on the page, and so does a row that shows what the
 *   step's showed where a twin's row showed it too. A
 *   header's search, bell and settings buttons, drawn with images the
 *   engine doesn't read, sit in no rows and show no text. Remove the bell,
 *   and settings is in its place, one of two left where there were three.
 *   Nothing says which one went, so the place is no longer taken on its
 *   own: a selector is followed, flagged, as it was before twins were told
 *   apart.
 *
 * Neither is flagged. On a page nobody changed there is nothing for the
 * author to confirm, and after a change the record says more than a
 * selector could.
 */
function amongTwins<Handle>(
  inRecord: readonly CandidateScore<Handle>[],
  follow: () => CandidateScore<Handle> | undefined,
  whose: (candidate: Candidate<Handle>) => RecordOf,
  place: { readonly rowsRemembered: boolean; readonly everyTwin: boolean },
  seenAtCapture: (found: CandidateScore<Handle>) => boolean,
): Exact<Handle> | undefined {
  const chosen = (match: CandidateScore<Handle>, chosenBy: ChosenBy): Exact<Handle> => ({
    status: "resolved",
    tier: "exact",
    match,
    chosenBy,
  });
  const [mine, ...others] = inRecord;
  if (mine !== undefined && others.length === 0) return chosen(mine, "record");
  const found = follow();
  if (found === undefined || driftedSignals(found).length > 0) return undefined;
  const at = whose(found.candidate);
  // The step's row, or, while every twin is on the page, one that shows what
  // the step's showed where a twin's showed it too, and so can't be told
  // from it: taken as a selector-based DAP takes it.
  if (at === "step" && (mine !== undefined || place.everyTwin)) return chosen(found, "position");
  if (mine !== undefined || at !== "unknown") return undefined;
  if (!place.rowsRemembered && !place.everyTwin) return undefined;
  // The step's record left the list the author captured on, and a record
  // nobody saw sits in its place: shown, as a selector shows it, and
  // flagged, so the author learns the record is gone (agreed 18 Nov 2026).
  if (!seenAtCapture(found)) return chosen(found, "position");
  return { ...chosen(found, "position"), followed: { selector: "css", failed: "ambiguous" } };
}

/**
 * On a list a release wrapped, where no twin's own row holds the step's
 * record and the recorded CSS selector finds nothing, the twin whose own row
 * sits at the step's place, decided as amongTwins decides the twin the
 * selector finds on a list nobody wrapped: another customer's list, every
 * row's Edit user wrapped in a tooltip trigger. The selector recorded
 * `div > button` on the third row, and finds nothing through the wrapper.
 * Undefined where nobody wrapped (wrappedPlace in wrapped-rows.ts).
 */
function amongWrapped<Handle>(
  own: readonly unknown[] | undefined,
  inRecord: readonly CandidateScore<Handle>[],
  finds: RecordedFinds<Handle>,
  place: { readonly rowsRemembered: boolean; readonly everyTwin: boolean },
  placed: () => PlacedTwin<Handle> | undefined,
): Exact<Handle> | undefined {
  if (own === undefined || inRecord.length > 0 || finds("css") !== undefined) return undefined;
  const twin = placed();
  if (twin === undefined) return undefined;
  return amongTwins([], () => twin.found, twin.whose, place, twin.seenAtCapture);
}

/**
 * The row of each twin, read at the depth the step's own row was recorded
 * at, or undefined where the fingerprint has no row or the platform reads
 * none. Read once, since the rules ask several things of the same rows,
 * and each row reads each field only when asked (engine-web's row.ts).
 */
function twinRowsOf<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  twins: readonly CandidateScore<Handle>[],
): readonly (Row | undefined)[] | undefined {
  const { row } = fingerprint.signals;
  if (row === undefined || provider.row === undefined) return undefined;
  return twins.map(({ candidate }) => provider.row?.(candidate, row.depth));
}

/**
 * Whether the list the twin found by the step's place sits in is the one
 * the author captured on: another twin in the same list still sits in a
 * row capture remembered as a twin's (rememberedTwinRow in row.ts).
 * Twins in other lists say nothing of this one: Django's sidebar has a
 * table for each app, and the step's table given another customer's
 * records sits below Authentication's, which reads as it did.
 *
 * Where no row holds the step's record, the twin in its place is taken,
 * as a selector takes it (amongTwins). That is right for another
 * customer's list, where every row is new and the place is all there is
 * to go by. In the author's own list it means the step's record left:
 * Jenny's request on Semantic UI's inbox deleted and a new one put in its
 * exact place,
 * while Elliot's card still reads as it did. The new card's Approve is
 * shown, as every selector shows it, and flagged for the author to
 * confirm, since it isn't the request the step was recorded on.
 *
 * The cost is a record edited past what its row can be known by, which
 * reads as one that arrived: Django's sidebar, where the Customers row
 * shows one thing no other row does, its name, and the name changed. The
 * step is shown there too, flagged, where it was shown with no flag.
 */
function listSeenAtCapture<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  twins: readonly CandidateScore<Handle>[],
  rows: readonly (Row | undefined)[] | undefined,
  found: CandidateScore<Handle>,
  lists: readonly (Handle | undefined)[] | undefined,
): boolean {
  const { row } = fingerprint.signals;
  if (row === undefined || rows === undefined || fingerprint.twinRows === undefined) return false;
  const remembered = new Set(fingerprint.twinRows);
  // Each twin's list as twinListsOf read it, where it did.
  const listOf = (candidate: Candidate<Handle>, at?: number) =>
    lists !== undefined && at !== undefined ? lists[at] : provider.rowList?.(candidate, row.depth);
  const list = listOf(found.candidate);
  return twins.some(
    ({ candidate }, at) =>
      candidate.handle !== found.candidate.handle &&
      listOf(candidate, at) === list &&
      rememberedTwinRow(row, rows[at], remembered),
  );
}

/**
 * The twins that sit in the step's own record, by its key or by what its
 * row shows. Where no row shows all of that, the one twin whose own link
 * goes where the step's did, and else the one row that still shows most of
 * what only the step's showed (editedRecord in row.ts). None where the
 * fingerprint's row has none of these, or the platform reads no rows.
 *
 * A link's target names the record it acts on, and an edit to what the
 * row shows doesn't move it. Django's sidebar has an Add link on each
 * model's row, and the Customers row shows one thing no other row does,
 * its label. Rename Customers to Clients, or take the label away, and no
 * row shows what Customers' did or any of its own parts, but only one Add
 * still goes to `/admin/billing/customer/add/` (agreed 19 Nov 2026). A new
 * record in its place links elsewhere, so it is still taken by its place,
 * and flagged (listSeenAtCapture).
 */
function recordHolders<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
  twins: readonly CandidateScore<Handle>[],
  rows: readonly (Row | undefined)[] | undefined,
): CandidateScore<Handle>[] {
  const { row } = fingerprint.signals;
  if (row === undefined || rows === undefined) return [];
  const { key, content, target } = row;
  if (key === undefined && content === undefined && target === undefined) return [];
  // What the step's row showed, where a twin's row showed it too, says
  // nothing of which is the step's: edit the step's row, and its double is
  // the one row left showing it (ODUX-158).
  const shared =
    key === undefined && content !== undefined && fingerprint.twinRows?.includes(content);
  const exact = shared ? [] : twins.filter((_, at) => holdsRecord(row, rows[at]));
  if (exact.length > 0) return exact;
  // Read only here, once no row shows all of what the step's showed: after
  // an edit, never on a page nobody changed.
  if (target !== undefined && provider.target !== undefined) {
    const targetOf = provider.target.bind(provider);
    const linked = twins.filter(({ candidate }) => targetOf(candidate) === target);
    if (linked.length === 1) return linked;
  }
  const edited = editedRecord(row, rows);
  const twin = edited === undefined ? undefined : twins[edited];
  return twin === undefined ? [] : [twin];
}

/**
 * Whose record a candidate's row holds, read at the depth the step's own
 * row was recorded at. Unknown where the fingerprint has no row, or the
 * platform reads none.
 *
 * The rows capture remembered as other records' are the rows of the
 * step's twins (`twinRows`), or for a step with no twins, the other rows
 * of its list (`listRows`). For such a step, a row whose key none of them
 * had holds a record the author never saw only while no row of its list
 * has one of those keys either. On another customer's invoices, INV-902
 * sits where INV-252 did, so the selector recorded on INV-252's menu is
 * followed to INV-902's, flagged, as every selector shows it there. On the
 * author's own, with INV-252 deleted and the new INV-260 in its row,
 * INV-251 and INV-253 still sit around it: the list is the author's, and
 * INV-260 a new record in the step's place, which isn't taken, where each
 * selector shows it with no flag (decided 23 Nov 2026, ODUX-132: no look on
 * the benchmark gets worse). A step with twins is shown on that row,
 * flagged, instead (listSeenAtCapture above, ODUX-147).
 *
 * The cost, agreed the same day: where none of the rows capture saw is on
 * the page, the author's own list reads as another customer's. Twenty new
 * invoices above INV-252 on a grid that renders one screenful fill that
 * screen, and INV-279's menu in the step's place is followed, flagged, until
 * the author scrolls to INV-252. Nothing on the page tells the two lists
 * apart, and only the author's account has this one: a known limit.
 */
function recordCheck<Handle>(
  fingerprint: Fingerprint,
  provider: CandidateProvider<Handle>,
): (candidate: Candidate<Handle>, depth?: number) => RecordOf {
  const { row } = fingerprint.signals;
  if (row === undefined || provider.row === undefined) return () => "unknown";
  const { listRows } = fingerprint;
  const remembered = new Set(fingerprint.twinRows ?? listRows);
  const { key } = row;
  return (candidate, depth = row.depth) => {
    const found = provider.row?.(candidate, depth);
    const at = recordOf({ ...row, depth }, found, remembered);
    if (at !== "unknown" || listRows === undefined || key === undefined) return at;
    if (found?.key?.attribute !== key.attribute) return at;
    const keys = provider.rowKeys?.(candidate, depth, key.attribute) ?? [];
    return keys.some((value) => remembered.has(fnv1a(value))) ? "another" : "unknown";
  };
}

/**
 * Whether an element the CSS selector found through a wrapper sits in
 * another record's row, read at each level above the depth capture read the
 * step's that a wrapper inside the row can have pushed the row up to
 * (wrapperLevels in wrapped-rows.ts), as recordedFinds has read the recorded
 * depth itself. Another record's at any of them rules it out, as for a twin
 * found by its place on a wrapped list.
 *
 * Tailwind's users table, with every row's Edit user wrapped in a tooltip
 * trigger: delete Michael Gough, the step's user, and Bonnie Green's row
 * slides into his place, where the selector read through the wrapper finds
 * her Edit user. Two levels above the button is now the cell, which says
 * nothing, and one level higher is her row, which capture saw as a twin's,
 * so it isn't taken, and the step shows nothing, as it did.
 */
function throughWrapperInAnotherRow<Handle>(
  fingerprint: Fingerprint,
  whose: (candidate: Candidate<Handle>, depth?: number) => RecordOf,
  candidate: Candidate<Handle>,
): boolean {
  const depth = fingerprint.signals.row?.depth;
  if (depth === undefined) return false;
  for (let level = 1; level <= wrapperLevels; level++) {
    if (whose(candidate, depth + level) === "another") return true;
  }
  return false;
}

/** Points at `match`: exact when nothing it's scored on drifted, healed otherwise. */
function resolved<Handle>(match: CandidateScore<Handle>, followed?: Followed): Resolved<Handle> {
  const flag = followed === undefined ? {} : { followed };
  const [first, ...rest] = driftedSignals(match);
  if (first === undefined) return { status: "resolved", tier: "exact", match, ...flag };
  return { status: "resolved", tier: "healed", match, drifted: [first, ...rest], ...flag };
}

/**
 * Whether a scored candidate is one of the fingerprint's remembered
 * lookalikes. Each candidate's look is hashed at most once, and only when a
 * rule asks: a row's control can have 400 near-twins within the margin, and
 * the rules need only the few at the top.
 */
function lookalikeCheck<Handle>(
  fingerprint: Fingerprint,
  user: UserAttributes | undefined,
): (score: CandidateScore<Handle>) => boolean {
  const lookalike = rememberedLookalikes(fingerprint, user);
  if (lookalike === undefined) return () => false;
  const known = new Map<CandidateScore<Handle>, boolean>();
  return (score) => {
    let answer = known.get(score);
    if (answer === undefined) known.set(score, (answer = lookalike(score.candidate.signals)));
    return answer;
  };
}

/**
 * Whether the candidate's name is too far from the captured one to trust
 * without a stable id. The name is the accessible name or the visible text,
 * whichever is closer. For a fingerprint named by its icon, the icon is
 * compared as the name (scorer.ts), so another icon is another name. With
 * none of them compared there is nothing to go by.
 */
function nameMismatch<Handle>({ breakdown }: CandidateScore<Handle>, minimum: number): boolean {
  if (breakdown.stableIds?.similarity === 1) return false;
  const { accessibleName, textNormalized } = breakdown;
  if (accessibleName === undefined && textNormalized === undefined) return false;
  return Math.max(accessibleName?.similarity ?? 0, textNormalized?.similarity ?? 0) < minimum;
}

function abstained<Handle>(
  reason: Abstained<Handle>["reason"],
  tier: Abstained<Handle>["tier"],
  closest: readonly CandidateScore<Handle>[],
): Abstained<Handle> {
  return { status: "abstained", tier, reason, closest };
}
