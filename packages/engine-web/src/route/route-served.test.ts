import {
  createRootRoute,
  createRoute,
  createRouter as createTanStackRouter,
} from "@tanstack/react-router";
import { resolve } from "@odux/engine-core";
import type { Fingerprint } from "@odux/flow-schema";
import { createElement, type ReactNode } from "react";
import { BrowserRouter, createBrowserRouter, MemoryRouter, Route, Routes } from "react-router";
import * as reactRouter5 from "react-router5";
import { describe, expect, it, onTestFinished } from "vitest";
import { createApp, h, type App } from "vue";
import { createRouter, createWebHistory, RouterView } from "vue-router";
import vueRouter3 from "vue-router3";
import vue2 from "vue2";
import { renderReact } from "../../test/anchoring.ts";
import { mount } from "../../test/render.ts";
import { domCandidateProvider } from "../candidates/candidates.ts";
import { captureFingerprint } from "../capture/capture.ts";
import { servedTemplate } from "./route-template.ts";
import { stepRouteFor } from "./route.ts";

// The template each router served the page with, read when a step is
// looked for (servedTemplate), so a page the app adds in a later release
// is kept off a step captured before it (ODUX-151). Each router is the real
// one, run as an app runs it.
//
// Release one of the app routes only a project's page, /projects/:slug.
// Release two adds an Import projects page at /projects/import, which the
// step's pattern matches too, with a Save of its own. Nothing captured
// with release one lists it, so only the template read at the look keeps
// the step off it.

type Create = (tag: string, data?: string | object) => unknown;
interface Vue2App {
  $mount(element: Element): void;
  $destroy(): void;
  readonly $el: Element;
}
const Vue2 = vue2 as unknown as {
  use(plugin: unknown): void;
  new (options: { router: unknown; render: (create: Create) => unknown }): Vue2App;
};
const VueRouter3 = vueRouter3 as unknown as new (options: {
  mode: "history";
  routes: { path: string; component: { render: (create: Create) => unknown } }[];
}) => unknown;

/** Puts the test page at the path, and back where it was when the test ends. */
function open(path: string): void {
  const before = location.pathname + location.search + location.hash;
  history.replaceState(null, "", path);
  onTestFinished(() => history.replaceState(null, "", before));
}

/** Sets a property of the window, as a framework's script does, until the test ends. */
function onWindow(name: string, value: unknown): void {
  Reflect.set(window, name, value);
  onTestFinished(() => void Reflect.deleteProperty(window, name));
}

/** Each page's form. The import form's Save looks as the project's does. */
const forms = {
  project: `<form aria-label="Project"><label>Project name <input type="text" /></label><button class="primary" type="submit">Save</button></form>`,
  import: `<form aria-label="Import projects"><label>Projects file <input type="file" /></label><button class="primary" type="submit">Save</button></form>`,
};
const formFor = (path: string) => (path === "/projects/import" ? forms.import : forms.project);

/** A page's form as a React element. */
const page = (html: string): ReactNode =>
  createElement("div", { dangerouslySetInnerHTML: { __html: html } });

/** Starts the app's release at the path, with the page it routes the path to drawn. */
type Start = (release: 1 | 2, path: string) => Promise<void> | void;

/**
 * Captures the project's Save on release one, then looks for it on
 * release two, on the import page and on another project's. Also looks on
 * the import page as a step does that holds no template, as one captured
 * before them: what the engine did there before.
 */
async function afterRelease(start: Start) {
  await start(1, "/projects/acme-website");
  const save = document.querySelector(`form[aria-label="Project"] button`);
  if (!save) throw new Error("Release one draws the project's form");
  const step = captureFingerprint(save);
  const { routeTemplate, ...rest } = step.signals;
  const untemplated: Fingerprint = { ...step, signals: rest };
  const looks: Record<string, string> = {};
  for (const path of ["/projects/import", "/projects/globex-portal"]) {
    await start(2, path);
    const provider = domCandidateProvider(document);
    looks[path] = resolve(step, provider).status;
    if (path === "/projects/import") {
      const before = resolve(untemplated, provider);
      const shown = before.status === "resolved" ? before.match.candidate.handle : undefined;
      looks.before = shown?.closest("form")?.getAttribute("aria-label") ?? before.status;
    }
  }
  return { routeTemplate, looks };
}

/** What each router's look comes to: off the import page, on another project's, where the step showed the import form's Save before. */
const keptOff = {
  "/projects/import": "abstained",
  "/projects/globex-portal": "resolved",
  before: "Import projects",
};

