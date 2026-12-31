import { segmentFits } from "@odux/engine-core";
import { frameOf, parentOrHost } from "../dom/dom.ts";

/**
 * The attribute a customer's developer states a page's route in, as
 * `data-odux-id` names an element:
 *
 *   <main data-odux-route="/projects/:slug/settings">
 *
 * It is for the apps whose router states nothing capture can read: one a
 * server renders, or one on Angular or SvelteKit (route-template.ts). There
 * a slug in the path stays in a step's route pattern, and the step shows on
 * the one project it was captured on. It is also the one way to say which
 * query parameter names the page, which nothing in a URL tells from a
 * filter: `/admin.php?page=billing`.
 *
 * It is written in the route pattern's own syntax (routeMatches in
 * engine-core), in the order a URL writes its parts:
 * - a path, where `:name` is one segment, or a part of one after a
 *   character that is no letter, digit or colon (`report-:quarter`), and
 *   a last `*` is whatever is left;
 * - then the query parameters that name the page, `?page=billing`;
 * - then the route in the hash, in an app that routes there:
 *   `/app/#/settings/:tab`, or `/mail/#settings/:tab` in one that writes
 *   it with no slash, as Gmail does, and
 *   `/#PurchaseOrder-manage&/PurchaseOrders(:key)` in Larkspur's
 *   launchpad. Only this, or a router capture reads, says that a hash with
 *   no slash is a route: unstated, it reads like a link to a section.
 *
 * An element is on the page, so an extension's content script reads it, and
 * it needs no router.
 */
const routeAttribute = "data-odux-route";
const stated = `[${routeAttribute}]`;

/**
 * The routes stated for an element, the one to use first.
 *
 * - First the one on the element itself or its nearest ancestor, then each
 *   one further out, through shadow roots and out of an iframe that has no
 *   URL of its own. What a developer writes on a part of the page is about
 *   that part. A project's layout says `/projects/:slug/*` and the settings
 *   page inside it `/projects/:slug/settings`: a step on the page's Save
 *   belongs to that page, and a step on the layout's project switcher to
 *   every page of the project.
 * - Then every other one on the page. A menu or a dialog is often drawn at
 *   the end of `<body>`, outside the element its page states its route on,
 *   so no ancestor of a step inside it has the attribute. routePatternFor
 *   takes the narrowest of these that fits.
 */
export function statedRoutes(element: Element): { near: string[]; elsewhere: string[] } {
  const near: Element[] = [];
  let page = element.ownerDocument;
  for (let at: Element | null = element; at;) {
    if (at.hasAttribute(routeAttribute)) near.push(at);
    const parent: Element | null = parentOrHost(at);
    if (parent) {
      at = parent;
      continue;
    }
    // Out of a frame that takes its page's route, as routeFor climbs.
    const location = page.location as Location | null;
    at = location === null || location.protocol === "about:" ? frameOf(page) : null;
    if (at) page = at.ownerDocument;
  }
  const elsewhere = Array.from(page.querySelectorAll(`[${routeAttribute}]`)).filter(
    (other) => !near.includes(other),
  );
  const read = (from: Element) => from.getAttribute(routeAttribute) ?? "";
  return { near: near.map(read), elsewhere: elsewhere.map(read) };
}

/** What a stated route says of the segments of a path, or of a hash's route. */
export interface StatedSegments {
  /**
   * One entry for each segment, as fitTemplate gives them: `:slug` for a
   * parameter, the segment itself where the route fixes its text, and
   * undefined for the segments before the route, where the app is served.
   */
  readonly fitted: readonly (string | undefined)[];
  /** How many segments are kept before a last `*`, or undefined where the route has none. */
  readonly kept: number | undefined;
}

