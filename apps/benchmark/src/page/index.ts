// The harness's side of each fixture page, injected as the global
// `dapBench`. It talks to the engine only through the `dapEngine` bundle,
// as the runtime will.
import type { ResolveOutcome, Tuning } from "@odux/engine-core";
import {
  marker,
  type CapturedStep,
  type FingerprintResult,
  type SelectorResult,
  type StepResult,
  type Verdict,
} from "../results.ts";
import { baselines, frameOf, recordSelectors, recordTestTools } from "./baselines/index.ts";
import { everyElement, renders } from "./dom.ts";
import type * as Engine from "./engine.ts";
import { explainStep, type ExplainedStep } from "./explain.ts";
import { withoutMarkers } from "./markers.ts";
import { summary } from "./summary.ts";

export { rehashClasses } from "./rehash-classes.ts";
export { renumberIds } from "./renumber-ids.ts";
export { rewordLabel, swapClasses } from "./relabel.ts";
export { removeStep } from "./remove.ts";
export { renameSection } from "./rename-section.ts";
export { replaceText } from "./replace-text.ts";
export { translatePage } from "./translate.ts";
export { addRowsAbove } from "./new-rows.ts";
export { changeRecord } from "./record.ts";
export { wrapStep } from "./wrap.ts";
export { moveIntoShadow } from "./shadow.ts";
export { scrollToRow, virtualizeList, virtualizeOnLoad } from "./virtualize.ts";
export { readTooltip } from "./tooltip.ts";
// For a test tool's code in each document's own copy of this script
// (baselines/own-copy.ts), and for Playwright, which records and looks up
// from Node (src/harness/playwright.ts).
export { cypressSelector } from "./baselines/cypress.ts";
export { seleniumFind, seleniumLocator } from "./baselines/selenium-ide.ts";
export { hideMarkers, showMarkers } from "./markers.ts";
export { summary } from "./summary.ts";

/**
 * The signed-in user's attributes, as the host app passes them to the
 * snippet, or undefined on a page that declares no user (Viewer in
 * fixtures.ts). Capture is given them as the author's, and the engine as
 * the viewer's.
 */
let user: Readonly<Record<string, string>> | undefined;

/** The steps the author says show each user their own data (Viewer.steps in fixtures.ts). */
let ownData: ReadonlySet<string> = new Set();

/**
 * Signs a user in, as the host app tells the snippet who is signed in, with
 * the author's answers for capture.
 */
export function signIn(
  attributes: Readonly<Record<string, string>>,
  steps: readonly string[] = [],
): void {
  user = attributes;
  ownData = new Set(steps);
}

/**
 * The step's fingerprint as the picker saves it: captured with the author's
 * attributes, and where its label holds their data, kept only where the
 * author says every user sees their own data there.
 */
function captureStep(step: string, element: Element): ReturnType<typeof Engine.captureFingerprint> {
  const fingerprint = window.dapEngine.captureFingerprint(element, { user });
  if (!ownData.has(step)) {
    const answeredNo = { ...fingerprint };
    delete answeredNo.userData;
    return answeredNo;
  }
  if (fingerprint.userData === undefined) {
    throw new Error(
      `Step "${step}" is declared as showing each user their own data, but its label holds ` +
        "none of the author's, so the picker would never ask.",
    );
  }
  return fingerprint;
}

declare global {
  interface Window {
    readonly dapEngine: typeof Engine;
  }
}

/**
 * Captures a fingerprint for each element marked as a step, and records each
 * baseline's selector for it. Then checks that the marker played no part in
 * the fingerprint: with every marker taken off the page, each element
 * captures exactly as it did. The simple recorders' selectors need no such
 * check, since none reads an attribute other than id and class. The test
 * tools record with every marker off the page, since some read any data
 * attribute. Playwright's locator is left null, for captureOn in
 * harness.ts to record from Node.
 *
 * Every step's element must render on the unchanged page, since a guide can
 * only point at what is on screen.
 *
 * `only` captures just those steps, and `except` all but those, for a page
 * whose author scrolls to some steps before picking them.
 */
export function captureSteps(
  which: { readonly only?: readonly string[]; readonly except?: readonly string[] } = {},
): CapturedStep[] {
  const picked = Array.from(markedSteps()).filter(
    ([step]) => (which.only?.includes(step) ?? true) && !which.except?.includes(step),
  );
  const picks = picked.map(([step, elements]) => {
    const element = only(step, elements);
    if (!element) throw new Error(`Step "${step}" has no element.`);
    if (!renders(element)) {
      throw new Error(
        `Step "${step}" is marked on an element that doesn't render at the harness's viewport, ` +
          "so no guide could point at it.",
      );
    }
    return {
      step,
      element,
      fingerprint: captureStep(step, element),
      ...recordSelectors(step, element),
    };
  });
  if (picks.length === 0) throw new Error(`Nothing on the page is marked with ${marker}.`);
  const steps = withoutMarkers(() =>
    picks.map((pick) => {
      const tools = recordTestTools(pick.step, pick.element, pick.frames);
      return { ...pick, selectors: { ...pick.selectors, ...tools, playwright: null } };
    }),
  );

  for (const { element } of steps) element.removeAttribute(marker);
  const unmarked = steps.map(({ step, element }) => JSON.stringify(captureStep(step, element)));
  for (const { step, element } of steps) element.setAttribute(marker, step);
  steps.forEach(({ step, fingerprint }, i) => {
    if (JSON.stringify(fingerprint) !== unmarked[i]) {
      throw new Error(
        `Step "${step}" captures differently without ${marker}, so a signal reads it. ` +
          "The engine would be finding the marker, not the element.",
      );
    }
  });
  return steps.map(({ step, fingerprint, selectors, frames }) => ({
    step,
    fingerprint,
    selectors,
    ...(frames ? { frames } : {}),
  }));
}

