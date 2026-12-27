# @odux/engine-core

The scoring, the checks and the outcomes of the odux engine, which finds the element a product tour's step points at after its app has changed.

It reads no DOM. It takes the elements on screen from a `CandidateProvider` and returns an outcome, so a platform other than the web can give it candidates of its own. On a web page, use [`@odux/engine-web`](https://www.npmjs.com/package/@odux/engine-web), which reads the candidates from the DOM and calls this package for you.

A [benchmark](https://benchmark.odux.app/) measures the engine against the selectors other tools record, and anyone can rerun it from [the repository](https://github.com/odux-app/odux).

## Install

```
npm install @odux/engine-core
```

## Use

```ts
import { resolve, type CandidateProvider } from "@odux/engine-core";

// Your platform's elements, each with the signals capture recorded for a step:
declare const provider: CandidateProvider<MyElement>;

const outcome = resolve(fingerprint, provider);
if (outcome.status === "resolved") {
  // outcome.followed is set where the author should confirm the element.
  show(outcome.match.candidate.handle);
} else {
  // outcome.reason says why: too_weak, ambiguous, name_mismatch, ...
  hide();
}
```

- **`resolve(fingerprint, provider)`** scores every candidate against the fingerprint. It shows the step on the best one only where that one carries enough evidence, leads the runner-up by the margin, and has a name close enough to the recorded one.
- **Where a check fails, it goes by what capture recorded.** It follows the recorded selectors, as a selector-based tool would, and flags the step for its author to confirm. It abstains where they find nothing it may take.
- **`resolve(fingerprint, provider, tuningOf(flow.engine))`** resolves by the weights and thresholds a flow delivers, in place of the ones the engine was built with. `tuningOf` takes only what the engine can use, a number in its range under a name it knows, and leaves its own value standing for anything else.
- **`fingerprintFor(fingerprints, platform, captureVersion)`** picks which of the fingerprints a step holds a client plays it by: one made on the client's platform, and of those the newest made by rules its engine knows, or the oldest where every one is newer. A step holds one for each platform and each version of the capture rules still in use, and a client and the API that sends it its flows pick by this one rule.
- **Every outcome says what it is.** `exact`, `healed` with the signals that drifted, flagged (`followed`) with the check that failed, or abstained with its reason. It never returns `null` and never throws for an element it can't find.

The comment on `CandidateProvider` says what a provider must and must not leave out. The one rule that matters most: never narrow the candidates by what the fingerprint looks for, since the margin check is only safe when the runner-up is in the list.

## Versions

The three `@odux` engine packages share one version number, and each depends on the exact version of the others, so they are always used as the set they were tested as. While they are at 0.x, a breaking change comes as a minor version, and the changelog says what breaks and what to change.

## Licence

Source-available under the Business Source License 1.1. It is not open source.

You may read, change and run this package for anything but production: development, staging, tests, and rerunning the benchmark. Production is an app that real users use. That needs a commercial licence, which comes with an odux subscription: see [odux.app](https://odux.app/).

Each version becomes Apache-2.0 four years after its release. The licence's text is in `LICENSE`.
