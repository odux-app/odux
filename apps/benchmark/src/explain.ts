// `pnpm bench:explain`: why the engine resolved or abstained on a step of
// a fixture, in its own numbers (explain-main.ts runs it). `pnpm bench`
// records each look's outcome, and the reason when it abstained, but not
// which candidates came close, how many points each signal gave them, or
// how far the best one was from the evidence floor and the margin. The
// engine tickets quote exactly those numbers, so each can be checked, and
// what a change does to them seen, without a script of one's own.
//
// It loads the fixture, captures every step and applies the mutation as
// `pnpm bench` does, with the same pages, scripts and seed, and resolves
// every step with the same code (resolvedSteps in page/index.ts), so it
// reports the outcome `pnpm bench` records. Every figure is the engine's
// own (page/explain.ts).
import type { FailedCheck } from "@odux/engine-core";
import type { Fingerprint, Signals, UserPart } from "@odux/flow-schema";
import { chromium, type Browser, type Page } from "playwright";
import { bundlePageScripts, type PageScripts } from "./bundle.ts";
import type { Fixture } from "./fixtures.ts";
import { asLoaded, captureOn, onFreshPage, type Mutation, type StepMutation } from "./harness.ts";
import { identity } from "./mutations/identity.ts";
import type { ExplainedCandidate, ExplainedStep } from "./page/explain.ts";
import { changeName, type CapturedStep, type ElementSummary, type StepChange } from "./results.ts";

export interface ExplainOptions {
  readonly fixture: Fixture;
  /** The steps to explain, in the fixture's order. Every step where none is named. */
  readonly steps: readonly string[];
  /**
   * The mutation to resolve after, as a look's key names it: its name, and
   * for one that changes one step at a time, the change in brackets after
   * it, `relabel (export: Export → Export CSV, restyled)`. The unchanged
   * page, `identity`, where left out.
   */
  readonly mutation?: string;
  /** The mutations it may name, `pnpm bench`'s. */
  readonly mutations: readonly Mutation[];
  /** Seeds the mutation's randomness, as `pnpm bench --seed` does. */
  readonly seed: number;
  /** How many candidates of the ranking to list, besides those listed wherever they rank. */
  readonly listed: number;
}

/** Every step explained, on the page the mutation made. */
export interface Explanation {
  readonly fixture: string;
  readonly mutation: string;
  /**
   * The change, for a mutation that changes one step at a time or records
   * what it changed on the page, and null otherwise.
   */
  readonly change: StepChange | null;
  readonly seed: number;
  readonly steps: readonly ExplainedCapture[];
}

/** A step explained, with the fingerprint captured for it. */
export type ExplainedCapture = ExplainedStep & { readonly fingerprint: Fingerprint };

/** A mistake in what was asked, such as a step the fixture doesn't have, reported without a stack. */
export class ExplainError extends Error {
  override name = "ExplainError";
}

