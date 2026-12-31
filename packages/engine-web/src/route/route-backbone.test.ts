import { resolve } from "@odux/engine-core";
import Backbone from "backbone";
import { describe, expect, it, onTestFinished } from "vitest";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { routeOf, routePatternFor } from "./route.ts";

// Backbone's router has a file of its own, apart from the other routers in
// route-template.test.ts. Each of those keeps listening to the address bar
// after its test ends, and Vue Router's hash mode rewrites the #search/kiwis
// Backbone writes as #/search/kiwis.

/** Puts the test page at the URL, and back where it was when the test ends. */
function open(url: string): void {
  const before = location.pathname + location.search + location.hash;
  history.replaceState(null, "", url);
  onTestFinished(() => history.replaceState(null, "", before));
}

/** Sets a property of the window, as a library's script does, until the test ends. */
function onWindow(name: string, value: unknown): void {
  Reflect.set(window, name, value);
  onTestFinished(() => void Reflect.deleteProperty(window, name));
}

// Backbone's router, run for real. An app that loads Backbone as a script
// of its own has it at window.Backbone, which is where it is read from.
describe("Backbone's router", () => {
  const routes = {
    "": "inbox",
    "settings/general": "general",
    "settings/billing": "billing",
    "search/:query": "search",
    "search/:query/p:page": "searchPage",
    "folders(/:folder)": "folders",
    "docs/*path": "docs",
    "projects/:slug/settings": "projectSettings",
  };

  /** Starts an app at the URL, as `Backbone.history.start` does once its routers are made. */
  function backboneApp(url: string, options?: { pushState: boolean; root?: string }) {
    open(url);
    onWindow("Backbone", Backbone);
    // Backbone puts each new route first, so the list is put back whole.
    const declared = [...Backbone.history.handlers];
    new (Backbone.Router.extend({ routes }))();
    Backbone.history.start(options);
    onTestFinished(() => {
      Backbone.history.stop();
      Backbone.history.handlers.splice(0, Infinity, ...declared);
    });
  }
  const goTo = (fragment: string) => Backbone.history.navigate(fragment, { trigger: true });

  // The route Backbone writes has no slash after the #, so nothing but the
  // router says it isn't a link to a section (ODUX-127).
  it("states that a hash with no slash is a route, and which of its parts is a parameter", () => {
    backboneApp("/mail/");
    goTo("search/kiwis");
    expect(location.hash).toBe("#search/kiwis");
    expect(routePatternFor(document.body)).toBe("/mail/#search/:1");
    goTo("settings/general");
    expect(routePatternFor(document.body)).toBe("/mail/#settings/general");
  });

  it("keeps a step on its own page: General's Save changes shows nothing on Billing", async () => {
    backboneApp("/mail/");
    goTo("settings/general");
    const page = await mount(`<button class="btn btn-primary">Save changes</button>`);
    const [button] = Array.from(page.querySelectorAll("button"));
    if (!button) throw new Error("The page has a button");
    const step = captureFingerprint(button);
    const provider = domCandidateProvider(document);
    expect(resolve(step, provider).status).toBe("resolved");
    // Billing's own Save changes: the same button, on another page.
    goTo("settings/billing");
    expect(resolve(step, provider)).toMatchObject({ status: "abstained", reason: "no_candidates" });
    goTo("");
    expect(resolve(step, provider)).toMatchObject({ status: "abstained", reason: "no_candidates" });
  });

  it("reads a route written with a slash after the #, which Backbone takes for the same", () => {
    backboneApp("/mail/#/search/kiwis");
    expect(routePatternFor(document.body)).toBe("/mail/#/search/:1");
  });

  it("makes an optional part a parameter when the hash has it, and fits without it", () => {
    backboneApp("/mail/");
    goTo("folders/archive");
    expect(routePatternFor(document.body)).toBe("/mail/#folders/:1");
    goTo("folders");
    expect(routePatternFor(document.body)).toBe("/mail/#folders");
  });

  it("leaves what a splat matched as it is, and a segment that mixes text with a parameter", () => {
    backboneApp("/mail/");
    goTo("docs/guides/install");
    expect(routePatternFor(document.body)).toBe("/mail/#docs/guides/install");
    goTo("search/kiwis/p7");
    expect(routePatternFor(document.body)).toBe("/mail/#search/:1/p7");
  });

  it("leaves out a query inside the hash, which Backbone hands to the route as an argument", () => {
    backboneApp("/mail/#search/kiwis?sort=newest");
    expect(routeOf(document)).toBe("/mail/#search/kiwis");
    expect(routePatternFor(document.body)).toBe("/mail/#search/:1");
  });

  // A hash none of the app's routes matches is left alone by Backbone, as
  // a link to a section of the page is, so it stays out of the pattern.
  it("takes nothing from a hash no route of the app's matches", () => {
    backboneApp("/mail/#install");
    expect(routePatternFor(document.body)).toBe("/mail/");
  });

  it("reads the path's template in an app that asks for pushState, below the root it is served at", () => {
    backboneApp("/app/projects/acme-website/settings", { pushState: true, root: "/app/" });
    expect(routePatternFor(document.body)).toBe("/app/projects/:1/settings#/*");
  });

  it("is nothing before the app starts its history, or when Backbone isn't on the window", () => {
    open("/mail/#search/kiwis");
    expect(routePatternFor(document.body)).toBe("/mail/");
    onWindow("Backbone", Backbone);
    expect(routePatternFor(document.body)).toBe("/mail/");
  });
});

