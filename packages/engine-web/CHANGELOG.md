# @odux/engine-web

## 0.16.2

### Patch Changes

- The files inside the package are grouped into folders by subject. Everything is still imported from the package's own name, and nothing about it changed.
- Updated dependencies
  - @odux/engine-core@0.16.2
  - @odux/flow-schema@0.16.2

## 0.16.1

### Patch Changes

- The optional `user` and `locale` you pass can now be `undefined` outright, so code compiled with TypeScript's `exactOptionalPropertyTypes` can hand them on without a check first. Nothing a guide finds changes.
- Updated dependencies
  - @odux/engine-core@0.16.1
  - @odux/flow-schema@0.16.1

## 0.16.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.16.0
  - @odux/engine-core@0.16.0

## 0.15.0

### Minor Changes

- One guide plays on engines of more than one version. A snippet a customer pinned, an engine bundled from npm and an app in a store keep the engine they were built with, so a step can hold its element once for each version of a platform's capture rules still in use, beside the other platforms', in `target` and `alternates`:
  
  - **`fingerprintFor(fingerprints, platform, captureVersion)`** in `@odux/engine-core`, also exported by `@odux/engine-web`, picks the one a client plays a step by: of those made on the client's platform, the one with the highest `captureVersion` that isn't above the client's own, and where every one is above it, the lowest. It returns the fingerprint and its place in the list, or `undefined` where none was made on the platform.
  - **`captureVersion`** from `@odux/engine-web` is the version to pass it: `fingerprintFor([step.target, ...(step.alternates ?? [])], "web", captureVersion)?.fingerprint` is the fingerprint to hand `anchor`.
  - **The schema's descriptions state the rule** on `Fingerprint.captureVersion`, `target` and `alternates`, in place of "the first fingerprint made on its own platform". No field is added and no `schemaVersion` is raised. A client that reads the first made on its platform plays what it played before on every step that holds one fingerprint a platform.

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.15.0
  - @odux/engine-core@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.14.0
  - @odux/engine-core@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.13.0
  - @odux/engine-core@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.12.0
  - @odux/engine-core@0.12.0

## 0.11.0

### Minor Changes

- A flow can read an attribute of its user from what the app's own screen shows, such as the plan's name in a sidebar, for an app that passes none:
  
  - **`shownAttributes` on a flow** (`ShownAttribute`) names each attribute and the element that shows it, as a fingerprint for each platform. The attribute's value is the text the element shows, and the flow's user attribute rules are held against it, in place of whatever the app passes under the same name.
  - **`schemaVersion` is now 4.** A flow that reads an attribute needs it, and `versionNeededBy` says so: a client that ignored the field would hold the flow's rules against what the app passes. Every other flow keeps the version it has.
  - **`shownText(element)`** in `@odux/engine-web` is the text an element shows, in the case it is written in: each run of whitespace one space, the ends trimmed, its first 200 characters.
  - **`anchor` takes a `share`,** the part of the main thread that looking again may take on a page that never stops changing. It is a tenth when left out, as it was, and what it saves up during quiet spells is in proportion.

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.11.0
  - @odux/engine-core@0.11.0

## 0.10.0

### Minor Changes

- A flow can carry its own look, so a guide matches the app it is on:
  
  - **`theme` on a flow** (`Theme`, `ThemeColors`, `ThemeCorners`) holds its colours, each as `#rrggbb` or `#rrggbbaa`, one font name, and how round its corners are, from 0 to 32. Never CSS.
  - **A client draws what a theme leaves out as its own,** and every value it can't use. A client that doesn't know the field draws the whole guide in its own look.
  
  Nothing changes for a flow with no theme, and the field needs no newer `schemaVersion`.

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.10.0
  - @odux/engine-core@0.10.0

## 0.9.0

### Minor Changes

- One guide can play on the web and in the mobile apps, with its words, order and rules written once:
  
  - **`platform` on a fingerprint** says where it was made: `web`, `ios`, `android` or `react_native` (`Platform`, and `platforms` in `@odux/flow-schema/values`). One that names none was made on the web.
  - **`alternates` on a tooltip and a beacon step** holds the step's element as the other platforms captured it, beside `target`. A client plays the step by the first fingerprint made on its own platform and never reads another's. A step that has none isn't shown there.
  
  Nothing changes for a flow captured on one platform, and neither field needs a newer `schemaVersion`.

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.9.0
  - @odux/engine-core@0.9.0

## 0.8.0

### Minor Changes

