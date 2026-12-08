---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

A step is kept on its own page in more apps, and shown there in two cases where it showed nothing.

- **The template that served the page.** Capture stores the template the app's router served the step's page with, `routeTemplate: "/projects/[slug]"`, and the engine reads the template of the page a step is looked for on, from every router capture reads one from: Next.js, React Router, Remix, TanStack Router, Vue Router and Backbone. A page served by another template, such as the New project form at `/projects/new` or an Import projects form at `/projects/import` added in a later release, is off the step's route, where the step used to show on the form's own Save with no flag. Templates are compared as routes, so a release that renames a parameter, `[slug]` to `[projectSlug]`, keeps its steps. Where a parameter may say what it matches, as in Vue Router and React Router 5, the router's list of routes says which route is the step's now: after a release makes `/projects/:id` into `/projects/:id(\d+)` beside a new `/projects/:slug`, the step shows on a project's page and not on the team's.
- **The route stated around each element.** Where the pattern was made from a route the developer states in `data-odux-route`, capture stores that route, `statedRoute: "/projects/:slug"`, and the engine doesn't take an element whose nearest stated route doesn't match it, such as a form that states `/projects/new`.
- **An id matches only an id.** A segment that capture makes a parameter because it reads as an id is now written `:id(id)`, and matches only a segment that reads as an id too. `/projects/:id(id)` matches `/projects/9c1d2e3f` and not `/projects/new`. `segmentFits` and `routeMatches` read it, and `readsAsId` is exported.
- **A page named in a query inside the hash.** A stated route may name the parameter there, `/#/admin?page=settings/general`, and the page's hash must then have it with that value. The route of a page now carries its hash's query, after the hash's route.
- **The home page of an app routed by path.** Its pattern now ends `#/*` where the router says it routes by its path: Next.js, React Router and TanStack Router with a browser history, Vue Router's web history and Backbone with `pushState`. A step there shows while an overlay is open under `#/photo/3`. A developer may also state `/#/*` on the page at `/`.
- **More of a router's templates.** A parameter a router writes inside a segment, as Vue Router's `/teams/team-:name`, is kept there, and a component nested in an app of the UI framework that routes as `#PurchaseOrder-manage&/PurchaseOrders(:key)` adds its own part: `&/items/Items(:item)`.

What changes for you:

- `Signals` has two new optional fields, `routeTemplate` and `statedRoute`. An older `engine-core` ignores them and looks for the step as before.
- `Candidate` has a new optional `template`, a function that returns the template the page's router served it with, as a `ServedTemplate`: its `path` and, where the router lists them, its `routes`. The engine calls it only for a step that has a `routeTemplate`, so a provider of your own can leave it out, and its steps are looked for as before.
- Where a release renames a route's parameter as it makes it say what it matches, beside another route of the same shape, the template counts for nothing, and the step shows on both routes' pages, as a selector does.
- An older `engine-core` reads `:id(id)` as a plain parameter, and a stated query inside the hash as a route no page has, so it shows nothing there rather than the wrong element.
- A record named by a word, such as `/projects/apollo`, no longer shows a step captured on a record named by an id. Where your records are named both ways, state the route in `data-odux-route`.

The capture version is now 19. A step captured with an earlier version stores none of this, so capture it again.
