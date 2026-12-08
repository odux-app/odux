import type { TestTool } from "../results.ts";

/**
 * The test automation tools among the baselines, with the version each ran
 * at and what of it the benchmark runs, as src/page/baselines/README.md
 * says. baselines.test.ts checks each version against what is installed,
 * so the page can't name a version the run didn't use.
 */
export const testToolNames: readonly TestTool[] = ["playwright", "selenium-ide", "cypress"];

export interface TestToolRun {
  /** The package the version is of, where it isn't the tool itself. */
  readonly through?: string;
  readonly version: string;
  readonly runs: string;
}

export const testTools: Readonly<Record<TestTool, TestToolRun>> = {
  playwright: {
    version: "1.64.1",
    runs:
      "the locator its code generator records, through locator.normalize(), looked up with " +
      "page.locator(). An action on several matches stops, so several count as nothing.",
  },
  "selenium-ide": {
    version: "4.1.0-beta.3",
    runs:
      "its recorder's locator builders in their default order, the first locator it records " +
      "looked up through its own find-element, which takes the first match.",
  },
  cypress: {
    through: "@cypress/unique-selector",
    version: "2.2.0",
    runs:
      "with Cypress's own default selector list, looked up with querySelectorAll. A click on " +
      "several matches fails, so several count as nothing.",
  },
};