describe("a page the app added after the step was captured", () => {
  it("is kept off under React Router's router on the window, as framework mode keeps it", async () => {
    const container = await mount("");
    let router: ReturnType<typeof createBrowserRouter> | undefined;
    const { routeTemplate, looks } = await afterRelease((release, path) => {
      router?.dispose();
      open(path);
      const project = { path: "/projects/:slug" };
      router = createBrowserRouter(
        release === 1 ? [project] : [{ path: "/projects/import" }, project],
      );
      onWindow("__reactRouterDataRouter", router);
      container.setHTMLUnsafe(formFor(path));
    });
    onTestFinished(() => router?.dispose());
    expect(routeTemplate).toBe("/projects/:slug");
    expect(looks).toEqual(keptOff);
  });

  it("is kept off under React Router's <Routes>, read from React's fibers", async () => {
    let rerender: ((next: ReactNode) => void) | undefined;
    const { routeTemplate, looks } = await afterRelease(async (release, path) => {
      open(path);
      const routes = [
        ...(release === 2
          ? [
              createElement(Route, {
                key: "import",
                path: "projects/import",
                element: page(forms.import),
              }),
            ]
          : []),
        createElement(Route, {
          key: "project",
          path: "projects/:slug",
          element: page(forms.project),
        }),
      ];
      // A new key makes a new router, which reads the address bar.
      const app = createElement(
        BrowserRouter,
        { key: `${release}${path}` },
        createElement(Routes, null, routes),
      );
      if (rerender) rerender(app);
      else ({ rerender } = await renderReact(app));
    });
    expect(routeTemplate).toBe("/projects/:slug");
    expect(looks).toEqual(keptOff);
  });

  it("is kept off under React Router 5's <Switch>", async () => {
    const { BrowserRouter: Router5, Switch, Route: Route5 } = reactRouter5;
    let rerender: ((next: ReactNode) => void) | undefined;
    const { routeTemplate, looks } = await afterRelease(async (release, path) => {
      open(path);
      const routes = [
        ...(release === 2
          ? [
              createElement(Route5, {
                key: "import",
                path: "/projects/import",
                render: () => page(forms.import),
              }),
            ]
          : []),
        createElement(Route5, {
          key: "project",
          path: "/projects/:slug",
          render: () => page(forms.project),
        }),
      ];
      const app = createElement(
        Router5,
        { key: `${release}${path}` },
        createElement(Switch, null, routes),
      );
      if (rerender) rerender(app);
      else ({ rerender } = await renderReact(app));
    });
    expect(routeTemplate).toBe("/projects/:slug");
    expect(looks).toEqual(keptOff);
  });

  it("is kept off under TanStack Router", async () => {
    const container = await mount("");
    const { routeTemplate, looks } = await afterRelease(async (release, path) => {
      open(path);
      const root = createRootRoute();
      const project = createRoute({ getParentRoute: () => root, path: "projects/$slug" });
      const added = createRoute({ getParentRoute: () => root, path: "projects/import" });
      const router = createTanStackRouter({
        routeTree: root.addChildren(release === 1 ? [project] : [added, project]),
      });
      onTestFinished(() => void Reflect.deleteProperty(window, "__TSR_ROUTER__"));
      await router.load();
      container.setHTMLUnsafe(formFor(path));
    });
    expect(routeTemplate).toBe("/projects/:slug");
    expect(looks).toEqual(keptOff);
  });

  it("is kept off under Vue Router", async () => {
    let app: App | undefined;
    const { routeTemplate, looks } = await afterRelease(async (release, path) => {
      app?.unmount();
      open(path);
      const container = await mount("<div></div>");
      const view = (html: string) => ({ render: () => h("div", { innerHTML: html }) });
      const project = { path: "/projects/:slug", component: view(forms.project) };
      const router = createRouter({
        history: createWebHistory(),
        routes:
          release === 1
            ? [project]
            : [{ path: "/projects/import", component: view(forms.import) }, project],
      });
      app = createApp({ render: () => h(RouterView) });
      app.use(router).mount(container);
      await router.isReady();
    });
    onTestFinished(() => app?.unmount());
    expect(routeTemplate).toBe("/projects/:slug");
    expect(looks).toEqual(keptOff);
  });

  it("is kept off under Vue 2's router", async () => {
    Vue2.use(VueRouter3);
    let app: Vue2App | undefined;
    const { routeTemplate, looks } = await afterRelease(async (release, path) => {
      // Vue 2 leaves a destroyed app's elements in the page.
      app?.$destroy();
      app?.$el.remove();
      open(path);
      const container = await mount("<div><div></div></div>");
      const view = (html: string) => ({
        render: (create: Create) =>
          create("div", {
            domProps: { innerHTML: html },
          }),
      });
      const project = { path: "/projects/:slug", component: view(forms.project) };
      app = new Vue2({
        router: new VueRouter3({
          mode: "history",
          routes:
            release === 1
              ? [project]
              : [{ path: "/projects/import", component: view(forms.import) }, project],
        }),
        render: (create) => create("router-view"),
      });
      app.$mount(container.firstElementChild ?? container);
    });
    onTestFinished(() => app?.$destroy());
    expect(routeTemplate).toBe("/projects/:slug");
    expect(looks).toEqual(keptOff);
  });
});

