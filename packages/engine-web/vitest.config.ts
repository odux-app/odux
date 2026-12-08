import { playwright } from "@vitest/browser-playwright";
import { defineConfig, type TestProjectConfiguration } from "vitest/config";

// The extractors read computed styles, Shadow DOM and label associations,
// which simulated DOMs like jsdom get wrong, so their tests run in real
// browsers: Chromium, WebKit and Firefox, since the snippet runs in all three
// (Safari 16.4 and later, Chrome, Edge and Firefox from mid-2021).
// test/browsers.ts lists the few checks that run in Chromium only, and why.
// boundary.test.ts reads source files and runs the TypeScript compiler, so it
// runs in Node.
const boundary = "src/boundary.test.ts";

/**
 * A project that runs every browser test in one browser.
 *
 * The browsers run one after another, Chromium first. Some tests time the
 * CPU, and CI's runner has two cores: run beside another browser, they would
 * fail on load alone, as tests did beside another package's (CI's test step
 * says so).
 */
function inBrowser(
  browser: "chromium" | "webkit" | "firefox",
  order: number,
  options: {
    setupFiles?: string[];
    launchOptions?: { firefoxUserPrefs: Record<string, number> };
  } = {},
): TestProjectConfiguration {
  const { setupFiles, launchOptions } = options;
  return {
    test: {
      name: browser,
      include: ["src/**/*.test.ts"],
      exclude: [boundary],
      setupFiles,
      sequence: { groupOrder: order },
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(launchOptions && { launchOptions }),
        instances: [{ browser, name: browser }],
        screenshotFailures: false,
      },
    },
  };
}

export default defineConfig({
  // The anchoring tests render with React, and a virtualized list with
  // TanStack Virtual. The route tests run each router capture reads a
  // template from. Optimized up front, so Vite doesn't find them mid-run
  // and reload the tests, which a fresh CI cache would do.
  optimizeDeps: {
    include: [
      "react",
      "react-dom",
      "react-dom/client",
      "@tanstack/react-virtual",
      "@remix-run/router",
      "@tanstack/react-router",
      "backbone",
      "react-router",
      "react-router5",
      "react-router6",
      "vue",
      "vue-router",
      "vue-router3",
      "vue2",
    ],
  },
  test: {
    projects: [
      { test: { name: "node", include: [boundary], sequence: { groupOrder: 0 } } },
      inBrowser("chromium", 0),
      // WebKit throws after 100 history calls in 10 seconds, which the route
      // tests reach. Its setup file waits the limit out.
      inBrowser("webkit", 1, { setupFiles: ["test/webkit-history.ts"] }),
      // Firefox lets a page change its URL 200 times in 10 seconds and then
      // drops each change with no error, so a route test reads the URL it
      // had before. The route tests make about 700 changes in a few seconds.
      // 0 turns the limit off. No app comes near it.
      inBrowser("firefox", 2, {
        launchOptions: { firefoxUserPrefs: { "dom.navigation.navigationRateLimit.count": 0 } },
      }),
    ],
  },
});
