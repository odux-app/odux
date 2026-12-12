# @odux/engine-core

## 0.1.0

First release.

- **`resolve(fingerprint, provider)`** scores the candidates a `CandidateProvider` gives it and returns a `ResolveOutcome`: resolved as `exact` or `healed`, flagged with `followed` where it went by a selector capture recorded, or abstained with its reason.
- **`CandidateProvider`** is how the engine sees the elements on screen, and the only way it does. The package reads no DOM.
- **`defaultThresholds`** holds the evidence floor, the margin and the least name similarity a step resolves on, and `ResolveOptions` takes others.
- It also exports the parts `resolve` is built from, for a provider or a tool of your own: scoring (`scoreCandidates`), route patterns (`routeMatches`), and the check that tells a generated class name or id from a stable one (`classifyToken`).
- It depends on exactly `@odux/flow-schema` 0.1.0.
