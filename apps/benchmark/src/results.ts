import type { AbstainReason, ChosenBy, Followed, Tier, Tuning } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";

/**
 * The attribute that marks each step's element in a fixture, with the step's
 * name as its value: `<button data-bench-step="export">`. It says which
 * element is right, so the engine can't grade itself. No signal reads it,
 * and the harness checks that on every fixture.
 */
export const marker = "data-bench-step";

/**
 * The ways of finding a step's element that our engine is compared against,
 * each a locator recorded when the author picks the element, and looked up
 * again on the changed page. The first three are the selectors a simple
 * recorder saves. The last three are the locators that test automation's
 * tools record, each run with its own code at its default options
 * (ODUX-163). src/page/baselines/README.md says how each is run.
 */
export type Baseline = SimpleRecorder | TestTool;

/** The selectors a simple recorder saves, which engine-web's capture records too. */
export type SimpleRecorder = "css-selector" | "absolute-xpath" | "nth-child-path";

/** The test automation tools whose locators are baselines. */
export type TestTool = "playwright" | "selenium-ide" | "cypress";

/**
 * The baselines recorded and looked up inside the page. Playwright's
 * locators are recorded and looked up from Node, through its own API
 * (src/harness/playwright.ts).
 */
export type PageBaseline = Exclude<Baseline, "playwright">;

/**
 * A real product run beside the engine and the baselines, on request: the
 * guide its own picker and builder make of each step, played by its own
 * script on the mutated page. See src/products.
 */
export type Product = "usertour";

/** What a step records on the unchanged fixture, for each engine to find its element by. */
export interface CapturedStep {
  readonly step: string;
  readonly fingerprint: Fingerprint;
  /**
   * Each baseline's locator for the step, or null where a test automation
   * tool made none that finds the element on the page it was recorded on.
   * Its user's test would fail there and then, so it finds nothing on
   * every look. The simple recorders' selectors always find it.
   *
   * Playwright's is recorded from Node by captureOn in harness.ts, after
   * the page's own capture, which leaves it null.
   */
  readonly selectors: Readonly<Record<SimpleRecorder, string> & Record<TestTool, string | null>>;
  /**
   * For a step inside a same-origin iframe, how to find that iframe from
   * the page: its selector, after those of the iframes around it, outermost
   * first. Each baseline looks its selector up inside it, as a DAP that
   * supports iframes does. Left out for a step in the page's own document.
   */
  readonly frames?: readonly string[];
}

/** Enough of an element to tell which one it is when reading the results. */
export interface ElementSummary {
  /** The step it's marked for, if any. */
  readonly step: string | null;
  readonly tag: string;
  readonly role: string | null;
  readonly name: string | null;
}

/**
 * What looking for one step's element came to on the mutated page.
 *
 * - `right`: it pointed at the element marked for the step.
 * - `wrong`: it pointed at another element, or at any element when the
 *   mutation removed the step's.
 * - `nothing`: it abstained, or its selector matched nothing. That is the
 *   right answer when `expected` is null, and a miss otherwise.
 */
export type Verdict = "right" | "wrong" | "nothing";

/** What our engine's resolution of a step's fingerprint came to. */
export interface FingerprintResult {
  readonly engine: "fingerprint";
  readonly step: string;
  /** The step's element on the mutated page, or null when the mutation removed it. */
  readonly expected: ElementSummary | null;
  readonly verdict: Verdict;
  readonly tier: Tier;
  /** Why it abstained, or null when it resolved. */
  readonly reason: AbstainReason | null;
  /**
   * When it showed the step flagged for the author to confirm: the selector
   * recorded at capture that it followed, and the check its own best
   * candidate failed. Null when it resolved on its score or abstained. A wrong element it shows flagged is still wrong, but the
   * author is told, where a selector's is silent.
   */
  readonly followed: Followed | null;
  /**
   * For a step that had twins at capture, what told its element from them:
   * its record or the recorded selector's position. Null for every other outcome.
   */
  readonly chosenBy: ChosenBy | null;
  /** What it pointed at, or null when it abstained. */
  readonly found: ElementSummary | null;
  /**
   * What came closest when it abstained, as the engine reports it: the best
   * candidate, then the rivals it doesn't lead by the margin, at most three
   * in all. Empty when it resolved, and when there was nothing to score. A
   * `low` outcome has the best candidate alone, and where that is the
   * step's element it costs the author one click, which the report counts
   * apart from other misses.
   */
  readonly closest: readonly ClosestCandidate[];
}

