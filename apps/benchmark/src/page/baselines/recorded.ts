import type { RecordedSelectors } from "@odux/flow-schema";

/**
 * The selectors engine-web's capture records in the element's fingerprint,
 * for the engine to follow where a competitor's selector would find the
 * element.
 *
 * Each baseline is one of those selectors, read from a fresh capture. So
 * the baselines the engine is measured against are the selectors it
 * records, and the two can't drift apart.
 */
export function recordedSelectors(element: Element): RecordedSelectors {
  return window.dapEngine.captureFingerprint(element).signals.recordedSelectors ?? {};
}
