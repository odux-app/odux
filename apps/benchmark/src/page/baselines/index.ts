import { marker, type PageBaseline, type SimpleRecorder, type TestTool } from "../../results.ts";
import { absoluteXPath } from "./absolute-xpath.ts";
import { cssSelector } from "./css-selector.ts";
import { cypress } from "./cypress.ts";
import { frameDocument } from "../dom.ts";
import { nthChildPath } from "./nth-child-path.ts";
import { recordedSelectors } from "./recorded.ts";
import { seleniumIde } from "./selenium-ide.ts";

/**
 * What a guide does without our engine: it records a locator when the
 * author picks the element, and looks it up again whenever the step shows.
 */
export interface SelectorBaseline {
  readonly name: PageBaseline;
  /**
   * Whether it is a test automation tool's locator (ODUX-163). Where a tool
   * makes no locator that finds the element on the page it was recorded
   * on, the step has none, and finds nothing on every look, as it would
   * for the tool's user. A simple recorder's selector always finds it, so
   * for those one that doesn't is a bug in the baseline, and capture
   * throws.
   */
  readonly testTool?: true;
  /**
   * The locator it records for the element, on the page as it is now, or
   * undefined when it can make none.
   */
  readonly record: (element: Element) => string | undefined;
  /**
   * The element the locator finds in the document as it is now, by the
   * rule its runner follows, or null. A simple recorder's selector takes
   * its first match, so it can't tell several matches apart from one. The
   * document is the page's own, or an iframe's for a step recorded inside
   * one (frameOf below).
   */
  readonly find: (locator: string, within: Document) => Element | null;
}

/**
 * The baselines recorded and looked up in the page, in the order of the
 * results' columns. A new one goes in this list. Playwright is recorded
 * and looked up from Node (src/harness/playwright.ts).
 */
export const baselines: readonly SelectorBaseline[] = [
  cssSelector,
  absoluteXPath,
  nthChildPath,
  seleniumIde,
  cypress,
];

/**
 * The document a step's selectors are looked up in: the page's own, or,
 * for a step recorded inside an iframe, that iframe's, found by the
 * selector recorded for it, and for an iframe inside another by one after
 * the other. Null when one of them is no longer found. A DAP that supports
 * iframes records them and finds its way this way, so the baselines do: a
 * selector looked up in the page around the iframe would find another
 * element there or none, and the baseline would be one nobody ships.
 */
export function frameOf(frames: readonly string[] = []): Document | null {
  let within: Document | null = document;
  for (const frame of frames) {
    within = frameDocument(within.querySelector(frame));
    if (!within) return null;
  }
  return within;
}

/**
 * Each simple recorder's selector for a step's element, and the frames
 * capture recorded for it. Each selector must find the element on the
 * page it was recorded on, as it did for the author who picked it. One
 * that doesn't would be measured on a selector no one would ship.
 */
export function recordSelectors(
  step: string,
  element: Element,
): { readonly selectors: Record<SimpleRecorder, string>; readonly frames?: readonly string[] } {
  const { frames } = recordedSelectors(element);
  const within = frameOf(frames);
  const recorded = baselines.flatMap(({ name, record, find, testTool }) => {
    if (testTool) return [];
    const selector = record(element);
    if (selector === undefined) {
      throw new Error(
        `The ${name} baseline records no selector for step "${step}": ` +
          "none it can make finds that element on the page it was recorded on.",
      );
    }
    if (!within || find(selector, within) !== element) {
      throw new Error(
        `The ${name} baseline records "${selector}" for step "${step}", ` +
          "which doesn't find that element on the page it was recorded on.",
      );
    }
    return [[name, selector] as const];
  });
  const selectors = Object.fromEntries(recorded) as Record<SimpleRecorder, string>;
  return frames ? { selectors, frames } : { selectors };
}

/**
 * Each test tool's locator for a step's element, or null where it makes
 * none that finds the element on the page it is recorded on. The caller
 * takes every marker off the page first (withoutMarkers in markers.ts),
 * since Selenium IDE and Cypress use any data attribute they find. A
 * locator that names the marker anyway fails the run.
 */
export function recordTestTools(
  step: string,
  element: Element,
  frames: readonly string[] | undefined,
): Record<Exclude<TestTool, "playwright">, string | null> {
  const within = frameOf(frames);
  const recorded = baselines.flatMap(({ name, record, find, testTool }) => {
    if (!testTool) return [];
    const locator = attempt(() => record(element));
    if (locator === undefined || !within) return [[name, null] as const];
    if (locator.includes(marker)) {
      throw new Error(`The ${name} locator for step "${step}" reads the marker: ${locator}`);
    }
    return [[name, attempt(() => find(locator, within)) === element ? locator : null] as const];
  });
  return Object.fromEntries(recorded) as Record<Exclude<TestTool, "playwright">, string | null>;
}

/** What a tool's code gives, or undefined where it throws, as a tool that fails makes no locator. */
function attempt<T>(make: () => T): T | undefined {
  try {
    return make();
  } catch {
    return undefined;
  }
}
