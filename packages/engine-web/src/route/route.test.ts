import { resolve, routeMatches } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { describe, expect, it, onTestFinished } from "vitest";
import { mount, render } from "../../test/render.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { pageOnRoute, parameterizeRoute, routeOf, routePatternFor } from "./route.ts";

// Paths from real SaaS apps. Each fixture is the path a PM captured a step on
// and the pattern the fingerprint stores.

interface Fixture {
  /** The real-world situation it covers. */
  case: string;
  path: string;
  pattern: string;
}

function check(fixtures: Fixture[]) {
  for (const fixture of fixtures) {
    it(fixture.case, () => {
      expect(parameterizeRoute(fixture.path)).toBe(fixture.pattern);
    });
  }
}

describe("segments that are ids", () => {
  check([
    {
      case: "a project's settings, under a hashed project id",
      path: "/projects/8f3a9c2b/settings",
      pattern: "/projects/:id(id)/settings",
    },
    {
      case: "an invoice by its number",
      path: "/invoices/1234",
      pattern: "/invoices/:id(id)",
    },
    {
      case: "a user's profile, under a UUID",
      path: "/users/3f2a8c1e-9b4d-4e7a-8f1c-2d5e6a7b8c9d/profile",
      pattern: "/users/:id(id)/profile",
    },
    {
      case: "an order by its record key",
      path: "/orders/ORD-10023/refund",
      pattern: "/orders/:id(id)/refund",
    },
    {
      case: "a report by year, keeping the quarter",
      path: "/reports/2024/q3",
      pattern: "/reports/:id(id)/q3",
    },
    {
      case: "a trailing slash stays",
      path: "/projects/1234/",
      pattern: "/projects/:id(id)/",
    },
  ]);

  it("lets a step captured on one project find its element on another's", () => {
    const pattern = parameterizeRoute("/projects/8f3a9c2b/settings");
    expect(routeMatches(pattern, "/projects/1b9d6bcd/settings")).toBe(true);
    expect(routeMatches(pattern, "/projects/1b9d6bcd/billing")).toBe(false);
  });
});

describe("segments that stay", () => {
  check([
    {
      case: "the home page",
      path: "/",
      pattern: "/",
    },
    {
      case: "numeronyms and versions, which look like words with digits",
      path: "/settings/2fa/i18n/v2",
      pattern: "/settings/2fa/i18n/v2",
    },
    {
      // The cost: nothing in a slug says it's an id, so the step only finds
      // its element on this project's settings, until the developer states the
      // route (route-attribute.ts).
      case: "a project slug, which reads like any other word",
      path: "/projects/acme-website/settings",
      pattern: "/projects/acme-website/settings",
    },
    {
      case: "an issue tracker's URL: the key becomes :id, the title slug after it stays",
      path: "/my-team/issue/ODUX-32/capture-element-fingerprint",
      pattern: "/my-team/issue/:id(id)/capture-element-fingerprint",
    },
  ]);
});

/** Puts the test page at the URL, and back where it was when the test ends. */
function open(url: string): void {
  const before = location.pathname + location.search + location.hash;
  history.replaceState(null, "", url);
  onTestFinished(() => history.replaceState(null, "", before));
}

// URLs from real apps. Each fixture is the URL a PM captured a step on, the
// route the engine reads from it, and the pattern the fingerprint stores.
describe("the route of a URL", () => {
  it.each([
    {
      case: "a page of an app that routes in the hash, as Vue Router's hash mode writes it",
      url: "/app/#/settings/billing",
      route: "/app/#/settings/billing",
      pattern: "/app/#/settings/billing",
    },
    {
      case: "AngularJS's hashbang, which is the same route",
      url: "/app/#!/settings/billing",
      route: "/app/#/settings/billing",
      pattern: "/app/#/settings/billing",
    },
    {
      case: "an invoice by its number, in the hash",
      url: "/app/#/invoices/1234",
      route: "/app/#/invoices/1234",
      pattern: "/app/#/invoices/:id(id)",
    },
    {
      // React Router's hash router loads the home page at /app/ and comes
      // back to it at /app/#/, so both must be one route.
      case: "the home page of a hash-routed app, whose empty route adds nothing",
      url: "/app/#/",
      route: "/app/",
      pattern: "/app/",
    },
    {
      // The route carries them, for a pattern that states a parameter there
      // (ODUX-140), and the pattern leaves them out, since nothing says the
      // query names a page.
      case: "a search in a hash-routed app, whose terms are left out of the pattern",
      url: "/app/#/search?q=running+shoes",
      route: "/app/#/search?q=running+shoes",
      pattern: "/app/#/search",
    },
    // A hash with no slash is carried by the page's route, and counts only
    // to a pattern that states one (routeMatches). Capture stores one only
    // where the app's developer or its router says the hash is a route, so
    // none of these patterns has it.
    {
      case: "a link to a section of a docs page, which isn't a route",
      url: "/docs#install",
      route: "/docs#install",
      pattern: "/docs",
    },
    {
      case: "the hash a sign-in returns to, which isn't a route",
      url: "/dashboard#access_token=eyJhbGciOi&token_type=bearer",
      route: "/dashboard#access_token=eyJhbGciOi&token_type=bearer",
      pattern: "/dashboard",
    },
    {
      // The cost: nothing in it says it is a route where #install isn't,
      // so every page of such an app has one pattern, until its developer
      // or its router states the route (below, and route-template.test.ts).
      case: "Gmail's settings, a route in a hash with no slash, which reads like a section link",
      url: "/mail/#settings/general",
      route: "/mail/#settings/general",
      pattern: "/mail/",
    },
    {
      case: "Gmail's inbox with a draft open, whose query inside the hash is left out",
      url: "/mail/#inbox?compose=new",
      route: "/mail/#inbox",
      pattern: "/mail/",
    },
    {
      case: "an empty hash, which adds nothing",
      url: "/docs#",
      route: "/docs",
      pattern: "/docs",
    },
    // Larkspur's launchpad (a codename) names the app, then what the app
    // routes to after &/. A query ends where &/ starts the app's route
    // (ODUX-142). These patterns have no hash, as nothing on these pages
    // states a route, and the launchpad's router isn't read
    // (readRouteTemplates in route-template.ts).
    {
      case: "a purchase order in an app the launchpad opened with a parameter, which ends at &/",
      url: "/launchpad#PurchaseOrder-manage?plant=1000&/PurchaseOrders('4500000002')",
      route: "/launchpad#PurchaseOrder-manage&/PurchaseOrders('4500000002')",
      pattern: "/launchpad",
    },
    {
      case: "the app's list once its own back button has routed to it, whose empty route adds nothing",
      url: "/launchpad#PurchaseOrder-manage&/",
      route: "/launchpad#PurchaseOrder-manage",
      pattern: "/launchpad",
    },
    {
      case: "the app's list under a query of the app's own, which is left out",
      url: "/launchpad#PurchaseOrder-manage&/?state=AS12",
      route: "/launchpad#PurchaseOrder-manage",
      pattern: "/launchpad",
    },
    {
      case: "a component inside an app, after another &/, each part without its query",
      url: "/app#products?tab=reviews&/reviews/stars?sort=newest",
      route: "/app#products&/reviews/stars",
      pattern: "/app",
    },
    {
      // The cost: nothing says page names the page where sort doesn't, so
      // the pattern keeps neither, until the app's developer states it in
      // data-odux-route (below).
      case: "a page named in the query: the route carries the query, and the pattern leaves it out",
      url: "/admin.php?page=billing&sort=asc",
      route: "/admin.php?page=billing&sort=asc",
      pattern: "/admin.php",
    },
    {
      case: "an orders list under a filter, which the pattern leaves out too",
      url: "/orders?status=open",
      route: "/orders?status=open",
      pattern: "/orders",
    },
  ])("$case: $url", ({ url, route, pattern }) => {
    open(url);
    expect(routeOf(document)).toBe(route);
    expect(routePatternFor(document.body)).toBe(pattern);
  });
});