export async function explain(options: ExplainOptions): Promise<Explanation> {
  const { fixture, seed, listed } = options;
  const { mutation, change } = parseMutation(options.mutation ?? identity.name, options.mutations);
  const scripts = await bundlePageScripts();
  const browser = await chromium.launch();
  try {
    const captured = await onFreshPage(browser, scripts, fixture, (page) =>
      captureOn(page, fixture),
    );
    const unknown = options.steps.filter((step) => !captured.some((c) => c.step === step));
    if (unknown.length > 0) {
      throw new ExplainError(
        `${fixture.name} has no step named ${unknown.join(", ")}. ` +
          `Its steps: ${captured.map(({ step }) => step).join(", ")}.`,
      );
    }
    const explainOn: ExplainOn = (page) =>
      page.evaluate(([steps, named, count]) => window.dapBench.explainSteps(steps, named, count), [
        captured,
        options.steps,
        listed,
      ] as const);
    const withFingerprints = (steps: readonly ExplainedStep[]): ExplainedCapture[] =>
      steps.map((step) => ({ ...step, fingerprint: fingerprintOf(captured, step.step) }));

    if (!("changes" in mutation)) {
      const made = await onFreshPage(browser, scripts, fixture, async (page) => {
        const outcome = await mutation.apply({ page, fixture, seed });
        if (outcome === "not_applicable") return undefined;
        const recorded = outcome === "applied" ? null : outcome;
        // A key names the change in brackets only where the rows record
        // one, and with another seed it may be another.
        if (change !== null && (recorded === null || changeName(recorded) !== change)) {
          throw new ExplainError(
            recorded === null
              ? `${mutation.name} changes the page as a whole, so it takes no change in brackets.`
              : `${mutation.name} makes no change named "${change}" on ${fixture.name}. ` +
                  `With seed ${seed} it makes ${mutation.name} (${changeName(recorded)}).`,
          );
        }
        await asLoaded(page, fixture);
        return { change: recorded, steps: await explainOn(page) };
      });
      if (made === undefined) {
        throw new ExplainError(
          `${mutation.name} has nothing to change on ${fixture.name}, so pnpm bench has no looks under it there.`,
        );
      }
      return {
        fixture: fixture.name,
        mutation: mutation.name,
        change: made.change,
        seed,
        steps: withFingerprints(made.steps),
      };
    }

    const found = await underChange(
      browser,
      scripts,
      fixture,
      captured,
      mutation,
      change,
      seed,
      explainOn,
    );
    return {
      fixture: fixture.name,
      mutation: mutation.name,
      change: found.change,
      seed,
      steps: withFingerprints(found.steps),
    };
  } finally {
    await browser.close();
  }
}

/** Explains the steps on a page as it is now. */
type ExplainOn = (page: Page) => Promise<readonly ExplainedStep[]>;

/** The mutation a look's key names, and the change in brackets after it, if any. */
function parseMutation(
  named: string,
  mutations: readonly Mutation[],
): { mutation: Mutation; change: string | null } {
  const whole = mutations.find(({ name }) => name === named);
  if (whole) return { mutation: whole, change: null };
  const withChange = mutations.find(
    ({ name }) => named.startsWith(`${name} (`) && named.endsWith(")"),
  );
  if (withChange) {
    return { mutation: withChange, change: named.slice(withChange.name.length + 2, -1) };
  }
  throw new ExplainError(
    `No mutation is named "${named}". The mutations: ${mutations.map(({ name }) => name).join(", ")}.`,
  );
}

/**
 * The steps explained on a fresh page after the one change of a step
 * mutation the key names. A change is named only once it is made, so each
 * is made on a page of its own until one has the name, those planned for
 * the step the name starts with first. Where the key names none of them,
 * the error lists the names they have.
 */
async function underChange(
  browser: Browser,
  scripts: PageScripts,
  fixture: Fixture,
  captured: readonly CapturedStep[],
  mutation: StepMutation,
  wanted: string | null,
  seed: number,
  explainOn: ExplainOn,
): Promise<{ change: StepChange; steps: readonly ExplainedStep[] }> {
  const planned = mutation.changes(fixture, captured);
  if (planned.length === 0) {
    throw new ExplainError(
      `${mutation.name} has nothing to change on ${fixture.name}, so pnpm bench has no looks under it there.`,
    );
  }
  const forStep = ({ step }: (typeof planned)[number]) =>
    wanted !== null &&
    step !== null &&
    (wanted === step || wanted.startsWith(`${step}:`) || wanted.startsWith(`${step} `));
  const names: string[] = [];
  for (const change of [...planned.filter(forStep), ...planned.filter((c) => !forStep(c))]) {
    const made = await onFreshPage(browser, scripts, fixture, async (page) => {
      const applied = await change.apply({ page, fixture, seed });
      if (applied === "not_applicable") return undefined;
      if (wanted === null || changeName(applied) !== wanted) return { change: applied };
      await asLoaded(page, fixture);
      return { change: applied, steps: await explainOn(page) };
    });
    if (made === undefined) continue;
    if (made.steps !== undefined) return { change: made.change, steps: made.steps };
    names.push(`${mutation.name} (${changeName(made.change)})`);
  }
  throw new ExplainError(
    `${wanted === null ? `${mutation.name} changes one step at a time, so name the change, as a look's key does` : `${mutation.name} makes no change named "${wanted}" on ${fixture.name}`}. ` +
      `The changes it makes there, with seed ${seed}:\n${names.map((name) => `  ${name}`).join("\n")}`,
  );
}

