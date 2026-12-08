---
"@odux/engine-web": minor
"@odux/engine-core": minor
"@odux/flow-schema": minor
---

Three rules built for cases that are rare in real apps are gone. On the benchmark's fixtures no look changes, for the engine or any baseline.

- **Lookalikes in other containers.** A candidate with the step's look that differs from it only in where it sits, such as the same icon button in a page's toolbar and in a card below it, holds the step back again, as any close rival does. The step shows flagged, where its recorded selector finds it.
- **The routes a router tries first.** Capture no longer stores them. The template the router served the page with, read when a step is looked for, keeps a step off a page such as `/projects/new` beside `/projects/:slug`.
- **The step's path for the router to resolve.** Capture no longer stores the step's path with its values masked, and the engine no longer asks Vue Router or React Router 5 which route serves it. The router's list of routes still says which route is the step's after a release adds a pattern to its parameter. Where the same release also renames the parameter, nothing says which route is the step's, and the step shows on both routes' pages, as a selector does.

What changes for you:

- `ServedTemplate` has no `resolve`. A candidate provider of your own that set it can drop it.
- `Signals.excludedRoutes` and `Signals.routeSample` are deprecated. Capture no longer writes them and the engine no longer reads them, and they stay in the schema so fingerprints captured with them still parse.
- The capture version is now 24.
- The engine the snippet loads is 0.38 kB smaller, 17.26 kB gzipped, and the whole API with capture about 2.6 kB smaller, 21.69 kB.
