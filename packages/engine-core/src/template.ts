/**
 * Whether the template a page was served with names the step's route: the
 * one the step was captured under (its routeTemplate), beside the page's
 * and, where the router lists them, the routes it has now. A page served by
 * another route is another page, as the New project form at /projects/new,
 * served with /projects/new and not /projects/[slug] (ODUX-149, ODUX-151).
 * Undefined where nothing tells which route is the step's, so the template
 * says nothing and the step's route pattern decides, as for a page whose
 * router says nothing.
 *
 * The same route is often written another way in a later release, while
 * its URLs stay as they were. Compared as written, every step on such a
 * page showed nothing until it was captured again, where a selector still
 * finds its element. So these are left out of both before they are
 * compared:
 *
 * - A parameter's name: /projects/:projectSlug is /projects/:slug, as a
 *   stated route's parameter names don't count either (routeMatches).
 * - A splat at the end, which a release adds to hand the rest of the path
 *   to routes inside the page's component: /projects/:slug/* is still the
 *   project's page at /projects/acme-website.
 * - An optional segment the step's URL doesn't hold: /:lang?/projects/:slug
 *   serves /projects/acme-website as /projects/:slug does.
 *
 * What a parameter may match, /projects/:id(\d+), is a pattern only Vue
 * Router and React Router 5 have, and with it two routes of the same shape
 * can both serve pages: a release adds /projects/:slug for teams, and
 * makes the project's route /projects/:id(\d+) to leave room for it. Left
 * out, a step captured on /projects/:id showed on the team's page; kept, it
 * showed nothing on its own (ODUX-151's pattern-added case pages). Those two
 * routers list their routes, so the template is the step's where it is the
 * step's own route, still there as it was, or else the route the list says
 * is the step's now (routeNow). A release that both renames the parameter
 * and gives it a pattern leaves the list unable to say, a rare change, and
 * then the step's route pattern decides (ODUX-159).
 *
 * Each router writes a parameter its own way: [slug], [...slug] and
 * [[...slug]] in Next.js; :slug, :slug?, :slug* and :id(\d+) in React
 * Router, Vue Router and Backbone, and TanStack Router's $slug as capture
 * reads it; and {year} in a segment that mixes text with a parameter,
 * report-{year}.
 */
export function sameTemplate(
  step: string,
  page: string,
  routes: readonly string[] = [],
): boolean | undefined {
  if (bare(step) === bare(page)) return true;
  // A list that doesn't hold the page's own route isn't the router's that
  // served it.
  const listed = new Set(routes.map(bare));
  if (listed.has(bare(page))) {
    const now = routeNow(bare(step), listed);
    if (now !== undefined) return now === bare(page);
    // Several routes have the step's shape now, and nothing says which is
    // its: the template can't say.
    return shapeOf(step, false, false) === shapeOf(page, false, false) ? undefined : false;
  }
  return shapeOf(step) === shapeOf(page);
}

/**
 * The step's route among the routes the router has now, as bare: its own,
 * where it is still there unchanged. Or else the one route of its shape,
 * once names and what a parameter may match are left out, and of those,
 * the one that kept its parameters' names: /projects/:id(\d+) is
 * /projects/:id's, and /projects/:slug is the route added beside it. Or
 * else, where the step's route said what its parameter may match, the one
 * that still says it: /projects/:projectId(\d+) is /projects/:id(\d+)'s.
 * A route that says nothing isn't the step's for that, since a release that
 * adds a pattern to the step's leaves room for one that says nothing.
 * Undefined where that leaves more than one.
 */
function routeNow(step: string, listed: ReadonlySet<string>): string | undefined {
  if (listed.has(step)) return step;
  const alike = [...listed].filter(
    (route) => shapeOf(route, false, false) === shapeOf(step, false, false),
  );
  const same = (names: boolean, patterns: boolean) =>
    only(
      alike.filter((route) => shapeOf(route, names, patterns) === shapeOf(step, names, patterns)),
    );
  const patterned = shapeOf(step) !== shapeOf(step, false, false);
  return only(alike) ?? same(true, false) ?? (patterned ? same(false, true) : undefined);
}

function only(routes: readonly string[]): string | undefined {
  return routes.length === 1 ? routes[0] : undefined;
}

/** A template with no empty segment, so Vue Router 3's /projects/:id/, a child route's, is /projects/:id. */
function bare(template: string): string {
  return template
    .split("/")
    .filter((segment) => segment !== "")
    .join("/");
}

/**
 * A template with what sameTemplate leaves out taken out: optional
 * segments, a splat at the end and, unless kept, parameters' names and
 * what they may match.
 */
function shapeOf(template: string, names = false, patterns = true): string {
  const segments = template.split("/").flatMap((segment) => {
    const plain = patterns ? segment : segment.replace(pattern, "$1");
    if (optional.test(plain)) return [];
    return [
      names
        ? plain
        : plain.replace(parameter, (_, open: string, close?: string) => open + (close ?? "")),
    ];
  });
  while (segments.length > 0 && splat.test(segments.at(-1) ?? "")) segments.pop();
  return segments.filter((segment) => segment !== "").join("/");
}

/** A whole segment that is an optional parameter: `:lang?`, or `[[lang]]`. */
const optional = /^(?::[\w-]+\?|\[\[[^.\]][^\]]*\]\])$/;

/**
 * A whole segment that matches the rest of the path: `*`, `:path*`,
 * `:path+`, a bare `$`, and Next.js's `[...path]` and `[[...path]]`, named
 * or not.
 */
const splat = /^(?:\*|:[\w-]*[*+]|\$|\[\.{3}[\w-]*\]|\[\[\.{3}[\w-]*\]\])$/;

/**
 * A parameter's name, after what opens it: `:slug`, `[slug]`, `[...slug]`,
 * `{key}`. The groups are what opens it, and what closes it.
 */
const parameter = /(:|\[\[?(?:\.{3})?|\{)[\w-]+(\]\]?|\})?/g;

/**
 * What a parameter may match, after its name: `(\d+)` in `:id(\d+)`, in
 * Vue Router's and React Router 5's syntax, which holds no parentheses
 * inside. The group is the parameter.
 */
const pattern = /(:[\w-]+)\((?:\\.|[^\\()])*\)/g;
