import type * as Bench from "../index.ts";

/**
 * The harness's page script in the document's own window. The harness
 * injects it into every document a page loads, iframes too, so a test tool
 * records and looks up a step inside an iframe with the copy of its code in
 * that iframe, as it does for its user. Selenium IDE's recorder and
 * Cypress's library read the `document` and `window` they were loaded in,
 * such as the body that @medv/finder starts from.
 */
export function ownCopy(document: Document): typeof Bench {
  const bench = document.defaultView?.dapBench;
  if (!bench) throw new Error("A document on the page has no copy of the harness's page script.");
  return bench;
}