// One settings app, as apps/benchmark's hash-route and query-page case pages
// have it. General and Billing each end with Save changes and a red button
// in the same place, so nothing but the page tells the two Save changes
// apart, and the recorded selector for Delete project finds Cancel
// subscription. Where the route can't keep the step off Billing, Billing's
// Save changes shows flagged: it sits in none of the step's named sections,
// as the form named General settings, so the engine doesn't take it on its
// score and follows the recorded selector, which finds it. It showed with
// no flag before ODUX-67 (decided 20 Nov 2026).
describe("a step captured on General settings", () => {
  const general = `
    <form aria-label="General settings">
      <label>Project name <input type="text" value="Acme website" /></label>
      <button class="btn btn-primary" type="submit">Save changes</button>
      <button class="btn btn-danger" type="button">Delete project</button>
    </form>`;
  const billing = `
    <form aria-label="Billing settings">
      <label>Billing email <input type="email" value="billing@acme.example" /></label>
      <button class="btn btn-primary" type="submit">Save changes</button>
      <button class="btn btn-danger" type="button">Cancel subscription</button>
    </form>`;

  /** Captures both steps on General at the URL, in a `<main>` that states the route if one is given. */
  async function captureOn(
    url: string,
    stated?: string,
  ): Promise<{ save: Fingerprint; remove: Fingerprint }> {
    open(url);
    const page = await mount(
      stated === undefined ? general : `<main data-odux-route="${stated}">${general}</main>`,
    );
    const [save, remove] = Array.from(page.querySelectorAll("button"), (button) =>
      captureFingerprint(button),
    );
    page.remove();
    if (!save || !remove) throw new Error("General settings has two buttons");
    return { save, remove };
  }

  /** What looking for the step comes to once the app shows the page at the URL. */
  async function lookOn(url: string, html: string, step: Fingerprint): Promise<string> {
    history.replaceState(null, "", url);
    const page = await mount(html);
    const outcome = resolve(step, domCandidateProvider(document));
    page.remove();
    if (outcome.status === "abstained") return `nothing: ${outcome.reason}`;
    const name = outcome.match.candidate.handle.textContent.trim();
    return `${name}, ${outcome.followed ? "flagged" : "on its score"}`;
  }

  it("shows on General and on no other page, in an app that routes in the hash", async () => {
    const { save, remove } = await captureOn("/app/#/settings/general");
    expect(save.signals.routePattern).toBe("/app/#/settings/general");
    expect(await lookOn("/app/#/settings/general", general, save)).toBe(
      "Save changes, on its score",
    );
    // Billing's own Save changes isn't the one the author picked, and the
    // selector recorded for Delete project isn't followed off the route.
    expect(await lookOn("/app/#/settings/billing", billing, save)).toBe("nothing: no_candidates");
    expect(await lookOn("/app/#/settings/billing", billing, remove)).toBe("nothing: no_candidates");
  });

  // A link to a section that is still there, one to a section that is
  // gone, what a sign-in returns to, and an empty hash. Taking every hash
  // that names no element for a route was measured and turned down (decided
  // 15 Nov 2026): it hid the step on the second and the third.
  it("still shows where the hash is a link to a section, or what a sign-in returns to", async () => {
    const hashes = [
      "#danger-zone",
      "#removed-section",
      "#access_token=eyJhbGciOi&token_type=bearer",
      "#",
    ];
    for (const stated of [undefined, "/settings/general"]) {
      const { save } = await captureOn("/settings/general", stated);
      for (const hash of hashes) {
        expect(await lookOn(`/settings/general${hash}`, general, save)).toBe(
          "Save changes, on its score",
        );
      }
    }
  });

  describe("on a page that opens an overlay under a hash that reads like a route", () => {
    // A photo at /gallery#/photo/3, or here a dialog at #/photo/3: the page
    // is the same, and the step's element is on it. Measured on the
    // hash-overlay case page (ODUX-127): the step showed nothing, where every
    // selector found its element.

    // The cost of counting #/ as a route, where nothing says the page is
    // routed by its path: the hash may be a page of an app that routes there.
    it("shows nothing while the overlay is open, where nothing states the page's route", async () => {
      const { save } = await captureOn("/settings/general");
      expect(save.signals.routePattern).toBe("/settings/general");
      expect(await lookOn("/settings/general#/photo/3", general, save)).toBe(
        "nothing: no_candidates",
      );
    });

    it("shows while the overlay is open, once the developer states the page's route", async () => {
      const { save } = await captureOn("/settings/general", "/settings/general");
      expect(save.signals.routePattern).toBe("/settings/general#/*");
      for (const url of ["/settings/general", "/settings/general#/photo/3"]) {
        expect(await lookOn(url, general, save)).toBe("Save changes, on its score");
      }
      // Another page is still another page, with an overlay open or not.
      expect(await lookOn("/settings/billing#/photo/3", billing, save)).toBe(
        "nothing: no_candidates",
      );
    });

    // A step captured with the overlay open may be on the overlay's own
    // button, and a developer may have stated only the path of an app whose
    // pages are in the hash. So a route the hash held at capture is kept.
    it("keeps the hash's route for a step captured while the overlay was open", async () => {
      const { save } = await captureOn("/settings/general#/photo/3", "/settings/general");
      expect(save.signals.routePattern).toBe("/settings/general#/photo/:id(id)");
      expect(await lookOn("/settings/general#/photo/7", general, save)).toBe(
        "Save changes, on its score",
      );
      expect(await lookOn("/settings/general", general, save)).toBe("nothing: no_candidates");
    });

    // The cost, measured (agreed 17 Nov 2026): an app with real pages under
    // #/ whose developer states only its path. A step captured on its home
    // page, where the hash holds nothing, is looked for on every page.
    it("is looked for on the pages of a hash-routed app whose developer states only its path, if captured on its home page", async () => {
      const page = await captureOn("/app/#/settings/general", "/app");
      expect(page.save.signals.routePattern).toBe("/app/#/settings/general");
      expect(await lookOn("/app/#/settings/billing", billing, page.save)).toBe(
        "nothing: no_candidates",
      );
      const home = await captureOn("/app/", "/app");
      expect(home.save.signals.routePattern).toBe("/app/#/*");
      expect(await lookOn("/app/#/settings/billing", billing, home.save)).toBe(
        "Save changes, flagged",
      );
    });
  });

  describe("in an app that routes in a hash with no slash", () => {
    // Gmail's #settings/general. The hash-no-slash case page in
    // apps/benchmark is this app.

    // The cost of leaving such a hash out while nothing states it (ODUX-127).
    it("is looked for on every page while nothing states that the hash is a route", async () => {
      const { save, remove } = await captureOn("/app/#settings/general");
      expect(save.signals.routePattern).toBe("/app/");
      expect(await lookOn("/app/#settings/billing", billing, save)).toBe("Save changes, flagged");
      expect(await lookOn("/app/#settings/billing", billing, remove)).toBe(
        "Cancel subscription, flagged",
      );
    });

    it("shows on General and on no other page once the developer states the route", async () => {
      const { save, remove } = await captureOn("/app/#settings/general", "/#settings/general");
      expect(save.signals.routePattern).toBe("/app/#settings/general");
      expect(await lookOn("/app/#settings/general", general, save)).toBe(
        "Save changes, on its score",
      );
      // A query inside the hash names no page, as a draft open over the page.
      expect(await lookOn("/app/#settings/general?compose=new", general, save)).toBe(
        "Save changes, on its score",
      );
      expect(await lookOn("/app/#settings/billing", billing, save)).toBe("nothing: no_candidates");
      expect(await lookOn("/app/#settings/billing", billing, remove)).toBe(
        "nothing: no_candidates",
      );
      // The app's home page, with no hash at all.
      expect(await lookOn("/app/", billing, save)).toBe("nothing: no_candidates");
    });
  });

  // An app that routes in the hash and names its pages in a query inside
  // it, as AngularJS apps in hashbang mode write them. Measured before the
  // fix: Save changes showed on Billing's own, on its score and with no
  // flag (ODUX-140).
  describe("in an app that names its pages in a query inside the hash", () => {
    // The cost of never keeping the query unasked, as in the URL's own.
    it("is looked for on every page while nothing states which parameter names the page", async () => {
      const { save, remove } = await captureOn("/app/#/admin?page=settings/general");
      expect(save.signals.routePattern).toBe("/app/#/admin");
      expect(await lookOn("/app/#/admin?page=settings/billing", billing, save)).toBe(
        "Save changes, flagged",
      );
      expect(await lookOn("/app/#/admin?page=settings/billing", billing, remove)).toBe(
        "Cancel subscription, flagged",
      );
    });

    it("shows on General and on no other page once the developer states the parameter", async () => {
      const { save, remove } = await captureOn(
        "/app/#/admin?page=settings/general",
        "/#/admin?page=settings/general",
      );
      expect(save.signals.routePattern).toBe("/app/#/admin?page=settings/general");
      expect(await lookOn("/app/#/admin?page=settings/general", general, save)).toBe(
        "Save changes, on its score",
      );
      // Another parameter in the hash's query changes nothing.
      expect(await lookOn("/app/#/admin?tab=2&page=settings%2Fgeneral", general, save)).toBe(
        "Save changes, on its score",
      );
      expect(await lookOn("/app/#/admin?page=settings/billing", billing, save)).toBe(
        "nothing: no_candidates",
      );
      expect(await lookOn("/app/#/admin?page=settings/billing", billing, remove)).toBe(
        "nothing: no_candidates",
      );
      expect(await lookOn("/app/#/admin?page=projects", billing, save)).toBe(
        "nothing: no_candidates",
      );
    });

    // A search's terms hold a filter, which names no page.
    it("still shows a search's step whatever the search, where nothing is stated", async () => {
      const { save } = await captureOn("/app/#/search?q=shoes");
      expect(save.signals.routePattern).toBe("/app/#/search");
      for (const url of ["/app/#/search?q=boots", "/app/#/search"]) {
        expect(await lookOn(url, general, save)).toBe("Save changes, on its score");
      }
    });

    it("turns down a stated parameter the page's hash doesn't hold", async () => {
      const { save } = await captureOn(
        "/app/#/admin?page=settings/general",
        "/#/admin?page=settings/billing",
      );
      expect(save.signals.routePattern).toBe("/app/#/admin");
    });
  });

  describe("in an app that names its pages in the query", () => {
    // The cost of never keeping the query unasked.
    it("is looked for on every page while nothing states which parameter names the page", async () => {
      const { save, remove } = await captureOn("/admin.php?page=settings/general");
      expect(save.signals.routePattern).toBe("/admin.php");
      expect(await lookOn("/admin.php?page=settings/billing", billing, save)).toBe(
        "Save changes, flagged",
      );
      expect(await lookOn("/admin.php?page=settings/billing", billing, remove)).toBe(
        "Cancel subscription, flagged",
      );
    });

    // The app's developer states it, as the server writes each page's
    // route on its <main> (ODUX-124). The author will be able to at pick
    // time too (M5).
    it("shows on General and on no other page once the developer states the parameter", async () => {
      const { save, remove } = await captureOn(
        "/admin.php?page=settings/general",
        "/admin.php?page=settings/general",
      );
      expect(save.signals.routePattern).toBe("/admin.php?page=settings/general#/*");
      expect(await lookOn("/admin.php?page=settings/general", general, save)).toBe(
        "Save changes, on its score",
      );
      // A sort or a filter the pattern doesn't state changes nothing.
      expect(await lookOn("/admin.php?sort=asc&page=settings%2Fgeneral", general, save)).toBe(
        "Save changes, on its score",
      );
      expect(await lookOn("/admin.php?page=settings/billing", billing, save)).toBe(
        "nothing: no_candidates",
      );
      expect(await lookOn("/admin.php?page=settings/billing", billing, remove)).toBe(
        "nothing: no_candidates",
      );
    });
  });

  // Keeping every word in the query was measured and turned down (decided
  // 15 Nov 2026): a step captured under one filter showed under no other.
  it("shows under any filter, whichever the list was under when it was captured", async () => {
    const { save } = await captureOn("/settings/general?status=open");
    expect(save.signals.routePattern).toBe("/settings/general");
    expect(await lookOn("/settings/general?status=closed", general, save)).toBe(
      "Save changes, on its score",
    );
    expect(await lookOn("/settings/general", general, save)).toBe("Save changes, on its score");
  });
});

