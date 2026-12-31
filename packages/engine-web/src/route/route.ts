import { readsAsId, routeMatches, type ServedTemplate } from "@odux/engine-core";
import { frameOf } from "../dom/dom.ts";
import {
  fitStatedRoute,
  segmentsOf,
  statedRoutes,
  type StatedSegments,
} from "./route-attribute.ts";
import { fitAt, readRouteTemplates, served, type RouteTemplate } from "./route-template.ts";

/**
 * The route a fingerprint's routePattern is matched against: the page's
 * own, or a same-origin iframe's own, such as an embedded help article.
 *
 * It is the URL's path, then its query, then its hash as a route
 * (wholeHash), then the query inside a hash that starts `#/`, as
 * /admin.php?page=billing#/invoices?sort=asc. Each query is passed on whole
 * and decides nothing by itself: a pattern matches whatever it holds unless
 * it states a parameter (routeMatches in engine-core). A hash with no slash
 * is passed on too, and counts only to a pattern that states one.
 *
 * The hash's query is passed on for an app that names its pages there, as
 * /app/#/admin?page=settings/billing, whose developer states the parameter
 * that does (route-attribute.ts). It was cut, so every page of such an app
 * had one route, and a step captured on General's Save changes showed on
 * Billing's, on its score and with no flag (ODUX-140).
 *
 * So the route may hold what a sign-in returned in the hash, as
 * #access_token=…. It is compared with the step's pattern and goes
 * nowhere else. An event sent from a look must carry the pattern, never the
 * route.
 *
 * An about:blank or srcdoc iframe has no URL of its own. Rich-text editors
 * and embedded widgets write their content into one, and it belongs to the
 * page around it, so it takes that page's route. A document with no location
 * at all, such as one from DOMParser, has no route.
 */
export function routeOf(document: Document, around?: string): string | undefined {
  // Typed as always present, but null for a document no window shows.
  const location = document.location as Location | null;
  if (location === null || location.protocol === "about:") return around;
  const pairs = hashQuery(location.hash);
  const hash = wholeHash(location.hash);
  // A query on an empty route stays in the hash, never the path's.
  const inside = pairs.length > 0 ? `${hash || "#/"}?${pairs.join("&")}` : hash;
  return location.pathname + location.search + inside;
}

/**
 * The route in a URL's hash, as `#/settings/billing`, or nothing where the
 * hash isn't one.
 *
 * An app that routes in the hash has one path for all its pages:
 * /#/settings/general and /#/settings/billing. Vue Router's hash mode, React
 * Router's hash router and Angular's useHash all write the route after
 * `#/`, and AngularJS after `#!/`. With the path alone as the route, every
 * step of such an app was looked for on every page. Measured on the
 * hash-route case page (ODUX-126): a step captured on General's Save changes
 * showed on Billing's, on the engine's own score and unflagged, and two more
 * looks followed the recorded selector to another page's button.
 *
 * - Only a hash that starts `#/` or `#!/` is a route by itself. Any other
 *   is one only where something states it, so a step captured on /docs
 *   still shows on /docs#install, and on the #access_token=… a sign-in
 *   returns to. Some apps do route in a hash with no slash, as Gmail's
 *   #settings/general and the #Shell-home of a launchpad we call Larkspur
 *   (a codename), and nothing in such a
 *   hash tells it from a link to a section. Taking every hash that names
 *   no element for a route was measured: it hid a step on
 *   /docs#removed-section, a link to a section that is gone. So a hash with
 *   no slash is a route where the app's developer states it
 *   (route-attribute.ts) or its router matches it (Backbone's, in
 *   route-template.ts), and wholeHash below
 *   carries it for a pattern that does (ODUX-127, agreed 17 Nov 2026).
 *   Measured on the hash-no-slash case page: stated, its 3 wrong elements
 *   in 4 looks become nothing.
 * - An empty route adds nothing: /app/#/ is /app/. React Router's hash
 *   router loads its home page at /app/ and comes back to it at /app/#/,
 *   so a step captured on either shows on both.
 * - A query inside the hash, as in #/search?q=shoes, is left out, as
 *   nothing says which of its parameters names a page. The page's route
 *   carries it after the route (routeOf), for a pattern that states one.
 *
 * The cost: a page that routes by path and opens an overlay under a hash
 * of the same shape, such as a photo at /gallery#/photo/3, is another route
 * while the overlay is open, and a step captured on /gallery isn't looked
 * for there. That holds only where nothing says the page is routed by its
 * path. Where the app's router or its developer does, the pattern ends
 * `#/*` (anyHash below).
 */
