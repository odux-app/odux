# @odux/engine-core

## 0.7.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies
  - @odux/flow-schema@0.4.0

## 0.3.0

### Patch Changes

- @odux/flow-schema@0.3.0

## 0.2.0

### Minor Changes

- 9bd20b9: A step now shows, flagged, where one release reworded it and wrapped it, its score ties with an element remembered at capture, and its recorded CSS selector, read through the wrapper, finds that remembered element first, where it showed nothing. The engine follows the selector to its own best candidate where the reading matches it, that candidate clears the evidence floor and leads every other candidate the engine may take, and the step had no twins. The selector confirms the score's pick, and never picks an element of its own.
  
  - `CandidateProvider` has a new optional method, `matchesThroughWrapper(selector, frames, candidate)`: whether the recorded CSS selector, read through a wrapper as `follow` reads it, matches the candidate in the document the selector is looked up in. A provider without it behaves as before.
  - `domCandidateProvider` implements it, looking the selector up outside shadow roots, as `follow` does.

### Patch Changes

- @odux/flow-schema@0.2.0

## 0.1.0

First release.

- **`resolve(fingerprint, provider)`** scores the candidates a `CandidateProvider` gives it and returns a `ResolveOutcome`: resolved as `exact` or `healed`, flagged with `followed` where it went by a selector capture recorded, or abstained with its reason.
- **`CandidateProvider`** is how the engine sees the elements on screen, and the only way it does. The package reads no DOM.
- **`defaultThresholds`** holds the evidence floor, the margin and the least name similarity a step resolves on, and `ResolveOptions` takes others.
- It also exports the parts `resolve` is built from, for a provider or a tool of your own: scoring (`scoreCandidates`), route patterns (`routeMatches`), and the check that tells a generated class name or id from a stable one (`classifyToken`).
- It depends on exactly `@odux/flow-schema` 0.1.0.