/**
 * A candidate an abstain came close to, with the two numbers the engine's
 * checks read, so a list of abstains says what held each back without
 * running the page again.
 */
export interface ClosestCandidate extends ElementSummary {
  /** Its score from 0 to 1, where 1 matches everything the fingerprint has. The margin is read on it. */
  readonly total: number;
  /** How much matched, in the units of the weights. The evidence floor is read on it. */
  readonly evidence: number;
}

/**
 * What a baseline's locator found on the mutated page, by the rule its
 * runner follows: a simple recorder's selector and Selenium IDE's locator
 * take their first match, as `querySelector` returns it, and Playwright's
 * and Cypress's act only on a locator that matches one element. It has no
 * tier and never abstains.
 */
export interface SelectorResult {
  readonly engine: Baseline;
  readonly step: string;
  /**
   * The locator recorded on the unchanged page, so a reader can check what
   * was compared, or null where a test automation tool recorded none.
   */
  readonly selector: string | null;
  /** The step's element on the mutated page, or null when the mutation removed it. */
  readonly expected: ElementSummary | null;
  readonly verdict: Verdict;
  /** The element it acted on, or null when it found none. */
  readonly found: ElementSummary | null;
}

/**
 * What a real product's guide for the step came to on the mutated page,
 * read from what it drew (src/page/tooltip.ts): the element its tooltip
 * points at, or nothing when it drew none within the wait.
 */
export interface ProductResult {
  readonly engine: Product;
  readonly step: string;
  /**
   * The selector its picker saved for the step on the unchanged page, at
   * the picker's default rules. Null where its picker can't pick the
   * element, so the product has no guide for the step and shows nothing.
   */
  readonly selector: string | null;
  /** The step's element on the mutated page, or null when the mutation removed it. */
  readonly expected: ElementSummary | null;
  readonly verdict: Verdict;
  /** What its tooltip pointed at, or null when it drew none. */
  readonly found: ElementSummary | null;
  /**
   * How many elements have the box its tooltip pointed at. Above 1, nothing
   * drawn tells them apart, such as a button and the span that fills it.
   * 0 when it drew no tooltip.
   */
  readonly among: number;
  /**
   * Whether the product recorded that it couldn't show the step, where its
   * author can see it: for Usertour, the look's session ended as
   * `tooltip_target_missing`. A product never records that it pointed at
   * the wrong element, since it doesn't know.
   */
  readonly reported: boolean;
}

/**
 * Where a product's tooltip is in what it draws, as selectors into the
 * page: the element it draws everything inside, the tooltip's box, and the
 * arrow on the side that faces the target. Read off the page it drew, never
 * out of its code.
 */
export interface DrawnTooltip {
  readonly root: string;
  readonly bubble: string;
  readonly arrow: string;
}

/**
 * One reading of the page for a product's tooltip (src/page/tooltip.ts).
 * `at` is where the tooltip and its arrow are, so two readings can say
 * whether it has stopped moving. A verdict of null is a tooltip that points
 * at no element the reader can find, which is a reading to look into and
 * never a result.
 */
export type TooltipReading =
  | { readonly drawn: false; readonly expected: ElementSummary | null }
  | {
      readonly drawn: true;
      readonly at: string;
      readonly expected: ElementSummary | null;
      readonly verdict: "right" | "wrong" | null;
      readonly found: ElementSummary | null;
      readonly among: number;
    };

export type StepResult = FingerprintResult | SelectorResult | ProductResult;