// The route a customer's developer states for a page, in data-odux-route,
// where no router states one capture can read: an app a server renders, or
// one on Angular or SvelteKit (route-attribute.ts). Each case is a page as
// such an app writes it, and the pattern a step captured on it stores.
describe("a route the app's developer states", () => {
  /** Mounts the page at the URL and returns the pattern of its element marked data-target. */
  async function patternOn(url: string, html: string): Promise<string | undefined> {
    open(url);
    return routePatternFor(await render(html));
  }
  const save = `<button data-target>Save settings</button>`;

  it("makes a project's slug a parameter, where no router says it is one", async () => {
    const pattern = await patternOn(
      "/projects/acme-website/settings",
      `<main data-odux-route="/projects/:slug/settings">${save}</main>`,
    );
    expect(pattern).toBe("/projects/:slug/settings#/*");
    expect(routeMatches(pattern ?? "", "/projects/globex-portal/settings")).toBe(true);
    expect(routeMatches(pattern ?? "", "/projects/globex-portal/members")).toBe(false);
  });

  it("keeps where the app is served, which a route copied from the app's router leaves out", async () => {
    // A Django app mounted under /portal/, whose template writes the route
    // the URL conf has for the view.
    expect(
      await patternOn(
        "/portal/projects/acme-website/settings",
        `<main data-odux-route="projects/:slug/settings">${save}</main>`,
      ),
    ).toBe("/portal/projects/:slug/settings#/*");
  });

  it("keeps a year the route fixes, where the path alone would call it an id", async () => {
    expect(
      await patternOn(
        "/reports/2024/q3",
        `<main data-odux-route="/reports/2024/:quarter">${save}</main>`,
      ),
    ).toBe("/reports/2024/:quarter#/*");
  });

  // Turned down until ODUX-142 (agreed 17 Nov 2026): a parameter may now sit
  // inside a segment, after a character that is no letter, digit or colon.
  it("takes a route that mixes text into a parameter, and keeps the parameter inside its segment", async () => {
    const pattern = await patternOn(
      "/reports/report-q3",
      `<main data-odux-route="/reports/report-:quarter">${save}</main>`,
    );
    expect(pattern).toBe("/reports/report-:quarter#/*");
    expect(routeMatches(pattern ?? "", "/reports/report-q4")).toBe(true);
    expect(routeMatches(pattern ?? "", "/reports/summary-q4")).toBe(false);
  });

  it("matches whatever is left of the path where the route ends in a star", async () => {
    // A docs site's layout: a step on its search box shows on every page.
    const pattern = await patternOn(
      "/help/docs/guides/install",
      `<div data-odux-route="/docs/*"><input type="search" aria-label="Search the docs" data-target /></div>`,
    );
    expect(pattern).toBe("/help/docs/*");
    expect(routeMatches(pattern ?? "", "/help/docs/api/errors")).toBe(true);
    expect(routeMatches(pattern ?? "", "/help/pricing")).toBe(false);
  });

  describe("that isn't the page's", () => {
    // What turns down a route left behind by another page: in an app that
    // swaps what is inside <body> on a click, as htmx's boosted links do,
    // <body> keeps the attribute the server wrote for the page loaded first.
    it("changes nothing when a segment it fixes isn't the path's own", async () => {
      // Loaded on Members, then a click through to Settings.
      document.body.setAttribute("data-odux-route", "/projects/:slug/members");
      onTestFinished(() => document.body.removeAttribute("data-odux-route"));
      expect(await patternOn("/projects/acme-website/settings", save)).toBe(
        "/projects/acme-website/settings",
      );
    });

    it("changes nothing when it is longer than the path", async () => {
      expect(
        await patternOn(
          "/acme-website/settings",
          `<main data-odux-route="/projects/:slug/settings">${save}</main>`,
        ),
      ).toBe("/acme-website/settings");
    });

    // A route with nothing fixed has nothing of the page's own to be
    // checked by, so one left behind would fit any page with as many
    // segments. Measured in Chromium (ODUX-124): left on <body> by
    // /acme/people, /:team/:page was stored for a step on /admin/settings,
    // which then showed on every team's Save settings, with no flag.
    it("is never a route made only of parameters, which would fit a page it doesn't describe", async () => {
      document.body.setAttribute("data-odux-route", "/:team/:page");
      onTestFinished(() => document.body.removeAttribute("data-odux-route"));
      expect(await patternOn("/admin/settings", save)).toBe("/admin/settings");
    });

    // The cost of that, and what the developer writes instead: the part
    // that names the page, fixed.
    it("so a page states the part that names it: /:team/people, not /:team/:page", async () => {
      expect(
        await patternOn("/acme/people", `<main data-odux-route="/:team/:page">${save}</main>`),
      ).toBe("/acme/people");
      expect(
        await patternOn("/acme/people", `<main data-odux-route="/:team/people">${save}</main>`),
      ).toBe("/:team/people#/*");
    });
  });

  describe("on more than one element", () => {
    // A project's layout states every page under the project, and each
    // page its own.
    const project = (inside: string) => `
      <div data-odux-route="/projects/:slug/*">
        <header><button ${inside === "header" ? "data-target" : ""}>Switch project</button></header>
        <main data-odux-route="/projects/:slug/settings">
          <button ${inside === "page" ? "data-target" : ""}>Save settings</button>
        </main>
      </div>
      <div role="dialog" aria-label="Delete project?">
        <button ${inside === "dialog" ? "data-target" : ""}>Delete</button>
      </div>`;

    it("takes the nearest: the page's for a step on the page", async () => {
      expect(await patternOn("/projects/acme-website/settings", project("page"))).toBe(
        "/projects/:slug/settings#/*",
      );
    });

    it("takes the nearest: the layout's for a step in the layout's header, which every page of the project has", async () => {
      const pattern = await patternOn("/projects/acme-website/settings", project("header"));
      expect(pattern).toBe("/projects/:slug/*");
      expect(routeMatches(pattern ?? "", "/projects/globex-portal/members")).toBe(true);
    });

    // A dialog is drawn at the end of <body>, outside the page's <main>.
    // The layout's route would have the step looked for on every page of
    // the project. Measured (ODUX-124): taking the first on the page that
    // fits showed Save settings on Members' own, with no flag.
    it("takes the narrowest on the page for a step in a dialog, which no element that states a route holds", async () => {
      expect(await patternOn("/projects/acme-website/settings", project("dialog"))).toBe(
        "/projects/:slug/settings#/*",
      );
    });

    it("takes the page's own over one <body> kept from the page before", async () => {
      document.body.setAttribute("data-odux-route", "/projects/:slug/*");
      onTestFinished(() => document.body.removeAttribute("data-odux-route"));
      expect(
        await patternOn(
          "/projects/acme-website/settings",
          `<main data-odux-route="/projects/:slug/settings">${save}</main>`,
        ),
      ).toBe("/projects/:slug/settings#/*");
    });
  });

  describe("in an app that names its pages in the query", () => {
    it("states the parameter that names the page, whatever else the query holds", async () => {
      expect(
        await patternOn(
          "/admin.php?sort=asc&page=settings%2Fgeneral",
          `<main data-odux-route="/admin.php?page=settings/general">${save}</main>`,
        ),
      ).toBe("/admin.php?page=settings/general#/*");
    });

    it("changes nothing when the page's query holds another value, or no such parameter", async () => {
      const general = `<main data-odux-route="/admin.php?page=settings/general">${save}</main>`;
      expect(await patternOn("/admin.php?page=settings/billing", general)).toBe("/admin.php");
      expect(await patternOn("/admin.php", general)).toBe("/admin.php");
    });

    it("states a parameter alone, on a page whose path it leaves as it is", async () => {
      expect(
        await patternOn(
          "/accounts/8f3a9c2b/dashboard?view=billing",
          `<main data-odux-route="?view=billing">${save}</main>`,
        ),
      ).toBe("/accounts/:id(id)/dashboard?view=billing");
    });
  });

  describe("in an app that routes in the hash", () => {
    it("fits a route that states no hash to the hash's route, as a router's template is", async () => {
      expect(
        await patternOn(
          "/app/#/projects/acme-website/settings",
          `<main data-odux-route="/projects/:slug/settings">${save}</main>`,
        ),
      ).toBe("/app/#/projects/:slug/settings");
    });

    it("fits a route written as the URL writes it, path then hash", async () => {
      expect(
        await patternOn(
          "/tenants/acme/#/settings/billing",
          `<main data-odux-route="/tenants/:tenant/#/settings/billing">${save}</main>`,
        ),
      ).toBe("/tenants/:tenant/#/settings/billing");
    });

    it("changes nothing when the hash's route isn't the one stated", async () => {
      expect(
        await patternOn(
          "/app/#/settings/general",
          `<main data-odux-route="/app/#/settings/billing">${save}</main>`,
        ),
      ).toBe("/app/#/settings/general");
    });
  });

  // Gmail's #settings/general, Backbone's #search/kiwis. Such a hash reads
  // like a link to a section, so only a route that states a hash makes it
  // one (ODUX-127).
  describe("in an app that routes in a hash with no slash", () => {
    it("states the hash's route, which the pattern keeps as the page writes it", async () => {
      const pattern = await patternOn(
        "/mail/#settings/general",
        `<main data-odux-route="/#settings/general">${save}</main>`,
      );
      expect(pattern).toBe("/mail/#settings/general");
      expect(routeMatches(pattern ?? "", "/mail/#settings/general")).toBe(true);
      expect(routeMatches(pattern ?? "", "/mail/#settings/billing")).toBe(false);
    });

    it("makes a record in the hash a parameter, and matches what is left under a star", async () => {
      expect(
        await patternOn(
          "/mail/#inbox/FMfcgzQXJZxKbTnvRl",
          `<main data-odux-route="/#inbox/:thread">${save}</main>`,
        ),
      ).toBe("/mail/#inbox/:thread");
      // Larkspur's launchpad (a codename): the app, then what the app routes to.
      const pattern = await patternOn(
        "/launchpad#PurchaseOrder-manage&/PurchaseOrders('4500000001')",
        `<div data-odux-route="/#PurchaseOrder-manage&/*">${save}</div>`,
      );
      expect(pattern).toBe("/launchpad#PurchaseOrder-manage&/*");
      expect(routeMatches(pattern ?? "", "/launchpad#PurchaseOrder-manage&/Suppliers")).toBe(true);
      expect(routeMatches(pattern ?? "", "/launchpad#Shell-home")).toBe(false);
    });

    // Larkspur's launchpad routes to a purchase order at
    // #PurchaseOrder-manage&/PurchaseOrders('4500000001'): the record's key
    // sits inside a segment (ODUX-142). Measured on the real launchpad, a
    // route stated as /#PurchaseOrder-manage&/:record showed a record's
    // steps on the app's supplier page, one level down too.
    it("keeps a record's key inside a segment a parameter, as the launchpad writes a purchase order", async () => {
      const pattern = await patternOn(
        "/launchpad#PurchaseOrder-manage&/PurchaseOrders('4500000001')",
        `<main data-odux-route="/#PurchaseOrder-manage&/PurchaseOrders(:key)">${save}</main>`,
      );
      expect(pattern).toBe("/launchpad#PurchaseOrder-manage&/PurchaseOrders(:key)");
      const looks = {
        "another purchase order": "/launchpad#PurchaseOrder-manage&/PurchaseOrders('4500000002')",
        "another, in the app opened with a parameter":
          "/launchpad#PurchaseOrder-manage?plant=1000&/PurchaseOrders('4500000002')",
        "a supplier, one level down too": "/launchpad#PurchaseOrder-manage&/Suppliers('S1')",
        "the app's list": "/launchpad#PurchaseOrder-manage",
        "the app's list, routed to by its back button": "/launchpad#PurchaseOrder-manage&/",
        "a sales order in another app": "/launchpad#SalesOrder-manage&/SalesOrders('7100000001')",
        "the launchpad's home": "/launchpad#Shell-home",
      };
      const matched = Object.entries(looks).map(([look, url]) => {
        open(url);
        return [look, routeMatches(pattern ?? "", routeOf(document) ?? "")];
      });
      expect(Object.fromEntries(matched)).toEqual({
        "another purchase order": true,
        "another, in the app opened with a parameter": true,
        "a supplier, one level down too": false,
        "the app's list": false,
        "the app's list, routed to by its back button": false,
        "a sales order in another app": false,
        "the launchpad's home": false,
      });
    });

    it("states the app's list, which shows on it however the launchpad wrote it, and on no record", async () => {
      const pattern = await patternOn(
        "/launchpad#PurchaseOrder-manage&/",
        `<main data-odux-route="/#PurchaseOrder-manage">${save}</main>`,
      );
      expect(pattern).toBe("/launchpad#PurchaseOrder-manage");
      for (const [url, matches] of [
        ["/launchpad#PurchaseOrder-manage", true],
        ["/launchpad#PurchaseOrder-manage&/?state=AS12", true],
        ["/launchpad#PurchaseOrder-manage?plant=1000&/PurchaseOrders('4500000002')", false],
      ] as const) {
        open(url);
        expect(routeMatches(pattern ?? "", routeOf(document) ?? ""), url).toBe(matches);
      }
    });

    // The pattern keeps the text around a parameter as the developer wrote
    // it, and is matched as the URL writes it, so it must be the page's own,
    // or the step would show nowhere, not even where it was captured.
    it("keeps text around a parameter only where it is the page's own, case included", async () => {
      expect(
        await patternOn(
          "/launchpad#PurchaseOrder-manage&/PurchaseOrders('4500000001')",
          `<main data-odux-route="/#PurchaseOrder-manage&/purchaseorders(:key)">${save}</main>`,
        ),
      ).toBe("/launchpad");
    });

    it("fits a route written with a slash after the #, and one written without to a hash that has it", async () => {
      expect(
        await patternOn(
          "/mail/#settings/general",
          `<main data-odux-route="/#/settings/general">${save}</main>`,
        ),
      ).toBe("/mail/#settings/general");
      expect(
        await patternOn(
          "/app/#/settings/general",
          `<main data-odux-route="/#settings/general">${save}</main>`,
        ),
      ).toBe("/app/#/settings/general");
    });

    it("changes nothing when the hash isn't the one stated, or the page has none", async () => {
      const general = `<main data-odux-route="/#settings/general">${save}</main>`;
      expect(await patternOn("/mail/#settings/billing", general)).toBe("/mail/");
      expect(await patternOn("/mail/", general)).toBe("/mail/");
    });

    // A route that states no hash is the path's, or the route's after #/.
    // Fitted to a hash with no slash, /install would make a route of a link
    // to the page's own Install section.
    it("never fits a route that states no hash to a hash with no slash", async () => {
      expect(
        await patternOn("/install#install", `<main data-odux-route="/install">${save}</main>`),
      ).toBe("/install#/*");
    });
  });

  describe("on a page that opens an overlay under a hash that reads like a route", () => {
    it("says that the hash names no page, by stating the page's path", async () => {
      const pattern = await patternOn(
        "/gallery",
        `<main data-odux-route="/gallery">${save}</main>`,
      );
      expect(pattern).toBe("/gallery#/*");
      expect(routeMatches(pattern ?? "", "/gallery#/photo/3")).toBe(true);
      expect(routeMatches(pattern ?? "", "/gallery/albums")).toBe(false);
    });

    it("says so outright with #/*, whatever the hash holds at capture", async () => {
      const gallery = `<main data-odux-route="/gallery#/*">${save}</main>`;
      expect(await patternOn("/gallery", gallery)).toBe("/gallery#/*");
      expect(await patternOn("/gallery#/photo/3", gallery)).toBe("/gallery#/*");
    });

    it("says nothing of the hash where it states only a query parameter, or ends in a star", async () => {
      expect(
        await patternOn(
          "/admin.php?page=gallery",
          `<main data-odux-route="?page=gallery">${save}</main>`,
        ),
      ).toBe("/admin.php?page=gallery");
      expect(
        await patternOn("/gallery/albums", `<div data-odux-route="/gallery/*">${save}</div>`),
      ).toBe("/gallery/*");
    });
  });

  it("is read through a shadow root, and out of an iframe that has no URL of its own", async () => {
    expect(
      await patternOn(
        "/projects/acme-website/settings",
        `<main data-odux-route="/projects/:slug/settings">
          <settings-form><template shadowrootmode="open">${save}</template></settings-form>
        </main>`,
      ),
    ).toBe("/projects/:slug/settings#/*");
    expect(
      await patternOn(
        "/projects/acme-website/settings",
        `<main data-odux-route="/projects/:slug/settings">
          <iframe srcdoc="<button data-target>Send</button>"></iframe>
        </main>`,
      ),
    ).toBe("/projects/:slug/settings#/*");
  });

  it("is taken over a router's template for a step inside the element it is on, and not for one outside", async () => {
    // A page Next.js's pages router renders, whose layout states that its
    // header is on every page of the project. A step on the page itself
    // keeps the router's template, which is the page's own.
    open("/projects/acme-website/settings");
    await mount(
      `<script id="__NEXT_DATA__" type="application/json">{"page":"/projects/[slug]/settings","query":{"slug":"acme-website"}}</script>`,
    );
    const header = await render(
      `<header data-odux-route="/projects/:slug/*"><button data-target>Switch project</button></header>`,
    );
    expect(routePatternFor(header)).toBe("/projects/:slug/*");
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });
});