function fingerprintOf(captured: readonly CapturedStep[], step: string): Fingerprint {
  const found = captured.find((c) => c.step === step);
  if (!found) throw new Error(`Step "${step}" was explained but never captured.`);
  return found.fingerprint;
}

/** The explanation as lines to print, step by step. */
export function formatExplanation(explanation: Explanation): string[] {
  const { fixture, mutation, change } = explanation;
  const changed = change ? ` (${changeName(change)})` : "";
  return explanation.steps.flatMap((step, i) => [
    ...(i > 0 ? [""] : []),
    ...formatStep(`${fixture} · ${mutation}${changed} · ${step.step}`, step),
  ]);
}

/** Short names for the signals a score compares, as the lines print them. */
const signalLabels: Readonly<Record<string, string>> = {
  stableIds: "ids",
  role: "role",
  accessibleName: "name",
  icon: "icon",
  containerChain: "containers",
  textNormalized: "text",
  classTokens: "classes",
};

function formatStep(key: string, explained: ExplainedCapture): string[] {
  const { result, fingerprint, possible, thresholds, candidates } = explained;
  const best = candidates.find(({ counted }) => counted === "best");
  const runnerUp = candidates.find(({ counted }) => counted === "runner_up");
  const lines = [
    `${key}: ${outcomeOf(explained)} · ${verdictOf(explained)}`,
    `  fingerprint: ${formatSignals(explained)}, ${points(possible)} possible`,
  ];
  const viewers = viewersName(fingerprint, explained.user);
  if (viewers !== undefined) {
    lines.push(
      `  name as captured "${fingerprint.signals.accessibleName}", for this viewer "${viewers}"`,
    );
  }
  if (best) {
    const margin = thresholds.margin * possible;
    const lead = runnerUp
      ? `lead ${points(best.evidence - runnerUp.evidence)} over ${runnerUp.rank}., the runner-up`
      : `lead ${points(best.evidence)}, with no rival counted`;
    // A candidate ranked above the runner-up that resolve doesn't count, as
    // a remembered lookalike against an exact match, shows how much its
    // not counting decides.
    const uncounted = candidates.find(
      (c) => c.counted === "not_counted" && (runnerUp === undefined || c.rank < runnerUp.rank),
    );
    const besides = uncounted
      ? ` (${points(best.evidence - uncounted.evidence)} over ${uncounted.rank}., which isn't counted)`
      : "";
    lines.push(
      `  best ${best.rank}.: evidence ${points(best.evidence)} of ${points(possible)}, floor ${points(thresholds.minimumEvidence)} · ` +
        `${lead}${besides}, margin needs ${points(margin)}${nameCheck(explained, best)}`,
    );
  }
  const recorded = formatRecorded(fingerprint);
  if (recorded) lines.push(`  not scored: ${recorded}`);
  if (result.followed) {
    const { selector, failed } = result.followed;
    const recorded = fingerprint.signals.recordedSelectors?.[selector];
    lines.push(
      `  flagged: the best candidate failed ${checks[failed]}, so it followed the recorded ${selector}` +
        (recorded === undefined ? "" : ` ${recorded}`),
    );
  }
  if (result.chosenBy) {
    lines.push(
      `  told from its twins by ${result.chosenBy === "record" ? "its record" : "its recorded place"}`,
    );
  }
  if (explained.page) lines.push(`  ${formatRoutes(fingerprint.signals, explained.page)}`);
  if (explained.scored === 0) lines.push("  no candidate scored");
  else lines.push(`  candidates, ${explained.scored} scored:`, ...formatCandidates(explained));
  return lines;
}