function hashRoute(hash: string): string {
  const route = /^#!?(\/[^?]*)/.exec(hash)?.[1] ?? "/";
  return route === "/" ? "" : `#${route}`;
}

/**
 * A URL's hash as the page's route carries it: the route after `#/`
 * (hashRoute), or else the whole of a hash with no slash, as
 * `#settings/general`, without the queries inside it.
 *
 * A hash with no slash is a route only to a pattern that states one
 * (routeMatches in engine-core), which capture stores only where the app's
 * developer states it (route-attribute.ts) or a router says so
 * (route-template.ts). To every other pattern it is a link to a section,
 * and ignored. So the page's route carries it, and the pattern decides.
 *
 * In such a hash, `&/` starts the route of an app inside the one before it,
 * and a query ends there (ODUX-142, agreed 17 Nov 2026). Larkspur's
 * launchpad names the app first and then what the app routes to, and opens
 * an app with a parameter in the app's part:
 * #PurchaseOrder-manage?plant=1000&/PurchaseOrders('4500000002') is the
 * route #PurchaseOrder-manage&/PurchaseOrders('4500000002'). Cut at the
 * first `?`, it was #PurchaseOrder-manage, the app's list: measured on the
 * real launchpad, a step stated on the list showed on that record's own
 * Delete. The router of Larkspur's UI framework writes a component inside
 * another the same way. Each part loses its own query.
 *
 * An empty route at the end adds nothing, as `#/` adds nothing (hashRoute).
 * The app's list is at #PurchaseOrder-manage when the launchpad opens it,
 * and at #PurchaseOrder-manage&/ once the app's own back button has routed
 * to it (measured on the real launchpad), so a step captured on either
 * shows on both. A query of the app's own is cut as above, so
 * #PurchaseOrder-manage&/?state=AS12 is the list too.
 */