/** What a stated route says of the page at a URL. */
export interface StatedFit {
  readonly path: StatedSegments;
  /** The parameters it states, as written: `page=billing`. */
  readonly query: readonly string[];
  /**
   * What it says of the route in the hash, and which route that is: the
   * one after `#/`, or the whole of a hash with no slash where the route
   * states a hash. `any` where the route is the page's path and so says
   * that the hash names no page, whatever it holds.
   */
  readonly hash: (StatedSegments & { readonly route: string }) | "any";
  /** The parameters it states in the query inside the hash, as written: `page=settings/general`. */
  readonly hashQuery: readonly string[];
  /** How much it fixes: the segments and parameters that must be the page's own. A route that ends in `*` fixes less than any that doesn't. */
  readonly narrowness: number;
}

/**
 * The route stated on the nearest element around this one, itself
 * included, as written, or undefined where none is. Read when a step that
 * stores the route it was captured under (its statedRoute) is looked for,
 * so the engine can tell a part of the page that states another route,
 * such as the New project form stating /projects/new under a step of
 * /projects/:slug (onRoute in engine-core, ODUX-149).
 *
 * A shadow root renders in its host's place, so its host's route is the
 * route of what is inside it, as statedRoutes reads it.
 *
 * This reads it for one element: one a recorded selector finds, or the one
 * a step points at. The walk of the page reads it for every candidate as
 * it goes (statedIn).
 */
export function nearestStatedRoute(element: Element): string | undefined {
  for (let at: Element | null = element; at;) {
    const near = at.closest(stated);
    if (near) return near.getAttribute(routeAttribute) ?? undefined;
    const root = at.getRootNode();
    at = root.nodeType === 11 ? (root as ShadowRoot).host : null;
  }
  return undefined;
}

/**
 * The routes stated in a part of the page, a document, a shadow root or an
 * element's children, in the page's order: each element that states one,
 * the route, and the first element after everything inside it, or null
 * where it lasts to the end of the part. Its shadow roots and iframes are
 * parts of their own.
 *
 * The walk of the page takes each candidate's stated route from these as
 * it passes them, so a step that stores one costs a candidate nothing more
 * than one compared with each element's. On a page of 5,000 elements with
 * the CPU throttled six times, reading it for each candidate, as
 * nearestStatedRoute does, took a look from about 40 ms to 48 to 50 ms,
 * against a budget of 50 (measured 18 Nov 2026).
 */
export function statedIn(
  part: Document | ShadowRoot | Element,
): { element: Element; route: string; after: Element | null }[] {
  return Array.from(part.querySelectorAll(stated), (element) => {
    let after: Element | null = null;
    for (let at: Element | null = element; at && at !== part && !after; at = at.parentElement) {
      after = at.nextElementSibling;
    }
    return { element, route: element.getAttribute(routeAttribute) ?? "", after };
  });
}

