# @odux/flow-schema

## 0.16.2

No changes in this release.

## 0.16.1

No changes in this release.

## 0.16.0

### Minor Changes

- A flow's theme can carry CSS of the author's own, as `theme.css`: a string of at most 20,000 characters, for what the theme's colours, font and corners don't cover. A client that draws with CSS applies it under rules of its own, and one that doesn't ignores it. Flows without it are read as before.

## 0.15.0

### Minor Changes

- One guide plays on engines of more than one version. A snippet a customer pinned, an engine bundled from npm and an app in a store keep the engine they were built with, so a step can hold its element once for each version of a platform's capture rules still in use, beside the other platforms', in `target` and `alternates`:
  
  - **`fingerprintFor(fingerprints, platform, captureVersion)`** in `@odux/engine-core`, also exported by `@odux/engine-web`, picks the one a client plays a step by: of those made on the client's platform, the one with the highest `captureVersion` that isn't above the client's own, and where every one is above it, the lowest. It returns the fingerprint and its place in the list, or `undefined` where none was made on the platform.
  - **`captureVersion`** from `@odux/engine-web` is the version to pass it: `fingerprintFor([step.target, ...(step.alternates ?? [])], "web", captureVersion)?.fingerprint` is the fingerprint to hand `anchor`.
  - **The schema's descriptions state the rule** on `Fingerprint.captureVersion`, `target` and `alternates`, in place of "the first fingerprint made on its own platform". No field is added and no `schemaVersion` is raised. A client that reads the first made on its platform plays what it played before on every step that holds one fingerprint a platform.

## 0.14.0

### Minor Changes

