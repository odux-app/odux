---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

A route pattern can now tell a page from a link to a section where the URL's hash alone can't.

- **A route in a hash with no slash**, as Gmail's `#settings/general`. Such a hash reads like a link to a section, so it counts as a route only to a pattern that states one: `/mail/#settings/general` matches that page and no other, while `/docs` still matches `/docs#install`. Capture stores such a pattern where the app's developer states the route, `<main data-odux-route="/#settings/general">`, or where the app runs Backbone's router as `window.Backbone`, which capture now reads. A step of such an app no longer shows on the app's other pages.
- **An overlay under a hash that reads like a route**, as a photo at `/gallery#/photo/3`. A pattern that ends `#/*` matches whatever the hash routes to, and no hash at all. Capture ends a pattern that way where the app's router fits the page's path, or its developer states it (`data-odux-route="/gallery"`), and the hash held no route when the step was captured. A step captured on `/gallery` then still shows while a photo is open.

What changes for you:

- `routeMatches` now takes a hash with no slash on the route, and ignores it unless the pattern states one. The route a candidate carries holds that hash, which may be what a sign-in returned (`#access_token=…`), so log the step's pattern, never a candidate's route.
- Most patterns captured in an app whose router is read now end `#/*`. An older `engine-core` reads `#/*` as a route in the hash that must be there, so it shows such a step only while the hash holds one. Use the same version of each package.
- In an app that routes by path and also has real pages under `#/` that no router states, a step captured on the page with no hash is now looked for on those pages too. State the hash's route there: `data-odux-route="/app/#/settings/billing"`.

The capture version is now 14. A step captured with an earlier version holds the path alone, so capture it again to keep it to its page in an app that routes in a hash with no slash, or to have it show while an overlay is open.
