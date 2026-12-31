import { segmentFits, type ServedTemplate } from "@odux/engine-core";

/**
 * What an app's router says about the page it is showing: the route's
 * template, in the router's own syntax, and what each parameter in it
 * matched. Read from objects the page's scripts made, so either can be
 * anything, and fitTemplate checks both against the page's path.
 */
export interface RouteTemplate {
  /** /projects/[slug]/settings in Next.js, /projects/:slug/settings in Vue Router and React Router. */
  readonly path: unknown;
  /** { slug: "acme-website" } */
  readonly params: unknown;
  /**
   * Set where the router itself says that it routes in the URL's hash, and
   * the template is of that hash, however it is written: Backbone's router
   * writes `#search/kiwis`, with no slash, which reads like a link to a
   * section to everything else (routeOf in route.ts).
   */
  readonly inHash?: true;
  /**
   * Set where the router itself says that it routes by the URL's path,
   * so whatever the hash routes to is no page of its own. Only that tells
   * the home page of an app routed by path from the home page of one that
   * routes in the hash: the template of each is `/`, which says nothing of
   * the path (ODUX-141, homeFit in route.ts).
   */
  readonly byPath?: true;
}

/**
 * The template of the page's current route, from each router that states
 * it. The app's own router knows which segments of a path are parameters,
 * where the path alone can't say: `acme-website` in
 * /projects/acme-website/settings reads like any other word.
 *
 * Each is read from what the framework leaves on the page, without importing
 * it, so the engine stays CSP-clean and no bigger than the read. Most run
 * none of its code. One calls only what its framework documents as public,
 * which changes nothing: the history of React Router and TanStack Router,
 * asked how it writes a link (withHistory):
 * - Next.js's pages router keeps its router at `window.next.router`, and
 *   writes the route of the page as the server rendered it into a
 *   `<script id="__NEXT_DATA__">` (nextTemplates).
 * - Next.js's app router keeps the route on screen in `history.state`
 *   (nextAppTemplates).
 * - React Router in framework mode keeps its router at
 *   `window.__reactRouterDataRouter`, and Remix 2 at `window.__remixRouter`.
 * - React Router outside framework mode sets nothing on the window. Its
 *   route is in the context it gives its components, which React keeps on
 *   its fibers (reactFiberTemplates).
 * - TanStack Router keeps its router at `window.__TSR_ROUTER__`.
 * - Vue 3 keeps the app on the element it is mounted on as `__vue_app__`,
 *   and Vue Router installs `$route` on the app. Vue 2 keeps each
 *   component on the element it renders as `__vue__`, and Vue Router 3
 *   gives every component `$route` (vueTemplates).
 * - Backbone keeps its history at `window.Backbone.history`, in an app that
 *   loads Backbone as a script of its own, with every route its routers
 *   declared (backboneTemplates).
 *
 * Checked on production builds of Next.js 14.2, 15.5 and 16.4, React Router
 * 5.3, 6.30 and 8.5 on React 16.14, 17, 18 and 19, Remix 2.17, TanStack
 * Router 1.170, Vue 3.5 with Vue Router 5.5, Nuxt 4.6, and Vue 2.7 with Vue
 * Router 3.6. None of these names is a documented API. route-template.test.ts
 * runs React Router's, Remix's, TanStack's and both Vue Routers for real, so
 * a release that moves one fails a test, and holds what a build of Next.js
 * wrote, which needs checking by hand when Next.js is upgraded.
 *
 * Every read here states the values each parameter matched beside the
 * template, so fitTemplate can turn down one that describes another page.
 *
 * An extension's content script sees the page's elements and its
 * `history.state`, and none of its objects (measured on Next.js 16.4, React
 * Router 8.5, TanStack Router 1.170 and Nuxt 4.6). So from there only
 * Next.js's two reads work, and the rest need a script in the page.
 *
 * Not read, because a production build leaves nothing to read (measured,
 * ODUX-124): Angular 22.2 marks each element with a number, `__ngContext__`,
 * that only its own code can look up, and sets `window.ng` in development
 * alone. SvelteKit 3.2 keeps the route inside its modules, and writes only
 * the ids of the page's parts into the page. In those apps the customer's
 * developer states the route (route-attribute.ts).
 *
 * Not read for reasons that are legal, not technical: the router of
 * Larkspur's UI framework (a codename), whose launchpad names each page in a
 * hash with no slash, #PurchaseOrder-manage&/PurchaseOrders('4500000001').
 * The launchpad's developer states each page's route, as
 * `/#PurchaseOrder-manage&/PurchaseOrders(:key)` (route-attribute.ts). Where
 * nothing is stated, the page's route is its path alone, and a step is
 * looked for on every page of the launchpad.
 */
export function readRouteTemplates(document: Document): RouteTemplate[] {
  const found: RouteTemplate[] = [];
  for (const read of [
    nextTemplates,
    nextAppTemplates,
    reactRouterTemplates,
    reactFiberTemplates,
    tanstackTemplates,
    vueTemplates,
    backboneTemplates,
  ]) {
    // A page's object can throw as it's read. The other routers are still tried.
    try {
      found.push(...read(document));
    } catch {
      continue;
    }
  }
  return found;
}

/**
 * Next.js's pages router. The `__NEXT_DATA__` script is never rewritten,
 * so after a click on a link it still names the page that was loaded first,
 * and fitTemplate turns it down.
 */
