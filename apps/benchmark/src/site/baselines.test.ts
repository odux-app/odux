import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { testToolNames, testTools } from "./baselines.ts";

const require = createRequire(import.meta.url);
const installed = async (name: string): Promise<string> =>
  (
    JSON.parse(await readFile(require.resolve(`${name}/package.json`), "utf8")) as {
      version: string;
    }
  ).version;

// The page names the version of each test tool the run used. These read
// what is installed, so a version bump that leaves the page behind fails.
describe("the test tools' versions on the page", () => {
  it("lists each test tool once", () => {
    expect([...testToolNames].sort()).toEqual(Object.keys(testTools).sort());
  });

  it("names the Playwright the harness runs", async () => {
    expect(testTools.playwright.version).toBe(await installed("playwright"));
  });

  it("names the @cypress/unique-selector the harness bundles", async () => {
    expect(testTools.cypress.version).toBe(await installed("@cypress/unique-selector"));
  });

  // Its recorder is copied into vendor/selenium-ide, so no package.json
  // holds its version: the baseline that runs it names it. Not the vendor
  // README, since turbo replays the tests from cache when only Markdown
  // changes (turbo.json).
  it("names the Selenium IDE whose recorder the baseline runs", async () => {
    const baseline = await readFile(
      new URL("../page/baselines/selenium-ide.ts", import.meta.url),
      "utf8",
    );
    expect(baseline).toContain(
      `Selenium IDE ${testTools["selenium-ide"].version}, from vendor/selenium-ide`,
    );
  });
});