/**
 * Looks for each step's element on the page as it is now, with our engine
 * and then with each baseline recorded in the page, and grades every
 * outcome. Playwright's rows come from Node (src/harness/playwright.ts).
 */
export function resolveSteps(captured: readonly CapturedStep[], tuning?: Tuning): StepResult[] {
  const marked = markedSteps();
  const expectedFor = (step: string) => only(step, marked.get(step) ?? []);
  return [
    ...resolveFingerprints(captured, expectedFor, tuning),
    ...baselines.flatMap(({ name, find }) =>
      captured.map(({ step, selectors, frames }): SelectorResult => {
        const selector = selectors[name];
        const expected = expectedFor(step);
        const within = frameOf(frames);
        const found = (selector !== null && within && find(selector, within)) || undefined;
        return {
          engine: name,
          step,
          selector,
          expected: summary(expected),
          verdict: found ? grade(found, expected) : "nothing",
          found: summary(found),
        };
      }),
    ),
  ];
}

function resolveFingerprints(
  captured: readonly CapturedStep[],
  expectedFor: (step: string) => Element | undefined,
  tuning?: Tuning,
): FingerprintResult[] {
  return resolvedSteps(captured, expectedFor, tuning).map(({ result }) => result);
}

/** A step's fingerprint resolved and graded, with the engine's own outcome. */
interface Resolved {
  readonly captured: CapturedStep;
  readonly expected: Element | undefined;
  readonly outcome: ResolveOutcome<Element>;
  readonly result: FingerprintResult;
}

/**
 * Resolves every step's fingerprint with one candidate provider, in the
 * order captured, and grades each outcome. `pnpm bench` records the
 * results, and `pnpm bench:explain` explains the outcomes, so the two
 * always agree.
 *
 * By the engine's own weights and thresholds, unless the run delivers
 * others to measure them (`--deliver` in main.ts), which the engine then
 * takes as it takes the ones a flow delivers.
 */
function resolvedSteps(
  captured: readonly CapturedStep[],
  expectedFor: (step: string) => Element | undefined,
  tuning?: Tuning,
): Resolved[] {
  const { domCandidateProvider, resolve } = window.dapEngine;
  const provider = domCandidateProvider(document);
  return captured.map((step) => {
    const expected = expectedFor(step.step);
    const outcome = resolve(step.fingerprint, provider, { user, ...tuning });
    return { captured: step, expected, outcome, result: graded(step.step, outcome, expected) };
  });
}

function graded(
  step: string,
  outcome: ResolveOutcome<Element>,
  expected: Element | undefined,
): FingerprintResult {
  if (outcome.status === "resolved") {
    const element = outcome.match.candidate.handle;
    return {
      engine: "fingerprint",
      step,
      expected: summary(expected),
      verdict: grade(element, expected),
      tier: outcome.tier,
      reason: null,
      followed: outcome.followed ?? null,
      chosenBy: (outcome.tier === "exact" && outcome.chosenBy) || null,
      found: summary(element),
      closest: [],
    };
  }
  return {
    engine: "fingerprint",
    step,
    expected: summary(expected),
    verdict: "nothing",
    tier: outcome.tier,
    reason: outcome.reason,
    followed: null,
    chosenBy: null,
    found: null,
    closest: outcome.closest.flatMap(({ candidate, total, evidence }) => {
      const element = summary(candidate.handle);
      return element ? [{ ...element, total, evidence }] : [];
    }),
  };
}

/**
 * Resolves every step as `resolveSteps` does for the engine, and explains
 * the outcome of each step named, or of every step where none is
 * (`pnpm bench:explain`, src/harness/explain.ts). The baselines don't run, since
 * looking a selector up changes nothing the engine reads.
 */
export function explainSteps(
  captured: readonly CapturedStep[],
  named: readonly string[],
  listed: number,
): ExplainedStep[] {
  const marked = markedSteps();
  const resolved = resolvedSteps(captured, (step) => only(step, marked.get(step) ?? []));
  return resolved
    .filter(({ captured: { step } }) => named.length === 0 || named.includes(step))
    .map(({ captured: { step, fingerprint }, expected, outcome, result }) =>
      explainStep(step, fingerprint, result, outcome, expected, user, listed),
    );
}

/** An element found for a step is right only if it's the one marked for it. */
function grade(found: Element, expected: Element | undefined): Verdict {
  return found === expected ? "right" : "wrong";
}

/** The marked elements, by step, in page order. */
function markedSteps(): Map<string, Element[]> {
  const steps = new Map<string, Element[]>();
  for (const element of everyElement()) {
    const step = element.getAttribute(marker);
    if (step !== null) steps.set(step, [...(steps.get(step) ?? []), element]);
  }
  return steps;
}

/** The step's element, or undefined when there's none. Two mean a mutation copied a marker. */
function only(step: string, elements: readonly Element[]): Element | undefined {
  if (elements.length > 1) {
    throw new Error(
      `${elements.length} elements are marked as step "${step}". ` +
        "A mutation must not copy a marker, or the fixture can't say which element is right.",
    );
  }
  return elements[0];
}
