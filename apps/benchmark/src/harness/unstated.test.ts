import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "./bundle.ts";
import { listFixtures, withoutStatedRoutes, type Fixture } from "../fixtures.ts";
import { onFreshPage, runBenchmark, runsOn } from "./harness.ts";
import { mutations } from "../mutations/index.ts";
import { anotherPage } from "../mutations/another-page.ts";
import { anotherProject } from "../mutations/another-project.ts";
import { identity } from "./identity.ts";
import { relabel } from "../mutations/relabel.ts";
import { baselineNames } from "../tables/tally.ts";

// angular-material-users: a B2B app's user admin on Angular, served under
// each customer's workspace, /fernhill/admin/users. Angular's router leaves
// nothing on the page that says `fernhill` is a parameter, so the users page
// states its route, /:workspace/admin/users, as its developer would. It also
// runs as angular-material-users-unstated, with the attribute taken out, as
// for a customer who installed the snippet and did nothing else (ODUX-98).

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

function fixture(name: string): Fixture {
  const found = fixtures.find((f) => f.name === name);
  if (!found) throw new Error(`No ${name} fixture`);
  return found;
}

const stated = () => fixture("angular-material-users");
const unstated = () => fixture("angular-material-users-unstated");

describe("listFixtures", () => {
  it("lists a fixture that states its route a second time, with nothing stated", () => {
    expect(unstated()).toEqual({
      ...stated(),
      name: "angular-material-users-unstated",
      unstated: true,
    });
    expect(stated()).not.toHaveProperty("unstated");
  });

  // shadcn-tasks declares a route too, but its router states it.
  it("lists no other fixture twice", () => {
    expect(fixtures.filter((f) => f.unstated).map(({ name }) => name)).toEqual([
      "angular-material-users-unstated",
    ]);
  });
});

describe("serving", () => {
  const routes = (on: Fixture) =>
    onFreshPage(browser, scripts, on, (page) =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll("[data-odux-route]"), (element) =>
          element.getAttribute("data-odux-route"),
        ),
      ),
    );

  it("serves the fixture with the route its developer states", async () => {
    expect(await routes(stated())).toEqual(["/:workspace/admin/users"]);
  });

  it("serves the version with nothing stated with the attribute taken out", async () => {
    expect(await routes(unstated())).toEqual([]);
  });

  it("takes out every stated route and nothing else", () => {
    expect(
      withoutStatedRoutes(
        '<main data-odux-route="/:team/settings" class="a"><div data-odux-route="/x/:y">Hi</div></main>',
      ),
    ).toBe('<main class="a"><div>Hi</div></main>');
  });
});

describe("runsOn", () => {
  // Every other mutation looks at the URL the steps were captured on, which
  // every route matches, stated or not. Measured on 26 Nov 2026 with every
  // mutation run on both: of each one's 1,287 looks, the 11 under
  // another-project were the only ones that differed.
  it("runs the version with nothing stated on the unchanged page and the URLs it opens", () => {
    expect(mutations.filter((each) => runsOn(unstated(), each))).toEqual([
      identity,
      anotherProject,
      anotherPage,
    ]);
  });

  it("runs every mutation on the fixture itself", () => {
    expect(mutations.filter((each) => runsOn(stated(), each))).toEqual(mutations);
  });
});

describe("another workspace's page", () => {
  // Under another-project the page loads at /harbourline/admin/users.
  const lookAt = async (on: Fixture) => {
    const results = await runBenchmark({
      fixtures: [on],
      mutations: [identity, anotherProject, relabel],
      seed: 1,
    });
    return {
      results,
      verdicts: (engine: string) =>
        results.rows
          .filter((row) => row.mutation === anotherProject.name && row.engine === engine)
          .map(({ verdict }) => verdict),
    };
  };

  it("shows every step where its developer states the route", async () => {
    const { results, verdicts } = await lookAt(stated());
    expect(verdicts("fingerprint")).toEqual(Array(11).fill("right"));
    expect(results.unstated).toEqual([]);
  });

  // The pattern holds the workspace's name, /fernhill/admin/users, and no
  // candidate on /harbourline/admin/users is on it. Every baseline ignores
  // the URL, as a competitor's guide does once its author writes
  // /*/admin/users, and finds each step.
  it("shows nothing for a customer who stated nothing, where every baseline finds each step", async () => {
    const { results, verdicts } = await lookAt(unstated());
    expect(verdicts("fingerprint")).toEqual(Array(11).fill("nothing"));
    for (const baseline of baselineNames) {
      expect(verdicts(baseline), baseline).toEqual(Array(11).fill("right"));
    }
    expect(results.unstated).toEqual(["angular-material-users-unstated"]);
    expect(new Set(results.rows.map(({ mutation }) => mutation))).toEqual(
      new Set([identity.name, anotherProject.name]),
    );
  });
});