/**
 * One change a mutation made to one step, on a page of its own. The relabel
 * and remove mutations change each step in turn, and every step is looked
 * for again after each change, so each row says which change it was read
 * under. A change with no step of its own changes the page for every step
 * alike, and a mutation that changes the page as a whole may record one
 * too, as renumber-ids records how many ids it moved.
 *
 * A relabel and a removal say whether capture kept a stable id for the
 * changed step's element, so the report can split on it: with one, a
 * rewrite heals and a newcomer in a removed element's slot doesn't have it.
 */
export type StepChange =
  Relabel | Removal | Scroll | OtherPage | RenamedSection | Renumber | RecordChange | Wrap;

/** A step's label reworded, as a release does. */
export interface Relabel {
  readonly type: "relabel";
  readonly step: string;
  /** The text replaced in the label, as the page's page.ts declares it. */
  readonly from: string;
  readonly to: string;
  readonly kind: RewriteKind;
  /**
   * Whether a redesign swapped the element's classes too. The CSS selector
   * recorded by class then breaks, so only the positional baselines still
   * find the element.
   */
  readonly restyled: boolean;
  readonly stableId: boolean;
}

/**
 * What a rewrite does to a label's words, so the report can split rewrites by
 * it. Words are compared ignoring case and a plural ending.
 *
 * - `keeps_words`: the same words, such as "Add member" → "Add members".
 * - `adds_words`: every word kept and more added, such as "Save" → "Save changes".
 * - `swaps_words`: a word gone, such as "Delete invoice" → "Remove invoice".
 */
export type RewriteKind = "keeps_words" | "adds_words" | "swaps_words";

/** A step's element taken off the page. The right answer for its step is nothing. */
export interface Removal {
  readonly type: "removal";
  readonly step: string;
  /**
   * Whether another element now sits in the removed one's place: the
   * nth-child path that found it finds another element. A positional
   * selector points at that neighbour. With the slot empty, it rightly finds
   * nothing.
   */
  readonly slot: "taken" | "empty";
  readonly stableId: boolean;
}

/**
 * A virtualized list scrolled until the step's row is in the middle of the
 * view, as a user scrolls to it. Only the rows near it are on the page, so a
 * step on a row far from it has no element, and its right answer is nothing.
 */
export interface Scroll {
  readonly type: "scroll";
  readonly step: string;
  /** The row's place in the whole list, counted from 1: email-60 is on row 60. */
  readonly row: number;
}

/**
 * The app opened at another of its URLs, as a user who clicks through to
 * Billing sees it. It changes no one step. On another page none of the
 * steps' elements is there, so the right answer for every step is nothing.
 */
export interface OtherPage {
  readonly type: "page";
  readonly step: null;
  /** The URL, as the page's page.ts declares it: `#/settings/billing`. */
  readonly page: string;
}

/**
 * A named section renamed, as a release rewords a heading: the form named
 * Profile becomes Your profile. It changes no one step, and every step's
 * element is still on the page.
 */
export interface RenamedSection {
  readonly type: "section";
  readonly step: null;
  /** The section's name, and what the release renames it, as the page's page.ts declares them. */
  readonly from: string;
  readonly to: string;
}

/**
 * Every id a framework numbered moved on by the same amount, as a release
 * that adds a component calling React's `useId` near the top of the page
 * moves them (src/mutations/renumber-ids.ts). It changes no one step, and
 * every step's element is still on the page.
 */
export interface Renumber {
  readonly type: "renumber";
  readonly step: null;
  /** How far each id moved on: `radix-_r_5_` became `radix-_r_8_` for 3. */
  readonly by: number;
  /** How many ids moved, each counted once however many attributes hold it. */
  readonly ids: number;
}

/**
 * One change to the record a step sits on, or to the records around it, as
 * the app's data changes while its code stays the same: a task added, a
 * list sorted, a card deleted, another customer's rows. The step's element
 * is the same control in the same record, and is gone only where its
 * record is.
 */