/** Each check the best candidate can fail, as `resolve` names it. */
const checks: Readonly<Record<FailedCheck, string>> = {
  too_weak: "the evidence floor (too_weak)",
  ambiguous: "the margin (ambiguous)",
  name_mismatch: "the name check (name_mismatch)",
  section_mismatch: "the section check (section_mismatch)",
};

/**
 * Where the best candidate failed the name check: how close its name came,
 * the closer of its name and its text, as `resolve` reads them, and how
 * close it needs to be.
 */
function nameCheck({ result, thresholds }: ExplainedCapture, best: ExplainedCandidate): string {
  if (result.reason !== "name_mismatch" && result.followed?.failed !== "name_mismatch") return "";
  const { accessibleName, textNormalized } = best.breakdown;
  const closest = Math.max(accessibleName?.similarity ?? 0, textNormalized?.similarity ?? 0);
  return ` · name ${points(closest)}, check needs ${points(thresholds.minimumNameSimilarity)}`;
}

function outcomeOf({ result }: ExplainedCapture): string {
  if (result.reason !== null) return `abstained, ${result.reason} (${result.tier})`;
  return `resolved, ${result.tier}${result.followed ? ", flagged" : ""}`;
}

function verdictOf({ result }: ExplainedCapture): string {
  const gone = result.expected === null;
  if (result.verdict === "right") return "the right element";
  if (result.verdict === "wrong") {
    const found = result.found ? describe(result.found) : "another element";
    return `a wrong element, ${found}${gone ? ", where the step's is gone" : ""}`;
  }
  return gone
    ? "nothing, and the step's element is gone"
    : "nothing, while the step's element is on the page";
}

/** The fingerprint's compared signals, each with its value and the points it counts for. */
function formatSignals({ fingerprint, compared }: ExplainedCapture): string {
  const { signals } = fingerprint;
  return compared
    .map(
      ({ signal, weight }) =>
        `${signalLabels[signal] ?? signal} ${valueOf(signals, signal)} (${points(weight)})`,
    )
    .join(" · ");
}

function valueOf(signals: Signals, signal: string): string {
  switch (signal) {
    case "stableIds":
      return (signals.stableIds ?? [])
        .map(({ attribute, value }) => `${attribute}=${value}`)
        .join(", ");
    case "role":
      return signals.role ?? "";
    case "accessibleName":
      // A fingerprint with no name is named by its text, or with none, by its icon.
      return signals.accessibleName !== undefined
        ? quoted(signals.accessibleName)
        : signals.textNormalized !== undefined
          ? "by its text"
          : "by its icon";
    case "icon":
      return signals.icon ?? "";
    case "containerChain":
      return (signals.containerChain ?? [])
        .map(({ role, name }) => (name === undefined ? role : `${role} ${quoted(name)}`))
        .join(" in ");
    case "textNormalized":
      return quoted(signals.textNormalized ?? "");
    case "classTokens":
      return some(signals.classTokens ?? []);
    default:
      return "";
  }
}

/**
 * The step's name with this viewer's data where the author's sat, as the
 * engine compares it besides the name as captured. Undefined where the
 * fingerprint recorded none of the author's data, or this viewer's makes
 * no difference, as for the author. Only to read: the points are the
 * engine's own, which compares its version folded as the text is.
 */