// A route the app adds in a later release, or declares before the step's,
// serves pages the step's pattern matches. Backbone's template is read when
// a step is looked for, so a page another route serves is kept off the
// step (ODUX-151).
describe("a page Backbone's router added after the step was captured", () => {
  it("shows nothing on the recent searches, added later, and still shows on another search", async () => {
    open("/mail/");
    onWindow("Backbone", Backbone);
    const declared = [...Backbone.history.handlers];
    onTestFinished(() => {
      Backbone.history.stop();
      Backbone.history.handlers.splice(0, Infinity, ...declared);
    });
    /** Starts the release's routers, and draws the page its hash routes to. */
    const release = (routes: Record<string, string>, fragment: string, html: string) => {
      Backbone.history.stop();
      Backbone.history.handlers.splice(0, Infinity, ...declared);
      new (Backbone.Router.extend({ routes }))();
      Backbone.history.start({ pushState: false, root: "/" });
      Backbone.history.navigate(fragment, { trigger: true });
      page.setHTMLUnsafe(html);
    };
    const results = `<section aria-label="Results"><button class="btn btn-primary">Save search</button></section>`;
    const recent = `<section aria-label="Recent searches"><button class="btn btn-primary">Save search</button></section>`;
    const page = await mount("");
    release({ "search/:query": "search" }, "search/kiwis", results);
    const [button] = Array.from(page.querySelectorAll("button"));
    if (!button) throw new Error("The page has a button");
    const step = captureFingerprint(button);
    expect(step.signals).toMatchObject({
      routePattern: "/mail/#search/:1",
      routeTemplate: "search/:1",
    });
    const next = { "search/recent": "recent", "search/:query": "search" };
    release(next, "search/recent", recent);
    const provider = domCandidateProvider(document);
    expect(resolve(step, provider)).toMatchObject({ status: "abstained", reason: "no_candidates" });
    // Before, with no template, the step took the recent searches' button.
    const { routeTemplate, ...untemplated } = step.signals;
    expect(routeTemplate).toBe("search/:1");
    const before = resolve({ ...step, signals: untemplated }, provider);
    const shown = before.status === "resolved" ? before.match.candidate.handle : undefined;
    expect(shown?.closest("section")?.getAttribute("aria-label")).toBe("Recent searches");
    release(next, "search/limes", results);
    expect(resolve(step, provider).status).toBe("resolved");
  });
});