function wholeHash(hash: string): string {
  if (/^#!?\//.test(hash)) return hashRoute(hash);
  const parts = hash.split("&/").map((part) => part.split("?")[0] ?? "");
  while (parts.length > 1 && parts.at(-1) === "") parts.pop();
  const route = parts.join("&/");
  return route.length > 1 ? route : "";
}

/**
 * The pattern's end for a page whose route is its path, whatever its hash
 * holds: `#/*` matches any route in the hash, and none (routeMatches).
 *
 * A gallery at /gallery opens each photo in an overlay at
 * /gallery#/photo/3, so that the back button closes it. The page is the
 * same and the step's element is on it, but the hash reads like a route,
 * and the step showed nothing there where every selector found its element
 * (the hash-overlay case page). So where the app's router fits the path, or
 * its developer states it, and the hash held no route when the step was
 * captured, the pattern ends `#/*` (ODUX-127, agreed 17 Nov 2026).
 *
 * - Only where something says the page is routed by its path. In an app
 *   with no router capture reads and no stated route, /app/ may be the
 *   home page of an app that routes in the hash, whose steps must not show
 *   on its other pages (hashRoute above).
 * - Only where the hash held no route at capture. One it did hold is kept,
 *   as before: the step may be on the overlay's own button, and the app
 *   may have real pages under `#/` beside a path the router fits.
 *
 * The cost, measured: an app that does both, routes by path and has real
 * pages under `#/` that no router capture reads states. A step captured
 * on the page with no hash is looked for on those pages too: on
 * /app#/settings/billing it showed on Billing's own Save changes, with no
 * flag, where it showed nothing before. A selector alone is wrong there
 * too. The app's developer states the hash's route to keep it apart.
 */
const anyHash = "#/*";

/**
 * The query inside a hash that starts `#/`, as its pairs, decoded:
 * page=settings/general in #/admin?page=settings/general. A hash with no
 * slash keeps no query (wholeHash).
 */
function hashQuery(hash: string): string[] {
  if (!/^#!?\//.test(hash)) return [];
  const at = hash.indexOf("?");
  return at < 0
    ? []
    : hash
        .slice(at + 1)
        .split("&")
        .filter(Boolean);
}

/**
 * The template the app's router served the document's page with, read
 * when a step is looked for (servedTemplate in route-template.ts). An
 * about:blank or srcdoc iframe has its page's, `around`, as it has its
 * route (routeOf).
 *
 * It is read the first time it is asked for, and kept, since only a step
 * captured with a template asks (onRoute in engine-core). A look at a step
 * with none reads no router, and one with a template reads them once for
 * all the page's candidates. Reading a page's apps means a pass over its
 * elements (appsOn in route-template.ts), so the look of a step captured
 * before there were templates, or on a page no router serves, costs what it
 * did.
 */
export function templateOf(
  document: Document,
  around?: () => ServedTemplate | undefined,
): () => ServedTemplate | undefined {
  let read: { readonly value: ServedTemplate | undefined } | undefined;
  return () => (read ??= { value: templateNow(document, around) }).value;
}

function templateNow(
  document: Document,
  around?: () => ServedTemplate | undefined,
): ServedTemplate | undefined {
  // Typed as always present, but null for a document no window shows.
  const location = document.location as Location | null;
  if (location === null || location.protocol === "about:") return around?.();
  return served(document);
}

/** templateOf for a document whose page may be around it, as routeFor finds the route. */
export function templateFor(document: Document): () => ServedTemplate | undefined {
  const frame = frameOf(document);
  return templateOf(document, frame ? templateFor(frame.ownerDocument) : undefined);
}

/**
 * The route of a document on its own, finding the page around an about:blank
 * or srcdoc iframe by climbing out of it. The candidate provider passes the
 * route down as it walks instead.
 */
export function routeFor(document: Document): string | undefined {
  const frame = frameOf(document);
  return routeOf(document, frame ? routeFor(frame.ownerDocument) : undefined);
}

/**
 * Whether the document's page is on a route the pattern matches: what a
 * flow's route rule asks before the flow starts (RouteRule in flow-schema).
 *
 * The pattern is in the syntax of a fingerprint's routePattern (routeMatches
 * in engine-core), and is held against the route a step on this page is
 * looked for on (routeFor above). So a rule and a step say "this page" the
 * same way: /settings/* is every page under the settings, /admin.php?page=billing
 * the one page that parameter names, and /app/#/invoices a page of an app
 * that routes in the hash. A document with no address is on no route.
 */
export function pageOnRoute(document: Document, pattern: string): boolean {
  const route = routeFor(document);
  return route !== undefined && routeMatches(pattern, route);
}

/**
 * The routePattern capture stores for an element of this document: the
 * route routeFor gives it, with each segment that names a record made a
 * parameter, so a step captured on one project's settings finds its element
 * on every project's.
 *
 * Where the app's router states the route's template, the template says
 * which segments those are (route-template.ts): on a page Next.js renders
 * from pages/projects/[slug]/settings, /projects/acme-website/settings
 * becomes /projects/:slug/settings. A segment the template fixes stays as
 * written, even one that looks like an id, such as the year in a page at
 * /reports/2024. Everything the template doesn't cover is left to
 * parameterizeRoute: the segments before it, where the app is served, and
 * those a parameter such as `[...path]` matched many of.
 *
 * A router that routes in the hash states the template of the hash's
 * route. Vue Router's hash mode says /projects/:slug/settings on
 * /app/#/projects/acme-website/settings, which becomes
 * /app/#/projects/:slug/settings. So a template is fitted to the hash's
 * route first, and to the path where none fits there. Backbone's router
 * says that it routes in the hash, and its template is fitted to a hash
 * with no slash too: #search/kiwis becomes #search/:1.
 *
 * Of the routers on the page, the first whose template fits and says
 * something is used. A page that Next.js serves from a catch-all route to
 * an app that routes with React Router has both, and the first says nothing.
 *
 * A template that fits the path says the page is routed by its path, so
 * the pattern ends `#/*` where the hash held no route at capture (anyHash
 * above).
 *
 * A parameter is never guessed from the page's links (decided 13 Nov 2026).
 * A sidebar that links to /globex-portal/settings/general does show that
 * the first segment of /acme-website/settings/general varies. But the
 * Billing tab's link, /acme-website/settings/billing, shows the same of the
 * last, and nothing tells a list of projects from a menu of pages. Measured
 * in Chromium: reading both stored /:param/settings/:param, and the step on
 * General's Save changes showed on Billing's, on its own score, unflagged.
 * Reading only links to this same page with an earlier segment swapped
 * still stored /Products/:param/:id on ASP.NET's /Products/Details/5, which
 * links to /Products/Edit/5, and showed a Details step on the Edit page.
 * So where no router states the template and the app's developer states
 * no route (route-attribute.ts), a slug stays, and the step shows on its
 * own project only.
 *
 * The query is never kept (decided 15 Nov 2026). Some apps name the page
 * there, as WordPress's admin.php?page=billing, but nothing in a URL tells
 * that parameter from a filter. Keeping every parameter whose value is a
 * word was measured: a step captured on /orders?status=open showed nothing
 * on /orders?status=closed, nor on /orders. So a pattern holds a query
 * parameter only where something states that it names the page: the
 * customer's developer, in data-odux-route (route-attribute.ts), or the
 * author as they pick the element. Until one does, a step of such an app
 * is looked for on all its pages.
 */
export function routePatternFor(element: Element): string | undefined {
  return stepRouteFor(element)?.routePattern;
}

/** The route signals capture stores for a step: its pattern, and what says which page it is. */
export interface StepRoute {
  readonly routePattern: string;
  /**
   * The fingerprint's routeTemplate: the template the router served the
   * page with, where the pattern was made from one the snippet reads too.
   */
  readonly routeTemplate?: string;
  /** The fingerprint's statedRoute: the route stated around the step, where the pattern was made from it. */
  readonly statedRoute?: string;
}

/**
 * The routePattern capture stores for an element (routePatternFor), with
 * what says which page it is: the template the router served it with, or
 * the route stated around it. A pattern is wider than the route it was
 * made from: /projects/:slug matches /projects/new, which the router sends
 * to a New project form. The template read back when the step is looked
 * for tells them apart (servedBy below, ODUX-149).
 */
export function stepRouteFor(element: Element): StepRoute | undefined {
  // The document whose URL is the element's route: its own, or the page
  // around an about:blank or srcdoc iframe, as routeFor finds it.
  let document = element.ownerDocument;
  // Typed as always present, but null for a document no window shows.
  let location = document.location as Location | null;
  while (location === null || location.protocol === "about:") {
    const frame = frameOf(document);
    if (!frame) return undefined;
    document = frame.ownerDocument;
    location = document.location;
  }
  const path = location.pathname;
  const inHash = hashRoute(location.hash);
  // What the app's developer states comes first, then what its router
  // does, then the path alone (route-attribute.ts):
  // - The route stated on the element's nearest ancestor is about the part
  //   of the page the element is in, so it is taken before anything else.
  // - A router's template is the page's own, checked by the values it
  //   matched, so it comes before a route stated elsewhere on the page,
  //   which may be a layout's: /projects/:slug/* on a header.
  // - Where neither says anything, the narrowest route stated elsewhere on
  //   the page. A menu or a dialog is drawn at the end of <body>, outside
  //   the element its page states its route on.
  const url = {
    path,
    query: location.search,
    inHash,
    wholeHash: wholeHash(location.hash),
    hashQuery: hashQuery(location.hash),
  };
  const found = (
    routePattern: string,
    told: { routeTemplate?: string; statedRoute?: string } = {},
  ): StepRoute => ({ routePattern, ...told });
  const stated = (route: string) => {
    const fit = fitStatedRoute(route, url);
    if (!fit) return [];
    const query = fit.query.length > 0 ? `?${fit.query.join("&")}` : "";
    let hash = "";
    if (fit.hash === "any") hash = anyHash;
    // A path's last `*` is whatever is left, the hash's route included.
    else if (fit.path.kept === undefined) hash = hashUpTo(fit.hash.route, fit.hash);
    const inside =
      fit.hashQuery.length > 0 && hash !== anyHash ? `?${fit.hashQuery.join("&")}` : "";
    return [{ pattern: upTo(path, fit.path) + query + hash + inside, narrowness: fit.narrowness }];
  };
  const { near, elsewhere } = statedRoutes(element);
  // The first stated around the element that fits the page. It is stored
  // too, so the step isn't looked for in a part of a page that states
  // another (onRoute in engine-core).
  for (const route of near) {
    const [nearest] = stated(route);
    if (nearest) return found(nearest.pattern, { statedRoute: route.trim() });
  }
  // A template is fitted to the hash's route first, whichever router states
  // it, and to the path only where none fits there. A page Next.js serves at
  // /app to an app that routes in the hash has both: Next.js's template fits
  // the path, and the app's own router's fits the hash, which is where the
  // app's pages are.
  const templates = readRouteTemplates(document);
  for (const template of templates) {
    // A router that says it routes in the hash does so with or without a
    // slash, as Backbone's does. To any other, only `#/` starts a route.
    const route = template.inHash ? url.wholeHash : inHash;
    const hashFit = fit(template, route);
    if (hashFit) {
      const ours = hashUpTo(route, { fitted: hashFit.fitted, kept: undefined });
      return found(parameterizeRoute(path) + ours, servedBy(template, document));
    }
  }
  for (const template of templates) {
    const pathFit = template.inHash ? undefined : (fit(template, path) ?? homeFit(template, path));
    if (!pathFit) continue;
    // The router routes this page by its path. So where the hash held no
    // route at capture, one that turns up later names no page: a photo
    // opened at /gallery#/photo/3 is an overlay on the gallery. Where it did
    // hold one, the step keeps it, as a step stated by the developer does
    // (fitStatedRoute).
    const ours = parameterizeRoute(path, pathFit.fitted);
    const hash = inHash === "" ? anyHash : parameterizeRoute(inHash);
    return found(ours + hash, servedBy(template, document));
  }
  // The first of the narrowest: the sort keeps the page's order among equals.
  const [narrowest] = elsewhere
    .flatMap(stated)
    .sort((one, other) => other.narrowness - one.narrowness);
  return found(narrowest?.pattern ?? parameterizeRoute(path) + parameterizeRoute(inHash));
}

/**
 * The template capture stores beside the pattern it made from it, where
 * the snippet reads the same one back when the step is looked for
 * (servedTemplate in route-template.ts), so a page served with another is
 * told apart from the step's own (ODUX-149, ODUX-151). Nothing
 * where the read gives another, as on a page Next.js serves from a
 * catch-all route to an app that routes with React Router, which reads
 * Next.js's: on every page of that app it is the same catch-all, which
 * tells no page from another.
 */
function servedBy(template: RouteTemplate, document: Document): { routeTemplate?: string } {
  const read = served(document);
  return read === undefined || read.path !== template.path ? {} : { routeTemplate: read.path };
}

/**
 * The fit of a router's home template, `/`, to the page's path, where the
 * router says it routes by the path: every segment is where the app is
 * served, and the template says nothing of any (fit turns it down). So the
 * pattern ends `#/*`, as on every other page the router routes, and a
 * step on the home page still shows while an overlay is open under a hash
 * that reads like a route, as a photo at /#/photo/3. The home page of an
 * app that routes in the hash has the same template, and its other pages
 * are under the hash, so its router has to say which it is (byPath in
 * route-template.ts): there the pattern stays /, and a step on it shows on
 * no other page (ODUX-141).
 */
function homeFit(
  template: RouteTemplate,
  path: string,
): { fitted: (string | undefined)[]; start: number } | undefined {
  if (template.byPath !== true || typeof template.path !== "string") return undefined;
  if (segmentsOf(template.path).length > 0) return undefined;
  return fitAt(template, segmentsOf(path));
}

/**
 * A path, or a hash's route, as the pattern a stated route makes of it:
 * parameterized as the route says, and cut after the segments a last `*`
 * keeps. /projects/acme-website/settings/members under /projects/:slug/*
 * becomes /projects/:slug/*.
 */
function upTo(route: string, { fitted, kept }: StatedSegments): string {
  if (kept === undefined) return parameterizeRoute(route, fitted);
  let segments = 0;
  const start = route
    .split("/")
    .filter((part) => (part === "" ? segments === 0 : segments++ < kept))
    .join("/");
  return `${parameterizeRoute(start, fitted)}/*`;
}

/**
 * A hash's route as the pattern a stated route makes of it, in the page's
 * own form: `#/settings/:tab`, or `#settings/:tab` where the hash has no
 * slash. A route that states `#/*` on a page with no hash keeps it.
 */
function hashUpTo(route: string, segments: StatedSegments): string {
  if (route === "") return segments.kept === undefined ? "" : anyHash;
  const slash = route.startsWith("#/");
  const pattern = upTo(slash ? route.slice(1) : `/${route.slice(1)}`, segments);
  return `#${slash ? pattern : pattern.slice(1)}`;
}

/**
 * What the template says of each segment of a path or of a hash's route,
 * or undefined where it isn't that route's or says nothing about it.
 */
function fit(
  template: RouteTemplate,
  route: string,
): { fitted: (string | undefined)[]; start: number } | undefined {
  const fitted = fitAt(template, segmentsOf(route));
  return fitted?.fitted.some((segment) => segment !== undefined) ? fitted : undefined;
}

/**
 * A path as a routePattern: each segment that reads as an id becomes
 * `:id(id)`, a parameter that matches only an id. /projects/8f3a9c2b/settings
 * becomes /projects/:id(id)/settings. A hash's route is parameterized the
 * same way: #/invoices/8f3a9c2b becomes #/invoices/:id(id).
 *
 * A segment is an id when it is a number, a record key such as ODUX-32 or
 * INV-250, or a value the entropy heuristic calls generated, such as a UUID
 * or a hash (readsAsId in engine-core). A slug (/projects/acme-website)
 * looks like any other word, so it stays, and the pattern matches that
 * project only, unless the app's router says it is a parameter
 * (routePatternFor).
 *
 * The parameter matches only an id, so a step captured on
 * /projects/8f3a9c2b isn't looked for on /projects/new, the New project
 * form a server-rendered app serves beside its records with no router
 * capture reads. It was, and showed on the form's Save with no flag
 * (ODUX-149). A parameter a router's template makes matches any segment,
 * since the router fills it with whatever it serves, a slug included.
 *
 * `fitted` is what a route's template says of each segment, as fitTemplate
 * returns it, and is used wherever it says anything.
 */
export function parameterizeRoute(
  path: string,
  fitted: readonly (string | undefined)[] = [],
): string {
  let index = 0;
  return path
    .split("/")
    .map((segment) => {
      if (segment === "" || segment === "#") return segment;
      return fitted[index++] ?? (readsAsId(segment) ? ":id(id)" : segment);
    })
    .join("/");
}
