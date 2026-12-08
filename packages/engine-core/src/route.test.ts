import { expect, it } from "vitest";
import { routeMatches } from "./route.ts";

// Real routes against the patterns capture stores for them.

it.each([
  {
    case: "a project page for any project id",
    pattern: "/projects/:id",
    route: "/projects/8f3a2c",
    matches: true,
  },
  {
    case: "the same pattern, parameterized by the provider too",
    pattern: "/projects/:id",
    route: "/projects/:id",
    matches: true,
  },
  {
    case: "a nested settings page under any project",
    pattern: "/projects/:id/settings",
    route: "/projects/8f3a2c/settings",
    matches: true,
  },
  {
    case: "a sibling page under the same project",
    pattern: "/projects/:id/settings",
    route: "/projects/8f3a2c/billing",
    matches: false,
  },
  {
    case: "a deeper page than the pattern",
    pattern: "/projects/:id",
    route: "/projects/8f3a2c/settings",
    matches: false,
  },
  {
    case: "a shallower page than the pattern",
    pattern: "/projects/:id/settings",
    route: "/projects/8f3a2c",
    matches: false,
  },
  {
    case: "a trailing slash",
    pattern: "/checkout/:cartId",
    route: "/checkout/c_91/",
    matches: true,
  },
  {
    case: "a wildcard over a docs section",
    pattern: "/docs/*",
    route: "/docs/api/webhooks",
    matches: true,
  },
  { case: "a wildcard matching nothing more", pattern: "/docs/*", route: "/docs", matches: true },
  {
    case: "a wildcard under a different section",
    pattern: "/docs/*",
    route: "/blog/launch",
    matches: false,
  },
  { case: "the root page", pattern: "/", route: "/", matches: true },
  { case: "the root pattern against a page", pattern: "/", route: "/pricing", matches: false },
  { case: "paths are case-sensitive", pattern: "/Settings", route: "/settings", matches: false },
  {
    case: "a mobile screen name",
    pattern: "SettingsScreen",
    route: "SettingsScreen",
    matches: true,
  },
  {
    case: "another mobile screen",
    pattern: "SettingsScreen",
    route: "LoginScreen",
    matches: false,
  },

  // An app that routes in the URL's hash has one path for all its pages.
  {
    case: "the same page of an app that routes in the hash",
    pattern: "/#/settings/general",
    route: "/#/settings/general",
    matches: true,
  },
  {
    case: "another page of it, which the path alone can't tell apart",
    pattern: "/#/settings/general",
    route: "/#/settings/billing",
    matches: false,
  },
  {
    case: "a project's settings in the hash, for any project",
    pattern: "/app/#/projects/:slug/settings",
    route: "/app/#/projects/globex-portal/settings",
    matches: true,
  },
  {
    case: "an app served at a path with no trailing slash",
    pattern: "/app/#/settings",
    route: "/app#/settings",
    matches: true,
  },
  {
    case: "the home page of a hash-routed app against one of its pages",
    pattern: "/app/",
    route: "/app/#/settings/billing",
    matches: false,
  },
  {
    case: "a page of a hash-routed app against its home page",
    pattern: "/app/#/settings/billing",
    route: "/app/",
    matches: false,
  },
  {
    // Nothing says the gallery routes by path, so the hash may be a page of
    // an app that routes there.
    case: "a gallery with a photo open under a hash, against a pattern that says nothing of the hash",
    pattern: "/gallery",
    route: "/gallery#/photo/3",
    matches: false,
  },

  // A page that routes by path and opens an overlay under a hash that reads
  // like a route. Its pattern ends #/*: whatever the hash routes to (ODUX-127).
  {
    case: "a gallery routed by path, with a photo open in an overlay under a hash",
    pattern: "/gallery#/*",
    route: "/gallery#/photo/3",
    matches: true,
  },
  {
    case: "the same gallery with no photo open, since an empty route in the hash adds nothing",
    pattern: "/gallery#/*",
    route: "/gallery",
    matches: true,
  },
  {
    case: "the same gallery at a link to one of its sections",
    pattern: "/gallery#/*",
    route: "/gallery#albums",
    matches: true,
  },
  {
    case: "another page under the gallery, which the path names",
    pattern: "/gallery#/*",
    route: "/gallery/albums",
    matches: false,
  },
  {
    case: "another page, with an overlay of its own open",
    pattern: "/gallery#/*",
    route: "/settings#/photo/3",
    matches: false,
  },
  {
    case: "a project's gallery for any project, with a photo open",
    pattern: "/projects/:slug/gallery#/*",
    route: "/projects/acme-website/gallery#/photo/3",
    matches: true,
  },
  {
    case: "a page named in the query, with an overlay open",
    pattern: "/admin.php?page=gallery#/*",
    route: "/admin.php?page=gallery#/photo/3",
    matches: true,
  },
  {
    case: "a page of a hash-routed app against its home page, where only the last segment is a wildcard",
    pattern: "/app/#/settings/*",
    route: "/app/",
    matches: false,
  },

  // A hash with no slash reads like a link to a section, so it is a route
  // only to a pattern that states one, as Gmail's #settings/general (ODUX-127).
  {
    case: "a docs page at a link to one of its sections",
    pattern: "/docs",
    route: "/docs#install",
    matches: true,
  },
  {
    case: "a dashboard at the hash a sign-in returns to",
    pattern: "/dashboard",
    route: "/dashboard#access_token=eyJhbGciOi&token_type=bearer",
    matches: true,
  },
  {
    case: "the page of an app that routes in a hash with no slash",
    pattern: "/mail/#settings/general",
    route: "/mail/#settings/general",
    matches: true,
  },
  {
    case: "another page of it",
    pattern: "/mail/#settings/general",
    route: "/mail/#settings/billing",
    matches: false,
  },
  {
    case: "its inbox, which has no hash",
    pattern: "/mail/#settings/general",
    route: "/mail/",
    matches: false,
  },
  {
    case: "the same words after a slash, which another kind of app writes",
    pattern: "/mail/#settings/general",
    route: "/mail/#/settings/general",
    matches: false,
  },
  {
    case: "a pattern with a slash against a hash with none",
    pattern: "/mail/#/settings/general",
    route: "/mail/#settings/general",
    matches: false,
  },
  {
    case: "a search in it for any term, as Backbone's router writes it",
    pattern: "/#search/:query",
    route: "/#search/kiwis",
    matches: true,
  },
  {
    case: "a wildcard over what an app in Larkspur's launchpad routes to",
    pattern: "/#PurchaseOrder-manage&/*",
    route: "/#PurchaseOrder-manage&/PurchaseOrders('4500000001')",
    matches: true,
  },
  {
    case: "another app in the launchpad",
    pattern: "/#PurchaseOrder-manage&/*",
    route: "/#Shell-home",
    matches: false,
  },

  // A record's key inside a segment, as Larkspur's launchpad writes a
  // purchase order's page: one segment mixes the list's name and the key
  // (ODUX-142).
  {
    case: "any purchase order in the launchpad's app",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage&/PurchaseOrders('4500000002')",
    matches: true,
  },
  {
    case: "a purchase order whose key's quotes the URL escapes",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage&/PurchaseOrders(%274500000002%27)",
    matches: true,
  },
  {
    case: "a supplier's page one level down in the same app",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage&/Suppliers('S1')",
    matches: false,
  },
  {
    case: "the app's list, which has no record",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage",
    matches: false,
  },
  {
    case: "a sales order in another app with the same shape",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#SalesOrder-manage&/SalesOrders('7100000001')",
    matches: false,
  },
  {
    case: "a purchase order's items, a level further down",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage&/PurchaseOrders('4500000002')/Items('10')",
    matches: false,
  },
  {
    case: "a key the list's name only starts, with nothing after",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage&/PurchaseOrders(",
    matches: false,
  },
  {
    case: "an empty key, as a parameter matches one character at least",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage&/PurchaseOrders()",
    matches: false,
  },
  {
    case: "a key that holds the text after it, as a draft's does",
    pattern: "/#PurchaseOrder-manage&/PurchaseOrders(:key)",
    route: "/#PurchaseOrder-manage&/PurchaseOrders(PurchaseOrder='45',IsActiveEntity=true)",
    matches: true,
  },
  {
    case: "two parameters inside one segment",
    pattern: "/#Order-manage&/Items(:order,:item)",
    route: "/#Order-manage&/Items('45','10')",
    matches: true,
  },
  {
    case: "two parameters inside one segment, against a key with one part",
    pattern: "/#Order-manage&/Items(:order,:item)",
    route: "/#Order-manage&/Items('45')",
    matches: false,
  },
  {
    case: "a parameter after a dash in a path",
    pattern: "/reports/report-:quarter",
    route: "/reports/report-q3",
    matches: true,
  },
  {
    case: "the same, against another kind of page",
    pattern: "/reports/report-:quarter",
    route: "/reports/summary-q3",
    matches: false,
  },
  {
    case: "the text around a parameter is case-sensitive, as the path is",
    pattern: "/reports/report-:quarter",
    route: "/reports/Report-q3",
    matches: false,
  },
  {
    case: "a colon after a letter, as a wiki names a category, which stays text",
    pattern: "/wiki/Category:Physics",
    route: "/wiki/Category:Chemistry",
    matches: false,
  },
  {
    case: "the same page of the wiki",
    pattern: "/wiki/Category:Physics",
    route: "/wiki/Category:Physics",
    matches: true,
  },
  {
    case: "a segment that starts with a parameter is one parameter, as before",
    pattern: "/files/:name.pdf",
    route: "/files/report.docx",
    matches: true,
  },
  {
    case: "a wildcard on the path, over a hash with no slash",
    pattern: "/mail/*",
    route: "/mail/#settings/general",
    matches: true,
  },
  {
    case: "the home page of an app that routes after #/, at a link to a section",
    pattern: "/app/",
    route: "/app/#install",
    matches: true,
  },
  {
    case: "a page of an app that routes after #/, against a hash with no slash",
    pattern: "/app/#/settings",
    route: "/app/#settings",
    matches: false,
  },
  {
    case: "a wildcard over a hash-routed app's docs",
    pattern: "/app/#/docs/*",
    route: "/app/#/docs/api/webhooks",
    matches: true,
  },
  {
    case: "a wildcard on the path, over whatever the hash routes to",
    pattern: "/app/*",
    route: "/app/#/settings/billing",
    matches: true,
  },

  // An app that names its pages in the query, as WordPress's admin does.
  {
    case: "the page a pattern states in the query",
    pattern: "/admin.php?page=billing",
    route: "/admin.php?page=billing",
    matches: true,
  },
  {
    case: "another page of the same script",
    pattern: "/admin.php?page=billing",
    route: "/admin.php?page=general",
    matches: false,
  },
  {
    case: "the stated page under a sort the pattern doesn't state, in any order",
    pattern: "/admin.php?page=billing",
    route: "/admin.php?sort=asc&page=billing",
    matches: true,
  },
  {
    case: "the script with no page in its query",
    pattern: "/admin.php?page=billing",
    route: "/admin.php",
    matches: false,
  },
  {
    case: "a parameter named like the stated one, and one whose value starts like it",
    pattern: "/admin.php?page=billing",
    route: "/admin.php?subpage=billing&page=billing-history",
    matches: false,
  },
  {
    case: "a tab of a plugin's settings, stated with its page",
    pattern: "/admin.php?page=wc-settings&tab=products",
    route: "/admin.php?page=wc-settings&tab=shipping",
    matches: false,
  },
  {
    case: "a pattern that states no parameter, under a filter and a page number",
    pattern: "/orders",
    route: "/orders?status=open&p=2",
    matches: true,
  },
  {
    case: "a value the page's URL writes escaped",
    pattern: "/admin.php?page=settings/general",
    route: "/admin.php?page=settings%2Fgeneral",
    matches: true,
  },
  {
    case: "a value with a space, which a form writes as a plus",
    pattern: "/reports?view=by region",
    route: "/reports?view=by+region",
    matches: true,
  },
  {
    case: "a value that isn't valid escaping, compared as written",
    pattern: "/search?q=100%",
    route: "/search?q=100%",
    matches: true,
  },
  {
    case: "a stated page under a wildcard path",
    pattern: "/wp-admin/*?page=billing",
    route: "/wp-admin/network/admin.php?page=general",
    matches: false,
  },
  {
    case: "a query and a hash route together, in the order a URL writes them",
    pattern: "/admin.php?page=billing#/invoices/:id",
    route: "/admin.php?page=billing&sort=asc#/invoices/1234",
    matches: true,
  },
  {
    case: "the same, on another route in the hash",
    pattern: "/admin.php?page=billing#/invoices/:id",
    route: "/admin.php?page=billing#/plans",
    matches: false,
  },
  // A server-rendered app with no router capture reads serves a record at
  // its id and a New project form beside it. The id rule's parameter
  // matches only an id, so the step isn't looked for on the form (ODUX-149).
  {
    case: "an id-only parameter, on another record's id",
    pattern: "/projects/:id(id)",
    route: "/projects/8f3a9c2c",
    matches: true,
  },
  {
    case: "an id-only parameter, on a record's number and key",
    pattern: "/invoices/:id(id)/lines/:line(id)",
    route: "/invoices/1234/lines/INV-250",
    matches: true,
  },
  {
    case: "an id-only parameter, on a fixed route beside the records",
    pattern: "/projects/:id(id)",
    route: "/projects/new",
    matches: false,
  },
  {
    case: "an id-only parameter, on a slug",
    pattern: "/projects/:id(id)",
    route: "/projects/acme-website",
    matches: false,
  },
  {
    case: "an id-only parameter, on a route that is a pattern",
    pattern: "/projects/:id(id)",
    route: "/projects/:slug",
    matches: true,
  },
  {
    case: "a router's parameter, which its router fills with a slug",
    pattern: "/projects/:id",
    route: "/projects/acme-website",
    matches: true,
  },
  // An app that names its pages in a query inside the hash, as AngularJS
  // apps in hashbang mode write them (ODUX-140).
  {
    case: "a stated parameter of the hash's query",
    pattern: "/app/#/admin?page=settings/general",
    route: "/app/#/admin?page=settings/general&tab=2",
    matches: true,
  },
  {
    case: "the same, on another page named in the hash's query",
    pattern: "/app/#/admin?page=settings/general",
    route: "/app/#/admin?page=settings/billing",
    matches: false,
  },
  {
    case: "the same, with no query in the hash",
    pattern: "/app/#/admin?page=settings/general",
    route: "/app/#/admin",
    matches: false,
  },
  {
    case: "a hash route with no stated query, under any filter in it",
    pattern: "/app/#/search",
    route: "/app/#/search?q=boots",
    matches: true,
  },
  {
    case: "a parameter of the URL's own query isn't the hash's",
    pattern: "/app/#/admin?page=billing",
    route: "/app/?page=billing#/admin",
    matches: false,
  },
  {
    case: "a query on an empty route in the hash",
    pattern: "/app/#/?view=list",
    route: "/app/#/?view=list",
    matches: true,
  },
])("$case: $pattern against $route", ({ pattern, route, matches }) => {
  expect(routeMatches(pattern, route)).toBe(matches);
});