// A project's page beside a New project form, which the app serves at
// /projects/new, a route the step's pattern matches. Where no router says
// which template served the page, the step was looked for on the form, and
// showed on its Save, on its score and with no flag (ODUX-149).
describe("a fixed route beside a record's, where nothing lists the routes", () => {
  const project = (stated?: string) => {
    const form = `<form aria-label="Project"><label>Project name <input /></label><button class="btn btn-primary">Save</button></form>`;
    return stated === undefined ? form : `<main data-odux-route="${stated}">${form}</main>`;
  };
  const newProject = (stated?: string) => {
    const form = `<form aria-label="New project"><label>Project name <input /></label><button class="btn btn-primary">Save</button></form>`;
    return stated === undefined ? form : `<main data-odux-route="${stated}">${form}</main>`;
  };

  /** Captures the Save on the page at the URL. */
  async function captureOn(url: string, html: string): Promise<Fingerprint> {
    open(url);
    const page = await mount(html);
    const button = page.querySelector("button");
    if (!button) throw new Error("The page has a Save");
    const step = captureFingerprint(button);
    page.remove();
    return step;
  }

  /** What looking for the step comes to on the page at the URL. */
  async function lookOn(url: string, html: string, step: Fingerprint): Promise<string> {
    history.replaceState(null, "", url);
    const page = await mount(html);
    const outcome = resolve(step, domCandidateProvider(document));
    const form =
      outcome.status === "abstained" ? undefined : outcome.match.candidate.handle.closest("form");
    page.remove();
    if (outcome.status === "abstained") return `nothing: ${outcome.reason}`;
    return `${form?.getAttribute("aria-label") ?? "?"}'s Save, ${outcome.followed ? "flagged" : "on its score"}`;
  }

  describe("where the developer states each page's route", () => {
    it("shows nothing on the form, which states its own, and shows on another project's page", async () => {
      const step = await captureOn("/projects/acme-website", project("/projects/:slug"));
      expect(step.signals).toMatchObject({
        routePattern: "/projects/:slug#/*",
        statedRoute: "/projects/:slug",
      });
      expect(await lookOn("/projects/new", newProject("/projects/new"), step)).toBe(
        "nothing: no_candidates",
      );
      expect(await lookOn("/projects/globex-portal", project("/projects/:slug"), step)).toBe(
        "Project's Save, on its score",
      );
    });

    // A page that states nothing can't be told from the step's by its
    // route, as before. The form's name tells it, so its Save shows
    // flagged, not on its score (ODUX-67).
    it("still looks on a page that states nothing", async () => {
      const step = await captureOn("/projects/acme-website", project("/projects/:slug"));
      expect(await lookOn("/projects/new", newProject(), step)).toBe("New project's Save, flagged");
    });

    it("stores no stated route where the pattern wasn't made from one", async () => {
      const step = await captureOn("/projects/acme-website", project());
      expect(step.signals.statedRoute).toBeUndefined();
    });
  });

  describe("where the path names a record by its id", () => {
    it("shows nothing on the form, whose segment reads as a word, and shows on another record", async () => {
      const step = await captureOn("/projects/8f3a9c2b", project());
      expect(step.signals.routePattern).toBe("/projects/:id(id)");
      expect(await lookOn("/projects/new", newProject(), step)).toBe("nothing: no_candidates");
      expect(await lookOn("/projects/import", newProject(), step)).toBe("nothing: no_candidates");
      expect(await lookOn("/projects/9c1d2e3f", project(), step)).toBe(
        "Project's Save, on its score",
      );
      expect(await lookOn("/projects/4711", project(), step)).toBe("Project's Save, on its score");
    });

    // The cost: a record whose id reads like a word.
    it("shows nothing on a record named by a word", async () => {
      const step = await captureOn("/projects/8f3a9c2b", project());
      expect(await lookOn("/projects/apollo", project(), step)).toBe("nothing: no_candidates");
    });
  });
});