export interface RecordChange {
  readonly type: "record";
  readonly step: string;
  readonly change: RecordChangeName;
  /**
   * Set where the record is the step's own element and the records are
   * its siblings of its kind, for a control told from its neighbours by its
   * icon alone: the header's bell among its buttons. Left out where the
   * record is the step's row, as capture recorded it among its twins. A
   * card's bell is changed both ways, its card among the cards and itself
   * among the card's buttons, so its looks are named apart.
   */
  readonly among?: "siblings";
}

/**
 * Each change to a step's record, in the order they're made and reported.
 * A record is the step's row as capture recorded it: the largest part of
 * the page that holds the step's element and none of its twins, such as
 * its card or its table row. The records are its siblings of its kind.
 */
export const recordChanges = [
  "unchanged",
  "removed",
  "replaced",
  "above_removed",
  "below_removed",
  "added_at_top",
  "moved_to_end",
  "moved_to_top",
  "swapped_with_below",
  "first_moved_to_end",
  "reversed",
  "edited",
  "edited_and_moved_to_end",
  "above_edited",
  "another_customer",
  "another_customer_one_more",
  "another_customer_one_fewer",
] as const;

export type RecordChangeName = (typeof recordChanges)[number];

/** Each change in words, as a list of known misses names it and `pnpm bench` prints it. */
export const recordChangeLabels: Readonly<Record<RecordChangeName, string>> = {
  unchanged: "nothing changed",
  removed: "the record removed",
  replaced: "the record replaced by a new one",
  above_removed: "the record above removed",
  below_removed: "the record below removed",
  added_at_top: "a new record at the top",
  moved_to_end: "the record moved to the end",
  moved_to_top: "the record moved to the top",
  swapped_with_below: "the record swapped with the one below",
  first_moved_to_end: "the first record moved to the end",
  reversed: "the list reversed",
  edited: "the record edited",
  edited_and_moved_to_end: "the record edited and moved to the end",
  above_edited: "the record above edited",
  another_customer: "another customer's records",
  another_customer_one_more: "another customer's records, one more",
  another_customer_one_fewer: "another customer's records, one fewer",
};

/**
 * A wrapper put into the page, or the step's element moved into a new
 * parent, as a redesign does, the page otherwise looking as it did. Every
 * step's element is still on the page.
 *
 * - `element`: a wrapper round the step's element, as a tooltip trigger
 *   goes round an icon button.
 * - `ancestor`: a wrapper round an ancestor of it, one to three levels up,
 *   as a form gets a wrapper for its new layout.
 * - `siblings`: it and its siblings in a new wrapper inside their parent,
 *   as a toolbar's buttons go into a new button group, or a cell's contents
 *   into a flex container.
 * - `moved`: it moved into a new wrapper at another place among its
 *   siblings, as a redesign moves a button to the toolbar's other end.
 */
export type WrapHow = "element" | "ancestor" | "siblings" | "moved";

export const wrapHows: readonly WrapHow[] = ["element", "ancestor", "siblings", "moved"];

/**
 * How the shadow-dom mutation moves a part of the page into a shadow root:
 * the step's element alone, its nearest ancestor that can be moved, or it
 * with its siblings. Never moved among its siblings: that is `wrap`'s.
 */
export type ShadowHow = Exclude<WrapHow, "moved">;

export const shadowHows: readonly ShadowHow[] = ["element", "ancestor", "siblings"];

/**
 * One change the wrap, wrap-relabel and shadow-dom mutations make to one
 * step. Under shadow-dom each wrapper is a shadow host, with what it went
 * round in its shadow root.
 */
