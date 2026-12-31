import { describe, expect, it, onTestFinished } from "vitest";
import { appHome, nothing, running } from "../../test/guide.ts";
import { open, type Page } from "../../test/page.ts";
import { watchAddress } from "./address.ts";

// A single-page app's page, served at an address of its own (test/pages.ts),
// moved from route to route as its router would move it.

const home = `${appHome}/`;

/** Watches the page's address, and counts how often it was told of a change. */
function watching(page: Page): { changes: () => number; stop: () => void } {
  let changes = 0;
  const stop = watchAddress(page.document, () => {
    changes += 1;
  });
  onTestFinished(stop);
  return { changes: () => changes, stop };
}

/** What a router does on a link's click: a new address, then the page redrawn. */
function routeTo(page: Page, address: string): void {
  page.window.history.pushState(null, "", address);
  page.document.body.append(page.document.createElement("section"));
}

describe("a page whose address changes with no page load", () => {
  it("is told of once the router has redrawn the page: a new path, a new query, a new hash", async () => {
    const page = await open({ url: home });
    const watch = watching(page);

    routeTo(page, `${home}invoices`);
    await expect.poll(watch.changes).toBe(1);
    routeTo(page, `${home}invoices?status=open`);
    await expect.poll(watch.changes).toBe(2);
    routeTo(page, `${home}invoices?status=open#/drafts`);
    await expect.poll(watch.changes).toBe(3);
  });

  it("is told of when the user goes back", async () => {
    const page = await open({ url: home });
    page.window.history.pushState(null, "", `${home}invoices`);
    const watch = watching(page);

    page.window.history.back();

    await expect.poll(watch.changes).toBe(1);
    expect(page.window.location.pathname).toBe(home);
  });

  it("is told of when its hash changes, as a link to a route in the hash changes it", async () => {
    const page = await open({ url: home });
    const watch = watching(page);

    page.window.location.hash = "#/settings/billing";

    await expect.poll(watch.changes).toBe(1);
  });

  it("is not told of where the page changes and its address doesn't", async () => {
    const page = await open({ url: home });
    const watch = watching(page);

    page.document.body.append(page.document.createElement("section"));
    page.window.history.replaceState({ scrolled: 120 }, "", page.window.location.href);
    page.document.body.append(page.document.createElement("section"));
    await new Promise((done) => setTimeout(done, 50));

    expect(watch.changes()).toBe(0);
  });

  // The one change that goes unseen: nothing says the address changed, and
  // the page is read again only when its elements change.
  it("a new address with nothing redrawn is told of at the page's next change", async () => {
    const page = await open({ url: home });
    const watch = watching(page);

    page.window.history.pushState(null, "", `${home}invoices`);
    await new Promise((done) => setTimeout(done, 50));
    expect(watch.changes()).toBe(0);

    page.document.body.append(page.document.createElement("section"));
    await expect.poll(watch.changes).toBe(1);
  });
});

describe("once it is no longer watched", () => {
  it("nothing is told of, and nothing is left running", async () => {
    const page = await open({ url: home });
    const left = running(page);
    const watch = watching(page);
    expect(left()).toEqual({ observers: 1, timers: 0, frames: 0 });

    watch.stop();

    expect(left()).toEqual(nothing);
    routeTo(page, `${home}invoices`);
    page.window.location.hash = "#/drafts";
    await new Promise((done) => setTimeout(done, 50));
    expect(watch.changes()).toBe(0);
  });
});
