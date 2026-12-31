import type { Group } from "../tables/groups.ts";
import { recordChangeLabels, type RecordChangeName } from "../results.ts";
import type { Engine } from "../tables/tally.ts";

/** Each engine as the page names it. The engine is ours; every other is a baseline or a product. */
export const engineLabels: Readonly<Record<Engine, string>> = {
  fingerprint: "Our engine",
  "css-selector": "CSS selector",
  "absolute-xpath": "Absolute XPath",
  "nth-child-path": "nth-child path",
  playwright: "Playwright",
  "selenium-ide": "Selenium IDE",
  cypress: "Cypress",
  usertour: "Usertour",
};

/**
 * Each mutation as the page names it: the change a release or the app's
 * data makes. A mutation with no label here fails labels.test.ts, so a new
 * one can't reach the page under its code name.
 */
export const mutationLabels: Readonly<Record<string, string>> = {
  identity: "Nothing changed",
  "rehash-classes": "Generated class names rehashed by the next build",
  "renumber-ids": "Generated ids renumbered by a release that adds a component",
  "another-viewer": "Another user signed in",
  "another-project": "The same page under another project",
  "another-page": "Another page of the app",
  relabel: "A label reworded",
  remove: "A control removed",
  "rename-section": "A named section renamed",
  virtualize: "A long list virtualized, read at the top",
  "virtualize-scrolled": "A virtualized list scrolled to each row",
  "new-rows": "New records added at the top of a list",
  "change-record": "A step's record changed",
  wrap: "A wrapper added, or the element moved",
  "wrap-relabel": "A wrapper added and the label reworded in one release",
  "shadow-dom": "Part of the page moved into a shadow root",
  translate: "The page translated into German",
  "translate-lang-kept": "The page translated into German, its lang attribute left as it was",
};

export function mutationLabel(mutation: string): string {
  return mutationLabels[mutation] ?? mutation;
}

/** A change to a step's record in words, capitalised as a table row reads. */
export function recordChangeLabel(change: RecordChangeName): string {
  const label = recordChangeLabels[change];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Who has the page each group's changes are on, in a sentence. */
export const groupTexts: Readonly<Record<Group, { title: string; who: string }>> = {
  everyone: {
    title: "The unchanged page, and the changes every end user sees",
    who:
      "A release that rewords a label, removes a control, rebuilds the class names, " +
      "renumbers the ids the framework generates, adds a " +
      "wrapper, moves part of the page into a shadow root or translates it, and the page " +
      "as another user or on another page of the app. Every end user of a customer's app sees these.",
  },
  another_customer: {
    title: "Another customer's rows",
    who:
      "The step was recorded on the author's list, and an end user's list holds their own " +
      "records instead. This is what every end user sees in a list of their own data.",
  },
  own_records: {
    title: "The author's own records changed",
    who:
      "The author's records moved, edited, removed or added after the step was recorded. " +
      "Only the author's account has this page, unless the rows are the app's own, or " +
      "sample records every account starts with.",
  },
};
