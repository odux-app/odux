import { marker } from "../results.ts";
import { everyElement } from "./dom.ts";

/** The markers taken off the page, with the step each said, until they are put back. */
let hidden: (readonly [Element, string])[] | undefined;

/**
 * Takes every step's marker off the page, iframes and shadow roots too,
 * while a test tool records. Selenium IDE and Cypress use any data
 * attribute they find, so a locator recorded with the markers on could
 * name one, and find the step by the fixture's grading instead of by the
 * page. showMarkers puts them back.
 */
export function hideMarkers(): void {
  if (hidden) throw new Error("The markers are already off the page.");
  hidden = [];
  for (const element of everyElement()) {
    const step = element.getAttribute(marker);
    if (step !== null) hidden.push([element, step]);
  }
  for (const [element] of hidden) element.removeAttribute(marker);
}

/** Puts back every marker hideMarkers took off. */
export function showMarkers(): void {
  if (!hidden) throw new Error("No markers are off the page.");
  for (const [element, step] of hidden) element.setAttribute(marker, step);
  hidden = undefined;
}

/** Runs `use` with every marker off the page, and puts them back after, whatever it does. */
export function withoutMarkers<T>(use: () => T): T {
  hideMarkers();
  try {
    return use();
  } finally {
    showMarkers();
  }
}
