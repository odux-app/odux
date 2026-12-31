import { createBrowserHistory, createRouter as createRemixRouter } from "@remix-run/router";
import {
  createRootRoute,
  createRoute,
  createRouter as createTanStackRouter,
} from "@tanstack/react-router";
import { resolve } from "@odux/engine-core";
import { createContext, createElement, type ReactNode } from "react";
import {
  BrowserRouter,
  createBrowserRouter,
  createHashRouter,
  HashRouter,
  Link,
  Outlet,
  Route,
  RouterProvider,
  Routes,
} from "react-router";
import * as reactRouter5 from "react-router5";
import * as reactRouter6 from "react-router6";
import { describe, expect, it, onTestFinished } from "vitest";
import { createApp, createSSRApp, h } from "vue";
import { createRouter, createWebHashHistory, createWebHistory, RouterView } from "vue-router";
import vueRouter3 from "vue-router3";
import vue2 from "vue2";
import { renderReact } from "../../test/anchoring.ts";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { fitTemplate, servedTemplate } from "./route-template.ts";
import { routeOf, routePatternFor } from "./route.ts";

// Each router here is the real one, run in the page as an app runs it, so a
// release that moves what route-template.ts reads fails a test. Next.js
// can't run without its build, so its tests hold what a build of Next.js
// wrote into each page, kept on its router and kept in history.state,
// copied whole: 16.4.6 for the pages router, and 14.2.35, 15.5.29 and
// 16.4.6 for the app router.
//
// A pattern that ends #/* is of a page its router routes by path, captured
// with no route in the hash: whatever the hash routes to later names no
// page, as a photo opened in an overlay at /gallery#/photo/3 (ODUX-127).

// Vue 2 and Vue Router 3 are installed beside Vue 3 under other names. Their
// types take "vue" for Vue 3 here and don't describe their default exports
// to this module setting, so the test declares as much of each as it uses.
type Create = (tag: string, text?: string) => unknown;
interface Vue2App {
  $mount(element: Element): void;
  $destroy(): void;
  readonly $router: { push(path: string): Promise<unknown> };
}
const Vue2 = vue2 as unknown as {
  use(plugin: unknown): void;
  new (options: { router: unknown; render: (create: Create) => unknown }): Vue2App;
};
const VueRouter3 = vueRouter3 as unknown as new (options: {
  mode: "history";
  routes: { path: string; component: { render: (create: Create) => unknown } }[];
}) => unknown;

/**
 * Puts the test page at the path, and back where it was when the test ends,
 * with what a router keeps in history.state if any is given.
 */
function open(path: string, state: unknown = null): void {
  const before = location.pathname + location.search + location.hash;
  history.replaceState(state, "", path);
  onTestFinished(() => history.replaceState(null, "", before));
}

/** Sets a property of the window, as a framework's script does, until the test ends. */
function onWindow(name: string, value: unknown): void {
  Reflect.set(window, name, value);
  onTestFinished(() => void Reflect.deleteProperty(window, name));
}