export interface Wrap {
  readonly type: "wrap";
  readonly step: string;
  readonly how: WrapHow;
  /**
   * Whether the change was made to each element like the step's as well,
   * as a change to a template makes it on every row the template draws:
   * Select row's checkbox wrapped on every task's row. Always so for a step
   * that had twins at capture, since its template draws them all.
   */
  readonly everyCopy: boolean;
  /** Whether the step had twins at capture, which the report counts apart. */
  readonly twins: boolean;
  /**
   * How many levels above the step's element the wrapper went in: 0 round
   * the element, 1 to 3 round an ancestor, and 1 round it and its siblings.
   * A move's wrapper is round the element, at 0.
   */
  readonly depth: number;
  /** How many wrappers went in: one, or one for each element like the step's. */
  readonly wrappers: number;
  /** What the first wrapper went round, by its tag and classes: `div.toolbar`. */
  readonly around: string;
  /**
   * Whether the wrappers draw a box of their own. They draw none where that
   * keeps the page as it looked, and one where a rule that reads the
   * structure, such as Tailwind's `space-x-2`, needs a box to space.
   */
  readonly box: boolean;
  /** For a move, the element's place among its siblings before and after, from 0. */
  readonly moved?: { readonly from: number; readonly to: number };
  /**
   * For wrap-relabel, the step's label reworded in the same release, as
   * the page's page.ts declares it for the relabel mutation.
   */
  readonly relabel?: { readonly from: string; readonly to: string };
  /**
   * For shadow-dom, set: each wrapper is a web component's host, and what
   * it went round is in its open shadow root (ODUX-55). A selector recorded
   * on the page then stops at the host.
   */
  readonly shadow?: true;
}

/** Each way of wrapping in words, as a list of known breaks names it. */
export const wrapHowLabels: Readonly<Record<WrapHow, string>> = {
  element: "wrapped",
  ancestor: "an ancestor wrapped",
  siblings: "wrapped with its siblings",
  moved: "moved into a new parent",
};

/** Each way of moving into a shadow root in words, as a list of known breaks names it. */
export const shadowHowLabels: Readonly<Record<ShadowHow, string>> = {
  element: "in a shadow root",
  ancestor: "an ancestor in a shadow root",
  siblings: "in a shadow root with its siblings",
};

/**
 * What a wrap change did, in words: `wrapped`, `an ancestor wrapped 2 up`,
 * or under shadow-dom `an ancestor 2 up in a shadow root`.
 */
export function wrapLabel({ how, depth, shadow }: Wrap): string {
  if (how === "ancestor") {
    return shadow
      ? `an ancestor ${depth} up in a shadow root`
      : `${wrapHowLabels[how]} ${depth} up`;
  }
  return shadow && how !== "moved" ? shadowHowLabels[how] : wrapHowLabels[how];
}

/** Whether capture kept a stable id for the element, such as an `id` no build changes. */
export function hasStableId({ fingerprint }: CapturedStep): boolean {
  return fingerprint.signals.stableIds !== undefined;
}

/**
 * The change as a list of known breaks names it: the step, for a rewrite
 * the text before and after, as `save: Save → Save changes, restyled`, for
 * a record what was done to it, as `select-row: the record removed` or, on
 * an icon control's own element, `notifications among its siblings: the
 * record moved to the top`, for another page the page, for a renamed
 * section its name before and after, as `Profile → Your profile`, for ids
 * renumbered how many and how far, as `95 ids, each 3 on`, and for a
 * wrapper any rewrite with it, what was wrapped and, for an ancestor, how
 * many levels above the step, as `settings: Settings → Account settings,
 * wrapped`, `save: an ancestor wrapped 2 up, and each like it` or
 * `select-row: in a shadow root, and each like it`.
 */
export function changeName(change: StepChange): string {
  if (change.type === "page") return change.page;
  if (change.type === "section") return `${change.from} → ${change.to}`;
  if (change.type === "renumber") return `${change.ids} ids, each ${change.by} on`;
  if (change.type === "record") {
    const among = change.among === "siblings" ? " among its siblings" : "";
    return `${change.step}${among}: ${recordChangeLabels[change.change]}`;
  }
  if (change.type === "wrap") {
    const relabelled = change.relabel ? `${change.relabel.from} → ${change.relabel.to}, ` : "";
    const every = change.everyCopy ? ", and each like it" : "";
    return `${change.step}: ${relabelled}${wrapLabel(change)}${every}`;
  }
  if (change.type !== "relabel") return change.step;
  const restyled = change.restyled ? ", restyled" : "";
  return `${change.step}: ${change.from} → ${change.to}${restyled}`;
}

