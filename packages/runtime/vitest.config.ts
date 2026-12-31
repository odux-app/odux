import { playwright } from "@vitest/browser-playwright";
import { defineConfig, type TestProjectConfiguration } from "vitest/config";
import { testApi } from "./test/api.ts";
import { reduceMotion } from "./test/commands.ts";
import { testPages } from "./test/pages.ts";

// The runtime draws on a customer's page, in whichever browser their user
// has, and what it relies on is the browser's own: Shadow DOM, the cascade
// and the page's Content Security Policy, none of which a simulated DOM
// has. So its tests run in real browsers: Chromium, WebKit and Firefox.
// Three files run in Node. boundary.test.ts reads source files and runs the
// TypeScript compiler, refuse.test.ts reads the schema's fixtures and tests
// a check that touches no page, and snippet/build.test.ts builds the
// snippet's two files, whose tests on a page are the browsers'.
const inNode = ["src/boundary.test.ts", "src/flows/refuse.test.ts", "snippet/build.test.ts"];

/**
 * A project that runs every browser test in one browser. The browsers run
 * one after another, as engine-web's do: CI's runner has two cores.
 */
function inBrowser(
  browser: "chromium" | "webkit" | "firefox",
  order: number,
): TestProjectConfiguration {
  return {
    // The pages under a Content Security Policy, and a stand-in for odux's
    // API, served beside the tests.
    plugins: [testPages(), testApi()],
    test: {
      name: browser,
      include: ["src/**/*.test.ts"],
      exclude: inNode,
      sequence: { groupOrder: order },
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser, name: browser }],
        commands: { reduceMotion },
        screenshotFailures: false,
      },
    },
  };
}

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", include: inNode, sequence: { groupOrder: 0 } } },
      inBrowser("chromium", 0),
      inBrowser("webkit", 1),
      inBrowser("firefox", 2),
    ],
  },
});