// Release one routes a project's page at /projects/:id, where the step is
// captured on /projects/7. Release two leaves room for a team's page at
// /projects/:slug, whose Save looks as a project's does, by saying what the
// project's parameter matches, and /projects/42 is still a project's page.
// The routes the router lists say which is the step's route now
// (ODUX-151's pattern-added case page). A release that also renames the
// step's parameter is rare, and there the route pattern decides (ODUX-159).
const teamForm = `<form aria-label="Team"><label>Team name <input type="text" /></label><button class="primary" type="submit">Save</button></form>`;

/** Each release's routes, the project's first, with the page each draws. */
type Releases = Record<1 | 2, readonly { readonly path: string; readonly html: string }[]>;

const project = (path: string) => ({ path, html: forms.project });
const team = (path: string) => ({ path, html: teamForm });

/** Release two says what the project's parameter matches, and adds the team's page. */
const releases: Releases = {
  1: [project("/projects/:id")],
  2: [project("/projects/:id(\\d+)"), team("/projects/:slug")],
};

/**
 * Captures the project's Save on release one, then looks for it on
 * release two, on a project's page and on the team's. Also looks on the
 * team's page as a step does that holds no template: what the engine did
 * there before.
 */
async function afterPatternRelease(start: Start) {
  await start(1, "/projects/7");
  const save = document.querySelector(`form[aria-label="Project"] button`);
  if (!save) throw new Error("Release one draws the project's form");
  const step = captureFingerprint(save);
  const { routeTemplate, ...rest } = step.signals;
  const untemplated: Fingerprint = { ...step, signals: rest };
  const looks: Record<string, string> = {};
  for (const path of ["/projects/42", "/projects/acme"]) {
    await start(2, path);
    const provider = domCandidateProvider(document);
    looks[path] = resolve(step, provider).status;
    if (path === "/projects/acme") {
      const before = resolve(untemplated, provider);
      const shown = before.status === "resolved" ? before.match.candidate.handle : undefined;
      looks.before = shown?.closest("form")?.getAttribute("aria-label") ?? before.status;
    }
  }
  return { routeTemplate, looks };
}

/** On a project's page, off the team's, where the step showed the team's Save before. */
const toldApart = {
  "/projects/42": "resolved",
  "/projects/acme": "abstained",
  before: "Team",
};

/** Each router, as an app runs it, starting each release at a path. */
const routers: Record<string, (releases: Releases) => Start> = {
  "Vue Router": (releases) => {
    let app: App | undefined;
    onTestFinished(() => app?.unmount());
    return async (release, path) => {
      app?.unmount();
      open(path);
      const container = await mount("<div></div>");
      const view = (html: string) => ({ render: () => h("div", { innerHTML: html }) });
      const router = createRouter({
        history: createWebHistory(),
        routes: releases[release].map(({ path, html }) => ({ path, component: view(html) })),
      });
      app = createApp({ render: () => h(RouterView) });
      app.use(router).mount(container);
      await router.isReady();
    };
  },
  "Vue 2's router": (releases) => {
    Vue2.use(VueRouter3);
    let app: Vue2App | undefined;
    onTestFinished(() => app?.$destroy());
    return async (release, path) => {
      // Vue 2 leaves a destroyed app's elements in the page.
      app?.$destroy();
      app?.$el.remove();
      open(path);
      const container = await mount("<div><div></div></div>");
      const view = (html: string) => ({
        render: (create: Create) => create("div", { domProps: { innerHTML: html } }),
      });
      app = new Vue2({
        router: new VueRouter3({
          mode: "history",
          routes: releases[release].map(({ path, html }) => ({ path, component: view(html) })),
        }),
        render: (create) => create("router-view"),
      });
      app.$mount(container.firstElementChild ?? container);
    };
  },
  "React Router 5's <Switch>": (releases) => {
    const { BrowserRouter: Router5, Switch, Route: Route5 } = reactRouter5;
    let rerender: ((next: ReactNode) => void) | undefined;
    return async (release, path) => {
      open(path);
      const routes = releases[release].map(({ path, html }) =>
        createElement(Route5, { key: path, path, render: () => page(html) }),
      );
      const app = createElement(
        Router5,
        { key: `${release}${path}` },
        createElement(Switch, null, routes),
      );
      if (rerender) rerender(app);
      else ({ rerender } = await renderReact(app));
    };
  },
};