/**
 * Fits a stated route to the page's URL: its path, its query, the route in
 * its hash where the hash starts `#/` (`#/settings/billing`, or nothing),
 * and its hash as a route whether or not it does (`#settings/billing`).
 * Undefined where the route isn't this page's, so nothing is taken from it.
 *
 * - Each fixed segment must be the path's own, whatever the case, and each
 *   parameter the route states must be in the page's query with the same
 *   value. That is what turns down a route that describes another page: one
 *   left on `<body>` by the page before, in an app that swaps what is
 *   inside it, or one on a page the app keeps hidden. A router's template
 *   is turned down by the values it matched (fitTemplate).
 * - A route must fix at least one part, a segment or a query parameter
 *   (agreed 17 Nov 2026). An attribute has no values to be checked by, so a
 *   route made only of parameters, `/:team/:page`, fits any path of two
 *   segments. Measured in Chromium: left on `<body>` by the page before, it
 *   was stored for a step on /admin/settings, which then showed on every
 *   team's Save settings with no flag. So it is turned down. The cost: a
 *   page whose route fixes nothing, a profile at `/:username`, can't be
 *   stated, and states the part that names it where it has one:
 *   `/:team/people`. A parameter of the hash's query counts too
 *   (ODUX-140), and so does `/#/*` on the home page of an app routed by
 *   path, which fits no other page's path (home, ODUX-141).
 * - A route that states a query inside a hash that starts `#/`,
 *   `/#/admin?page=settings/general`, fixes that parameter, which the
 *   page's hash must then have with that value, as in the URL's own
 *   query. The pattern keeps it, `/app/#/admin?page=settings/general`
 *   (ODUX-140).
 * - A parameter may sit inside a segment, as in
 *   `/#PurchaseOrder-manage&/PurchaseOrders(:key)`, the page of any
 *   purchase order in Larkspur's launchpad (ODUX-142, agreed 17 Nov 2026),
 *   and the pattern keeps it there. A segment with one counts as a part the
 *   route fixes, since the text around the parameter must be the page's.
 *   Until then a route that mixed text into a parameter,
 *   `/reports/report-:quarter`, was turned down (ODUX-124).
 * - The route is matched to the end of the path, as a router's template is.
 *   What comes before it is where the app is served, which a developer who
 *   copies the route from the app's router leaves out. A route that ends in
 *   `*` is matched from the first segment it fits at.
 * - A route that states no hash is fitted to the hash's route first, in an
 *   app that routes there, and to the path where it doesn't fit there, as a
 *   router's template is. It is never fitted to a hash with no slash:
 *   `/install` on /install#install is the path.
 * - A route that states a hash is fitted to the page's hash whether or not
 *   it starts with a slash, and the pattern keeps the page's own form. So
 *   `/#settings/general` is how a developer says that a hash with no
 *   slash is a route (ODUX-127).
 * - A route that fits the path, states no hash and doesn't end in `*` is
 *   the whole of the page's route, so the hash names no page: `/gallery`
 *   says that the photo at /gallery#/photo/3 is an overlay on the same
 *   page. That holds for a step captured while the hash holds no route.
 *   One captured at /gallery#/photo/3 keeps that route, as before: it may
 *   be on the overlay's own button, and a developer may have stated only
 *   the path of an app that routes in the hash. A route that states only a
 *   query parameter says nothing of the path, nor of the hash.
 */
