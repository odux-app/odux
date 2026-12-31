import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bundlePageScripts, type PageScripts } from "../harness/bundle.ts";
import { listFixtures, type Fixture } from "../fixtures.ts";
import { captureOn, load, onFreshPage, type PageMutation } from "../harness/harness.ts";
import { anotherPage } from "./another-page.ts";
import { anotherProject } from "./another-project.ts";
import { anotherViewer } from "./another-viewer.ts";

// The mutations that change what a page's page.ts declares, each on a
// case page that declares it. The parity check (parity.test.ts) covers what
// each change does to the engine and the baselines. The relabel mutation,
// which every fixture declares, is tested in one-at-a-time.test.ts.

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

function open<T>(name: string, use: (page: Page, fixture: Fixture) => Promise<T>): Promise<T> {
  const fixture = fixtures.find((f) => f.name === name);
  if (!fixture) throw new Error(`No ${name} fixture`);
  return onFreshPage(browser, scripts, fixture, (page) => use(page, fixture));
}

function apply<T>(mutation: PageMutation, name: string, read: (page: Page) => Promise<T>) {
  return open(name, async (page, fixture) => {
    const before = await read(page);
    const outcome = await mutation.apply({ page, fixture, seed: 1 });
    return { outcome, before, after: await read(page) };
  });
}

/** The step's element as text, attributes and all, or null. */
const stepHtml = (step: string) => (page: Page) =>
  page.evaluate((s) => document.querySelector(`[data-bench-step="${s}"]`)?.outerHTML ?? null, step);

describe("another-project", () => {
  const where = (page: Page) =>
    page.evaluate(() => ({
      path: location.pathname,
      step: document.querySelector("[data-bench-step]")?.textContent.trim(),
    }));

  it("loads the page fresh under the second slug, with only the URL changed", async () => {
    const { outcome, before, after } = await apply(anotherProject, "project-slug", where);
    expect(outcome).toBe("applied");
    expect(before).toEqual({
      path: "/project-slug/projects/acme-website/settings",
      step: "Save settings",
    });
    expect(after).toEqual({ ...before, path: "/project-slug/projects/globex-portal/settings" });
  });

  // An app serves its page for any project, and nothing else at that depth.
  it("serves the page at its route with any slug, and nothing at another path", async () => {
    const statuses = await open("project-slug", async (page) => {
      const status = async (path: string) =>
        (await page.goto(`http://cases.bench.test/project-slug/${path}`))?.status();
      return [
        await status("projects/jane-blog/settings"),
        await status("projects/jane-blog/billing"),
        await status("projects/settings"),
        await status("projects//settings"),
      ];
    });
    expect(statuses).toEqual([200, 404, 404, 404]);
  });

  it("has nothing to change on a page that declares no route", async () => {
    const { outcome, before, after } = await apply(anotherProject, "invoices", where);
    expect(outcome).toBe("not_applicable");
    expect(after).toEqual(before);
  });
});