describe("Next.js's pages router", () => {
  const script = (data: string) =>
    mount(`<script id="__NEXT_DATA__" type="application/json">${data}</script>`);
  // pages/projects/[slug]/settings.js, rendered on the server.
  const settings = `{"props":{"pageProps":{},"__N_SSP":true},"page":"/projects/[slug]/settings","query":{"slug":"acme-website"},"buildId":"ihVjwM7dQRujReTG1taAc","isFallback":false,"isExperimentalCompile":false,"gssp":true,"scriptLoader":[]}`;
  // pages/[team]/[page].js, which fetches nothing, so Next.js exports it as
  // one static file for every team and writes no values into it.
  const teamPage = `{"props":{"pageProps":{}},"page":"/[team]/[page]","query":{},"buildId":"ihVjwM7dQRujReTG1taAc","nextExport":true,"autoExport":true,"isFallback":false,"scriptLoader":[]}`;

  it("makes a project's slug a parameter, from the script the server wrote", async () => {
    open("/projects/acme-website/settings");
    await script(settings);
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("keeps the base path and the locale the app is served under, which the template leaves out", async () => {
    // next.config.js: basePath "/app", i18n locales en and fr.
    open("/app/fr/projects/acme-website/settings");
    await script(
      `{"props":{"pageProps":{},"__N_SSP":true},"page":"/projects/[slug]/settings","query":{"slug":"acme-website"},"buildId":"-Xmy9xMCQUpzj08v2DO96","assetPrefix":"/app","isFallback":false,"isExperimentalCompile":false,"gssp":true,"locale":"fr","locales":["en","fr"],"defaultLocale":"en","scriptLoader":[]}`,
    );
    expect(routePatternFor(document.body)).toBe("/app/fr/projects/:slug/settings#/*");
  });

  it("takes nothing from the script after a click through to another page, which it no longer describes", async () => {
    // Loaded on acme-website's settings, then a click on the Admin link.
    // Next.js never rewrites the script.
    open("/admin/settings");
    await script(settings);
    expect(routePatternFor(document.body)).toBe("/admin/settings");
  });

  it("takes nothing from an exported page's script, whose two parameters would fit any two segments", async () => {
    // Loaded on /acme/people, then a click through to the admin's settings.
    // Were /[team]/[page] taken from the script, a step on the admin page
    // would be looked for on every team's every page.
    open("/admin/settings");
    await script(teamPage);
    expect(routePatternFor(document.body)).toBe("/admin/settings");
    history.replaceState(null, "", "/acme/people");
    expect(routePatternFor(document.body)).toBe("/acme/people");
  });

  it("reads the router where the page's objects can be seen, which is right after every click", async () => {
    // The same exported page, once Next.js has hydrated it: the router
    // holds the values the script lacks.
    open("/acme/people");
    await script(teamPage);
    onWindow("next", {
      version: "16.4.6",
      router: {
        pathname: "/[team]/[page]",
        route: "/[team]/[page]",
        query: { team: "acme", page: "people" },
        asPath: "/acme/people",
        basePath: "",
        isReady: true,
      },
    });
    expect(routePatternFor(document.body)).toBe("/:team/:page#/*");
  });

  it("leaves the segments of a catch-all route as they are, since it says nothing of any one", async () => {
    // pages/docs/[...path].js. A step on the install guide stays on it.
    open("/docs/guides/install");
    await script(
      `{"props":{"pageProps":{},"__N_SSP":true},"page":"/docs/[...path]","query":{"path":["guides","install"]},"buildId":"ihVjwM7dQRujReTG1taAc","isFallback":false,"isExperimentalCompile":false,"gssp":true,"scriptLoader":[]}`,
    );
    expect(routePatternFor(document.body)).toBe("/docs/guides/install#/*");
  });

  it("still makes an id inside a catch-all route a parameter", () => {
    open("/files/acme-website/8f3a9c2b/edit");
    onWindow("next", {
      router: {
        pathname: "/files/[project]/[...path]",
        query: { project: "acme-website", path: ["8f3a9c2b", "edit"] },
      },
    });
    expect(routePatternFor(document.body)).toBe("/files/:project/:id(id)/edit#/*");
  });

  it("keeps a year the route fixes, where the path alone would call it an id", () => {
    // pages/reports/2024/[quarter].js
    open("/reports/2024/q3");
    onWindow("next", {
      router: { pathname: "/reports/2024/[quarter]", query: { quarter: "q3" } },
    });
    expect(routePatternFor(document.body)).toBe("/reports/2024/:quarter#/*");
  });
});

describe("React Router in framework mode, and Remix", () => {
  // Framework mode's HydratedRouter makes this same router from the build's
  // routes and sets it on the window (lib/dom-export/hydrated-router.js).
  const routes = [
    {
      path: "/",
      children: [
        { index: true },
        {
          path: "projects/:slug",
          children: [{ path: "settings" }, { path: "files/*" }],
        },
        { path: ":lang?/pricing" },
        { path: "/teams/:team/members/:member" },
      ],
    },
  ];

  function reactRouter(path: string, basename?: string): void {
    open(path);
    const router = createBrowserRouter(routes, basename === undefined ? {} : { basename });
    onTestFinished(() => router.dispose());
    onWindow("__reactRouterDataRouter", router);
  }

  it("joins a nested route's template from the layout's path and the page's", () => {
    reactRouter("/projects/acme-website/settings");
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("keeps the basename the app is served under", () => {
    reactRouter("/app/projects/acme-website/settings", "/app");
    expect(routePatternFor(document.body)).toBe("/app/projects/:slug/settings#/*");
  });

  it("leaves what a splat matched as it is", () => {
    reactRouter("/projects/acme-website/files/src/app.ts");
    expect(routePatternFor(document.body)).toBe("/projects/:slug/files/src/app.ts#/*");
  });

  it("makes an optional segment a parameter when the path has it, and fits without it", () => {
    reactRouter("/fr/pricing");
    expect(routePatternFor(document.body)).toBe("/:lang/pricing#/*");
    history.replaceState(null, "", "/pricing");
    const router = createBrowserRouter(routes);
    onTestFinished(() => router.dispose());
    Reflect.set(window, "__reactRouterDataRouter", router);
    expect(routePatternFor(document.body)).toBe("/pricing#/*");
  });

  it("fits a value the path writes encoded, and a child route with a path from the root", () => {
    reactRouter("/teams/core/members/jane%20doe");
    expect(routePatternFor(document.body)).toBe("/teams/:team/members/:member#/*");
  });

  // The router still matches its root route, `/`, which shows the error,
  // and says it routes by the path, so the hash names no page (homeFit in
  // route.ts).
  it("falls back to the path on a page no route matches", () => {
    reactRouter("/invoices/1234/missing");
    expect(routePatternFor(document.body)).toBe("/invoices/:id(id)/missing#/*");
  });

  it("reads Remix 2's router the same way, from the name Remix gives it", () => {
    open("/projects/acme-website/settings");
    const router = createRemixRouter({
      routes: [
        { id: "root", path: "/", children: [{ id: "settings", path: "projects/:slug/settings" }] },
      ],
      history: createBrowserHistory(),
    }).initialize();
    onTestFinished(() => router.dispose());
    onWindow("__remixRouter", router);
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });
});

describe("Next.js's app router", () => {
  // What each version left in history.state on the page named, as
  // JSON.stringify(history.state) printed it in a production build.
  const kept = (json: string): unknown => JSON.parse(json);
  // app/projects/[slug]/settings/page.js, loaded at acme-website's.
  const settings15 = kept(
    `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["projects",{"children":[["slug","acme-website","d"],{"children":["settings",{"children":["__PAGE__",{},"/projects/acme-website/settings","refresh"]}]}]}]},null,null,true]}`,
  );
  const settings16 = kept(
    `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":["projects",{"children":[["slug","acme-website","d",[]],{"children":["settings",{"children":["__PAGE__",{},null,null,0,""]},null,null,0]},null,null,0]},null,null,0]},null,null,16],"renderedSearch":""}}`,
  );

  it("makes a project's slug a parameter, from the tree Next.js 14.2 and 15.5 keep", () => {
    // The two versions wrote the same for this page, character for character.
    open("/projects/acme-website/settings", settings15);
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("reads the tree as Next.js 16.4 wraps it", () => {
    open("/projects/acme-website/settings", settings16);
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("reads the tree Next.js rewrites after a click on a link, which is the new page's", () => {
    // Next.js 15.5, loaded on acme-website's settings, after a click on
    // the link to globex-portal's. The entries it adds change nothing.
    open(
      "/projects/globex-portal/settings",
      kept(
        `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["projects",{"children":[["slug","globex-portal","d"],{"children":["settings",{"children":["__PAGE__",{},"/projects/globex-portal/settings","refresh"]}]},null,null,true]},null,null]},null,null,true]}`,
      ),
    );
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("keeps the base path the app is served under, which the tree leaves out", () => {
    open("/app/projects/acme-website/settings", settings16);
    expect(routePatternFor(document.body)).toBe("/app/projects/:slug/settings#/*");
  });

  it("takes nothing from a tree that describes another page", () => {
    // Next.js rewrites the tree on every navigation it makes. One that
    // something else left behind is turned down by its values.
    open("/admin/settings", settings16);
    expect(routePatternFor(document.body)).toBe("/admin/settings");
  });

  it("fits a value the URL writes encoded, which the tree keeps as written", () => {
    // app/[team]/[page]/page.js at /acme/jane%20doe, on Next.js 16.4, which
    // also lists the fixed segments beside each parameter.
    open(
      "/acme/jane%20doe",
      kept(
        `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":[["team","acme","d",["admin","docs","pricing","projects","shop"]],{"children":[["page","jane%20doe","d",[]],{"children":["__PAGE__",{},null,null,0,""]},null,null,0]},null,null,0]},null,null,16],"renderedSearch":""}}`,
      ),
    );
    expect(routePatternFor(document.body)).toBe("/:team/:page#/*");
  });

  it("leaves out a route group, which the tree has and the URL doesn't", () => {
    // app/(marketing)/reports/[year]/page.js would be /reports/:year. The
    // build this was copied from had app/(marketing)/pricing/page.js.
    open(
      "/pricing",
      kept(
        `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["(marketing)",{"children":["pricing",{"children":["__PAGE__",{},"/pricing","refresh"]}]}]},null,null,true]}`,
      ),
    );
    expect(routePatternFor(document.body)).toBe("/pricing#/*");
  });

  it("leaves the segments of a catch-all route as they are, since it says nothing of any one", () => {
    // app/docs/[...path]/page.js. The tree joins what it matched with slashes.
    open(
      "/docs/guides/install",
      kept(
        `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["docs",{"children":[["path","guides/install","c"],{"children":["__PAGE__",{},"/docs/guides/install","refresh"]}]}]},null,null,true]}`,
      ),
    );
    expect(routePatternFor(document.body)).toBe("/docs/guides/install#/*");
  });

  it("fits an optional catch-all route, with segments and with none", () => {
    // app/shop/[[...filters]]/page.js, on Next.js 16.4.
    open(
      "/shop/shoes/1234",
      kept(
        `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":["shop",{"children":[["filters","shoes/1234","oc",[]],{"children":["__PAGE__",{},null,null,0,""]},null,null,0]},null,null,0]},null,null,16],"renderedSearch":""}}`,
      ),
    );
    expect(routePatternFor(document.body)).toBe("/shop/shoes/:id(id)#/*");
    history.replaceState(
      kept(
        `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":["shop",{"children":[["filters","","oc",[]],{"children":["__PAGE__",{},null,null,0,""]},null,null,0]},null,null,0]},null,null,16],"renderedSearch":""}}`,
      ),
      "",
      "/shop",
    );
    expect(routePatternFor(document.body)).toBe("/shop#/*");
  });

  it("is nothing when history.state holds something else", () => {
    open("/projects/acme-website/settings", { __PRIVATE_NEXTJS_INTERNALS_TREE: [["slug"]] });
    expect(routePatternFor(document.body)).toBe("/projects/acme-website/settings");
  });
});

// How most apps use React Router: nothing is set on the window, and the
// route is in the context React keeps for the router's components.
describe("React Router outside framework mode", () => {
  const page = createElement("button", null, "Save settings");
  const layout = createElement("div", null, createElement(Outlet));

  it("reads a nested route from a <BrowserRouter> and its <Routes>", async () => {
    open("/projects/acme-website/settings");
    await renderReact(
      createElement(
        BrowserRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(
            Route,
            { path: "/", element: layout },
            createElement(
              Route,
              { path: "projects/:slug", element: layout },
              createElement(Route, { path: "settings", element: page }),
            ),
          ),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("reads the page a click on a link leads to, which the router sets nowhere but in its context", async () => {
    open("/projects/acme-website/settings");
    const link = createElement(Link, { to: "/teams/core/members/jane%20doe" }, "Jane");
    const { container } = await renderReact(
      createElement(
        BrowserRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: "projects/:slug/settings", element: link }),
          createElement(Route, { path: "teams/:team/members/:member", element: page }),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
    container.querySelector("a")?.click();
    await expect.poll(() => routePatternFor(document.body)).toBe("/teams/:team/members/:member#/*");
  });

  it("reads a router made with createBrowserRouter once <RouterProvider> renders it", async () => {
    open("/projects/acme-website/settings");
    const router = createBrowserRouter([
      {
        path: "/",
        element: layout,
        children: [
          {
            path: "projects/:slug",
            element: layout,
            children: [{ path: "settings", element: page }],
          },
          { path: "admin/settings", element: page },
          { path: "files/*", element: page },
        ],
      },
    ]);
    onTestFinished(() => router.dispose());
    await renderReact(createElement(RouterProvider, { router }));
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
    await router.navigate("/admin/settings");
    await expect.poll(() => routePatternFor(document.body)).toBe("/admin/settings");
    await router.navigate("/files/src/1234");
    await expect.poll(() => routePatternFor(document.body)).toBe("/files/src/:id(id)#/*");
  });

  it("joins routes declared inside a route's own component, whose parent ends in a splat", async () => {
    // <Route path="projects/*"> renders a component with its own <Routes>.
    open("/projects/acme-website/settings");
    const projects = createElement(
      Routes,
      null,
      createElement(Route, { path: ":slug/settings", element: page }),
    );
    await renderReact(
      createElement(
        BrowserRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: "projects/*", element: projects }),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("fits the template to the hash's route under a <HashRouter>", async () => {
    open("/app/#/projects/acme-website/settings");
    await renderReact(
      createElement(
        HashRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: "projects/:slug/settings", element: page }),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/app/#/projects/:slug/settings");
  });

  it("reads React Router 6, which keeps its matches the same way", async () => {
    open("/projects/acme-website/settings");
    const {
      BrowserRouter: Router6,
      Routes: Routes6,
      Route: Route6,
      Outlet: Outlet6,
    } = reactRouter6;
    await renderReact(
      createElement(
        Router6,
        null,
        createElement(
          Routes6,
          null,
          createElement(
            Route6,
            { path: "projects/:slug", element: createElement(Outlet6) },
            createElement(Route6, { path: "settings", element: page }),
          ),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("reads React Router 5, where each <Route> has its own match with the whole path", async () => {
    open("/projects/acme-website/settings");
    const { BrowserRouter: Router5, Switch, Route: Route5 } = reactRouter5;
    // Version 5 nests by rendering a <Route> inside a route's component.
    const project = ({ match }: { match: { path: string } }): ReactNode =>
      createElement(Route5, { path: `${match.path}/settings`, render: () => page });
    await renderReact(
      createElement(
        Router5,
        null,
        createElement(
          Switch,
          null,
          createElement(Route5, { path: "/projects/:slug", render: project }),
          createElement(Route5, { path: "/:team/:page", render: () => page }),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("isn't misled by another library's context that holds a longer list called matches", async () => {
    // A search box that keeps its results in a context, beside the router.
    open("/projects/acme-website/settings");
    const Search = createContext<unknown>(null);
    await renderReact(
      createElement(
        Search.Provider,
        { value: { matches: ["acme", "acme-website", "acme-portal", "acme-blog"] } },
        createElement(
          BrowserRouter,
          null,
          createElement(
            Routes,
            null,
            createElement(Route, { path: "projects/:slug/settings", element: page }),
          ),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("falls back to the path on a page no route matches", async () => {
    open("/invoices/1234/missing");
    await renderReact(
      createElement(
        BrowserRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: "projects/:slug/settings", element: page }),
        ),
      ),
    );
    expect(routePatternFor(document.body)).toBe("/invoices/:id(id)/missing");
  });
});

describe("TanStack Router", () => {
  /** The router as an app makes it, loaded at the path. Making it sets it on the window. */
  async function tanstack(path: string, basepath?: string) {
    open(path);
    const root = createRootRoute();
    const project = createRoute({ getParentRoute: () => root, path: "projects/$slug" });
    const router = createTanStackRouter({
      ...(basepath !== undefined && { basepath }),
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: "/" }),
        project.addChildren([createRoute({ getParentRoute: () => project, path: "settings" })]),
        createRoute({ getParentRoute: () => root, path: "files/$" }),
        createRoute({ getParentRoute: () => root, path: "{-$lang}/pricing" }),
        createRoute({ getParentRoute: () => root, path: "reports/report-{$year}" }),
      ]),
    });
    onTestFinished(() => void Reflect.deleteProperty(window, "__TSR_ROUTER__"));
    await router.load();
    return router;
  }

  it("reads a nested route's whole template from the router on the window", async () => {
    await tanstack("/projects/acme-website/settings");
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("reads the page a navigation leads to", async () => {
    const router = await tanstack("/projects/acme-website/settings");
    router.history.push("/projects/globex-portal/settings");
    await router.load();
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
    // The home page: its template, `/`, says nothing of the path, and the
    // router's history says it routes by the path (ODUX-141).
    router.history.push("/");
    await router.load();
    expect(routePatternFor(document.body)).toBe("/#/*");
  });

  it("keeps the base path the app is served under", async () => {
    await tanstack("/app/projects/acme-website/settings", "/app");
    expect(routePatternFor(document.body)).toBe("/app/projects/:slug/settings#/*");
  });

  it("leaves what a splat matched as it is", async () => {
    await tanstack("/files/src/1234");
    expect(routePatternFor(document.body)).toBe("/files/src/:id(id)#/*");
  });

  it("makes an optional segment a parameter when the path has it, and fits without it", async () => {
    await tanstack("/fr/pricing");
    expect(routePatternFor(document.body)).toBe("/:lang/pricing#/*");
    const router = await tanstack("/pricing");
    expect(router.state.matches.at(-1)?.fullPath).toBe("/{-$lang}/pricing");
    expect(routePatternFor(document.body)).toBe("/pricing#/*");
  });

  // A parameter with a prefix, as TanStack writes one (ODUX-144).
  it("makes a parameter inside a segment one, with the text around it", async () => {
    await tanstack("/reports/report-q3");
    expect(routePatternFor(document.body)).toBe("/reports/report-:year#/*");
  });
});

describe("Vue Router", () => {
  const page = { render: () => h("button", "Save settings") };
  const layout = { render: () => h(RouterView) };
  const routes = [
    { path: "/", component: page },
    {
      path: "/projects/:slug",
      component: layout,
      children: [
        { path: "", component: page },
        { path: "settings", component: page },
        { path: "files/:path+", component: page },
      ],
    },
    { path: "/members/:handle([a-z-]+)", component: page },
    { path: "/:pathMatch(.*)*", component: page },
  ];

  async function vueApp(path: string, base?: string): Promise<void> {
    open(path);
    const container = await mount("<div></div>");
    const router = createRouter({ history: createWebHistory(base), routes });
    const app = createApp({ render: () => h(RouterView) });
    app.use(router).mount(container);
    onTestFinished(() => app.unmount());
    await router.isReady();
  }

  it("reads the template of a nested route from the app mounted on the page", async () => {
    await vueApp("/projects/acme-website/settings");
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("reads an app that hydrates what a server rendered, as Nuxt's does, which Vue doesn't mark", async () => {
    // Nuxt 4.6 mounts on <div id="__nuxt"> with createSSRApp. Vue marks an
    // element data-v-app only when it renders the app from nothing.
    open("/projects/acme-website/settings");
    const container = await mount(`<div id="__nuxt"><button>Save settings</button></div>`);
    const root = container.firstElementChild ?? container;
    const router = createRouter({ history: createWebHistory(), routes });
    const app = createSSRApp({ render: () => h(RouterView) });
    app.use(router);
    await router.isReady();
    app.mount(root);
    onTestFinished(() => app.unmount());
    expect(root.hasAttribute("data-v-app")).toBe(false);
    expect(root.textContent).toBe("Save settings");
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
  });

  it("reads a project's own page, where the slug is the last segment", async () => {
    await vueApp("/projects/acme-website");
    expect(routePatternFor(document.body)).toBe("/projects/:slug#/*");
  });

  it("keeps the base the app is served under", async () => {
    await vueApp("/app/projects/acme-website/settings", "/app/");
    expect(routePatternFor(document.body)).toBe("/app/projects/:slug/settings#/*");
  });

  it("fits a path written in another case, as Vue Router matches it, and keeps it as written", async () => {
    await vueApp("/Projects/Acme-Website/Settings");
    expect(routePatternFor(document.body)).toBe("/Projects/:slug/Settings#/*");
  });

  it("reads a parameter that carries its own pattern", async () => {
    await vueApp("/members/jane-doe");
    expect(routePatternFor(document.body)).toBe("/members/:handle#/*");
  });

  it("leaves what a repeatable parameter matched as it is", async () => {
    await vueApp("/projects/acme-website/files/src/app.ts");
    expect(routePatternFor(document.body)).toBe("/projects/:slug/files/src/app.ts#/*");
  });

  it("falls back to the path on the not-found route, which matches anything", async () => {
    await vueApp("/orders/ORD-10023/refund");
    expect(routePatternFor(document.body)).toBe("/orders/:id(id)/refund");
  });

  it("reads Vue 2's router from a component's element", async () => {
    open("/projects/acme-website/settings");
    Vue2.use(VueRouter3);
    const container = await mount("<div><div></div></div>");
    const view = { render: (create: Create) => create("button", "Save") };
    const app = new Vue2({
      router: new VueRouter3({
        mode: "history",
        routes: [
          { path: "/projects/:slug/settings", component: view },
          { path: "*", component: view },
        ],
      }),
      render: (create) => create("router-view"),
    });
    app.$mount(container.firstElementChild ?? container);
    onTestFinished(() => app.$destroy());
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/*");
    // Vue Router 3's catch-all is a bare `*`, and it says nothing either.
    await app.$router.push("/invoices/1234/missing");
    expect(routePatternFor(document.body)).toBe("/invoices/:id(id)/missing");
  });
});

describe("routers that route in the hash", () => {
  const page = { render: () => h("button", "Save settings") };
  const routes = [
    { path: "/", component: page },
    { path: "/projects/:slug/settings", component: page },
    { path: "/invoices/:number(\\d+)", component: page },
  ];

  async function vueHashApp(url: string) {
    open(url);
    const container = await mount("<div></div>");
    const router = createRouter({ history: createWebHashHistory(), routes });
    const app = createApp({ render: () => h(RouterView) });
    app.use(router).mount(container);
    onTestFinished(() => app.unmount());
    await router.isReady();
    return router;
  }

  // In hash mode the template is the hash route's, and the path is only
  // where the app is served.
  it("fits Vue Router's template to the hash's route, so a slug there is a parameter", async () => {
    await vueHashApp("/app/#/projects/acme-website/settings");
    expect(routePatternFor(document.body)).toBe("/app/#/projects/:slug/settings");
  });

  it("keeps the path's own ids apart from the hash route's template", async () => {
    await vueHashApp("/tenants/8f3a9c2b/#/invoices/1234");
    expect(routePatternFor(document.body)).toBe("/tenants/:id(id)/#/invoices/:number");
  });

  it("writes Vue Router's home page with a hash, which is the route of the path alone", async () => {
    const router = await vueHashApp("/app/");
    expect(location.hash).toBe("#/");
    expect(routeOf(document)).toBe("/app/");
    await router.push("/projects/acme-website/settings");
    expect(routeOf(document)).toBe("/app/#/projects/acme-website/settings");
  });

  // What React Router's hash router leaves in the address bar: the home
  // page has no hash as first loaded, and `#/` once a link leads back to
  // it. A step captured on either must show on both. Nothing renders the
  // router here, so no template is read from it.
  it("gives React Router's home page one route, with no hash as loaded and #/ after a link back", async () => {
    open("/app/");
    const router = createHashRouter([{ path: "/" }, { path: "/settings/billing" }]);
    onTestFinished(() => router.dispose());
    expect(location.hash).toBe("");
    const home = routePatternFor(document.body);
    expect(home).toBe("/app/");

    await router.navigate("/settings/billing");
    expect(routeOf(document)).toBe("/app/#/settings/billing");
    expect(routePatternFor(document.body)).toBe("/app/#/settings/billing");

    await router.navigate("/");
    expect(location.hash).toBe("#/");
    expect(routePatternFor(document.body)).toBe(home);
  });

  // A page routed by path that also has a route in its hash, such as a
  // photo open in an overlay. The path's template is still the path's, and
  // the route the hash held at capture is kept: the step may be on the
  // overlay's own button.
  it("fits a path router's template to the path where the hash holds a route of its own", async () => {
    open("/projects/acme-website/settings#/photo/3");
    const container = await mount("<div></div>");
    const router = createRouter({ history: createWebHistory(), routes });
    const app = createApp({ render: () => h(RouterView) });
    app.use(router).mount(container);
    onTestFinished(() => app.unmount());
    await router.isReady();
    expect(routePatternFor(document.body)).toBe("/projects/:slug/settings#/photo/:id(id)");
  });

  // A page Next.js serves at /app to an app that routes in the hash with
  // Vue Router. Next.js's template fits the path and Vue Router's fits the
  // hash, which is where the app's pages are, so the hash's is taken:
  // #/* from Next.js's would have every step looked for on every page.
  it("takes the template that fits the hash over one that fits the path, whichever router is read first", async () => {
    await mount(
      `<script id="__NEXT_DATA__" type="application/json">{"page":"/app","query":{}}</script>`,
    );
    await vueHashApp("/app#/projects/acme-website/settings");
    expect(routePatternFor(document.body)).toBe("/app#/projects/:slug/settings");
  });
});

// A gallery routed by path, whose photos open in an overlay at #/photo/3,
// so that the back button closes them. The hash-overlay case page in
// apps/benchmark is this page. Its step showed nothing while a photo was
// open, where every selector found its element (ODUX-127).
describe("a page routed by path that opens an overlay under a hash", () => {
  async function gallery() {
    open("/gallery");
    const upload = createElement("button", { className: "btn btn-primary" }, "Upload photo");
    await renderReact(
      createElement(
        BrowserRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: "/gallery", element: upload }),
          createElement(Route, { path: "/gallery/albums", element: upload }),
        ),
      ),
    );
    const button = Array.from(document.querySelectorAll("button")).find(
      (found) => found.textContent === "Upload photo",
    );
    if (!button) throw new Error("The gallery has an Upload photo button");
    return captureFingerprint(button);
  }
  const lookAt = (url: string, step: ReturnType<typeof captureFingerprint>) => {
    history.replaceState(history.state, "", url);
    return resolve(step, domCandidateProvider(document)).status;
  };

  it("shows the step while a photo is open, since the router says the page is its path", async () => {
    const step = await gallery();
    expect(step.signals.routePattern).toBe("/gallery#/*");
    expect(lookAt("/gallery", step)).toBe("resolved");
    expect(lookAt("/gallery#/photo/3", step)).toBe("resolved");
  });

  it("still shows nothing on another page, whose path the router routes elsewhere", async () => {
    const step = await gallery();
    expect(lookAt("/gallery/albums", step)).toBe("abstained");
    expect(lookAt("/gallery/albums#/photo/3", step)).toBe("abstained");
  });

  // The home page's template, `/`, says nothing of the path, so the pattern
  // stayed /, and the step showed nothing while a photo was open at
  // /#/photo/3. The router's history says it routes by the path. The home
  // page of an app that routes in the hash has the same template, and its
  // pages are under the hash, so there it stays / (ODUX-141).
  describe("on the home page", () => {
    const upload = createElement("button", { className: "btn btn-primary" }, "Upload photo");
    const settings = createElement("button", { className: "btn btn-primary" }, "Save settings");
    const routes = createElement(
      Routes,
      null,
      createElement(Route, { path: "/", element: upload }),
      createElement(Route, { path: "/settings/billing", element: settings }),
    );
    const step = () => {
      const button = Array.from(document.querySelectorAll("button")).find(
        (found) => found.textContent === "Upload photo",
      );
      if (!button) throw new Error("The home page has an Upload photo button");
      return captureFingerprint(button);
    };

    it("shows the step while a photo is open, under React Router's browser router", async () => {
      open("/");
      await renderReact(createElement(BrowserRouter, null, routes));
      const home = step();
      expect(home.signals.routePattern).toBe("/#/*");
      expect(lookAt("/#/photo/3", home)).toBe("resolved");
    });

    it("keeps it to the home page under React Router's hash router", async () => {
      open("/#/");
      await renderReact(createElement(HashRouter, null, routes));
      const home = step();
      expect(home.signals.routePattern).toBe("/");
      expect(lookAt("/#/settings/billing", home)).toBe("abstained");
    });

    async function vue(path: string, history: "web" | "hash") {
      open(path);
      const container = await mount("<div></div>");
      const view = { render: () => h("button", { class: "btn btn-primary" }, "Upload photo") };
      const router = createRouter({
        history: history === "web" ? createWebHistory() : createWebHashHistory(),
        routes: [
          { path: "/", component: view },
          { path: "/settings/billing", component: { render: () => h("span") } },
        ],
      });
      const app = createApp({ render: () => h(RouterView) });
      app.use(router).mount(container);
      onTestFinished(() => app.unmount());
      await router.isReady();
    }

    it("shows the step while a photo is open, under Vue Router's web history", async () => {
      await vue("/", "web");
      const home = step();
      expect(home.signals.routePattern).toBe("/#/*");
      expect(lookAt("/#/photo/3", home)).toBe("resolved");
    });

    it("keeps it to the home page under Vue Router's hash history", async () => {
      await vue("/#/", "hash");
      const home = step();
      expect(home.signals.routePattern).toBe("/");
      expect(lookAt("/#/settings/billing", home)).toBe("abstained");
    });

    it("ends #/* on Next.js's app router home page, which routes only by path", () => {
      open(
        "/",
        JSON.parse(
          `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["__PAGE__",{},"/","refresh"]},null,null,true]}`,
        ),
      );
      expect(routePatternFor(document.body)).toBe("/#/*");
    });

    // Next.js never rewrites its data block, so after a click on a link it
    // still names the page loaded first. Its `/` fits every path.
    it("takes nothing from a data block that names the home page, on another page", async () => {
      open("/projects/acme-website");
      await mount(
        `<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}},"page":"/","query":{},"buildId":"JiZ2WQOyodTsCG-QoWA1S","nextExport":true,"autoExport":true,"isFallback":false,"scriptLoader":[]}</script>`,
      );
      expect(routePatternFor(document.body)).toBe("/projects/acme-website");
    });
  });
});

describe("a page whose router leaves no template", () => {
  it("keeps a slug though the page's links show it to vary, since its tabs show the same of the page's name", async () => {
    // A server-rendered app's settings: a sidebar that lists the projects,
    // and tabs for the pages of this one. Were a segment that varies among
    // the links made a parameter, the tabs would make one of `general`, and
    // a step on this page's Save changes would show on Billing's (decided
    // 13 Nov 2026; routePatternFor has the measurements).
    open("/acme-website/settings/general");
    await mount(`
      <nav aria-label="Projects">
        <a href="/acme-website/settings/general">Acme website</a>
        <a href="/globex-portal/settings/general">Globex portal</a>
      </nav>
      <nav aria-label="Settings">
        <a href="/acme-website/settings/general" aria-current="page">General</a>
        <a href="/acme-website/settings/billing">Billing</a>
      </nav>
      <button>Save changes</button>`);
    expect(routePatternFor(document.body)).toBe("/acme-website/settings/general");
  });
});

describe("a template that isn't the page's", () => {
  const fit = (path: string, params: unknown, route: string) =>
    fitTemplate({ path, params }, route.split("/").filter(Boolean));

  it("fits the path's last segments, with nothing said of those before it", () => {
    expect(fit("/projects/[slug]", { slug: "acme" }, "/app/projects/acme")).toEqual([
      undefined,
      "projects",
      ":slug",
    ]);
  });

  it("doesn't fit when a fixed segment differs", () => {
    expect(
      fit("/projects/:slug/settings", { slug: "acme" }, "/admin/acme/settings"),
    ).toBeUndefined();
  });

  it("doesn't fit when a parameter matched another value than the path holds", () => {
    expect(fit("/projects/:slug", { slug: "acme" }, "/projects/globex")).toBeUndefined();
  });

  it("doesn't fit when it is longer than the path", () => {
    expect(fit("/projects/:slug/settings", { slug: "acme" }, "/acme/settings")).toBeUndefined();
  });

  it("fits a segment that mixes text with a parameter, as Vue Router allows (ODUX-144)", () => {
    expect(fit("/reports/report-:year", { year: "2024" }, "/reports/report-2024")).toEqual([
      "reports",
      "report-:year",
    ]);
  });

  it("doesn't fit React Router's optional fixed segment, which the path may or may not hold", () => {
    expect(fit("/posts/:id/edit?", { id: "7" }, "/posts/7/edit")).toBeUndefined();
  });

  it("is nothing when the page's script left something else where a router would be", () => {
    expect(fitTemplate({ path: 42, params: "none" }, ["projects"])).toBeUndefined();
    expect(fitTemplate({ path: undefined, params: undefined }, [])).toBeUndefined();
  });
});

// A parameter in braces, as TanStack Router writes one inside a segment
// (`report-{$year}`, tanstackPath) and innerParameters writes Vue Router's.
// The cases are a record's key inside a segment, as the hash of Larkspur's
// launchpad (a codename) holds one (ODUX-142).
describe("a template with a parameter inside a segment, in braces", () => {
  const fit = (path: string, params: unknown, route: string) =>
    fitTemplate({ path, params, inHash: true }, route.split("/").filter(Boolean));
  const purchaseOrder = "PurchaseOrder-manage&/PurchaseOrders('4500000001')";

  it("makes the key a parameter inside its segment, and keeps the launchpad's app as text", () => {
    expect(
      fit("PurchaseOrder-manage&/PurchaseOrders({key})", { key: "'4500000001'" }, purchaseOrder),
    ).toEqual(["PurchaseOrder-manage&", "PurchaseOrders(:key)"]);
  });

  it("makes a whole segment in braces a parameter", () => {
    expect(fit("products/{id}", { id: "4711" }, "products/4711")).toEqual(["products", ":id"]);
  });

  it("compares the value with the segment as the router decodes it", () => {
    expect(
      fit(
        "PurchaseOrder-manage&/PurchaseOrders({key})",
        { key: "'4500000001'" },
        "PurchaseOrder-manage&/PurchaseOrders(%274500000001%27)",
      ),
    ).toEqual(["PurchaseOrder-manage&", "PurchaseOrders(:key)"]);
  });

  it("doesn't fit when the key matched another value than the hash holds", () => {
    expect(
      fit("PurchaseOrder-manage&/PurchaseOrders({key})", { key: "'4500000002'" }, purchaseOrder),
    ).toBeUndefined();
  });

  it("doesn't fit when a parameter matched nothing", () => {
    expect(fit("PurchaseOrder-manage&/PurchaseOrders({key})", {}, purchaseOrder)).toBeUndefined();
  });

  it("doesn't fit another app the launchpad names", () => {
    expect(
      fit("SalesOrder-manage&/PurchaseOrders({key})", { key: "'4500000001'" }, purchaseOrder),
    ).toBeUndefined();
  });

  // routeMatches would read `Order:id` as text, so the pattern would match
  // no page, and `:id.pdf` as one whole parameter, which would match any.
  it("keeps the segment as the page writes it where the pattern couldn't read the parameter back", () => {
    expect(fit("orders/Order{id}", { id: "4711" }, "orders/Order4711")).toEqual([
      "orders",
      "Order4711",
    ]);
    expect(fit("files/{name}.pdf", { name: "report" }, "files/report.pdf")).toEqual([
      "files",
      "report.pdf",
    ]);
    expect(fit("items/({a}{b})", { a: "1", b: "2" }, "items/(12)")).toEqual(["items", "(12)"]);
  });

  // The pattern keeps the text around the parameter as the template writes
  // it, and is matched against the URL as written, so it must be the page's
  // own, or the step would show nowhere.
  it("keeps the segment as the page writes it where the text around the parameter is written otherwise", () => {
    expect(
      fit(
        "PurchaseOrder-manage&/PurchaseOrders({key})",
        { key: "'4500000001'" },
        "PurchaseOrder-manage&/purchaseorders('4500000001')",
      ),
    ).toEqual(["PurchaseOrder-manage&", "purchaseorders('4500000001')"]);
  });
});

// Vue Router 4 and 3, React Router 5 and TanStack Router match a parameter
// inside a segment. Taken only where it was a whole segment, a step
// captured on /teams/team-acme was stored with that path, and showed
// nothing on /teams/team-globex, where a selector finds its button
// (ODUX-144, agreed 17 Nov 2026).
describe("a parameter inside a router's segment", () => {
  const invite = `<button class="primary">Invite member</button>`;

  /** Captures the button on the page, then looks for it at each path, the router taken there by `go`. */
  async function looks(go: (path: string) => Promise<unknown>, paths: readonly string[]) {
    const page = await mount(invite);
    const [button] = Array.from(page.querySelectorAll("button"));
    if (!button) throw new Error("The page has a button");
    const step = captureFingerprint(button);
    const provider = domCandidateProvider(document);
    const found: Record<string, string> = {};
    for (const path of paths) {
      await go(path);
      found[path] = resolve(step, provider).status;
    }
    return found;
  }

  it("stores it in Vue Router 4, and shows the step on another team's page only", async () => {
    open("/teams/team-acme");
    const container = await mount("<div></div>");
    const view = { render: () => h("span") };
    const router = createRouter({
      history: createWebHistory(),
      routes: [
        { path: "/teams/team-:name", component: view },
        { path: "/teams/group-:name", component: view },
      ],
    });
    const app = createApp({ render: () => h(RouterView) });
    app.use(router).mount(container);
    onTestFinished(() => app.unmount());
    await router.isReady();
    expect(routePatternFor(document.body)).toBe("/teams/team-:name#/*");
    const go = (path: string) => router.push(path);
    expect(await looks(go, ["/teams/team-globex", "/teams/group-research"])).toEqual({
      "/teams/team-globex": "resolved",
      "/teams/group-research": "abstained",
    });
  });

  it("stores it in Vue Router 3", () => {
    open("/teams/team-acme");
    Vue2.use(VueRouter3);
    const host = document.createElement("div");
    document.body.append(host);
    const view = { render: (create: Create) => create("span") };
    const app = new Vue2({
      router: new VueRouter3({
        mode: "history",
        routes: [{ path: "/teams/team-:name", component: view }],
      }),
      render: (create) => create("router-view"),
    });
    app.$mount(host);
    onTestFinished(() => app.$destroy());
    expect(routePatternFor(document.body)).toBe("/teams/team-:name#/*");
  });

  it("stores it in React Router 5", async () => {
    open("/teams/team-acme");
    const { BrowserRouter, Route } = reactRouter5;
    const route = createElement(Route, { path: "/teams/team-:name", render: () => "Team" });
    await renderReact(createElement(BrowserRouter, null, route));
    expect(routePatternFor(document.body)).toBe("/teams/team-:name#/*");
  });

  it("stores TanStack Router's parameter with a prefix and with a suffix", async () => {
    const tanstack = async (path: string) => {
      open(path);
      const root = createRootRoute();
      const router = createTanStackRouter({
        routeTree: root.addChildren([
          createRoute({ getParentRoute: () => root, path: "teams/team-{$name}" }),
          createRoute({ getParentRoute: () => root, path: "exports/export-{$file}.csv" }),
          createRoute({ getParentRoute: () => root, path: "files/{$file}.json" }),
        ]),
      });
      onTestFinished(() => void Reflect.deleteProperty(window, "__TSR_ROUTER__"));
      await router.load();
    };
    await tanstack("/teams/team-acme");
    expect(routePatternFor(document.body)).toBe("/teams/team-:name#/*");
    await tanstack("/exports/export-q3.csv");
    expect(routePatternFor(document.body)).toBe("/exports/export-:file.csv#/*");
    // A parameter that starts the segment would read back as the whole
    // segment, so it stays as the page writes it.
    await tanstack("/files/sales.json");
    expect(routePatternFor(document.body)).toBe("/files/sales.json#/*");
  });

  // React Router 6 and later match a segment that mixes text with a
  // parameter as text, so no team's page is that route.
  it("takes nothing from React Router 6, which matches only whole segments", async () => {
    open("/teams/team-acme");
    const { BrowserRouter, Routes, Route } = reactRouter6;
    const route = createElement(Route, { path: "/teams/team-:name", element: "Team" });
    await renderReact(createElement(BrowserRouter, null, createElement(Routes, null, route)));
    expect(routePatternFor(document.body)).toBe("/teams/team-acme");
  });

  // Next.js reads a folder as a parameter only where its whole name is in
  // brackets.
  it("doesn't fit a bracket inside a segment, which Next.js reads as text", () => {
    expect(
      fitTemplate({ path: "/teams/team-[name]", params: { name: "acme" } }, ["teams", "team-acme"]),
    ).toBeUndefined();
  });

  it("is checked by the value the router matched, so a stale template is turned down", () => {
    const template = { path: "/reports/report-:year", params: { year: "2024" } };
    expect(fitTemplate(template, ["reports", "report-2024"])).toEqual(["reports", "report-:year"]);
    expect(fitTemplate(template, ["reports", "report-2025"])).toBeUndefined();
  });

  // The pattern reads a parameter back only after a character that is no
  // letter, digit or colon, so these stay as the page writes them.
  it("doesn't fit a parameter the pattern couldn't read back", () => {
    expect(
      fitTemplate({ path: "/teams/team:name", params: { name: "acme" } }, ["teams", "team:acme"]),
    ).toBeUndefined();
    expect(
      fitTemplate({ path: "/files/:name.json", params: { name: "a" } }, ["files", "a.json"]),
    ).toBeUndefined();
  });
});

// The snippet reads the template Next.js served the page with when the
// step is looked for, and doesn't look for the step on a page served with
// another (ODUX-149).
describe("the template Next.js served a page with, read when a step is looked for", () => {
  // What each version left in history.state on the page named, as
  // JSON.stringify(history.state) printed it in a production build on
  // 18 Nov 2026, for an app with app/admin/settings, app/projects/new,
  // app/projects/[slug] and app/[team]/[page]. 14.2.35 wrote the same as
  // 15.5.29 on each page.
  const kept = (json: string): unknown => JSON.parse(json);
  const v15 = {
    acme: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["projects",{"children":[["slug","acme-website","d"],{"children":["__PAGE__",{},"/projects/acme-website","refresh"]}]}]},null,null,true]}`,
    ),
    globex: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["projects",{"children":[["slug","globex-portal","d"],{"children":["__PAGE__",{},"/projects/globex-portal","refresh"]}]}]},null,null,true]}`,
    ),
    newProject: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["projects",{"children":["new",{"children":["__PAGE__",{},"/projects/new","refresh"]}]}]},null,null,true]}`,
    ),
    home: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["__PAGE__",{},"/","refresh"]},null,null,true]}`,
    ),
  };
  const newProject14 = kept(
    `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":["",{"children":["projects",{"children":["new",{"children":["__PAGE__",{},"/projects/new","refresh"]}]}]},null,null,true]}`,
  );
  const v16 = {
    acmePeople: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":[["team","acme","d",["admin","projects"]],{"children":[["page","people","d",[]],{"children":["__PAGE__",{},null,null,0,""]},null,null,0]},null,null,0]},null,null,16],"renderedSearch":""}}`,
    ),
    adminPeople: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":[["team","admin","d",["admin","projects"]],{"children":[["page","people","d",[]],{"children":["__PAGE__",{},null,null,0,""]},null,null,0]},null,null,0]},null,null,16],"renderedSearch":""}}`,
    ),
    adminSettings: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":["admin",{"children":["settings",{"children":["__PAGE__",{},null,null,512,""]},null,null,512]},null,null,512]},null,null,528],"renderedSearch":""}}`,
    ),
    globexPeople: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":[["team","globex","d",["admin","projects"]],{"children":[["page","people","d",[]],{"children":["__PAGE__",{},null,null,0,""]},null,null,0]},null,null,0]},null,null,16],"renderedSearch":""}}`,
    ),
    newProject: kept(
      `{"__NA":true,"__PRIVATE_NEXTJS_INTERNALS_TREE":{"tree":["",{"children":["projects",{"children":["new",{"children":["__PAGE__",{},null,null,512,""]},null,null,512]},null,null,512]},null,null,528],"renderedSearch":""}}`,
    ),
  };

  /** Captures the page's Save, then looks for it on each page, each with what Next.js kept there. */
  async function looks(pages: readonly [path: string, state: unknown][]) {
    const container = await mount(`<form><button class="primary">Save</button></form>`);
    const [save] = Array.from(container.querySelectorAll("button"));
    if (!save) throw new Error("The page has a Save");
    const step = captureFingerprint(save);
    const provider = domCandidateProvider(document);
    const found: Record<string, string> = {};
    for (const [path, state] of pages) {
      open(path, state);
      found[path] = resolve(step, provider).status;
    }
    return { step, found };
  }

  it("reads it from the tree each version keeps, and from the pages router", async () => {
    open("/projects/new", v15.newProject);
    expect(servedTemplate(document)).toBe("/projects/new");
    open("/projects/new", newProject14);
    expect(servedTemplate(document)).toBe("/projects/new");
    open("/projects/acme-website", v15.acme);
    expect(servedTemplate(document)).toBe("/projects/[slug]");
    open("/admin/people", v16.adminPeople);
    expect(servedTemplate(document)).toBe("/[team]/[page]");
    open("/", v15.home);
    expect(servedTemplate(document)).toBe("/");
    open("/projects/new");
    expect(servedTemplate(document)).toBeUndefined();
    await mount(
      `<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}},"page":"/projects/new","query":{},"buildId":"JiZ2WQOyodTsCG-QoWA1S","nextExport":true,"autoExport":true,"isFallback":false,"scriptLoader":[]}</script>`,
    );
    expect(servedTemplate(document)).toBe("/projects/new");
  });

  it("keeps a project's step off the New project form in Next.js 15.5, which lists no routes", async () => {
    open("/projects/acme-website", v15.acme);
    const { step, found } = await looks([
      ["/projects/new", v15.newProject],
      ["/projects/globex-portal", v15.globex],
    ]);
    expect(step.signals).toMatchObject({
      routePattern: "/projects/:slug#/*",
      routeTemplate: "/projects/[slug]",
    });
    expect(found).toEqual({ "/projects/new": "abstained", "/projects/globex-portal": "resolved" });
  });

  it("shows a team's step on the People page of a team named admin, and not on the Admin settings", async () => {
    open("/acme/people", v16.acmePeople);
    const { step, found } = await looks([
      ["/admin/people", v16.adminPeople],
      ["/admin/settings", v16.adminSettings],
      ["/globex/people", v16.globexPeople],
      ["/projects/new", v16.newProject],
    ]);
    expect(step.signals).toMatchObject({
      routePattern: "/:team/:page#/*",
      routeTemplate: "/[team]/[page]",
    });
    expect(found).toEqual({
      "/admin/people": "resolved",
      "/admin/settings": "abstained",
      "/globex/people": "resolved",
      "/projects/new": "abstained",
    });
  });

  // Where history.state holds no tree, nothing says which template served
  // the page, and the step's route pattern decides.
  it("looks by the route alone on a page whose template can't be read", async () => {
    open("/acme/people", v16.acmePeople);
    const { found } = await looks([["/admin/people", null]]);
    expect(found).toEqual({ "/admin/people": "resolved" });
  });
});
