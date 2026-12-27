# @odux/engine-web

Finds the element a product tour's step points at, on a web page, after the page has changed.

A tour that finds its element by a recorded CSS selector stops showing, or shows on the wrong button, once the app ships a release, and nobody is told. This package records more about each element, finds it again by weighing all of it, and when it can't be sure, it says so instead of guessing. A [benchmark](https://benchmark.odux.app/) measures it against the selectors other tools record, and anyone can rerun it from [the repository](https://github.com/odux-app/odux).

This is the DOM side of the odux engine: capture, the candidates on a page, and `anchor`, which keeps a step on its element as the page re-renders. The scoring is in [`@odux/engine-core`](https://www.npmjs.com/package/@odux/engine-core) and the types in [`@odux/flow-schema`](https://www.npmjs.com/package/@odux/flow-schema). Installing this package brings both.

## Install

```
npm install @odux/engine-web
```

## Use

```ts
import { anchor, captureFingerprint, type Anchoring } from "@odux/engine-web";

// In the authoring tool, on the element the author picked:
const fingerprint = captureFingerprint(element);

// On the end user's page, while the step is showing:
const render = (outcome: Anchoring["outcome"]) => {
  if (outcome.status === "resolved") {
    // outcome.followed is set where the author should confirm the element.
    showTooltip(outcome.match.candidate.handle);
  } else {
    // outcome.reason says why: too_weak, ambiguous, name_mismatch, ...
    hideTooltip();
  }
};
// anchor returns the first outcome, and calls render with each one after it.
const anchoring = anchor(fingerprint, document, render);
render(anchoring.outcome);

// When the step ends:
anchoring.stop();
```

- **`captureFingerprint(element)`** returns a fingerprint, which is plain JSON: store it with the step. It runs where the author picks elements, so an end user's page never loads it.
- **`anchor(fingerprint, document, onChange)`** resolves the fingerprint and keeps the outcome current as the page changes. What it returns holds the first outcome, as `outcome`, and `onChange` gets each one after it: another element, flagged or not, or a reason to show nothing. A step whose element isn't there after 10 seconds reports `timed_out`, and is still found if its element comes.
- **`anchor`'s `share`** is how much of the main thread looking again may take on a page that never stops changing: a tenth when left out, which is a step's. `{ share: 0.01 }` is for what is looked for all day and nobody waits for, as a label a flow reads its user's plan from.
- **`shownText(element)`** is the text an element shows, in the case it is written in: each run of whitespace one space, the ends trimmed, its first 200 characters. It is what a flow reads of its user from the page (`shownAttributes`).
- **`tuningOf(flow.engine)`** reads the weights and thresholds a flow delivers as options for `anchor`: `anchor(fingerprint, document, onChange, tuningOf(flow.engine))`. It is `@odux/engine-core`'s own.
- **`fingerprintFor([step.target, ...(step.alternates ?? [])], "web", captureVersion)?.fingerprint`** is the fingerprint to hand `anchor`, of the ones a step holds: one made on the web, by the newest capture rules this engine knows. `captureVersion` is the version of the rules this engine's capture writes and its `anchor` reads, and `fingerprintFor` is `@odux/engine-core`'s own.
- **`pageOnRoute(document, pattern)`** says whether the page is on a route the pattern matches, in the syntax of a step's own route: `/settings/*`, `/projects/:id/settings`, `/admin.php?page=billing`, `/app/#/settings/billing`. It is what a flow's route rule asks before the flow starts.
- **`hostTag`** is the tag of odux's own element on a page, `odux-root`, where its runtime draws guides. Nothing in that element's shadow root is read as part of the page, so a tooltip is never taken for the element a step points at, and redrawing it makes no step look again.
- **Every outcome says what it is.** `exact`, `healed` with the signals that drifted, flagged (`followed`) with the check that failed, or abstained with its reason. It never returns `null` and never throws for an element it can't find.

What a page loads for `anchor`, with `@odux/engine-core` bundled in, is under 26 kB minified and gzipped.

## Browsers

Safari 16.4 and later, and Chrome, Edge and Firefox from mid-2021.

## Versions

The three `@odux` engine packages share one version number, and each depends on the exact version of the others, so they are always used as the set they were tested as. While they are at 0.x, a breaking change comes as a minor version, and the changelog says what breaks and what to change.

## Licence

Source-available under the Business Source License 1.1. It is not open source.

You may read, change and run this package for anything but production: development, staging, tests, and rerunning the benchmark. Production is an app that real users use. That needs a commercial licence, which comes with an odux subscription: see [odux.app](https://odux.app/).

Each version becomes Apache-2.0 four years after its release. The licence's text is in `LICENSE`.