describe("another-page", () => {
  /** Where the app is, what its page shows, and whether the document is the one first loaded. */
  const where = (page: Page) =>
    page.evaluate(() => ({
      url: location.pathname + location.search + location.hash,
      shows: document.querySelector("form, h1")?.getAttribute("aria-label") ?? document.title,
      steps: Array.from(document.querySelectorAll("[data-bench-step]"), (step) =>
        step.getAttribute("data-bench-step"),
      ),
      firstLoaded: Reflect.get(window, "firstLoaded") === true,
    }));

  /** Opens the fixture's nth other URL, and reads the page before and after. */
  function openOther(name: string, nth: number) {
    return open(name, async (page, fixture) => {
      await page.evaluate(() => Reflect.set(window, "firstLoaded", true));
      const before = await where(page);
      const planned = anotherPage.changes(fixture, [])[nth];
      if (!planned) throw new Error(`another-page makes no change ${nth} to ${name}`);
      const change = await planned.apply({ page, fixture, seed: 1 });
      return {
        change,
        planned: anotherPage.changes(fixture, []).length,
        before,
        after: await where(page),
      };
    });
  }

  // Only the hash differs between the two URLs, and a browser keeps the
  // document for that. The harness's scripts and the app both start over, as
  // on any other page a mutation opens.
  it("opens each other page of an app that routes in the hash, as a new document", async () => {
    const { change, planned, before, after } = await openOther("hash-route", 0);
    expect(planned).toBe(2);
    expect(change).toEqual({ type: "page", step: null, page: "#/settings/billing" });
    expect(before).toEqual({
      url: "/hash-route/#/settings/general",
      shows: "General settings",
      steps: ["save-changes", "delete-project"],
      firstLoaded: true,
    });
    expect(after).toEqual({
      url: "/hash-route/#/settings/billing",
      shows: "Billing settings",
      steps: [],
      firstLoaded: false,
    });
  });

  it("opens a page named in the query, which the app serves from one document", async () => {
    const { change, after } = await openOther("query-page", 1);
    expect(change).toEqual({ type: "page", step: null, page: "admin.php?page=projects" });
    expect(after).toMatchObject({ url: "/query-page/admin.php?page=projects", steps: [] });
  });

  // An app serves the documents it has, and nothing at any other path.
  it("serves the page at each path it declares, and nothing at another", async () => {
    const statuses = await open("query-page", async (page) => {
      const status = async (path: string) =>
        (await page.goto(`http://cases.bench.test/query-page/${path}`))?.status();
      return [await status("admin.php?page=projects"), await status("index.php?page=projects")];
    });
    expect(statuses).toEqual([200, 404]);
  });

  // With a photo open the gallery is the same page, so the marker is still
  // there to say the step's element is the right answer.
  it("keeps the step's element where the URL is the same page in another state", async () => {
    const { before, after } = await openOther("hash-overlay", 0);
    expect(before).toMatchObject({ url: "/hash-overlay/gallery", steps: ["upload-photo"] });
    expect(after).toMatchObject({ url: "/hash-overlay/gallery#/photo/3", steps: ["upload-photo"] });
  });

  it("has nothing to change on a page that declares no other URL", () => {
    const invoices = fixtures.find((f) => f.name === "invoices");
    expect(invoices && anotherPage.changes(invoices, [])).toEqual([]);
  });
});

describe("another-viewer", () => {
  it("replaces the signed-in user's name with another user's, and nothing else", async () => {
    const { outcome, before, after } = await apply(anotherViewer, "user-label", (page) =>
      page.evaluate(() => document.body.outerHTML),
    );
    expect(outcome).toBe("applied");
    expect(before).toContain("Dana Kim");
    expect(after).toBe(before.replace("Dana Kim", "Kofi Mensah"));
  });

  it("signs the other user in, so the engine compares their name where the author's sat", async () => {
    // The page loads signed in as Dana, who captures the account menu. Once
    // the mutation shows the page to Kofi, the engine is given his
    // attributes, as the snippet would be, and finds his menu with no flag.
    const results = await open("user-label", async (page, fixture) => {
      const captured = await captureOn(page, fixture);
      await anotherViewer.apply({ page, fixture, seed: 1 });
      return page.evaluate((steps) => window.dapBench.resolveSteps(steps), captured);
    });
    const menu = results.find((r) => r.engine === "fingerprint");
    expect(menu).toMatchObject({ verdict: "right", tier: "exact", followed: null });
  });

  it("leaves the signed-in user as a record where the page shows them as one", async () => {
    // Flowbite's user menu reads Neil Sims, and so does the users table's
    // first row, which reads the same whoever is signed in.
    const names = (page: Page) =>
      page.evaluate(() => ({
        menu: document.querySelector("#dropdown-2 p")?.textContent.trim(),
        table: document.querySelector("tbody tr")?.textContent.includes("Neil Sims"),
      }));
    const { outcome, before, after } = await apply(anotherViewer, "tailwind-users", names);
    expect(outcome).toBe("applied");
    expect(before).toEqual({ menu: "Neil Sims", table: true });
    expect(after).toEqual({ menu: "Kofi Mensah", table: true });
  });

  it("has nothing to change on a page that declares no viewer", async () => {
    const { outcome } = await apply(anotherViewer, "invoices", stepHtml("export"));
    expect(outcome).toBe("not_applicable");
  });

  // A declared name the page doesn't show would make the mutation look
  // harmless, so it's refused.
  it("refuses a change whose text isn't on the page", async () => {
    const replace = open("user-label", (page) =>
      page.evaluate(() => window.dapBench.replaceText([{ from: "Ana Brown", to: "Kofi Mensah" }])),
    );
    await expect(replace).rejects.toThrow(`"Ana Brown" isn't in the page's text`);
  });
});

it("loads a page the same way for a mutation as for the harness, with the scripts injected", async () => {
  const ready = await open("project-slug", async (page) => {
    await load(page, "http://cases.bench.test/project-slug/projects/jane-blog/settings");
    return page.evaluate(() => typeof window.dapBench.captureSteps);
  });
  expect(ready).toBe("function");
});
