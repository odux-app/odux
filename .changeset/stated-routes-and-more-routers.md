---
"@odux/engine-web": minor
---

Capture makes a project's slug a parameter in more apps, so a step captured on one project's page shows on every project's.

- It reads the route's template from four more routers: Next.js's app router, React Router outside framework mode (versions 5, 6 and 8), TanStack Router, and a Vue app that hydrates what a server rendered, as Nuxt's does.
- Where the app's router leaves nothing to read, as Angular's and SvelteKit's do, or a server renders the page, the app's developer can state the route in a `data-odux-route` attribute: `<main data-odux-route="/projects/:slug/settings">`. It is written as a route pattern: `:name` for one segment, a last `*` for whatever is left, then the query parameters that name the page (`/admin.php?page=billing`), then the route in the hash. A route must fix at least one segment or query parameter, and one that doesn't fit the page's URL is ignored.

The capture version is now 13. A step captured in such an app with an earlier version still holds the slug of the project it was captured on, so capture it again to have it show on every project.