- A flow can hold a resource centre: a "Help" button that opens a list of the app's guides, its checklists and the customer's own help articles.
  
  - **A new step, `resource_centre`** (`ResourceCentreStep`): a title, a line under it, and its items (`ResourceItem`). An item starts a flow (`ResourceFlow`: `type: "flow"`, a flow's id and a label) or opens a page (`ResourceLink`: `type: "link"`, an address and a label). A flow is listed only to the users its rules are for, whatever page they are on.
  - **A page's address is in full and over https,** with no space in it: the schema refuses `javascript:`, `http:` and an address with no host. A client puts it in a link, so hold a flow to the schema before publishing it.
  - **`schemaVersion` is now 7.** A flow with a resource centre needs it, and `versionNeededBy` says so. Every other flow keeps the version it has.
  - **`@odux/flow-schema/values` has `resourceItemTypes`,** and `stepTypes` has `resource_centre`.

## 0.13.0

### Minor Changes

- A flow can hold a checklist: a list of guides for its user to do, each ticked once it is done.
  
  - **A new step, `checklist`** (`ChecklistStep`): a title, a line under it, and its items (`ChecklistItem`), each a flow's id and what the item says. Picking an item starts its flow, and the item is ticked once its user has completed that flow, never for one they dismissed.
  - **A new value for a flow's `plays`, `on_request`:** the flow never starts by itself, and plays when its user picks it from a checklist.
  - **`schemaVersion` is now 6.** A flow with a checklist, or one that plays on request, needs it, and `versionNeededBy` says so: a client that didn't know `on_request` would start the flow by itself. Every other flow keeps the version it has.

## 0.12.0

### Minor Changes

- A flow can start on one date and stop on another: a new targeting rule, `schedule`, with `from` and `until`, each a date and time with its offset from UTC, and either left out. `schemaVersion` is now 5, and `versionNeededBy` says 5 for a flow with such a rule, so a client that doesn't know the rule is never sent the flow. A client holds the dates to the API's clock, which the API gives with the flows.

## 0.11.0

### Minor Changes

- A flow can read an attribute of its user from what the app's own screen shows, such as the plan's name in a sidebar, for an app that passes none:
  
  - **`shownAttributes` on a flow** (`ShownAttribute`) names each attribute and the element that shows it, as a fingerprint for each platform. The attribute's value is the text the element shows, and the flow's user attribute rules are held against it, in place of whatever the app passes under the same name.
  - **`schemaVersion` is now 4.** A flow that reads an attribute needs it, and `versionNeededBy` says so: a client that ignored the field would hold the flow's rules against what the app passes. Every other flow keeps the version it has.
  - **`shownText(element)`** in `@odux/engine-web` is the text an element shows, in the case it is written in: each run of whitespace one space, the ends trimmed, its first 200 characters.
  - **`anchor` takes a `share`,** the part of the main thread that looking again may take on a page that never stops changing. It is a tenth when left out, as it was, and what it saves up during quiet spells is in proportion.

## 0.10.0

### Minor Changes

- A flow can carry its own look, so a guide matches the app it is on:
  
  - **`theme` on a flow** (`Theme`, `ThemeColors`, `ThemeCorners`) holds its colours, each as `#rrggbb` or `#rrggbbaa`, one font name, and how round its corners are, from 0 to 32. Never CSS.
  - **A client draws what a theme leaves out as its own,** and every value it can't use. A client that doesn't know the field draws the whole guide in its own look.
  
  Nothing changes for a flow with no theme, and the field needs no newer `schemaVersion`.

## 0.9.0

### Minor Changes

- One guide can play on the web and in the mobile apps, with its words, order and rules written once:
  
  - **`platform` on a fingerprint** says where it was made: `web`, `ios`, `android` or `react_native` (`Platform`, and `platforms` in `@odux/flow-schema/values`). One that names none was made on the web.
  - **`alternates` on a tooltip and a beacon step** holds the step's element as the other platforms captured it, beside `target`. A client plays the step by the first fingerprint made on its own platform and never reads another's. A step that has none isn't shown there.
  
  Nothing changes for a flow captured on one platform, and neither field needs a newer `schemaVersion`.

## 0.8.0

### Minor Changes

- A flow can carry the engine's weights and thresholds, so that a tuning reaches clients already installed without an upgrade:
  
  - **`engine` on a flow** (`EngineTuning` in `@odux/flow-schema`) holds `weights` for `highest`, `high`, `medium` and `low`, and the thresholds `margin`, `minimumEvidence` and `minimumNameSimilarity`, each optional. It needs no newer `schemaVersion`: a client that doesn't know the field keeps its own values.
  - **`tuningOf(flow.engine)`** in `@odux/engine-core`, also exported by `@odux/engine-web`, reads them as the options `resolve` and `anchor` take: `resolve(fingerprint, provider, tuningOf(flow.engine))`. It takes a value only where the engine can use it, a number in its range under a name it knows, and leaves the engine's own value standing for anything else.
  
  Nothing changes for a flow that carries none.

## 0.7.0

### Minor Changes

- `schemaVersion` is now 3. Version 3 adds two things a flow can hold:
  
  - **A banner step,** `{ type: "banner", id, title?, body, edge? }`: a bar along the top of the window, or along the bottom where `edge` says so. It lies over the page, moves none of the page's content, and has no target element.
  - **`plays` on a flow,** `"in_turn"` or `"alongside"`. Left out, a flow takes its turn, as every flow did. One that plays alongside is shown beside whatever else is playing, and only while its targeting rules hold. It is for what tells a user something without walking them through steps, as a hotspot or a banner does.
  
  A hotspot is a flow of one beacon step that plays alongside, and an announcement pop-up is a flow of one modal step: neither is a step type of its own.
  
  What changes for code that uses the package:
  
  - **`Step` has a fourth kind, `banner`,** with no `target`. Code that reads `step.target` of every step that isn't a modal has to leave the banner out too.
  - **`versionNeededBy` reads a flow's `steps` and `plays` as well as its `targeting`,** so pass it the whole flow. It gives 3 for a flow that holds a banner or plays alongside.
  - **`@odux/flow-schema/values` exports `playModes` and `bannerEdges`,** and `stepTypes` lists `banner`.
  - **A client that reads version 2 refuses a flow stored at version 3,** whole.

## 0.6.0

### Minor Changes

- `schemaVersion` is now 2. Version 2 adds one targeting rule, on whether the user dismissed another flow:
  
  - `{ type: "flow_dismissal", flowId, dismissed: true }` holds once the user has dismissed the other flow: ended it with a control that closes it, before its last step was done. With `dismissed: false` it holds until they have.
  - A dismissed flow is not a completed one, so a `flow_completion` rule never reads it, and a `flow_dismissal` rule never reads a completed flow.
  
  What changes for code that uses the package:
  
  - **`Flow` accepts every `schemaVersion` from 1 to the newest,** where it accepted only 1. `Flow["schemaVersion"]` is now `number`, where it was the literal `1`, and the JSON Schema gives it as an integer with a minimum and a maximum, where it gave a constant.
  - **Store a flow with the lowest version that has all it holds.** A client built with an older version refuses a flow at version 2, so a flow stored higher than it needs is kept from clients that could play it. `versionNeededBy(flow)` is a new export that gives that version.
  - **`TargetingRule` has a new member.** `FlowDismissalRule` is a new export, the schema and its type, and `targetingRuleTypes` in `@odux/flow-schema/values` lists `"flow_dismissal"`. Code that goes by a rule's `type` has one more to handle.
  - **The description of `Flow` says what ending a guide means to a client:** a guide its user has dismissed, or completed by moving on from its last step, doesn't start for them again.

## 0.5.0

### Patch Changes

- The descriptions of a flow's targeting rules now say how a client holds them. Nothing a flow can hold changes, and `schemaVersion` stays 1.
  
  - All of a flow's rules must hold for it to start. A client holds them again when what they read changes, and not once the flow has started: it then plays to its end.
  - A route rule says where a flow starts, not where its steps are.
  - A user attribute rule compares by type and case: the text "5" is not the number 5. Neither operator holds for an attribute the app never passed.

## 0.4.0

### Minor Changes

- A step can now say how the guide moves on from it. A tooltip or a beacon step has a new optional field, `advance`:
  
  - `"button"`: the step shows a button, and the guide moves on when the user presses it. A step without the field is read this way, so every flow written before this release means what it did.
  - `"target_click"`: the guide moves on when the user clicks the step's own element, and the step shows no button.
  
  A modal step has no element and no `advance`: it always has the button.
  
  `Advance` is a new export, the schema and its type, and `advanceConditions` in `@odux/flow-schema/values` lists the two values. `schemaVersion` stays 1.

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

First release.

- **`Flow`, `Step` and `Fingerprint`**, as Zod schemas with a TypeScript type of the same name each. A step is a tooltip, a modal or a beacon. `schemaVersion` is 1.
- **`@odux/flow-schema/values`** holds every enum value and literal a flow can contain, as plain constants, and imports nothing.
- Three fields are deprecated from the start: `Signals.excludedRoutes`, `Signals.routeSample` and `Fingerprint.alikeTwins`. Capture writes none of them and the engine reads none. They are in the schema so that fingerprints captured before this release still parse.