- A flow can carry the engine's weights and thresholds, so that a tuning reaches clients already installed without an upgrade:
  
  - **`engine` on a flow** (`EngineTuning` in `@odux/flow-schema`) holds `weights` for `highest`, `high`, `medium` and `low`, and the thresholds `margin`, `minimumEvidence` and `minimumNameSimilarity`, each optional. It needs no newer `schemaVersion`: a client that doesn't know the field keeps its own values.
  - **`tuningOf(flow.engine)`** in `@odux/engine-core`, also exported by `@odux/engine-web`, reads them as the options `resolve` and `anchor` take: `resolve(fingerprint, provider, tuningOf(flow.engine))`. It takes a value only where the engine can use it, a number in its range under a name it knows, and leaves the engine's own value standing for anything else.
  
  Nothing changes for a flow that carries none.

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.8.0
  - @odux/engine-core@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.7.0
  - @odux/engine-core@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.6.0
  - @odux/engine-core@0.6.0

## 0.5.0

### Minor Changes

- `pageOnRoute(document, pattern)` is a new export: whether the page is on a route the pattern matches. The pattern is in the syntax of a fingerprint's `routePattern`, and is held against the route a step on that page is looked for on, so a rule and a step say "this page" the same way: `/settings/*`, `/projects/:id/settings`, `/admin.php?page=billing`, `/app/#/settings/billing`. It is what a flow's route rule asks before the flow starts. A document with no address is on no route.

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.5.0
  - @odux/engine-core@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.4.0
  - @odux/engine-core@0.4.0

## 0.3.0

### Minor Changes

- e3a5dd6: The engine now leaves odux's own element out of the page it reads. `<odux-root>` is where the runtime draws its guides, in an open shadow root, and until now what was drawn there was read as part of the customer's page: a tooltip's own "Next" button beside a wizard's "Next" cost the step its lead, so it showed only through its recorded selector, flagged, and every redraw of a guide made a step that abstains look at the whole page again.
  
  - `domCandidateProvider` gives no candidate for `<odux-root>` or anything in its shadow root.
  - `anchor` doesn't watch that shadow root.
  - `captureFingerprint` keeps an element's id when the only other element with it is in that shadow root.
  - `hostTag` is a new export: the element's tag, `"odux-root"`.

### Patch Changes

- @odux/engine-core@0.3.0
  - @odux/flow-schema@0.3.0

## 0.2.0

### Minor Changes

- 9bd20b9: A step now shows, flagged, where one release reworded it and wrapped it, its score ties with an element remembered at capture, and its recorded CSS selector, read through the wrapper, finds that remembered element first, where it showed nothing. The engine follows the selector to its own best candidate where the reading matches it, that candidate clears the evidence floor and leads every other candidate the engine may take, and the step had no twins. The selector confirms the score's pick, and never picks an element of its own.
  
  - `CandidateProvider` has a new optional method, `matchesThroughWrapper(selector, frames, candidate)`: whether the recorded CSS selector, read through a wrapper as `follow` reads it, matches the candidate in the document the selector is looked up in. A provider without it behaves as before.
  - `domCandidateProvider` implements it, looking the selector up outside shadow roots, as `follow` does.
- 82646a0: A web component with no role of its own now reads as the one control it draws in its shadow root, such as Shoelace's `<sl-icon-button label="Settings">`, which draws a `<button aria-label="Settings">` with a gear inside. The step takes that control's role, its name where the component has none, and its icon where the component's own content holds none, and the control itself is no longer a candidate. So the same button on each card of a list is now told apart by its card, where it was shown on another card's once the cards moved.
  
  It applies only where the component draws exactly one element with a control's role and exposes it as a part (`part="base"`), so markup a team moved into a shadow root of its own is read as before.
  
  What changes for you:
  
  - `captureVersion` is 30. Fingerprints of such components carry a role and a name they didn't have.
  - A step on such a component captured with an earlier version is still found where it was, but once it is removed, the component that takes its place is followed to, flagged, where a step captured now shows nothing. Capture such steps again.
  - An earlier version of the engine given a fingerprint captured now points at the control inside the component, the same control on screen.

### Patch Changes

- Updated dependencies [9bd20b9]
  - @odux/engine-core@0.2.0
  - @odux/flow-schema@0.2.0

## 0.1.0

First release.

- **`captureFingerprint(element)`** records the fingerprint a step finds its element by. The capture version is 29, which each fingerprint carries as `captureVersion`.
- **`anchor(fingerprint, document, onChange)`** finds the element on a page and keeps the outcome current as the page changes, until its `stop` is called. What it returns holds the first outcome, and `onChange` gets each one after it.
- **`domCandidateProvider(document)`** reads a page's elements for `resolve` in `@odux/engine-core`, for a caller that resolves once and watches the page itself.
- **`data-odux-id` and `data-odux-route`** are the two attributes an app's developer can add. The first names an element, and counts for more than anything else the engine reads. The second states a page's route where the app's router leaves nothing to read.
- It runs in Safari 16.4 and later, and in Chrome, Edge and Firefox from mid-2021.
- It depends on exactly `@odux/engine-core` 0.1.0 and `@odux/flow-schema` 0.1.0.