// The home page of an app routed by path, where its template, `/`, says
// nothing of the path. A step there showed nothing while an overlay was
// open under /#/photo/3, where a selector finds it (ODUX-141).
describe("the home page of an app that routes by path", () => {
  const save = `<button data-target>Save settings</button>`;

  it("ends the pattern #/* where the developer states /#/*", async () => {
    open("/");
    expect(routePatternFor(await render(`<main data-odux-route="/#/*">${save}</main>`))).toBe(
      "/#/*",
    );
  });

  // Left on <body> by the home page, it says nothing of any other page.
  it("turns /#/* down on any other page, and on the home page while the hash holds a route", async () => {
    for (const url of ["/projects/acme-website", "/#/settings/billing"]) {
      open(url);
      const pattern = routePatternFor(await render(`<main data-odux-route="/#/*">${save}</main>`));
      expect(pattern, url).not.toContain("*");
    }
  });
});

// What a flow's route rule asks before the flow starts: is this page one the
// rule names. A rule's pattern is an author's, written in the syntax of a
// step's own, and is held against the page as a step's is.
describe("a page held against a route rule's pattern", () => {
  it.each([
    {
      case: "a path: the invoices, and no other page",
      pattern: "/invoices",
      on: ["/invoices", "/invoices/", "/invoices?status=open", "/invoices#totals"],
      off: ["/", "/customers", "/invoices/new", "/Invoices"],
    },
    {
      case: "every page under the settings",
      pattern: "/settings/*",
      on: ["/settings", "/settings/team", "/settings/billing/invoices"],
      off: ["/", "/invoices", "/account/settings"],
    },
    {
      case: "any one project's settings",
      pattern: "/projects/:id/settings",
      on: ["/projects/8f3a9c2b/settings", "/projects/acme-website/settings"],
      off: ["/projects/settings", "/projects/8f3a9c2b", "/projects/8f3a9c2b/members"],
    },
    {
      // A WordPress admin names its pages in the query.
      case: "a page a query parameter names, whatever else the query holds",
      pattern: "/admin.php?page=billing",
      on: ["/admin.php?page=billing", "/admin.php?sort=asc&page=billing"],
      off: ["/admin.php", "/admin.php?page=general", "/index.php?page=billing"],
    },
    {
      // Vue Router's hash mode: one path for every page of the app.
      case: "a page of an app that routes in the hash",
      pattern: "/app/#/settings/billing",
      on: ["/app/#/settings/billing", "/app#/settings/billing", "/app/#/settings/billing?tab=2"],
      off: ["/app/", "/app/#/settings/general", "/app/#settings/billing"],
    },
  ])("$case", ({ pattern, on, off }) => {
    for (const url of on) {
      open(url);
      expect(pageOnRoute(document, pattern), url).toBe(true);
    }
    for (const url of off) {
      open(url);
      expect(pageOnRoute(document, pattern), url).toBe(false);
    }
  });

  it("is on no route for a document with no address, as one a parser made", () => {
    const parsed = new DOMParser().parseFromString("<p>A page.</p>", "text/html");
    expect(pageOnRoute(parsed, "/*")).toBe(false);
    expect(pageOnRoute(parsed, "*")).toBe(false);
  });
});