function nextTemplates(document: Document): RouteTemplate[] {
  const view = document.defaultView;
  const router = get(view, "next", "router");
  const data = nextData(document);
  const read = (path: unknown, params: unknown, live: boolean): RouteTemplate => {
    // Next.js routes only by the path. But the data block may name the
    // home page of a page the app has since left, and its template, `/`,
    // fits every path, so it says so only on the page at `/`.
    const home = path === "/" && !live && document.location.pathname !== "/";
    return { path, params, ...(home ? {} : { byPath: true as const }) };
  };
  return [
    read(get(router, "pathname"), get(router, "query"), true),
    read(get(data, "page"), get(data, "query"), false),
  ];
}

/**
 * The template the app's router served the page with, as the snippet
 * reads it when a step is looked for, in the router's own syntax:
 * /projects/[slug] in Next.js, /projects/:slug in React Router and Vue
 * Router. Undefined where no router says, or where two say different
 * things.
 *
 * Capture stores this same read's template with a step, where it is the
 * one the step's pattern was made from (routeTemplate in route.ts). So the
 * two are compared like for like (onRoute in engine-core), and a page
 * served with another template is another page: the New project form at
 * /projects/new beside /projects/:slug, and a page the app added after
 * capture, such as /projects/import (ODUX-149, ODUX-151). Measured on the added-page case pages,
 * one for each router this reads but Next.js, whose next-app-new came
 * first: before this read, the step showed on the import form's Save, on
 * its score and with no flag, as every selector does, and now it shows
 * nothing there and still shows on another project's page.
 *
 * Each router is read as capture reads it, without what only capture
 * needs: no fit to the page's path. A router
 * whose own location isn't the page's says nothing (atUrl), so one that
 * routes a widget in memory, or whose state lags the URL, doesn't stand
 * for the page.
 *
 * The routers that own the URL are read first, and the first that says
 * is the page's: Next.js, React Router's and Remix's router on the window,
 * TanStack Router and Backbone. Only where none
 * says are the routers of the apps mounted on the page read, Vue Router's
 * and React Router's on React's fibers, and only where they agree. A
 * widget with a router of its own, such as a help panel on React Router
 * in a Vue app, then makes the page say nothing, rather than its template
 * standing for the page.
 */
export function servedTemplate(document: Document): string | undefined {
  return served(document)?.path;
}

/**
 * servedTemplate, with the routes the router has now where they say which
 * is the step's after a release writes it another way: Vue Router's and
 * React Router 5's, whose parameter may say what it matches (sameTemplate
 * in engine-core). A look reads this.
 */
export function served(document: Document): ServedTemplate | undefined {
  for (const read of [nextServed, dataRouterServed, tanstackServed, backboneServed]) {
    const path = attempt(() => read(document));
    if (path !== undefined) return { path };
  }
  const apps = attempt(() => appsOn(document, true));
  if (apps === undefined) return undefined;
  return agreed([
    ...(attempt(() => vueServed(document, apps.vue)) ?? []),
    ...(attempt(() => fiberServed(document, apps.react)) ?? []),
  ]);
}

/** The first where every one of them has the same template, and undefined where they differ or there are none. */
function agreed(templates: readonly ServedTemplate[]): ServedTemplate | undefined {
  const [first] = templates;
  return templates.every(({ path }) => path === first?.path) ? first : undefined;
}

/**
 * Next.js's template, which takes a few lines to read.
 *
 * - The pages router keeps the page's template at `next.router.pathname`
 *   as it routes. Where the page has no router to read, the data block
 *   names the page the server rendered: /projects/new on the New project
 *   form, /projects/[slug] on a project's page.
 * - The app router rewrites the tree in `history.state` on every
 *   navigation, and the template is its folders (nextAppSegments). A
 *   look reads no more of it, which keeps what the snippet loads small:
 *   the parameters' values and the fixed folders 16.4 lists beside them
 *   are read at capture (nextAppRoute).
 *
 * Measured on production builds of Next.js 14.2, 15.5 and 16.4 (ODUX-149,
 * ODUX-150): on /projects/new the app router says /projects/new, and on the
 * People page of a team named admin, /[team]/[page].
 */
function nextServed(document: Document): string | undefined {
  const page =
    get(document.defaultView, "next", "router", "pathname") ?? get(nextData(document), "page");
  if (typeof page === "string") return page;
  const segments = nextAppSegments(document);
  if (segments === undefined) return undefined;
  let path = "";
  for (const segment of segments) {
    if (typeof segment === "string") path += `/${segment}`;
    else {
      const [name, , kind] = segment;
      if (typeof name !== "string" || typeof kind !== "string") return undefined;
      path += `/${folderOf(name, kind)}`;
    }
  }
  return path || "/";
}

/**
 * Whether a router's own location is the page's: the page's path, below
 * where the app is served, or its hash's route. Where the router
 * keeps a location of its own, as a MemoryRouter in a widget does, or
 * still holds the one before a navigation the URL has made, it isn't.
 * Compared decoded, as the routers keep it, and with no slash at the end.
 */