describe("a release that says what the step's parameter matches", () => {
  it.each(Object.keys(routers))(
    "keeps the step on a project's page and off the team's, under %s",
    async (name) => {
      const start = routers[name]?.(releases);
      if (!start) throw new Error(`No router named ${name}`);
      const looked = await afterPatternRelease(start);
      expect(looked.routeTemplate).toBe(releases[1][0]?.path);
      expect(looked.looks).toEqual(toldApart);
    },
  );
});

describe("the template read when a step is looked for", () => {
  // A help panel with a router of its own, in memory, as a widget keeps
  // one: its location isn't the page's, so it says nothing of the page.
  it("isn't a widget's that routes in memory", async () => {
    open("/projects/acme-website");
    await renderReact(
      createElement(
        MemoryRouter,
        { initialEntries: ["/articles/42"] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: "articles/:id", element: page("Help") }),
        ),
      ),
    );
    expect(servedTemplate(document)).toBeUndefined();
  });

  /** A React app on React Router and a Vue app on Vue Router, each with its own template. */
  async function twoApps() {
    open("/projects/acme-website");
    const { container: react } = await renderReact(
      createElement(
        BrowserRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: "projects/:slug", element: page("") }),
        ),
      ),
    );
    const mountVue = async () => {
      const container = await mount("<div></div>");
      const router = createRouter({
        history: createWebHistory(),
        routes: [{ path: "/:section/:page", component: { render: () => h("p") } }],
      });
      const app = createApp({ render: () => h(RouterView) });
      app.use(router).mount(container);
      onTestFinished(() => app.unmount());
      await router.isReady();
    };
    return { react, mountVue };
  }

  // Nothing says which is the page's, so neither is taken.
  it("is nothing where two apps on the page say different things", async () => {
    const { mountVue } = await twoApps();
    await mountVue();
    expect(servedTemplate(document)).toBeUndefined();
  });

  // A look reads the apps from the elements they were found on, and passes
  // over the page again only once one has left. An app mounted beside them
  // later isn't read until then: the page's template is still the one the
  // apps found say.
  it("reads the apps it found again, and passes over the page once one has left", async () => {
    const { react, mountVue } = await twoApps();
    expect(servedTemplate(document)).toBe("/projects/:slug");
    await mountVue();
    expect(servedTemplate(document)).toBe("/projects/:slug");
    react.remove();
    expect(servedTemplate(document)).toBe("/:section/:page");
  });

  // Next.js serves every page of the app from one catch-all route, and the
  // app's own router routes inside it. The look reads Next.js's, which is
  // the same on every page, so capture stores none, and the step is looked
  // for as before.
  it("stores none where the template read isn't the one the pattern was made from", async () => {
    open("/projects/acme-website");
    await mount(
      `<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{}},"page":"/[[...slug]]","query":{"slug":["projects","acme-website"]},"buildId":"b","isFallback":false,"scriptLoader":[]}</script>`,
    );
    await renderReact(
      createElement(
        BrowserRouter,
        null,
        createElement(
          Routes,
          null,
          createElement(Route, { path: "projects/:slug", element: page("") }),
        ),
      ),
    );
    expect(servedTemplate(document)).toBe("/[[...slug]]");
    expect(stepRouteFor(document.body)).toEqual({ routePattern: "/projects/:slug#/*" });
  });

  // A pass over a page's apps costs a big page milliseconds, so a step that
  // holds no template never asks for one.
  it("isn't read for a step that holds none", async () => {
    open("/projects/acme-website");
    const container = await mount(forms.project);
    const save = container.querySelector("button");
    if (!save) throw new Error("The form has a Save");
    const step = captureFingerprint(save);
    expect(step.signals.routeTemplate).toBeUndefined();
    let reads = 0;
    Object.defineProperty(window, "__TSR_ROUTER__", {
      configurable: true,
      get: () => {
        reads++;
        return undefined;
      },
    });
    onTestFinished(() => void Reflect.deleteProperty(window, "__TSR_ROUTER__"));
    expect(resolve(step, domCandidateProvider(document)).status).toBe("resolved");
    expect(reads).toBe(0);
  });
});
