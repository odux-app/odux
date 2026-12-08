import type { Removal } from "../results.ts";
import { stepElement } from "./dom.ts";

/**
 * Takes the step's element off the page, as a release that drops a control
 * does, and says whether another element now sits in its slot: whether the
 * nth-child path recorded for it on the unchanged page finds anything. When
 * Export goes, Import moves into its slot, and the path finds Import.
 */
export function removeStep(step: string, positionalPath: string): Removal["slot"] {
  const element = stepElement(step);
  // The path was recorded in the element's own document, which is an
  // iframe's for a step inside one.
  const within = element.ownerDocument;
  element.remove();
  return within.querySelector(positionalPath) ? "taken" : "empty";
}