function atUrl(document: Document, pathname: unknown): boolean {
  if (typeof pathname !== "string") return false;
  const bare = (path: string) => decode(path).replace(/\/+$/, "");
  const own = bare(pathname);
  const { pathname: path, hash } = document.location;
  return bare(path).endsWith(own) || bare(hash.replace(/^#/, "").split("?")[0] ?? "") === own;
}

/** What a read returns, or undefined where a page's object throws as it's read. */
function attempt<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** What Next.js's pages router wrote into the page's data block, read once for each block. */
function nextData(document: Document): unknown {
  const block = document.getElementById("__NEXT_DATA__");
  if (block === null) return undefined;
  if (!parsed.has(block)) parsed.set(block, JSON.parse(block.textContent || "0"));
  return parsed.get(block);
}

/**
 * The data blocks already read. A block holds the page's props, which can
 * be large, and Next.js never rewrites it, so it is parsed once.
 */
const parsed = new WeakMap<Element, unknown>();

/**
 * Next.js's app router. It keeps the tree of the route on screen in
 * `history.state`, so that the back button can restore it, and rewrites it
 * on every navigation. On /projects/acme-website/settings, as Next.js 14.2
 * and 15.5 write it:
 *
 *   ["", { children: ["projects", { children: [["slug", "acme-website", "d"],
 *     { children: ["settings", { children: ["__PAGE__", {}] }] }] }] }]
 *
 * Next.js 16.4 wraps it as `{ tree, renderedSearch }` and adds to each
 * entry. Each entry is a segment and the routes below it. A parameter is
 * its name, the value it matched as the URL writes it, and its kind: `d`
 * for one segment, `c` for a catch-all and `oc` for an optional one,
 * whose value is every segment it matched joined by slashes. The kinds of
 * an intercepted route start with the same letters.
 *
 * Only `children` is followed: any other key is a parallel slot such as
 * `@modal`, which the URL doesn't name. A route group, `(marketing)`, is
 * in the tree and not in the URL, and the marker of an intercepting route,
 * as in `(.)photo`, is in neither.
 *
 * Nothing on the page lists an app router's routes, so the template read
 * when a step is looked for is what keeps it off /projects/new
 * (servedTemplate, ODUX-149).
 */
function nextAppTemplates(document: Document): RouteTemplate[] {
  const route = nextAppRoute(document);
  if (route === undefined) return [];
  const { path, params } = route;
  return [{ path: `/${path.join("/")}`, params, byPath: true }];
}

/**
 * The route in Next.js's app router tree (nextAppTemplates): its
 * segments, each parameter as the app's folder names it, and the value
 * each matched. Undefined where the page has no tree, or one this doesn't
 * read.
 */
function nextAppRoute(
  document: Document,
): { path: string[]; params: Record<string, unknown> } | undefined {
  const segments = nextAppSegments(document);
  if (segments === undefined) return undefined;
  const path: string[] = [];
  const params: Record<string, unknown> = {};
  for (const segment of segments) {
    if (typeof segment === "string") {
      path.push(segment);
      continue;
    }
    const [name, value, kind] = segment;
    if (typeof name !== "string" || typeof value !== "string" || typeof kind !== "string") {
      return undefined;
    }
    path.push(folderOf(name, kind));
    params[name] = /^o?c/.test(kind) ? value.split("/").filter(Boolean).map(decode) : decode(value);
  }
  return { path, params };
}

/**
 * The segments of the route in Next.js's app router tree that the URL
 * names, in its order: each fixed folder's name, and each parameter's
 * entry as the tree keeps it (nextAppTemplates). Undefined where the page
 * has no tree.
 */
function nextAppSegments(document: Document): (string | unknown[])[] | undefined {
  const kept = get(document.defaultView, "history", "state", "__PRIVATE_NEXTJS_INTERNALS_TREE");
  const top = listOf(get(kept, "tree") ?? kept);
  if (top.length === 0) return undefined;
  const segments: (string | unknown[])[] = [];
  for (let tree = top; tree.length > 0; tree = listOf(get(tree[1], "children"))) {
    const segment = tree[0];
    if (typeof segment !== "string") segments.push(listOf(segment));
    else if (segment.startsWith("__PAGE__") || segment === "__DEFAULT__") break;
    else {
      const text = segment.replace(/^(\(\.{1,3}\))+/, "");
      if (text !== "" && !/^\(.*\)$/.test(text)) segments.push(text);
    }
  }
  return segments;
}

/** A parameter's folder in the app, by its kind: [slug], [...slug] or [[...slug]]. */
function folderOf(name: string, kind: string): string {
  if (kind.startsWith("oc")) return `[[...${name}]]`;
  return /^o?c/.test(kind) ? `[...${name}]` : `[${name}]`;
}

function reactRouterTemplates(document: Document): RouteTemplate[] {
  return dataRouters.map((name) => {
    const router = get(document.defaultView, name);
    const template = joined(listOf(get(router, "state", "matches")));
    return withHistory(template, router);
  });
}

/** Where React Router in framework mode and Remix 2 keep their router on the window. */
const dataRouters = ["__reactRouterDataRouter", "__remixRouter"];

/**
 * The template of React Router's or Remix's router on the window, from its
 * matches, where the last of them matched the page's location. Each match
 * keeps the path it matched, below the router's basename.
 */
function dataRouterServed(document: Document): string | undefined {
  for (const name of dataRouters) {
    const matches = listOf(get(document.defaultView, name, "state", "matches"));
    const { path } = joinedMatches(matches);
    if (path !== undefined && atUrl(document, get(matches.at(-1), "pathname"))) return path;
  }
  return undefined;
}

/**
 * The template, marked routed by path where the router's history says so.
 * A history builds a link with `createHref`, which React Router, its
 * history package and TanStack Router document as public and which changes
 * nothing: a hash history's link to the app's home is `#/`, and a
 * browser history's is `/`. It is the only way either says which it is.
 * React Router's and TanStack's are given a path, and the history package
 * that React Router 5 uses a location; each takes the other's form too.
 */
function withHistory(template: RouteTemplate, history: unknown): RouteTemplate {
  // A history that throws as it's asked says nothing, and the template is
  // still read.
  try {
    const link = call(history, "createHref", { pathname: "/" });
    const home = typeof link === "string" ? link : call(history, "createHref", "/");
    if (typeof home === "string" && !home.includes("#")) return { ...template, byPath: true };
  } catch {
    // Nothing said.
  }
  return template;
}

/**
 * React Router's matches as one template: one match for each nested route,
 * the layout's `projects/:slug`, then the page's `settings`. A path with
 * a leading slash starts over. A parent that hands the rest of the path to
 * routes declared inside its own component ends in a splat, `projects/*`,
 * which the child's path then spells out.
 */
function joined(matches: readonly unknown[]): RouteTemplate {
  const { path, params } = joinedMatches(matches);
  return { path, params };
}

/** The whole path of React Router's matches (joined), and what the last matched. */
function joinedMatches(matches: readonly unknown[]): { path: string | undefined; params: unknown } {
  let path: string | undefined;
  let params: unknown;
  for (const match of matches) {
    const part = get(match, "route", "path");
    if (typeof part === "string") {
      path = part.startsWith("/") ? part : `${(path ?? "").replace(/\/?\*$/, "")}/${part}`;
    }
    params = get(match, "params");
  }
  return { path, params };
}

/** Whether a fiber's children are `<Route>` elements, as `<Routes>` and `<Switch>` have. */
function routeElements(fiber: unknown): unknown[] {
  const children = get(fiber, "memoizedProps", "children");
  const list = (Array.isArray(children) ? children : [children]).flat();
  const isRoute = (child: unknown) =>
    typeof get(child, "type") !== "string" &&
    (typeof get(child, "props", "path") === "string" || get(child, "props", "index") === true);
  return list.some(isRoute) ? list : [];
}

/** The nearest fiber above this one whose children are `<Route>` elements: a `<Switch>` or `<Routes>`. */
function routesAbove(fiber: unknown): unknown {
  for (let at = get(fiber, "return"); at; at = get(at, "return")) {
    if (routeElements(at).length > 0) return at;
  }
  return undefined;
}

/**
 * React Router outside framework mode, which is how most apps use it:
 * `<BrowserRouter>` with `<Routes>`, or `createBrowserRouter` with
 * `<RouterProvider>`. Neither sets anything on the window. The router hands
 * the route to its components through a React context, and React keeps
 * every context's value on its fibers, the tree it renders from. React hangs
 * that tree on the element the app is mounted on: as `_reactRootContainer`
 * for an app mounted with `ReactDOM.render`, and under a key that starts
 * `__reactContainer` for one mounted with `createRoot`.
 *
 * - React Router 6 and later give each route's element the matches down to
 *   it, as `{ matches: [{ route: { path }, params }] }`. The longest list
 *   is the page's.
 * - React Router 5 gives each `<Route>` its own match, with the whole
 *   path, as `{ history, location, match: { path, params } }`. The longest
 *   path is tried first.
 *
 * The walk is a loop, not a recursion, since a big app's tree is thousands
 * of fibers deep.
 */
function reactFiberTemplates(document: Document): RouteTemplate[] {
  const { longest, navigator, fives } = fiberRoutes(appsOn(document).react);
  const templates = fives.map(({ path, params, history }) =>
    withHistory({ path, params }, history),
  );
  return [withHistory(joined(longest), navigator), ...templates];
}

/**
 * React Router's template on React's fibers, as reactFiberTemplates reads
 * it, where the router's location is the page's: the longest matches of
 * React Router 6 and later, and the longest path of React Router 5's, with
 * the paths of the `<Switch>` it is in, which may say what a parameter
 * matches (served).
 */
function fiberServed(document: Document, tops: readonly unknown[]): ServedTemplate[] {
  if (tops.length === 0) return [];
  const { longest, fives } = fiberRoutes(tops);
  const { path } = joinedMatches(longest);
  const found: ServedTemplate[] = [];
  if (path !== undefined && atUrl(document, get(longest.at(-1), "pathname"))) found.push({ path });
  const five = fives.find(({ location }) => atUrl(document, get(location, "pathname")));
  if (five) {
    const holder = routesAbove(five.fiber);
    const routes = routeElements(holder).flatMap((element) =>
      [get(element, "props", "path")].flat(),
    );
    found.push({ path: five.path, routes: routes.filter((route) => typeof route === "string") });
  }
  return found;
}

/** What React Router keeps on React's fibers, as reactFiberTemplates reads it. */
interface FiberRoutes {
  /** React Router 6 and later's longest matches, which are the page's. */
  readonly longest: unknown[];
  /**
   * What React Router 6 and later navigate with: the router's history, or
   * the data router's own, which builds a link as a history does.
   */
  readonly navigator: unknown;
  /** React Router 5's match for each `<Route>`, the longest path first. */
  readonly fives: {
    readonly fiber: unknown;
    readonly path: string;
    readonly params: unknown;
    readonly history: unknown;
    readonly location: unknown;
  }[];
}

/** Walks the trees from each top fiber (appsOn) for React Router's contexts. */
function fiberRoutes(tops: readonly unknown[]): FiberRoutes {
  let longest: unknown[] = [];
  let navigator: unknown;
  const fives: FiberRoutes["fives"] = [];
  for (const top of tops) {
    let fiber = top;
    while (fiber !== undefined && fiber !== null) {
      const value = get(fiber, "memoizedProps", "value");
      const matches = listOf(get(value, "matches"));
      // Another library's context may hold a list called matches too.
      const routed = matches.length > 0 && matches.every(hasRoute);
      if (routed && matches.length > longest.length) longest = matches;
      navigator ??= get(value, "navigator") ?? undefined;
      const path = get(value, "match", "path");
      const history = get(value, "history");
      if (typeof path === "string" && history !== undefined) {
        const params = get(value, "match", "params");
        fives.push({ fiber, path, params, history, location: get(value, "location") });
      }
      // The last route's element is the page's content, most of the tree,
      // and holds no route of the router's: its outlet is empty. Only a
      // route that ends in a splat renders routes declared inside its
      // component (joined), so below any other the walk goes no further.
      // Measured on the invoices page rendered by React under a route, 5,000
      // elements with the CPU throttled six times: the whole walk took
      // 1.7 ms, and this one too little to measure.
      const last = routed && get(value, "outlet") === null ? matches.at(-1) : undefined;
      const lastPath = last === undefined ? undefined : get(last, "route", "path");
      const leaf = last !== undefined && !(typeof lastPath === "string" && lastPath.endsWith("*"));
      let next = leaf ? undefined : get(fiber, "child");
      // No child: on to the next sibling, of this fiber or of the nearest
      // parent that has one. The top has no parent and no sibling.
      for (let at: unknown = fiber; !next && at; at = get(at, "return")) next = get(at, "sibling");
      fiber = next;
    }
  }
  const length = ({ path }: { path: string }) => path.split("/").length;
  fives.sort((one, other) => length(other) - length(one));
  return { longest, navigator, fives };
}

/**
 * The apps mounted on the page, from one pass over its elements: the
 * owners of Vue Router's `$route` (vueTemplates), and the top fiber of
 * each React tree (reactFiberTemplates).
 *
 * React hangs its tree on the element the app is mounted on: as
 * `_reactRootContainer` for an app mounted with `ReactDOM.render`, and
 * under a key that starts `__reactContainer` for one mounted with
 * `createRoot`. The fiber the key holds was the tree's first. The root it
 * belongs to says which tree is on screen now.
 *
 * Vue's `app.mount()` also marks the element it mounts on with
 * `data-v-app`, but an app that hydrates what a server rendered, as Nuxt's
 * does, isn't marked (measured on Nuxt 4.6), so the app is looked for on
 * every element.
 */
function appsOn(document: Document, kept = false): { vue: unknown[]; react: unknown[] } {
  const known = kept ? appElements.get(document) : undefined;
  if (known?.every((element) => element.isConnected)) {
    const apps = appsIn(known);
    if (apps.vue.length + apps.react.length > 0) return apps;
  }
  const elements = Array.from(document.querySelectorAll("*"));
  const apps = appsIn(elements);
  if (apps.on.length > 0) appElements.set(document, apps.on);
  else appElements.delete(document);
  return apps;
}

/**
 * The elements each document's apps were last found on (appsOn). A look
 * reads them again from these, which costs nothing that grows with the
 * page, and passes over the page again where one has left it or none holds
 * an app any more. A pass took 2.4 ms on the invoices page, 5,000 elements
 * with the CPU throttled six times, so it is paid on a page's first look,
 * not on each. An app mounted later beside them, such as a widget, is
 * found at the next pass: until then the page's template is read from the
 * apps found, as before the widget was there.
 */
const appElements = new WeakMap<Document, Element[]>();

/** The apps on these elements (appsOn), and the elements they were found on. */
function appsIn(elements: readonly Element[]): { vue: unknown[]; react: unknown[]; on: Element[] } {
  const vue: unknown[] = [];
  const react: unknown[] = [];
  const on: Element[] = [];
  let component: unknown;
  for (const element of elements) {
    // Each framework sets its own property on the element, and an element
    // has none of its own otherwise. So its own names are read once, which
    // is quicker than asking for each property on every element: a name
    // an element doesn't have is looked for up its whole prototype chain.
    // Measured on the invoices page, 5,000 elements with the CPU throttled
    // six times: 1.9 ms for the names, and 2.0 ms more for three lookups.
    const found = vue.length + react.length + (component === undefined ? 0 : 1);
    for (const name of Object.getOwnPropertyNames(element)) {
      if (name === "__vue_app__") vue.push(get(element, name, "config", "globalProperties"));
      // Vue 2 leaves `__vue__` null on an element a component has left.
      // Every component's element has one: the first is the app's.
      else if (name === "__vue__") component ??= get(element, name) ?? undefined;
      else if (name === "_reactRootContainer") {
        react.push(get(element, name, "_internalRoot", "current"));
      } else if (name.startsWith("__reactContainer")) {
        react.push(get(element, name, "stateNode", "current"));
      }
    }
    if (vue.length + react.length + (component === undefined ? 0 : 1) > found) on.push(element);
  }
  if (component !== undefined) vue.push(component);
  return { vue: vue.filter(Boolean), react: react.filter(Boolean), on };
}

function hasRoute(match: unknown): boolean {
  return get(match, "route") !== undefined;
}

/**
 * TanStack Router, whose router is on the window in a production build. It
 * writes a parameter as `$slug` or `{$slug}`, an optional one as
 * `{-$locale}`, and what is left of the path as `$`, whose value it
 * keeps under `*`. The last match holds the whole path. A segment that
 * mixes text with a parameter, `report-{$year}`, never fits.
 */
function tanstackTemplates(document: Document): RouteTemplate[] {
  const router = get(document.defaultView, "__TSR_ROUTER__");
  const match = listOf(get(router, "state", "matches")).at(-1);
  const path = get(match, "fullPath");
  if (typeof path !== "string") return [];
  const template = { path: tanstackPath(path), params: get(match, "params") };
  return [withHistory(template, get(router, "history"))];
}

/** TanStack Router's template, as tanstackTemplates reads it, where its last match is the page's location. */
function tanstackServed(document: Document): string | undefined {
  const match = listOf(get(document.defaultView, "__TSR_ROUTER__", "state", "matches")).at(-1);
  const path = get(match, "fullPath");
  return typeof path === "string" && atUrl(document, get(match, "pathname"))
    ? tanstackPath(path)
    : undefined;
}

/** A TanStack Router path in the syntax fitTemplate reads: `$slug` is `:slug`, and a last `$` is `*`. */
function tanstackPath(path: string): string {
  return path
    .split("/")
    .map((segment) => {
      const [, optional, braced, bare] = /^\{(-?)\$(\w+)\}$|^\$(\w*)$/.exec(segment) ?? [];
      if (braced !== undefined) return `:${braced}${optional === "-" ? "?" : ""}`;
      if (bare !== undefined) return bare === "" ? "*" : `:${bare}`;
      // A parameter with a prefix or a suffix, report-{$year}, in the
      // braces a mixed segment is read in (innerParameters).
      return segment.replace(/\{\$(\w+)\}/g, "{$1}");
    })
    .join("/");
}

/** Vue Router, on each app mounted on the page (appsOn). */
function vueTemplates(document: Document): RouteTemplate[] {
  return appsOn(document).vue.map((owner) => {
    const route = get(owner, "$route");
    // One record for each nested route, each with its whole path.
    const record = listOf(get(route, "matched")).at(-1);
    const router = get(owner, "$router");
    const path = get(record, "path");
    // Vue Router 4 and later keep the history the app made the router
    // with, whose base holds the `#` of a hash history, and Vue Router 3
    // its mode.
    const base = get(router, "options", "history", "base");
    const mode = get(router, "mode");
    const byPath = typeof base === "string" ? !base.includes("#") : mode === "history";
    return { path, params: get(route, "params"), ...(byPath ? { byPath: true as const } : {}) };
  });
}

/**
 * Vue Router's template on each app (vueTemplates), where its route is
 * the page's location, with the paths of every record the router has,
 * which may say what a parameter matches (served). The route's path leaves
 * out the base the app is served under.
 */
function vueServed(document: Document, owners: readonly unknown[]): ServedTemplate[] {
  return owners.flatMap((owner) => {
    const route = get(owner, "$route");
    const path = get(listOf(get(route, "matched")).at(-1), "path");
    if (typeof path !== "string" || !atUrl(document, get(route, "path"))) return [];
    const router = get(owner, "$router");
    // getRoutes is documented by Vue Router 3 and 4 and later.
    const routes = listOf(call(router, "getRoutes")).map((record) => get(record, "path"));
    return [{ path, routes: routes.filter((route) => typeof route === "string") }];
  });
}

/**
 * Backbone's router. It routes in the hash unless the app asks for
 * `pushState`, and writes the route with no slash, `#search/kiwis`, while
 * reading one written `#/search/kiwis` as the same. Nothing in such a hash
 * tells it from a link to a section, so the router is what says it is a
 * route (ODUX-127). Asked for `pushState`, it routes by the path below the
 * app's `root`, and its template is the path's, like any other router's.
 *
 * `Backbone.history.handlers` holds one regular expression for each route
 * the app's routers declared, the newest first, made from a route such as
 * `search/:query` or `docs/*path`. Backbone runs the first that matches,
 * so the first that matches is the page's. What each group matched says
 * which segments are parameters: one that is a whole segment is a
 * parameter, and one that spans several is a splat, which says nothing of
 * any one of them. A hash no handler matches isn't a route of the app's:
 * Backbone leaves it alone, as it does a link to a section.
 *
 * The handlers keep no names, so a parameter is named by its place: `:1`
 * is the first group.
 *
 * Checked on Backbone 1.6, which route-template.test.ts runs for real. An
 * app that bundles Backbone and sets no `window.Backbone` leaves nothing to
 * read, and its developer states the route (route-attribute.ts).
 */
function backboneTemplates(document: Document): RouteTemplate[] {
  const route = backboneMatch(document);
  if (route === undefined) return [];
  const { path, params, byPath } = route;
  return [byPath ? { path, params, byPath } : { path, params, inHash: true }];
}

/** Backbone's template, as backboneTemplates reads it. */
function backboneServed(document: Document): string | undefined {
  return backboneMatch(document)?.path;
}

/**
 * The route Backbone's history matches the page to (backboneTemplates): its
 * template, what each parameter matched, and whether it routes by the
 * path.
 */
function backboneMatch(
  document: Document,
): { path: string; params: Record<string, unknown>; byPath: boolean } | undefined {
  const view = document.defaultView;
  const history = get(view, "Backbone", "history");
  if (get(view, "Backbone", "History", "started") !== true || !view) return undefined;
  // Both are set by `start`: whether it routes by the path, or in the hash.
  const byPath = get(history, "_usePushState") === true;
  if (!byPath && get(history, "_wantsHashChange") !== true) return undefined;
  const root = get(history, "root");
  // What Backbone matches its routes against: the path below the app's
  // root, or the hash without its `#`, a slash after it, or a query inside.
  const [fragment = ""] = byPath
    ? [view.location.pathname.slice(typeof root === "string" ? root.length : 1)]
    : view.location.hash.replace(/^#\/?/, "").split("?");
  const handlers = listOf(get(history, "handlers"));
  for (const handler of handlers) {
    const route = get(handler, "route");
    if (Object.prototype.toString.call(route) !== "[object RegExp]") continue;
    const { source, flags } = route as RegExp;
    // With `d`, a match says where each group matched.
    const groups = new RegExp(source, flags.includes("d") ? flags : `${flags}d`).exec(fragment);
    if (!groups?.indices) continue;
    const path: string[] = [];
    const params: Record<string, unknown> = {};
    let at = 0;
    for (const segment of fragment.split("/")) {
      const [start, end] = [at, at + segment.length];
      at = end + 1;
      if (segment === "") continue;
      const group = groups.indices.findIndex(
        (span, index) => index > 0 && span !== undefined && span[0] <= start && span[1] >= end,
      );
      const [from, to] = groups.indices[group] ?? [];
      if (group < 0) path.push(segment);
      else if (from === start && to === end) {
        path.push(`:${group}`);
        params[group] = decode(segment);
      } else if (!path.includes(`:${group}*`)) {
        path.push(`:${group}*`);
        params[group] = fragment.slice(from, to);
      }
    }
    return { path: path.join("/"), params, byPath };
  }
  return undefined;
}

/**
 * One segment of a template that is a parameter: `[slug]`, `[...path]` and
 * `[[...path]]` in Next.js, `:slug`, `:slug?`, `:path+`, `:path*` and
 * `:id(\d+)` in Vue Router, `:slug`, `:slug?` and `*` in React Router. The
 * groups are the bracketed name's dots, the bracketed name, the name after
 * a colon, its modifier, and the `*`.
 */
const parameter = /^(?:\[\[?(\.{3})?([^\]]+)\]\]?|:([\w-]+)(?:\(.*\))?([?*+])?|(\*))$/;

/**
 * Fits the template to the page's path, given as its segments. The result
 * has one entry for each segment: `:slug` for a parameter, the segment
 * itself where the template fixes its text, and undefined where the
 * template doesn't say.
 *
 * The template is matched to the end of the path. What comes before it is
 * where the app is served, which the template leaves out: with Next.js's
 * `basePath` and a locale, /projects/[slug]/settings is the page at
 * /app/fr/projects/acme-website/settings.
 *
 * Undefined when the template isn't this path's, so nothing is taken from
 * it. Each fixed segment must be the path's, and each parameter's value too,
 * whatever the case, as Vue Router and React Router match them. The values
 * are what turns down a template that has gone
 * stale: loaded on /acme/people, Next.js's `__NEXT_DATA__` says
 * /[team]/[page] for good, and after a click through to /admin/settings its
 * two parameters would fit that path as well as any. When Next.js exported
 * the page as static HTML, it holds no values at all, and is turned down
 * too.
 *
 * A parameter that matches many segments, such as a docs page's
 * `[...path]` or a file browser's `*`, says nothing about any one of them,
 * so each is left to the caller. React Router's optional `edit?` never
 * fits.
 *
 * A parameter inside a segment, as Vue Router's `team-:name` or TanStack
 * Router's `report-{$year}`, is read in braces (innerParameters): `team-{name}`
 * fits team-acme and becomes `team-:name`, which the route pattern holds
 * (segmentFits in engine-core). Where the pattern couldn't read the
 * parameter back, as in `Order{id}`, whose `:id` would follow a letter, or
 * where the pattern wouldn't match the page it was captured on, the segment
 * stays as the page writes it.
 */
export function fitTemplate(
  template: RouteTemplate,
  segments: readonly string[],
): (string | undefined)[] | undefined {
  return fitAt(template, segments)?.fitted;
}

/**
 * fitTemplate's fit, with the segment the template starts at: the
 * segments before it are where the app is served.
 */
export function fitAt(
  { path, params }: RouteTemplate,
  segments: readonly string[],
): { fitted: (string | undefined)[]; start: number } | undefined {
  if (typeof path !== "string") return undefined;
  // For each of the path's last segments, what it must be and what it
  // becomes: [text] for fixed text, which stays as the path writes it,
  // [value, ":name"] for a parameter, [] for one of many.
  const expected: [must?: string, becomes?: string][] = [];
  for (const text of path.split("/").filter(Boolean)) {
    const [, dots, bracketed, colon, modifier, splat] = parameter.exec(text) ?? [];
    const name = bracketed ?? colon ?? splat;
    // Vue Router 3 names what its `*` matched pathMatch.
    const value = name && (get(params, name) ?? (splat && get(params, "pathMatch")));
    const inner = name === undefined ? innerParameters(text) : text;
    if (name === undefined && /\{\w+\}/.test(inner)) {
      const inside = bracedSegment(inner, params);
      if (!inside) return undefined;
      expected.push(inside);
    } else if (name === undefined) {
      expected.push([text]);
    } else if ((dots ?? splat) !== undefined || modifier === "*" || modifier === "+") {
      const matched = typeof value === "string" ? value.split("/").filter(Boolean) : listOf(value);
      expected.push(...matched.map((): [] => []));
    } else if (typeof value === "string" && value !== "") {
      expected.push([value, `:${name}`]);
    } else if (modifier !== "?") {
      return undefined;
    }
  }
  const before = segments.length - expected.length;
  const fitted: (string | undefined)[] = [];
  const fits = segments.every((segment, index) => {
    const [must, becomes] = expected[index - before] ?? [];
    // A parameter inside a segment is kept only where the pattern it makes
    // matches this page's own segment, as the URL writes it.
    const keeps = becomes !== undefined && segmentFits(becomes, segment);
    fitted.push(must === undefined ? undefined : keeps ? becomes : segment);
    return must === undefined || decode(segment).toLowerCase() === must.toLowerCase();
  });
  return before >= 0 && fits ? { fitted, start: before } : undefined;
}

/**
 * A segment of a template with each parameter that sits inside it written
 * in braces: Vue Router's `team-:name` becomes `team-{name}`, which
 * bracedSegment reads.
 *
 * Vue Router 4 and 3 and React Router 5 match a parameter inside a
 * segment, and so does TanStack Router, as `report-{$year}`
 * (tanstackPath). A parameter was taken only where it was a whole segment,
 * so `/teams/team-acme` under `/teams/team-:name` stayed as the page
 * writes it, and a step captured there showed nothing on
 * `/teams/team-globex`, where a selector finds its button (ODUX-144,
 * agreed 17 Nov 2026). Measured on each of those routers, run for real: 16
 * of 16 looks right with the rule, against 12, and no wrong element,
 * against 4 with no flag, as `/reports/report-2024` was stored as
 * `/reports/:id` and showed on `summary-2025`.
 *
 * A parameter counts after a character that is no letter, digit or
 * colon, and where nothing that changes what it matches follows it: `(`,
 * `?`, `*` or `+`. The pattern reads it back by the same rule (route.ts
 * in engine-core). bracedSegment checks it by the value the router
 * matched, so a template that has gone stale is still turned down. React
 * Router 6 and later and Next.js match only whole segments: a template of
 * theirs that holds one matched no such value, so it is turned down too.
 */
function innerParameters(text: string): string {
  return text.replace(/([^A-Za-z0-9:]):([A-Za-z_]\w*)(?![\w(?*+])/g, "$1{$2}");
}

/**
 * A segment with parameters in braces (innerParameters): what the page's
 * segment must be, with each parameter's value in its place, and the
 * segment as the route pattern writes it, `team-:name`. Undefined where a
 * parameter matched nothing.
 *
 * The pattern's form is left out where the pattern couldn't read it back
 * (segmentFits in engine-core): a parameter that starts a segment with text
 * after it, as `{id}.pdf`, would make the whole segment one parameter, and
 * one after a letter, a digit, a colon or another parameter, as `Order{id}`,
 * would be text.
 */
function bracedSegment(
  text: string,
  params: unknown,
): [must: string, becomes?: string] | undefined {
  let matched = true;
  const must = text.replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = get(params, name);
    if (typeof value !== "string" || value === "") matched = false;
    return String(value);
  });
  if (!matched) return undefined;
  const whole = /^\{\w+\}$/.test(text);
  const readable = Array.from(text.matchAll(/\{\w+\}/g)).every(({ 0: braces, index }) => {
    const before = text[index - 1];
    const after = text[index + braces.length];
    return (
      before !== undefined &&
      !/[A-Za-z0-9:}]/.test(before) &&
      (after === undefined || !/\w/.test(after))
    );
  });
  return whole || readable ? [must, text.replace(/\{(\w+)\}/g, ":$1")] : [must];
}

/** A segment as the router compares it. One it can't decode stays as written. */
function decode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** A property, or a property of a property, of something that may be anything. */
function get(from: unknown, ...keys: string[]): unknown {
  let value = from;
  for (const key of keys) {
    if (value === null || (typeof value !== "object" && typeof value !== "function")) return;
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

/** Calls a method of something that may be anything. Undefined where it has none. */
function call(on: unknown, method: string, ...args: unknown[]): unknown {
  const found = get(on, method);
  if (typeof found !== "function") return undefined;
  const result: unknown = Reflect.apply(found, on, args);
  return result;
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? (value as unknown[]) : [];
}
