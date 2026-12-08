import { classifyToken } from "./entropy.ts";

/**
 * Whether a route matches a pattern in the routePattern syntax that flow-schema
 * defines for fingerprints and route rules alike. A pattern is a path, then
 * the query parameters it states, then the route in the URL's hash, in the
 * order a URL writes them: /admin.php?page=billing#/invoices/:id.
 *
 * - In the path and in the hash's route, `:name` matches any one segment
 *   and `*` matches whatever is left, including nothing. Every other
 *   segment must be equal, case included, as URL paths are case-sensitive,
 *   except where a parameter sits inside it (segmentFits below):
 *   PurchaseOrders(:key) matches PurchaseOrders('4500000001').
 * - A parameter written `:id(id)` matches only a segment that reads as an
 *   id (readsAsId), as the one capture makes of a record's id does:
 *   /projects/:id(id) matches /projects/8f3a9c2c and not /projects/new.
 * - The hash's route counts as the path does. An app that routes in the
 *   hash has one path for all its pages, so /#/settings/general must not
 *   match /#/settings/billing. A pattern with no hash route doesn't match a
 *   route that has one, nor the other way round.
 * - A pattern that ends `#/*` matches whatever the hash routes to, and a
 *   route with no hash too, since an empty route in the hash adds nothing.
 *   It is the pattern of a page that routes by path and opens an overlay
 *   under a hash that reads like a route: /gallery#/* matches /gallery and
 *   /gallery#/photo/3, and no other path.
 * - A hash with no slash, as in /docs#install, is most often a link to a
 *   section, so it is a route only to a pattern that states one. Gmail
 *   routes that way: /mail/#settings/general matches that route and not
 *   /mail/#settings/billing, nor /mail/#/settings/general, nor /mail/.
 *   Every other pattern ignores such a hash, so /docs matches /docs#install
 *   and the #access_token=… a sign-in returns to.
 * - The route must have each query parameter the pattern states, with the
 *   same value. Every other parameter is ignored, so /admin.php?page=billing
 *   matches /admin.php?sort=asc&page=billing, and a pattern that states
 *   none matches whatever the query holds. A pattern states only a
 *   parameter that names the page: one that holds a filter would hide the
 *   step under every other filter.
 * - The query inside a hash that starts `#/` counts the same way, after
 *   the hash's route: /app/#/admin?page=settings/general matches
 *   /app/#/admin?page=settings/general&tab=2, and not
 *   /app/#/admin?page=settings/billing. A client from before reads such a
 *   pattern's hash as segments no page has, so it shows nothing (ODUX-140).
 *
 * The route may be a plain URL's (/projects/8f3a/settings) or a pattern
 * parameterized the same way (/projects/:id/settings). A mobile screen name
 * has no slashes, so it matches only itself.
 */
export function routeMatches(pattern: string, route: string): boolean {
  const expected = parts(pattern);
  const actual = parts(route);
  if (!expected.query.every((pair) => actual.query.includes(pair))) return false;
  if (!expected.hashQuery.every((pair) => actual.hashQuery.includes(pair))) return false;
  const stated = expected.hash[0] === noSlash;
  const wanted = [...expected.path, ...expected.hash];
  const found = [...actual.path, ...(actual.hash[0] === noSlash && !stated ? [] : actual.hash)];
  for (const [index, segment] of wanted.entries()) {
    if (segment === "*") return true;
    const at = found[index];
    // The route ends here. Only `#/*` is left to match: nothing in the hash.
    if (at === undefined) return segment === slash && wanted[index + 1] === "*";
    if (!segmentFits(segment, at)) return false;
  }
  return wanted.length === found.length;
}

/**
 * What stands for the `#` before a hash's route among a route's segments:
 * one for a hash that starts `#/`, another for a hash with no slash, so
 * neither kind matches the other. No segment can be either, since a segment
 * holds no slash and a path holds no `#`.
 */
const slash = "#/";
const noSlash = "#";

/**
 * A route's segments, its query parameters, the segments of the route in
 * its hash, after what stands for the `#`, and the parameters of the query
 * inside a hash that starts `#/`. Empty segments are ignored, so a
 * trailing slash makes no difference, and /app#/settings and /app/#/settings
 * are one route. A hash with no route in it, `#` or `#/`, has no segments.
 */
