import { marker, type ElementSummary } from "../results.ts";
import type * as Engine from "./engine.ts";

declare global {
  interface Window {
    readonly dapEngine: typeof Engine;
  }
}

/** Enough of the element to tell which one it is when reading the results, or null for none. */
export function summary(element: Element | undefined): ElementSummary | null {
  if (!element) return null;
  const { computeAccessibleName, computeRole } = window.dapEngine;
  return {
    step: element.getAttribute(marker),
    tag: element.localName,
    role: computeRole(element) ?? null,
    name: computeAccessibleName(element) ?? null,
  };
}