/**
 * One row per fixture, mutation, change, engine and step. `change` is null
 * under a mutation that changes the page as a whole.
 */
export type ResultRow = {
  readonly fixture: string;
  readonly mutation: string;
  readonly change: StepChange | null;
} & StepResult;

/** A fixture a mutation found nothing to change on. */
export interface NotApplicable {
  readonly fixture: string;
  readonly mutation: string;
}

/**
 * A whole run. It holds nothing that changes from one run to the next on
 * the same engine, browser and seed, such as the time, so two runs of the
 * same code can be compared byte for byte.
 */
/**
 * The commit a run was made from. The results page names it, so whoever
 * checks it out and runs `pnpm bench` gets the same numbers. Nothing in it
 * changes from one run of the same tree to the next, so two runs still
 * write the same results byte for byte.
 */
export interface RunCommit {
  /** Its full SHA. */
  readonly sha: string;
  /** When it was committed, in ISO 8601: the date the numbers are from. */
  readonly date: string;
  /**
   * Whether the working tree held changes the commit doesn't have, files
   * git doesn't track included. No checkout of the commit reproduces such
   * a run, so the published numbers come from one without.
   */
  readonly uncommitted: boolean;
}

export interface BenchmarkResults {
  /** Passed to every mutation, so a run with the same seed applies the same changes. */
  readonly seed: number;
  /**
   * The parts of every captured fingerprint the run left out, to measure the
   * engine without them (without.ts). Empty for a run of the engine as it is.
   */
  readonly without: readonly string[];
  /**
   * The weights and thresholds the run had the engine resolve by in place
   * of its own, as a flow delivers them, to measure a tuning (`--deliver`
   * in main.ts). Absent for a run of the engine by the values it was built
   * with, which is the only kind whose numbers are published.
   */
  readonly delivered?: Tuning;
  /** SHA-256 of the engine bundle the pages ran, so a result names the build it measured. */
  readonly engineHash: string;
  /**
   * The engine packages' version, which they share (.changeset/README.md),
   * as engine-web's package.json has it when the run starts.
   */
  readonly engineVersion: string;
  /**
   * The commit the run was made from, so a reader can check it out and get
   * the same results. Null where git can't say, as in a copy of the code
   * with no history.
   */
  readonly commit: RunCommit | null;
  /** The browser's name and version. */
  readonly browser: string;
  /**
   * The fixtures that are case pages, each written to reproduce one parity
   * break, so the headline rates leave out their rows. See cases/README.md.
   */
  readonly cases: readonly string[];
  /**
   * The fixtures whose declared list the app virtualizes as it loads, each a
   * version of the fixture its name starts with. See Fixture in fixtures.ts.
   */
  readonly virtualizedOnLoad: readonly string[];
  /**
   * The fixtures run with no route stated, each a version of the fixture
   * its name starts with, which states its route in `data-odux-route`. See
   * Fixture in fixtures.ts. Their rows are in no total. Missing from a run
   * made before them (ODUX-98).
   */
  readonly unstated?: readonly string[];
  /** Each fixture a mutation had nothing to change on, so it has no rows under its name. */
  readonly notApplicable: readonly NotApplicable[];
  /**
   * The real products the run also ran, each with a row for every look, as
   * one more engine. Left out of a run of the engine and the baselines
   * alone, which is every run in CI: a product needs its own server.
   */
  readonly products?: readonly Product[];
  /**
   * The products' rows for the looks on another URL of the app, by the
   * guide with no URL rule, as the product's builder leaves it. `rows` has
   * the same looks by the guide with the rule its author writes
   * (src/products/run.ts). Left out with `products`.
   */
  readonly withoutUrlRule?: readonly ResultRow[];
  readonly rows: readonly ResultRow[];
}