function viewersName(
  fingerprint: Fingerprint,
  user: Readonly<Record<string, string>> | null,
): string | undefined {
  const name = fingerprint.signals.accessibleName;
  const parts = fingerprint.userData?.accessibleName;
  if (name === undefined || parts === undefined || user === null) return undefined;
  const theirs = withValues(name, parts, user);
  return theirs === name ? undefined : theirs;
}

function withValues(
  text: string,
  parts: readonly UserPart[],
  user: Readonly<Record<string, string>>,
): string {
  let written = "";
  let at = 0;
  for (const { attribute, start, end, initials } of parts) {
    const value = user[attribute];
    const own = value === undefined ? undefined : initials ? initialsOf(value) : value;
    written += text.slice(at, start) + (own || text.slice(start, end));
    at = end;
  }
  return written + text.slice(at);
}

function initialsOf(value: string): string {
  const words = value.trim().split(/\s+/);
  return `${words[0]?.[0] ?? ""}${words.length > 1 ? (words.at(-1)?.[0] ?? "") : ""}`.toUpperCase();
}

/**
 * What capture recorded besides the scored signals that `resolve` reads
 * to tell the step from its rivals: the icon beside its label, how many
 * twins it had, its row and what the row says, and the rows remembered.
 * Undefined for a step with none of them.
 */
function formatRecorded({
  labelledIcon,
  twins,
  twinRows,
  listRows,
  signals: { row },
}: Fingerprint): string | undefined {
  const said = [];
  if (labelledIcon !== undefined) said.push(`icon beside its label ${labelledIcon}`);
  if (twins !== undefined) said.push(`${twins} ${twins === 1 ? "twin" : "twins"} at capture`);
  if (row !== undefined) {
    const holds = [
      row.place !== undefined && `place ${row.place}`,
      row.index && `number ${row.index.value} (${row.index.kind})`,
      row.key && `key ${row.key.attribute}=${row.key.value}`,
      row.content && "what it shows",
      row.parts && `${row.parts.length} of its parts`,
      row.target && "its link's target",
    ].filter((part): part is string => typeof part === "string");
    const up =
      row.depth === 0
        ? "the element itself"
        : `${row.depth} ${row.depth === 1 ? "level" : "levels"} up`;
    said.push(`row ${up}${holds.length > 0 ? `: ${holds.join(", ")}` : ""}`);
  }
  if (twinRows !== undefined) {
    const shared = row?.content !== undefined && twinRows.includes(row.content);
    said.push(
      `${twinRows.length} of its twins' rows remembered` +
        (shared ? ", one of them showing what its own did, so the recorded selector decides" : ""),
    );
  }
  if (listRows !== undefined) said.push(`${listRows.length} other rows' keys remembered`);
  return said.length > 0 ? said.join(" · ") : undefined;
}

function formatRoutes(signals: Signals, page: NonNullable<ExplainedStep["page"]>): string {
  const step = [
    signals.routePattern,
    signals.routeTemplate && `served as ${signals.routeTemplate}`,
    signals.statedRoute && `stated ${signals.statedRoute}`,
  ].filter(Boolean);
  const theirs = [page.route, page.template && `served as ${page.template}`].filter(Boolean);
  return (
    `nothing on the step's route, ${step.length > 0 ? step.join(", ") : "none"}: ` +
    `the page is at ${theirs.length > 0 ? theirs.join(", ") : "no route the engine reads"}`
  );
}

