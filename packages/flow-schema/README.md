# @odux/flow-schema

The types of a product tour as odux stores it: a flow, its steps, and the fingerprint each step finds its element by.

They are [Zod](https://zod.dev/) schemas, each with a TypeScript type of the same name. The odux engine reads fingerprints of this shape: [`@odux/engine-web`](https://www.npmjs.com/package/@odux/engine-web) captures and resolves them on a web page, and [`@odux/engine-core`](https://www.npmjs.com/package/@odux/engine-core) scores them.

## Install

```
npm install @odux/flow-schema
```

## Use

```ts
import { Flow, type Fingerprint } from "@odux/flow-schema";

// Check a flow before storing it:
const flow = Flow.parse(JSON.parse(text));

// A tooltip or a beacon points at an element by its fingerprint. A modal, a banner, a checklist or a resource centre has none.
for (const step of flow.steps) {
  if (step.type === "tooltip" || step.type === "beacon") {
    const fingerprint: Fingerprint = step.target;
  }
}
```

- **`Flow`, `Step` and `Fingerprint`** are the schemas, and the types of the same names are what they parse to. A step is a tooltip, a modal, a beacon, a banner, a checklist or a resource centre, and a tooltip or a beacon says how the guide moves on from it (`advance`): by its button, or by a click on its element.
- **A flow is a guide, or something that tells a user one thing.** A hotspot is a flow of one beacon step that plays alongside the others (`plays`), a banner a flow of one banner step, and an announcement pop-up a flow of one modal step.
- **A checklist is a step that lists guides** (`checklist`): each item names a flow by its id and says what it is for. Picking an item starts its flow, and the item is ticked once its user has completed that flow, never for one they dismissed. A flow that says `plays: "on_request"` never starts by itself: it is one of several things to set up, and plays when picked. Either needs `schemaVersion` 6.
- **A resource centre is a step that lists what helps a user** (`resource_centre`): each item starts a flow, by its id, or opens a page, by its address, and says what it is. A flow is listed only to the users its rules are for, whatever page they are on. A page is one of the customer's own, as a help article is, and its address is in full and over https. It needs `schemaVersion` 7.
- **One guide plays on the web and in the mobile apps.** A fingerprint says the platform that made it (`platform`, left out for the web), and a step holds its element as the first platform captured it (`target`) and as the others did (`alternates`). A client plays a step by a fingerprint made on its own platform and never reads another's.
- **One guide plays on engines of more than one version.** A snippet a customer pinned, an engine bundled from npm and an app in a store keep the engine they were built with, so a step holds its element once for each version of a platform's capture rules still in use (`captureVersion`), in the same list. A client plays the one made for it: the newest made by rules its engine knows, or the oldest where every one is newer.
- **A flow can carry the engine's weights and thresholds** (`engine`), so that a tuning reaches clients already installed. A client that doesn't know the field keeps its own values.
- **A flow can carry its own look** (`theme`): colours as `#rrggbb` or `#rrggbbaa`, one font name, and how round its corners are. None of those is ever CSS. CSS of the author's own is a field beside them (`css`), which a client that draws with CSS holds to rules of its own: it loads nothing, and it styles only what its flow draws. A client draws what a theme leaves out, and every value it can't use, as its own, and one that doesn't know the field draws the whole guide so.
- **A flow can start on one date and stop on another** (a `schedule` targeting rule): a guide for a sale, which goes live and comes down by itself. Each date is one moment for every user, written with its seconds and its offset from UTC, and a client holds it to the API's clock, never to a device's own alone.
- **A flow can read an attribute of its user from what the app's screen shows** (`shownAttributes`): the plan's name in a sidebar, where the app's developer passes none. Each names the attribute and the element that shows it, and the flow's rules are held against the text there, in place of whatever the app passes under that name. A flow that reads any needs `schemaVersion` 4.
- **`@odux/flow-schema/values`** holds every enum value and literal a flow can contain, as plain constants. It imports nothing, so code that runs on an end user's page can check a value without loading Zod.
- **Old clients never break on new flows.** A client ignores fields it doesn't know, so a new optional field is safe, unless ignoring it changes who a flow is for. Anything an old client can't safely ignore raises `schemaVersion`, and a client refuses a flow that needs a newer one than it knows. A flow is stored with the lowest version that has all it holds, which `versionNeededBy(flow)` gives, so that a client years old still gets every flow it can play.

The same types as a JSON Schema, for code that isn't TypeScript, are in [the repository](https://github.com/odux-app/odux/blob/master/packages/flow-schema/flow.schema.json).

## Versions

The three `@odux` engine packages share one version number, and each depends on the exact version of the others, so they are always used as the set they were tested as. While they are at 0.x, a breaking change comes as a minor version, and the changelog says what breaks and what to change.

## Licence

Source-available under the Business Source License 1.1. It is not open source.

You may read, change and run this package for anything but production: development, staging, tests, and rerunning the benchmark. Production is an app that real users use. That needs a commercial licence, which comes with an odux subscription: see [odux.app](https://odux.app/).

Each version becomes Apache-2.0 four years after its release. The licence's text is in `LICENSE`.
