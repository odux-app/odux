import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "./bundle.ts";
import { listFixtures, pageUrl, urlAt, type Fixture } from "../fixtures.ts";
import { load, onFreshPage } from "./harness.ts";

// A page served below its folder, at its app's path, loads what it links
// from there: shadcn-tasks at projects/checkout-redesign/tasks looked for
// href="styles.css" at projects/checkout-redesign/styles.css, which isn't
// served, and ran with no stylesheet. Every verdict held, so no check
// caught it, but the wrap and shadow-dom mutations planned other changes on
// the unstyled page (ODUX-98). So every page loads every file it asks for,
// at each of its URLs.

let browser: Browser;
let scripts: PageScripts;
let fixtures: Fixture[];

beforeAll(async () => {
  [browser, scripts, fixtures] = await Promise.all([
    chromium.launch(),
    bundlePageScripts(),
    listFixtures(),
  ]);
});
afterAll(() => browser.close());

/** Each URL the page is served at: both of its route's slugs, or each page it declares. */
function urlsOf(fixture: Fixture): string[] {
  const { route, pages } = fixture.declares;
  if (route) return route.slugs.map((slug) => urlAt(fixture, slug));
  if (pages) return [pages.captured, ...pages.others].map((page) => pageUrl(fixture, page));
  return [];
}

it("serves every file a page served below its folder asks for", async () => {
  const below = fixtures.filter((fixture) => urlsOf(fixture).length > 0);
  expect(below.map(({ name }) => name)).toContain("shadcn-tasks");
  for (const fixture of below) {
    const missing = await onFreshPage(browser, scripts, fixture, async (page) => {
      const failed: string[] = [];
      page.on("response", (response) => {
        if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
      });
      for (const url of urlsOf(fixture)) await load(page, url);
      return failed;
    });
    expect(missing, fixture.name).toEqual([]);
  }
});