export function fitStatedRoute(
  stated: string,
  url: {
    readonly path: string;
    readonly query: string;
    readonly inHash: string;
    readonly wholeHash: string;
    /** The pairs of the query inside a hash that starts `#/`, as the URL writes them. */
    readonly hashQuery?: readonly string[];
  },
): StatedFit | undefined {
  const [, path = "", query = "", whole] =
    /^([^?#]*)\??([^#]*)(?:#!?(.*))?$/.exec(stated.trim()) ?? [];
  // A query inside a hash that starts with a slash is the page's, after
  // the hash's route (ODUX-140). One in a hash with no slash is the route's
  // own text, as it always was.
  const inside = whole?.startsWith("/") === true ? whole.indexOf("?") : -1;
  const hash = inside < 0 ? whole : whole?.slice(0, inside);
  const hashPairs = inside < 0 ? [] : (whole?.slice(inside + 1) ?? "").split("&").filter(Boolean);
  const statedPairs = query.split("&").filter(Boolean);
  const pairs = url.query.replace(/^\?/, "").split("&").map(decodePair);
  if (!statedPairs.every((pair) => pairs.includes(decodePair(pair)))) return undefined;
  const pagePairs = (url.hashQuery ?? []).map(decodePair);
  if (!hashPairs.every((pair) => pagePairs.includes(decodePair(pair)))) return undefined;

  const nothing: StatedSegments = { fitted: [], kept: undefined };
  const statedPath = segmentsOf(path);
  const inPath = segmentsOf(url.path);
  const inHash = segmentsOf(url.inHash);
  let pathFit: StatedSegments | undefined;
  let hashFit: StatedSegments | undefined;
  let route = url.inHash;
  let any = false;
  if (hash !== undefined) {
    route = url.wholeHash;
    pathFit = fitSegments(statedPath, inPath);
    hashFit = fitSegments(segmentsOf(hash), segmentsOf(route));
  } else {
    hashFit = inHash.length > 0 ? fitSegments(statedPath, inHash) : undefined;
    pathFit = hashFit ? nothing : fitSegments(statedPath, inPath);
    any = url.inHash === "" && statedPath.length > 0 && pathFit?.kept === undefined;
    hashFit ??= nothing;
  }
  if (!pathFit || !hashFit) return undefined;
  const fixed = [...pathFit.fitted, ...hashFit.fitted].filter(
    (segment) => segment !== undefined && !segment.startsWith(":"),
  ).length;
  const states = fixed + statedPairs.length + hashPairs.length;
  // Only parameters: nothing of the page's own to check it by (above),
  // but for the home page of an app routed by path.
  if (states === 0 && !home(path, hash, url)) return undefined;
  const open = pathFit.kept !== undefined || hashFit.kept !== undefined;
  return {
    path: pathFit,
    query: statedPairs,
    hash: any ? "any" : { ...hashFit, route },
    hashQuery: hashPairs,
    narrowness: states + (open ? 0 : 1000),
  };
}

/**
 * Whether a route that fixes nothing still says something: `/#/*`, on the
 * page at `/` while its hash holds no route. It says the app routes by its
 * path, so a step on its home page still shows while an overlay is open
 * under a hash that reads like a route, as a photo at /#/photo/3 (ODUX-141).
 * A route must otherwise fix a part, since one left on `<body>` by the
 * page before fits any page (above). This one fits only the page at `/`,
 * which no other page's path is. Left there by the home page of an app
 * that routes in the hash, it is turned down once the hash holds a route.
 * An app served below a path states its path too, `/app/#/*`, which fixes
 * a part.
 */
function home(
  path: string,
  hash: string | undefined,
  url: { readonly path: string; readonly inHash: string },
): boolean {
  return (
    segmentsOf(path).length === 0 &&
    hash === "/*" &&
    segmentsOf(url.path).length === 0 &&
    url.inHash === ""
  );
}

function fitSegments(
  stated: readonly string[],
  actual: readonly string[],
): StatedSegments | undefined {
  const open = stated.at(-1) === "*";
  const parts = open ? stated.slice(0, -1) : stated;
  const last = actual.length - parts.length;
  for (let before = open ? 0 : last; before >= 0 && before <= last; before++) {
    const fits = parts.every((part, index) => {
      const segment = actual[before + index];
      if (part.startsWith(":")) return true;
      return segment !== undefined && (same(part, segment) || fitsInside(part, segment));
    });
    if (!fits) continue;
    return {
      fitted: [
        ...actual.slice(0, before).map(() => undefined),
        ...parts.map((part, index) => {
          const segment = actual[before + index];
          if (part.startsWith(":") || (segment !== undefined && fitsInside(part, segment)))
            return part;
          return segment;
        }),
      ],
      kept: open ? before + parts.length : undefined,
    };
  }
  return undefined;
}

/** The segments of a path, or of a hash's route after its `#`. */
export function segmentsOf(route: string): string[] {
  return route
    .replace(/^#/, "")
    .split("/")
    .filter((segment) => segment !== "");
}

/**
 * Whether a stated segment with a parameter inside it fits the page's:
 * `PurchaseOrders(:key)` on PurchaseOrders('4500000001') (segmentFits in
 * engine-core). The pattern keeps the text around the parameter as the
 * developer wrote it, so it fits only where that text is the page's own as
 * the URL writes it, case included, as the pattern is matched: a step must
 * show on the page it was captured on.
 */
function fitsInside(part: string, segment: string): boolean {
  return part !== segment && segmentFits(part, segment);
}

function same(one: string, other: string): boolean {
  return decode(one).toLowerCase() === decode(other).toLowerCase();
}

/** A segment with its escapes written out. One that can't be decoded stays as written. */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A query parameter as engine-core compares it, so page=a%2Fb and page=a/b are one. */
function decodePair(pair: string): string {
  return decode(pair.replaceAll("+", " "));
}