function parts(route: string): {
  path: string[];
  query: string[];
  hash: string[];
  hashQuery: string[];
} {
  const [, path = "", query = "", whole = ""] = /^([^?#]*)\??([^#]*)#?(.*)$/.exec(route) ?? [];
  const slashed = whole.startsWith("/");
  const at = slashed ? whole.indexOf("?") : -1;
  const hash = at < 0 ? whole : whole.slice(0, at);
  const inHash = segments(hash);
  return {
    path: segments(path),
    query: pairs(query),
    hash: inHash.length > 0 ? [slashed ? slash : noSlash, ...inHash] : [],
    hashQuery: at < 0 ? [] : pairs(whole.slice(at + 1)),
  };
}

function pairs(query: string): string[] {
  return query.split("&").filter(Boolean).map(decode);
}

/**
 * Whether a segment of a route fits a segment of a pattern: the same text,
 * a parameter (`:id`), or text with parameters inside it.
 *
 * A record's key can sit inside a segment. Larkspur's launchpad (a codename)
 * routes to a purchase order at
 * #PurchaseOrder-manage&/PurchaseOrders('4500000001'): one segment that
 * mixes the list's name with the record's key. A parameter is a whole
 * segment, so without this a pattern could say "any page one level down",
 * and not "any purchase order" (ODUX-142, agreed 17 Nov 2026). So
 * PurchaseOrders(:key) matches PurchaseOrders('4500000001') and
 * PurchaseOrders(%274500000002%27), and not Suppliers('S1'), nor
 * PurchaseOrders(), as a parameter matches one character at least.
 *
 * - A segment that starts with `:` is one parameter, whatever follows, as
 *   it always was.
 * - Inside a segment, a parameter is `:` and a name, after a character that
 *   is no letter, digit or colon. So report-:quarter has one, and
 *   Category:Physics, a wiki's page, is text.
 *
 * The text around the parameters is compared as written, case included,
 * as the rest of a path is. A client from before this rule compares the
 * whole segment as text, so it matches no page: nothing, never the wrong
 * element.
 */
export function segmentFits(pattern: string, segment: string): boolean {
  if (pattern === segment) return true;
  if (pattern.startsWith(":")) {
    return !pattern.endsWith(idOnly) || segment.startsWith(":") || readsAsId(segment);
  }
  const [first = "", ...rest] = textAround(pattern);
  if (rest.length === 0 || !segment.startsWith(first)) return false;
  // Each piece of text is taken where it first turns up after the
  // parameter before it, which leaves the most for what follows. The last
  // ends the segment.
  let end = first.length;
  for (const [index, piece] of rest.entries()) {
    const at =
      index < rest.length - 1
        ? segment.indexOf(piece, end + 1)
        : segment.length - piece.length > end && segment.endsWith(piece)
          ? segment.length - piece.length
          : -1;
    if (at < 0) return false;
    end = at + piece.length;
  }
  return true;
}

/**
 * What ends a parameter that matches only an id: `:id(id)`.
 *
 * A server-rendered app with no router capture reads names a record by its
 * id, /projects/8f3a9c2b, and serves a fixed page beside it,
 * /projects/new. Capture makes the id a parameter, and nothing says
 * which other segments the app sends elsewhere, so the step was looked
 * for on the New project form, and showed on its Save with no flag
 * (ODUX-149). A fixed route reads as a word, and a record's id doesn't,
 * so the id rule's parameter matches only an id. The cost: a record whose
 * id reads as a word, in an app that names some records by number and
 * others by word, isn't looked for under a step captured on a number.
 *
 * A segment that is itself a parameter fits it too, as a route may be a
 * pattern. A client from before this rule reads any segment that starts
 * with `:` as one parameter, so it looks for the step there as before.
 */
const idOnly = "(id)";

/**
 * Whether a segment of a URL reads as a record's id: a number, a record
 * key such as ODUX-32 or INV-250, or a token the entropy heuristic calls
 * generated, such as a UUID or a hash. A slug, acme-website, reads like
 * any other word, and so does a fixed route, new. Capture makes a segment
 * that reads as an id a parameter (parameterizeRoute in engine-web).
 */
export function readsAsId(segment: string): boolean {
  if (/^\d+$/.test(segment) || /^[a-z]+[-_]\d+$/i.test(segment)) return true;
  return classifyToken(segment).kind !== "stable";
}

/**
 * A parameter inside a segment, and the character before it, which stays
 * text. Written without a lookbehind, which Safari before 16.4 can't parse.
 */
const innerParameter = /([^A-Za-z0-9:]):[A-Za-z_]\w*/g;

/**
 * The text of a pattern's segment around its parameters: one piece more
 * than it has parameters, so a segment with none is one piece.
 */
function textAround(pattern: string): string[] {
  return pattern.replace(innerParameter, "$1\u0000").split("\u0000");
}

function segments(route: string): string[] {
  return route.split("/").filter((segment) => segment !== "");
}

/** A query parameter with its escapes written out, so page=a%2Fb and page=a/b are one. */
function decode(pair: string): string {
  try {
    return decodeURIComponent(pair.replaceAll("+", " "));
  } catch {
    return pair;
  }
}
