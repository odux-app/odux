---
"@odux/engine-core": minor
"@odux/engine-web": minor
---

A step now shows, flagged, where one release reworded it and wrapped it, its score ties with an element remembered at capture, and its recorded CSS selector, read through the wrapper, finds that remembered element first, where it showed nothing. The engine follows the selector to its own best candidate where the reading matches it, that candidate clears the evidence floor and leads every other candidate the engine may take, and the step had no twins. The selector confirms the score's pick, and never picks an element of its own.

- `CandidateProvider` has a new optional method, `matchesThroughWrapper(selector, frames, candidate)`: whether the recorded CSS selector, read through a wrapper as `follow` reads it, matches the candidate in the document the selector is looked up in. A provider without it behaves as before.
- `domCandidateProvider` implements it, looking the selector up outside shadow roots, as `follow` does.