function formatCandidates({ candidates, compared, step, fingerprint }: ExplainedCapture): string[] {
  const best = candidates.find(({ counted }) => counted === "best");
  const context = {
    twinned: fingerprint.twins !== undefined,
    step,
    bestExact: best !== undefined && exactly(best),
    labelledIcon: best?.icon === fingerprint.labelledIcon ? fingerprint.labelledIcon : undefined,
  };
  const rows = candidates.map((candidate) => ({
    rank: `${candidate.rank}.`,
    label: labelOf(candidate, step),
    total: points(candidate.evidence),
    breakdown: compared
      .map(({ signal }) => {
        const score = candidate.breakdown[signal];
        if (score === undefined) return "";
        const similarity = score.similarity < 1 ? ` (${points(score.similarity)})` : "";
        return `${signalLabels[signal] ?? signal} ${points(score.weight * score.similarity)}${similarity}`;
      })
      .filter(Boolean)
      .join(" · "),
    notes: notesOn(candidate, context),
  }));
  const width = (pick: (row: (typeof rows)[number]) => string) =>
    Math.max(0, ...rows.map((row) => pick(row).length));
  const ranks = width((row) => row.rank);
  const labels = width((row) => row.label);
  const totals = width((row) => row.total);
  return rows.map(
    (row) =>
      `    ${row.rank.padStart(ranks)} ${row.label.padEnd(labels)}  ${row.total.padStart(totals)}  ${row.breakdown}` +
      (row.notes ? `  ← ${row.notes}` : ""),
  );
}

/**
 * The step's name for a candidate marked as a step, and otherwise its tag,
 * role, name and first classes, enough to find it in the fixture's HTML.
 */
function labelOf({ element, classes, text }: ExplainedCandidate, step: string): string {
  if (element.step !== null)
    return element.step === step ? `${step} (the step's element)` : element.step;
  return describe(element, classes, text);
}

function describe(
  element: ElementSummary,
  classes: readonly string[] = [],
  text: string | null = null,
): string {
  if (element.step !== null) return element.step;
  const role = element.role !== null && element.role !== element.tag ? `[${element.role}]` : "";
  const name = element.name ? ` ${quoted(element.name)}` : text ? ` (text ${quoted(text)})` : "";
  const dotted = classes.length > 0 ? ` .${classes.join(".")}` : "";
  return `${element.tag}${role}${name}${dotted}`;
}

/** Whether every signal the candidate is scored on matches exactly, as an exact match's do. */
function exactly({ breakdown }: ExplainedCandidate): boolean {
  return Object.values(breakdown).every(
    ({ similarity, weight }) => weight === 0 || similarity === 1,
  );
}

/**
 * What `resolve` counts the candidate as, and what else it is. A twin is
 * a candidate that matches every signal exactly, for a step that had
 * twins at capture, other than the step's own element.
 *
 * Where `resolve` doesn't count a candidate as a rival, the note says
 * why, by the rules it skips one by, in its order: a remembered lookalike
 * against an exact match, a candidate that holds another icon than the
 * one beside the step's label while the best still holds that one, or else
 * one in none of the step's named sections while the best sits in them.
 */
function notesOn(
  candidate: ExplainedCandidate,
  context: {
    readonly twinned: boolean;
    readonly step: string;
    readonly bestExact: boolean;
    readonly labelledIcon: string | undefined;
  },
): string {
  const { counted, lookalike, match, icon } = candidate;
  const notes = [];
  if (counted === "best") notes.push("best");
  if (counted === "runner_up") notes.push("runner-up");
  if (counted === "rival") notes.push("rival");
  const twin = context.twinned && candidate.element.step !== context.step;
  if (twin && exactly(candidate) && !lookalike) notes.push("a twin");
  if (lookalike) notes.push("remembered lookalike");
  if (counted === "not_counted") {
    const { bestExact, labelledIcon } = context;
    notes.push(
      lookalike && bestExact
        ? "not counted against an exact match"
        : labelledIcon !== undefined && icon !== null && icon !== labelledIcon
          ? `not counted: holds another icon, ${icon}`
          : "not counted: in none of the step's named sections",
    );
  }
  if (match) notes.push("shown");
  return notes.join(", ");
}

/** Points with two decimals, or none for a whole number. */
function points(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function quoted(text: string): string {
  return `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}"`;
}

function some(tokens: readonly string[]): string {
  return tokens.length > 3 ? `${tokens.slice(0, 3).join(" ")} …` : tokens.join(" ");
}
