import type { BrowserCommand } from "vitest/node";

// What a test asks of the browser itself, from outside the page: a setting
// of the user's system that no script in a page can change. Each runs in
// Node, on Playwright's page, and is called from a test as
// `commands.<name>()` (vitest.config.ts).

/**
 * Tells every page that the user asked their system for less motion, or
 * that they didn't: what `prefers-reduced-motion` reads.
 *
 * "Didn't" is said outright, never by handing the setting back to the
 * browser. Playwright starts every browser with no such preference, but one
 * it is handed back to reads the machine's own, and WebKit on CI's Linux then
 * says the user wants less motion: every test after it would see a beacon
 * that doesn't pulse.
 */
export const reduceMotion: BrowserCommand<[on: boolean]> = async ({ page }, on) => {
  await page.emulateMedia({ reducedMotion: on ? "reduce" : "no-preference" });
};

declare module "vitest/browser" {
  interface BrowserCommands {
    reduceMotion: (on: boolean) => Promise<void>;
  }
}
